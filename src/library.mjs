// SPDX-FileCopyrightText: 2026 JramJAM
// SPDX-License-Identifier: LicenseRef-MIT-Commons-Clause-1.0
const colors = ['violet', 'blue', 'teal', 'amber', 'rose', 'slate'];
const format = 'ai-prompt-library';

function requireValue(condition, message) {
  if (!condition) throw Object.assign(new Error(message), { status: 400 });
}

function name(value, label) {
  requireValue(typeof value === 'string' && value.trim().length > 0 && value.trim().length <= 120, `Enter a ${label} of 1 to 120 characters.`);
  return value.trim();
}

function date(value) {
  requireValue(typeof value === 'string' && Number.isFinite(Date.parse(value)), 'A date in the backup is invalid.');
  return value;
}

function id(value) {
  requireValue(typeof value === 'string' && /^[A-Za-z0-9_-]{1,80}$/.test(value), 'An item ID in the backup is invalid.');
  return value;
}

function exactText(value) {
  requireValue(typeof value === 'string', 'Prompt and template content must be text.');
  return value;
}

function color(value) {
  requireValue(colors.includes(value), 'Choose a category color.');
  return value;
}

function versions(value) {
  requireValue(Array.isArray(value) && value.length > 0, 'Each prompt and template needs a version history.');
  return value.map(entry => {
    const version = { text: exactText(entry?.text), createdAt: date(entry?.createdAt) };
    if (entry.label !== undefined) version.label = name(entry.label, 'version name');
    return version;
  });
}

function records(items, map) {
  const ids = new Set();
  return items.map(item => {
    const itemId = id(item?.id);
    requireValue(!ids.has(itemId), 'The backup has duplicate item IDs.');
    ids.add(itemId);
    return { id: itemId, ...map(item) };
  });
}

export function readLibrary(input) {
  requireValue(input?.format === format && input.schemaVersion === 1, 'Choose a JSON backup exported by JAM Prompt Library.');
  requireValue(['categories', 'folders', 'prompts'].every(key => Array.isArray(input[key])), 'The backup is missing a library collection.');
  const categories = records(input.categories, item => ({ name: name(item.name, 'category name'), color: color(item.color) }));
  const folders = records(input.folders, item => ({ name: name(item.name, 'folder name'), parentId: item.parentId === null ? null : id(item.parentId) }));
  const folderMap = new Map(folders.map(folder => [folder.id, folder]));
  const categoryIds = new Set(categories.map(category => category.id));
  // Walk each ancestry once, including trees ordered children-first in an import.
  const checked = new Set();
  for (const folder of folders) {
    const visiting = new Set();
    let parent = folder.id;
    while (parent !== null && !checked.has(parent)) {
      requireValue(folderMap.has(parent) && !visiting.has(parent), 'Every folder must have a valid parent without a cycle.');
      visiting.add(parent);
      parent = folderMap.get(parent).parentId;
    }
    for (const visited of visiting) checked.add(visited);
  }
  const prompts = records(input.prompts, item => {
    requireValue(item.folderId === null || folderMap.has(item.folderId), 'A prompt refers to a missing folder.');
    requireValue(item.categoryId === null || categoryIds.has(item.categoryId), 'A prompt refers to a missing category.');
    requireValue(typeof item.favorite === 'boolean' && typeof item.pinned === 'boolean', 'A prompt has invalid favorite or pinned settings.');
    return {
      title: name(item.title, 'prompt title'),
      folderId: item.folderId,
      categoryId: item.categoryId,
      favorite: item.favorite,
      pinned: item.pinned,
      createdAt: date(item.createdAt),
      updatedAt: date(item.updatedAt),
      ...(item.trashedAt === undefined ? {} : { trashedAt: date(item.trashedAt) }),
      prompt: versions(item.prompt),
      template: versions(item.template),
    };
  });
  const revision = input.revision === undefined ? 0 : input.revision;
  requireValue(Number.isSafeInteger(revision) && revision >= 0, 'The library revision is invalid.');
  const storyRows = input.stories === undefined ? [] : input.stories;
  requireValue(Array.isArray(storyRows), 'Stories must be a list.');
  const stories = records(storyRows, story => {
    requireValue(Array.isArray(story.steps), 'Each story needs a prompt sequence.');
    return { title: name(story.title, 'story title'), steps: records(story.steps, step => storyStep(step)) };
  });
  return { format, schemaVersion: 1, revision, categories, folders, prompts, stories };
}

function find(items, itemId, label) {
  const item = items.find(candidate => candidate.id === itemId);
  requireValue(item, `That ${label} no longer exists.`);
  return item;
}

