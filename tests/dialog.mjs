// Shared dialog lifecycle regression test. AMFI-Quiet / Codex
import assert from 'node:assert/strict';
import '../site-kit/bb-ui.js';

class Element extends EventTarget {
  style = {};
  setAttribute() {}
  appendChild(child) { child.parentNode = this; }
  contains(child) { return child.parentNode === this; }
  focus() { document.activeElement = this; }
}
const trigger = new Element();
globalThis.document = Object.assign(new EventTarget(), {
  activeElement: trigger, body: new Element(), createElement: () => new Element()
});
let closes = 0;
const dialog = BB.ui.createDialog({onClose: () => closes++});
dialog.open();
dialog.open();
assert.equal(document.activeElement, dialog.card);
const button = new Element();
dialog.card.appendChild(button);
dialog.card.closest = () => button;
dialog.card.dispatchEvent(new Event('click'));
assert.equal(closes, 1);
assert.equal(document.activeElement, trigger);
const escape = () => document.dispatchEvent(Object.assign(new Event('keydown'), {key: 'Escape'}));
escape();
assert.equal(closes, 1);
dialog.open();
escape();
assert.equal(closes, 2);
