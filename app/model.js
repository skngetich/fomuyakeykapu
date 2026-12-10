// Pure scoresheet logic. All sheet state (running score, fouls, time-outs,
// period scores) is derived from game.events, so undoing or deleting an event
// always leaves the sheet consistent.
//
// An event's period is its position in the log — how many endPeriod entries
// come before it — never the `period` stamped on it when it was recorded. A
// stamp goes stale as soon as an earlier endPeriod is deleted.

export const TEAMS = ['A', 'B'];
export const PLAYER_ROWS = 12;
export const PLAYER_FOULS = ['P', 'T', 'U', 'D'];
export const COACH_FOULS = ['C', 'B', 'D'];
export const DEFAULT_FT = { P: 0, T: 1, U: 2, D: 2, C: 1, B: 1 };
// Player fouls count towards the team-foul total; coach (C) and bench (B) ones do not.
const TEAM_FOUL_TYPES = new Set(PLAYER_FOULS);
// Technical-family fouls, tracked per player because two of them disqualify.
const TECHNICAL_TYPES = new Set(['T', 'U', 'D']);

export const uid = () =>
  globalThis.crypto?.randomUUID?.() ?? Date.now().toString(36) + Math.random().toString(36).slice(2, 10);

export const periodLabel = (p) => (p <= 4 ? `Q${p}` : `OT${p - 4}`);
export const periodName = (p) => (p <= 4 ? `Period ${p}` : `Extra period ${p - 4}`);

export function newPlayer() {
  return { id: uid(), licence: '', name: '', no: '', starter: false, in: false };
}

export function newTeam() {
  return {
    name: '',
    coach: '',
    assistant: '',
    players: Array.from({ length: PLAYER_ROWS }, newPlayer),
  };
}

export function newGame() {
  const now = Date.now();
  return {
    id: uid(),
    v: 1,
    createdAt: now,
    updatedAt: now,
    started: false,
    info: {
      heading: '',
      competition: '',
      gameNo: '',
      place: '',
      date: new Date().toISOString().slice(0, 10),
      time: '',
      referee: '',
      umpire1: '',
      umpire2: '',
    },
    officials: { scorekeeper: '', assistantScorekeeper: '', timekeeper: '', shotClock: '' },
    protest: '',
    // When the PDF or game file was last shared or saved; 0 until then.
    exportedAt: 0,
    teams: { A: newTeam(), B: newTeam() },
    events: [],
  };
}

export const teamName = (game, k) => game.teams[k].name.trim() || `Team ${k}`;

/** Time-outs: 2 in the first half, 3 in the second, 1 per extra period. */
export function timeoutGroup(period) {
  if (period <= 2) return { key: 'h1', allowed: 2, label: 'first half', match: (p) => p <= 2 };
  if (period <= 4) return { key: 'h2', allowed: 3, label: 'second half', match: (p) => p >= 3 && p <= 4 };
  return { key: `ot${period}`, allowed: 1, label: `extra period ${period - 4}`, match: (p) => p === period };
}

export const foulLabel = (ev) => `${ev.type}${ev.ft || ''}`;