function reference(items, itemId, label) {
  return itemId === null ? null : find(items, itemId, label).id;
}

function sameName(first, second) {
  return first.toLowerCase() === second.toLowerCase();
}

function addVersion(history, text, now) {
  if (history.at(-1)?.text !== text) history.push({ text, createdAt: now });
}

function checkFolderParent(folders, folderId, parentId) {
  const parents = new Map(folders.map(folder => [folder.id, folder.parentId]));
  let ancestor = parentId;
  while (ancestor !== null) {
    requireValue(ancestor !== folderId, 'A folder cannot be moved inside itself or one of its subfolders.');
    requireValue(parents.has(ancestor), 'That folder no longer exists.');
    ancestor = parents.get(ancestor);
  }
}

// Reuse an existing name within its parent, preserving both sides of ID conflicts.
function mergeCollection(items) {
  const key = item => (item.parentId ?? '') + '/' + item.name.toLowerCase();
  const names = new Map(items.map(item => [key(item), item.id]));
  const ids = new Set(items.map(item => item.id));
  return (entry, makeId) => {
    const match = names.get(key(entry));
    if (match) return match;
    const id = ids.has(entry.id) ? makeId() : entry.id;
    items.push({ ...entry, id });
    ids.add(id);
    names.set(key(entry), id);
    return id;
  };
}

function merge(library, incoming, makeId) {
  const categories = new Map();
  const addCategory = mergeCollection(library.categories);
  for (const category of incoming.categories) {
    categories.set(category.id, addCategory(category, makeId));
  }

  const children = new Map();
  for (const folder of incoming.folders) {
    if (!children.has(folder.parentId)) children.set(folder.parentId, []);
    children.get(folder.parentId).push(folder);
  }
  const folders = new Map([[null, null]]);
  const addFolder = mergeCollection(library.folders);
  const pending = [...(children.get(null) ?? [])];
  for (let i = 0; i < pending.length; i += 1) {
    const folder = pending[i];
    const parentId = folders.get(folder.parentId);
    folders.set(folder.id, addFolder({ ...folder, parentId }, makeId));
    for (const child of children.get(folder.id) ?? []) pending.push(child);
  }

  const comparable = prompt => JSON.stringify([
    prompt.title, prompt.folderId, prompt.categoryId, prompt.favorite, prompt.pinned, prompt.createdAt, prompt.updatedAt, prompt.trashedAt,
    prompt.prompt.map(version => [version.text, version.createdAt, version.label]),
    prompt.template.map(version => [version.text, version.createdAt, version.label]),
  ]);
  const known = new Map(library.prompts.map(prompt => [prompt.id, comparable(prompt)]));
  const signatures = new Set(known.values());
  for (const prompt of incoming.prompts) {
    const candidate = { ...prompt, folderId: folders.get(prompt.folderId), categoryId: categories.get(prompt.categoryId) ?? null };
    const signature = comparable(candidate);
    if (known.has(candidate.id)) {
      if (signatures.has(signature)) continue;
      candidate.id = makeId();
    }
    library.prompts.push(candidate);
    known.set(candidate.id, signature);
    signatures.add(signature);
  }
}

export function purgeExpired(library, now = Date.now()) {
  const cutoff = now - 30 * 86400000;
  const kept = library.prompts.filter(prompt => !prompt.trashedAt || Date.parse(prompt.trashedAt) > cutoff);
  if (kept.length === library.prompts.length) return false;
  library.prompts = kept;
  return true;
}

function storyStep(values) {
  const step = { text: exactText(values?.text) };
  if (values?.stepTitle) step.stepTitle = name(values.stepTitle, 'prompt title');
  return step;
}

