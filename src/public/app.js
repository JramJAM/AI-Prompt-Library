// SPDX-FileCopyrightText: 2026 JramJAM
// SPDX-License-Identifier: LicenseRef-MIT-Commons-Clause-1.0
import { compareLines, editExactText, formatComparisonLine, lineCount, normalizeNewlines } from './text.js';
import { installContextMenu } from './context-menu.js';
import { icon } from './icons.js';
import { installLicenseDialog } from './license.js';
import { createRecovery } from './drafts.js';
import { requestLibrary } from './requests.js';
import { installSidebarWindow } from './sidebar-window.js';

const collection = document.querySelector('.collection');
const $ = (selector, parent) => parent ? parent.querySelector(selector)
  : document.querySelector(selector) ?? collection.querySelector(selector);
const html = value => String(value).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);
const option = (value, label, selected) => `<option value="${html(value ?? '')}" ${value === selected ? 'selected' : ''}>${html(label)}</option>`;
const current = (prompt, field = 'prompt') => prompt[field].at(-1).text;
const fieldLabel = field => field === 'template' ? 'Template' : 'Prompt';
const colors = ['violet', 'blue', 'teal', 'amber', 'rose', 'slate'];
const labelDate = new Intl.DateTimeFormat(undefined, { dateStyle: 'medium' });
const versionDate = new Intl.DateTimeFormat(undefined, { dateStyle: 'medium', timeStyle: 'short' });
const workspace = $('#workspace');
const sidebar = $('#sidebar');
const detail = $('#detail');
const formDialog = $('#form-dialog');
const historyDialog = $('#history-dialog');
const search = $('#search');
const searchBox = search.closest('.search-box');
const wide = matchMedia('(min-width: 761px)');
const fillPanel = $('#fill-panel');
const documents = $('#open-prompts');
const libraryToggle = $('#library-toggle');
// Substitution values are session-only. Never write them to the library or preferences.
const opened = new Map();

let library;
let byFolder = new Map();
let byCategory = new Map();
let searchIndex = new Map();
let view = { kind: 'tree', id: null };
let currentFolder = null;
let selectedId = null;
let activeTab = 'prompt';
let draft = null;
let historyView = null;
let saving = false;
let dragged = null;
let sidebarOpener = null;
let panelOpener = null;
let searchSelection = null;
let toastTimer;
let refreshing;
let refreshFailed = false;
let browserStopped = false;
let storyDirty = false;
let storyMode = false;
let busyForm = false;
const offline = location.protocol === 'library:';
const expanded = new Set();

for (const element of document.querySelectorAll('[data-icon]')) {
  element.insertAdjacentHTML('afterbegin', icon(element.dataset.icon));
}

search.title = /Mac/i.test(navigator.platform) ? 'Search (⌘ K)' : 'Search (Ctrl+K)';
const libraryVisibleKey = 'prompt-library.sidebar-visible';
const sidebarPositionKey = 'prompt-library.sidebar-position';
const sidebarPositionButton = $('#sidebar-position');

function applySidebarPosition(side) {
  const right = side !== 'left';
  workspace.classList.toggle('sidebars-right', right);
  sidebarPositionButton.querySelector('span').textContent = right ? 'Move sidebars left' : 'Move sidebars right';
}

function savedPreference(key) {
  try { return localStorage.getItem(key); } catch { return null; }
}

const promptZoom = $('#prompt-zoom');
const promptZoomKey = 'prompt-library.prompt-zoom.v2';
const defaultPromptScale = 0.7;

function savedPromptZoom() {
  const current = savedPreference(promptZoomKey);
  if (current !== null) return current;
  // A new 70% selection must remain distinct from the old 70% setting.
  const legacy = savedPreference('prompt-library.prompt-zoom');
  return legacy === '70%' ? '100%' : legacy;
}

function applyPromptZoom(value) {
  promptZoom.value = value;
  if (promptZoom.selectedIndex < 0) promptZoom.value = '100%';
  detail.style.setProperty('--prompt-zoom', String(defaultPromptScale * (parseInt(promptZoom.value, 10) / 100)));
}

applyPromptZoom(savedPromptZoom());
promptZoom.addEventListener('change', () => {
  applyPromptZoom(promptZoom.value);
  try { localStorage.setItem(promptZoomKey, promptZoom.value); } catch { notify('Could not save prompt zoom.', true); }
});

applySidebarPosition(savedPreference(sidebarPositionKey));
sidebarPositionButton.addEventListener('click', () => {
  const side = workspace.classList.contains('sidebars-right') ? 'left' : 'right';
  applySidebarPosition(side);
  try { localStorage.setItem(sidebarPositionKey, side); } catch { notify('Could not save the sidebar position.', true); }
});
window.addEventListener('storage', event => {
  try { if (event.storageArea !== localStorage) return; } catch { return; }
  if (event.key === promptZoomKey || event.key === null) applyPromptZoom(savedPromptZoom());
  if (event.key === sidebarPositionKey || event.key === null) applySidebarPosition(event.newValue);
});

function notify(message, error = false) {
  const toast = $('#notification');
  const host = formDialog.open ? formDialog : historyDialog.open ? historyDialog : document.body;
  host.append(toast);
  toast.classList.toggle('error', error);
  toast.innerHTML = icon(error ? 'alert' : 'check') + `<span>${html(message)}</span>`;
  toast.hidden = false;
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => { toast.hidden = true; }, error ? 8000 : 3800);
}

function rescueToast() {
  const toast = $('#notification');
  if (toast) document.body.append(toast);
}

function button(label, action, glyph, classes = 'button', extras = '') {
  return `<button type="button" class="${classes}" data-action="${action}" ${extras}>${glyph ? icon(glyph) : ''}${html(label)}</button>`;
}

function iconButton(label, action, glyph, classes = '', extras = '') {
  return button('', action, glyph, `icon-button ${classes}`, `aria-label="${html(label)}" title="${html(label)}" ${extras}`);
}

function folderPath(id) {
  const path = [];
  for (let folder = byFolder.get(id); folder; folder = byFolder.get(folder.parentId)) path.push(folder);
  return path.reverse();
}

function folderTree() {
  const children = new Map();
  for (const folder of library.folders) {
    if (!children.has(folder.parentId)) children.set(folder.parentId, []);
    children.get(folder.parentId).push(folder);
  }
  for (const branch of children.values()) branch.sort((a, b) => a.name.localeCompare(b.name));
  const pending = [...(children.get(null) ?? [])].reverse().map(folder => ({ folder, depth: 0, visible: true }));
  const tree = [];
  while (pending.length) {
    const node = pending.pop();
    const branch = children.get(node.folder.id) ?? [];
    tree.push({ ...node, hasChildren: branch.length > 0 });
    for (let i = branch.length - 1; i >= 0; i -= 1) {
      pending.push({ folder: branch[i], depth: node.depth + 1, visible: node.visible && expanded.has(node.folder.id) });
    }
  }
  return tree;
}

const sharedStatus = $('#shared-status');
const localDevice = offline || ['localhost', '127.0.0.1'].includes(location.hostname);
$('#sharing').hidden = !localDevice;
let unavailableId;
function showConnection(failed = false) {
  sharedStatus.hidden = !library?.shared && !unavailableId;
  sharedStatus.toggleAttribute('data-error', failed);
  sharedStatus.lastChild.textContent = failed ? 'Shared · offline' : 'Shared';
  sharedStatus.title = failed ? 'Shared library unavailable. Check the connection.' : 'Using a shared library';
}

function adopt(next) {
  if (library?.shared?.id !== next.shared?.id && library) {
    resetTree();
    opened.clear();
    storyTabs.clear();
    storyId = undefined;
    expanded.clear();
    undoStory = null;
    currentFolder = selectedId = null;
    checkedRecovery = false;
  }
  unavailableId = undefined;
  const previous = library?.prompts.find(prompt => prompt.id === selectedId);
  library = next;
  showConnection();
  const available = new Map(next.prompts.filter(p => !p.trashedAt).map(p => [p.id, p]));
  for (const [id, tab] of opened) {
    const prompt = available.get(id);
    if (!prompt) opened.delete(id);
    else {
      tab.title = prompt.title;
      for (const field of ['prompt', 'template']) {
        if (tab[field]?.text !== current(prompt, field)) delete tab[field];
      }
    }
  }
  byFolder = new Map(next.folders.map(folder => [folder.id, folder]));
  byCategory = new Map(next.categories.map(category => [category.id, category]));
  if ((view.kind === 'folder' && !byFolder.has(view.id)) || (view.kind === 'category' && !byCategory.has(view.id))) view = { kind: 'tree', id: null };
  if (!byFolder.has(currentFolder)) currentFolder = null;
  for (const id of expanded) if (id && !byFolder.has(id)) expanded.delete(id);
  const selected = next.prompts.find(prompt => prompt.id === selectedId);
  if (selected && selected.folderId !== previous?.folderId) {
    currentFolder = selected.folderId;
    revealFolder(currentFolder);
  }
  searchIndex = new Map(next.prompts.map(prompt => {
    const content = [prompt.title, byCategory.get(prompt.categoryId)?.name, ...folderPath(prompt.folderId).map(folder => folder.name)];
    for (const field of ['prompt', 'template']) for (const version of prompt[field]) content.push(version.text);
    return [prompt.id, content.join('\n').toLocaleLowerCase()];
  }));
}

function choice(label, kind, id, symbol, count, extras = '') {
  const active = !search.value.trim() && view.kind === kind && view.id === id;
  return `<button type="button" class="nav-link" data-action="navigate" data-kind="${kind}" data-id="${html(id ?? '')}" ${active ? 'aria-current="page"' : ''} ${extras}>${symbol}<span class="nav-name">${html(label)}</span>${count === undefined ? '' : `<span class="nav-count">${count}</span>`}</button>`;
}

function navRow(label, kind, id, symbol, count, extras = '') {
  const active = !search.value.trim() && view.kind === kind && view.id === id;
  const edit = kind === 'category' ? iconButton(`Edit category ${label}`, 'edit-category', 'edit', 'small row-action', `data-id="${html(id)}"`) : '';
  return `<div class="nav-row${active ? ' active' : ''}" ${extras}>${choice(label, kind, id, symbol, count)}${edit}</div>`;
}

function renderNavigation() {
  const counts = new Map();
  const active = library.prompts.filter(prompt => !prompt.trashedAt);
  for (const prompt of active) counts.set(prompt.categoryId, 1 + (counts.get(prompt.categoryId) ?? 0));
  const categories = library.categories.map(category => navRow(category.name, 'category', category.id,
    `<span class="category-dot tone-${category.color}"></span>`, counts.get(category.id) ?? 0)).join('');
  $('#filter-options').innerHTML = `
    ${navRow('Pinned', 'pinned', null, icon('pin'), active.filter(prompt => prompt.pinned).length)}
    <div class="nav-heading"><h2>Categories</h2>${iconButton('New category', 'new-category', 'plus', 'small')}</div>
    ${categories || '<p class="nav-empty">No categories yet</p>'}`;
  $('#trash-count').textContent = library.prompts.length - active.length;
  $('[data-action="show-selected"]').disabled = !active.some(prompt => prompt.id === selectedId);
}

function revealFolder(id) {
  if (id === null) expanded.add(null);
  for (const folder of folderPath(id)) expanded.add(folder.id);
}

function isTree() {
  return view.kind === 'tree' && !search.value.trim();
}

function promptRow(prompt) {
  const title = html(prompt.title);
  const pin = prompt.pinned ? `<span class="pin" role="img" aria-label="Pinned">${icon('pin')}</span>` : '';
  const row = `<button type="button" class="prompt-card" data-action="open-prompt" data-id="${prompt.id}" title="${title}"
    ${prompt.trashedAt ? '' : 'data-drag="prompt" draggable="true"'} aria-current="${selectedId === prompt.id}">
    <span class="card-title">${title}</span>${pin}</button>`;
  if (!search.value.trim()) return row;
  return `<div class="search-result">${row}${iconButton(`Copy main prompt: ${prompt.title}`, 'copy-result', 'copy', '', `data-id="${prompt.id}"`)}</div>`;
}

function folderRow(folder, count) {
  const { id, name } = folder;
  const open = expanded.has(id);
  const path = id ? folderPath(id).map(item => item.name).join(' / ') : name;
  const symbol = icon(open ? 'chevron-down' : 'chevron-right') + icon(open ? 'folder-open' : 'folder');
  const drag = id ? 'draggable="true" data-drag="folder"' : '';
  const menu = id ? iconButton(`Actions for ${name}`, 'folder-menu', 'more', 'small row-action', 'aria-haspopup="menu" aria-expanded="false"') : '';
  return `<div class="nav-row folder-row" data-drop="${id ?? ''}">
    ${choice(name, 'folder', id, symbol, count, `${drag} aria-expanded="${open}" title="${html(path)}"`)}
    ${menu}</div>`;
}

function treeContents(prompts) {
  const folders = folderTree();
  const direct = new Map();
  for (const prompt of prompts) {
    if (!direct.has(prompt.folderId)) direct.set(prompt.folderId, []);
    direct.get(prompt.folderId).push(prompt);
  }
  // Roll up each branch once, including prompts hidden in collapsed subfolders.
  const counts = new Map([...direct].map(([id, items]) => [id, items.length]));
  for (let i = folders.length - 1; i >= 0; i--) {
    const { id, parentId } = folders[i].folder;
    if (parentId) counts.set(parentId, (counts.get(parentId) ?? 0) + (counts.get(id) ?? 0));
  }
  if (direct.has(null)) folders.push({ folder: { id: null, name: 'Unfiled' }, depth: 0, visible: true });

  const rows = [
    navRow('All prompts', 'all', null, icon('library'), prompts.length, 'data-drop=""'),
    navRow('Favorites', 'favorite', null, icon('star'), prompts.filter(prompt => prompt.favorite).length),
    `<div class="nav-heading"><h2>Folders</h2>${iconButton('New folder', 'new-folder', 'folder-plus')}</div>`,
  ];
  let level = 0;
  for (const { folder, depth, visible, hasChildren } of folders) {
    if (!visible) continue;
    while (level > depth) { rows.push('</div>'); level--; }
    const count = counts.get(folder.id) ?? 0;
    rows.push(folderRow(folder, count));
    if (!expanded.has(folder.id)) continue;
    rows.push(`<div class="tree-group" role="group" aria-label="${html(folder.name)}">`);
    level++;
    for (const prompt of direct.get(folder.id) ?? []) rows.push(promptRow(prompt));
    if (!count && !hasChildren) {
      rows.push(button('Add a prompt', 'add-here', 'plus', 'button quiet', `data-id="${folder.id}"`));
    }
  }
  rows.push('</div>'.repeat(level));
  if (!folders.length) rows.push('<p class="nav-empty">Use New to add your first prompt, or create a folder.</p>');
  return rows.join('');
}

