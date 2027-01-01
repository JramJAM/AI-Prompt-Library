// SPDX-FileCopyrightText: 2026 JramJAM
// SPDX-License-Identifier: LicenseRef-MIT-Commons-Clause-1.0
// Each command belongs to the item that opened the menu.
export function installContextMenu(document, commandsFor, reportError) {
  const window = document.defaultView;
  const menu = document.createElement('div');
  menu.className = 'context-menu';
  menu.setAttribute('role', 'menu');
  menu.setAttribute('aria-label', 'Context actions');
  menu.hidden = true;
  document.body.append(menu);
  let opener;
  let anchor;

  function close(restoreFocus = false) {
    if (menu.hidden) return;
    menu.hidden = true;
    if (restoreFocus && opener?.isConnected) opener.focus({ preventScroll: true });
    menu.replaceChildren();
    if (opener.matches('[aria-haspopup="menu"]')) opener.setAttribute('aria-expanded', 'false');
    opener = null;
    anchor = null;
  }

  function dismissIfMoved(event) {
    // Focusing an offscreen row queues a scroll event. Keep a menu opened
    // immediately afterwards if the opener is still in the same place.
    if (menu.hidden || (event.type === 'scroll' && menu.contains(event.target))) return;
    const current = opener.getBoundingClientRect();
    const box = menu.getBoundingClientRect();
    if (current.x !== anchor.x || current.y !== anchor.y ||
        box.right > document.documentElement.clientWidth || box.bottom > window.innerHeight) close(true);
  }

  function open(event, keyboard) {
    const target = event.target;
    if (menu.contains(target)) {
      event.preventDefault();
      return;
    }
    close();
    if (target.nodeType !== 1) return;
    // Suppress native menus too, including on search, zoom and the home link.
    if (target.closest('.topbar, #documents')) {
      event.preventDefault();
      return;
    }
    if (target.closest('input, textarea, select, [contenteditable], dialog, a[href]')) return;
    const selection = window.getSelection();
    if (selection && !selection.isCollapsed && selection.containsNode(target, true)) return;
    const commands = commandsFor(target);
    if (!commands?.length) return;
    event.preventDefault();
    opener = target.closest('button, [tabindex]') ?? document.activeElement;
    if (opener.matches('[aria-haspopup="menu"]')) opener.setAttribute('aria-expanded', 'true');
    for (const [label, run] of commands) {
      const button = document.createElement('button');
      button.type = 'button';
      button.setAttribute('role', 'menuitem');
      button.tabIndex = -1;
      button.textContent = label;
      button.addEventListener('click', async () => {
        close(true);
        try { await run(); } catch (error) { reportError(error.message); }
      });
      menu.append(button);
    }
    anchor = opener.getBoundingClientRect();
    menu.hidden = false;
    // Measure from the origin so the preceding popup position cannot constrain this menu.
    menu.style.left = menu.style.top = '0px';
    menu.scrollTop = 0;
    const x = keyboard ? anchor.left : event.clientX;
    const y = keyboard ? anchor.bottom : event.clientY;
    menu.style.left = Math.max(4, Math.min(x, document.documentElement.clientWidth - menu.offsetWidth - 4)) + 'px';
    menu.style.top = Math.max(4, Math.min(y, window.innerHeight - menu.offsetHeight - 4)) + 'px';
    menu.firstElementChild.focus({ preventScroll: true });
  }

  document.addEventListener('click', event => {
    if (event.target.closest('[aria-haspopup="menu"]')) open(event, true);
  });
  document.addEventListener('contextmenu', event => open(event, !event.clientX && !event.clientY));
  document.addEventListener('keydown', event => {
    if (event.key === 'ContextMenu' || (event.shiftKey && event.key === 'F10')) open(event, true);
  });
  menu.addEventListener('keydown', event => {
    const current = document.activeElement;
    const destinations = {
      ArrowDown: current.nextElementSibling ?? menu.firstElementChild,
      ArrowUp: current.previousElementSibling ?? menu.lastElementChild,
      Home: menu.firstElementChild,
      End: menu.lastElementChild,
    };
    if (event.key === 'Tab') { close(true); return; }
    if (Object.hasOwn(destinations, event.key)) destinations[event.key].focus();
    else if (event.key === 'Escape') close(true);
    else return;
    event.preventDefault();
    event.stopPropagation();
  });
  document.addEventListener('pointerdown', event => { if (!menu.contains(event.target)) close(); });
  document.addEventListener('focusin', event => { if (!menu.contains(event.target)) close(); });
  document.addEventListener('scroll', dismissIfMoved, true);
  window.addEventListener('blur', () => close(true));
  window.addEventListener('resize', dismissIfMoved);
  return close;
}
