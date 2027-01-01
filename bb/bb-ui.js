/* Shared Adaptive UI Helpers for Big Brain Arcade.
 * Author: AMFI-Disable (unified desktop & mobile UI layer).
 */
(function (root) {
  'use strict';

  function isVisible(el) {
    return !!(el && !el.hidden && el.style.display !== 'none');
  }

  function wireDismiss(backdropEl, cardEl, onClose) {
    if (!backdropEl || typeof onClose !== 'function') return function () {};
    if (cardEl && typeof cardEl.setAttribute === 'function') {
      cardEl.setAttribute('data-bb-dismissible', '1');
    }
    var onBackdrop = function (ev) {
      if (ev.target === backdropEl) onClose();
    };
    var onKey = function (ev) {
      if (ev && ev.key === 'Escape' && isVisible(backdropEl)) onClose();
    };
    backdropEl.addEventListener('click', onBackdrop);
    if (typeof document !== 'undefined' && typeof document.addEventListener === 'function') {
      document.addEventListener('keydown', onKey);
    }
    var closeBtns = cardEl ? cardEl.querySelectorAll('[data-bb-close], .x, .bb-fb-x, .bb-upd-x, .bb-dev-close, .bb-eco-x') : [];
    for (var i = 0; i < closeBtns.length; i++) {
      closeBtns[i].addEventListener('click', onClose);
    }
    return function () {
      backdropEl.removeEventListener('click', onBackdrop);
      if (typeof document !== 'undefined' && typeof document.removeEventListener === 'function') {
        document.removeEventListener('keydown', onKey);
      }
      for (var j = 0; j < closeBtns.length; j++) {
        closeBtns[j].removeEventListener('click', onClose);
      }
    };
  }

  function createDialog(opts) {
    var o = opts || {};
    var backdrop = document.createElement('div');
    backdrop.className = 'bb-ui-backdrop' + (o.backdropClass ? ' ' + o.backdropClass : '');
    backdrop.hidden = true;
    if (o.id) backdrop.id = o.id;

    var card = document.createElement('div');
    card.className = 'bb-ui-dialog' + (o.dialogClass ? ' ' + o.dialogClass : '');
    card.setAttribute('role', 'dialog');
    card.setAttribute('aria-modal', 'true');
    card.setAttribute('data-bb-dismissible', '1');
    if (o.labelId) card.setAttribute('aria-labelledby', o.labelId);
    if (o.ariaLabel) card.setAttribute('aria-label', o.ariaLabel);

    backdrop.appendChild(card);

    var close = function () {
      backdrop.hidden = true;
      if (typeof o.onClose === 'function') o.onClose();
    };
    var open = function () {
      if (!backdrop.parentNode && document.body) document.body.appendChild(backdrop);
      backdrop.hidden = false;
    };
    wireDismiss(backdrop, card, close);

    return { backdrop: backdrop, card: card, open: open, close: close };
  }

  root.BB = root.BB || {};
  root.BB.ui = {
    wireDismiss: wireDismiss,
    createDialog: createDialog
  };
})(typeof globalThis !== 'undefined' ? globalThis : window);