export function derive(game) {
  const endPeriods = game.events.filter((e) => e.t === 'endPeriod').length;
  const ended = game.events.some((e) => e.t === 'endGame');
  const period = ended ? Math.max(1, endPeriods) : endPeriods + 1;

  const teams = {};
  for (const k of TEAMS) {
    const players = {};
    for (const p of game.teams[k].players) {
      players[p.id] = {
        points: 0, ft: 0, fg2: 0, fg3: 0,
        fouls: [], T: 0, U: 0, D: 0,
        out: false,
        played: Boolean(p.starter || p.in),
      };
    }
    teams[k] = {
      score: 0,
      byPeriod: {},
      marks: {}, // running-score number -> { pts, no, period }
      endAt: {}, // running-score number -> 'q' (end of period) | 'fin' (end of game)
      teamFouls: { 1: 0, 2: 0, 3: 0, 4: 0 }, // extra-period fouls are added to bucket 4
      extraFouls: 0,
      timeouts: [],
      players,
      coach: { all: [], C: 0, B: 0, D: 0, out: false },
      asst: { fouls: [], out: false },
    };
  }
  const noOf = (k, id) => game.teams[k].players.find((p) => p.id === id)?.no ?? '';

  let cur = 1;
  for (const ev of game.events) {
    const t = teams[ev.team];
    const period = cur;
    if (ev.t === 'score') {
      t.score += ev.pts;
      t.byPeriod[period] = (t.byPeriod[period] || 0) + ev.pts;
      t.marks[t.score] = { pts: ev.pts, no: noOf(ev.team, ev.player), period };
      const p = t.players[ev.player];
      if (p) {
        p.points += ev.pts;
        p.played = true;
        if (ev.pts === 1) p.ft++;
        else if (ev.pts === 2) p.fg2++;
        else p.fg3++;
      }
    } else if (ev.t === 'foul') {
      if (ev.who === 'coach' || ev.who === 'asst') {
        t.coach.all.push(ev);
        if (ev.who === 'asst') t.asst.fouls.push(ev);
        // An assistant's D disqualifies the assistant, not the head coach.
        if (ev.who === 'asst' && ev.type === 'D') t.asst.out = true;
        else if (ev.type === 'C' && ev.who === 'coach') t.coach.C++;
        else if (ev.type === 'D') t.coach.D++;
        else t.coach.B++;
        // Disqualified on: a D, two C, or three technicals in total.
        t.coach.out = t.coach.D > 0 || t.coach.C >= 2 || t.coach.C + t.coach.B >= 3;
      } else {
        const p = t.players[ev.player];
        if (p) {
          p.fouls.push(ev);
          p.played = true;
          if (TECHNICAL_TYPES.has(ev.type)) p[ev.type]++;
          // Out on: 5 fouls, a D, or two of T/U in any mix.
          p.out = p.fouls.length >= 5 || p.D > 0 || p.T + p.U >= 2;
        }
        if (TEAM_FOUL_TYPES.has(ev.type)) {
          t.teamFouls[Math.min(period, 4)]++;
          if (period > 4) t.extraFouls++;
        }
      }
    } else if (ev.t === 'timeout') {
      t.timeouts.push({ period, minute: ev.minute });
    } else if (ev.t === 'endPeriod') {
      cur++;
      for (const k of TEAMS) {
        const s = teams[k].score;
        if (s > 0 && teams[k].endAt[s] !== 'fin') teams[k].endAt[s] = 'q';
      }
    } else if (ev.t === 'endGame') {
      for (const k of TEAMS) if (teams[k].score > 0) teams[k].endAt[teams[k].score] = 'fin';
    }
  }

  const a = teams.A.score;
  const b = teams.B.score;
  const winner = ended && a !== b ? (a > b ? 'A' : 'B') : null;
  return { period, ended, teams, winner };
}

export function timeoutsUsed(team, period) {
  const g = timeoutGroup(period);
  return team.timeouts.filter((t) => g.match(t.period)).length;
}

/**
 * Points in each of periods 1-4, plus all extra periods combined.
 * A period still in progress reads as null so the sheet leaves its box blank.
 */
export function periodScores(team, period, ended) {
  const done = (p) => ended || p < period;
  const periods = [1, 2, 3, 4].map((p) => (done(p) ? (team.byPeriod[p] ?? 0) : null));
  const anyExtra = ended ? period >= 5 : period > 5;
  const extra = anyExtra
    ? Object.entries(team.byPeriod).reduce(
        (sum, [p, v]) => (Number(p) > 4 && done(Number(p)) ? sum + v : sum),
        0,
      )
    : null;
  return { periods, extra };
}

