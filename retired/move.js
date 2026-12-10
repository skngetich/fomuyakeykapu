// The old app's addresses now only hand over to the new one. Games saved here
// (under the old app's storage key) travel in the link's fragment, never to a
// server; the new address rebuilds them and asks before adding them.
import { HOME } from './config.js';
import { normalizeGame, packMove, hasContent } from './model.js';

const OLD_KEY = 'fiba.games.v1';

let games = [];
try {
  const saved = JSON.parse(localStorage.getItem(OLD_KEY) || '[]');
  games = (Array.isArray(saved) ? saved : []).map(normalizeGame).filter((g) => g && hasContent(g));
} catch {
  /* unreadable storage: nothing to move */
}

const go = document.getElementById('go');
if (games.length) {
  const n = games.length;
  const moving = document.getElementById('moving');
  moving.hidden = false;
  moving.textContent = `${n} game${n === 1 ? ' is' : 's are'} saved on this phone at the old address. Bring ${n === 1 ? 'it' : 'them'} with you:`;
  go.textContent = `Move my game${n === 1 ? '' : 's'}`;
  go.href = `${HOME}/app/#move=${packMove({ games, teams: [] })}`;
} else {
  location.replace(`${HOME}/`);
}
