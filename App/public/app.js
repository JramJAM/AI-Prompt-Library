import { compareLines, editExactText, lineCount, normalizeNewlines } from './text.js';
import { installContextMenu } from './context-menu.js';

const paths = {
  palette: '<path d="M12 3a9 9 0 1 0 0 18h1.2a2 2 0 0 0 1.4-3.4l-.4-.4a1.9 1.9 0 0 1 1.3-3.2H18a3 3 0 0 0 3-3c0-4.4-4-8-9-8Z"/><g fill="currentColor" stroke="none"><circle cx="7" cy="12" r="1.35"/><circle cx="9.4" cy="8" r="1.35"/><circle cx="14" cy="7.5" r="1.35"/><circle cx="17.4" cy="10.5" r="1.35"/></g>',
  monitor: '<rect x="3" y="4" width="18" height="13" rx="2"/><path d="M12 17v3m-4 0h8"/>',
  layers: '<path d="m12 3 9 5-9 5-9-5 9-5Z"/><path d="m3 12 9 5 9-5M3 16l9 5 9-5"/>',
  search: '<circle cx="11" cy="11" r="6.5"/><path d="m16 16 4 4"/>',
  plus: '<path d="M12 5v14M5 12h14"/>',
  close: '<path d="m6 6 12 12M18 6 6 18"/>',
  library: '<rect x="4" y="5" width="6" height="14" rx="1"/><path d="M14 5v14m3-14 3 13"/>',
  star: '<path d="m12 3 2.8 5.7 6.2.9-4.5 4.4 1 6.2L12 17.3l-5.5 2.9 1-6.2L3 9.6l6.2-.9L12 3Z"/>',
  pin: '<path d="m15 4 5 5-3 1-3 4v3l-1 1-7-7 1-1h3l4-3 1-3ZM9.5 14.5l-5 5"/>',
  folder: '<path d="M3.5 6A1.5 1.5 0 0 1 5 4.5h4l2 2H19A1.5 1.5 0 0 1 20.5 8v10A1.5 1.5 0 0 1 19 19.5H5A1.5 1.5 0 0 1 3.5 18Z"/>',
  'chevron-down': '<path d="m6 9 6 6 6-6"/>',
  'chevron-right': '<path d="m9 6 6 6-6 6"/>',
  upload: '<path d="M12 15V4m-4 4 4-4 4 4M4 15v4a1 1 0 0 0 1 1h14a1 1 0 0 0 1-1v-4"/>',
  download: '<path d="M12 4v11m-4-4 4 4 4-4M4 15v4a1 1 0 0 0 1 1h14a1 1 0 0 0 1-1v-4"/>',
  moon: '<path d="M20 15.3A8.5 8.5 0 0 1 8.7 4a8.5 8.5 0 1 0 11.3 11.3Z"/>',
  sun: '<circle cx="12" cy="12" r="4"/><path d="M12 2v2m0 16v2M2 12h2m16 0h2M5 5l1.5 1.5m11 11L19 19M5 19l1.5-1.5m11-11L19 5"/>',
  sort: '<path d="M4 7h11M4 12h8m-8 5h5m8-7v9m-3-3 3 3 3-3"/>',
  copy: '<rect x="8" y="8" width="12" height="12" rx="2"/><path d="M15 4H6a2 2 0 0 0-2 2v9"/>',
  edit: '<path d="m14.5 6.5 3 3m-13 10L8 19l11.3-11.3a2.1 2.1 0 0 0-3-3L5 16Z"/>',
  trash: '<path d="M4 6h16M9 6V4h6v2M6 6l1 14h10l1-14m-8 4v6m4-6v6"/>',
  file: '<path d="M6 3.5h8l4 4v12a1 1 0 0 1-1 1H7a1 1 0 0 1-1-1Zm8 0v5h4M9 12h6m-6 4h6"/>',
  template: '<rect x="4" y="4.5" width="16" height="15" rx="2"/><path d="M4 9h16m-10 0v10"/>',
  history: '<path d="M4.7 8A8.3 8.3 0 1 1 4 14m.5-10v4.5H9m3-2v6l3.5 2"/>',
  check: '<path d="m5 12 4 4L19 6"/>',
  alert: '<circle cx="12" cy="12" r="9"/><path d="M12 8v5m0 3h.01"/>',
  menu: '<path d="M4 6h16M4 12h16M4 18h16"/>',
  'move-sidebars': '<rect x="2" y="4" width="20" height="16" rx="2"/><path d="M7 4v16m3-8h8m-3-3 3 3-3 3"/>',
  back: '<path d="M19 12H5m7-7-7 7 7 7"/>',
  align: '<path d="M4 6h16M4 10h12m-12 4h16M4 18h12"/>',
  code: '<path d="m8 6-5 6 5 6m8-12 5 6-5 6m-3-15-2 18"/>',
  list: '<path d="M9 6h11M9 12h11M9 18h11M4 6h.01M4 12h.01M4 18h.01"/>',
  compare: '<path d="M4 7h15m-3-3 3 3-3 3m4 7H5m3-3-3 3 3 3"/>',
};

const icon = name => `<svg class="icon" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${paths[name]}</svg>`;
const $ = (selector, parent = document) => parent.querySelector(selector);
const html = value => String(value).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);
const option = (value, label, selected) => `<option value="${html(value ?? '')}" ${value === selected ? 'selected' : ''}>${html(label)}</option>`;
const current = (prompt, field = 'prompt') => prompt[field].at(-1).text;
const fieldLabel = field => field === 'template' ? 'Template' : 'Prompt';
const colors = ['violet', 'blue', 'teal', 'amber', 'rose', 'slate'];
const categoryIcons = { violet: 'file', blue: 'code', teal: 'list', amber: 'search', rose: 'file', slate: 'file' };
const labelDate = new Intl.DateTimeFormat(undefined, { dateStyle: 'medium' });
const versionDate = new Intl.DateTimeFormat(undefined, { dateStyle: 'medium', timeStyle: 'short' });
const workspace = $('#workspace');
const sidebar = $('#sidebar');
const detail = $('#detail');
const formDialog = $('#form-dialog');
const historyDialog = $('#history-dialog');
const search = $('#search');