/** Problems worth confirming before an entry is added. Empty when it looks fine. */
export function warningsFor(game, d, ev) {
  const w = [];
  const team = d.teams[ev.team];
  const label = teamName(game, ev.team);
  if (d.ended) w.push('The game has already been closed. Undo the final entry to reopen it.');
  if ((ev.t === 'score' || (ev.t === 'foul' && ev.player)) && team.players[ev.player]?.out) {
    const no = game.teams[ev.team].players.find((p) => p.id === ev.player)?.no;
    w.push(`${label} #${no} is already out of the game (5 fouls or disqualified).`);
  }
  if (ev.t === 'foul' && ev.who !== 'player' && team.coach.out) {
    w.push(`${label}'s coach has already been disqualified.`);
  }
  if (ev.t === 'foul' && ev.who === 'asst' && team.asst.out) {
    w.push(`${label}'s assistant coach has already been disqualified.`);
  }
  if (ev.t === 'timeout') {
    const g = timeoutGroup(d.period);
    if (timeoutsUsed(team, d.period) >= g.allowed) {
      w.push(`${label} has already used all ${g.allowed} time-out${g.allowed > 1 ? 's' : ''} for the ${g.label}.`);
    }
  }
  return w;
}

/**
 * Setup problems worth confirming before scoring starts. None of them blocks:
 * rosters change late, and the sheet must record what actually happened.
 */
export function setupWarnings(game) {
  const w = [];
  for (const k of TEAMS) {
    const team = game.teams[k];
    const label = teamName(game, k);
    if (!team.name.trim()) w.push(`Team ${k} has no name.`);
    const listed = team.players.filter((p) => p.no.trim() || p.name.trim());
    if (!listed.length) {
      w.push(`${label} has no players entered.`);
      continue;
    }
    const seen = new Map();
    for (const p of listed) {
      const no = p.no.trim();
      if (no) seen.set(no, (seen.get(no) ?? 0) + 1);
    }
    for (const [no, n] of seen) if (n > 1) w.push(`${label}: shirt number ${no} is used ${n} times.`);
    const unnumbered = listed.filter((p) => !p.no.trim()).length;
    if (unnumbered) w.push(`${label}: ${unnumbered} player${unnumbered > 1 ? 's have' : ' has'} no shirt number.`);
    const starters = listed.filter((p) => p.starter).length;
    if (starters !== 5) w.push(`${label} has ${starters} starter${starters === 1 ? '' : 's'} ticked, not 5.`);
  }
  return w;
}

/** True while a game has entries and has not been closed. */
export const isOpen = (game) => Boolean(game?.events.length) && !derive(game).ended;

/** One human-readable line per event, with the running score after it. */
export function describeEvents(game) {
  const scores = { A: 0, B: 0 };
  let period = 1;
  return game.events.map((ev) => {
    const name = teamName(game, ev.team ?? 'A');
    const player = ev.player && game.teams[ev.team]?.players.find((p) => p.id === ev.player);
    const who = player ? `#${player.no}${player.name ? ' ' + player.name : ''}` : '';
    let text;
    switch (ev.t) {
      case 'score':
        scores[ev.team] += ev.pts;
        text = `${name} ${who} +${ev.pts} (${ev.pts === 1 ? 'free throw' : ev.pts === 2 ? '2-pt' : '3-pt'}) → ${scores.A}–${scores.B}`;
        break;
      case 'foul': {
        const target = ev.who === 'coach' ? 'coach' : ev.who === 'asst' ? 'assistant coach' : who;
        text = `${name} ${target} foul ${foulLabel(ev)}`;
        break;
      }
      case 'timeout':
        text = `${name} time-out${ev.minute !== '' && ev.minute != null ? ` (minute ${ev.minute})` : ''}`;
        break;
      case 'endPeriod':
        text = `End of ${periodName(period++).toLowerCase()} (${scores.A}–${scores.B})`;
        break;
      case 'endGame':
        text = `Game closed (${scores.A}–${scores.B})`;
        break;
      default:
        text = ev.t;
    }
    return { ev, text };
  });
}

/** Loose shape check for imported files. */
export function isGame(x) {
  return Boolean(
    x && typeof x === 'object' && Array.isArray(x.events) && x.info &&
      Array.isArray(x.teams?.A?.players) && Array.isArray(x.teams?.B?.players),
  );
}