let includeSubfolders = false;

function visiblePrompts() {
  const terms = search.value.toLocaleLowerCase().trim().split(/\s+/).filter(Boolean);
  const contents = library.prompts.filter(prompt => {
    if (Boolean(prompt.trashedAt) !== (view.kind === 'trash')) return false;
    if (terms.length) return terms.every(term => searchIndex.get(prompt.id).includes(term));
    if (view.kind === 'folder') return prompt.folderId === view.id || (includeSubfolders && folderPath(prompt.folderId).some(folder => folder.id === view.id));
    if (view.kind === 'category') return prompt.categoryId === view.id;
    if (view.kind === 'favorite' || view.kind === 'pinned') return prompt[view.kind];
    return true;
  });
  const sort = $('#sort').value;
  const time = sort === 'oldest' ? 'createdAt' : 'updatedAt';
  return contents.sort((a, b) => {
    const order = sort === 'title' ? a.title.localeCompare(b.title) : Date.parse(b[time]) - Date.parse(a[time]);
    return Number(b.pinned) - Number(a.pinned) || (sort === 'oldest' ? -order : order);
  });
}

function renderList(prompts = visiblePrompts()) {
  const query = search.value.trim();
  const name = { all: 'All prompts', trash: 'Trash', favorite: 'Favorites', pinned: 'Pinned' }[view.kind] ??
    (view.kind === 'folder' ? byFolder : byCategory).get(view.id)?.name;
  const count = `${prompts.length} ${query ? (prompts.length === 1 ? 'match' : 'matches') : (prompts.length === 1 ? 'prompt' : 'prompts')}`;
  $('#collection-count').textContent = count;
  $('#collection-count').setAttribute('aria-busy', 'false');
  const list = $('#prompt-list');
  if (isTree()) {
    list.innerHTML = treeContents(prompts);
  } else {
    const heading = query ? (view.kind === 'trash' ? 'Search in Trash' : 'Search results') : name;
    const subfolders = !query && view.kind === 'folder' && library.folders.some(folder => folder.parentId === view.id);
    const empty = `<div class="blank-state"><span class="blank-icon">${icon(query ? 'search' : 'file')}</span>
      <h2>${query ? 'No matches' : view.kind === 'trash' ? 'Trash is empty' : 'No prompts here'}</h2>
      <p>${query ? 'Try a different search.' : view.kind === 'trash' ? 'Deleted prompts can be restored here for 30 days.' : 'Create a prompt or choose another collection.'}</p></div>`;
    list.innerHTML = `<div class="list-heading"><h2 title="${html(heading)}">${html(heading)}</h2>
      <span class="nav-count">${prompts.length}</span>${button('Folders', 'show-tree', 'back', 'button quiet')}</div>
      ${subfolders ? `<label class="whitespace-toggle"><input type="checkbox" id="include-subfolders" ${includeSubfolders ? 'checked' : ''}> Include subfolders</label>` : ''}
      ${prompts.length ? prompts.map(promptRow).join('') : empty}`;
    $('#include-subfolders')?.addEventListener('change', event => {
      includeSubfolders = event.target.checked;
      render();
      $('#include-subfolders').focus();
    });
  }
  $('#clear-search').hidden = !search.value;
}

function tabs(mode) {
  return `<div class="tabs" role="tablist" aria-label="Prompt content">${['prompt', 'template'].map(field => `
    <button id="tab-${field}" type="button" class="tab" role="tab" aria-selected="${activeTab === field}" aria-controls="${mode}-panel" tabindex="${activeTab === field ? 0 : -1}" data-action="tab" data-field="${field}">${icon(field === 'prompt' ? 'file' : 'template')}${fieldLabel(field)}</button>`).join('')}</div>`;
}

function positionSearch() {
  if (wide.matches && collection.ownerDocument === document) $('#global-search').append(searchBox);
  else $('#filters').before(searchBox);
}

function showLibrary(show) {
  if (collection.ownerDocument !== document) return;
  // Narrow windows use list/detail navigation, independent of the desktop index.
  if (!storyMode && wide.matches && libraryToggle.getAttribute('aria-expanded') !== String(show)) {
    try { localStorage.setItem(libraryVisibleKey, String(show)); }
    catch { notify('Could not save Library visibility.', true); }
  }
  workspace.classList.toggle(storyMode ? 'outline-hidden' : 'library-hidden', !show);
  libraryToggle.setAttribute('aria-expanded', String(show));
  if (!show) closeSidebar();
  updateFillVisibility();
}

function renderDocuments(prompt) {
  if (prompt && !prompt.trashedAt && !searchSelection) {
    if (!opened.has(prompt.id)) opened.set(prompt.id, { title: prompt.title });
    opened.get(prompt.id).field = activeTab;
  }
  renderTabs(opened, draft ? draft.id : selectedId, 'file');
}

function renderTabs(items, currentId, glyph) {
  documents.innerHTML = Array.from(items, ([id, tab]) => {
    const active = id === currentId;
    const attr = `data-id="${html(id)}"`;
    return `<div class="document${active ? ' current' : ''}">
      <button class="document-title" data-action="select-document" ${attr} aria-current="${active}" title="${html(tab.title)}">${icon(glyph)}<span>${html(tab.title)}</span></button>
      ${iconButton('Close ' + tab.title, 'close-document', 'close', 'small', attr)}
    </div>`;
  }).join('');
  $('.current', documents)?.scrollIntoView({ block: 'nearest', inline: 'nearest' });
}

function closeDocument(id) {
  const ids = [...opened.keys()];
  const index = ids.indexOf(id);
  if (index < 0 || saving) return;
  if (id !== selectedId || (draft && draft.id !== id)) {
    opened.delete(id);
    if (id === selectedId) selectedId = null;
    renderDocuments();
    $('.current .document-title', documents)?.focus();
    return;
  }
  const next = ids[index + 1] ?? ids[index - 1];
  if (!discardDraft()) return;
  opened.delete(id);
  if (next) return openPrompt(next, true);
  resetTree();
  selectedId = null;
  showLibrary(true);
  renderList();
  renderDetail();
  search.focus();
}

libraryToggle.addEventListener('click', () => {
  const show = libraryToggle.getAttribute('aria-expanded') === 'false';
  showLibrary(show);
  if (show) (storyMode ? $('#collection-toggle') : search).focus();
});
$('#new-document').addEventListener('click', () => $('#new-prompt').click());
search.addEventListener('focus', () => { showLibrary(true); checkShared(); });
function restoreLibraryVisibility() {
  const show = savedPreference(libraryVisibleKey) === 'true';
  workspace.classList.toggle('library-hidden', !show);
  if (!storyMode) libraryToggle.setAttribute('aria-expanded', String(show));
}
restoreLibraryVisibility();
wide.addEventListener('change', () => {
  if (wide.matches) restoreLibraryVisibility();
  positionSearch();
  updateFillVisibility();
});
positionSearch();

function renderDetail() {
  if (draft) return;
  const prompt = library.prompts.find(item => item.id === selectedId);
  renderDocuments(prompt);
  fillPanel.hidden = true;
  fillPanel.replaceChildren();
  fillPanel.onsubmit = null;
  if (!prompt) {
    workspace.classList.remove('show-detail');
    detail.innerHTML = `<div class="blank-state"><span class="blank-icon">${icon('layers')}</span><h2>Select a prompt</h2><p>Open a prompt to read, edit, or copy it.</p></div>`;
    return;
  }
  if (prompt.trashedAt) {
    const expires = new Date(Date.parse(prompt.trashedAt) + 30 * 86400000);
    detail.innerHTML = `<div class="detail-inner">${button('Trash', 'back', 'back', 'button quiet back-button')}<header class="detail-header"><h2 class="detail-title">${html(prompt.title)}</h2><p class="detail-meta">Permanently deletes ${html(expires.toLocaleString())}</p></header>${button('Restore prompt', 'restore-prompt', 'history', 'button primary')}<pre class="prompt-text"></pre></div>`;
    $('.prompt-text', detail).textContent = current(prompt);
    return;
  }
  const category = byCategory.get(prompt.categoryId);
  const path = folderPath(prompt.folderId);
  const content = current(prompt, activeTab);
  const count = lineCount(content);
  const history = prompt[activeTab];
  const title = fieldLabel(activeTab);
  const fields = placeholderMatches(content);
  const hasFields = fields.length > 0;
  const names = [...new Set(fields.map(match => match[1].trim()))];
  detail.innerHTML = `<div class="detail-inner reader">
    <div class="reader-tools">
      ${button('Prompts', 'back', 'back', 'button quiet back-button')}
      <div class="breadcrumbs" aria-label="Prompt location"><button data-action="navigate" data-kind="all" data-id="">Library</button>${path.map(folder => `${icon('chevron-right')}<button data-action="navigate" data-kind="folder" data-id="${folder.id}">${html(folder.name)}</button>`).join('')}${icon('chevron-right')}<span>${html(prompt.title)}</span></div>
      ${iconButton(prompt.favorite ? 'Remove from favorites' : 'Add to favorites', 'favorite', 'star', 'starred', `aria-pressed="${prompt.favorite}"`)}
      ${iconButton(prompt.pinned ? 'Unpin prompt' : 'Pin prompt', 'pin', 'pin', '', `aria-pressed="${prompt.pinned}"`)}
      <button id="prompt-more" class="icon-button" aria-label="More prompt actions" title="More prompt actions" aria-haspopup="menu">${icon('more')}</button>
    </div>
    <header class="detail-header">
      <h2 class="detail-title">${html(prompt.title)}</h2>
      <div class="detail-meta"><span class="category-label">${html(category?.name ?? 'Uncategorized')}</span><span>Updated ${labelDate.format(new Date(prompt.updatedAt))}</span><span>Version ${history.length}</span></div>
    </header>
    <div class="tab-bar">${tabs('view')}${button('Version history', 'history', 'history', 'button quiet history-button')}</div>
    <div id="view-panel" role="tabpanel" aria-labelledby="tab-${activeTab}">
      <pre class="prompt-text${content ? '' : ' empty-text'}"></pre>
      <div class="text-panel-footer"><span>${count.toLocaleString()} ${count === 1 ? 'line' : 'lines'}</span><span>${(content.length - (content.match(/[\uD800-\uDBFF][\uDC00-\uDFFF]/g)?.length ?? 0)).toLocaleString()} characters</span><span>${names.length ? icon('code') + ' ' + names.length + (names.length === 1 ? ' blank' : ' blanks') : ''}</span></div>
    </div>
    <div class="detail-actions">
      ${button('Edit', 'edit-prompt', 'edit')}
      ${button('Save as a new prompt', 'duplicate', 'file', 'button quiet')}
      ${button(`Copy ${title.toLowerCase()}`, 'copy-current', 'copy', hasFields ? 'button' : 'button primary', content ? '' : 'disabled')}
      ${hasFields ? button('Fill & Copy', 'fill-copy', 'template', 'button primary') : ''}
    </div></div>`;
  const text = $('.prompt-text', detail);
  if (!hasFields) {
    text.textContent = content || (activeTab === 'template' ? 'No template saved. Use Edit to add the prompt that generated this one.' : 'This prompt is empty.');
    return;
  }
  // Preserve literal text and original line endings, including within user-supplied markup.
  let offset = 0;
  for (const match of fields) {
    const mark = document.createElement('mark');
    mark.textContent = match[0];
    text.append(content.slice(offset, match.index), mark);
    offset = match.index + match[0].length;
  }
  text.append(content.slice(offset));
  prepareFill(prompt, content, names);
}

function render({ reveal = true } = {}) {
  closeContextMenu();
  if (!library) return;
  if (storyMode) return renderStories();
  const prompts = visiblePrompts();
  const reselect = !draft && !prompts.some(prompt => prompt.id === selectedId);
  if (reselect) {
    selectedId = prompts[0]?.id ?? null;
    if (reveal && isTree() && prompts.length) revealFolder(prompts[0].folderId);
    activeTab = searchSelection ? 'prompt' : opened.get(selectedId)?.field ?? 'prompt';
  }
  renderNavigation();
  renderList(prompts);
  renderDetail();
  if (reselect && isTree()) $('.prompt-card[aria-current="true"]')?.scrollIntoView({ block: 'nearest' });
}

function selectField(name, options, focus = '') {
  return `<span class="select-field"><select name="${name}" ${focus}>${options}</select></span>`;
}

function folderOptions(selected, exclude = null) {
  const folders = folderTree().filter(({ folder }) => exclude === null || !folderPath(folder.id).some(item => item.id === exclude));
  return option(null, 'Library root', selected) + folders.map(({ folder }) => option(folder.id, folderPath(folder.id).map(item => item.name).join(' / '), selected)).join('');
}

function promptFields(prompt) {
  return { title: prompt.title, folderId: prompt.folderId, categoryId: prompt.categoryId,
    prompt: current(prompt), template: current(prompt, 'template') };
}

async function startEdit(isNew, duplicate = false, location = view, recovering = false) {
  if (!discardDraft()) return;
  if (!recovering && library.shared && !await readyForAction()) return;
  if (!recovering && ((location.kind === 'folder' && location.id && !byFolder.has(location.id)) ||
      (location.kind === 'category' && !byCategory.has(location.id)))) return;
  searchSelection = null;
  const prompt = isNew ? null : library.prompts.find(item => item.id === selectedId);
  if (!isNew && !prompt) return;
  if (isNew) activeTab = 'prompt';
  const fields = prompt
    ? promptFields(prompt)
    : { title: '', folderId: location.kind === 'folder' ? location.id : location.kind === 'tree' ? currentFolder : null,
        categoryId: location.kind === 'category' ? location.id : null, prompt: '', template: '' };
  if (duplicate) fields.title = prompt.title.slice(0, 113) + ' (copy)';
  draft = { id: duplicate ? null : prompt?.id ?? null, fields, initial: { ...fields } };
  closeSidebar();
  workspace.classList.add('show-detail');
  detail.scrollTop = 0;
  renderEditor();
  if (collection.ownerDocument !== document) window.focus();
  $('[name="title"]', detail).focus();
}

function draftChanged() {
  return draft && Object.keys(draft.fields).some(key => draft.fields[key] !== draft.initial[key]);
}

