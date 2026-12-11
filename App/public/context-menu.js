// Each command belongs to the item that opened the menu.
export function installContextMenu(commandsFor, reportError) {
  const menu = document.createElement('div');
  menu.className = 'context-menu';
  menu.setAttribute('role', 'menu');
  menu.setAttribute('aria-label', 'Context actions');
  menu.hidden = true;
  document.body.append(menu);
  let opener;

  function close(restoreFocus = false) {
    if (menu.hidden) return;
    menu.hidden = true;
    if (restoreFocus && opener?.isConnected) opener.focus({ preventScroll: true });
    menu.replaceChildren();
    opener = null;
  }

  function open(event, keyboard) {
    const target = event.target;
    close();
    if (!(target instanceof Element) || target.closest('input, textarea, select, [contenteditable], dialog, a[href]')) return;
    const selection = getSelection();
    if (selection && !selection.isCollapsed && selection.containsNode(target, true)) return;
    const commands = commandsFor(target);
    if (!commands?.length) return;
    event.preventDefault();
    opener = target.closest('button, [tabindex]') ?? document.activeElement;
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
    const anchor = target.getBoundingClientRect();
    menu.hidden = false;
    const x = keyboard ? anchor.left : event.clientX;
    const y = keyboard ? anchor.bottom : event.clientY;
    menu.style.left = Math.max(4, Math.min(x, document.documentElement.clientWidth - menu.offsetWidth - 4)) + 'px';
    menu.style.top = Math.max(4, Math.min(y, window.innerHeight - menu.offsetHeight - 4)) + 'px';
    menu.firstElementChild.focus({ preventScroll: true });
  }

  document.addEventListener('contextmenu', event => open(event, !event.clientX && !event.clientY));
  document.addEventListener('keydown', event => {
    if (event.key === 'ContextMenu' || (event.shiftKey && event.key === 'F10')) open(event, true);
  });
  menu.addEventListener('keydown', event => {
    const current = document.activeElement;
    const next = {
      ArrowDown: current.nextElementSibling ?? menu.firstElementChild,
      ArrowUp: current.previousElementSibling ?? menu.lastElementChild,
      Home: menu.firstElementChild,
      End: menu.lastElementChild,
    }[event.key];
    if (event.key === 'Tab') { close(true); return; }
    if (next) next.focus();
    else if (event.key === 'Escape') close(true);
    else return;
    event.preventDefault();
    event.stopPropagation();
  });
  document.addEventListener('pointerdown', event => { if (!menu.contains(event.target)) close(); });
  document.addEventListener('focusin', event => { if (!menu.contains(event.target)) close(); });
  document.addEventListener('scroll', event => { if (!menu.contains(event.target)) close(); }, true);
  window.addEventListener('blur', () => close());
  window.addEventListener('resize', () => close());
  return close;
}
