/* pendientes.js — v49: «Pendientes del mes».
 * Una lista de cosas por hacer cada mes, con casillas. Al marcar una, la casilla queda marcada con una flecha roja:
 * no se borra ni se tacha. Cada mes nuevo (mes del calendario) la misma lista aparece sin marcar; lo marcado en los
 * meses anteriores queda guardado y se puede consultar con «‹».
 *
 * Se guarda dentro de meta.json (engine.meta.pendientes), así que se guarda y se sincroniza entre dispositivos igual que
 * el resto del libro:
 *   { v: 1,
 *     items: [{ id, t: 'texto', desde: 'AAAA-MM', hasta?: 'AAAA-MM' }],   // un pendiente sale en los meses desde..hasta
 *     marks: { 'AAAA-MM': { <id>: 'fecha ISO en que se marcó' } } }
 * Agregar un pendiente lo pone desde el mes en curso. Quitarlo lo deja de mostrar desde el mes en curso, pero los meses
 * anteriores donde ya estaba lo conservan (con sus marcas); si se agregó este mismo mes, se borra del todo.
 * Las funciones de datos no tocan el DOM (se prueban en Node). */
import { el } from './ui.js';
import { serialToDate } from './format.js';

export const VERSION = 1;
export const MAX_ITEMS = 200;
export const MAX_TEXT = 120;
const MONTHS = ['enero', 'febrero', 'marzo', 'abril', 'mayo', 'junio', 'julio', 'agosto', 'septiembre', 'octubre', 'noviembre', 'diciembre'];
const MON3 = ['ene', 'feb', 'mar', 'abr', 'may', 'jun', 'jul', 'ago', 'sep', 'oct', 'nov', 'dic'];
const MK_RE = /^(\d{4})-(0[1-9]|1[0-2])$/;

/* ------------------------------------------------------------------ meses */
export const isMonthKey = (k) => typeof k === 'string' && MK_RE.test(k);
/** Mes 'AAAA-MM' de una fecha serial (la de ctx.today()). */
export function monthKeyFromSerial(serial) {
  const d = serialToDate(serial);
  return d.getUTCFullYear() + '-' + String(d.getUTCMonth() + 1).padStart(2, '0');
}
export function addMonths(mk, n) {
  const m = MK_RE.exec(mk); if (!m) return mk;
  const i = (+m[1]) * 12 + (+m[2] - 1) + n;
  return Math.floor(i / 12) + '-' + String((i % 12) + 1).padStart(2, '0');
}
/** 'diciembre 2026' */
export function monthLabel(mk) {
  const m = MK_RE.exec(mk); return m ? MONTHS[+m[2] - 1] + ' ' + m[1] : String(mk);
}
/** '2 dic' (o '2 dic 2025' si no es del año dado) para la fecha en que se marcó. */
export function markDateText(iso, year) {
  const d = new Date(iso); if (Number.isNaN(d.getTime())) return '';
  return d.getDate() + ' ' + MON3[d.getMonth()] + (year && d.getFullYear() !== +year ? ' ' + d.getFullYear() : '');
}

/* ------------------------------------------------------------------ datos */
const cleanText = (t) => String(t == null ? '' : t).replace(/\s+/g, ' ').trim().slice(0, MAX_TEXT);
export function newId() { return 'p' + Date.now().toString(36) + Math.random().toString(36).slice(2, 6); }

/** Copia saneada de meta.pendientes (nunca falla: si falta o viene dañada, lista vacía). */
export function readList(meta) {
  const src = meta && meta.pendientes && typeof meta.pendientes === 'object' ? meta.pendientes : {};
  const items = [], seen = new Set();
  for (const it of Array.isArray(src.items) ? src.items : []) {
    if (!it || typeof it !== 'object' || typeof it.id !== 'string' || !it.id || seen.has(it.id)) continue;
    const t = cleanText(it.t); if (!t) continue;
    const x = { id: it.id, t, desde: isMonthKey(it.desde) ? it.desde : '2000-01' };
    if (isMonthKey(it.hasta)) x.hasta = it.hasta;
    seen.add(it.id); items.push(x);
    if (items.length >= MAX_ITEMS) break;
  }
  const marks = {};
  if (src.marks && typeof src.marks === 'object') {
    for (const [mk, row] of Object.entries(src.marks)) {
      if (!isMonthKey(mk) || !row || typeof row !== 'object') continue;
      const r = {};
      for (const [id, at] of Object.entries(row)) if (seen.has(id) && at) r[id] = typeof at === 'string' ? at : new Date().toISOString();
      if (Object.keys(r).length) marks[mk] = r;
    }
  }
  return { v: VERSION, items, marks };
}

