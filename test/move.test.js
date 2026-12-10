// Moving to a new address: the old one packs its games and teams into the
// link, the new one rebuilds them like any other import.
import test from 'node:test';
import assert from 'node:assert/strict';

import { newGame, uid, packMove, unpackMove, hasContent } from '../app/model.js';

function played() {
  const g = newGame();
  g.teams.A.name = 'Łódź Hawks';
  Object.assign(g.teams.A.players[0], { no: '7', name: 'José Müller' });
  g.events.push({ id: uid(), at: 1, period: 1, t: 'score', team: 'A', player: g.teams.A.players[0].id, pts: 2 });
  return g;
}

test('games and teams survive the move, accented names included', () => {
  const g = played();
  const teams = [{ name: 'Lions', coach: '', assistant: '', players: [{ no: '4', name: 'Ève', licence: '' }] }];
  const packed = packMove({ games: [g], teams });
  assert.match(packed, /^[A-Za-z0-9_-]+$/, 'safe to put in a link');
  const out = unpackMove(packed);
  assert.equal(out.games.length, 1);
  assert.equal(out.games[0].id, g.id, 'the same game, so moving twice does not duplicate it');
  assert.equal(out.games[0].teams.A.players[0].name, 'José Müller');
  assert.equal(out.games[0].events.length, 1);
  assert.deepEqual(out.teams, teams);
});

test('a broken or hostile link adds nothing that is not a valid game', () => {
  assert.deepEqual(unpackMove('not base64 at all!'), { games: [], teams: [] });
  assert.deepEqual(unpackMove(''), { games: [], teams: [] });
  const junk = packMove({ games: [{ id: '<img>' }, null, 'x'], teams: [{ name: '' }, 5] });
  assert.deepEqual(unpackMove(junk), { games: [], teams: [] });
  const g = played();
  g.teams.A.name = '<script>';
  const [back] = unpackMove(packMove({ games: [g], teams: [] })).games;
  assert.equal(back.teams.A.name, '<script>', 'kept as text; escaped wherever it is shown');
});

test('only games with something in them are worth moving', () => {
  assert.equal(hasContent(newGame()), false);
  const named = newGame();
  named.teams.B.name = 'Lions';
  assert.equal(hasContent(named), true);
  assert.equal(hasContent(played()), true);
});