function discardDraft() {
  if (saving) return false;
  if (draftChanged() && !window.confirm('Discard your unsaved changes?')) return false;
  recovery.clear('prompt');
  draft = null;
  return true;
}

function renderEditor() {
  fillPanel.hidden = true;
  renderDocuments();
  // Sidebar actions may advance the displayed library during an edit.
  const original = library;
  const fields = draft.fields;
  const categories = option(null, 'Uncategorized', fields.categoryId) + library.categories.map(item => option(item.id, item.name, fields.categoryId)).join('');
  detail.innerHTML = `<form class="detail-inner" id="prompt-editor">
    <div class="editor-heading"><h2 class="detail-title">${draft.id === null ? 'New prompt' : 'Edit prompt'}</h2>
      <div class="editor-actions">${button('Cancel', 'cancel-editor', null)}<button class="button primary" type="submit">${icon('check')} Save prompt</button></div></div>
    <div class="form-fields editor-fields">
      <label class="field full-field">Title<input name="title" required maxlength="120" placeholder="Prompt title" autocomplete="off" value="${html(fields.title)}"></label>
      <label class="field">Category${selectField('categoryId', categories)}</label>
      <label class="field">Folder${selectField('folderId', folderOptions(fields.folderId))}</label>
    </div>
    <div class="tab-bar" id="editor-tabs">${tabs('edit')}</div><div id="edit-panel" role="tabpanel"></div>
    <p class="dialog-error" id="editor-error" role="alert" hidden></p></form>`;
  renderTextEditor();
  const form = $('#prompt-editor', detail);
  form.addEventListener('input', event => {
    const { name, value } = event.target;
    if (name === 'title') fields.title = value;
    if (name === 'categoryId' || name === 'folderId') fields[name] = value || null;
    savePromptRecovery();
  });
  form.addEventListener('submit', async event => {
    event.preventDefault();
    const save = $('[type="submit"]', form);
    if (saving || save.disabled) return;
    form.inert = true;
    save.disabled = true;
    try {
      const created = draft.id === null;
      const result = await change('savePrompt', draft.id, fields, original.shared || library.shared ? original : library);
      if (!result) return;
      selectedId = result.id;
      recovery.clear('prompt');
      draft = null;
      if (!visiblePrompts().some(prompt => prompt.id === selectedId)) resetTree();
      currentFolder = library.prompts.find(item => item.id === selectedId).folderId;
      revealFolder(currentFolder);
      render();
      $('.prompt-card[aria-current="true"]')?.scrollIntoView({ block: 'nearest' });
      $('[data-action="edit-prompt"]', detail)?.focus();
      notify(result.copied ? 'Prompt saved as a copy' : created ? 'Prompt created' : 'Prompt saved');
    } catch (error) {
      const message = $('#editor-error', form);
      message.textContent = error.message;
      message.hidden = false;
      message.scrollIntoView({ block: 'nearest' });
    } finally {
      save.disabled = false;
      form.inert = false;
      if (form.isConnected) save.focus({ preventScroll: true });
    }
  });
}

function renderTextEditor() {
  const field = activeTab;
  const panel = $('#edit-panel', detail);
  panel.setAttribute('aria-labelledby', `tab-${field}`);
  panel.innerHTML = `<textarea class="text-editor" wrap="soft" spellcheck="false" aria-label="${fieldLabel(field)} text" placeholder="${field === 'template' ? 'Paste the initial prompt here…' : 'Write or paste your prompt…'}"></textarea>${field === 'template' ? '<p class="editor-note">Save the initial prompt you used to generate the main prompt.</p>' : ''}`;
  const editor = $('textarea', panel);
  editor.value = draft.fields[field];
  let selection;
  let pasted;
  let undo = [];
  let redo = [];
  editor.addEventListener('paste', event => { pasted = event.clipboardData?.getData('text/plain'); });
  editor.addEventListener('beforeinput', () => { selection = { start: editor.selectionStart, end: editor.selectionEnd }; });
  editor.addEventListener('input', event => {
    const old = draft.fields[field];
    const rawHistory = event.inputType === 'historyUndo' ? undo : event.inputType === 'historyRedo' ? redo : null;
    // A native undo may combine several typing events. Recover their stored bytes when the displayed text matches.
    const index = rawHistory?.findLastIndex(text => normalizeNewlines(text) === editor.value) ?? -1;
    if (index >= 0) {
      const previous = rawHistory.splice(index).reverse();
      const opposite = rawHistory === undo ? redo : undo;
      opposite.push(old, ...previous.slice(0, -1));
      draft.fields[field] = previous.at(-1);
    } else {
      if (selection && selection.start === selection.end && event.inputType.startsWith('delete')) {
        const removed = normalizeNewlines(old).length - editor.value.length;
        if (event.inputType.endsWith('Backward')) selection.start = Math.max(0, selection.start - removed);
        if (event.inputType.endsWith('Forward')) selection.end += removed;
      }
      draft.fields[field] = editExactText(old, editor.value, rawHistory ? undefined : selection, pasted);
      if (draft.fields[field] !== old) {
        undo = [...undo.slice(-29), old];
        redo = [];
      }
    }
    selection = undefined;
    pasted = undefined;
  });
}

function changeTab(field) {
  if (activeTab !== field) {
    activeTab = field;
    if (draft) {
      $('#editor-tabs', detail).innerHTML = tabs('edit');
      renderTextEditor();
      savePromptRecovery();
    } else {
      renderDetail();
    }
  }
  $(`#tab-${field}`, detail)?.focus();
}

const itemById = (items, id) => items.find(item => item.id === id);
const sameRecord = (a, b) => JSON.stringify(a) === JSON.stringify(b);

// Only an explicit stale-write response means that the command did not run.
// Preserve every field the editor didn't touch, including concurrently moved prompts.
function rebaseChange(base, latest, command) {
  const { action, id, values } = command;
  if (action === 'createStory' || action === 'copyStory') return command;
  if (action === 'savePrompt') {
    const merged = { ...values };
    if (id !== null) {
      const before = itemById(base.prompts, id);
      const after = itemById(latest.prompts, id);
      if (!before || !after || after.trashedAt || before.createdAt !== after.createdAt) return;
      const initial = promptFields(before);
      const shared = promptFields(after);
      for (const key of Object.keys(initial)) {
        if (values[key] === initial[key]) merged[key] = shared[key];
        else if (shared[key] !== initial[key] && values[key] !== shared[key]) return;
      }
    }
    if ((merged.folderId && !itemById(latest.folders, merged.folderId)) ||
        (merged.categoryId && !itemById(latest.categories, merged.categoryId))) return;
    return { ...command, values: merged };
  }
  if (action.endsWith('Story') || action.endsWith('Step')) {
    const before = itemById(base.stories, id);
    const after = itemById(latest.stories, id);
    if (!before || !after) return;
    if (action === 'addStep') return command;
    if (action === 'renameStory' && before.title === after.title) return command;
    if (action === 'deleteStory' && sameRecord(before, after)) return command;
    if (action === 'moveStep' && sameRecord(before.steps.map(s => s.id), after.steps.map(s => s.id))) return command;
    if (action === 'editStep' || action === 'deleteStep') {
      const step = itemById(before.steps, values.stepId);
      if (step && sameRecord(step, itemById(after.steps, values.stepId))) return command;
    }
    return;
  }
  if (!['saveCategory', 'saveFolder', 'deleteCategory', 'deleteFolder', 'moveFolder', 'deletePrompt',
    'restorePrompt', 'movePrompt', 'favorite', 'pin', 'nameVersion', 'restore'].includes(action)) return;
  const folder = action.endsWith('Folder');
  const category = action.endsWith('Category');
  const collection = folder ? 'folders' : category ? 'categories' : 'prompts';
  if (id !== null) {
    const before = itemById(base[collection], id);
    if (!before || !sameRecord(before, itemById(latest[collection], id))) return;
  }
  if (action === 'deleteFolder' || action === 'deleteCategory') {
    // Deletion also rewrites references and may rename child folders.
    const refs = data => data.prompts.filter(p => (folder ? p.folderId : p.categoryId) === id);
    if (!sameRecord(refs(base), refs(latest)) || (folder && !sameRecord(base.folders, latest.folders))) return;
  }
  const destination = values?.parentId ?? values?.folderId;
  if (destination && !itemById(latest.folders, destination)) return;
  return command;
}

function conflictCopy(base, latest, { action, id, values }) {
  if (action === 'savePrompt') {
    const folderId = itemById(latest.folders, values.folderId)?.id ?? null;
    const categoryId = itemById(latest.categories, values.categoryId)?.id ?? null;
    return { action, id: null, values: { ...values, folderId, categoryId } };
  }
  if (action === 'saveCategory' || action === 'saveFolder') {
    const copy = { ...values };
    if (action === 'saveFolder' && !itemById(latest.folders, copy.parentId)) copy.parentId = null;
    return { action, id: null, values: copy };
  }
  if (!['renameStory', 'editStep', 'addStep'].includes(action)) return;
  const before = itemById(base.stories, id);
  const story = { ...before, steps: [...before.steps] };
  if (action === 'renameStory') story.title = values.title;
  else {
    const step = { text: values.text, stepTitle: values.stepTitle };
    if (action === 'editStep') {
      const index = story.steps.findIndex(item => item.id === values.stepId);
      story.steps[index] = { id: values.stepId, ...step };
    } else {
      let index = story.steps.length;
      while (itemById(story.steps, 'added-' + index)) index++;
      story.steps.push({ id: 'added-' + index, ...step });
    }
  }
  return { action: 'copyStory', id: null, values: { story } };
}

function conflictText(data, { action, id, values }, copy) {
  if (action.endsWith('Story') || action.endsWith('Step')) {
    const story = copy?.values.story ?? itemById(data.stories, id);
    if (!story) return 'Story deleted';
    const oneStep = ['editStep', 'deleteStep'].includes(action);
    const steps = oneStep ? story.steps.filter(step => step.id === values.stepId) : story.steps;
    const text = steps.map(step => [step.stepTitle, step.text].filter(t => t != null).join('\n')).join('\n\n');
    return story.title + '\n\n' + (steps.length ? text : oneStep ? 'Prompt deleted' : 'No prompts');
  }
  const folder = key => itemById(data.folders, key)?.name ?? 'Library root';
  if (action.endsWith('Folder')) {
    const item = copy?.values ?? itemById(data.folders, id);
    return item ? item.name + '\nParent folder: ' + folder(item.parentId) : 'Folder deleted';
  }
  if (action.endsWith('Category')) {
    const item = copy?.values ?? itemById(data.categories, id);
    return item ? item.name + '\nColor: ' + item.color : 'Category deleted';
  }
  const prompt = itemById(data.prompts, id);
  const fields = copy?.values ?? (prompt && promptFields(prompt));
  if (!fields) return 'Prompt deleted';
  const category = itemById(data.categories, fields.categoryId)?.name ?? 'Uncategorized';
  const version = values?.field && prompt?.[values.field]?.[values.version];
  return [prompt?.trashedAt && 'In Trash', fields.title, folder(fields.folderId) + ' · ' + category,
    prompt?.favorite && !copy && 'Favorite', prompt?.pinned && !copy && 'Pinned',
    values?.field && (version ? `Version ${values.version + 1} · ${version.label || 'Untitled'}\n${version.text}` : 'Version deleted'),
    'Prompt\n' + fields.prompt, 'Template\n' + fields.template].filter(Boolean).join('\n\n');
}

async function resolveConflict(base, latest, command) {
  const copy = conflictCopy(base, latest, command);
  const dialog = document.createElement('dialog');
  dialog.id = 'conflict-dialog';
  dialog.className = 'dialog';
  dialog.setAttribute('aria-labelledby', 'conflict-title');
  const explanation = copy?.action === 'copyStory'
    ? 'Save a separate story with your edits and the sequence you started with.'
    : copy ? 'Save a separate copy. Missing folders or categories will be cleared.'
    : 'Review the shared version before trying the change again.';
  dialog.innerHTML = `<form method="dialog">
    <div class="dialog-header"><h2 id="conflict-title">Shared library conflict</h2></div>
    <p>The shared file changed. Your change has not been saved. ${explanation}</p>
    <div class="form-fields editor-fields">
      <section class="field"><h3>${copy ? 'Your edit' : 'When you started'}</h3><pre class="version-text" tabindex="0"></pre></section>
      <section class="field"><h3>Shared version</h3><pre class="version-text" tabindex="0"></pre></section>
    </div>
    <div class="dialog-actions">
      <button class="button quiet" value="cancel" autofocus>${copy ? 'Keep editing' : 'Cancel'}</button>
      <button class="button" value="latest">${copy ? 'Discard my edit' : 'Use shared version'}</button>
      ${copy ? '<button class="button primary" value="copy">Save as a copy</button>' : ''}
    </div></form>`;
  dialog.style.width = 'min(900px, calc(100vw - 30px))';
  const [mine, theirs] = dialog.querySelectorAll('pre');
  mine.textContent = conflictText(base, command, copy);
  theirs.textContent = conflictText(latest, command);
  document.body.append(dialog);
  try {
    dialog.showModal();
    await new Promise(resolve => dialog.addEventListener('close', resolve, { once: true }));
    if (dialog.returnValue === 'copy') return copy;
    if (dialog.returnValue === 'latest') {
      if (command.action === 'savePrompt') {
        recovery.clear('prompt');
        draft = null;
      } else if (busyForm) closeDialog(formDialog);
      adopt(latest);
      render();
      if (historyDialog.open) renderHistory();
    }
  } finally {
    dialog.remove();
  }
}

