import { categories, catalogue, checklist, euCountries, formats, official, origins, templates } from './data.js';
import { icon } from './icons.js';
import { countries, createTrip, draftChanged, nights, readState, storageKey, total } from './model.js';

const panel = document.querySelector('#panel');
const workspace = document.querySelector('#workspace');
const tabs = [...document.querySelectorAll('[data-tab]')];
const dialog = document.querySelector('#confirm-dialog');
const toast = document.querySelector('#toast');
const shortDate = new Intl.DateTimeFormat('ru-RU', { day: 'numeric', month: 'short', year: 'numeric', timeZone: 'UTC' });
const number = new Intl.NumberFormat('ru-RU', { maximumFractionDigits: 0 });
const rub = amount => `${number.format(amount)} ₽`;
const iata = 'https://www.iata.org/travel-centre/';
const schengen = 'https://home-affairs.ec.europa.eu/policies/schengen/visa-policy/applying-schengen-visa_en';
const states = ['Нужно проверить', 'Подтверждено по источнику', 'Нужно уточнить'];
const examples = templates.map(template => createTrip(template));

let storage;
try { storage = window.localStorage; } catch { /* Continue with session memory. */ }
const state = readState(storage, templates[0]);
let trip = state.active;
let activeTab = 'planner';
let addOpen = false;
let noticeTimer;

function esc(value) {
  return String(value ?? '').replace(/[&<>"']/g, character => ({
    '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;'
  })[character]);
}

function plural(n, [one, few, many]) {
  const last = n % 10;
  const lastTwo = n % 100;
  return lastTwo >= 11 && lastTwo <= 14 ? many : last === 1 ? one : last >= 2 && last <= 4 ? few : many;
}

const duration = t => {
  const n = nights(t);
  if (n === null) return 'Даты не заданы';
  const days = n + 1;
  return `${days} ${plural(days, ['день', 'дня', 'дней'])} · ${n} ${plural(n, ['ночь', 'ночи', 'ночей'])}`;
};
const range = t => nights(t) !== null
  ? `${shortDate.format(new Date(t.start))} — ${shortDate.format(new Date(t.end))}`
  : t.start && t.end ? 'Проверьте порядок дат' : 'Даты не заданы';
const path = t => t.stops.map(stop => stop.city || stop.country).filter(Boolean).join(' → ') || 'Остановки не добавлены';
const title = t => t.title.trim() || (t.stops.length ? path(t) : 'Новый маршрут');

function persist(showError = false) {
  try {
    storage.setItem(storageKey, JSON.stringify(state));
    return true;
  } catch {
    if (showError) announce('Хранилище браузера недоступно. Изменения сохранены до закрытия страницы.');
    return false;
  }
}

function update() {
  state.touched = true;
  persist();
}

function announce(message) {
  clearTimeout(noticeTimer);
  toast.textContent = message;
  toast.classList.add('visible');
  noticeTimer = setTimeout(() => toast.classList.remove('visible'), 3800);
}

function options(values, selected) {
  return values.map(value => `<option${value === selected ? ' selected' : ''}>${esc(value)}</option>`).join('');
}

function datalist(id, values) {
  return `<datalist id="${id}">${options(values)}</datalist>`;
}

function heading(kicker, name, description) {
  return `<div class="panel-heading"><div class="eyebrow section-kicker">${kicker}</div><h3>${name}</h3>${description ? `<p>${description}</p>` : ''}</div>`;
}

function button(action, label, glyph, variant = 'ghost-button') {
  return `<button type="button" class="button ${variant}" data-action="${action}">${glyph ? icon(glyph) : ''}${label}</button>`;
}

function focusField(selector) {
  panel.querySelector(selector)?.focus({ preventScroll: true });
}

