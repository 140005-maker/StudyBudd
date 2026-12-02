// 1. Gegevens bewaren en algemene hulpfuncties
const $ = id => document.getElementById(id);
const STORAGE_KEY = 'sudybuddy-v1';
const defaults = { tasks: [], cards: [], notes: [], minutes: 0, sessions: 0, dark: false };
let data = { ...defaults };
try {
  const saved = JSON.parse(localStorage.getItem(STORAGE_KEY));
  if (saved) data = { ...defaults, ...saved };
} catch (error) {
  console.warn('Opgeslagen gegevens konden niet worden gelezen.', error);
}
let statusTimeout;
function notify(message) {
  $('status').textContent = message;
  $('status').hidden = false;
  clearTimeout(statusTimeout);
  statusTimeout = setTimeout(() => { $('status').hidden = true; }, 3500);
}
function save() {
  try { localStorage.setItem(STORAGE_KEY, JSON.stringify(data)); return true; }
  catch (error) { notify('Opslaan lukt niet. Controleer de browseropslag.'); return false; }
}
function uid() { return Date.now().toString(36) + Math.random().toString(36).slice(2); }
function localDate() {
  const now = new Date();
  return `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}-${String(now.getDate()).padStart(2, '0')}`;
}
function formatDate(date) { return new Date(date + 'T12:00:00').toLocaleDateString('nl-NL', { day: 'numeric', month: 'short', year: 'numeric' }); }
// textContent toont gebruikersinvoer als tekst, niet als uitvoerbare HTML.
function element(tag, text = '', className = '') {
  const node = document.createElement(tag);
  node.textContent = text;
  node.className = className;
  return node;
}
function button(text, className, action) {
  const node = element('button', text, className);
  node.type = 'button';
  node.addEventListener('click', action);
  return node;
}
function empty(container, text) { container.append(element('p', text, 'empty')); }
function readForm(form) {
  const values = Object.fromEntries(new FormData(form));
  for (const key in values) values[key] = values[key].trim();
  return values;
}
function sortTasks(tasks) { return [...tasks].sort((a, b) => a.date.localeCompare(b.date)); }

// 2. Navigatie en donkere modus
function showPage(name) {
  if (!['dashboard', 'planner', 'flashcards', 'timer', 'notes'].includes(name)) name = 'dashboard';
  document.querySelectorAll('.page').forEach(page => { page.hidden = page.id !== name; });
  document.querySelectorAll('.nav').forEach(nav => {
    nav.classList.toggle('active', nav.dataset.page === name);
    if (nav.dataset.page === name) nav.setAttribute('aria-current', 'page');
    else nav.removeAttribute('aria-current');
  });
  if (location.hash !== '#' + name) location.hash = name;
  window.scrollTo(0, 0);
}
document.querySelectorAll('[data-page], [data-go]').forEach(node => {
  node.addEventListener('click', () => showPage(node.dataset.page || node.dataset.go));
});
window.addEventListener('hashchange', () => showPage(location.hash.slice(1)));
function renderTheme() {
  document.body.classList.toggle('dark', data.dark);
  $('theme-button').textContent = data.dark ? '☀ Lichte modus' : '☾ Donkere modus';
  $('theme-button').setAttribute('aria-pressed', String(data.dark));
}
$('theme-button').addEventListener('click', () => { data.dark = !data.dark; save(); renderTheme(); });

// 3. Dashboard: tellen en percentages berekenen
function renderDashboard() {
  const done = data.tasks.filter(task => task.done).length;
  const open = data.tasks.length - done;
  $('stat-open').textContent = open;
  $('stat-done').textContent = done;
  $('stat-cards').textContent = data.cards.length;
  $('stat-minutes').textContent = data.minutes;
  const percent = data.tasks.length ? Math.round(done / data.tasks.length * 100) : 0;
  $('progress').value = percent;
  $('progress-label').textContent = `${percent}% afgerond · ${done} van ${data.tasks.length} taken`;
  $('upcoming').replaceChildren();
  const upcoming = sortTasks(data.tasks.filter(task => !task.done)).slice(0, 4);
  if (!upcoming.length) empty($('upcoming'), 'Geen openstaande taken. Voeg iets toe aan je planner!');
  upcoming.forEach(task => {
    const row = element('div', '', 'item');
    const info = element('div', '', 'item-main');
    info.append(element('strong', task.title), element('p', task.subject, 'item-meta'));
    row.append(info, element('span', formatDate(task.date), task.date < localDate() ? 'item-meta overdue' : 'item-meta'));
    $('upcoming').append(row);
  });
}

