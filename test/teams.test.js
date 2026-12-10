// Saved teams and the league file: copied into games, never linked, and
// rebuilt field by field when they come from a file.
import test from 'node:test';
import assert from 'node:assert/strict';

import {
  newGame, uid, derive, normalizeGame, PLAYER_ROWS,
  teamTemplate, teamFromTemplate, normalizeTeam, mergeTeams, leagueFile, normalizeLeague,
} from '../app/model.js';

function hawks() {
  const g = newGame();
  const t = g.teams.A;
  Object.assign(t, { name: ' Hawks ', coach: 'P. Grant', assistant: '' });
  Object.assign(t.players[0], { no: '7', name: 'Ada', licence: 'L1', starter: true });
  Object.assign(t.players[1], { no: '9', name: 'Bea' });
  return g;
}

test('a saved team keeps names and numbers but no IDs, starters or empty rows', () => {
  const t = teamTemplate(hawks().teams.A);
  assert.deepEqual(t, {
    name: 'Hawks', coach: 'P. Grant', assistant: '',
    players: [{ no: '7', name: 'Ada', licence: 'L1' }, { no: '9', name: 'Bea', licence: '' }],
  });
});

test('loading a saved team gives fresh player IDs and the usual empty rows', () => {
  const t = teamTemplate(hawks().teams.A);
  const a = teamFromTemplate(t);
  const b = teamFromTemplate(t);
  assert.equal(a.players.length, PLAYER_ROWS);
  assert.equal(a.players[0].name, 'Ada');
  assert.equal(a.players[0].starter, false, 'starters are picked per game');
  assert.notEqual(a.players[0].id, b.players[0].id, 'two games never share a player ID');
});

test('a game scored with a loaded team is not changed by editing the saved team', () => {
  const t = teamTemplate(hawks().teams.A);
  const g = newGame();
  g.teams.A = teamFromTemplate(t);
  g.events.push({ id: uid(), at: 0, period: 1, t: 'score', team: 'A', player: g.teams.A.players[0].id, pts: 2 });
  t.players[0].name = 'Changed';
  assert.equal(g.teams.A.players[0].name, 'Ada');
  assert.equal(derive(g).teams.A.players[g.teams.A.players[0].id].points, 2);
});

test('saving a team with the same name replaces it, ignoring case, and the list stays sorted', () => {
  const saved = [{ name: 'Lions', players: [] }, { name: 'Hawks', players: [{ no: '1' }] }];
  const out = mergeTeams(saved, [{ name: 'HAWKS', players: [] }, { name: 'Bulls', players: [] }]);
  assert.deepEqual(out.map((t) => t.name), ['Bulls', 'HAWKS', 'Lions']);
  assert.deepEqual(out[1].players, []);
});

test('a league file round-trips: heading and teams', () => {
  const t = teamTemplate(hawks().teams.A);
  const file = JSON.parse(JSON.stringify(leagueFile('City Summer League', [t])));
  assert.deepEqual(normalizeLeague(file), { heading: 'City Summer League', teams: [t] });
});

test('a league file is rebuilt field by field and junk is dropped', () => {
  const out = normalizeLeague({
    kind: 'scoresheet-league',
    heading: 42,
    teams: [
      { name: 'Hawks', coach: { x: 1 }, players: [{ no: 7, name: 'Ada', extra: 'x' }, null, { no: '', name: '' }], evil: true },
      { name: '   ', players: [] },
      'junk',
    ],
  });
  assert.deepEqual(out, {
    heading: '42',
    teams: [{ name: 'Hawks', coach: '', assistant: '', players: [{ no: '7', name: 'Ada', licence: '' }] }],
  });
  assert.equal(normalizeTeam({ name: 'x'.repeat(500) }).name.length, 200);
});

test('a game file is not a league file, and a league file is not a game', () => {
  assert.equal(normalizeLeague(newGame()), null);
  assert.equal(normalizeLeague(null), null);
  assert.equal(normalizeGame(leagueFile('', [])), null);
});

test('when a game was last exported survives saving and import', () => {
  const g = newGame();
  assert.equal(g.exportedAt, 0);
  g.exportedAt = 1234;
  assert.equal(normalizeGame(JSON.parse(JSON.stringify(g))).exportedAt, 1234);
});