async function change(action, id, values, base = library) {
  if (!library || saving) return null;
  if (!offline && (browserStopped || serverButton.disabled)) {
    notify('Reconnect to the server before saving.', true);
    return null;
  }
  saving = true;
  workspace.setAttribute('aria-busy', 'true');
  const progress = setTimeout(() => notify(action === 'import' ? 'Importing library…' : 'Saving…'), 600);
  try {
    const original = { action, id, values };
    let command = original;
    let snapshot = base;
    let result;
    let copied = false;
    for (let attempt = 0; attempt < 4; attempt++) {
      if (base.shared?.id !== library.shared?.id) throw new Error('The library source changed. Copy unfinished text before closing.');
      result = await requestLibrary({ command: { ...command, revision: snapshot.revision, shared: snapshot.shared } });
      if (!result.conflict) break;
      const latest = result.library;
      if (base.shared?.id !== latest.shared?.id) {
        throw new Error('The library source changed. Nothing was saved. Copy unfinished text before closing and reopening the library.');
      }
      if (!base.shared || action === 'undoStory' || action === 'import') break;
      if (attempt === 3) throw new Error('The shared library keeps changing. Try saving again in a moment.');
      // Always compare against the editor's initial fields, even after multiple races.
      command = copied ? rebaseChange(snapshot, latest, command) : rebaseChange(base, latest, original);
      if (!command) {
        clearTimeout(progress);
        command = await resolveConflict(base, latest, original);
        if (!command) return null;
        copied = true;
      }
      snapshot = latest;
    }
    if (result.conflict) {
      if (action === 'undoStory') undoStory = null;
      adopt(result.library);
      render();
      if (historyDialog.open) renderHistory();
      if (draft?.id && !matchesOriginal(draft)) {
        draft.id = null;
        $('#prompt-editor h2').textContent = 'New prompt';
        savePromptRecovery();
        throw new Error('The original changed. Your edit is still here. Save it as a new prompt or cancel to review the original.');
      }
      throw new Error(result.error || 'The library changed in another window. Review it and try again.');
    }
    adopt(result.library);
    undoStory = result.undoToken ? { token: result.undoToken, revision: library.revision, stamp: library.shared?.stamp } : null;
    return copied ? { ...result, copied } : result;
  } finally {
    clearTimeout(progress);
    workspace.removeAttribute('aria-busy');
    saving = false;
  }
}

function paused() {
  return saving || browserStopped || draft || formDialog.open || historyDialog.open || dragged || draggingStep;
}

function refresh() {
  if (paused()) return;
  // A single gesture can focus the window, open the index and focus search.
  refreshing ??= readLatest().finally(() => { refreshing = null; });
  return refreshing;
}

function checkShared() {
  if (library?.shared || unavailableId) return refresh();
}

// Wait for the current file before populating an editor. Never retarget a
// delayed click to the next selection if the original vanished during refresh.
async function readyForAction() {
  const source = library.shared.id;
  const selected = storyMode ? storyId : selectedId;
  const mode = storyMode;
  // Navigation may have started a read before another device finished saving.
  // An edit must see a snapshot requested after the edit gesture.
  if (refreshing) await refreshing;
  if (paused() || mode !== storyMode || source !== library.shared?.id) return false;
  await refresh();
  if (paused() || refreshFailed || mode !== storyMode) return false;
  if (source !== library.shared?.id || selected !== (storyMode ? storyId : selectedId)) {
    notify('The selection changed. Choose the item again.', true);
    return false;
  }
  return true;
}

async function readLatest() {
  const previous = library;
  try {
    const next = await requestLibrary({ revision: library?.shared?.stamp ?? library?.revision });
    if (paused() || library !== previous) return;
    if (refreshFailed && library) notify('Library reconnected');
    refreshFailed = false;
    showConnection();
    if (!next.unchanged && (!library || next.revision !== library.revision || next.shared?.stamp !== library.shared?.stamp)) {
      if (!library) workspace.classList.remove('show-detail');
      adopt(next);
      render();
      if (!checkedRecovery) { checkedRecovery = true; offerRecovery(); }
    }
  } catch (error) {
    if (browserStopped || paused() || library !== previous) return;
    unavailableId = error.sharingId;
    showConnection(true);
    if (library) {
      if (!refreshFailed) notify(error.message + ' The displayed copy may be out of date.', true);
      refreshFailed = true;
      return;
    }
    workspace.classList.add('show-detail');
    $('#collection-count').textContent = 'Library unavailable';
    $('#collection-count').setAttribute('aria-busy', 'false');
    detail.innerHTML = `<div class="blank-state" role="alert"><span class="blank-icon">${icon('alert')}</span><h2>Could not load the library</h2><p>${html(error.message)}</p>${button('Retry', 'retry', null)}</div>`;
  }
}

function closeDialog(dialog, cancel = false) {
  if (dialog === formDialog) {
    if (cancel && storyDirty && !window.confirm('Discard your unsaved story changes?')) return;
    storyDirty = false;
    recovery.clear('story');
  }
  rescueToast();
  dialog.close();
}

function openForm({ title, content, submit, glyph, onSubmit, secondary = '', danger = false }) {
  if (collection.ownerDocument !== document) window.focus();
  rescueToast();
  formDialog.setAttribute('aria-labelledby', 'form-title');
  formDialog.innerHTML = `<form><div class="dialog-header"><h2 id="form-title">${html(title)}</h2>${iconButton('Close', 'close-form', 'close', 'small')}</div>
    ${content}<p class="dialog-error" role="alert" hidden></p><div class="dialog-actions">${secondary}${button('Cancel', 'close-form', null, 'button quiet')}
    <button type="submit" class="button ${danger ? 'danger' : 'primary'}">${glyph ? icon(glyph) : ''}${html(submit)}</button></div></form>`;
  const form = $('form', formDialog);
  const openedLibrary = library;
  form.addEventListener('submit', async event => {
    event.preventDefault();
    if (busyForm || saving) return;
    busyForm = true;
    form.inert = true;
    const submitButton = $('[type="submit"]', form);
    submitButton.disabled = true;
    $('.dialog-error', form).hidden = true;
    try {
      if (openedLibrary?.revision !== library?.revision || openedLibrary?.shared?.id !== library?.shared?.id ||
          openedLibrary?.shared?.stamp !== library?.shared?.stamp) {
        throw new Error('The library changed. Close this dialog and review the updated item before trying again. Copy any unfinished text first.');
      }
      await onSubmit(new FormData(form));
    } catch (error) {
      const message = $('.dialog-error', form);
      message.textContent = error.message;
      message.hidden = false;
      message.scrollIntoView({ block: 'nearest' });
    } finally {
      busyForm = false;
      form.inert = false;
      submitButton.disabled = false;
      if (form.isConnected && formDialog.open) submitButton.focus();
    }
  });
  if (!formDialog.open) formDialog.showModal();
  (form.querySelector('[autofocus]') ?? form.querySelector('[data-action="close-form"]')).focus();
}

async function openCategory(id) {
  if (library.shared && !await readyForAction()) return;
  if (id && !byCategory.has(id)) return;
  const category = byCategory.get(id);
  openForm({
    title: category ? 'Edit category' : 'New category',
    content: `<div class="form-fields"><label class="field">Name<input name="name" required maxlength="120" value="${html(category?.name ?? '')}" autofocus></label>
      <div class="field" role="group" aria-label="Category color">Color<div class="color-options">${colors.map(color => `<label class="color-option tone-${color}" title="${color}"><input type="radio" name="color" value="${color}" aria-label="${color}" ${(category?.color ?? 'violet') === color ? 'checked' : ''}><span>${icon('check')}</span><small>${color}</small></label>`).join('')}</div></div></div>`,
    submit: category ? 'Save category' : 'Create category',
    secondary: category ? button('Delete', 'delete-category', 'trash', 'button quiet danger push', `data-id="${id}"`) : '',
    onSubmit: async data => {
      const result = await change('saveCategory', id, Object.fromEntries(data));
      if (!result) return;
      closeDialog(formDialog);
      render();
      notify(category ? 'Category saved' : 'Category created');
    },
  });
}

async function openFolder(id, parentId = null) {
  if (library.shared && !await readyForAction()) return;
  if ((id && !byFolder.has(id)) || (parentId && !byFolder.has(parentId))) return;
  const folder = byFolder.get(id);
  const parent = folder ? folder.parentId : parentId;
  openForm({
    title: folder ? 'Edit folder' : 'New folder',
    content: `<div class="form-fields"><label class="field">Name<input name="name" required maxlength="120" value="${html(folder?.name ?? '')}" autofocus></label>
      <label class="field">Parent folder${selectField('parentId', folderOptions(parent, id))}</label></div>`,
    submit: folder ? 'Save folder' : 'Create folder',
    secondary: folder ? button('Delete', 'delete-folder', 'trash', 'button quiet danger push', `data-id="${id}"`) : '',
    onSubmit: async data => {
      const result = await change('saveFolder', id, { name: data.get('name'), parentId: data.get('parentId') || null });
      if (!result) return;
      resetTree();
      currentFolder = result.id;
      revealFolder(currentFolder);
      closeDialog(formDialog);
      render();
      $(`.folder-row[data-drop="${result.id}"] .nav-link`)?.focus();
      notify(folder ? 'Folder saved' : 'Folder created');
    },
  });
}

function confirmDelete(kind, id) {
  const record = kind === 'folder' ? byFolder.get(id) : kind === 'category' ? byCategory.get(id) : library.prompts.find(prompt => prompt.id === id);
  if (!record) return;
  const effects = {
    folder: 'Its prompts and subfolders will move to the parent folder or library root.',
    category: 'Prompts in this category will become uncategorized.',
    prompt: 'You can restore this prompt and its template from Trash for 30 days. After that, both and their histories are permanently deleted.',
  };
  openForm({
    title: kind === 'prompt' ? 'Move prompt to Trash?' : `Delete ${kind}?`,
    content: `<p><strong>${html(record.title ?? record.name)}</strong></p><p>${effects[kind]}</p>`,
    submit: kind === 'prompt' ? 'Move to Trash' : `Delete ${kind}`,
    glyph: 'trash',
    danger: true,
    onSubmit: async () => {
      const result = await change(`delete${kind[0].toUpperCase()}${kind.slice(1)}`, id);
      if (!result) return;
      closeDialog(formDialog);
      render();
      notify(kind === 'prompt' ? 'Prompt moved to Trash' : `${kind[0].toUpperCase()}${kind.slice(1)} deleted`);
    },
  });
}

const placeholderPattern = /\{\{([^{}\r\n]+)\}\}/g;

function placeholderMatches(text) {
  return Array.from(text.matchAll(placeholderPattern)).filter(match => match[1].trim());
}

function updateFillVisibility() {
  const state = opened.get(selectedId)?.[activeTab];
  fillPanel.hidden = storyMode || Boolean(draft) || !wide.matches || !state || state.closed ||
    !workspace.classList.contains('library-hidden') || !fillPanel.childElementCount;
}

function prepareFill(prompt, text, names) {
  const tab = opened.get(prompt.id);
  const state = tab?.[activeTab] ?? { text, values: new Map() };
  if (tab) tab[activeTab] = state;
  const fields = names.map((name, i) => `<label class="field">${html(name)}<textarea class="fill-value" name="value-${i}" rows="1"></textarea></label>`);
  fillPanel.innerHTML = `<header>${icon('template')}<h2>Fill &amp; Copy</h2>${iconButton('Close Fill & Copy', 'close-fill', 'close')}</header>
    <p>These values only affect the copy.</p>
    <div class="fill-fields">${fields.join('')}</div>
    <section class="fill-preview"><h3>Preview</h3><div></div></section>
    <footer>${button('Clear values', 'clear-values', null, 'button quiet')}
      <button type="submit" class="button primary">${icon('copy')}Copy filled text</button></footer>`;
  const inputs = [...fillPanel.querySelectorAll('textarea')];
  const filled = () => text.replace(placeholderPattern, (original, key) =>
    key.trim() ? state.values.get(key.trim()) ?? '' : original);
  // Show only the lines affected by substitutions. Keep the original line endings for copying.
  const output = $('.fill-preview > div', fillPanel);
  const marks = [];
  for (const line of text.split(/\r\n?|\n/)) {
    const matches = placeholderMatches(line);
    if (!matches.length) continue;
    const paragraph = document.createElement('div');
    let offset = 0;
    for (const match of matches) {
      const mark = document.createElement('mark');
      marks.push({ mark, name: match[1].trim(), original: match[0] });
      paragraph.append(line.slice(offset, match.index), mark);
      offset = match.index + match[0].length;
    }
    paragraph.append(line.slice(offset));
    output.append(paragraph);
  }
  function update() {
    for (const { mark, name, original } of marks) mark.textContent = state.values.get(name) || original;
  }
  inputs.forEach((input, i) => {
    input.value = state.values.get(names[i]) ?? '';
    input.addEventListener('input', () => {
      state.values.set(names[i], input.value);
      update();
    });
  });
  $('[data-action="clear-values"]', fillPanel).onclick = () => {
    state.values.clear();
    for (const input of inputs) input.value = '';
    update();
    inputs[0].focus();
  };
  $('[data-action="close-fill"]', fillPanel).onclick = () => {
    state.closed = true;
    fillPanel.hidden = true;
    $('[data-action="fill-copy"]', detail)?.focus();
  };
  fillPanel.onsubmit = event => {
    event.preventDefault();
    copy(filled(), 'Filled text copied');
  };
  update();
  updateFillVisibility();
}

function fillAndCopy() {
  if (searchSelection || !opened.has(selectedId)) {
    searchSelection = null;
    renderDetail();
  }
  const state = opened.get(selectedId)[activeTab];
  state.closed = false;
  if (wide.matches) showLibrary(false);
  else workspace.classList.add('show-detail');
  fillPanel.hidden = false;
  $('.fill-value', fillPanel).focus();
}

async function copy(text, message) {
  const source = collection.ownerDocument.hasFocus() ? collection.ownerDocument : document;
  const clipboard = source.defaultView.navigator.clipboard;
  if (clipboard?.writeText) {
    try {
      await clipboard.writeText(text);
      notify(message);
      return true;
    } catch {
      // The copy event is also available on Tailscale's HTTP origin.
    }
  }
  const send = event => {
    event.clipboardData.setData('text/plain', text);
    event.preventDefault();
  };
  source.addEventListener('copy', send, { once: true });
  try {
    if (!source.execCommand('copy')) throw new Error('Copy failed');
    notify(message);
    return true;
  } catch {
    notify('Clipboard unavailable. Select the text and copy it manually.', true);
  } finally {
    source.removeEventListener('copy', send);
  }
}

function versionName(index, history) {
  const label = history[index].label;
  return `Version ${index + 1}${label ? ` · ${label}` : ''}${index === history.length - 1 ? ' · Current' : ''}`;
}

async function openHistory() {
  if (library.shared && !await readyForAction()) return;
  if (collection.ownerDocument !== document) window.focus();
  const prompt = library.prompts.find(item => item.id === selectedId);
  if (!prompt) return;
  historyView = { id: prompt.id, field: activeTab, selected: prompt[activeTab].length - 1, baseline: null, compare: false, whitespace: false };
  historyDialog.setAttribute('aria-labelledby', 'history-title');
  renderHistory();
  historyDialog.showModal();
  $('[data-action="close-history"]', historyDialog).focus();
}