function summary() {
  const n = nights(trip);
  const distinct = countries(trip).length;
  const estimate = total(trip);
  return `<div class="eyebrow summary-kicker"><span class="gold-line"></span> СВОДКА ПОЕЗДКИ</div>
    <h3>Примерный бюджет</h3><div class="sum">${rub(estimate)}</div>
    <p class="per-person">${rub(estimate / trip.travelers)} на человека · всего за ${trip.travelers} чел.</p>
    <div class="budget-bar" aria-hidden="true">${categories.map(({ id, color }) =>
      trip.costs[id] ? `<span style="flex:${trip.costs[id]};background:${color}"></span>` : '').join('')}</div>
    <div class="budget-lines">${categories.map(({ id, label, color }) => `<div><span><i style="background:${color}"></i>${label}</span><strong>${rub(trip.costs[id])}</strong></div>`).join('')}</div>
    <div class="summary-metrics">
      <div>${icon('calendar')}<span><strong>${n === null ? '—' : n + 1}</strong><small>${n === null ? 'дней' : plural(n + 1, ['день', 'дня', 'дней'])}</small></span></div>
      <div>${icon('pin')}<span><strong>${trip.stops.length}</strong><small>${plural(trip.stops.length, ['остановка', 'остановки', 'остановок'])}</small></span></div>
      <div>${icon('globe')}<span><strong>${distinct}</strong><small>${plural(distinct, ['страна', 'страны', 'стран'])}</small></span></div>
    </div>
    `;
}

function stopMarkup(stop, index) {
  return `<li class="stop">
    <div class="stop-number">${String(index + 1).padStart(2, '0')}</div>
    <div class="stop-fields">
      <label><span class="sr-only">Город остановки ${index + 1}</span><input data-stop="${index}" data-stop-key="city" value="${esc(stop.city)}" maxlength="70" placeholder="Город"></label>
      <label><span class="sr-only">Страна остановки ${index + 1}</span><input data-stop="${index}" data-stop-key="country" value="${esc(stop.country)}" list="country-list" maxlength="70" placeholder="Страна"></label>
    </div>
    <div class="stop-actions">
      <button type="button" class="icon-button" data-action="move-up" data-index="${index}" aria-label="Поднять остановку ${index + 1}" title="Переместить выше" ${index === 0 ? 'disabled' : ''}>${icon('up', 17)}</button>
      <button type="button" class="icon-button" data-action="move-down" data-index="${index}" aria-label="Опустить остановку ${index + 1}" title="Переместить ниже" ${index === trip.stops.length - 1 ? 'disabled' : ''}>${icon('down', 17)}</button>
      <button type="button" class="icon-button remove-button" data-action="remove-stop" data-index="${index}" aria-label="Удалить остановку ${index + 1}" title="Удалить остановку">${icon('close', 16)}</button>
    </div>
  </li>`;
}

function planner() {
  return `<div class="planner-grid">
    <article class="surface editor">
      <div class="editor-heading">${heading('01 / ПАРАМЕТРЫ', 'Детали маршрута', '')}<button class="button primary-button" type="button" data-action="save">${icon('bookmark')} Сохранить черновик</button></div>
      <div class="field-grid">
        <label class="field title-field">Название маршрута<input data-field="title" maxlength="100" value="${esc(trip.title)}" placeholder="Например, весна на Мадейре"></label>
        <label class="field">Город вылета<select data-field="origin">${options(origins, trip.origin)}</select></label>
        <label class="field">Путешественники<input type="number" min="1" max="99" step="1" data-field="travelers" value="${trip.travelers}"></label>
        <label class="field">Начало поездки<input type="date" data-field="start" value="${esc(trip.start)}"></label>
        <label class="field">Конец поездки<input type="date" data-field="end" value="${esc(trip.end)}"></label>
        <label class="field format-field">Формат отдыха<select data-field="format">${options(formats, trip.format)}</select></label>
      </div>
      <p id="date-info" class="date-info" aria-live="polite"></p>
      <div class="editor-part">
        <div class="part-heading"><div><h4>Остановки</h4><p>Меняйте города и порядок поездки прямо в списке.</p></div>${button('toggle-stop', addOpen ? 'Закрыть' : 'Добавить остановку', addOpen ? 'close' : 'plus', 'text-button')}</div>
        ${trip.stops.length ? `<ol class="stop-list">${trip.stops.map(stopMarkup).join('')}</ol>` : '<p class="inline-empty">Добавьте первый город или выберите готовый маршрут ниже.</p>'}
        ${datalist('country-list', Object.keys(catalogue))}
        ${addOpen ? `<form id="add-stop-form" class="add-stop"><label class="field">Страна<input name="country" list="country-list" required maxlength="70" placeholder="Выбрать или ввести"></label><label class="field">Город<input name="city" list="city-list" required maxlength="70" placeholder="Выбрать или ввести"></label>${datalist('city-list', [])}<button class="button primary-button" type="submit">${icon('plus')} Добавить</button></form>` : ''}
      </div>
      <div class="editor-part">
        <div class="part-heading"><div><h4>Расходы по категориям</h4><p>Суммы в рублях за всю группу. Цены в примерах условные.</p></div></div>
        <div class="cost-grid">${categories.map(({ id, label, icon: glyph }) => `<label class="field cost-field"><span>${icon(glyph, 16)}${label}</span><span class="money-field"><input type="number" inputmode="numeric" min="0" max="999999999" step="1" data-cost="${id}" value="${trip.costs[id]}"><span aria-hidden="true">₽</span></span></label>`).join('')}</div>
      </div>
    </article>
    <aside id="summary" class="summary" aria-label="Сводка поездки"><div class="summary-content"></div><button type="button" class="button summary-button" data-tab-link="compare">${icon('compare')} Сравнить варианты ${icon('arrow', 16)}</button></aside>
  </div>`;
}

