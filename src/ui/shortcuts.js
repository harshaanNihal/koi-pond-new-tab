import { isTyping, noModifiers } from './dom.js';
import { KEYS } from '../config.js';

const isChord = (e) => (e.metaKey || e.ctrlKey) && !e.shiftKey && !e.altKey;

// The page's document-level keys, bound once and applied in this order. The capture listener runs before any field handler; the field handlers (add, edit, row controls) mark what they handled with preventDefault before the bubble listener sees it.
//
// Capture: an open key list gets first refusal.
//   Escape closes it and stops there; `/` and `f` close it and still do their job.
// Bubble:
//   1. Escape cancels a drag in progress.
//   2. Events already handled (defaultPrevented, e.g. Escape ending an edit) or mid-composition stop here.
//   3. Escape leaves focus mode.
//   4. Nothing below fires while typing in a field.
//   5. One shortcut from the table, with its own modifier and `when` rule.
export function bindShortcuts(doc, { quote, focus, todos }) {
  doc.addEventListener('keydown', (e) => {
    if (!quote.keysOpen() || e.isComposing) return;
    if (e.key === 'Escape') {
      e.stopImmediatePropagation();
      quote.closeKeys();
    } else if (noModifiers(e) && (e.key === KEYS.add || e.key === KEYS.focus)) quote.closeKeys();
  }, true);

  const table = [
    { key: KEYS.help, when: () => !focus.isOn(), run: quote.toggleKeys },
    { key: KEYS.focus, run: focus.toggle },
    { key: KEYS.add, run: todos.focusAdd },
    { key: KEYS.undo, chord: true, when: todos.canUndo, run: todos.undo },
  ];
  const matches = (e, s) => (s.chord ? isChord(e) && e.key.toLowerCase() === s.key : noModifiers(e) && e.key === s.key) && (s.when?.() ?? true);

  doc.addEventListener('keydown', (e) => {
    if (e.key === 'Escape' && todos.cancelDrag()) {
      e.preventDefault();
      return;
    }
    if (e.defaultPrevented || e.isComposing) return;
    if (e.key === 'Escape') {
      if (noModifiers(e)) focus.exit();
      return;
    }
    if (isTyping(e.target)) return;
    const hit = table.find((s) => matches(e, s));
    if (!hit) return;
    e.preventDefault();
    hit.run();
  });
}
