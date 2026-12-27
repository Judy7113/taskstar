import { createServer } from 'node:http';
import { writeFile, mkdir } from 'node:fs/promises';
import { build } from 'esbuild';
const root = new URL('..', import.meta.url), OK = ['star.webp', 'walk.webp', 'party.webp', 'planet.webp', ...['summer', 'spring', 'autumn', 'winter', 'clear', 'snow', 'bow', 'met', 'aur'].map((k) => `v-${k}.webp`)];
const js = async (n) => (await build({ entryPoints: [new URL(`tools/${n}.js`, root).pathname.replace(/^\/(\w:)/, '$1')], bundle: true, format: 'esm', write: false })).outputFiles[0].contents;
createServer(async (q, s) => {
  if (q.method === 'POST') { const n = q.url.slice(6); if (!OK.includes(n)) return s.writeHead(400).end(); const b = []; for await (const d of q) b.push(d); await mkdir(new URL('img/', root), { recursive: true }); await writeFile(new URL('img/' + n, root), Buffer.concat(b)); return s.end('ok'); }
  const a = q.url === '/a.js' ? 'boot-art' : q.url === '/v.js' ? 'views' : ''; if (a) { s.setHeader('content-type', 'text/javascript'); try { return s.end(await js(a)); } catch (e) { return s.end('document.body.append(' + JSON.stringify(String(e)) + ')'); } }
  s.setHeader('content-type', 'text/html'); s.end(`<!doctype html><meta charset=utf-8><body><script type=module src=/${q.url.startsWith('/views') ? 'v' : 'a'}.js></script>`);
}).listen(8794, '127.0.0.1', () => console.log('http://127.0.0.1:8794'));