function refreshSummary() {
  const info = panel.querySelector('#date-info');
  if (!info) return;
  const summaryBox = panel.querySelector('#summary');
  summaryBox.querySelector('.summary-content').innerHTML = summary();
  const invalid = trip.start && trip.end && nights(trip) === null;
  info.classList.toggle('error-text', Boolean(invalid));
  panel.querySelector('[data-field="end"]').setAttribute('aria-invalid', invalid ? 'true' : 'false');
  info.innerHTML = invalid ? 'Конец поездки должен быть в день начала или позже.'
    : `${icon('calendar', 15)} ${nights(trip) === null ? 'Выберите обе даты для расчёта длительности' : duration(trip)}`;
}

function compare() {
  const variants = [
    ['active', 'Текущий · ' + title(trip), trip],
    ...state.drafts.map(t => ['draft:' + t.id, 'Черновик · ' + title(t), t]),
    ...examples.map((t, i) => ['example:' + i, 'Пример · ' + title(t), t])
  ];
  const selections = [
    variants.find(v => v[0] === state.selected[0]) ?? variants[0],
    variants.find(v => v[0] === state.selected[1]) ?? variants.find(v => v[0] === 'example:1')
  ];
  const [left, right] = selections.map(([, , t]) => t);
  const difference = Math.abs(total(left) - total(right));
  const rows = [
    ['Маршрут', path(left), path(right)],
    ['Город вылета', left.origin, right.origin],
    ['Даты', range(left), range(right)],
    ['Длительность', duration(left), duration(right)],
    ['Путешественники', left.travelers, right.travelers],
    ['Формат отдыха', left.format, right.format],
    ...categories.map(({ id, label }) => [label, rub(left.costs[id]), rub(right.costs[id])]),
    ['На человека', rub(total(left) / left.travelers), rub(total(right) / right.travelers)]
  ];
  return `<section class="surface wide-panel">
    ${heading('02 / ВЫБОР МАРШРУТА', 'Сравнение вариантов', 'Сопоставьте текущий маршрут, готовый пример или сохранённый черновик.')}
    <div class="compare-pickers">${selections.map(([key], index) => `<label class="field">Вариант ${index + 1}<select data-compare="${index}">${variants.map(([id, label]) => `<option value="${esc(id)}"${key === id ? ' selected' : ''}>${esc(label)}</option>`).join('')}</select></label>`).join('')}</div>
    <div class="compare-cards">${[left, right].map((t, index) => `<div class="compare-card"><span class="eyebrow">ВАРИАНТ ${index + 1}</span><strong>${rub(total(t))}</strong><span>за ${t.travelers} чел.</span></div>`).join('')}</div>
    <p class="note">${difference ? `Разница общих бюджетов — ${rub(difference)}.` : 'Общие бюджеты совпадают.'} Цены в примерах условные.</p>
    <div class="table-wrap"><table><thead><tr><th scope="col">Параметр</th><th scope="col">Вариант 1</th><th scope="col">Вариант 2</th></tr></thead><tbody>${rows.map(([label, a, b]) => `<tr><th scope="row">${label}</th><td>${esc(a)}</td><td>${esc(b)}</td></tr>`).join('')}</tbody></table></div>
  </section>`;
}

