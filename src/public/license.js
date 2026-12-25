// SPDX-FileCopyrightText: 2026 JramJAM
// SPDX-License-Identifier: LicenseRef-MIT-Commons-Clause-1.0

// The home link can wrap below the mark, and the mode controls can move to
// a second row. Use only the bare header between them, without an overlay.
function insideGap(bar, event) {
  const mark = bar.querySelector('.brand-mark').getBoundingClientRect();
  const x = mark.left + mark.width / 2;
  const start = bar.querySelector('.brand').getBoundingClientRect().bottom;
  const modes = bar.querySelector('.modes').getBoundingClientRect();
  const end = modes.left < x + 4 && modes.right > x - 4
    ? modes.top : bar.getBoundingClientRect().bottom - parseFloat(getComputedStyle(bar).borderBottomWidth);
  const height = Math.min(8, end - start);
  const top = Math.max(start, Math.min(mark.bottom + 4, (start + end - height) / 2));
  return event.clientX >= x - 4 && event.clientX < x + 4 &&
    event.clientY >= top && event.clientY < top + height &&
    document.elementFromPoint(event.clientX, event.clientY) === bar;
}

const shiftOnly = event => event.shiftKey && !event.ctrlKey && !event.altKey && !event.metaKey;

export function installLicenseDialog(bar, dialog) {
  for (const button of dialog.querySelectorAll('button')) {
    button.addEventListener('click', () => dialog.close());
  }

  bar.addEventListener('pointerdown', down => {
    if (down.target !== bar || down.pointerType !== 'mouse' || !down.isPrimary ||
        down.button !== 0 || down.buttons !== 1 || !shiftOnly(down) || !insideGap(bar, down)) return;

    down.preventDefault();
    const { pointerId, clientX, clientY } = down;
    bar.setPointerCapture(pointerId);
    const tracking = new AbortController();
    const options = { signal: tracking.signal, capture: true };
    function cancel() {
      tracking.abort();
      if (bar.hasPointerCapture(pointerId)) bar.releasePointerCapture(pointerId);
    }
    function valid(event) {
      return event.pointerId === pointerId && shiftOnly(event) &&
        Math.hypot(event.clientX - clientX, event.clientY - clientY) < 3 && insideGap(bar, event);
    }
    for (const type of ['blur', 'pagehide', 'dragstart', 'pointercancel', 'lostpointercapture', 'pointerdown']) {
      window.addEventListener(type, cancel, options);
    }
    for (const type of ['keydown', 'keyup']) {
      window.addEventListener(type, event => {
        if (!shiftOnly(event) || (event.key === 'Shift' && type === 'keyup')) cancel();
      }, options);
    }
    window.addEventListener('pointermove', event => {
      if (event.buttons !== 1 || !valid(event) || event.getCoalescedEvents?.().some(point => !valid(point))) cancel();
    }, options);
    window.addEventListener('pointerup', event => {
      cancel();
      if (event.button !== 0 || event.buttons || !valid(event) || document.querySelector('dialog[open]')) return;
      dialog.showModal();
      dialog.querySelector('.license-body').scrollTop = 0;
    }, options);
  });
}
