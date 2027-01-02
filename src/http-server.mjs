// SPDX-FileCopyrightText: 2026 JramJAM
// SPDX-License-Identifier: LicenseRef-MIT-Commons-Clause-1.0
import { createHash } from 'node:crypto';
import { appendFileSync, lstatSync, mkdirSync } from 'node:fs';
import { readFile } from 'node:fs/promises';
import { once } from 'node:events';
import { createServer } from 'node:http';
import { resolve } from 'node:path';
import { assets, assetURL, checkAssets } from './assets.mjs';
import { dataDirectory, libraryRequest, stateDirectory, storageRoutes } from './store.mjs';

const foreground = process.argv.includes('--foreground');
const paths = [process.env.PROMPT_LIBRARY_DEV_SOURCE || import.meta.dirname, dataDirectory].join('\n');
export const instance = createHash('sha256').update(process.platform === 'linux' ? paths : paths.toLowerCase()).digest('hex');

export function logFailure(message) {
  if (foreground) console.error(message);
  // Write only fixed diagnostics, never request bodies, system errors or paths.
  try {
    mkdirSync(stateDirectory, { recursive: true, mode: 0o700 });
    const path = resolve(stateDirectory, 'server-error.log');
    const log = lstatSync(path, { throwIfNoEntry: false });
    if (log && (!log.isFile() || log.nlink !== 1)) return;
    appendFileSync(path, new Date().toISOString() + ' ' + message + '\n', {
      flag: log?.size >= 64 * 1024 ? 'w' : 'a', mode: 0o600,
    });
  } catch { if (!foreground) console.error(message); }
}

function json(response, code, body) {
  response.writeHead(code, { 'Content-Type': 'application/json; charset=utf-8' });
  response.end(JSON.stringify(body));
}

// Allow local access and the documented Tailscale Serve forwarding mode.
const local = /^(127\.0\.0\.1|localhost)(:\d{1,5})?$/i;
const tailnet = /^(?:[a-z\d-]+\.)+ts\.net(:\d{1,5})?$/i;
const shortName = /^[a-z\d-]+(:\d{1,5})?$/i;
function trustedRequest({ headers }) {
  const host = headers.host;
  // HTTP Serve also supports the short MagicDNS name. Only accept it when
  // the forwarding host agrees. Do not accept arbitrary external hostnames.
  const forwarded = headers['x-forwarded-host']?.toLowerCase();
  const forwardedHost = forwarded && (tailnet.test(forwarded) || shortName.test(forwarded));
  if (!host || (!local.test(host) && !tailnet.test(host) &&
      !(forwardedHost && host.toLowerCase() === forwarded))) return false;
  if (headers['sec-fetch-site'] === 'cross-site' && headers['sec-fetch-mode'] !== 'navigate') return false;
  if (!headers.origin) return true;
  if (!URL.canParse(headers.origin)) return false;
  const origin = new URL(headers.origin);
  if (!['http:', 'https:'].includes(origin.protocol)) return false;
  return origin.host === host.toLowerCase() ||
    (local.test(host) && forwardedHost && origin.host === forwarded);
}

async function readBody(request) {
  // Allow room around a 64 MiB import for the command and revision.
  const limit = 64 * 1024 * 1024 + 1024;
  const tooLarge = () => Object.assign(new Error('This request exceeds 64 MB.'), { status: 413 });
  if (Number(request.headers['content-length']) > limit) throw tooLarge();
  let size = 0;
  const chunks = [];
  for await (const chunk of request) {
    size += chunk.length;
    if (size > limit) throw tooLarge();
    chunks.push(chunk);
  }
  try {
    return JSON.parse(new TextDecoder('utf-8', { fatal: true }).decode(Buffer.concat(chunks)));
  } catch {
    throw Object.assign(new Error('The request is not valid JSON.'), { status: 400 });
  }
}