function drafts() {
  return `<section class="surface wide-panel">
    ${heading('03 / СОХРАНЁННЫЕ МАРШРУТЫ', 'Ваши черновики', 'Черновики хранятся в этом браузере. Откройте любой из них, чтобы продолжить планирование.')}
    ${state.drafts.length ? `<div class="draft-grid">${[...state.drafts].sort((a, b) => b.updated.localeCompare(a.updated)).map(t => `<article class="draft-card">
      <div class="draft-meta"><span>${icon('bookmark', 16)} Черновик</span><strong>${rub(total(t))}</strong></div>
      <h4>${esc(title(t))}</h4><p>${esc(path(t))}</p><p>${esc(range(t))} · ${t.travelers} чел.</p>
      <div class="draft-actions"><button class="button primary-button" data-action="load-draft" data-id="${esc(t.id)}">Открыть ${icon('arrow', 16)}</button>
      <button class="icon-button" data-action="copy-draft" data-id="${esc(t.id)}" aria-label="Дублировать ${esc(title(t))}" title="Дублировать">${icon('copy')}</button>
      <button class="icon-button remove-button" data-action="delete-draft" data-id="${esc(t.id)}" aria-label="Удалить ${esc(title(t))}" title="Удалить">${icon('trash')}</button></div>
    </article>`).join('')}</div>` : `<div class="empty-state">${icon('bookmark', 29)}<h4>Здесь будут ваши поездки</h4><p>Сохраните первый маршрут из планировщика.</p><button class="button primary-button" data-tab-link="planner">Открыть планировщик ${icon('arrow', 16)}</button></div>`}
  </section>`;
}

function checklistPanel() {
  const done = checklist.filter(([id]) => trip.checks[id]).length;
  return `<section class="surface wide-panel">
    ${heading('04 / ПОДГОТОВКА', 'Чек-лист поездки', `Маршрут «${esc(title(trip))}». Отметки сохраняются вместе с поездкой.`)}
    <div class="check-progress"><label for="progress-check"><strong>${done} из ${checklist.length}</strong> выполнено</label><progress id="progress-check" max="${checklist.length}" value="${done}"></progress></div>
    <div class="check-grid">${checklist.map(([id, label, hint]) => `<label class="check-item"><input type="checkbox" data-check="${id}" ${trip.checks[id] ? 'checked' : ''}><span><strong>${label}</strong><small>${hint}</small></span></label>`).join('')}</div>
  </section>`;
}

function sourceLink(label, url) {
  return `<a class="source-link" href="${url}" target="_blank" rel="noopener noreferrer">${esc(label)} ${icon('external', 15)}</a>`;
}

const entryKey = country => JSON.stringify([trip.passport.trim().toLocaleLowerCase('ru'), country.toLocaleLowerCase('ru')]);

function entryPanel() {
  const destinations = [...new Set([...countries(trip), ...(trip.transit ?? [])])];
  return `<section class="surface wide-panel">
    ${heading('05 / ДОКУМЕНТЫ', 'Проверка правил въезда', 'Ведите записи по паспорту, с которым путешествуете. Добавьте страны пересадок и проверьте правила перед покупкой билетов.')}
    <div class="entry-top">
      <form id="passport-form" class="add-transit"><label class="field">Гражданство по паспорту<input type="text" name="passport" list="passport-list" maxlength="80" value="${esc(trip.passport)}" placeholder="Например, Молдова или Россия"></label><button class="button ghost-button" type="submit">Применить</button></form>
      ${datalist('passport-list', ['Россия', 'Молдова', ...Object.keys(catalogue).filter(country => !['Россия', 'Молдова'].includes(country))])}
      <form id="add-transit-form" class="add-transit"><label class="field">Страна транзита<input name="country" maxlength="70" list="transit-list" required placeholder="Выбрать или ввести"></label>${datalist('transit-list', Object.keys(catalogue))}<button class="button ghost-button" type="submit">${icon('plus')} Добавить</button></form>
    </div>
    <div class="entry-note">${icon('passport', 23)}<p>Сверьте визы и транзит, срок действия паспорта, документы для детей и условия на границе. Записи и дату проверки внесите вручную.${trip.passport ? '' : ' Выберите гражданство и нажмите «Применить», чтобы открыть поля.'}</p>${sourceLink('IATA Travel Centre', iata)}</div>
    ${destinations.length ? `<div class="entry-grid">${destinations.map((country, index) => {
      const entry = Object.hasOwn(trip.entries, entryKey(country)) ? trip.entries[entryKey(country)] : {};
      const source = Object.hasOwn(official, country) ? official[country] : null;
      return `<article class="entry-card">
        <div class="entry-card-head"><h4>${icon('globe')} ${esc(country)}</h4>${trip.transit?.includes(country) ? `<button class="icon-button" data-action="remove-transit" data-index="${trip.transit.indexOf(country)}" aria-label="Удалить транзит через ${esc(country)}" title="Удалить транзит">${icon('close', 16)}</button>` : ''}</div>
        <div class="entry-links">${source ? sourceLink(...source) : sourceLink('IATA Travel Centre', iata)}${euCountries.includes(country) ? sourceLink('Еврокомиссия', schengen) : ''}</div>
        <fieldset class="entry-fields" ${trip.passport ? '' : 'disabled'}><legend class="sr-only">Данные проверки для страны ${esc(country)}</legend>
          <label class="field">Статус<select data-entry="${index}" data-entry-key="status">${options(states, entry.status || states[0])}</select></label>
          <label class="field">Дата последней проверки<input type="date" data-entry="${index}" data-entry-key="date" value="${esc(entry.date)}"></label>
          <label class="field entry-wide">Условия и ссылка на источник<textarea rows="2" maxlength="1500" data-entry="${index}" data-entry-key="notes" placeholder="Виза, срок пребывания, транзит, документы…">${esc(entry.notes)}</textarea></label>
        </fieldset>
      </article>`;
    }).join('')}</div>` : '<p class="inline-empty">Добавьте остановки в маршрут или укажите страну транзита.</p>'}
  </section>`;
}