// 4. Studieplanner: toevoegen, afvinken, filteren en verwijderen
$('task-form').addEventListener('submit', event => {
  event.preventDefault();
  const form = event.target;
  const values = readForm(form);
  if (!values.title || !values.subject || !values.date) return notify('Vul alle velden in.');
  data.tasks.push({ id: uid(), ...values, done: false });
  const saved = save(); form.reset(); $('task-filter').value = 'all';
  renderTasks(); renderDashboard(); if (saved) notify('Taak toegevoegd.');
});
$('task-filter').addEventListener('change', renderTasks);
function renderTasks() {
  const list = $('task-list');
  list.replaceChildren();
  const filter = $('task-filter').value;
  const tasks = sortTasks(data.tasks).filter(task => filter === 'all' || (filter === 'done' ? task.done : !task.done));
  if (!tasks.length) empty(list, 'Geen taken in dit overzicht.');
  tasks.forEach(task => {
    const row = element('div', '', 'item' + (task.done ? ' done' : ''));
    const check = document.createElement('input');
    check.type = 'checkbox'; check.checked = task.done;
    check.setAttribute('aria-label', 'Afgerond: ' + task.title);
    check.addEventListener('change', () => {
      task.done = check.checked; save(); renderTasks(); renderDashboard();
    });
    const info = element('div', '', 'item-main');
    const late = !task.done && task.date < localDate();
    info.append(element('strong', task.title, 'item-title'), element('p', `${task.subject} · ${task.priority} · ${formatDate(task.date)}${late ? ' · Verlopen' : ''}`, late ? 'item-meta overdue' : 'item-meta'));
    const remove = button('Verwijder', 'danger', () => {
      if (!confirm('Deze taak verwijderen?')) return;
      data.tasks = data.tasks.filter(item => item.id !== task.id);
      save(); renderTasks(); renderDashboard();
    });
    row.append(check, info, remove); list.append(row);
  });
}