async function handle(request, response) {
  response.setHeader('Cache-Control', 'no-store');
  response.setHeader('X-Content-Type-Options', 'nosniff');
  response.setHeader('Referrer-Policy', 'no-referrer');
  response.setHeader('Cross-Origin-Resource-Policy', 'same-origin');
  response.setHeader('Content-Security-Policy', "default-src 'self'; frame-ancestors 'none'; base-uri 'none'; form-action 'none'");
  try {
    const { pathname, searchParams } = new URL(request.url, 'http://localhost');
    if (!trustedRequest(request)) return json(response, 403, { error: 'Open the library from its launcher or Tailscale Serve address.' });
    if (pathname === '/api/status' && request.method === 'GET' && local.test(request.headers.host)) {
      return json(response, 200, { instance });
    }
    const storage = storageRoutes.get(pathname);
    if (storage && request.method === 'GET') {
      const result = await storage(undefined, searchParams.get('revision'));
      return json(response, result.status, result.body);
    }
    if ((storage || pathname === '/api/shutdown') && request.method === 'POST') {
      if (request.headers['x-prompt-library'] !== '1' || !/^application\/json(?:\s*;|$)/i.test(request.headers['content-type'])) {
        return json(response, 403, { error: 'Open JAM Prompt Library in your browser to make changes.' });
      }
      const command = await readBody(request);
      if (pathname === '/api/shutdown') {
        if (command?.instance !== undefined && command.instance !== instance) {
          return json(response, 409, { error: 'This is a different library.' });
        }
        response.setHeader('Connection', 'close');
        stopServer(this);
        return json(response, 200, { stopping: true });
      }
      // A forwarded browser may edit entries but cannot choose files on the host.
      if (command?.action === 'sharing' && (!local.test(request.headers.host) ||
          request.headers['x-forwarded-host'] || request.headers['x-forwarded-for'] ||
          request.headers.forwarded || request.headers['tailscale-user-login'])) {
        return json(response, 403, { error: 'Manage shared files on the computer running this library.' });
      }
      const result = await storage(command);
      if (result.status >= 500) logFailure('Storage unavailable. Check free disk space and data folder permissions.');
      return json(response, result.status, result.body);
    }
    const asset = assets.get(pathname);
    if (asset && ['GET', 'HEAD'].includes(request.method)) {
      if (pathname === '/') {
        try { await checkAssets(); }
        catch {
          logFailure('Application files are missing or inaccessible.');
          response.writeHead(500, { 'Content-Type': 'text/plain; charset=utf-8' });
          return response.end('JAM Prompt Library could not load. Extract the entire application folder and check its permissions. Keep your original data folder safe.');
        }
      }
      const [file, type] = asset;
      const contents = await readFile(assetURL(file));
      response.writeHead(200, { 'Content-Type': type, 'Content-Length': contents.length });
      return response.end(request.method === 'HEAD' ? undefined : contents);
    }
    json(response, 404, { error: 'Page not found.' });
  } catch (error) {
    const status = error.status || (error.code === 'ERR_INVALID_URL' ? 400 : 500);
    if (status === 500) logFailure('Request failed. Check the application files and data folder permissions.');
    const message = { 400: 'The request is invalid.', 413: 'This request exceeds 64 MB.' }[status];
    json(response, status, { error: message ?? 'Cannot read application files. Check that the entire application was extracted.' });
  }
}

// A fresh listener per start keeps the old drain timeout away from a restart.
// The desktop owns its storage worker independently of the HTTP listener.
export function stopServer(server) {
  if (!server.listening) return;
  server.close();
  const timeout = setTimeout(() => server.closeAllConnections(), 4000);
  timeout.unref();
  server.once('close', () => clearTimeout(timeout));
}

export async function listen(port) {
  const server = createServer({ requestTimeout: 60_000, headersTimeout: 10_000 }, handle);
  server.listen(port, '127.0.0.1');
  await once(server, 'listening');
  server.on('error', () => logFailure('Local server error. Check the port and try again.'));
  const clean = async () => {
    const result = await libraryRequest(undefined, 'maintenance');
    if (result.status >= 400) logFailure('Library unavailable. Open the library for recovery instructions.');
  };
  clean();
  const maintenance = setInterval(clean, 60_000);
  maintenance.unref();
  server.once('close', () => clearInterval(maintenance));
  return server;
}