export function applyAction(library, command, makeId, now = new Date().toISOString()) {
  const { action, id: itemId, values } = command;
  switch (action) {
    case 'createStory': {
      const story = { id: makeId(), title: name(values?.title, 'story title'), steps: [] };
      library.stories.push(story);
      return story.id;
    }
    case 'renameStory':
    case 'deleteStory':
    case 'addStep':
    case 'editStep':
    case 'deleteStep':
    case 'moveStep': {
      const story = find(library.stories, itemId, 'story');
      if (action === 'renameStory') story.title = name(values?.title, 'story title');
      else if (action === 'deleteStory') library.stories = library.stories.filter(item => item.id !== itemId);
      else if (action === 'addStep') story.steps.push({ id: makeId(), ...storyStep(values) });
      else {
        const step = find(story.steps, values?.stepId, 'story prompt');
        if (action === 'editStep') {
          step.text = exactText(values.text);
          if (values.stepTitle !== undefined) {
            if (values.stepTitle) step.stepTitle = name(values.stepTitle, 'prompt title');
            else delete step.stepTitle;
          }
        }
        else if (action === 'deleteStep') story.steps.splice(story.steps.indexOf(step), 1);
        else {
          const before = values.beforeId === null ? null : find(story.steps, values.beforeId, 'destination prompt');
          if (before !== step) {
            story.steps.splice(story.steps.indexOf(step), 1);
            story.steps.splice(before ? story.steps.indexOf(before) : story.steps.length, 0, step);
          }
        }
      }
      return story.id;
    }
    case 'savePrompt': {
      const title = name(values?.title, 'prompt title');
      const folderId = reference(library.folders, values.folderId, 'folder');
      const categoryId = reference(library.categories, values.categoryId, 'category');
      const promptText = exactText(values.prompt);
      const templateText = exactText(values.template);
      const prompt = itemId === null
        ? { id: makeId(), createdAt: now, favorite: false, pinned: false, prompt: [], template: [] }
        : find(library.prompts, itemId, 'prompt');
      Object.assign(prompt, { title, folderId, categoryId, updatedAt: now });
      addVersion(prompt.prompt, promptText, now);
      addVersion(prompt.template, templateText, now);
      if (itemId === null) library.prompts.push(prompt);
      return prompt.id;
    }
    case 'favorite':
    case 'pin': {
      const prompt = find(library.prompts, itemId, 'prompt');
      const key = action === 'pin' ? 'pinned' : 'favorite';
      prompt[key] = !prompt[key];
      return prompt.id;
    }
    case 'nameVersion': {
      const prompt = find(library.prompts, itemId, 'prompt');
      requireValue(['prompt', 'template'].includes(values?.field), 'Choose a prompt or template version.');
      const version = Number.isInteger(values.version) && prompt[values.field][values.version];
      requireValue(version, 'That version no longer exists.');
      if (values.label === '') delete version.label;
      else version.label = name(values.label, 'version name');
      return prompt.id;
    }
    case 'restore': {
      const prompt = find(library.prompts, itemId, 'prompt');
      requireValue(['prompt', 'template'].includes(values?.field), 'Choose a prompt or template version.');
      const history = prompt[values.field];
      const version = Number.isInteger(values.version) && history[values.version];
      requireValue(version, 'That version no longer exists.');
      addVersion(history, version.text, now);
      prompt.updatedAt = now;
      return prompt.id;
    }
    case 'deletePrompt': {
      const prompt = find(library.prompts, itemId, 'prompt');
      prompt.trashedAt ??= now;
      return null;
    }
    case 'restorePrompt': {
      const prompt = find(library.prompts, itemId, 'prompt');
      delete prompt.trashedAt;
      return null;
    }
    case 'movePrompt': {
      const prompt = find(library.prompts, itemId, 'prompt');
      prompt.folderId = reference(library.folders, values?.folderId, 'folder');
      return prompt.id;
    }
    case 'saveFolder':
    case 'moveFolder': {
      const folder = itemId === null && action === 'saveFolder' ? { id: makeId() } : find(library.folders, itemId, 'folder');
      const parentId = reference(library.folders, values?.parentId, 'folder');
      const folderName = action === 'saveFolder' ? name(values.name, 'folder name') : folder.name;
      checkFolderParent(library.folders, folder.id, parentId);
      requireValue(!library.folders.some(item => item.id !== itemId && item.parentId === parentId && sameName(item.name, folderName)), 'This location already has a folder with that name.');
      Object.assign(folder, { name: folderName, parentId });
      if (itemId === null) library.folders.push(folder);
      return folder.id;
    }
    case 'deleteFolder': {
      const folder = find(library.folders, itemId, 'folder');
      const siblings = library.folders.filter(item => item.id !== itemId && item.parentId === folder.parentId);
      for (const child of library.folders.filter(item => item.parentId === itemId)) {
        let suffix = 2;
        const originalName = child.name;
        while (siblings.some(item => sameName(item.name, child.name))) {
          const ending = ` (${suffix++})`;
          child.name = originalName.slice(0, 120 - ending.length) + ending;
        }
        child.parentId = folder.parentId;
        siblings.push(child);
      }
      for (const prompt of library.prompts) if (prompt.folderId === itemId) prompt.folderId = folder.parentId;
      library.folders = library.folders.filter(item => item.id !== itemId);
      return folder.parentId;
    }
    case 'saveCategory': {
      const category = itemId === null ? { id: makeId() } : find(library.categories, itemId, 'category');
      const categoryName = name(values?.name, 'category name');
      requireValue(!library.categories.some(item => item.id !== itemId && sameName(item.name, categoryName)), 'A category with that name already exists.');
      Object.assign(category, { name: categoryName, color: color(values.color) });
      if (itemId === null) library.categories.push(category);
      return category.id;
    }
    case 'deleteCategory': {
      find(library.categories, itemId, 'category');
      library.categories = library.categories.filter(item => item.id !== itemId);
      for (const prompt of library.prompts) if (prompt.categoryId === itemId) prompt.categoryId = null;
      return null;
    }
    case 'import': {
      const incoming = readLibrary(values?.library);
      purgeExpired(incoming, Date.parse(now));
      if (values.mode === 'replace') {
        requireValue(values.confirm === true, 'Confirm replacement before importing.');
        Object.assign(library, { categories: incoming.categories, folders: incoming.folders, prompts: incoming.prompts, stories: incoming.stories });
      } else {
        requireValue(values.mode === 'merge', 'Choose whether to merge or replace the library.');
        merge(library, incoming, makeId);
        const signature = story => JSON.stringify([story.title, story.steps.map(step => [step.id, step.text, step.stepTitle])]);
        const ids = new Set(library.stories.map(story => story.id));
        const signatures = new Set(library.stories.map(signature));
        for (const story of incoming.stories) {
          const content = signature(story);
          if (ids.has(story.id)) {
            if (signatures.has(content)) continue;
            story.id = makeId();
          }
          library.stories.push(story);
          ids.add(story.id);
          signatures.add(content);
        }
      }
      return null;
    }
    default:
      requireValue(false, 'This library action is unknown.');
  }
}