function consultantPanel() {
  return `<section class="wide-panel">
    ${heading('', 'Связаться с консультантом', 'Выберите удобный мессенджер, чтобы обсудить поездку.')}
    <div class="empty-state">
      ${icon('people', 28)}
      <h4>Поможем спланировать путешествие</h4>
      <p>Расскажите о направлении, датах и ваших пожеланиях.</p>
      <div class="dialog-actions">
        <a class="button primary-button" href="https://max.ru/channel_letym" target="_blank" rel="noopener noreferrer" aria-label="Открыть MAX в новой вкладке">MAX ${icon('external', 16)}</a>
        <a class="button primary-button" href="https://t.me/chatletym" target="_blank" rel="noopener noreferrer" aria-label="Открыть Telegram в новой вкладке">Telegram ${icon('external', 16)}</a>
      </div>
    </div>
  </section>`;
}

const renderers = { planner, compare, drafts, checklist: checklistPanel, entry: entryPanel, consultant: consultantPanel };

function render() {
  panel.innerHTML = renderers[activeTab]();
  refreshSummary();
  const count = document.querySelector('#draft-count');
  count.textContent = state.drafts.length;
  count.hidden = !state.drafts.length;
}

function selectTab(name, { scroll = false, focus = false } = {}) {
  activeTab = name;
  panel.setAttribute('aria-labelledby', 'tab-' + name);
  for (const tab of tabs) {
    const selected = tab.dataset.tab === name;
    tab.setAttribute('aria-selected', String(selected));
    tab.tabIndex = selected ? 0 : -1;
    if (focus && selected) tab.focus({ preventScroll: true });
  }
  render();
  if (scroll) workspace.scrollIntoView({ block: 'start' });
}

function ask(question, message, label, onConfirm) {
  document.querySelector('#dialog-title').textContent = question;
  document.querySelector('#dialog-copy').textContent = message;
  document.querySelector('#dialog-ok').textContent = label;
  dialog.returnValue = 'cancel';
  dialog.addEventListener('close', () => {
    if (dialog.returnValue === 'confirm') onConfirm();
  }, { once: true });
  dialog.showModal();
}

function switchTrip(next, message = '') {
  const activate = () => {
    trip = state.active = next;
    state.touched = false;
    addOpen = false;
    persist();
    selectTab('planner', { scroll: true, focus: true });
    if (message) announce(message);
  };
  if (state.touched && draftChanged(state)) {
    ask('Открыть другой маршрут?', 'Несохранённые изменения текущего маршрута будут заменены. Чтобы оставить их, отмените действие и сохраните черновик.', 'Открыть маршрут', activate);
  } else {
    activate();
  }
}

