// Serves the built game and its server: npm run build, then npm start.
import { createReadStream, statSync } from 'node:fs';
import { createServer } from 'node:http';
import { dirname, extname, join, normalize, sep } from 'node:path';
import { openApi, serve } from './node';

const root = join(process.cwd(), 'dist'), scores = process.env.SCORES ?? 'data/scores.db', api = openApi(scores, process.env.RACES ?? join(dirname(scores), 'races.db')), port = Number(process.env.PORT) || 8080;
const types: Record<string, string> = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript', '.css': 'text/css', '.mp3': 'audio/mpeg', '.webp': 'image/webp', '.jpg': 'image/jpeg', '.png': 'image/png', '.glb': 'model/gltf-binary', '.json': 'application/json', '.wasm': 'application/wasm' };
createServer((req, res) => {
  if (req.url?.startsWith('/api/')) { serve(api, req, res).catch(e => { console.error(e); res.destroy(); }); return; }
  let file = root;
  try {
    const path = normalize(decodeURIComponent((req.url ?? '/').split('?')[0])); file = join(root, path.endsWith(sep) ? path + 'index.html' : path);
    if (!file.startsWith(root + sep) || !statSync(file).isFile()) throw new Error('missing');
  } catch { res.writeHead(404); res.end('Not found'); return; }
  res.writeHead(200, { 'content-type': types[extname(file)] ?? 'application/octet-stream', 'cache-control': file.includes(`${sep}assets${sep}`) ? 'public, max-age=31536000, immutable' : 'no-cache' });
  createReadStream(file).pipe(res);
}).listen(port, () => console.log(`Last Second is on http://localhost:${port}`));
