// Assembles retired/public: what the old app's addresses (Firebase Hosting and
// GitHub Pages) serve now that the app lives at HOME. Reuses the app's own
// model.js and config.js so the hand-over uses exactly the app's move format.
import { cp, mkdir, rm } from 'node:fs/promises';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..');
const SRC = join(ROOT, 'retired');
const OUT = join(SRC, 'public');

await rm(OUT, { recursive: true, force: true });
await mkdir(OUT, { recursive: true });
for (const f of ['index.html', 'move.js', 'sw.js']) await cp(join(SRC, f), join(OUT, f));
// GitHub Pages serves 404.html for any old path, such as a bookmarked /app.js.
await cp(join(SRC, 'index.html'), join(OUT, '404.html'));
await cp(join(ROOT, 'app', 'model.js'), join(OUT, 'model.js'));
await cp(join(ROOT, 'config.js'), join(OUT, 'config.js'));
console.log('retired/public: index.html, 404.html, move.js, model.js, config.js, sw.js');