// IDs are interpolated into HTML attributes, so anything from a file must match this.
const SAFE_ID = /^[A-Za-z0-9_-]{1,64}$/;
const BENCH_FOULS = { player: PLAYER_FOULS, coach: COACH_FOULS, asst: ['B', 'D'] };

const str = (v, max = 200) => (typeof v === 'string' || typeof v === 'number' ? String(v).slice(0, max) : '');
const obj = (v) => (v && typeof v === 'object' ? v : {});

/**
 * Rebuilds a game from untrusted data (an imported file or localStorage) field by
 * field: only known fields survive, text is coerced to strings, unsafe or repeated
 * IDs are replaced, and events that cannot be valid are dropped. Null when the
 * input is not a scoresheet at all.
 */
export function normalizeGame(x) {
  if (!isGame(x)) return null;
  const seen = new Set();
  const id = (v) => {
    const out = typeof v === 'string' && SAFE_ID.test(v) && !seen.has(v) ? v : uid();
    seen.add(out);
    return out;
  };

  const g = newGame();
  g.id = id(x.id);
  if (Number.isFinite(x.createdAt)) g.createdAt = x.createdAt;
  if (Number.isFinite(x.updatedAt)) g.updatedAt = x.updatedAt;
  for (const k of Object.keys(g.info)) if (k in x.info) g.info[k] = str(x.info[k]);
  const officials = obj(x.officials);
  for (const k of Object.keys(g.officials)) g.officials[k] = str(officials[k]);
  g.protest = str(x.protest);
  if (Number.isFinite(x.exportedAt)) g.exportedAt = x.exportedAt;

  // Old player id -> sanitized id, per team, so events stay attached to their player.
  const players = { A: new Map(), B: new Map() };
  for (const k of TEAMS) {
    const src = x.teams[k];
    const team = g.teams[k];
    team.name = str(src.name);
    team.coach = str(src.coach);
    team.assistant = str(src.assistant);
    team.players = src.players.filter((p) => p && typeof p === 'object').map((p) => {
      const pid = id(p.id);
      if (!players[k].has(p.id)) players[k].set(p.id, pid);
      return {
        id: pid,
        licence: str(p.licence, 40),
        name: str(p.name),
        no: str(p.no, 10),
        starter: p.starter === true,
        in: p.in === true,
      };
    });
    while (team.players.length < PLAYER_ROWS) team.players.push(newPlayer());
  }

  for (const e of x.events) {
    if (!e || typeof e !== 'object' || !TEAMS.includes(e.team)) continue;
    const base = {
      id: id(e.id),
      at: Number.isFinite(e.at) ? e.at : 0,
      period: Number.isInteger(e.period) && e.period > 0 ? e.period : 1,
      t: e.t,
      team: e.team,
    };
    // A player the roster no longer lists keeps the entry (and the team total) but loses the name.
    const player = players[e.team].get(e.player) ?? null;
    if (e.t === 'score') {
      if (![1, 2, 3].includes(e.pts)) continue;
      g.events.push({ ...base, player, pts: e.pts });
    } else if (e.t === 'foul') {
      if (!BENCH_FOULS[e.who]?.includes(e.type)) continue;
      const ft = [0, 1, 2, 3].includes(e.ft) ? e.ft : 0;
      g.events.push(e.who === 'player'
        ? { ...base, who: e.who, player, type: e.type, ft }
        : { ...base, who: e.who, type: e.type, ft });
    } else if (e.t === 'timeout') {
      g.events.push(e.minute == null ? base : { ...base, minute: str(e.minute, 4) });
    } else if (e.t === 'endPeriod' || e.t === 'endGame') {
      g.events.push(base);
    }
  }
  g.started = g.events.length > 0 || x.started === true;
  return g;
}

/* ------------------------------------------------------------------ saved teams */

