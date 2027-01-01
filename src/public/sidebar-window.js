// SPDX-FileCopyrightText: 2026 JramJAM
// SPDX-License-Identifier: LicenseRef-MIT-Commons-Clause-1.0
import { icon } from './icons.js';

// Move the live index between documents. Only the original window owns the
// library, editor, storage requests and draft recovery.
export function installSidebarWindow(workspace, collection, connect, reportError, onMove) {
  const button = collection.querySelector('#sidebar-popout');
  let popup;
  let observer;
  let timer;
  let closeMenu, fade;

  function move(host, detached) {
    const scroll = ['#prompt-list', '#story-controls', '#navigation', '.story-outline']
      .map(selector => collection.querySelector(selector)).filter(Boolean)
      .map(element => [element, element.scrollTop]);
    host.prepend(collection);
    workspace.classList.toggle('detached', detached);
    onMove();
    button.title = detached ? 'Dock sidebar' : 'Pop out sidebar';
    button.setAttribute('aria-label', button.title);
    button.innerHTML = icon(detached ? 'dock' : 'popout') + button.title;
    collection.querySelector('#library-more').focus({ preventScroll: true });
    for (const [element, top] of scroll) element.scrollTop = top;
  }

  function dock() {
    if (!popup) return;
    const child = popup;
    popup = null;
    clearInterval(timer);
    if (fade) window.removeEventListener('appearance-fade', fade);
    fade = null;
    observer?.disconnect();
    observer = null;
    closeMenu = null;
    collection.inert = false;
    move(workspace, false);
    if (!child.closed) child.close();
  }

  function detach() {
    const height = Math.max(360, Math.round(collection.getBoundingClientRect().height));
    // Desktop hosts only accept this named window. Browsers should never reuse
    // a window belonging to another open copy of the library.
    const target = location.protocol === 'library:' ? 'jam-library-sidebar' : '_blank';
    const child = window.open('', target, `popup=yes,width=440,height=${height},resizable=yes`);
    if (!child || child === window) throw new Error('Popup unavailable');
    popup = child;
    const doc = child.document;
    doc.title = 'JAM Prompt Library — Sidebar';
    doc.body.className = 'sidebar-window';
    // Use the already loaded sheet, including when browser access was stopped.
    const sheet = new child.CSSStyleSheet();
    const source = document.querySelector('link[rel="stylesheet"]').sheet;
    sheet.replaceSync(Array.from(source.cssRules, rule => rule.cssText).join('\n'));
    doc.adoptedStyleSheets = [sheet];
    const host = doc.createElement('main');
    host.className = 'workspace';
    const notice = doc.createElement('div');
    notice.className = 'notification';
    notice.setAttribute('role', 'status');
    notice.textContent = 'Finish the dialog in the main window to continue.';
    doc.body.append(host, notice);

    function sync() {
      const root = document.documentElement;
      doc.documentElement.lang = root.lang;
      doc.documentElement.classList.toggle('appearance-transition', root.classList.contains('appearance-transition'));
      doc.documentElement.style.cssText = root.style.cssText;
      for (const name of ['data-theme', 'data-custom-theme', 'data-system-scheme', 'data-high-contrast', 'data-opaque']) {
        if (root.hasAttribute(name)) doc.documentElement.setAttribute(name, root.getAttribute(name));
        else doc.documentElement.removeAttribute(name);
      }
      host.classList.toggle('story-mode', workspace.classList.contains('story-mode'));
      // A modal dialog in the editor must also block conflicting sidebar actions.
      collection.inert = Boolean(document.querySelector('dialog[open]'));
      notice.hidden = !collection.inert;
      if (collection.inert) closeMenu?.();
    }
    fade = ({ detail: snapshot }) => {
      // Hold the pending color update until the child has captured its own old frame.
      observer.takeRecords();
      snapshot(doc, () => { if (popup === child) sync(); });
    };
    window.addEventListener('appearance-fade', fade);
    observer = new MutationObserver(sync);
    observer.observe(document.documentElement, { attributes: true });
    observer.observe(workspace, { attributeFilter: ['class'] });
    for (const dialog of document.querySelectorAll('dialog')) observer.observe(dialog, { attributeFilter: ['open'] });
    sync();
    closeMenu = connect(doc);
    move(host, true);
    // Recover even if the host closes the view without delivering pagehide.
    const restore = () => {
      if (popup !== child) return;
      dock();
      // Browsers can ignore close() during a reload of the blank document.
      setTimeout(() => { if (!child.closed) child.close(); }, 0);
    };
    child.addEventListener('beforeunload', restore, { once: true });
    child.addEventListener('pagehide', restore, { once: true });
    timer = setInterval(() => { if (child.closed) restore(); }, 500);
  }

  button.addEventListener('click', () => {
    if (popup) return dock();
    try { detach(); }
    catch {
      dock();
      reportError('Could not open the sidebar window. Allow pop-ups for this library and try again.');
    }
  });
  window.addEventListener('pagehide', dock);
  return () => closeMenu?.();
}