// 5. Flashcards: oefenen per vak en resultaten bewaren
let cardIndex = 0;
let flipped = false;
function filteredCards() { return data.cards.filter(card => !$('flash-filter').value || card.subject === $('flash-filter').value); }
function renderFlashFilter() {
  const select = $('flash-filter');
  const old = select.value;
  const subjects = [...new Set(data.cards.map(card => card.subject))].sort((a, b) => a.localeCompare(b, 'nl'));
  select.replaceChildren(new Option('Alle vakken', ''));
  subjects.forEach(subject => select.add(new Option(subject, subject)));
  if (subjects.includes(old)) select.value = old;
}
$('flash-form').addEventListener('submit', event => {
  event.preventDefault();
  const values = readForm(event.target);
  if (!values.subject || !values.question || !values.answer) return notify('Vul alle velden in.');
  data.cards.push({ id: uid(), ...values, result: '' });
  const saved = save(); event.target.reset();
  renderFlashFilter(); $('flash-filter').value = values.subject;
  cardIndex = filteredCards().length - 1; flipped = false;
  renderFlashcards(); renderDashboard(); if (saved) notify('Flashcard toegevoegd.');
});
$('flash-filter').addEventListener('change', () => { cardIndex = 0; flipped = false; renderFlashcards(); });
function renderPractice() {
  const cards = filteredCards();
  cardIndex = Math.max(0, Math.min(cardIndex, cards.length - 1));
  const card = cards[cardIndex];
  $('flash-side').textContent = flipped ? 'ANTWOORD' : 'VRAAG';
  $('flash-text').textContent = card ? (flipped ? card.answer : card.question) : 'Maak eerst een flashcard.';
  $('flash-hint').textContent = card ? 'Klik om om te draaien' : 'Nog geen kaartjes';
  $('flip-card').disabled = !card;
  $('flip-card').classList.toggle('flipped', flipped);
  $('flash-count').textContent = card ? `${cardIndex + 1} / ${cards.length}` : '0 / 0';
  $('prev-card').disabled = !card || cardIndex === 0;
  $('next-card').disabled = !card || cardIndex === cards.length - 1;
  $('known-card').disabled = !card || !flipped;
  $('missed-card').disabled = !card || !flipped;
  const known = cards.filter(item => item.result === 'known').length;
  $('flash-result').textContent = `${known} van ${cards.length} kaartjes beheerst.`;
}
function renderFlashcards() {
  renderPractice();
  const list = $('flash-list'); list.replaceChildren();
  if (!data.cards.length) empty(list, 'Je hebt nog geen flashcards.');
  data.cards.forEach(card => {
    const row = element('div', '', 'item');
    const info = element('div', '', 'item-main');
    const result = card.result === 'known' ? 'Beheerst' : card.result === 'missed' ? 'Nog oefenen' : 'Niet geoefend';
    info.append(element('strong', card.question), element('p', card.answer), element('p', `${card.subject} · ${result}`, 'item-meta'));
    row.append(info, button('Verwijder', 'danger', () => {
      if (!confirm('Deze flashcard verwijderen?')) return;
      data.cards = data.cards.filter(item => item.id !== card.id); save();
      flipped = false; renderFlashFilter(); renderFlashcards(); renderDashboard();
    })); list.append(row);
  });
}
$('flip-card').addEventListener('click', () => { flipped = !flipped; renderPractice(); });
function moveCard(direction) { cardIndex += direction; flipped = false; renderPractice(); }
$('prev-card').addEventListener('click', () => moveCard(-1));
$('next-card').addEventListener('click', () => moveCard(1));
function rateCard(result) {
  const cards = filteredCards();
  if (!cards[cardIndex] || !flipped) return;
  cards[cardIndex].result = result; save();
  cardIndex = (cardIndex + 1) % cards.length; flipped = false; renderFlashcards();
}
$('known-card').addEventListener('click', () => rateCard('known'));
$('missed-card').addEventListener('click', () => rateCard('missed'));

// 6. Pomodoro: tijd berekenen op basis van een eindtijd
const durations = { focus: 25 * 60, short: 5 * 60, long: 15 * 60 };
const labels = { focus: 'FOCUSTIJD', short: 'KORTE PAUZE', long: 'LANGE PAUZE' };
let mode = 'focus';
let remaining = durations[mode];
let interval = null;
let endTime = 0;
function renderTimer() {
  const minutes = Math.floor(remaining / 60);
  const seconds = remaining % 60;
  $('clock').textContent = `${String(minutes).padStart(2, '0')}:${String(seconds).padStart(2, '0')}`;
  $('timer-label').textContent = labels[mode];
  $('timer-ring').style.setProperty('--progress', `${100 * (1 - remaining / durations[mode])}%`);
  $('start-timer').disabled = interval !== null;
  $('pause-timer').disabled = interval === null;
  $('session-count').textContent = `${data.sessions} volledige focussessies afgerond (${data.minutes} minuten).`;
  document.querySelectorAll('.mode').forEach(node => {
    node.classList.toggle('active', node.dataset.mode === mode);
    node.setAttribute('aria-pressed', String(node.dataset.mode === mode));
  });
}
function stopInterval() { clearInterval(interval); interval = null; }
function tick() {
  remaining = Math.max(0, Math.ceil((endTime - Date.now()) / 1000));
  if (remaining === 0) {
    stopInterval();
    if (mode === 'focus') {
      data.sessions++; data.minutes += durations.focus / 60; save(); renderDashboard();
      $('timer-message').textContent = data.sessions % 4 === 0 ? 'Goed gedaan! Tijd voor een lange pauze.' : 'Goed gedaan! Tijd voor een korte pauze.';
    } else { $('timer-message').textContent = 'Pauze voorbij. Klaar voor een nieuwe focussessie?'; }
    notify('Pomodoro-tijd voorbij!');
  }
  renderTimer();
}
$('start-timer').addEventListener('click', () => {
  if (interval !== null) return;
  if (remaining === 0) remaining = durations[mode];
  endTime = Date.now() + remaining * 1000;
  interval = setInterval(tick, 250);
  $('timer-message').textContent = mode === 'focus' ? 'Focus op één taak. Je kunt dit!' : 'Geniet van je pauze.';
  renderTimer();
});
$('pause-timer').addEventListener('click', () => {
  if (interval === null) return;
  tick();
  if (remaining > 0) { stopInterval(); $('timer-message').textContent = 'Timer gepauzeerd.'; renderTimer(); }
});
function resetTimer() { stopInterval(); remaining = durations[mode]; $('timer-message').textContent = 'Klaar om te beginnen?'; renderTimer(); }
$('reset-timer').addEventListener('click', resetTimer);
document.querySelectorAll('.mode').forEach(node => node.addEventListener('click', () => {
  if (node.dataset.mode === mode) return;
  if (interval !== null && !confirm('Lopende timer stoppen en van modus wisselen?')) return;
  mode = node.dataset.mode; resetTimer();
}));
document.addEventListener('visibilitychange', () => { if (!document.hidden && interval !== null) tick(); });