function renderHistory(focus = '') {
  const prompt = library.prompts.find(item => item.id === historyView?.id);
  if (!prompt) {
    if (historyDialog.open) closeDialog(historyDialog);
    return;
  }
  const { field, compare, whitespace } = historyView;
  const history = prompt[field];
  const latest = history.length - 1;
  const selected = Math.min(historyView.selected, latest);
  historyView.selected = selected;
  const selectedVersion = history[selected];
  const baseline = historyView.baseline ?? (selected === latest ? latest - 1 : latest);
  const displayComparison = compare && latest > 0 && history[baseline] && baseline !== selected;
  rescueToast();
  historyDialog.innerHTML = `<div class="dialog-header"><div><h2 id="history-title">${fieldLabel(field)} version history</h2><p>${html(prompt.title)}</p></div>
    ${iconButton('Close history', 'close-history', 'close', 'small')}</div>
    <div class="history-layout"><div class="revision-list" aria-label="Versions">${history.map((entry, index) => `<button type="button" class="revision" aria-current="${index === selected}" data-action="select-version" data-version="${index}"><strong>${html(versionName(index, history))}</strong><small>${versionDate.format(new Date(entry.createdAt))}</small></button>`).reverse().join('')}</div>
    <section class="revision-detail" aria-label="Selected version"><div class="version-actions">
      ${button('Copy version', 'copy-version', 'copy', 'button primary')}
      ${button(selectedVersion.label ? 'Rename version' : 'Name version', 'name-version', 'edit')}
      ${button('Restore version', 'restore-version', 'history', 'button', selected === latest ? 'disabled' : '')}
      ${button(displayComparison ? 'Close comparison' : 'Compare', 'compare', 'compare', 'button', `${latest === 0 ? 'disabled' : ''} aria-pressed="${Boolean(displayComparison)}"`)}
    </div>
    ${displayComparison ? `<div class="compare-controls"><label class="field">Compare with ${selectField('baseline', history.map((entry, index) => index === selected ? '' : option(index, versionName(index, history), baseline)).reverse().join(''))}</label>
      <label class="whitespace-toggle"><input type="checkbox" name="whitespace" ${whitespace ? 'checked' : ''}> Show whitespace</label></div><div class="comparison" role="region" aria-label="Comparison" tabindex="0"></div>`
      : `<div class="text-panel"><div class="text-panel-header"><span>${html(versionName(selected, history))}</span><span>${lineCount(selectedVersion.text)} ${lineCount(selectedVersion.text) === 1 ? 'line' : 'lines'}</span></div><pre class="version-text${selectedVersion.text ? '' : ' empty-text'}"></pre></div>`}
    </section></div>`;

  if (displayComparison) {
    const left = Math.min(baseline, selected);
    const right = Math.max(baseline, selected);
    const comparison = $('.comparison', historyDialog);
    const heading = document.createElement('div');
    heading.className = 'compare-row compare-title';
    heading.innerHTML = `<span>${html(versionName(left, history))}</span><span>${html(versionName(right, history))}</span>`;
    comparison.append(heading);
    const fragment = document.createDocumentFragment();
    for (const [before, after] of compareLines(history[left].text, history[right].text)) {
      const row = document.createElement('div');
      row.className = 'compare-row';
      for (const [line, difference] of [[before, 'removed'], [after, 'added']]) {
        const cell = document.createElement('div');
        cell.className = `compare-line${before !== after && line !== undefined ? ` ${difference}` : ''}`;
        cell.textContent = formatComparisonLine(line, whitespace);
        row.append(cell);
      }
      fragment.append(row);
    }
    comparison.append(fragment);
  } else {
    $('.version-text', historyDialog).textContent = selectedVersion.text || 'Empty version';
  }
  if (focus) $(focus, historyDialog)?.focus();
}

async function exportLibrary() {
  if (saving) return notify('Wait for the current operation to finish.', true);
  const { shared, ...snapshot } = await requestLibrary();
  if (shared?.id !== library?.shared?.id) throw new Error('The library changed. Refresh before exporting.');
  const contents = JSON.stringify(snapshot);
  const data = new Blob([contents], { type: 'application/json;charset=utf-8' });
  const exporter = offline && window.webkit?.messageHandlers?.saveExport;
  if (exporter) {
    try {
      if (!await exporter.postMessage(contents)) return;
      if (data.size > 64 * 1024 * 1024) {
        notify('Export saved. This file exceeds the 64 MB import limit. Follow the large backup recovery steps in the user guide.', true);
      } else notify('Export saved.');
    } catch {
      notify('Could not save the export. Choose a new filename in a writable local folder.', true);
    }
    return;
  }
  const url = URL.createObjectURL(data);
  const download = document.createElement('a');
  download.href = url;
  download.download = `JAM Prompt Library ${new Date().toLocaleDateString('en-CA')}.json`;
  download.click();
  setTimeout(() => URL.revokeObjectURL(url), 30000);
  if (data.size > 64 * 1024 * 1024) {
    notify('Export requested. This file exceeds the 64 MB import limit. Follow the large backup recovery steps in the user guide.', true);
  } else notify('Export requested. Check your downloads for the JSON file.');
}

async function importLibrary(file) {
  let incoming;
  try {
    if (file.size > 64 * 1024 * 1024) throw new Error('This import exceeds 64 MB.');
    incoming = JSON.parse(new TextDecoder('utf-8', { fatal: true }).decode(await file.arrayBuffer()));
  } catch (error) {
    notify(error instanceof SyntaxError || error instanceof TypeError ? 'This file does not contain valid UTF-8 JSON.' : error.message, true);
    return;
  }
  if (incoming?.format !== 'ai-prompt-library' || incoming.schemaVersion !== 1 ||
      ![incoming.prompts, incoming.categories, incoming.folders, incoming.stories ?? []].every(Array.isArray)) {
    notify('Choose a JSON backup exported by JAM Prompt Library.', true);
    return;
  }
  if (paused() || document.querySelector('dialog[open]')) return notify('Finish the current edit and choose the file again.', true);
  const counts = data => `${data.prompts.length} prompts, ${data.stories?.length ?? 0} stories, ${data.folders.length} folders, ${data.categories.length} categories`;
  openForm({
    title: 'Import library',
    content: `<p><strong>${html(file.name)}</strong> · ${counts(incoming)}</p>
      <p>Current library · ${counts(library)}</p>
      <p>A private recovery copy is saved in the data folder under backups before import. Expired Trash items are skipped.</p>
      <div class="import-choices" role="group" aria-label="Import method">
      <label><input type="radio" name="mode" value="merge" checked><span><strong>Merge with library</strong><small>Add imported prompts and their history while keeping your existing library.</small></span></label>
      <label><input type="radio" name="mode" value="replace"><span><strong>Replace library</strong><small>Replace all stories, prompts, folders, categories, and histories with this backup.</small></span></label></div>
      <p id="replace-confirmation" hidden><label><input type="checkbox" name="confirm"> Confirm replacement of the current library</label></p>`,
    submit: 'Import JSON',
    glyph: 'upload',
    onSubmit: async data => {
      if (data.get('mode') === 'replace' && !data.has('confirm')) throw new Error('Confirm replacement before importing.');
      const result = await change('import', null, { library: incoming, mode: data.get('mode'), confirm: data.has('confirm') });
      if (!result) return;
      closeDialog(formDialog);
      resetTree();
      if (data.get('mode') === 'replace') {
        opened.clear();
        storyTabs.clear();
        storyId = undefined;
        expanded.clear();
        currentFolder = selectedId = null;
      }
      render();
      notify('Library imported');
    },
  });
  $('form', formDialog).addEventListener('change', () => {
    const panel = $('#replace-confirmation', formDialog);
    panel.hidden = $('[name="mode"]:checked', formDialog).value !== 'replace';
    if (panel.hidden) $('[name="confirm"]', panel).checked = false;
  });
}

function closePanel(restore = false) {
  if (!panelOpener) return;
  const trigger = panelOpener;
  panelOpener = null;
  $('#' + trigger.getAttribute('aria-controls')).hidden = true;
  trigger.setAttribute('aria-expanded', 'false');
  if (restore) trigger.focus({ preventScroll: true });
}

function closeSidebar() {
  closePanel();
  sidebar.classList.remove('open');
  workspace.classList.remove('library-open');
  sidebarOpener?.setAttribute('aria-expanded', 'false');
  sidebarOpener = null;
}

function resetTree() {
  view = { kind: 'tree', id: null };
  search.value = '';
  searchSelection = null;
}

function showTree(action) {
  resetTree();
  const selected = library.prompts.find(item => item.id === selectedId && !item.trashedAt);
  if (action === 'expand-all') {
    expanded.add(null);
    for (const folder of library.folders) expanded.add(folder.id);
  } else if (action === 'collapse-all') {
    expanded.clear();
    currentFolder = null;
  } else if (selected) {
    revealFolder(selected.folderId);
    currentFolder = selected.folderId;
  }
  render({ reveal: action !== 'collapse-all' });
  const row = action === 'show-selected' && $('.prompt-card[aria-current="true"]');
  (row || $('#prompt-list .nav-link')).focus();
}

function toggleFolder(id) {
  if (expanded.has(id)) {
    expanded.delete(id);
    if (currentFolder === id || folderPath(currentFolder).some(folder => folder.id === id)) currentFolder = null;
  } else {
    expanded.add(id);
    currentFolder = id;
  }
  renderList();
  $(`.folder-row[data-drop="${id ?? ''}"] .nav-link`).focus();
}

function activateView(kind, id) {
  if (!library || !discardDraft()) return;
  showLibrary(true);
  view = { kind, id };
  search.value = '';
  searchSelection = null;
  workspace.classList.remove('show-detail');
  closeSidebar();
  render();
  $('#prompt-list').scrollTop = 0;
  ($('[data-action="show-tree"]') ?? $('.prompt-card') ?? search).focus();
}

function openPrompt(id, fromTab = false) {
  if ((draft || saving) && !discardDraft()) return false;
  if (fromTab) resetTree();
  if (fromTab || selectedId !== id) activeTab = opened.get(id)?.field ?? 'prompt';
  selectedId = id;
  searchSelection = null;
  currentFolder = library.prompts.find(prompt => prompt.id === id).folderId;
  revealFolder(currentFolder);
  workspace.classList.add('show-detail');
  detail.scrollTop = 0;
  closeSidebar();
  render();
  const back = $('.back-button', detail);
  if (fromTab) $('.current .document-title', documents)?.focus();
  else if (back?.getClientRects().length) back.focus();
  else $(`.prompt-card[data-id="${id}"]`)?.focus();
  return true;
}

async function togglePromptFlag(prompt, action) {
  if (!await change(action, prompt.id)) return;
  render();
  notify(action === 'favorite' ? (prompt.favorite ? 'Removed from favorites' : 'Added to favorites') : (prompt.pinned ? 'Prompt unpinned' : 'Prompt pinned'));
}

async function activate(target) {
  const { action, kind, field } = target.dataset;
  const id = target.dataset.id || null;
  if (library?.shared && ['copy-current', 'copy-range', 'copy-result', 'step-copy', 'fill-copy'].includes(action)
      && !paused() && !await readyForAction()) return;
  const prompt = library?.prompts.find(item => item.id === selectedId);
  if (storyMode && target.closest('#detail, #story-controls')) {
    const story = library.stories.find(item => item.id === storyId);
    if (action === 'undo-story' && undoStory) {
      const result = await change('undoStory', null, { token: undoStory.token });
      if (result) { storyId = result.id; render(); notify('Story change undone'); }
      return;
    }
    if (action === 'create-story') { storyForm('createStory'); return; }
    if (action === 'browse-stories') {
      showLibrary(true);
      $('#collection-toggle').ownerDocument.defaultView.focus();
      openSidebar($('#collection-toggle'));
      return;
    }
    if (!story) return;
    if (action === 'copy-range') { copyRange(story); return; }
    const stepId = target.closest('[data-step]')?.dataset.step;
    const index = story.steps.findIndex(step => step.id === stepId);
    const step = story.steps[index];
    if (action === 'jump-step') {
      const row = detail.querySelector(`[data-step="${stepId}"]`);
      row?.focus({ preventScroll: true });
      row?.scrollIntoView({ block: 'start' });
      return;
    }
    const forms = { 'add-step': 'addStep', 'edit-step': 'editStep', 'delete-step': 'deleteStep', 'rename-story': 'renameStory', 'delete-story': 'deleteStory' };
    if (forms[action]) storyForm(forms[action], story, step);
    if (action === 'step-copy' && step) await copy(step.text, 'Story prompt copied');
    if (action === 'step-up' && index > 0) await moveStoryStep(stepId, story.steps[index - 1].id);
    if (action === 'step-down' && index < story.steps.length - 1) await moveStoryStep(stepId, story.steps[index + 2]?.id ?? null);
    return;
  }
  switch (action) {
    case 'retry':
      await refresh();
      break;
    case 'navigate':
      if (kind === 'folder' && target.closest('.folder-row')) toggleFolder(id);
      else activateView(kind, id);
      break;
    case 'show-tree':
    case 'show-selected':
    case 'expand-all':
    case 'collapse-all':
      if (library) showTree(action);
      break;
    case 'add-here':
      startEdit(true, false, { kind: 'folder', id });
      break;
    case 'select-document':
      if (storyMode) selectStory(id);
      else if (opened.has(id)) openPrompt(id, true);
      break;
    case 'close-document':
      if (storyMode) closeStoryTab(id);
      else closeDocument(id);
      break;
    case 'open-prompt':
      openPrompt(id);
      break;
    case 'back':
      workspace.classList.remove('show-detail');
      $(`.prompt-card[data-id="${selectedId}"]`)?.focus();
      break;
    case 'new-category':
    case 'edit-category':
      openCategory(id);
      break;
    case 'new-folder':
    case 'edit-folder':
      openFolder(id);
      break;
    case 'edit-prompt':
      startEdit(false);
      break;
    case 'cancel-editor':
      if (discardDraft()) {
        render();
        $('[data-action="edit-prompt"]', detail)?.focus();
      }
      break;
    case 'tab':
      changeTab(field);
      break;
    case 'fill-copy':
      if (prompt) fillAndCopy();
      break;
    case 'copy-result': {
      const result = library.prompts.find(item => item.id === id);
      if (result) await copy(current(result), 'Prompt copied');
      break;
    }
    case 'duplicate':
      startEdit(false, true);
      break;
    case 'name-version': {
      const { field, selected, id } = historyView;
      const version = prompt[field][selected];
      openForm({
        title: 'Name version',
        content: `<label class="field">Version name<input name="label" maxlength="120" value="${html(version.label ?? '')}" autofocus></label>`,
        submit: 'Save name',
        onSubmit: async data => {
          if (!await change('nameVersion', id, { field, version: selected, label: data.get('label').trim() })) return;
          closeDialog(formDialog);
          renderHistory('[data-action="name-version"]');
        },
      });
      break;
    }
    case 'copy-current':
      if (prompt) await copy(current(prompt, activeTab), `${fieldLabel(activeTab)} copied`);
      break;
    case 'favorite':
    case 'pin':
      if (prompt) {
        await togglePromptFlag(prompt, action);
        $(`[data-action="${action}"]`, detail)?.focus();
      }
      break;
    case 'delete-category':
      confirmDelete('category', id);
      break;
    case 'delete-folder':
      confirmDelete('folder', id);
      break;
    case 'restore-prompt':
      if (prompt && await change('restorePrompt', prompt.id)) {
        render();
        notify('Prompt restored to the library');
      }
      break;
    case 'close-form':
      if (!saving && !busyForm) closeDialog(formDialog, true);
      break;
    case 'history':
      openHistory();
      break;
    case 'close-history':
      if (!saving) closeDialog(historyDialog);
      break;
    case 'select-version':
      historyView.selected = Number(target.dataset.version);
      historyView.baseline = null;
      renderHistory(`[data-version="${historyView.selected}"]`);
      break;
    case 'copy-version':
      if (prompt) await copy(prompt[historyView.field][historyView.selected].text, `Version ${historyView.selected + 1} copied`);
      break;
    case 'compare':
      historyView.compare = !historyView.compare;
      renderHistory('[data-action="compare"]');
      break;
    case 'restore-version':
      if (!prompt) break;
      if (await change('restore', prompt.id, { field: historyView.field, version: historyView.selected })) {
        const restored = historyView.selected + 1;
        historyView.selected = library.prompts.find(item => item.id === prompt.id)[historyView.field].length - 1;
        historyView.baseline = null;
        historyView.compare = false;
        render();
        renderHistory('[data-action="copy-version"]');
        notify(`Version ${restored} restored`);
      }
      break;
  }
}

