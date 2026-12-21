// SPDX-FileCopyrightText: 2026 JramJAM
// SPDX-License-Identifier: LicenseRef-MIT-Commons-Clause-1.0
import { listen, logFailure, stopServer } from './http-server.mjs';
import { closeLibrary } from './store.mjs';

const foreground = process.argv.includes('--foreground');
const port = process.env.PROMPT_LIBRARY_PORT || '8765';
if (!/^\d{1,5}$/.test(port) || Number(port) > 65535) {
  logFailure('PROMPT_LIBRARY_PORT must be a valid port number.');
  process.exitCode = 1;
} else {
  try {
    const server = await listen(Number(port));
    server.once('close', closeLibrary);
    if (foreground || process.platform === 'linux') {
      process.once('SIGINT', () => stopServer(server));
      process.once('SIGTERM', () => stopServer(server));
    }
    if (foreground) {
      console.log(`JAM AI Prompt Library is running at http://127.0.0.1:${server.address().port}/`);
      console.log('Press Ctrl+C to stop the server.');
    } else if (Number(port) === 0) console.log(server.address().port);
  } catch {
    logFailure('Cannot start the local server. Check whether another application is using this port.');
    process.exitCode = 1;
  }
}