// A saved team is copied into a game, never linked: editing or deleting it
// later leaves every game already scored untouched.
const MAX_TEAMS = 200;
const MAX_PLAYERS = 30;

/** The reusable part of a game's team: names and numbers, no IDs, starters or entries. */
export function teamTemplate(team) {
  return {
    name: team.name.trim(),
    coach: team.coach.trim(),
    assistant: team.assistant.trim(),
    players: team.players
      .filter((p) => p.no.trim() || p.name.trim())
      .map((p) => ({ no: p.no.trim(), name: p.name.trim(), licence: p.licence.trim() })),
  };
}

/** A game team from a saved one, with fresh player IDs and the usual empty rows. */
export function teamFromTemplate(t) {
  const team = newTeam();
  Object.assign(team, { name: t.name, coach: t.coach, assistant: t.assistant });
  team.players = t.players.map((p) => ({ ...newPlayer(), no: p.no, name: p.name, licence: p.licence }));
  while (team.players.length < PLAYER_ROWS) team.players.push(newPlayer());
  return team;
}

/** A saved team rebuilt from untrusted data, or null when it has no name. */
export function normalizeTeam(x) {
  const t = obj(x);
  const name = str(t.name).trim();
  if (!name) return null;
  const players = Array.isArray(t.players) ? t.players : [];
  return {
    name,
    coach: str(t.coach).trim(),
    assistant: str(t.assistant).trim(),
    players: players
      .map(obj)
      .map((p) => ({ no: str(p.no, 10).trim(), name: str(p.name).trim(), licence: str(p.licence, 40).trim() }))
      .filter((p) => p.no || p.name)
      .slice(0, MAX_PLAYERS),
  };
}

const sameName = (a, b) => a.name.toLocaleLowerCase() === b.name.toLocaleLowerCase();

/**
 * Saved teams with incoming ones added. A team with the same name (ignoring
 * case) is replaced, so a league file re-sent mid-season updates the rosters.
 */
export function mergeTeams(saved, incoming) {
  const out = saved.filter((t) => !incoming.some((n) => sameName(n, t)));
  for (const t of incoming) if (!out.some((o) => sameName(o, t))) out.push(t);
  return out.sort((a, b) => a.name.localeCompare(b.name)).slice(0, MAX_TEAMS);
}

export const LEAGUE_KIND = 'scoresheet-league';

/** What a league organiser sends scorers: the sheet heading and every team. */
export const leagueFile = (heading, teams) => ({ kind: LEAGUE_KIND, v: 1, heading, teams });

/** A league file rebuilt from untrusted data, or null when it is not one. */
export function normalizeLeague(x) {
  if (obj(x).kind !== LEAGUE_KIND || !Array.isArray(x.teams)) return null;
  return {
    heading: str(x.heading).trim(),
    teams: mergeTeams([], x.teams.map(normalizeTeam).filter(Boolean)),
  };
}

/* ------------------------------------------------------------------ moving address */

// Saved games belong to one web address. When the app moves, the old address
// hands its games and teams to the new one in the link it opens, after the #
// so they never reach a server. The new address rebuilds and confirms them.
const MAX_MOVED_GAMES = 500;

const toBase64Url = (bytes) => {
  let bin = '';
  for (let i = 0; i < bytes.length; i += 0x8000) bin += String.fromCharCode(...bytes.subarray(i, i + 0x8000));
  return btoa(bin).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
};

/** Games and saved teams packed into URL-safe text. */
export const packMove = ({ games, teams }) => toBase64Url(new TextEncoder().encode(JSON.stringify({ games, teams })));

/** Games and saved teams from packed text, rebuilt like any import; empty when unreadable. */
export function unpackMove(text) {
  try {
    const bin = atob(String(text).replace(/-/g, '+').replace(/_/g, '/'));
    const x = obj(JSON.parse(new TextDecoder().decode(Uint8Array.from(bin, (c) => c.charCodeAt(0)))));
    const games = (Array.isArray(x.games) ? x.games : []).slice(0, MAX_MOVED_GAMES).map(normalizeGame).filter(Boolean);
    const teams = mergeTeams([], (Array.isArray(x.teams) ? x.teams : []).map(normalizeTeam).filter(Boolean));
    return { games, teams };
  } catch {
    return { games: [], teams: [] };
  }
}

