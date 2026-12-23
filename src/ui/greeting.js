import { LIMITS, UI } from '../config.js';
import { pauseWhileHidden } from './dom.js';

export function greetingFor(hour) {
  const { morning, afternoon, evening } = UI.greetingHours;
  if (hour >= morning && hour < afternoon) return 'Good morning';
  if (hour >= afternoon && hour < evening) return 'Good afternoon';
  if (hour >= evening) return 'Good evening';
  return 'Good night';
}

export function mountGreeting(root, store) {
  const hello = root.querySelector('.greeting__hello');
  const nameBtn = root.querySelector('.greeting__name');
  const nameText = root.querySelector('.greeting__name-text');
  const form = root.querySelector('.greeting__form');
  const input = root.querySelector('.greeting__form input');
  input.maxLength = LIMITS.nameChars;
  let editing = false;

  function render() {
    const { name } = store.getState();
    const showForm = !name || editing;
    hello.textContent = name ? `${greetingFor(new Date().getHours())}, ` : "Hello, what's your name?";
    nameText.textContent = name;
    nameBtn.hidden = !name || editing;
    form.hidden = !showForm;
  }

  function finish(save, clear = false) {
    if (store.getState().name && !editing) return;
    const wasEditing = editing;
    editing = false;
    const value = input.value.trim();
    if (save && (value || clear)) store.update({ name: value });
    render();
    if (wasEditing && !nameBtn.hidden) nameBtn.focus();
  }

  nameBtn.addEventListener('click', () => {
    editing = true;
    input.value = store.getState().name;
    render();
    input.focus();
    input.select();
  });
  form.addEventListener('submit', (e) => { e.preventDefault(); finish(true, true); });
  input.addEventListener('keydown', (e) => { if (e.key === 'Escape') finish(false); });
  input.addEventListener('blur', () => { finish(true); });

  store.subscribe(render);
  render(); // paint at mount even when the tab starts hidden; pauseWhileHidden only runs it while visible
  pauseWhileHidden(render, UI.greetingTickMs, root.ownerDocument);
}
