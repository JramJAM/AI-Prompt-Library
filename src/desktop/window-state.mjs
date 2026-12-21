// SPDX-FileCopyrightText: 2026 JramJAM
// SPDX-License-Identifier: LicenseRef-MIT-Commons-Clause-1.0
import { copyFile, readFile, rename, unlink, writeFile } from 'node:fs/promises';
import { constants } from 'node:fs';
import { randomUUID } from 'node:crypto';

function valid(state) {
  return state && ['x', 'y', 'width', 'height'].every(key =>
    Number.isInteger(state[key]) && Math.abs(state[key]) <= 100000) &&
    state.width > 0 && state.height > 0 && typeof state.maximized === 'boolean';
}

// Electron reports both normal bounds and work areas in device-independent pixels.
export function fitWindow(state, screen) {
  const saved = valid(state);
  const area = (saved ? screen.getDisplayMatching(state) : screen.getPrimaryDisplay()).workArea;
  const width = Math.min(area.width, Math.max(360, saved ? state.width : 1300));
  const height = Math.min(area.height, Math.max(340, saved ? state.height : 840));
  const position = (axis, space) => area[axis] + (saved
    ? Math.min(space, Math.max(0, state[axis] - area[axis])) : Math.floor(space / 2));
  return { x: position('x', area.width - width), y: position('y', area.height - height), width, height };
}

export async function readWindowState(path) {
  try {
    const state = JSON.parse(await readFile(path, 'utf8'));
    if (valid(state)) return state;
  } catch (error) {
    if (error.code === 'ENOENT') return;
    if (!(error instanceof SyntaxError)) throw error;
  }
  // Keep a damaged preference file intact when replacing it with new bounds.
  await copyFile(path, path + '.' + randomUUID() + '.bak', constants.COPYFILE_EXCL);
}

export async function writeWindowState(path, state) {
  if (!valid(state)) throw new Error('Invalid window dimensions.');
  const pending = path + '.' + randomUUID() + '.tmp';
  try {
    await writeFile(pending, JSON.stringify(state), { flag: 'wx', flush: true });
    await rename(pending, path);
  } catch (error) {
    if (error.code !== 'EEXIST') await unlink(pending).catch(() => {});
    throw error;
  }
}
