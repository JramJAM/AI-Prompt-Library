// SPDX-FileCopyrightText: 2026 JramJAM
// SPDX-License-Identifier: LicenseRef-MIT-Commons-Clause-1.0
const prefix = 'ai-prompt-edit:';
const text = value => typeof value === 'string';
const id = value => text(value) && /^[A-Za-z0-9_-]{1,80}$/.test(value);
const choice = value => value === null || id(value);
const fields = value => text(value?.title) && text(value.prompt) && text(value.template) &&
  choice(value.categoryId) && choice(value.folderId);

function validDraft({ time, kind, value }) {
  if (!Number.isSafeInteger(time) || !Number.isFinite(new Date(time).getTime()) || !value) return false;
  if (kind === 'prompt') return choice(value.id) && fields(value.fields) && fields(value.initial);
  if (kind !== 'story') return false;
  if (value.action === 'createStory' || value.action === 'renameStory') {
    return text(value.title) && (value.action === 'createStory' || id(value.storyId));
  }
  return (value.action === 'addStep' || (value.action === 'editStep' && id(value.stepId))) &&
    id(value.storyId) && text(value.text) && (value.stepTitle == null || text(value.stepTitle));
}

// One malformed record must never suppress recovery of other edits. Keep the
// original key and snapshot outside the parsed payload, including for old drafts.
export function createRecovery(warn, getStorage = () => localStorage) {
  const active = new Map();
  function entries() {
    const drafts = [];
    let skipped = false;
    try {
      const storage = getStorage();
      for (const key of Object.keys(storage).filter(k => k.startsWith(prefix))) {
        try {
          const snapshot = storage.getItem(key);
          const entry = JSON.parse(snapshot);
          if (!validDraft(entry)) { skipped = true; continue; }
          drafts.push({ ...entry, key, snapshot });
        } catch { skipped = true; }
      }
    } catch { warn('Draft storage is unavailable. Save before closing.'); }
    if (skipped) warn('An unreadable draft was kept in this profile. Other drafts can still be opened.');
    return drafts.sort((a, b) => b.time - a.time);
  }

  function remove(entry) {
    try {
      const storage = getStorage();
      if (storage.getItem(entry.key) === entry.snapshot) storage.removeItem(entry.key);
      else warn('This draft changed in another window and was left alone.');
    } catch { warn('Could not remove the saved draft. Check storage permissions.'); }
  }

  function clear(kind) {
    const entry = active.get(kind);
    if (entry) remove(entry);
    active.delete(kind);
  }

  function save(kind, value) {
    try {
      const storage = getStorage();
      const old = active.get(kind);
      const key = old && storage.getItem(old.key) === old.snapshot
        ? old.key : prefix + Date.now() + '-' + Math.random().toString(36).slice(2);
      const snapshot = JSON.stringify({ kind, value, time: Date.now() });
      storage.setItem(key, snapshot);
      active.set(kind, { key, snapshot });
    } catch {
      warn('Draft storage is unavailable or full. Save this edit before closing.');
    }
  }

  return { entries, save, clear, remove, resume: (kind, entry) => active.set(kind, entry) };
}