export function newLibrary(now = new Date().toISOString()) {
  const categories = [
    { id: 'writing', name: 'Writing', color: 'violet' },
    { id: 'development', name: 'Development', color: 'blue' },
    { id: 'productivity', name: 'Productivity', color: 'teal' },
    { id: 'research', name: 'Research', color: 'amber' },
  ];
  const folders = [
    { id: 'work', name: 'Work', parentId: null },
    { id: 'daily-tools', name: 'Daily tools', parentId: 'work' },
    { id: 'personal', name: 'Personal', parentId: null },
  ];
  const entries = [
    ['thoughtful-editor', 'Thoughtful editor', 'writing', 'daily-tools', 'Act as a thoughtful, practical editor. Help me sharpen the draft below while preserving my voice.\n\nFocus on:\n  1. Clarity — make each sentence easy to follow.\n  2. Structure — group related ideas and trim repetition.\n  3. Tone — keep the language natural for the audience.\n\nReturn a revised draft, then briefly explain the most important edits.\n\nDraft:\n{{paste your text here}}', 'Write a reusable prompt for an editor that improves clarity and structure while preserving my voice. Include a placeholder for the draft.', true, true],
    ['code-review', 'Code review partner', 'development', 'work', 'Review the code below for correctness, edge cases, and maintainability.\n\nRank findings by severity. Explain the impact and propose a concrete fix where it helps.\n\n{{code}}', '', true, false],
    ['meeting-notes', 'Meeting notes to actions', 'productivity', 'daily-tools', 'Turn these meeting notes into decisions, open questions, and action items.\n\nRecord owners and due dates only when the notes provide them.\n\n{{meeting notes}}', '', false, false],
    ['research-brief', 'Research brief', 'research', 'work', 'Build a short research brief on {{topic}}.\n\nCover what is known, what is still uncertain, and useful questions for further research.', '', false, false],
    ['brainstorm', 'Brainstorm from constraints', 'writing', 'personal', 'Generate five ideas for {{goal}} using these constraints.\n\n{{constraints}}\n\nGive each idea a short name and explain how it meets the constraints.', '', false, false],
    ['explain', 'Explain a tricky concept', 'research', 'personal', 'Explain {{concept}} to someone with {{background}}.\n\nUse a concrete example and finish with a question that checks understanding.', '', false, false],
  ];
  const prompts = entries.map(([id, title, categoryId, folderId, text, template, favorite, pinned]) => ({
    id, title, categoryId, folderId, favorite, pinned, createdAt: now, updatedAt: now,
    prompt: [{ text, createdAt: now }], template: [{ text: template, createdAt: now }],
  }));
  return { format, schemaVersion: 1, revision: 0, categories, folders, prompts, stories: [] };
}