// 7. Samenvattingen: maken, aanpassen, zoeken en verwijderen
let editingId = null;
function resetNoteForm() {
  editingId = null; $('note-form').reset(); $('note-form-heading').textContent = 'Nieuwe samenvatting'; $('cancel-note').hidden = true;
}
$('cancel-note').addEventListener('click', resetNoteForm);
$('note-form').addEventListener('submit', event => {
  event.preventDefault();
  const values = readForm(event.target);
  if (!values.title || !values.subject || !values.content) return notify('Vul alle velden in.');
  const existing = data.notes.find(note => note.id === editingId);
  if (existing) Object.assign(existing, values, { updated: localDate() });
  else data.notes.unshift({ id: uid(), ...values, updated: localDate() });
  const saved = save(); resetNoteForm(); $('note-search').value = ''; renderNotes();
  if (saved) notify('Samenvatting opgeslagen.');
});
$('note-search').addEventListener('input', renderNotes);
function renderNotes() {
  const list = $('note-list'); list.replaceChildren();
  const query = $('note-search').value.trim().toLowerCase();
  const notes = data.notes.filter(note => `${note.title} ${note.subject} ${note.content}`.toLowerCase().includes(query));
  if (!notes.length) empty(list, 'Geen samenvattingen gevonden.');
  notes.forEach(note => {
    const row = element('article', '', 'item note-item');
    row.append(element('h3', note.title), element('p', `${note.subject} · ${formatDate(note.updated)}`, 'item-meta'), element('p', note.content, 'note-body'));
    const actions = element('div', '', 'controls');
    actions.append(button('Bewerken', 'secondary', () => {
      editingId = note.id;
      const form = $('note-form');
      form.elements.title.value = note.title; form.elements.subject.value = note.subject; form.elements.content.value = note.content;
      $('note-form-heading').textContent = 'Samenvatting bewerken'; $('cancel-note').hidden = false; form.elements.title.focus();
    }), button('Verwijder', 'danger', () => {
      if (!confirm('Deze samenvatting verwijderen?')) return;
      data.notes = data.notes.filter(item => item.id !== note.id);
      if (editingId === note.id) resetNoteForm();
      save(); renderNotes();
    }));
    row.append(actions); list.append(row);
  });
}

// 8. Alle onderdelen weergeven wanneer de website wordt geopend
$('today').textContent = new Date().toLocaleDateString('nl-NL', { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' });
renderTheme(); renderDashboard(); renderTasks(); renderFlashFilter(); renderFlashcards(); renderTimer(); renderNotes();
showPage(location.hash.slice(1));