let library;
let byFolder = new Map();
let byCategory = new Map();
let searchIndex = new Map();
let view = { kind: 'all', id: null };
let selectedId = null;
let activeTab = 'prompt';
let draft = null;
let historyView = null;
let saving = false;
let dragged = null;
let toastTimer;
const collapsed = new Set();

for (const element of document.querySelectorAll('[data-icon]')) {
  element.insertAdjacentHTML('afterbegin', icon(element.dataset.icon));
}

if (/Mac/i.test(navigator.platform)) $('#search-shortcut').textContent = '⌘ K';

const sidebarPositionKey = 'prompt-library.sidebar-position';
const sidebarPositionButton = $('#sidebar-position');

function applySidebarPosition(side) {
  const right = side === 'right';
  workspace.classList.toggle('sidebars-right', right);
  sidebarPositionButton.querySelector('span').textContent = right ? 'Move sidebars left' : 'Move sidebars right';
}

function savedPreference(key) {
  try { return localStorage.getItem(key); } catch { return null; }
}

applySidebarPosition(savedPreference(sidebarPositionKey));
sidebarPositionButton.addEventListener('click', () => {
  const side = workspace.classList.contains('sidebars-right') ? 'left' : 'right';
  applySidebarPosition(side);
  try { localStorage.setItem(sidebarPositionKey, side); } catch { notify('Could not save the sidebar position.', true); }
});
window.addEventListener('storage', event => {
  if (event.storageArea !== localStorage) return;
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
  toastTimer = setTimeout(() => { toast.hidden = true; }, 3800);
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
      pending.push({ folder: branch[i], depth: node.depth + 1, visible: node.visible && !collapsed.has(node.folder.id) });
    }
  }
  return tree;
}

function adopt(next) {
  library = next;
  byFolder = new Map(next.folders.map(folder => [folder.id, folder]));
  byCategory = new Map(next.categories.map(category => [category.id, category]));
  if ((view.kind === 'folder' && !byFolder.has(view.id)) || (view.kind === 'category' && !byCategory.has(view.id))) view = { kind: 'all', id: null };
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
  let favorites = 0;
  let pinned = 0;
  const active = library.prompts.filter(prompt => !prompt.trashedAt);
  for (const prompt of active) {
    favorites += Number(prompt.favorite);
    pinned += Number(prompt.pinned);
    counts.set(prompt.categoryId, 1 + (counts.get(prompt.categoryId) ?? 0));
  }
  const categories = library.categories.map(category => navRow(category.name, 'category', category.id,
    `<span class="category-dot tone-${category.color}"></span>`, counts.get(category.id) ?? 0)).join('');
  const folders = folderTree().filter(node => node.visible).map(({ folder, depth, hasChildren }) => {
    const active = !search.value.trim() && view.kind === 'folder' && view.id === folder.id;
    const open = !collapsed.has(folder.id);
    const toggle = hasChildren ? iconButton(`${open ? 'Collapse' : 'Expand'} ${folder.name}`, 'toggle-folder', open ? 'chevron-down' : 'chevron-right', 'small folder-toggle', `aria-expanded="${open}" data-id="${folder.id}"`) : '';
    return `<div class="nav-row folder-row depth-${Math.min(depth, 5)}${active ? ' active' : ''}" data-drop="${folder.id}">
      ${toggle}${choice(folder.name, 'folder', folder.id, icon('folder'), undefined, `draggable="true" data-drag="folder" title="${html(folderPath(folder.id).map(item => item.name).join(' / '))}"`)}
      ${iconButton(`Edit folder ${folder.name}`, 'edit-folder', 'edit', 'small row-action', `data-id="${folder.id}"`)}
    </div>`;
  }).join('');

  $('#navigation').innerHTML = `<section class="nav-group"><div class="nav-heading"><h2>Library</h2></div>
    ${navRow('All prompts', 'all', null, icon('library'), active.length, 'data-drop=""')}
    ${navRow('Favorites', 'favorite', null, icon('star'), favorites)}
    ${navRow('Pinned', 'pinned', null, icon('pin'), pinned)}
    ${navRow('Trash', 'trash', null, icon('trash'), library.prompts.length - active.length)}
    </section><section class="nav-group"><div class="nav-heading"><h2>Categories</h2>${iconButton('New category', 'new-category', 'plus', 'small')}</div>
    ${categories || '<p class="nav-empty">No categories yet</p>'}
    </section><section class="nav-group"><div class="nav-heading"><h2>Folders</h2>${iconButton('New folder', 'new-folder', 'plus', 'small')}</div>
    ${folders || '<p class="nav-empty">No folders yet</p>'}</section>`;
}

let includeSubfolders = false;