/** ¿El pendiente sale en ese mes? */
export const inMonth = (it, mk) => it.desde <= mk && (!it.hasta || mk <= it.hasta);
/** Pendientes de un mes, en el orden de la lista, con su marca: [{id, t, done, at}]. */
export function itemsFor(data, mk) {
  const row = data.marks[mk] || {};
  return data.items.filter((it) => inMonth(it, mk)).map((it) => ({ id: it.id, t: it.t, done: !!row[it.id], at: row[it.id] || null }));
}
/** {total, done, pending} de un mes. */
export function summarize(data, mk) {
  const list = itemsFor(data, mk), done = list.filter((x) => x.done).length;
  return { total: list.length, done, pending: list.length - done };
}
/** Primer mes con algo que mostrar (para no navegar hacia atrás sin fin). */
export function firstMonth(data, current) {
  let m = current;
  for (const it of data.items) if (it.desde < m && it.desde !== '2000-01') m = it.desde;
  for (const k of Object.keys(data.marks)) if (k < m) m = k;
  return m;
}

/* Cambios: cada uno recibe la lista (de readList) y devuelve una NUEVA, o null si no hay nada que cambiar. */
export function setMark(data, mk, id, on, nowIso = new Date().toISOString()) {
  if (!isMonthKey(mk) || !data.items.some((it) => it.id === id && inMonth(it, mk))) return null;
  const has = !!(data.marks[mk] && data.marks[mk][id]);
  if (has === !!on) return null;
  const marks = { ...data.marks, [mk]: { ...(data.marks[mk] || {}) } };
  if (on) marks[mk][id] = nowIso; else delete marks[mk][id];
  if (!Object.keys(marks[mk]).length) delete marks[mk];
  return { ...data, marks };
}
export function addItem(data, text, mk, id = newId()) {
  const t = cleanText(text);
  if (!t || !isMonthKey(mk) || data.items.length >= MAX_ITEMS) return null;
  return { ...data, items: [...data.items, { id, t, desde: mk }] };
}
export function renameItem(data, id, text) {
  const t = cleanText(text);
  const i = data.items.findIndex((it) => it.id === id);
  if (i < 0 || !t || data.items[i].t === t) return null;
  const items = data.items.slice(); items[i] = { ...items[i], t };
  return { ...data, items };
}
/** Quita un pendiente desde el mes `mk`: los meses anteriores donde estaba lo conservan (con sus marcas). */
export function removeItem(data, id, mk) {
  const i = data.items.findIndex((it) => it.id === id);
  if (i < 0 || !isMonthKey(mk)) return null;
  const it = data.items[i];
  const marks = {};
  for (const [k, row] of Object.entries(data.marks)) {
    if (k >= mk && row[id]) { const r = { ...row }; delete r[id]; if (Object.keys(r).length) marks[k] = r; }
    else marks[k] = row;
  }
  const prev = addMonths(mk, -1);
  const keepPast = it.desde <= prev;                 // ya salía en meses anteriores: esos meses lo conservan (marcado o no)
  const items = data.items.slice();
  if (keepPast) items[i] = { ...it, hasta: it.hasta && it.hasta < prev ? it.hasta : prev };
  else items.splice(i, 1);
  if (!keepPast) for (const k of Object.keys(marks)) if (marks[k][id]) { const r = { ...marks[k] }; delete r[id]; if (Object.keys(r).length) marks[k] = r; else delete marks[k]; }
  return { ...data, items, marks };
}
/** Sube (dir −1) o baja (dir +1) un pendiente entre los que salen en el mes `mk`. */
export function moveItem(data, id, dir, mk) {
  const vis = data.items.map((it, i) => ({ it, i })).filter((x) => inMonth(x.it, mk));
  const p = vis.findIndex((x) => x.it.id === id), q = p + (dir < 0 ? -1 : 1);
  if (p < 0 || q < 0 || q >= vis.length) return null;
  const items = data.items.slice();
  const a = vis[p].i, b = vis[q].i;
  [items[a], items[b]] = [items[b], items[a]];
  return { ...data, items };
}

/** Resumen del mes en curso para otras pantallas (Resumen, Hojas). */
export function summaryFor(meta, todaySerial) {
  const mk = monthKeyFromSerial(todaySerial), data = readList(meta);
  return { month: mk, label: monthLabel(mk), ...summarize(data, mk) };
}

/* ------------------------------------------------------------------ pantalla */
const SVGNS = 'http://www.w3.org/2000/svg';
/** Flecha roja que acompaña a la casilla marcada (dibujada, para que se vea igual en el iPhone, el iPad y la laptop). */
function redArrow() {
  const svg = document.createElementNS(SVGNS, 'svg');
  svg.setAttribute('viewBox', '0 0 24 24'); svg.setAttribute('class', 'pd-arrow'); svg.setAttribute('aria-hidden', 'true'); svg.setAttribute('focusable', 'false');
  const p = document.createElementNS(SVGNS, 'path');
  p.setAttribute('d', 'M3 12h15M12 5l7 7-7 7');
  svg.append(p);
  return svg;
}