function saveDraft() {
  if (trip.start && trip.end && nights(trip) === null) {
    focusField('[data-field="end"]');
    announce('Исправьте дату окончания поездки.');
    return;
  }
  if (!trip.title.trim() && !trip.stops.length) {
    focusField('[data-field="title"]');
    announce('Введите название или добавьте остановку.');
    return;
  }
  if (trip.stops.some(stop => !stop.city.trim() || !stop.country.trim())) {
    const index = trip.stops.findIndex(stop => !stop.city.trim() || !stop.country.trim());
    focusField(`[data-stop="${index}"][data-stop-key="${trip.stops[index].city.trim() ? 'country' : 'city'}"]`);
    announce('Укажите город и страну для каждой остановки.');
    return;
  }
  const draft = { ...structuredClone(trip), updated: new Date().toISOString() };
  const index = state.drafts.findIndex(item => item.id === draft.id);
  if (index === -1) state.drafts.push(draft);
  else state.drafts[index] = draft;
  state.touched = false;
  if (persist(true)) announce('Черновик сохранён.');
  const count = document.querySelector('#draft-count');
  count.textContent = state.drafts.length;
  count.hidden = false;
}

function handleAction(trigger) {
  const { action, id } = trigger.dataset;
  const index = Number(trigger.dataset.index);
  if (action === 'new') switchTrip(createTrip());
  if (action === 'template') switchTrip(createTrip(templates[index]), 'Пример открыт. Его можно редактировать.');
  if (action === 'save') saveDraft();
  if (action === 'toggle-stop') {
    addOpen = !addOpen;
    render();
    focusField(addOpen ? '#add-stop-form [name="country"]' : '[data-action="toggle-stop"]');
  }
  if (action === 'move-up' || action === 'move-down') {
    const next = index + (action === 'move-up' ? -1 : 1);
    [trip.stops[index], trip.stops[next]] = [trip.stops[next], trip.stops[index]];
    update();
    render();
    focusField(`[data-action="${action}"][data-index="${next}"]:not(:disabled), [data-stop="${next}"][data-stop-key="city"]`);
  }
  if (action === 'remove-stop' || action === 'remove-transit') {
    (action === 'remove-stop' ? trip.stops : trip.transit).splice(index, 1);
    update();
    render();
    focusField(action === 'remove-stop' ? '[data-action="toggle-stop"]' : '#add-transit-form [name="country"]');
  }
  if (action === 'load-draft') {
    const draft = state.drafts.find(item => item.id === id);
    if (draft) {
      const { updated, ...saved } = structuredClone(draft);
      switchTrip(saved, 'Черновик открыт.');
    }
  }
  if (action === 'copy-draft') {
    const draft = state.drafts.find(item => item.id === id);
    if (draft) {
      state.drafts.push({ ...structuredClone(draft), id: crypto.randomUUID(), title: (title(draft) + ' (копия)').slice(0, 100), updated: new Date().toISOString() });
      if (persist(true)) announce('Копия черновика создана.');
      render();
      focusField(`[data-action="copy-draft"][data-id="${id}"]`);
    }
  }
  if (action === 'delete-draft') {
    ask('Удалить черновик?', 'Он исчезнет из списка черновиков и из вариантов сравнения.', 'Удалить', () => {
      state.drafts = state.drafts.filter(item => item.id !== id);
      state.selected = state.selected.map(value => value === 'draft:' + id ? null : value);
      if (persist(true)) announce('Черновик удалён.');
      render();
      focusField('.draft-actions button, .empty-state button');
    });
  }
}

document.addEventListener('click', event => {
  const trigger = event.target.closest('[data-tab], [data-tab-link], [data-jump], [data-action]');
  if (!trigger) return;
  const { tab, tabLink, jump, action } = trigger.dataset;
  if (tab || tabLink || jump) {
    if (jump) event.preventDefault();
    selectTab(tab || tabLink || jump, { scroll: Boolean(jump || tabLink), focus: Boolean(jump || tabLink) });
  }
  if (action) handleAction(trigger);
});

document.querySelector('.tabs').addEventListener('keydown', event => {
  const index = tabs.indexOf(event.target);
  if (index === -1) return;
  const positions = { ArrowLeft: (index + tabs.length - 1) % tabs.length, ArrowRight: (index + 1) % tabs.length, Home: 0, End: tabs.length - 1 };
  if (!Object.hasOwn(positions, event.key)) return;
  event.preventDefault();
  selectTab(tabs[positions[event.key]].dataset.tab, { focus: true });
});