function folderOverview() {
  if (view.kind !== 'folder' || search.value.trim()) return '';
  const counts = new Map();
  for (const prompt of library.prompts) {
    if (prompt.trashedAt) continue;
    const path = folderPath(prompt.folderId);
    const index = path.findIndex(folder => folder.id === view.id);
    const child = index >= 0 && path[index + 1];
    if (child) counts.set(child.id, (counts.get(child.id) ?? 0) + 1);
  }
  const children = library.folders.filter(folder => folder.parentId === view.id).sort((a,b) => a.name.localeCompare(b.name));
  if (!children.length) return '';
  return `<section class="folder-overview"><h2 class="list-heading">Subfolders</h2>${children.map(folder =>
    `<button class="nav-link" data-action="navigate" data-kind="folder" data-id="${folder.id}">${icon('folder')}<span class="nav-name">${html(folder.name)}</span><span class="nav-count" title="Prompts including descendants">${counts.get(folder.id) ?? 0}</span></button>`
  ).join('')}<label class="whitespace-toggle"><input type="checkbox" id="include-subfolders" ${includeSubfolders ? 'checked' : ''}> Include subfolders</label></section>`;
}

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
  const name = { all: 'All prompts', trash: 'Trash', favorite: 'Favorites', pinned: 'Pinned' }[view.kind] ?? (byFolder.get(view.id)?.name || byCategory.get(view.id)?.name);
  $('#collection-title').textContent = query ? 'Search results' : name;
  $('#collection-count').textContent = `${prompts.length} ${query ? (prompts.length === 1 ? 'match' : 'matches') : (prompts.length === 1 ? 'prompt' : 'prompts')}`;
  $('#collection-count').setAttribute('aria-busy', 'false');
  const card = prompt => {
    const category = byCategory.get(prompt.categoryId);
    const tone = category?.color ?? 'slate';
    const excerpt = current(prompt).trim().replace(/\s+/g, ' ') || 'Empty prompt';
    const cardButton = `<button type="button" class="prompt-card" data-action="open-prompt" data-id="${prompt.id}" ${prompt.trashedAt ? '' : 'data-drag="prompt" draggable="true"'} aria-current="${selectedId === prompt.id}">
      <span class="card-icon tone-${tone}">${icon(categoryIcons[tone])}</span><span class="card-content"><span class="card-title-line"><span class="card-title">${html(prompt.title)}</span>${prompt.favorite ? `<span class="card-star" aria-label="Favorite">${icon('star')}</span>` : ''}</span>
      <span class="card-preview">${html(excerpt.slice(0, 200))}</span><span class="card-meta"><span class="category-dot tone-${tone}"></span><span>${html(category?.name ?? 'Uncategorized')}</span></span></span></button>`;
    if (!query) return cardButton;
    return `<div class="search-result">${cardButton}${iconButton(`Copy main prompt: ${prompt.title}`, 'copy-result', 'copy', '', `data-id="${prompt.id}"`)}</div>`;
  };
  const pinned = prompts.filter(prompt => prompt.pinned);
  const unpinned = prompts.filter(prompt => !prompt.pinned);
  const headings = pinned.length > 0 && !query && view.kind !== 'pinned';
  $('#prompt-list').innerHTML = prompts.length ? `${headings ? `<h2 class="list-heading">${icon('pin')} Pinned</h2>` : ''}${pinned.map(card).join('')}
    ${headings && unpinned.length ? '<h2 class="list-heading">Other prompts</h2>' : ''}${unpinned.map(card).join('')}` : `<div class="blank-state">
    <span class="blank-icon">${icon(query ? 'search' : 'file')}</span><h2>${query ? 'No matches' : view.kind === 'trash' ? 'Trash is empty' : 'No prompts here'}</h2><p>${query ? 'Try a different search.' : view.kind === 'trash' ? 'Deleted prompts can be restored here for 30 days.' : 'Create a prompt or choose another collection.'}</p></div>`;
  $('#prompt-list').insertAdjacentHTML('afterbegin', folderOverview());
  $('#include-subfolders')?.addEventListener('change', event => {
    includeSubfolders = event.target.checked;
    render();
    $('#include-subfolders')?.focus();
  });
  $('#clear-search').hidden = !search.value;
  $('#search-shortcut').hidden = Boolean(search.value);
}

function tabs(mode) {
  return `<div class="tabs" role="tablist" aria-label="Prompt content">${['prompt', 'template'].map(field => `
    <button id="tab-${field}" type="button" class="tab" role="tab" aria-selected="${activeTab === field}" aria-controls="${mode}-panel" tabindex="${activeTab === field ? 0 : -1}" data-action="tab" data-field="${field}">${icon(field === 'prompt' ? 'file' : 'template')}${fieldLabel(field)}</button>`).join('')}</div>`;
}

