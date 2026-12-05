/* suggest.js — v52: sugerencias mientras escribes («lo que ya usaste»), como el autocompletar de Excel.
 *
 * Datos (sin DOM, se prueban en Node):
 *   normKey(texto)                          clave sin tildes, mayúsculas ni signos: «Gasolina/Carro» -> «gasolina carro»;
 *                                           el apóstrofo no separa palabras: «Domino's» -> «dominos»
 *   buildHistory(entradas, {recent})        índice de lo usado. entradas = [{ text, ctx }] (o textos) de la MÁS RECIENTE a la más vieja;
 *                                           ctx = contexto opcional de ese uso (p. ej. la categoría de la misma fila).
 *                                           Las escrituras que solo cambian en tildes o mayúsculas son UNA sugerencia, con la escritura más usada.
 *   matchHistory(índice, escrito, {limit, ctx})
 *                                           [texto]: primero los que EMPIEZAN con lo escrito, luego los que tienen una palabra que empieza
 *                                           así y, desde 3 letras, los que lo contienen. Dentro de cada grupo, primero los usados con el
 *                                           mismo contexto y después los más usados y recientes. No repite lo que ya está escrito tal cual.
 *   matchRange(texto, escrito)              [inicio, fin) de lo escrito dentro del texto (para resaltarlo en negrita), o null.
 *   matchMonths(escrito, {from, to, limit}) v53: meses con año para una columna de meses: «n» → [«nov-26», «nov-27»], de `from` (2026)
 *                                           a `to` (el año que viene), en orden. Vale el mes abreviado o completo y sus variantes
 *                                           («sept», «set», «mzo», «myo») y, después, el año: «nov 2», «nov-202». [] si no es un mes.
 *   isMonthYearFormat(nf)                   v53: el formato de número muestra mes y año, sin día ni hora («mmm-yy»).
 *   closestMonth(meses, hoy)                v53: índice del mes («nov-26») más cercano a hoy (si empatan, el anterior); -1 si no hay.
 *
 * Interfaz:
 *   attachSuggest(input, { source(escrito) -> [texto], onPick(texto, how), preselect(textos, escrito) -> índice, label, limit, minWidth, maxWidth })
 *     -> { onKey(e), update(), close(), isOpen(), destroy() }
 *   - La lista se abre al ESCRIBIR (evento input), nunca solo por enfocar el campo.
 *   - preselect (opcional): qué opción sale ya marcada (Enter la usa). Sin él, ninguna: Enter deja lo escrito.
 *   - Es flotante (position: fixed, dentro de <body>): no la recorta ningún contenedor con desplazamiento. Va debajo del campo, o encima
 *     si abajo no cabe (el teclado del celular tapa la mitad de abajo: se mide con visualViewport).
 *   - Tocar o pulsar una sugerencia NO quita el foco del campo (mousedown sin acción por omisión): el teclado sigue abierto.
 *   - Si el campo sale de la vista (se desplazó la hoja o el formulario que lo contiene), la lista se esconde y no toma teclas;
 *     vuelve al regresar el campo. La lista misma se puede desplazar (con el dedo, la rueda o las flechas).
 *   - Teclado: el dueño del campo llama onKey(e) al principio de su propio keydown; devuelve true si la tecla era para la lista
 *     (↑ ↓ eligen, Enter/Tab usan la marcada, Esc cierra). Sin una sugerencia marcada, Enter y Tab siguen haciendo lo de siempre.
 *   - how = 'click' | 'enter' | 'shift-enter' | 'tab' | 'shift-tab'. Sin onPick, se escribe el texto en el campo y se avisa con un
 *     evento input; con Tab, además, el navegador pasa al campo siguiente (o al anterior con Mayús), como sin la lista.
 */

