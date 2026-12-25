// SPDX-FileCopyrightText: 2026 JramJAM
// SPDX-License-Identifier: LicenseRef-MIT-Commons-Clause-1.0

// Client coordinates stay relative to the viewport even when the header wraps or scrolls.
function insideCorner({ clientX, clientY }) {
  return clientX >= 0 && clientX < 8 && clientY >= 0 && clientY < 8;
}

const shiftOnly = event => event.shiftKey && !event.ctrlKey && !event.altKey && !event.metaKey;

export function installLicenseDialog(bar, dialog) {
  for (const button of dialog.querySelectorAll('button')) {
    button.addEventListener('click', () => dialog.close());
  }

  window.addEventListener('pointerdown', down => {
    if (document.querySelector('dialog[open]') || down.pointerType !== 'mouse' || !down.isPrimary ||
        down.button !== 0 || down.buttons !== 1 || !shiftOnly(down) || !insideCorner(down)) return;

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
        insideCorner(event) && Math.max(Math.abs(event.clientX - clientX), Math.abs(event.clientY - clientY)) < 4;
    }
    for (const type of ['blur', 'pagehide', 'dragstart', 'pointercancel', 'lostpointercapture', 'pointerdown']) {
      window.addEventListener(type, cancel, options);
    }
    for (const type of ['keydown', 'keyup']) {
      window.addEventListener(type, event => {
        if (!shiftOnly(event) || (event.key === 'Shift' && type === 'keyup')) cancel();
      }, options);
    }
    // A final move may already report the primary button up. Reject other buttons.
    const invalidMove = event => (event.buttons & ~1) !== 0 || !valid(event);
    window.addEventListener('pointermove', event => {
      if (invalidMove(event) || event.getCoalescedEvents?.().some(invalidMove)) cancel();
    }, options);
    window.addEventListener('pointerup', event => {
      cancel();
      if (event.button !== 0 || event.buttons || !valid(event) || document.querySelector('dialog[open]')) return;
      dialog.showModal();
      dialog.querySelector('.license-body').scrollTop = 0;
    }, options);
  }, { capture: true });
}