function renderDetail() {
  if (draft) return;
  const prompt = library.prompts.find(item => item.id === selectedId);
  if (!prompt) {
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
  detail.innerHTML = `<div class="detail-inner">
    ${button('Prompts', 'back', 'back', 'button quiet back-button')}
    <div class="breadcrumbs" aria-label="Prompt location"><button data-action="navigate" data-kind="all" data-id="">Library</button>${path.map(folder => `${icon('chevron-right')}<button data-action="navigate" data-kind="folder" data-id="${folder.id}">${html(folder.name)}</button>`).join('')}</div>
    <header class="detail-header"><h2 class="detail-title">${html(prompt.title)}</h2><div class="detail-meta"><span class="category-pill tone-${category?.color ?? 'slate'}"><span class="category-dot"></span>${html(category?.name ?? 'Uncategorized')}</span><span>Updated ${labelDate.format(new Date(prompt.updatedAt))}</span></div></header>
    <div class="detail-actions">
      ${button(`Copy ${title.toLowerCase()}`, 'copy-current', 'copy', 'button primary', content ? '' : 'disabled')}
      ${placeholderNames(content).length ? button('Fill & Copy', 'fill-copy', 'template') : ''}
      ${button('Edit', 'edit-prompt', 'edit')}
      ${button('Save as a new prompt', 'duplicate', 'plus')}
      <span class="action-divider" aria-hidden="true"></span>
      ${iconButton(prompt.favorite ? 'Remove from favorites' : 'Add to favorites', 'favorite', 'star', 'starred', `aria-pressed="${prompt.favorite}"`)}
      ${iconButton(prompt.pinned ? 'Unpin prompt' : 'Pin prompt', 'pin', 'pin', '', `aria-pressed="${prompt.pinned}"`)}
      ${iconButton('Delete prompt', 'delete-prompt', 'trash')}
    </div>
    <div class="tab-bar">${tabs('view')}${button('Version history', 'history', 'history', 'button quiet history-button')}</div>
    <div id="view-panel" class="text-panel" role="tabpanel" aria-labelledby="tab-${activeTab}">
      <div class="text-panel-header"><span>${icon('align')} ${title} text</span><span>Version ${history.length}</span></div>
      <pre class="prompt-text${content ? '' : ' empty-text'}"></pre>
      <div class="text-panel-footer"><span>${count.toLocaleString()} ${count === 1 ? 'line' : 'lines'}</span><span>${[...content].length.toLocaleString()} characters</span></div>
    </div></div>`;
  $('.prompt-text', detail).textContent = content || (activeTab === 'template' ? 'No template saved. Use Edit to add the prompt that generated this one.' : 'This prompt is empty.');
}

function render({ reselect = true } = {}) {
  closeContextMenu();
  if (!library) return;
  if (storyMode) return renderStories();
  const prompts = visiblePrompts();
  if (reselect && !draft && !prompts.some(prompt => prompt.id === selectedId)) {
    selectedId = prompts[0]?.id ?? null;
    activeTab = 'prompt';
  }
  renderNavigation();
  renderList(prompts);
  renderDetail();
}

function selectField(name, options, focus = '') {
  return `<span class="select-field"><select name="${name}" ${focus}>${options}</select></span>`;
}

function folderOptions(selected, exclude = null) {
  const folders = folderTree().filter(({ folder }) => exclude === null || !folderPath(folder.id).some(item => item.id === exclude));
  return option(null, 'Library root', selected) + folders.map(({ folder }) => option(folder.id, folderPath(folder.id).map(item => item.name).join(' / '), selected)).join('');
}

function startEdit(isNew, duplicate = false, location = view) {
  if (!discardDraft()) return;
  const prompt = isNew ? null : library.prompts.find(item => item.id === selectedId);
  if (!isNew && !prompt) return;
  if (isNew) activeTab = 'prompt';
  const fields = prompt
    ? { title: prompt.title, folderId: prompt.folderId, categoryId: prompt.categoryId, prompt: current(prompt), template: current(prompt, 'template') }
    : { title: '', folderId: location.kind === 'folder' ? location.id : null, categoryId: location.kind === 'category' ? location.id : null, prompt: '', template: '' };
  if (duplicate) fields.title = prompt.title.slice(0, 113) + ' (copy)';
  draft = { id: duplicate ? null : prompt?.id ?? null, fields, initial: { ...fields } };
  closeSidebar();
  workspace.classList.add('show-detail');
  detail.scrollTop = 0;
  renderEditor();
  $('[name="title"]', detail).focus();
}

function draftChanged() {
  return draft && Object.keys(draft.fields).some(key => draft.fields[key] !== draft.initial[key]);
}

function discardDraft() {
  if (saving) return false;
  if (draftChanged() && !window.confirm('Discard your unsaved changes?')) return false;
  clearRecovery('prompt');
  draft = null;
  return true;
}

function renderEditor() {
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
    save.disabled = true;
    try {
      const created = draft.id === null;
      const result = await change('savePrompt', draft.id, fields);
      if (!result) return;
      selectedId = result.id;
      clearRecovery('prompt');
      draft = null;
      if (!visiblePrompts().some(prompt => prompt.id === selectedId)) {
        view = { kind: 'all', id: null };
        search.value = '';
      }
      render();
      $('[data-action="edit-prompt"]', detail)?.focus();
      notify(created ? 'Prompt created' : 'Prompt saved');
    } catch (error) {
      const message = $('#editor-error', form);
      message.textContent = error.message;
      message.hidden = false;
    } finally {
      save.disabled = false;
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

async function change(action, id, values) {
  if (!library || saving) return null;
  saving = true;
  try {
    const response = await fetch('/api/library', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', 'X-Prompt-Library': '1' },
      body: JSON.stringify({ revision: library.revision, action, id, values }),
    });
    const result = await response.json();
    if (response.status === 409) {
      adopt(result.library);
      render();
      if (historyDialog.open) renderHistory();
      throw new Error('The library changed in another browser. Review the updated library and try again.');
    }
    if (!response.ok) throw new Error(result.error);
    adopt(result.library);
    undoStory = result.undoToken ? { token: result.undoToken, revision: library.revision, action } : null;
    return result;
  } finally {
    saving = false;
  }
}

async function refresh() {
  if (saving || draft || formDialog.open || historyDialog.open) return;
  try {
    const response = await fetch('/api/library');
    if (!response.ok) throw new Error('The library could not load.');
    const next = await response.json();
    if (saving || draft || formDialog.open || historyDialog.open) return;
    if (!library || next.revision > library.revision) {
      adopt(next);
      render();
      if (!checkedRecovery) { checkedRecovery = true; offerRecovery(); }
    }
  } catch (error) {
    if (library) return;
    $('#collection-count').textContent = 'Library unavailable';
    $('#collection-count').setAttribute('aria-busy', 'false');
    detail.innerHTML = `<div class="blank-state"><span class="blank-icon">${icon('alert')}</span><h2>Could not load the library</h2><p>Check that the server is running.</p>${button('Retry', 'retry', null)}</div>`;
  }
}

function closeDialog(dialog) {
  if (dialog === formDialog) clearRecovery('story');
  rescueToast();
  dialog.close();
}

function openForm({ title, content, submit, glyph, onSubmit, secondary = '', danger = false }) {
  rescueToast();
  formDialog.setAttribute('aria-labelledby', 'form-title');
  formDialog.innerHTML = `<form><div class="dialog-header"><h2 id="form-title">${html(title)}</h2>${iconButton('Close', 'close-form', 'close', 'small')}</div>
    ${content}<p class="dialog-error" role="alert" hidden></p><div class="dialog-actions">${secondary}${button('Cancel', 'close-form', null, 'button quiet')}
    <button type="submit" class="button ${danger ? 'danger' : 'primary'}">${glyph ? icon(glyph) : ''}${html(submit)}</button></div></form>`;
  const form = $('form', formDialog);
  form.addEventListener('submit', async event => {
    event.preventDefault();
    const submitButton = $('[type="submit"]', form);
    submitButton.disabled = true;
    $('.dialog-error', form).hidden = true;
    try {
      await onSubmit(new FormData(form));
    } catch (error) {
      const message = $('.dialog-error', form);
      message.textContent = error.message;
      message.hidden = false;
    } finally {
      submitButton.disabled = false;
    }
  });
  if (!formDialog.open) formDialog.showModal();
  (form.querySelector('[autofocus]') ?? form.querySelector('[data-action="close-form"]')).focus();
}

function openCategory(id) {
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

function openFolder(id, parentId = view.kind === 'folder' ? view.id : null) {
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
      for (const ancestor of folderPath(result.id)) collapsed.delete(ancestor.id);
      closeDialog(formDialog);
      render();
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

function placeholderNames(text) {
  return [...new Set(Array.from(text.matchAll(placeholderPattern), match => match[1].trim()).filter(Boolean))];
}

function fillAndCopy(text) {
  const names = placeholderNames(text);
  openForm({
    title: 'Fill & Copy',
    content: `<div class="form-fields">${names.map((name, i) => `<label class="field">${html(name)}<textarea class="fill-value" name="value-${i}" rows="2" ${i === 0 ? 'autofocus' : ''}></textarea></label>`).join('')}</div>`,
    submit: 'Copy filled text',
    glyph: 'copy',
    onSubmit: async data => {
      const values = new Map(names.map((name, i) => [name, data.get(`value-${i}`)]));
      const filled = text.replace(placeholderPattern, (original, key) => values.get(key.trim()) ?? original);
      if (await copy(filled, 'Filled text copied')) closeDialog(formDialog);
    },
  });
}

async function copy(text, message) {
  if (navigator.clipboard?.writeText) {
    try {
      await navigator.clipboard.writeText(text);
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
  document.addEventListener('copy', send, { once: true });
  try {
    if (!document.execCommand('copy')) throw new Error('Copy failed');
    notify(message);
    return true;
  } catch {
    notify('Clipboard unavailable. Select the text and copy it manually.', true);
  } finally {
    document.removeEventListener('copy', send);
  }
}

function versionName(index, history) {
  const label = history[index].label;
  return `Version ${index + 1}${label ? ` · ${label}` : ''}${index === history.length - 1 ? ' · Current' : ''}`;
}

function openHistory() {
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
        cell.textContent = whitespace ? (line ?? '').replaceAll(' ', '·').replaceAll('\t', '→').replace(/\r\n|\r|\n$/, ending => ({ '\r\n': '␍␊', '\r': '␍', '\n': '␊' })[ending]) : (line ?? '').replace(/[\r\n]+$/, '');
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
  await refresh();
  if (!library) return;
  const data = new Blob([JSON.stringify(library, null, 2) + '\n'], { type: 'application/json;charset=utf-8' });
  const url = URL.createObjectURL(data);
  const download = document.createElement('a');
  download.href = url;
  download.download = `AI Prompt Library ${new Date().toLocaleDateString('en-CA')}.json`;
  download.click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
  notify('Library exported');
}

async function importLibrary(file) {
  let incoming;
  try {
    if (file.size > 64 * 1024 * 1024) throw new Error('This import exceeds 64 MB.');
    incoming = JSON.parse(await file.text());
  } catch (error) {
    notify(error instanceof SyntaxError ? 'This file does not contain valid JSON.' : error.message, true);
    return;
  }
  if (incoming?.format !== 'ai-prompt-library' || incoming.schemaVersion !== 1 || !Array.isArray(incoming.prompts)) {
    notify('Choose a JSON backup exported by AI Prompt Library.', true);
    return;
  }
  openForm({
    title: 'Import library',
    content: `<p>${html(file.name)} · ${incoming.prompts.length} ${incoming.prompts.length === 1 ? 'prompt' : 'prompts'}</p><div class="import-choices" role="group" aria-label="Import method">
      <label><input type="radio" name="mode" value="merge" checked><span><strong>Merge with library</strong><small>Add imported prompts and their history while keeping your existing library.</small></span></label>
      <label><input type="radio" name="mode" value="replace"><span><strong>Replace library</strong><small>Replace all stories, prompts, folders, categories, and histories with this backup.</small></span></label></div>
      <p id="replace-confirmation" hidden><label><input type="checkbox" name="confirm"> Confirm replacement of the current library</label></p>`,
    submit: 'Import JSON',
    glyph: 'upload',
    onSubmit: async data => {
      if (data.get('mode') === 'replace' && !data.has('confirm')) throw new Error('Confirm replacement before importing.');
      const result = await change('import', null, { library: incoming, mode: data.get('mode') });
      if (!result) return;
      closeDialog(formDialog);
      view = { kind: 'all', id: null };
      search.value = '';
      render();
      notify('Library imported');
    },
  });
  $('form', formDialog).addEventListener('change', () => {
    $('#replace-confirmation', formDialog).hidden = $('[name="mode"]:checked', formDialog).value !== 'replace';
  });
}

function closeSidebar() {
  sidebar.classList.remove('open');
  $('#sidebar-toggle').setAttribute('aria-expanded', 'false');
}

function activateView(kind, id) {
  if (!discardDraft()) return;
  view = { kind, id };
  search.value = '';
  workspace.classList.remove('show-detail');
  for (const folder of folderPath(id)) collapsed.delete(folder.id);
  closeSidebar();
  render();
  const nav = [...document.querySelectorAll('.nav-link')].find(item => item.dataset.kind === kind && (item.dataset.id || null) === id);
  nav?.focus();
}

function openPrompt(id) {
  if (!discardDraft()) return false;
  if (selectedId !== id) activeTab = 'prompt';
  selectedId = id;
  workspace.classList.add('show-detail');
  detail.scrollTop = 0;
  closeSidebar();
  render();
  if (matchMedia('(max-width: 970px)').matches) $('.back-button', detail)?.focus();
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
  const prompt = library?.prompts.find(item => item.id === selectedId);
  if (storyMode && target.closest('#detail, #story-controls')) {
    const story = library.stories.find(item => item.id === storyId);
    if (action === 'undo-story' && undoStory) {
      const result = await change('undoStory', null, { token: undoStory.token });
      if (result) { storyId = result.id; render(); notify('Story change undone'); }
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
    if (action === 'step-copy') await copy(step.text, 'Story prompt copied');
    if (action === 'step-up' && index > 0) await moveStoryStep(stepId, story.steps[index - 1].id);
    if (action === 'step-down' && index < story.steps.length - 1) await moveStoryStep(stepId, story.steps[index + 2]?.id ?? null);
    return;
  }
  switch (action) {
    case 'retry':
      await refresh();
      break;
    case 'navigate':
      activateView(kind, id);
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
    case 'toggle-folder':
      if (collapsed.has(id)) collapsed.delete(id);
      else collapsed.add(id);
      renderNavigation();
      $(`[data-action="toggle-folder"][data-id="${id}"]`)?.focus();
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
      if (prompt) fillAndCopy(current(prompt, activeTab));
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
    case 'delete-prompt':
      if (prompt) confirmDelete('prompt', prompt.id);
      break;
    case 'discard-recovery': {
      const key = $('[name="key"]',formDialog)?.value;
      if (key?.startsWith(recoveryPrefix)) localStorage.removeItem(key);
      closeDialog(formDialog);
      offerRecovery();
      break;
    }
    case 'close-form':
      if (!saving) closeDialog(formDialog);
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

document.addEventListener('click', event => {
  const target = event.target.closest('[data-action]');
  if (target) activate(target).catch(error => notify(error.message, true));
});

for (const dialog of [formDialog, historyDialog]) {
  dialog.addEventListener('cancel', event => {
    event.preventDefault();
    if (!saving) closeDialog(dialog);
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
  if (!draft) workspace.classList.remove('show-detail');
  render();
}

search.addEventListener('input', updateSearch);
$('#clear-search').addEventListener('click', () => { search.value = ''; updateSearch(); search.focus(); });
$('#sort').addEventListener('change', () => { if (library) renderList(); });
$('#sidebar-toggle').addEventListener('click', () => {
  const open = sidebar.classList.toggle('open');
  $('#sidebar-toggle').setAttribute('aria-expanded', String(open));
});
let storyMode = false;
let storyId = null;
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
  const story = stories.find(item => item.id === storyId) ?? stories[0];
  storyId = story?.id ?? null;
  const controls = $('#story-controls');
  const undo = undoStory?.revision === library.revision ? button('Undo last change','undo-story','history') : '';
  controls.hidden = !story && !undo;
  controls.replaceChildren();
  $('#clear-search').hidden = !search.value;
  $('#search-shortcut').hidden = Boolean(search.value);
  $('#navigation').innerHTML = `<div class="nav-heading"><h2>Stories</h2></div>${stories.map(item =>
    `<div class="nav-row ${item === story ? 'active' : ''}"><button class="nav-link" data-story-select="${item.id}">${icon('file')}<span class="nav-name">${html(item.title)}</span><span class="nav-count">${item.steps.length}</span></button></div>`).join('')}`;
  if (!story) {
    controls.innerHTML = undo;
    detail.innerHTML = `<div class="blank-state"><span class="blank-icon">${icon('layers')}</span><h2>${terms.length ? 'No matching stories' : 'No stories yet'}</h2><p>${terms.length ? 'Try a different title or prompt.' : 'Create a story to start its prompt sequence.'}</p></div>`;
    return;
  }
  controls.innerHTML = `<header><h2 class="detail-title" title="${html(story.title)}">${html(story.title)}</h2><div class="detail-meta">${story.steps.length} ${story.steps.length === 1 ? 'prompt' : 'prompts'}</div></header>
    <div class="story-actions">${button('Add prompt','add-step','plus','button primary')}${button('Rename story','rename-story','edit')}${button('Delete story','delete-story','trash')}${story.steps.length ? button('Copy range','copy-range','copy') : ''}${undo}</div>
    <nav class="story-outline" aria-label="Story outline"><h3>Outline</h3>${story.steps.map((step,i) => `<div class="outline-row" data-step="${step.id}"><span class="step-handle" draggable="true" title="Drag to reorder">⠿</span><button data-action="jump-step" title="${html(step.stepTitle || step.text.slice(0,100))}">${i+1}. ${html(step.stepTitle || step.text.trim().split(/\r?\n/)[0].slice(0,64) || 'Untitled prompt')}</button></div>`).join('')}</nav>`;
  detail.innerHTML = `<div class="story-list"><ol class="story-sequence">${story.steps.map((step,index) => `<li class="story-step" tabindex="-1" data-step="${step.id}"><div class="step-tools"><span draggable="true" class="step-handle" title="Drag to reorder">⠿</span><strong>Prompt ${index + 1}${step.stepTitle ? ` · ${html(step.stepTitle)}` : ''}</strong>
      ${iconButton('Move up','step-up','chevron-down','step-up',index === 0 ? 'disabled' : '')}
      ${iconButton('Move down','step-down','chevron-down','',index === story.steps.length-1 ? 'disabled' : '')}
      ${iconButton('Copy prompt','step-copy','copy')}${iconButton('Edit prompt','edit-step','edit')}${iconButton('Delete prompt','delete-step','trash')}</div><pre class="version-text"></pre></li>`).join('')}</ol></div>`;
  detail.querySelectorAll('.version-text').forEach((element,index) => { element.textContent = story.steps[index].text; });
}

const recoveryPrefix = 'ai-prompt-edit:';
const recoveryKeys = {};
let checkedRecovery = false;

function clearRecovery(kind) {
  const key = recoveryKeys[kind];
  if (!key) return;
  try { localStorage.removeItem(key); } catch { /* Storage can be disabled. */ }
  delete recoveryKeys[kind];
}

function saveRecovery(kind, value) {
  const key = recoveryKeys[kind] ??= recoveryPrefix + Date.now() + '-' + Math.random().toString(36).slice(2);
  try {
    localStorage.setItem(key, JSON.stringify({ kind, value, time: Date.now() }));
  } catch {
    notify('Browser storage is unavailable or full. Save this edit before closing the tab.', true);
  }
}

function savePromptRecovery() {
  if (draftChanged()) saveRecovery('prompt', { ...draft, tab: activeTab });
  else clearRecovery('prompt');
}

function offerRecovery() {
  let entries;
  try {
    entries = Object.keys(localStorage).filter(key => key.startsWith(recoveryPrefix)).map(key =>
      ({ key, ...JSON.parse(localStorage.getItem(key)) })).sort((a,b) => b.time-a.time);
  } catch { return; }
  if (!entries.length) return;
  openForm({
    title: 'Recover unfinished edit',
    content: `<label class="field">Saved in this browser${selectField('key',entries.map(entry => {
      const v = entry.value;
      const title = v.fields?.title || v.stepTitle || v.title || library.stories.find(s => s.id === v.storyId)?.title || 'Untitled';
      return option(entry.key, `${entry.kind === 'prompt' ? 'Prompt' : 'Story'} · ${title} · ${versionDate.format(new Date(entry.time))}`, entries[0].key);
    }).join(''))}</label>`,
    submit: 'Resume editing',
    secondary: button('Discard draft','discard-recovery','trash','button quiet danger push'),
    onSubmit: data => {
      const entry = entries.find(item => item.key === data.get('key'));
      closeDialog(formDialog);
      const v = entry.value;
      if (entry.kind === 'story') {
        if (!storyMode) $('#mode-switch').click();
        const story = library.stories.find(item => item.id === v.storyId);
        let step = story?.steps.find(item => item.id === v.stepId);
        if (story || ['createStory','renameStory'].includes(v.action)) {
          storyId = story?.id ?? null;
          render();
          if (step && v.original && (step.text !== v.original.text || step.stepTitle !== v.original.stepTitle)) step = null;
          const action = v.action === 'editStep' && !step ? 'addStep' : v.action === 'renameStory' && !story ? 'createStory' : v.action;
          storyForm(action,story,step,v);
          recoveryKeys.story = entry.key;
          return;
        }
        if (storyMode) $('#mode-switch').click();
        startEdit(true);
        draft.fields.title = v.stepTitle || 'Recovered story prompt';
        draft.fields.prompt = v.text;
        notify('The original story was removed. Recovered the text as a new prompt.');
      } else {
        if (storyMode) $('#mode-switch').click();
        const original = library.prompts.find(item => item.id === v.id && !item.trashedAt);
        const compatible = original && original.title === v.initial.title && current(original) === v.initial.prompt && current(original,'template') === v.initial.template && original.folderId === v.initial.folderId && original.categoryId === v.initial.categoryId;
        draft = { id: compatible ? v.id : null, fields: v.fields, initial: v.initial };
        if (v.id && !compatible) notify('The original changed. Recovered this edit as a new prompt.');
        if (!byFolder.has(draft.fields.folderId)) draft.fields.folderId = null;
        if (!byCategory.has(draft.fields.categoryId)) draft.fields.categoryId = null;
        selectedId = draft.id;
        activeTab = v.tab === 'template' ? 'template' : 'prompt';
      }
      recoveryKeys.prompt = entry.key;
      workspace.classList.add('show-detail');
      renderEditor();
    },
  });
}

function storyForm(action, story, step, recovered) {
  const titles = { createStory: 'New story', renameStory: 'Rename story', deleteStory: 'Delete story', addStep: 'Add prompt', editStep: 'Edit prompt', deleteStep: 'Delete story prompt' };
  const deleting = action.startsWith('delete');
  const editingText = ['addStep','editStep'].includes(action);
  let raw = recovered?.text ?? step?.text ?? '';
  openForm({
    title: titles[action],
    content: deleting ? `<p>${step ? 'Remove this prompt from the sequence?' : 'Permanently delete this story and its entire prompt sequence?'}</p>` :
      editingText ? `<label class="field">Scene title (optional)<input name="stepTitle" maxlength="120" value="${html(recovered?.stepTitle ?? step?.stepTitle ?? '')}"></label><label class="field">Prompt text<textarea name="text" class="text-editor" autofocus required></textarea></label>` :
      `<label class="field">Story title<input name="title" maxlength="120" required autofocus value="${html(recovered?.title ?? story?.title ?? '')}"></label>`,
    submit: deleting ? 'Delete' : action === 'createStory' ? 'Create story' : editingText && !step ? 'Add prompt' : 'Save',
    danger: deleting,
    onSubmit: async data => {
      const result = await change(action, story?.id ?? null, { title: data.get('title'), stepTitle: data.get('stepTitle')?.trim(), text: raw, stepId: step?.id });
      if (!result) return;
      if (action === 'createStory') { storyId = result.id; search.value = ''; }
      closeDialog(formDialog);
      closeSidebar();
      render();
    },
  });
  if (!deleting) {
    $('form',formDialog).addEventListener('input', () => {
      const data = new FormData($('form',formDialog));
      saveRecovery('story', { action, storyId: story?.id, stepId: step?.id, title: data.get('title'), stepTitle: data.get('stepTitle'), text: raw, original: step });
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
  if (await change('moveStep', storyId, { stepId, beforeId })) render();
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
  workspace.querySelector('.drop-before,.drop-after')?.classList.remove('drop-before','drop-after');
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
$('#navigation').addEventListener('click', event => {
  const target = event.target.closest('[data-story-select]');
  if (target) { storyId = target.dataset.storySelect; closeSidebar(); render(); }
});
$('#mode-switch').addEventListener('click', () => {
  if (!library || !discardDraft()) return;
  storyMode = !storyMode;
  search.value = '';
  workspace.classList.toggle('story-mode', storyMode);
  if (!storyMode) $('#story-controls').hidden = true;
  workspace.classList.remove('show-detail');
  closeSidebar();
  $('#mode-switch').textContent = storyMode ? 'Prompt Mode' : 'Story Mode';
  $('#mode-switch').title = 'Switch to ' + $('#mode-switch').textContent;
  $('#new-prompt span').textContent = storyMode ? 'New story' : 'New prompt';
  search.placeholder = storyMode ? 'Search stories…' : 'Search prompts…';
  search.setAttribute('aria-label', storyMode ? 'Search stories' : 'Search prompts');
  detail.setAttribute('aria-label', storyMode ? 'Selected story' : 'Selected prompt');
  render();
});
$('#new-prompt').addEventListener('click', () => {
  if (!library) return;
  if (storyMode) storyForm('createStory');
  else startEdit(true);
});
$('#close-library').addEventListener('click', async event => {
  if (saving) return notify('A save is in progress. Try End again when it finishes.');
  if (draftChanged() && !window.confirm('Discard your unsaved changes and stop the library server?')) return;
  const button = event.currentTarget;
  button.disabled = true;
  try {
    const response = await fetch('/api/shutdown', {
      method: 'POST', headers: { 'Content-Type': 'application/json', 'X-Prompt-Library': '1' }, body: '{}',
    });
    if (!response.ok || !(await response.json()).stopping) throw new Error();
    clearRecovery('prompt');
    draft = null;
    clearInterval(refreshTimer);
    window.removeEventListener('focus', refresh);
    document.body.innerHTML = '<main class="blank-state"><h1>AI Prompt Library closed</h1><p>You can close this tab. To reopen the library, run its launcher on the host PC.</p></main>';
  } catch {
    button.disabled = false;
    notify('Could not confirm shutdown. Check the connection and try again.', true);
  }
});
$('#import').addEventListener('click', () => { if (library && discardDraft()) { render(); $('#import-file').click(); } });
$('#export').addEventListener('click', () => { exportLibrary().catch(error => notify(error.message, true)); });
$('#import-file').addEventListener('change', event => {
  const [file] = event.target.files;
  if (file) importLibrary(file).catch(error => notify(error.message, true));
  event.target.value = '';
});

document.addEventListener('keydown', event => {
  if ((event.ctrlKey || event.metaKey) && event.key.toLowerCase() === 'k' && !document.querySelector('dialog[open]')) {
    event.preventDefault();
    search.focus();
    search.select();
  } else if (event.key === 'Escape' && document.activeElement === search && search.value) {
    search.value = '';
    updateSearch();
  } else if (event.target.matches('[role="tab"]') && ['ArrowLeft', 'ArrowRight', 'Home', 'End'].includes(event.key)) {
    event.preventDefault();
    changeTab(event.key === 'Home' ? 'prompt' : event.key === 'End' ? 'template' : activeTab === 'prompt' ? 'template' : 'prompt');
  }
});

workspace.addEventListener('dragstart', event => {
  const target = event.target.closest('[data-drag]');
  if (!target || draft) { event.preventDefault(); return; }
  dragged = { kind: target.dataset.drag, id: target.dataset.id };
  event.dataTransfer.effectAllowed = 'move';
  event.dataTransfer.setData('text/plain', target.dataset.id);
});

function dropTarget(event) {
  const target = event.target.closest('[data-drop]');
  if (!dragged || !target) return null;
  const parentId = target.dataset.drop || null;
  if (dragged.kind === 'prompt' && library.prompts.find(prompt => prompt.id === dragged.id)?.folderId === parentId) return null;
  if (dragged.kind === 'folder' && (byFolder.get(dragged.id)?.parentId === parentId || folderPath(parentId).some(folder => folder.id === dragged.id))) return null;
  return target;
}

sidebar.addEventListener('dragover', event => {
  const target = dropTarget(event);
  $('.drop-target', sidebar)?.classList.remove('drop-target');
  if (!target) return;
  event.preventDefault();
  target.classList.add('drop-target');
  event.dataTransfer.dropEffect = 'move';
});

sidebar.addEventListener('dragleave', event => {
  const target = event.target.closest('[data-drop]');
  if (target && !target.contains(event.relatedTarget)) target.classList.remove('drop-target');
});

sidebar.addEventListener('drop', async event => {
  const target = dropTarget(event);
  if (!target) return;
  event.preventDefault();
  const destination = target.dataset.drop || null;
  const { kind, id } = dragged;
  dragged = null;
  target.classList.remove('drop-target');
  try {
    const result = kind === 'prompt' ? await change('movePrompt', id, { folderId: destination }) : await change('moveFolder', id, { parentId: destination });
    if (!result) return;
    for (const folder of folderPath(destination)) collapsed.delete(folder.id);
    render();
    notify(`${kind === 'prompt' ? 'Prompt' : 'Folder'} moved to ${byFolder.get(destination)?.name ?? 'library root'}`);
  } catch (error) {
    notify(error.message, true);
  }
});

workspace.addEventListener('dragend', () => {
  dragged = null;
  $('.drop-target', sidebar)?.classList.remove('drop-target');
});

function promptCommands(prompt, fromList) {
  const id = prompt.id;
  const field = fromList ? 'prompt' : activeTab;
  const open = () => openPrompt(id);
  const inDetail = action => () => {
    if (open()) return activate($(`[data-action="${action}"]`, detail));
  };
  const commands = fromList ? [['Open prompt', open]] : [];
  if (prompt.trashedAt) return [...commands, ['Restore prompt', inDetail('restore-prompt')]];
  const content = current(prompt, field);
  if (content) commands.push([`Copy ${field}`, () => copy(content, `${fieldLabel(field)} copied`)]);
  if (fromList && current(prompt, 'template')) commands.push(['Copy template', () => copy(current(prompt, 'template'), 'Template copied')]);
  commands.push(
    ['Edit prompt', inDetail('edit-prompt')],
    ['Duplicate prompt', inDetail('duplicate')],
    ['Move to folder…', () => {
      if (draft?.id === id && !open()) return;
      openForm({
        title: 'Move prompt to folder',
        content: `<label class="field">Folder${selectField('folderId', folderOptions(prompt.folderId))}</label>`,
        submit: 'Move prompt',
        onSubmit: async data => {
          if (!await change('movePrompt', id, { folderId: data.get('folderId') || null })) return;
          closeDialog(formDialog);
          render();
          notify('Prompt moved');
        },
      });
    }],
    [prompt.favorite ? 'Remove from favorites' : 'Add to favorites', () => togglePromptFlag(prompt, 'favorite')],
    [prompt.pinned ? 'Unpin prompt' : 'Pin prompt', () => togglePromptFlag(prompt, 'pin')],
    ['Version history', inDetail('history')],
    ['Move to Trash…', inDetail('delete-prompt')],
  );
  return commands;
}

function libraryCommands(target) {
  if (!library || saving || !target.closest('.workspace, .topbar')) return;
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
    const commands = [['Open ' + (nav.querySelector('.nav-name') ?? nav).textContent, () => activateView(kind, id || null)]];
    if (kind === 'folder' || kind === 'category') {
      commands.push(['New prompt here', () => startEdit(true, false, { kind, id })]);
      if (kind === 'folder') {
        const toggle = $(`.folder-toggle[data-id="${id}"]`, sidebar);
        if (toggle) commands.push([collapsed.has(id) ? 'Expand folder' : 'Collapse folder', () => activate(toggle)]);
        commands.push(['New subfolder', () => openFolder(null, id)]);
      }
      commands.push([`Edit ${kind}…`, () => kind === 'folder' ? openFolder(id) : openCategory(id)], [`Delete ${kind}…`, () => confirmDelete(kind, id)]);
    }
    return commands;
  }
  const promptId = card?.dataset.id ?? (!draft && target.closest('#detail') ? selectedId : null);
  const prompt = library.prompts.find(item => item.id === promptId);
  if (prompt) return promptCommands(prompt, Boolean(card));
  return [['New prompt', () => startEdit(true)], ['New folder', () => openFolder(null)], ['New category', () => openCategory(null)]];
}

const closeContextMenu = installContextMenu(libraryCommands, message => notify(message, true));

window.addEventListener('beforeunload', event => {
  if (draftChanged()) event.preventDefault();
});
window.addEventListener('focus', refresh);
const refreshTimer = setInterval(() => { if (!document.hidden) refresh(); }, 12_000);
refresh();
