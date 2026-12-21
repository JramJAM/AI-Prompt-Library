// SPDX-FileCopyrightText: 2026 JramJAM
// SPDX-License-Identifier: LicenseRef-MIT-Commons-Clause-1.0
function isLibrary(value) {
  return value?.format === 'ai-prompt-library' && value.schemaVersion === 1 &&
    Number.isSafeInteger(value.revision) && value.revision >= 0 &&
    ['categories', 'folders', 'prompts', 'stories'].every(key => Array.isArray(value[key]));
}

// A lost response can mean that the write already succeeded. Never replay it.
export async function requestLibrary({ revision, command, shutdown = false } = {}) {
  const post = command !== undefined || shutdown;
  let url = shutdown ? '/api/shutdown' : '/api/library';
  if (!post && Number.isSafeInteger(revision)) url += '?revision=' + revision;
  const options = { signal: AbortSignal.timeout?.(post ? 60000 : 15000), cache: 'no-store' };
  if (post) {
    options.method = 'POST';
    options.headers = { 'Content-Type': 'application/json', 'X-Prompt-Library': '1' };
    options.body = JSON.stringify(command ?? {});
  }
  let response, body;
  try {
    response = await fetch(url, options);
    body = await response.json();
  } catch {
    throw new Error(post ? 'The change could not be confirmed. Check the library before trying again.'
      : 'Could not reach the library. Check that the app is running and try again.');
  }
  if (response.status === 409 && isLibrary(body?.library)) return { conflict: true, library: body.library, error: body.error };
  if (!response.ok) throw new Error(body?.error || 'The library is unavailable. Try again.');
  if (shutdown && body?.stopping === true) return body;
  if (!post && Number.isSafeInteger(revision) && body?.unchanged === true) return body;
  if (shutdown || !isLibrary(post ? body?.library : body)) {
    throw new Error('Unexpected response. Check that you opened the right library.');
  }
  return body;
}