function handleAction(event) {
  const target = event.target.closest('[data-action]');
  if (target) activate(target).catch(error => notify(error.message, true));
  if (event.target.closest('#library-toggle, #library-more, #collection-toggle, #mode-switch, #prompt-mode, #sidebar-toggle, [data-story-select]') ||
      ['navigate', 'open-prompt', 'select-document', 'show-tree', 'show-selected', 'tab',
        'expand-all', 'collapse-all', 'jump-step', 'back', 'cancel-editor'].includes(target?.dataset.action)) {
    checkShared();
  }
}

for (const dialog of [formDialog, historyDialog]) {
  dialog.addEventListener('cancel', event => {
    event.preventDefault();
    if (!saving && !busyForm) closeDialog(dialog, true);
  });
}

historyDialog.addEventListener('change', event => {
  if (event.target.name === 'baseline') {
    historyView.baseline = Number(event.target.value);
    renderHistory('[name="baseline"]');
  } else if (event.target.name === 'whitespace') {
    historyView.whitespace = event.target.checked;
    renderHistory('[name="whitespace"]');
  }
});

function updateSearch() {
  if (storyMode) {
    closeSidebar();
    showLibrary(true);
    render();
    return;
  }
  if (!draft && library) workspace.classList.remove('show-detail');
  if (!draft && search.value.trim()) {
    searchSelection ??= { selectedId, activeTab };
  } else if (searchSelection) {
    ({ selectedId, activeTab } = searchSelection);
    searchSelection = null;
  }
  render();
  if (search.value.trim()) $('#prompt-list').scrollTop = 0;
  else $('.prompt-card[aria-current="true"]')?.scrollIntoView({ block: 'nearest' });
}

search.addEventListener('input', updateSearch);
search.addEventListener('keydown', event => {
  if (storyMode && event.key === 'Enter' && !event.isComposing && search.value.trim()) {
    event.preventDefault();
    $('#story-controls [data-story-select]')?.click();
  }
});
$('#clear-search').addEventListener('click', () => { search.value = ''; updateSearch(); search.focus(); });
$('#sort').addEventListener('change', () => {
  if (library) renderList();
  closePanel(true);
});

for (const trigger of [$('#library-more'), $('#filters-toggle')]) {
  const panel = $('#' + trigger.getAttribute('aria-controls'));
  trigger.addEventListener('click', () => {
    const wasOpen = panelOpener === trigger;
    if (trigger.id === 'filters-toggle') showLibrary(true);
    if (storyMode) closeSidebar();
    else closePanel();
    if (wasOpen) return;
    panelOpener = trigger;
    trigger.setAttribute('aria-expanded', 'true');
    panel.hidden = false;
    panel.scrollTop = 0;
    const first = [...panel.querySelectorAll('button:enabled, select')].find(item => item.getClientRects().length);
    first?.focus({ preventScroll: true });
  });
  panel.addEventListener('click', event => {
    if (event.target.closest('button')) closePanel(true);
  }, true);
}

function openSidebar(trigger) {
  closeSidebar();
  sidebarOpener = trigger;
  trigger.setAttribute('aria-expanded', 'true');
  if (storyMode) {
    sidebar.classList.add('open');
    ($('#navigation [aria-current="page"]') ?? $('#navigation button') ?? $('#close-sidebar')).focus();
  } else {
    fillPanel.hidden = true;
    workspace.classList.add('library-open');
    search.focus();
  }
}

for (const trigger of [$('#sidebar-toggle'), $('#collection-toggle')]) {
  trigger.addEventListener('click', () => {
    if (sidebarOpener === trigger) dismissSidebar();
    else openSidebar(trigger);
  });
}
function dismissSidebar() {
  const trigger = sidebarOpener;
  closeSidebar();
  trigger?.focus();
}
$('#close-sidebar').addEventListener('click', dismissSidebar);
function dismissOutside(event) {
  const target = event.target;
  if (target.closest('dialog, .context-menu')) return;
  if (panelOpener && !target.closest('.library-panel, #filters-toggle, #library-more')) closePanel();
  const inside = storyMode ? '#sidebar, #collection-toggle' : '.collection, #sidebar-toggle';
  if (sidebarOpener && !target.closest(inside)) closeSidebar();
}

// Undefined selects the first available story. Null keeps the last closed tab closed.
let storyId;
const storyTabs = new Map();

function selectStory(id) {
  if (saving) return;
  storyId = id;
  search.value = '';
  closeSidebar();
  render();
  detail.scrollTop = 0;
  const step = storyTabs.get(id)?.step;
  if (step) {
    $(`.story-step[data-step="${step}"]`, detail)?.scrollIntoView({ block: 'nearest' });
    $('.outline-row [aria-current="true"]')?.scrollIntoView({ block: 'nearest' });
  }
  $('.current .document-title', documents)?.focus();
}

function closeStoryTab(id) {
  if (saving || !storyTabs.has(id)) return;
  const ids = [...storyTabs.keys()];
  const index = ids.indexOf(id);
  storyTabs.delete(id);
  if (storyId === id) selectStory(ids[index + 1] ?? ids[index - 1] ?? null);
  else {
    renderTabs(storyTabs, storyId, 'list');
    $('.current .document-title', documents)?.focus();
  }
  if (!storyId) {
    showLibrary(true);
    $('#collection-toggle').focus();
  }
}

detail.addEventListener('focusin', event => {
  const step = event.target.closest('.story-step');
  if (!step) return;
  const id = step.dataset.step;
  const tab = storyTabs.get(storyId);
  if (tab) tab.step = id;
  for (const row of $('#story-controls').querySelectorAll('.outline-row')) {
    $('button', row).setAttribute('aria-current', String(row.dataset.step === id));
  }
});

function storyResults(stories, selected) {
  return stories.map(item => `<div class="nav-row ${item === selected ? 'active' : ''}"><button class="nav-link" data-story-select="${item.id}" ${item === selected ? 'aria-current="page"' : ''}>${icon('list')}<span class="nav-name">${html(item.title)}</span><span class="nav-count">${item.steps.length}</span></button></div>`).join('');
}

let draggingStep = null;
let undoStory = null;

function copyRange(story) {
  const length = story.steps.length;
  openForm({
    title: 'Copy a story range',
    content: `<div class="form-fields"><label class="field">From prompt<input type="number" min="1" max="${length}" name="first" value="1" required autofocus></label><label class="field">Through prompt<input type="number" min="1" max="${length}" name="last" value="${length}" required></label><label><input type="checkbox" name="headings"> Include prompt numbers and titles</label></div>`,
    submit: 'Copy range', glyph: 'copy',
    onSubmit: async data => {
      const first = Number(data.get('first')), last = Number(data.get('last'));
      if (last < first) throw new Error('The last prompt must come after or equal the first.');
      const text = story.steps.slice(first - 1,last).map((step,i) => {
        const heading = `Prompt ${first+i}${step.stepTitle ? ' · ' + step.stepTitle : ''}`;
        return data.has('headings') ? heading + '\n' + step.text : step.text;
      }).join('\n\n');
      if (await copy(text, 'Story range copied')) closeDialog(formDialog);
    },
  });
}

function renderStories() {
  const terms = search.value.toLocaleLowerCase().trim().split(/\s+/).filter(Boolean);
  const stories = library.stories.filter(story => {
    if (!terms.length) return true;
    const text = [story.title, ...story.steps.map(step => (step.stepTitle ?? '') + '\n' + step.text)].join('\n').toLocaleLowerCase();
    return terms.every(term => text.includes(term));
  });
  const available = new Map(library.stories.map(item => [item.id, item]));
  for (const [id, tab] of storyTabs) {
    if (!available.has(id)) storyTabs.delete(id);
    else tab.title = available.get(id).title;
  }
  const story = storyId === null ? null : available.get(storyId) ?? available.get(storyTabs.keys().next().value) ?? library.stories[0];
  if (story) {
    storyId = story.id;
    if (!storyTabs.has(storyId)) storyTabs.set(storyId, { title: story.title });
  }
  renderTabs(storyTabs, story?.id, 'list');
  const controls = $('#story-controls');
  const undo = undoStory?.revision === library.revision && undoStory.stamp === library.shared?.stamp
    ? button('Undo last change','undo-story','history', 'button quiet') : '';
  controls.hidden = false;
  $('#clear-search').hidden = !search.value;
  $('#navigation').innerHTML = `<div class="nav-heading"><h2>Stories</h2></div>${storyResults(library.stories, story)}`;
  if (terms.length || !story) {
    controls.scrollTop = 0;
    controls.innerHTML = `<h2>${terms.length ? 'Search results' : 'Stories'}</h2>${storyResults(stories, story) ||
      `<p>${terms.length ? 'No matching stories' : 'No stories yet'}</p>`}`;
  }
  if (!story) {
    const empty = !library.stories.length;
    detail.innerHTML = `<div class="blank-state"><span class="blank-icon">${icon('list')}</span><h2>${empty ? 'No stories yet' : 'Select a story'}</h2>
      <p>${empty ? 'Create a story to start its prompt sequence.' : 'Open a story to read or arrange its prompts.'}</p>
      ${empty ? button('New story', 'create-story', 'plus', 'button primary') : button('Browse stories', 'browse-stories', 'list')}${undo}</div>`;
    return;
  }
  const count = `${story.steps.length} ${story.steps.length === 1 ? 'prompt' : 'prompts'}`;
  const add = button('Add prompt', 'add-step', 'plus', 'button primary');
  const tab = storyTabs.get(story.id);
  if (!story.steps.some(step => step.id === tab.step)) tab.step = story.steps[0]?.id;
  if (!terms.length) {
    controls.innerHTML = `<header>${icon('list')}<h2>${html(story.title)}</h2></header>
      <nav class="story-outline" aria-label="Story outline"><h3>Outline <span>${story.steps.length}</span></h3>${story.steps.map((step,i) => {
        const label = step.stepTitle || step.text.trim().split(/\r?\n/)[0].slice(0,64) || 'Untitled prompt';
        return `<div class="outline-row" data-step="${step.id}"><span class="step-handle" draggable="true" title="Drag to reorder">⠿</span><button data-action="jump-step" aria-current="${step.id === tab.step}" title="${html(label)}"><span>${i+1}</span>${html(label)}</button></div>`;
      }).join('')}</nav>${collection.ownerDocument !== document ? add : ''}`;
  }
  detail.innerHTML = `<div class="detail-inner reader story-list">
    <div class="reader-tools">
      <div class="breadcrumbs"><button data-action="browse-stories">Stories</button>${icon('chevron-right')}<span>${html(story.title)}</span></div>
      ${iconButton('Rename story','rename-story','edit')}${iconButton('Delete story','delete-story','trash')}
    </div>
    <header class="detail-header"><h2 class="detail-title">${html(story.title)}</h2>
      <div class="detail-meta"><span class="category-label">Story</span><span>${count}</span></div>
    </header>
    <ol class="story-sequence">${story.steps.map((step,index) => `<li class="story-step" tabindex="-1" data-step="${step.id}"><div class="step-tools"><span draggable="true" class="step-handle" title="Drag to reorder">⠿</span><strong><span>Prompt ${index + 1}</span>${step.stepTitle ? ` · ${html(step.stepTitle)}` : ''}</strong>
      ${iconButton('Move up','step-up','chevron-down','step-up',index === 0 ? 'disabled' : '')}
      ${iconButton('Move down','step-down','chevron-down','',index === story.steps.length-1 ? 'disabled' : '')}
      ${iconButton('Copy prompt','step-copy','copy')}${iconButton('Edit prompt','edit-step','edit')}${iconButton('Delete prompt','delete-step','trash')}</div><pre class="version-text"></pre></li>`).join('')}</ol>
    ${story.steps.length ? '' : '<p class="empty-text">Add the first prompt to begin your story.</p>'}
    <div class="detail-actions">${undo}${story.steps.length ? button('Copy range','copy-range','copy') : ''}${add}</div></div>`;
  detail.querySelectorAll('.version-text').forEach((element,index) => { element.textContent = story.steps[index].text; });
}

const recovery = createRecovery(message => notify(message, true));
let checkedRecovery = false;

function savePromptRecovery() {
  if (draftChanged()) recovery.save('prompt', { ...draft, tab: activeTab, source: library.shared?.id });
  else recovery.clear('prompt');
}