function boundedInt(value, min, max) {
  return Math.min(max, Math.max(min, Math.trunc(Number(value) || 0)));
}

function canonicalCountry(value) {
  return Object.keys(catalogue).find(country => country.toLocaleLowerCase('ru') === value.toLocaleLowerCase('ru')) ?? value;
}

panel.addEventListener('input', event => {
  const element = event.target;
  const { field, cost, stop, stopKey, entry, entryKey: key } = element.dataset;
  if (element.matches('#add-stop-form [name="country"]')) {
    const country = canonicalCountry(element.value.trim());
    panel.querySelector('#city-list').innerHTML = options(Object.hasOwn(catalogue, country) ? catalogue[country] : []);
  }
  if (field) trip[field] = field === 'travelers' ? boundedInt(element.value, 1, 99) : element.value;
  if (cost) trip.costs[cost] = boundedInt(element.value, 0, 999999999);
  if (stop !== undefined) trip.stops[Number(stop)][stopKey] = element.value;
  if (entry !== undefined) {
    const destination = [...new Set([...countries(trip), ...(trip.transit ?? [])])][Number(entry)];
    const lookup = entryKey(destination);
    trip.entries[lookup] = { ...trip.entries[lookup], [key]: element.value };
  }
  if (field || cost || stop !== undefined || entry !== undefined) update();
  if (field || cost || stop !== undefined) refreshSummary();
});

panel.addEventListener('change', event => {
  const element = event.target;
  const { field, cost, stop, stopKey, compare: selection, check } = element.dataset;
  if (field === 'travelers') element.value = trip.travelers;
  if (cost) element.value = trip.costs[cost];
  if (stop !== undefined) {
    const cleaned = element.value.trim();
    element.value = trip.stops[Number(stop)][stopKey] = stopKey === 'country' ? canonicalCountry(cleaned) : cleaned;
    update();
    refreshSummary();
  }
  if (selection !== undefined) {
    state.selected[Number(selection)] = element.value;
    persist();
    render();
    focusField(`[data-compare="${selection}"]`);
  }
  if (check) {
    trip.checks[check] = element.checked;
    update();
    render();
    focusField(`[data-check="${check}"]`);
  }
});

panel.addEventListener('submit', event => {
  event.preventDefault();
  const form = event.target;
  const values = new FormData(form);
  if (form.id === 'passport-form') {
    trip.passport = String(values.get('passport')).trim();
    update();
    render();
    focusField('#passport-form [name="passport"]');
    announce(trip.passport ? 'Показаны записи для паспорта: ' + trip.passport : 'Гражданство очищено.');
    return;
  }
  const country = canonicalCountry(String(values.get('country')).trim());
  if (!country) return;
  if (form.id === 'add-stop-form') {
    const city = String(values.get('city')).trim();
    if (!city) return;
    trip.stops.push({ city, country });
    addOpen = false;
    update();
    render();
    focusField('[data-action="toggle-stop"]');
    announce('Остановка добавлена.');
  }
  if (form.id === 'add-transit-form') {
    trip.transit ??= [];
    if (countries(trip).includes(country) || trip.transit.includes(country)) {
      announce('Эта страна уже в списке проверок.');
      return;
    }
    trip.transit.push(country);
    update();
    render();
    focusField('#add-transit-form [name="country"]');
    announce('Страна транзита добавлена.');
  }
});

for (const node of document.querySelectorAll('[data-icon]')) node.innerHTML = icon(node.dataset.icon);
document.querySelector('#example-cards').innerHTML = templates.map((template, index) => {
  const t = examples[index];
  return `<article class="example-card">
    <div class="example-image"><img src="./assets/${template.image}.webp" alt="${esc(template.alt)}" width="512" height="512" loading="lazy"><span class="example-tag">${template.region}</span></div>
    <div class="example-body">
      <div class="example-meta">${icon('calendar', 15)} ${duration(t)} <span>·</span> ${t.travelers} чел.</div>
      <h3>${template.title}</h3><p>${template.path}</p>
      <div class="example-foot"><span><strong>${rub(total(t))}</strong><small>пример бюджета</small></span><button type="button" class="button text-button" data-action="template" data-index="${index}">Открыть ${icon('arrow', 16)}</button></div>
    </div>
  </article>`;
}).join('');
render();