const MARKS = /[̀-ͯ]/g;
const LETTER = /[a-z]/;
const APOS = /['‘’`´ʼ]/g;                                 // apóstrofos: «Domino's» se busca también como «dominos»

/** Clave para comparar: sin tildes, mayúsculas ni apóstrofos, y cualquier otro signo o espacio repetido cuenta como UN espacio. */
export function normKey(t) {
  return String(t ?? '').normalize('NFD').replace(MARKS, '').replace(APOS, '').toLowerCase().replace(/[^a-z0-9]+/g, ' ').trim();
}

const clean = (t) => String(t ?? '').replace(/\s+/g, ' ').trim();

/** Índice de lo usado. entries: de la más reciente a la más vieja. Se ignoran textos sin letras. */
export function buildHistory(entries, { recent = 40 } = {}) {
  const map = new Map();
  let n = 0;
  for (const it of entries || []) {
    const isObj = it !== null && typeof it === 'object';
    const text = clean(isObj ? it.text : it);
    if (!text) continue;
    const key = normKey(text);
    if (!key || !LETTER.test(key)) continue;
    let e = map.get(key);
    if (!e) { e = { key, count: 0, recent: 0, first: n, forms: new Map(), ctx: new Map() }; map.set(key, e); }
    e.count++;
    if (n < recent) e.recent++;
    const f = e.forms.get(text);
    if (f) f.n++; else e.forms.set(text, { n: 1, at: n });
    const c = isObj && it.ctx ? normKey(it.ctx) : '';
    if (c) e.ctx.set(c, (e.ctx.get(c) || 0) + 1);
    n++;
  }
  const items = [];
  for (const e of map.values()) {
    let best = '', bn = -1, ba = Infinity;
    for (const [t, f] of e.forms) if (f.n > bn || (f.n === bn && f.at < ba)) { best = t; bn = f.n; ba = f.at; }      // la escritura más usada; si empatan, la más reciente
    items.push({ key: e.key, text: best, count: e.count, recent: e.recent, first: e.first, ctx: e.ctx });
  }
  return { items, total: n };
}

/** Sugerencias para lo escrito (ver arriba). */
export function matchHistory(hist, typed, { limit = 6, ctx = '' } = {}) {
  if (!hist || !Array.isArray(hist.items)) return [];
  const q = normKey(typed);
  if (!q) return [];
  const raw = clean(typed), cx = ctx ? normKey(ctx) : '', span = Math.max(1, hist.total);
  const out = [];
  for (const e of hist.items) {
    let tier;
    if (e.key.startsWith(q)) tier = 0;
    else if ((' ' + e.key).includes(' ' + q)) tier = 1;                 // una palabra empieza con lo escrito («car» → «Gasolina/Carro»)
    else if (q.length >= 3 && e.key.includes(q)) tier = 2;
    else continue;
    if (e.text === raw) continue;                                       // ya está escrito tal cual: no hace falta sugerirlo
    out.push({ e, tier, same: cx && e.ctx.has(cx) ? 1 : 0, score: 3 * e.recent + 0.35 * e.count + 6 * (1 - e.first / span) });
  }
  out.sort((a, b) => a.tier - b.tier || b.same - a.same || b.score - a.score || (a.e.text < b.e.text ? -1 : a.e.text > b.e.text ? 1 : 0));
  return out.slice(0, Math.max(0, limit)).map((x) => x.e.text);
}

/** [inicio, fin) de lo escrito dentro de `text` (sin importar tildes, mayúsculas ni signos), o null. Prefiere el principio y luego un inicio de palabra. */
export function matchRange(text, typed) {
  const q = normKey(typed);
  const s = String(text ?? '');
  if (!q || !s) return null;
  let norm = '';
  const at = [];                                                        // at[i] = índice en `s` del carácter que dio norm[i]
  for (let i = 0; i < s.length; i++) {
    let n = s[i].normalize('NFD').replace(MARKS, '').replace(APOS, '').toLowerCase().replace(/[^a-z0-9]+/g, ' ');
    if (n === ' ' && (norm === '' || norm[norm.length - 1] === ' ')) continue;      // espacios al inicio o repetidos: uno solo
    for (const ch of n) { norm += ch; at.push(i); }
  }
  let k = norm.startsWith(q) ? 0 : norm.indexOf(' ' + q);
  if (k > 0) k++;
  else if (k !== 0) k = norm.indexOf(q);
  if (k < 0) return null;
  let end = at[k + q.length - 1] + 1;
  while (end < s.length && /^[̀-ͯ]$/.test(s[end])) end++;    // tilde suelta (texto en NFD) del último carácter
  return [at[k], end];
}

/* ===================================================================== v53: meses */
// mes abreviado (como se ve en la hoja), completo y las variantes que también entiende la hoja al teclear (format.js)
const MONTHS = [['ene', 'enero'], ['feb', 'febrero'], ['mar', 'marzo', 'mzo'], ['abr', 'abril'], ['may', 'mayo', 'myo'], ['jun', 'junio'],
  ['jul', 'julio'], ['ago', 'agosto'], ['sep', 'septiembre', 'setiembre'], ['oct', 'octubre'], ['nov', 'noviembre'], ['dic', 'diciembre']];
export const MONTHS_FROM = 2026;                                        // la lista de meses empieza en ene-26

/** Meses con año para lo escrito (ver arriba). */
export function matchMonths(typed, { from = MONTHS_FROM, to = new Date().getFullYear() + 1, limit = 24 } = {}) {
  const t = String(typed ?? '').normalize('NFD').replace(MARKS, '').toLowerCase().trim();
  const m = /^([a-z]+)\.?\s*(?:[-\/]\s*)?(\d{0,4})$/.exec(t);          // letras del mes y, si ya se escribió, el principio del año
  if (!m) return [];
  const L = m[1], D = m[2];
  const hit = [];
  MONTHS.forEach((names, i) => { if (names.some((n) => n.startsWith(L))) hit.push(i); });
  if (!hit.length) return [];
  const out = [];
  for (let y = from; y <= to; y++) {
    const yy = String(y).slice(-2), yyyy = String(y);
    if (D && !yy.startsWith(D) && !yyyy.startsWith(D)) continue;
    for (const i of hit) out.push(MONTHS[i][0] + '-' + yy);
  }
  return out.slice(0, Math.max(0, limit));
}

/** Índice del mes («nov-26») de `labels` más cercano a `today`; si dos quedan a la misma distancia, el anterior. -1 si ninguno es un mes. */
export function closestMonth(labels, today = new Date()) {
  const now = today.getFullYear() * 12 + today.getMonth();
  let best = -1, bd = Infinity;
  (labels || []).forEach((t, i) => {
    const m = /^([a-z]{3})-(\d{2})$/.exec(String(t));
    const mi = m ? MONTHS.findIndex((n) => n[0] === m[1]) : -1;
    if (mi < 0) return;
    const v = (2000 + Number(m[2])) * 12 + mi, d = Math.abs(v - now) + (v > now ? 0.5 : 0);
    if (d < bd) { bd = d; best = i; }
  });
  return best;
}

/** El formato muestra mes y año, sin día ni hora: «mmm-yy», «[$-C0A]mmm\-yy;@», «mmmm yyyy», «mm/yyyy». */
export function isMonthYearFormat(nf) {
  const t = String(nf || '').replace(/"[^"]*"/g, '').replace(/\[[^\]]*\]/g, '').replace(/\\./g, '').replace(/;.*$/, '');
  return /m/i.test(t) && /y/i.test(t) && !/[dhs]/i.test(t);
}

/* ===================================================================== interfaz */
let SEQ = 0;

export function attachSuggest(input, opts = {}) {
  const o = Object.assign({ source: () => [], onPick: null, preselect: null, obstruct: null, label: 'Sugerencias: lo que ya usaste', limit: 6, minWidth: 180, maxWidth: 480 }, opts);
  const id = 'sg-' + (++SEQ);
  const list = document.createElement('ul');
  list.className = 'sg-list'; list.id = id; list.hidden = true;
  list.setAttribute('role', 'listbox'); list.setAttribute('aria-label', o.label);
  let items = [], active = -1, open = false, dead = false, quiet = false, raf = 0, blurT = 0, typed = '';
  let off = false, clips = null;                                        // off: escondida porque el campo no se ve; clips: contenedores que lo recortan
  let shieldBox = null, shieldT = 0, lastPT = '';                       // v54: tras elegir con clic, el resto del doble clic no cae en lo de debajo

  input.setAttribute('role', 'combobox');
  input.setAttribute('aria-autocomplete', 'list');
  input.setAttribute('aria-expanded', 'false');
  input.setAttribute('aria-controls', id);

  const onInput = () => update();
  const onBlur = () => { clearTimeout(blurT); blurT = setTimeout(close, 150); };   // margen por si el navegador quita el foco antes del clic
  const onFocus = () => clearTimeout(blurT);
  input.addEventListener('input', onInput);
  input.addEventListener('blur', onBlur);
  input.addEventListener('focus', onFocus);
  list.addEventListener('mousedown', (e) => e.preventDefault());       // el campo no pierde el foco (ni el teclado del celular)
  list.addEventListener('pointerdown', (e) => { lastPT = e.pointerType || ''; });
  list.addEventListener('click', (e) => {
    const li = e.target && e.target.closest ? e.target.closest('.sg-opt') : null;
    if (!li || !list.contains(li)) return;
    e.preventDefault();
    if (off) return;                                                    // escondida (el campo no se ve): no escribe nada
    pick(Number(li.dataset.i), 'click');
    // el 2.º clic de un doble clic cae en el mismo punto; el 2.º toque de un doble toque, cerca (con el dedo se apunta peor)
    if (e.clientX || e.clientY) shield(e.clientX, e.clientY, (e.pointerType || lastPT) === 'mouse' ? 8 : 32);
  });

  const onWin = (e) => { if (!e || e.target !== list) schedule(); };    // el desplazamiento de la lista misma no la recoloca (volvía arriba)
  const onFocusIn = (e) => { if (e.target !== input && !list.contains(e.target)) close(); };
  function listen(on) {
    const f = on ? 'addEventListener' : 'removeEventListener', vv = window.visualViewport;
    window[f]('resize', onWin);
    document[f]('scroll', onWin, true);                                // cualquier contenedor que se desplace (captura)
    document[f]('focusin', onFocusIn);
    if (vv) { vv[f]('resize', onWin); vv[f]('scroll', onWin); }
  }

  /**
   * v54: al elegir con un clic (o un toque) la lista se cierra enseguida; el 2.º clic de un doble clic caía en la celda que estaba debajo
   * (y la abría: lo siguiente que se escribía cambiaba otra fila). Durante medio segundo, los clics y toques que caen CERCA del punto
   * elegido (a 12 px con el ratón, a 36 px con el dedo) no llegan a nada. Un clic o toque a propósito en otro lugar sí llega, y el
   * gesto que empieza lejos termina el escudo: si no, su soltar no llegaba (un arrastre de rellenar quedaba pegado).
   */
  const SHIELD_EV = ['pointerdown', 'pointerup', 'mousedown', 'mouseup', 'click', 'dblclick', 'touchstart', 'touchend', 'contextmenu'];
  const PRESS = { pointerdown: 1, mousedown: 1, touchstart: 1 };
  function onShield(e) {
    const B = shieldBox;
    if (!B) return;
    const t = e.changedTouches && e.changedTouches.length ? e.changedTouches[0] : e;
    if (Math.abs(t.clientX - B.x) <= B.r && Math.abs(t.clientY - B.y) <= B.r) {
      if (e.cancelable) e.preventDefault();
      e.stopImmediatePropagation();
    } else if (PRESS[e.type]) unshield();
  }
  function shield(x, y, r) {
    unshield();
    shieldBox = { x, y, r: r + 4 };
    for (const ev of SHIELD_EV) document.addEventListener(ev, onShield, { capture: true, passive: false });
    shieldT = setTimeout(unshield, 500);
  }
  function unshield() {
    clearTimeout(shieldT); shieldT = 0;
    if (!shieldBox) return;
    shieldBox = null;
    for (const ev of SHIELD_EV) document.removeEventListener(ev, onShield, { capture: true });
  }

  function render() {
    const kids = items.map((t, i) => {
      const li = document.createElement('li');
      li.className = 'sg-opt'; li.id = id + '-' + i; li.dataset.i = String(i);
      li.setAttribute('role', 'option'); li.setAttribute('aria-selected', 'false');
      const r = matchRange(t, typed);
      if (r && r[1] > r[0]) {
        const b = document.createElement('b'); b.textContent = t.slice(r[0], r[1]);
        li.append(t.slice(0, r[0]), b, t.slice(r[1]));
      } else li.textContent = t;
      return li;
    });
    list.replaceChildren(...kids);
  }
  function setActive(i) {
    active = i;
    const kids = list.children;
    for (let k = 0; k < kids.length; k++) kids[k].setAttribute('aria-selected', k === i ? 'true' : 'false');
    if (i >= 0 && kids[i]) {
      if (!off) input.setAttribute('aria-activedescendant', kids[i].id);  // escondida: no se anuncia una opción que no se ve
      const li = kids[i];
      if (i === 0) list.scrollTop = 0;                                  // la primera y la última, con el margen de la lista
      else if (i === kids.length - 1) list.scrollTop = list.scrollHeight;
      else if (li.offsetTop < list.scrollTop) list.scrollTop = li.offsetTop;
      else if (li.offsetTop + li.offsetHeight > list.scrollTop + list.clientHeight) list.scrollTop = li.offsetTop + li.offsetHeight - list.clientHeight;
    } else input.removeAttribute('aria-activedescendant');
  }
  function schedule() { if (!open || raf) return; raf = requestAnimationFrame(() => { raf = 0; place(); }); }
  /** Contenedores que recortan al campo (la hoja, el formulario: overflow distinto de visible). Se buscan una vez por apertura. */
  function clippers() {
    if (clips) return clips;
    clips = [];
    for (let p = input.parentElement; p && p !== document.body && p !== document.documentElement; p = p.parentElement) {
      const cs = getComputedStyle(p);
      if (cs.overflowX !== 'visible' || cs.overflowY !== 'visible') clips.push(p);
    }
    return clips;
  }
  /** Debajo del campo o encima si abajo no cabe; siempre dentro de lo que se ve (visualViewport: sin el teclado del celular). */
  function place() {
    if (!open) return;
    if (!input.isConnected) { close(); return; }
    const r = input.getBoundingClientRect(), vv = window.visualViewport;
    const top = vv ? vv.offsetTop : 0, h = vv ? vv.height : window.innerHeight;
    const left0 = vv ? vv.offsetLeft : 0, w = vv ? vv.width : window.innerWidth;
    const bottom = top + h, gap = 4, margin = 8;
    // parte del campo que se ve: dentro de la pantalla y de cada contenedor que lo recorta
    let vt = Math.max(r.top, top), vb = Math.min(r.bottom, bottom), vl = Math.max(r.left, left0), vr = Math.min(r.right, left0 + w);
    for (const p of clippers()) {
      const q = p.getBoundingClientRect(), t0 = q.top + p.clientTop, l0 = q.left + p.clientLeft;
      vt = Math.max(vt, t0); vb = Math.min(vb, t0 + p.clientHeight); vl = Math.max(vl, l0); vr = Math.min(vr, l0 + p.clientWidth);
    }
    // v54: lo que tapa sin recortar (la barra fija de Guardar del formulario): tapa el campo por arriba o por abajo, y la lista no va encima
    let limT = top, limB = bottom;
    if (o.obstruct) {
      let obs = [];
      try { obs = o.obstruct() || []; } catch (e) { console.warn('[sugerencias]', e); }
      for (const n of obs) {
        if (!n || !n.isConnected || !n.getBoundingClientRect) continue;
        const q = n.getBoundingClientRect();
        if (q.width === 0 || q.height === 0 || q.right <= r.left || q.left >= r.right) continue;
        if (q.bottom > vt && q.top < vb) { if (q.top <= vt) vt = Math.max(vt, q.bottom); else vb = Math.min(vb, q.top); }
        if (q.top > r.top) limB = Math.min(limB, q.top); else if (q.bottom < r.bottom) limT = Math.max(limT, q.bottom);
      }
    }
    // escondida si el campo no se ve o casi no se ve (arriba/abajo o a los lados: la hoja se desplazó en cualquier sentido)
    // (de alto, la mitad del campo, hasta 24 px: en un campo de formulario la línea escrita va al medio; la celda de la hoja pide 11 px)
    setOff(r.width === 0 || vr - vl < Math.min(r.width / 2, 24) || vb - vt < Math.min(r.height / 2, 24));
    if (off) return;                                                    // la lista no queda suelta encima de otra cosa
    let width = Math.max(r.width, o.minWidth);
    width = Math.max(120, Math.min(width, o.maxWidth, w - 2 * margin));
    const xmax = left0 + w - margin - width;
    let x = Math.min(r.left, xmax);
    x = Math.max(x, Math.min(vl, xmax));                                // v54: no empieza a la izquierda de lo que se ve del campo (encabezados, menú)
    x = Math.max(x, left0 + margin);
    list.style.left = Math.round(x) + 'px'; list.style.width = Math.round(width) + 'px';
    const natural = list.scrollHeight + (list.offsetHeight - list.clientHeight);     // alto completo sin quitar el tope (así no vuelve arriba)
    const below = Math.min(bottom, limB) - r.bottom - gap - margin, above = r.top - Math.max(top, limT) - gap - margin;
    const down = below >= natural || below >= above;
    const room = Math.max(down ? below : above, 56);
    let hgt = Math.min(natural, room);
    // v54: lo que tapa (la barra de Guardar) no lo pisa ni con el alto mínimo: se acorta hasta su borde, y si ahí no cabe ni una opción, se esconde
    const wall = down ? (limB < bottom ? limB - r.bottom - gap : Infinity) : (limT > top ? r.top - gap - limT : Infinity);
    if (hgt > wall) { if (wall < 36) { setOff(true); return; } hgt = wall; }
    list.style.maxHeight = Math.floor(hgt) + 'px';
    list.style.top = Math.round(down ? r.bottom + gap : r.top - gap - hgt) + 'px';
    list.classList.toggle('sg-up', !down);
  }
  /** v54: escondida (el campo no se ve) = cerrada para los lectores de pantalla; al volver a verse, vuelve con la opción marcada. */
  function setOff(v) {
    off = v;
    list.style.visibility = v ? 'hidden' : '';
    input.setAttribute('aria-expanded', v ? 'false' : 'true');
    const li = !v && active >= 0 ? list.children[active] : null;
    if (li) input.setAttribute('aria-activedescendant', li.id); else input.removeAttribute('aria-activedescendant');
  }
  function show() {
    if (!list.isConnected) document.body.append(list);
    list.hidden = false;
    if (!open) { open = true; listen(true); }
    input.setAttribute('aria-expanded', 'true');
    place();
  }
  function close() {
    clearTimeout(blurT);
    if (raf) { cancelAnimationFrame(raf); raf = 0; }
    if (open) listen(false);
    open = false; active = -1; items = []; off = false; clips = null;
    list.hidden = true; list.style.maxHeight = ''; list.style.visibility = '';   // v54: el tope de la vez anterior no cuenta al medir la próxima
    input.setAttribute('aria-expanded', 'false');
    input.removeAttribute('aria-activedescendant');
  }
  function update() {
    if (dead || quiet) return;
    if (!input.isConnected || document.activeElement !== input) { close(); return; }
    typed = input.value;
    let res = [];
    try { res = o.source(typed) || []; } catch (e) { console.warn('[sugerencias]', e); }
    res = res.filter((t) => typeof t === 'string' && t).slice(0, o.limit);
    if (!res.length) { close(); return; }
    items = res; active = -1; input.removeAttribute('aria-activedescendant');      // lo marcado antes ya no vale
    list.style.maxHeight = '';                                          // v54: resultados nuevos: se miden sin el tope anterior (si no, pueden quedar lejos del campo)
    render(); show();
    list.scrollTop = 0;                                                 // resultados nuevos: desde el primero (ya visible: escondida no se puede)
    if (o.preselect) {                                                  // v53: p. ej. el mes más cercano a hoy ya marcado
      let i = -1;
      try { i = o.preselect(items.slice(), typed); } catch (e) { console.warn('[sugerencias]', e); }
      if (Number.isInteger(i) && i >= 0 && i < items.length) setActive(i);
    }
  }
  function pick(i, how) {
    const t = items[i];
    if (t == null) return;
    close();
    quiet = true;                                                       // lo que se escriba ahora no vuelve a abrir la lista
    try {
      if (o.onPick) o.onPick(t, how);
      else {
        input.value = t;
        try { input.setSelectionRange(t.length, t.length); } catch (e) { /* tipos sin selección */ }
        input.dispatchEvent(new Event('input', { bubbles: true }));
      }
    } finally { quiet = false; }
  }
  function onKey(e) {
    if (dead || !open || off || e.isComposing || e.keyCode === 229) return false;      // escondida (el campo no se ve): las teclas siguen su camino
    const k = e.key;
    if (k === 'ArrowDown') { e.preventDefault(); setActive(active + 1 >= items.length ? 0 : active + 1); return true; }
    if (k === 'ArrowUp') { e.preventDefault(); setActive(active <= 0 ? items.length - 1 : active - 1); return true; }
    if (k === 'Escape') { e.preventDefault(); close(); return true; }
    if ((k === 'Enter' || k === 'Tab') && active >= 0) {
      const how = k === 'Enter' ? (e.shiftKey ? 'shift-enter' : 'enter') : (e.shiftKey ? 'shift-tab' : 'tab');
      if (k === 'Enter' || o.onPick) e.preventDefault();               // sin onPick, Tab escribe la elegida y el navegador pasa al campo siguiente
      pick(active, how);
      return true;
    }
    if (k === 'Enter' || k === 'Tab' || k === 'ArrowLeft' || k === 'ArrowRight' || k === 'PageUp' || k === 'PageDown') close();
    return false;
  }
  function destroy() {
    if (dead) return;
    close(); unshield(); dead = true;
    input.removeEventListener('input', onInput);
    input.removeEventListener('blur', onBlur);
    input.removeEventListener('focus', onFocus);
    for (const a of ['role', 'aria-autocomplete', 'aria-expanded', 'aria-controls', 'aria-activedescendant']) input.removeAttribute(a);
    list.remove();
  }
  return { onKey, update, close, destroy, isOpen: () => open, get items() { return items.slice(); }, list };
}