function matchesOriginal({ id, initial }) {
  const original = library.prompts.find(item => item.id === id && !item.trashedAt);
  return original && original.title === initial.title && current(original) === initial.prompt &&
    current(original, 'template') === initial.template && original.folderId === initial.folderId &&
    original.categoryId === initial.categoryId;
}

function offerRecovery() {
  const entries = recovery.entries();
  if (!entries.length) return;
  const otherSource = value => value.source !== library.shared?.id;
  openForm({
    title: 'Recover unfinished edit',
    content: `<label class="field">Saved in this browser${selectField('key',entries.map(entry => {
      const v = entry.value;
      const title = otherSource(v) ? 'Another library' :
        v.fields?.title || v.stepTitle || v.title || library.stories.find(s => s.id === v.storyId)?.title || 'Untitled';
      return option(entry.key, `${entry.kind === 'prompt' ? 'Prompt' : 'Story'} · ${title} · ${versionDate.format(new Date(entry.time))}`, entries[0].key);
    }).join(''))}</label>`,
    submit: 'Resume editing',
    secondary: button('Discard draft','discard-recovery','trash','button quiet danger push'),
    onSubmit: data => {
      const entry = entries.find(item => item.key === data.get('key'));
      const v = entry.value;
      const separate = otherSource(v);
      if (separate && !window.confirm('This draft belongs to another library. Open it as a new item here? Saving it will add its contents to the current library.')) return;
      closeDialog(formDialog);
      if (entry.kind === 'story') {
        if (!storyMode) $('#mode-switch').click();
        const story = separate ? undefined : library.stories.find(item => item.id === v.storyId);
        let step = story?.steps.find(item => item.id === v.stepId);
        if (story || ['createStory','renameStory'].includes(v.action)) {
          storyId = story?.id ?? null;
          render();
          if (step && (!v.original || step.text !== v.original.text || step.stepTitle !== v.original.stepTitle)) step = null;
          let action = v.action;
          if (action === 'editStep' && !step) action = 'addStep';
          if (action === 'renameStory' && (!story || v.originalTitle !== story.title)) action = 'createStory';
          storyForm(action, action === 'createStory' ? undefined : story, step, v);
          if (action !== v.action) notify('The original changed. This edit will be saved separately.');
          recovery.resume('story', entry);
          return;
        }
        if (storyMode) $('#prompt-mode').click();
        startEdit(true, false, view, true);
        draft.fields.title = v.stepTitle || 'Recovered story prompt';
        draft.fields.prompt = v.text;
        notify('The original story was removed. Recovered the text as a new prompt.');
      } else {
        if (storyMode) $('#prompt-mode').click();
        const compatible = !separate && matchesOriginal(v);
        draft = { id: compatible ? v.id : null, fields: v.fields, initial: v.initial };
        if (v.id && !compatible) notify('Recovered this edit as a new prompt.');
        if (separate || !byFolder.has(draft.fields.folderId)) draft.fields.folderId = null;
        if (separate || !byCategory.has(draft.fields.categoryId)) draft.fields.categoryId = null;
        selectedId = draft.id;
        activeTab = v.tab === 'template' ? 'template' : 'prompt';
      }
      recovery.resume('prompt', entry);
      workspace.classList.add('show-detail');
      renderEditor();
      $('[name="title"]', detail).focus();
    },
  });
  $('[data-action="discard-recovery"]', formDialog).addEventListener('click', () => {
    const entry = entries.find(item => item.key === $('[name="key"]', formDialog).value);
    if (!entry || !window.confirm('Permanently discard this unfinished edit?')) return;
    recovery.remove(entry);
    closeDialog(formDialog);
    offerRecovery();
  });
}

async function storyForm(action, story, step, recovered) {
  if (!recovered && library.shared && !action.startsWith('delete')) {
    if (!await readyForAction()) return;
    const currentStory = story && itemById(library.stories, story.id);
    const currentStep = step && currentStory && itemById(currentStory.steps, step.id);
    if ((story && !currentStory) || (step && !currentStep)) return notify('The story or scene was removed.', true);
    story = currentStory;
    step = currentStep;
  }
  const titles = { createStory: 'New story', renameStory: 'Rename story', deleteStory: 'Delete story', addStep: 'Add prompt', editStep: 'Edit prompt', deleteStep: 'Delete story prompt' };
  const deleting = action.startsWith('delete');
  const editingText = ['addStep','editStep'].includes(action);
  let raw = recovered?.text ?? step?.text ?? '';
  storyDirty = Boolean(recovered);
  const target = deleting ? `<p><strong>${html(story.title)}</strong> · ${story.steps.length} prompts</p>` : '';
  openForm({
    title: titles[action],
    content: deleting ? target + `<p>${step ? 'Remove prompt ' + (story.steps.indexOf(step) + 1) + ' from the sequence?' : 'Delete this story and its entire prompt sequence?'} You can undo this only until the next change or restart.</p>` :
      editingText ? `<label class="field">Scene title (optional)<input name="stepTitle" maxlength="120" value="${html(recovered?.stepTitle ?? step?.stepTitle ?? '')}"></label><label class="field">Prompt text<textarea name="text" class="text-editor" autofocus required></textarea></label>` :
      `<label class="field">Story title<input name="title" maxlength="120" required autofocus value="${html(recovered?.title ?? story?.title ?? '')}"></label>`,
    submit: deleting ? 'Delete' : action === 'createStory' ? 'Create story' : editingText && !step ? 'Add prompt' : 'Save',
    danger: deleting,
    onSubmit: async data => {
      const result = await change(action, story?.id ?? null, { title: data.get('title'), stepTitle: data.get('stepTitle')?.trim(), text: raw, stepId: step?.id });
      if (!result) return;
      if (action === 'createStory' || result.copied) {
        storyId = result.id;
        search.value = '';
        detail.scrollTop = 0;
      }
      closeDialog(formDialog);
      closeSidebar();
      render();
      if (result.copied) notify('Story saved as a copy');
      ($('[data-action="add-step"]') ?? $('[data-action="undo-story"]') ?? $('#new-prompt')).focus();
    },
  });
  if (!deleting) {
    $('form',formDialog).addEventListener('input', () => {
      storyDirty = true;
      const data = new FormData($('form',formDialog));
      recovery.save('story', { action, source: library.shared?.id, storyId: story?.id, originalTitle: story?.title, stepId: step?.id,
        title: data.get('title'), stepTitle: data.get('stepTitle'), text: raw, original: step });
    });
  }
  if (editingText) {
    const editor = $('textarea', formDialog);
    editor.value = raw;
    let selection, pasted;
    editor.onbeforeinput = () => { selection = { start: editor.selectionStart, end: editor.selectionEnd }; };
    editor.onpaste = event => { pasted = event.clipboardData?.getData('text/plain'); };
    editor.oninput = () => { raw = editExactText(raw, editor.value, selection, pasted); selection = pasted = undefined; };
    editor.onkeydown = event => {
      if ((event.ctrlKey || event.metaKey) && event.key === 'Enter') { event.preventDefault(); editor.form.requestSubmit(); }
    };
  }
}

async function moveStoryStep(stepId, beforeId) {
  if (await change('moveStep', storyId, { stepId, beforeId })) {
    render();
    $(`.story-step[data-step="${stepId}"]`, detail)?.focus();
  }
}

for (const surface of [detail, $('#story-controls')]) {
surface.addEventListener('dragstart', event => {
  const handle = event.target.closest('.step-handle');
  if (!handle) return;
  event.stopPropagation();
  draggingStep = handle.closest('[data-step]').dataset.step;
  event.dataTransfer.effectAllowed = 'move';
  event.dataTransfer.setData('text/plain', draggingStep);
});
function clearStepDrop() {
  $('.drop-before,.drop-after')?.classList.remove('drop-before','drop-after');
}
surface.addEventListener('dragover', event => {
  const row = event.target.closest('[data-step]');
  if (!draggingStep || !row) return;
  event.preventDefault();
  clearStepDrop();
  const box = row.getBoundingClientRect();
  row.classList.add(event.clientY < box.top + box.height / 2 ? 'drop-before' : 'drop-after');
});
surface.addEventListener('drop', event => {
  const row = event.target.closest('[data-step]');
  if (!draggingStep || !row) return;
  event.preventDefault();
  const before = row.classList.contains('drop-after') ? row.nextElementSibling?.dataset.step ?? null : row.dataset.step;
  moveStoryStep(draggingStep,before).catch(error => notify(error.message,true));
  draggingStep = null;
  clearStepDrop();
});
surface.addEventListener('dragend', () => { draggingStep = null; clearStepDrop(); });
}
collection.addEventListener('click', event => {
  const target = event.target.closest('[data-story-select]');
  if (target) selectStory(target.dataset.storySelect);
});
$('#mode-switch').addEventListener('click', () => switchMode(true));
$('#prompt-mode').addEventListener('click', () => switchMode(false));
function switchMode(stories) {
  if (!library || storyMode === stories || !discardDraft()) return;
  if (searchSelection) ({ selectedId, activeTab } = searchSelection);
  storyMode = stories;
  $('#documents').setAttribute('aria-label', stories ? 'Open stories' : 'Open prompts');
  $('#index-label').textContent = stories ? 'Outline' : 'Library';
  libraryToggle.setAttribute('aria-expanded', String(!workspace.classList.contains(stories ? 'outline-hidden' : 'library-hidden')));
  $('#new-document').title = stories ? 'New story' : 'New prompt';
  $('#new-document').setAttribute('aria-label', $('#new-document').title);
  $('#filters-toggle').hidden = stories;
  fillPanel.hidden = true;
  positionSearch();
  search.value = '';
  workspace.classList.toggle('story-mode', storyMode);
  if (!storyMode) $('#story-controls').hidden = true;
  workspace.classList.remove('show-detail');
  closeSidebar();
  $('#mode-switch').setAttribute('aria-pressed', String(storyMode));
  $('#prompt-mode').setAttribute('aria-pressed', String(!storyMode));
  searchSelection = null;
  $('#collection-toggle').hidden = !storyMode;
  $('#sidebar-toggle').setAttribute('aria-controls', storyMode ? 'sidebar' : 'prompt-list');
  $('#new-prompt span').textContent = storyMode ? 'New story' : 'New';
  $('#new-prompt').title = storyMode ? 'New story' : 'New prompt';
  $('#new-prompt').setAttribute('aria-label', $('#new-prompt').title);
  search.placeholder = storyMode ? 'Search stories' : 'Search prompts';
  search.setAttribute('aria-label', storyMode ? 'Search stories' : 'Search prompts');
  detail.setAttribute('aria-label', storyMode ? 'Selected story' : 'Selected prompt');
  detail.scrollTop = 0;
  render();
}
$('#new-prompt').addEventListener('click', () => {
  if (!library) return;
  if (storyMode) storyForm('createStory');
  else startEdit(true);
});
const serverButton = $('#server-toggle');
let checkingServer;
let serverAction;

function showServer(running, port) {
  serverAction = running ? 'stop' : offline ? 'start' : 'reconnect';
  serverButton.textContent = running ? 'Stop Server' : offline ? 'Start Server' : 'Reconnect';
  const address = port ? ' at http://127.0.0.1:' + port + '/' : '';
  serverButton.title = running ? 'Stop the library server' + address + ' for all devices'
    : offline ? 'Start the local library server' + address
      : 'Start the server in the desktop app, then reconnect this tab';
}

async function desktopServer(action) {
  const options = { cache: 'no-store', signal: AbortSignal.timeout?.(8000) };
  if (action) Object.assign(options, {
    method: 'POST', headers: { 'X-Prompt-Library': '1', 'Content-Type': 'application/json' }, body: '{}',
  });
  const response = await fetch('/api/server' + (action ? '/' + action : ''), options);
  const state = await response.json();
  if (!response.ok || typeof state.running !== 'boolean') {
    throw new Error(state?.error || 'Could not check the server.');
  }
  showServer(state.running, state.port);
  if (action) notify(state.running ? 'Server running at http://127.0.0.1:' + state.port + '/' : 'Server stopped');
}

async function checkServer(action) {
  if (checkingServer) return;
  if (action) serverButton.disabled = true;
  checkingServer = desktopServer(action);
  try {
    await checkingServer;
  } catch (error) {
    if (action || serverAction !== 'retry') notify(error.message, true);
    serverAction = 'retry';
    serverButton.textContent = 'Retry Server';
    serverButton.title = 'Check the local server again';
  } finally {
    checkingServer = null;
    serverButton.disabled = false;
  }
}

serverButton.addEventListener('click', async () => {
  if (!offline && saving) return notify('Wait for the save to finish before stopping the server.');
  const action = serverAction;
  serverButton.disabled = true;
  if (offline) {
    // Focus can trigger a status check just before the click.
    if (checkingServer) await checkingServer.catch(() => {});
    return checkServer(action === 'retry' ? undefined : action);
  }
  try {
    if (action === 'stop') {
      await requestLibrary({ shutdown: true });
      browserStopped = true;
      showServer(false);
      notify('Server stopped. Start it in the desktop app, then reconnect this tab.');
    } else {
      await requestLibrary({ revision: library?.shared?.stamp ?? library?.revision });
      browserStopped = false;
      showServer(true);
      notify('Library reconnected');
      refresh();
    }
  } catch {
    notify(browserStopped ? 'Start the server in the desktop app, then reconnect this tab.'
      : 'Could not confirm shutdown. Check the connection and try again.', true);
  } finally {
    serverButton.disabled = false;
  }
});