/**
 * Monta la pantalla en `host`. Devuelve {destroy, refresh}.
 * @param {HTMLElement} host
 * @param {object} ctx  contexto de la app (engine, today, changed, confirm, toast)
 * @param {{month?:string}} [opts]  mes a mostrar (por omisión, el del calendario)
 */
export function mount(host, ctx, opts = {}) {
  const root = el('div', { class: 'screen pd-screen' }); host.append(root);
  const S = { month: isMonthKey(opts.month) ? opts.month : null, editing: false, selfChange: false, current: null, destroyed: false, focusAdd: false };
  const curMonth = () => monthKeyFromSerial(ctx.today());
  const data = () => readList(ctx.engine && ctx.engine.meta);

  /** Guarda la lista nueva en meta.json (se guarda en el dispositivo y se sube a GitHub como cualquier cambio). */
  function commit(next) {
    if (!next) return false;
    const eng = ctx.engine; if (!eng || !eng.meta) return false;
    eng.meta.pendientes = next;
    S.selfChange = true;
    try { ctx.changed(['meta'], 'pendientes'); } finally { S.selfChange = false; }
    return true;
  }

  function render() {
    if (S.destroyed) return;
    const cur = curMonth();
    if (S.current && S.current !== cur && S.month === S.current) S.month = cur;     // la app quedó abierta y empezó otro mes
    S.current = cur;
    const d = data(), first = firstMonth(d, cur);
    if (!S.month || S.month > cur) S.month = cur;
    if (S.month < first) S.month = first;
    const mk = S.month, isCur = mk === cur;
    const list = itemsFor(d, mk), sum = summarize(d, mk);
    if (!isCur) S.editing = false;
    const keepAdd = S.focusAdd; S.focusAdd = false;

    // cabecera: mes, flechas y avance
    const prevBtn = el('button', { type: 'button', class: 'btn ghost pd-nav', 'aria-label': 'Mes anterior', title: 'Mes anterior', disabled: S.month <= first, onclick: () => { S.month = addMonths(S.month, -1); render(); } }, '‹');
    const nextBtn = el('button', { type: 'button', class: 'btn ghost pd-nav', 'aria-label': 'Mes siguiente', title: 'Mes siguiente', disabled: isCur, onclick: () => { S.month = addMonths(S.month, 1); render(); } }, '›');
    const head = el('div', { class: 'pd-head' }, prevBtn,
      el('div', { class: 'pd-title' }, el('h2', { text: monthLabel(S.month).replace(/^./, (c) => c.toUpperCase()) }),
        el('span', { class: 'pd-sub', text: isCur ? 'Este mes' : 'Mes anterior · solo consulta y marcas' })),
      nextBtn);
    const pct = sum.total ? Math.round((sum.done / sum.total) * 100) : 0;
    const progress = sum.total ? el('div', { class: 'pd-prog' },
      el('div', { class: 'pd-bar', role: 'progressbar', 'aria-valuemin': '0', 'aria-valuemax': String(sum.total), 'aria-valuenow': String(sum.done), 'aria-label': 'Pendientes marcados' }, el('i', { style: { width: pct + '%' } })),
      el('span', { class: 'pd-count', text: sum.done === sum.total ? '¡Todo marcado! (' + sum.total + ')' : sum.done + ' de ' + sum.total + ' marcados' })) : null;

    // lista
    const ul = el('ul', { class: 'pd-list' + (S.editing ? ' editing' : '') });
    list.forEach((x, i) => ul.append(S.editing ? editRow(x, i, list.length) : checkRow(x, mk)));
    const empty = !list.length ? el('p', { class: 'pd-empty muted', text: isCur
      ? 'Aún no tienes pendientes. Escribe el primero abajo, por ejemplo «Pagar la luz».'
      : 'No había pendientes en ' + monthLabel(S.month) + '.' }) : null;

    // agregar (solo en el mes en curso)
    let addForm = null;
    if (isCur) {
      const input = el('input', { type: 'text', class: 'pd-add-in', placeholder: 'Nuevo pendiente…', 'aria-label': 'Nuevo pendiente', maxlength: String(MAX_TEXT), enterkeyhint: 'done', autocomplete: 'off' });
      addForm = el('form', { class: 'pd-add', onsubmit: (e) => {
        e.preventDefault();
        const t = input.value;
        if (!cleanText(t)) { input.focus(); return; }
        if (d.items.length >= MAX_ITEMS) { ctx.toast('La lista ya tiene ' + MAX_ITEMS + ' pendientes: quita alguno para agregar otro.', { type: 'warn' }); return; }
        if (commit(addItem(data(), t, cur))) { S.focusAdd = true; render(); }
      } }, input, el('button', { type: 'submit', class: 'btn primary', text: 'Agregar' }));
      if (keepAdd) setTimeout(() => { if (input.isConnected) input.focus(); }, 0);
    }

    const tools = el('div', { class: 'pd-tools' },
      !isCur ? el('button', { type: 'button', class: 'btn', text: 'Volver a ' + monthLabel(cur), onclick: () => { S.month = cur; render(); } }) : null,
      isCur && list.length ? el('button', { type: 'button', class: 'btn ghost', 'aria-pressed': String(S.editing), text: S.editing ? 'Listo' : 'Editar lista', onclick: () => { S.editing = !S.editing; render(); } }) : null);

    const card = el('section', { class: 'card pd-card', 'aria-label': 'Pendientes de ' + monthLabel(S.month) }, head, progress, ul, empty, addForm, tools);
    const note = el('p', { class: 'pd-note muted', text: S.editing
      ? 'Toca un texto para cambiarlo; usa ↑ ↓ para ordenar y 🗑 para quitar. Quitar uno no borra lo que marcaste en meses anteriores.'
      : 'Al marcar un pendiente queda la casilla marcada con la flecha roja. El mes que viene la lista aparece sin marcar; lo de este mes queda guardado (‹ para verlo).' });
    root.replaceChildren(card, note);
  }

  function checkRow(x, mk) {
    const box = el('input', { type: 'checkbox', class: 'pd-cb', checked: x.done, 'aria-describedby': 'pd-t-' + x.id });
    box.addEventListener('change', () => {
      if (!commit(setMark(data(), mk, x.id, box.checked))) { box.checked = x.done; return; }
      render();
    });
    const when = x.done && x.at ? markDateText(x.at, mk.slice(0, 4)) : '';
    return el('li', { class: 'pd-item' + (x.done ? ' done' : ''), 'data-id': x.id },
      el('label', { class: 'pd-row' }, box,
        el('span', { class: 'pd-box', 'aria-hidden': 'true' }),
        redArrow(),
        el('span', { class: 'pd-t', id: 'pd-t-' + x.id, text: x.t }),
        when ? el('span', { class: 'pd-when', text: when, title: 'Marcado el ' + when }) : null));
  }

  function editRow(x, i, n) {
    const input = el('input', { type: 'text', class: 'pd-edit-in', value: x.t, maxlength: String(MAX_TEXT), 'aria-label': 'Texto del pendiente', enterkeyhint: 'done' });
    const save = () => {
      if (!cleanText(input.value)) { input.value = x.t; return; }
      if (commit(renameItem(data(), x.id, input.value))) x.t = cleanText(input.value);
    };
    input.addEventListener('change', save);
    input.addEventListener('keydown', (e) => { if (e.key === 'Enter') { e.preventDefault(); input.blur(); } if (e.key === 'Escape') { input.value = x.t; input.blur(); } });
    const mv = (dir) => { save(); if (commit(moveItem(data(), x.id, dir, S.month))) render(); };
    const del = async () => {
      const ok = await ctx.confirm('¿Quitar «' + x.t + '» de la lista? Desde ' + monthLabel(S.month) + ' ya no saldrá; lo que marcaste en meses anteriores queda guardado.', { ok: 'Quitar', danger: true, title: 'Quitar pendiente' });
      if (!ok) return;
      if (commit(removeItem(data(), x.id, S.month))) { render(); ctx.toast('Pendiente quitado', { type: 'ok' }); }
    };
    return el('li', { class: 'pd-item edit', 'data-id': x.id },
      input,
      el('button', { type: 'button', class: 'btn ghost pd-mini', 'aria-label': 'Subir', title: 'Subir', disabled: i === 0, onclick: () => mv(-1) }, '↑'),
      el('button', { type: 'button', class: 'btn ghost pd-mini', 'aria-label': 'Bajar', title: 'Bajar', disabled: i === n - 1, onclick: () => mv(1) }, '↓'),
      el('button', { type: 'button', class: 'btn ghost pd-mini pd-del', 'aria-label': 'Quitar «' + x.t + '»', title: 'Quitar', onclick: del }, '🗑'));
  }

  // La app quedó abierta de un mes a otro: al volver, la lista del mes nuevo aparece sin marcar.
  const onVis = () => { if (document.visibilityState === 'visible' && S.current && curMonth() !== S.current) render(); };
  document.addEventListener('visibilitychange', onVis);
  render();
  return {
    refresh() { if (!S.selfChange && !S.editing) render(); },
    destroy() { S.destroyed = true; document.removeEventListener('visibilitychange', onVis); },
  };
}
