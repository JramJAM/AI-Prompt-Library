import { createServer } from 'node:http';
import { readFileSync } from 'node:fs';
import { libraryRequest } from './store.mjs';

const port = Number(process.env.PROMPT_LIBRARY_PORT || 8765);
const assets = new Map([
  ['/modern-color-schemes.json', ['modern-color-schemes.json', 'application/json; charset=utf-8']],
  ['/appearance.js', ['appearance.js', 'text/javascript; charset=utf-8']],
  ['/', ['index.html', 'text/html; charset=utf-8']],
  ['/style.css', ['style.css', 'text/css; charset=utf-8']],
  ['/app.js', ['app.js', 'text/javascript; charset=utf-8']],
  ['/context-menu.js', ['context-menu.js', 'text/javascript; charset=utf-8']],
  ['/text.js', ['text.js', 'text/javascript; charset=utf-8']],
]);

function json(response, code, body) {
  response.writeHead(code, { 'Content-Type': 'application/json; charset=utf-8' });
  response.end(JSON.stringify(body));
}

async function readBody(request) {
  const limit = 64 * 1024 * 1024;
  let size = 0;
  let chunks = [];
  for await (const chunk of request) {
    size += chunk.length;
    if (size <= limit) chunks.push(chunk);
    else chunks = [];
  }
  if (size > limit) throw Object.assign(new Error('This import exceeds 64 MB.'), { status: 413 });
  try {
    return JSON.parse(Buffer.concat(chunks).toString('utf8'));
  } catch {
    throw Object.assign(new Error('The request is not valid JSON.'), { status: 400 });
  }
}

const server = createServer(async (request, response) => {
  response.setHeader('Cache-Control', 'no-store');
  response.setHeader('X-Content-Type-Options', 'nosniff');
  response.setHeader('Referrer-Policy', 'no-referrer');
  response.setHeader('Content-Security-Policy', "default-src 'self'; frame-ancestors 'none'; base-uri 'none'; form-action 'self'");

  try {
    const pathname = new URL(request.url, 'http://localhost').pathname;
    if (pathname === '/api/library' && request.method === 'GET') {
      const result = await libraryRequest();
      json(response, result.status, result.body);
      return;
    }
    if (['/api/library', '/api/shutdown'].includes(pathname) && request.method === 'POST') {
      if (request.headers['x-prompt-library'] !== '1' || !request.headers['content-type']?.startsWith('application/json')) {
        json(response, 403, { error: 'Open AI Prompt Library in your browser to make changes.' });
        return;
      }
      const command = await readBody(request);
      if (pathname === '/api/shutdown') {
        response.setHeader('Connection', 'close');
        server.close();
        // Let pending saves finish, but bound the wait for stalled connections.
        setTimeout(() => server.closeAllConnections(), 5000).unref();
        json(response, 200, { stopping: true });
        return;
      }
      const result = await libraryRequest(command);
      json(response, result.status, result.body);
      return;
    }

    const asset = assets.get(pathname);
    if (asset && ['GET', 'HEAD'].includes(request.method)) {
      const [file, type] = asset;
      const contents = readFileSync(new URL(`./public/${file}`, import.meta.url));
      response.writeHead(200, { 'Content-Type': type, 'Content-Length': contents.length });
      response.end(request.method === 'HEAD' ? undefined : contents);
      return;
    }
    json(response, 404, { error: 'Page not found.' });
  } catch (error) {
    const status = error.status || 500;
    if (status === 500) console.error(error);
    json(response, status, { error: status === 500 ? 'The library could not save this change. Check the server log.' : error.message });
  }
});

server.listen(port, '127.0.0.1', () => {
  const clean = () => libraryRequest().catch(console.error);
  clean();
  setInterval(clean, 60000).unref();
});