if (offline) {
  checkServer();
  window.addEventListener('focus', () => checkServer());
  setInterval(() => { if (!document.hidden) checkServer(); }, 5000);
} else {
  showServer(true);
  serverButton.disabled = false;
}
function manageSharing() {
  if (!localDevice) return notify('Manage sharing on the computer running the library.');
  if (paused()) return notify('Finish the current edit before switching libraries.', true);
  const shared = library?.shared ?? (unavailableId ? { id: unavailableId } : null);
  if (!library && !shared) return;
  openForm({
    title: 'Shared library',
    content: shared ? `<p>The app checks the shared file when you return, browse the library or start editing. Each save checks again before writing. There are no background checks while you’re idle.</p>
      <p>Disconnect to reopen your previous local library. Both files stay in place. Changes are not copied between them.</p>` :
      `<p>Use one live file on this computer or a trusted network drive. Your local library stays here.</p>
      <div class="import-choices" role="group" aria-label="Shared file">
        <label><input type="radio" name="mode" value="connect" checked><span><strong>Connect to an existing file</strong><small>Open the shared library without merging local entries.</small></span></label>
        <label><input type="radio" name="mode" value="create"><span><strong>Create from this library</strong><small>Include all prompts, versions, Trash and stories. Choose a new filename.</small></span></label>
      </div>
      <div class="form-fields shared-path"><label class="field">Full path to the JSON file<input autofocus name="path" required autocomplete="off" spellcheck="false" placeholder="${navigator.platform.startsWith('Win') ? 'Z:\\Team\\Library.json' : '/mnt/team/Library.json'}"></label></div>
      <p>Anyone with folder access may read your library. Use a folder with file locking and atomic renames. Avoid cloud sync folders.</p>`,
    submit: shared ? 'Disconnect' : 'Connect',
    onSubmit: async data => {
      saving = true;
      try {
        const values = shared ? { mode: 'disable' } : { mode: data.get('mode'), path: data.get('path').trim() };
        const result = await requestLibrary({ command: { action: 'sharing', values, revision: library?.revision, shared } });
        if (result.conflict) throw new Error(result.error);
        closeDialog(formDialog);
        refreshFailed = false;
        workspace.classList.remove('show-detail');
        adopt(result.library);
        render();
        notify(shared ? 'Local library reopened' : 'Shared library connected');
        if (!checkedRecovery) { checkedRecovery = true; offerRecovery(); }
      } finally { saving = false; }
    },
  });
  if (offline && !shared) {
    const path = $('[name=path]', formDialog);
    path.parentElement.insertAdjacentHTML('afterend', button('Browse…', 'browse-share', 'folder-open'));
    const browse = $('[data-action=browse-share]', formDialog);
    browse.onclick = async () => {
      const mode = $('[name=mode]:checked', formDialog).value;
      browse.disabled = true;
      try {
        const selected = await (window.desktopAppearance?.chooseLibrary(mode) ??
          window.webkit.messageHandlers.chooseLibrary.postMessage(mode));
        if (selected) path.value = selected;
        path.focus();
      } catch { notify('Choose a local or mounted folder, or enter the path directly.', true); }
      finally { browse.disabled = false; }
    };
  }
  if (!shared) formDialog.querySelector('form').addEventListener('change', () => {
    $('[type=submit]', formDialog).textContent = $('[name=mode]:checked', formDialog).value === 'create' ? 'Create and connect' : 'Connect';
  });
}
$('#sharing').addEventListener('click', manageSharing);
sharedStatus.addEventListener('click', manageSharing);

$('#import').addEventListener('click', () => { if (library && discardDraft()) { render(); $('#import-file').click(); } });
$('#export').addEventListener('click', async event => {
  const button = event.currentTarget;
  button.disabled = true;
  try { await exportLibrary(); }
  catch (error) { notify(error.message, true); }
  finally { button.disabled = false; }
});
$('#import-file').addEventListener('change', event => {
  const [file] = event.target.files;
  if (file) importLibrary(file).catch(error => notify(error.message, true));
  event.target.value = '';
});

function moveInList(event) {
  if (!['ArrowUp', 'ArrowDown', 'Home', 'End', 'ArrowRight', 'ArrowLeft'].includes(event.key)) return;
  const row = event.target;
  const selector = '.nav-link, .prompt-card, [data-action="add-here"]';
  if (!row.matches(selector) || !row.closest('#prompt-list')) return;
  const rows = [...$('#prompt-list').querySelectorAll(selector)];
  const index = rows.indexOf(row);
  const open = row.getAttribute('aria-expanded');
  let destination;
  switch (event.key) {
    case 'ArrowUp': destination = rows[index - 1]; break;
    case 'ArrowDown': destination = rows[index + 1]; break;
    case 'Home': destination = rows[0]; break;
    case 'End': destination = rows.at(-1); break;
    case 'ArrowRight':
      if (open === 'false') row.click();
      else if (open === 'true') destination = rows[index + 1];
      break;
    case 'ArrowLeft':
      if (open === 'true') row.click();
      else destination = row.closest('.tree-group')?.previousElementSibling.querySelector('.nav-link');
      break;
  }
  event.preventDefault();
  destination?.focus();
}

function handleKey(event) {
  const menu = event.currentTarget.querySelector('.context-menu:not([hidden])');
  if (document.querySelector('dialog[open]') || menu) return;
  if (event.key === 'Escape' && panelOpener) {
    event.preventDefault();
    closePanel(true);
  } else if ((event.ctrlKey || event.metaKey) && event.key.toLowerCase() === 'k') {
    event.preventDefault();
    closeSidebar();
    showLibrary(true);
    if (search.ownerDocument !== event.currentTarget) search.ownerDocument.defaultView.focus();
    if (!search.getClientRects().length) openSidebar($('#sidebar-toggle'));
    search.focus();
    search.select();
  } else if (event.key === 'Escape' && event.target === search && search.value) {
    event.preventDefault();
    search.value = '';
    updateSearch();
  } else if (event.key === 'Escape' && sidebarOpener) {
    dismissSidebar();
  } else if (event.key === 'Escape' && !fillPanel.hidden && fillPanel.contains(event.target)) {
    $('[data-action="close-fill"]', fillPanel).click();
  } else if (event.target.matches('.document-title') && ['ArrowLeft', 'ArrowRight', 'Home', 'End'].includes(event.key)) {
    event.preventDefault();
    const tabs = [...documents.querySelectorAll('.document-title')];
    const index = tabs.indexOf(event.target);
    const step = event.key === 'ArrowLeft' ? -1 : 1;
    const next = event.key === 'Home' ? 0 : event.key === 'End' ? tabs.length - 1 : (index + step + tabs.length) % tabs.length;
    tabs[next].focus();
  } else if (event.target.matches('[role="tab"]') && ['ArrowLeft', 'ArrowRight', 'Home', 'End'].includes(event.key)) {
    event.preventDefault();
    changeTab(event.key === 'Home' ? 'prompt' : event.key === 'End' ? 'template' : activeTab === 'prompt' ? 'template' : 'prompt');
  } else if (!event.ctrlKey && !event.metaKey && !event.altKey) {
    moveInList(event);
  }
}

collection.addEventListener('dragstart', event => {
  const target = event.target.closest('[data-drag]');
  if (!target || draft) { event.preventDefault(); return; }
  dragged = { kind: target.dataset.drag, id: target.dataset.id };
  event.dataTransfer.effectAllowed = 'move';
  event.dataTransfer.setData('text/plain', target.dataset.id);
  if (!isTree()) {
    // Keep the drag source in the document while offering destinations in flat results.
    const destinations = $('#drop-folders');
    destinations.innerHTML = [null, ...folderTree().map(node => node.folder.id)].map(id => {
      const name = id ? folderPath(id).map(item => item.name).join(' / ') : 'Library root';
      return `<div class="nav-row" data-drop="${id ?? ''}">${icon('folder')}${html(name)}</div>`;
    }).join('');
    destinations.hidden = false;
  }
});

function endDrag() {
  dragged = null;
  $('.drop-target', collection)?.classList.remove('drop-target');
  const destinations = $('#drop-folders');
  destinations.hidden = true;
  destinations.replaceChildren();
}

function dropTarget(event) {
  const target = event.target.closest('[data-drop]');
  if (!dragged || !target) return null;
  const parentId = target.dataset.drop || null;
  if (dragged.kind === 'prompt' && library.prompts.find(prompt => prompt.id === dragged.id)?.folderId === parentId) return null;
  if (dragged.kind === 'folder' && (byFolder.get(dragged.id)?.parentId === parentId || folderPath(parentId).some(folder => folder.id === dragged.id))) return null;
  return target;
}

collection.addEventListener('dragover', event => {
  const target = dropTarget(event);
  $('.drop-target', collection)?.classList.remove('drop-target');
  if (!target) return;
  event.preventDefault();
  target.classList.add('drop-target');
  event.dataTransfer.dropEffect = 'move';
});

collection.addEventListener('dragleave', event => {
  const target = event.target.closest('[data-drop]');
  if (target && !target.contains(event.relatedTarget)) target.classList.remove('drop-target');
});

collection.addEventListener('drop', async event => {
  const target = dropTarget(event);
  if (!target) return;
  event.preventDefault();
  const destination = target.dataset.drop || null;
  const { kind, id } = dragged;
  endDrag();
  try {
    const result = kind === 'prompt' ? await change('movePrompt', id, { folderId: destination }) : await change('moveFolder', id, { parentId: destination });
    if (!result) return;
    revealFolder(destination);
    render();
    notify(`${kind === 'prompt' ? 'Prompt' : 'Folder'} moved to ${byFolder.get(destination)?.name ?? 'library root'}`);
  } catch (error) {
    notify(error.message, true);
  }
});

collection.addEventListener('dragend', endDrag);

function promptCommands(prompt, fromList) {
  const id = prompt.id;
  const field = fromList ? 'prompt' : activeTab;
  const open = () => openPrompt(id);
  const inDetail = action => () => {
    if (open()) return activate($(`[data-action="${action}"]`, detail));
  };
  const commands = fromList ? [['Open prompt', () => { if (open()) checkShared(); }]] : [];
  if (prompt.trashedAt) return [...commands, ['Restore prompt', inDetail('restore-prompt')]];
  const copyField = async name => {
    if (library.shared && !paused() && !await readyForAction()) return;
    const latest = itemById(library.prompts, id);
    if (latest && !latest.trashedAt) await copy(current(latest, name), `${fieldLabel(name)} copied`);
  };
  if (current(prompt, field)) commands.push([`Copy ${field}`, () => copyField(field)]);
  if (fromList && current(prompt, 'template')) commands.push(['Copy template', () => copyField('template')]);
  commands.push(
    ['Edit prompt', inDetail('edit-prompt')],
    ['Duplicate prompt', inDetail('duplicate')],
    ['Move to folder…', async () => {
      if (draft?.id === id && !open()) return;
      if (library.shared && !await readyForAction()) return;
      const latest = itemById(library.prompts, id);
      if (!latest || latest.trashedAt) return;
      openForm({
        title: 'Move prompt to folder',
        content: `<label class="field">Folder${selectField('folderId', folderOptions(latest.folderId))}</label>`,
        submit: 'Move prompt',
        onSubmit: async data => {
          const folderId = data.get('folderId') || null;
          if (!await change('movePrompt', id, { folderId })) return;
          revealFolder(folderId);
          closeDialog(formDialog);
          render();
          notify('Prompt moved');
        },
      });
    }],
    [prompt.favorite ? 'Remove from favorites' : 'Add to favorites', () => togglePromptFlag(prompt, 'favorite')],
    [prompt.pinned ? 'Unpin prompt' : 'Pin prompt', () => togglePromptFlag(prompt, 'pin')],
    ['Version history', inDetail('history')],
    ['Move to Trash…', () => { if (open()) confirmDelete('prompt', id); }],
  );
  return commands;
}

function libraryCommands(target) {
  if (!library || saving || !target.closest('.workspace')) return;
  if (storyMode) {
    const stepId = target.closest('[data-step]')?.dataset.step;
    if (stepId) {
      const row = $(`.story-step[data-step="${stepId}"]`, detail);
      return [...row.querySelectorAll('button:not(:disabled)')].map(button =>
        [button.getAttribute('aria-label'), () => activate(button)]);
    }
    const storyRow = target.closest('.nav-row')?.querySelector('[data-story-select]');
    const story = library.stories.find(item => item.id === (storyRow?.dataset.storySelect ?? storyId));
    const commands = [['New story', () => storyForm('createStory')]];
    if (story && (storyRow || target.closest('#detail, #story-controls'))) {
      if (storyRow) commands.push(['Open story', () => storyRow.click()]);
      commands.push(['Add prompt', () => storyForm('addStep', story)], ['Rename story', () => storyForm('renameStory', story)], ['Delete story…', () => storyForm('deleteStory', story)]);
    }
    return commands;
  }
  const card = target.closest('.prompt-card') ?? target.closest('.search-result')?.querySelector('.prompt-card');
  const nav = target.closest('[data-action="navigate"]') ?? target.closest('.nav-row')?.querySelector('.nav-link');
  if (nav) {
    const { kind, id } = nav.dataset;
    if (kind === 'folder') {
      const row = nav.closest('.folder-row');
      const commands = [];
      if (row) commands.push([expanded.has(id || null) ? 'Collapse folder' : 'Expand folder', () => toggleFolder(id || null)]);
      if (id) commands.push(['View folder prompts', () => activateView('folder', id)]);
      commands.push(['New prompt here', () => startEdit(true, false, { kind, id: id || null })]);
      if (id) commands.push(['New subfolder', () => openFolder(null, id)],
        ['Edit folder…', () => openFolder(id)], ['Delete folder…', () => confirmDelete('folder', id)]);
      return commands;
    }
    const commands = [['Open ' + (nav.querySelector('.nav-name') ?? nav).textContent, () => activateView(kind, id || null)]];
    if (kind === 'category') {
      commands.push(['New prompt here', () => startEdit(true, false, { kind, id })],
        ['Edit category…', () => openCategory(id)], ['Delete category…', () => confirmDelete(kind, id)]);
    }
    return commands;
  }
  const promptId = card?.dataset.id ?? (!draft && target.closest('#detail') ? selectedId : null);
  const prompt = library.prompts.find(item => item.id === promptId);
  if (prompt) return promptCommands(prompt, Boolean(card));
  return [['New prompt', () => startEdit(true)], ['New folder', () => openFolder(null)], ['New category', () => openCategory(null)]];
}

function connectDocument(doc) {
  doc.addEventListener('click', handleAction);
  doc.addEventListener('pointerdown', dismissOutside);
  doc.addEventListener('focusin', dismissOutside);
  doc.addEventListener('keydown', handleKey);
  doc.defaultView.addEventListener('focus', refresh);
  return installContextMenu(doc, libraryCommands, message => notify(message, true));
}

const closeMainMenu = connectDocument(document);
installLicenseDialog($('.topbar'), $('#license-dialog'));
const closeSidebarMenu = installSidebarWindow(workspace, collection, connectDocument, message => notify(message, true), () => {
  positionSearch();
  if (storyMode && library) renderStories();
});
function closeContextMenu() {
  closeMainMenu();
  closeSidebarMenu();
}

window.addEventListener('beforeunload', event => {
  if (draftChanged() || storyDirty || saving) {
    event.preventDefault();
    event.returnValue = true;
  }
});
// Preserve local multi-window updates. Shared files are interaction-driven.
setInterval(() => {
  if (library && !library.shared && !unavailableId &&
      (!document.hidden || !collection.ownerDocument.hidden)) refresh();
}, 12_000);
refresh();