/** Worth moving: anything scored, or with a team typed in. */
export const hasContent = (g) => g.events.length > 0 || Boolean(g.teams.A.name.trim() || g.teams.B.name.trim());

/* ------------------------------------------------------------------ demo game */

/**
 * A made-up game stopped early in the third period, for trying the app: both
 * rosters, two closed periods with fouls and time-outs, and play under way.
 * Same every time; no real league, club or player.
 */
export function sampleGame() {
  const g = newGame();
  g.id = 'demo-game';
  Object.assign(g.info, {
    heading: 'Demo League', competition: 'Men', gameNo: '1', place: 'Riverside Hall', date: '2026-07-18',
    time: '18:30', referee: 'A. Mensah', umpire1: 'B. Novak',
  });
  Object.assign(g.officials, { scorekeeper: 'C. Diaz', timekeeper: 'D. Ito' });
  const rosters = {
    A: ['Hawks', 'P. Grant', [['4', 'Sam Okoro'], ['7', 'Lee Park'], ['9', 'Ana Ruiz'], ['11', 'Tom Hale'], ['12', 'Ben Cole'], ['14', 'Max Reid'], ['15', 'Ivo Lund'], ['21', 'Raj Patel']]],
    B: ['Lions', 'M. Silva', [['5', 'Jo Banks'], ['6', 'Kai Moss'], ['8', 'Eli Ford'], ['10', 'Noa Kerr'], ['13', 'Dan Vale'], ['17', 'Ray Ames'], ['20', 'Uri Cohen'], ['23', 'Leo Shaw']]],
  };
  for (const k of TEAMS) {
    const [name, coach, players] = rosters[k];
    Object.assign(g.teams[k], { name, coach });
    g.teams[k].players.forEach((p, i) => (p.id = `demo${k}${i}`));
    players.forEach(([no, pname], i) => Object.assign(g.teams[k].players[i], { no, name: pname, starter: i < 5 }));
  }

  let n = 0;
  let period = 1;
  const add = (e) => g.events.push({ id: `demo-${++n}`, at: 0, period, ...e });
  const pid = (k, no) => g.teams[k].players.find((p) => p.no === no).id;
  const score = (k, no, pts) => add({ t: 'score', team: k, player: pid(k, no), pts });
  const foul = (k, no, type, ft = 0) => add({ t: 'foul', who: 'player', team: k, player: pid(k, no), type, ft });
  const endPeriod = () => {
    add({ t: 'endPeriod', team: 'A' });
    period++;
  };

  // Period 1
  score('A', '4', 2); score('B', '6', 2); score('A', '7', 3); foul('B', '8', 'P');
  score('B', '5', 3); score('A', '9', 2); foul('A', '11', 'P', 2); score('B', '10', 1);
  score('B', '10', 1); add({ t: 'timeout', team: 'A', minute: '7' }); score('A', '12', 2); score('B', '13', 2);
  score('A', '4', 2); endPeriod();
  // Period 2
  score('B', '17', 3); score('A', '14', 2); foul('B', '6', 'P'); score('A', '7', 2);
  add({ t: 'foul', who: 'coach', team: 'B', type: 'C', ft: 1 }); score('A', '9', 1);
  score('B', '5', 2); add({ t: 'timeout', team: 'B', minute: '4' }); score('A', '11', 3);
  foul('A', '4', 'P'); score('B', '8', 2); score('A', '21', 2); score('B', '10', 2); endPeriod();
  // Period 3, under way
  score('A', '7', 2); score('B', '6', 3); foul('B', '13', 'U', 2); score('A', '4', 1);
  score('A', '4', 1); add({ t: 'timeout', team: 'A', minute: '2' }); score('B', '20', 2);
  g.started = true;
  return g;
}
