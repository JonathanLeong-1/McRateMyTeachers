import http from 'node:http';
import { readFile } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import { spawn } from 'node:child_process';

const root = new URL('./', import.meta.url);
const allowed = new Map([['/', ['index.html', 'text/html']], ['/index.html', ['index.html', 'text/html']], ['/styles.css', ['styles.css', 'text/css']], ['/app.js', ['app.js', 'text/javascript']], ['/model.js', ['model.js', 'text/javascript']]]);
const port = Number(process.env.PORT || 4173);
const server = http.createServer(async (req, res) => {
  const route = allowed.get(new URL(req.url, 'http://localhost').pathname);
  if (!route || !['GET', 'HEAD'].includes(req.method)) { res.writeHead(404); return res.end('Not found'); }
  try {
    const data = await readFile(new URL(route[0], root));
    res.writeHead(200, { 'Content-Type': `${route[1]}; charset=utf-8`, 'Cache-Control': 'no-store', 'X-Content-Type-Options': 'nosniff', 'Content-Security-Policy': "default-src 'self'; img-src 'self' data:; style-src 'self'; script-src 'self'; connect-src 'self'; base-uri 'none'; frame-ancestors 'none'" });
    res.end(req.method === 'HEAD' ? undefined : data);
  } catch { res.writeHead(500); res.end('Could not read application file'); }
});
server.on('error', error => { console.error(error.code === 'EADDRINUSE' ? `Port ${port} is in use. Try PORT=4174 npm start.` : error.message); process.exit(1); });
server.listen(port, '127.0.0.1', () => {
  const url = `http://127.0.0.1:${port}`;
  console.log(`McRateMyTeachers\nLocal: ${url}\nProject: ${fileURLToPath(root)}\nPress Ctrl+C to stop.`);
  if (process.argv.includes('--open') && process.platform === 'darwin') {
    const opener = spawn('/usr/bin/open', [url], { stdio:'ignore' });
    opener.on('error', () => console.log(`Open ${url} in your browser.`));
  }
});
