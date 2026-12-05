/* grid.js — cuadrícula tipo hoja de cálculo (virtualizada) para FlujoWeb.
 *
 *   const grid = new SheetGrid(rootEl, engine, { onChange({sid,changes}), onSelect(sel), onFind() , readOnly });
 *   grid.open('s02', { end: true });      // abre la hoja; end:true salta al último dato
 *   grid.refresh();                        // repintar tras cambios externos en el motor
 *
 * Teclado: flechas, Shift+flechas, Ctrl+flechas, Tab/Enter, Inicio/Fin, RePág/AvPág, F2, Supr, Ctrl+C/X/V/Z/Y/D/R/A/F.
 * Ratón: clic/arrastre, doble clic = editar, asa de relleno (cuadrito azul) arrastrando hacia abajo/derecha, borde de encabezado = ancho.
 * Táctil: tocar = seleccionar, tocar de nuevo = editar, arrastrar el circulito azul de la esquina = seleccionar un rango (abajo se ven
 *   su suma, promedio y cuenta); para copiar hacia abajo está «Rellenar ↓». Barra de herramientas con deshacer, copiar, cortar, pegar, zoom, ir al final.
 * Cortar y pegar (Ctrl+X, «Cortar») MUEVE como Excel (v45): las fórmulas movidas no cambian sus referencias; copiar y pegar sí las desplaza.
 * Formato: negrita, color de letra, relleno y bordes (raya abajo, raya arriba, arriba y abajo, todos, contorno, sin bordes); se deshace con Ctrl+Z.
 */
import { cellKey as K, colLetter, addrToA1, a1ToAddr, sheetRef } from './engine.js';
import { fmtCell, styleCss, editText, parseInput, isDateFormat } from './format.js';
import { toSpanish } from './formula-es.js';

/* v52: al escribir texto en una celda sale una lista con lo que ya se usó en esa columna (como el autocompletar de Excel).
 * Se carga aparte: si suggest.js no llegara a cargar, la hoja funciona igual, sin la lista. */
let SG = null;
const SG_READY = import('./suggest.js').then((m) => { SG = m; return m; }).catch((e) => { console.warn('[sugerencias] no disponibles', e && e.message); return null; });

/* v40: lo copiado dentro de la app vive aquí, no en cada cuadrícula: al cambiar de hoja y pegar se pegan las FÓRMULAS (como Excel), no valores fijos. */
let CLIP = null;
const clipNorm = (t) => String(t == null ? '' : t).replace(/\r\n?/g, '\n').replace(/\n+$/, '');

/** ¿Pantalla táctil como puntero principal (celular, tableta)? Ahí el asa de la esquina selecciona en vez de rellenar. */
const COARSE = () => { try { return !!(window.matchMedia && window.matchMedia('(pointer: coarse)').matches); } catch (e) { return false; } };

/* Colores de las celdas que usa la fórmula que se está editando (como Excel: cada referencia con su color). */
const REF_COLORS = ['#1c7ed6', '#e8590c', '#7048e8', '#2f9e44', '#d6336c', '#0c8599', '#f59f00', '#5c940d'];
/** Referencias de una fórmula que apuntan a ESTA hoja: [{ text, r0, c0, r1, c1 }]. Ignora textos entre comillas, nombres de
 *  función (LOG10( …) y referencias a otras hojas ('Otra hoja'!A1). */
/** v40: la misma fórmula `dr` filas más abajo: solo cambian las filas relativas (respeta $, textos entre comillas, nombres de hoja y de función). */
export function shiftRows(f, dr) {
  return String(f).replace(/("(?:[^"]|"")*")|('(?:[^']|'')*')|(\$?[A-Za-z]{1,3})(\$?)(\d{1,7})(?![\w(!.])/g, (m, str, q, col, abs, row, off, all) => {
    if (str || q) return m;
    const prev = off > 0 ? all[off - 1] : '';
    if (/[A-Za-z0-9_.$]/.test(prev) || abs) return m;
    const n = Number(row) + dr;
    return n >= 1 ? col + n : m;
  });
}
export function formulaRefs(text, sheetName) {
  if (!text || !'=+-'.includes(text[0])) return [];
  const t = text.replace(/"(?:[^"]|"")*"?/g, (m) => ' '.repeat(m.length));
  const re = /(?:('(?:[^']|'')+'|[A-Za-z_À-ɏ][\w.À-ɏ]*)!)?(\$?[A-Za-z]{1,3}\$?\d{1,7})(?::(\$?[A-Za-z]{1,3}\$?\d{1,7}))?/g;
  const me = String(sheetName || '').trim().toLowerCase(), out = [];
  let m;
  while ((m = re.exec(t))) {
    const prev = m.index > 0 ? t[m.index - 1] : '';
    const next = t[m.index + m[0].length] || '';
    if (/[\w.$:!'À-ɏ]/.test(prev) || /[\w(!À-ɏ]/.test(next)) continue;
    if (m[1]) { const sh = (m[1][0] === "'" ? m[1].slice(1, -1).replace(/''/g, "'") : m[1]).trim().toLowerCase(); if (sh !== me) continue; }
    const a = a1ToAddr(m[2]), b = m[3] ? a1ToAddr(m[3]) : a;
    if (!a || !b) continue;
    out.push({ text: (m[2] + (m[3] ? ':' + m[3] : '')).replace(/\$/g, '').toUpperCase(), r0: Math.min(a.r, b.r), c0: Math.min(a.c, b.c), r1: Math.max(a.r, b.r), c1: Math.max(a.c, b.c) });
  }
  return out;
}

const ROW_H = 22, DEF_W = 64, ROWHDR_W = 46, COLHDR_H = 22, MAX_OVERFLOW = 700;
const EMPTY = {};

export class SheetGrid {
  constructor(root, eng, opts = {}) {
    this.root = root; this.eng = eng;
    this.opts = Object.assign({ toolbar: true, readOnly: false, onChange() { }, onSelect() { }, onFind: null, onToast: null }, opts);
    this.sid = null; this.sh = null; this.zoom = 1;
    this.nodes = new Map();
    this.anchor = { r: 0, c: 0 }; this.focus = { r: 0, c: 0 };
    this.edit = null; this.barEditing = false; this.drag = null;
    this._raf = 0; this._listeners = [];
    this._mctx = document.createElement('canvas').getContext('2d');
    this._build();
  }

  /* ------------------------------------------------------------------ DOM */
  _build() {
    const r = this.root;
    r.classList.add('fxg');
    r.style.setProperty('--rh', ROWHDR_W + 'px'); r.style.setProperty('--ch', COLHDR_H + 'px');
    r.innerHTML = `
      ${this.opts.toolbar ? `<div class="fxg-tools" role="toolbar" aria-label="Herramientas de la hoja">
        <button data-act="undo" title="Deshacer (Ctrl+Z)" aria-label="Deshacer">↶<span class="fxg-lbl"> Deshacer</span></button>
        <button data-act="redo" title="Rehacer (Ctrl+Y)" aria-label="Rehacer">↷<span class="fxg-lbl"> Rehacer</span></button>
        <button data-act="copy" title="Copiar (Ctrl+C)">Copiar</button>
        <button data-act="cut" title="Cortar (Ctrl+X): para MOVER celdas; las fórmulas no cambian sus referencias, como en Excel">Cortar</button>
        <button data-act="paste" title="Pegar (Ctrl+V)">Pegar</button>
        <button data-act="fill" title="Rellenar hacia abajo (Ctrl+D)">Rellenar ↓</button>
        <button data-act="clear" title="Borrar contenido (Supr)">Borrar</button>
        <button data-act="bold" class="fxg-fmt" title="Negrita (Ctrl+B)"><b>N</b></button>
        <button data-act="fc" class="fxg-fmt" title="Color de letra"><span class="fxg-fc">A</span> ▾</button>
        <button data-act="bg" class="fxg-fmt" title="Color de relleno"><span class="fxg-bg"></span> ▾</button>
        <button data-act="bd" class="fxg-fmt" title="Bordes: raya abajo, raya arriba, contorno…" aria-label="Bordes" aria-haspopup="menu"><span class="fxg-bdi" aria-hidden="true"></span> ▾</button>
        <button data-act="nf" class="fxg-fmt" title="Formato de número: $ con o sin centavos, %, fecha…" aria-label="Formato de número" aria-haspopup="menu">123 ▾</button>
        <button data-act="unfmt" class="fxg-fmt" title="Quitar negrita y colores de lo seleccionado">Sin color</button>
        <button data-act="end" title="Ir al último dato">Ir al final ⇲</button>
        <button data-act="find" title="Buscar (Ctrl+F)">Buscar</button>
        <span class="fxg-sp"></span>
        <button data-act="zout" title="Reducir">−</button><span class="fxg-zv">100%</span><button data-act="zin" title="Ampliar">+</button>
      </div>` : ''}
      <div class="fxg-bar">
        <input class="fxg-name" aria-label="Celda" spellcheck="false" autocomplete="off">
        <span class="fxg-fx" aria-hidden="true">fx</span>
        <input class="fxg-formula" aria-label="Contenido de la celda" spellcheck="false" autocomplete="off" autocapitalize="off">
        ${this.opts.toolbar ? '<button class="fxg-more" type="button" aria-label="Más herramientas" title="Más herramientas">⋯</button>' : ''}
      </div>
      <div class="fxg-body">
        <div class="fxg-corner"></div>
        <div class="fxg-colhdr"><div class="fxg-colhdr-in"></div></div>
        <div class="fxg-rowhdr"><div class="fxg-rowhdr-in"></div></div>
        <div class="fxg-scroll" tabindex="-1"><div class="fxg-sizer"><div class="fxg-layer"></div></div></div>
        <textarea class="fxg-kb" aria-label="Entrada de teclado de la hoja" inputmode="none" autocomplete="off" autocapitalize="off" spellcheck="false" rows="1"></textarea>
      </div>
      <div class="fxg-status"><span class="fxg-st-l"></span><span class="fxg-st-r"></span></div>`;
    const q = (s) => r.querySelector(s);
    this.tools = q('.fxg-tools'); this.nameBox = q('.fxg-name'); this.bar = q('.fxg-formula');
    this.body = q('.fxg-body'); this.colHdr = q('.fxg-colhdr'); this.colHdrIn = q('.fxg-colhdr-in');
    this.rowHdr = q('.fxg-rowhdr'); this.rowHdrIn = q('.fxg-rowhdr-in');
    this.scroll = q('.fxg-scroll'); this.sizer = q('.fxg-sizer'); this.layer = q('.fxg-layer');
    this.kb = q('.fxg-kb'); this.stL = q('.fxg-st-l'); this.stR = q('.fxg-st-r'); this.zv = q('.fxg-zv');

    const mk = (cls) => { const d = document.createElement('div'); d.className = cls; return d; };
    this.selEl = mk('fxg-sel'); this.actEl = mk('fxg-act'); this.handle = mk('fxg-handle'); this.clipEl = mk('fxg-clipbox'); this.fillEl = mk('fxg-fillbox'); this.pointEl = mk('fxg-pointbox'); this._point = null; this._refBoxes = [];
    this.ed = document.createElement('input'); this.ed.className = 'fxg-ed'; this.ed.spellcheck = false; this.ed.autocomplete = 'off'; this.ed.setAttribute('autocapitalize', 'off');
    this.layer.append(this.selEl, this.clipEl, this.fillEl, this.pointEl, this.actEl, this.handle, this.ed);

    const on = (t, ev, fn, o) => { t.addEventListener(ev, fn, o); this._listeners.push([t, ev, fn, o]); };
    on(this.scroll, 'scroll', () => this._schedulePaint());
    this._ro = new ResizeObserver(() => this._schedulePaint()); this._ro.observe(this.scroll);
    on(this.scroll, 'pointerdown', (e) => this._onPointerDown(e));
    on(this.scroll, 'dblclick', (e) => this._onDblClick(e));
    on(this.handle, 'pointerdown', (e) => this._onHandleDown(e));
    on(window, 'pointermove', (e) => this._onPointerMove(e));
    on(window, 'pointerup', (e) => this._onPointerUp(e));
    on(window, 'pointercancel', () => this._onPointerCancel());
    on(this.colHdr, 'pointerdown', (e) => this._onColHdrDown(e));
    on(this.rowHdr, 'pointerdown', (e) => this._onRowHdrDown(e));
    on(this.kb, 'keydown', (e) => this._onKey(e));
    // texto que llega sin keydown útil (teclados móviles "Unidentified", IME, dictado): inicia la edición con ese texto
    on(this.kb, 'input', () => { const v = this.kb.value; this.kb.value = ''; if (v && !this.edit && !this.opts.readOnly) this._beginEdit('enter', v); });
    on(this.kb, 'copy', (e) => this._onCopy(e, false));
    on(this.kb, 'cut', (e) => { if (this.xdraft) { e.preventDefault(); this._toast('Primero termina la fórmula: «Listo» la guarda y «Cancelar» la deja como estaba.'); return; } this._onCopy(e, true); });
    on(this.kb, 'paste', (e) => {
      e.preventDefault();
      const t = e.clipboardData.getData('text/plain');
      if (this.xdraft) {                                    // v38: con una fórmula de otra hoja, lo pegado va a la fórmula, no a las celdas de esta hoja
        try { this.bar.focus({ preventScroll: true }); const n = this.bar.value.length; this.bar.setSelectionRange(n, n); } catch (err) { /* */ }
        this.bar.value += t.replace(/[\r\n]+/g, ' ').trim(); this.bar.dispatchEvent(new Event('input'));
        return;
      }
      this._paste(t);
    });
    on(this.ed, 'keydown', (e) => this._onEdKey(e));
    // v37: no se guarda a medias si el dedo está señalando una celda para la fórmula o si la fórmula sigue en otra hoja
    on(this.ed, 'blur', (e) => {
      if (!this.edit || this._held || (this._touch && this._touch.point === this.ed)) return;
      if (this._keepFor(e.relatedTarget)) return;            // v38: el foco pasó a la lista de hojas con una fórmula a medias
      this._commitEdit(null);
    });
    on(this.ed, 'input', () => { this._pointReset(); if (this.edit && !this.barEditing) this.bar.value = this.ed.value; this._paintRefs(this.ed.value); });
    on(this.bar, 'focus', () => {
      this.barEditing = true;
      if (this._barResume) this._barResume = false; else this.barDirty = false;      // v38: vuelve a una fórmula retenida: sigue «modificada»
      if (!this.opts.readOnly) this._paintRefs(this.bar.value);
    });
    on(this.bar, 'input', () => { this._pointReset(); this.barDirty = true; this._paintRefs(this.bar.value); });
    on(this.bar, 'keydown', (e) => {
      if (this.xdraft) {                                    // v37: fórmula de otra hoja: Enter la guarda allá, Esc la deja como estaba
        if (e.key === 'Enter') { e.preventDefault(); this._draftDone(); }
        else if (e.key === 'Escape') { e.preventDefault(); this._draftCancel(); }
        return;
      }
      if (this._sgBar && this._sgBar.onKey(e)) return;      // v52: teclas para la lista de sugerencias abierta
      if (e.key === 'Enter' || e.key === 'Escape') this._sgClose();
      if (e.key === 'Enter') { e.preventDefault(); if (!this.barDirty && this._isTextFormulaAt(this.anchor.r, this.anchor.c)) this.barDirty = true; this._commitBar(); this._focusKb(); this._move(e.shiftKey ? -1 : 1, 0); }
      else if (e.key === 'Escape') { e.preventDefault(); this.barDirty = false; this.bar.blur(); this._focusKb(); this._updateBar(); }
    });
    on(this.bar, 'blur', (e) => {
      if (this.xdraft || this._held || (this._touch && this._touch.point === this.bar)) return;      // v37: la fórmula sigue abierta
      if (this._keepFor(e.relatedTarget)) return;            // v38
      this._commitBar(); this.barEditing = false; this._updateBar(); if (!this.edit) this._paintRefs('');
    });
    on(this.nameBox, 'keydown', (e) => { if (e.key === 'Enter') { e.preventDefault(); this.goTo(this.nameBox.value); this._focusKb(); } else if (e.key === 'Escape') { this._updateName(); this._focusKb(); } });
    on(this.nameBox, 'focus', () => this.nameBox.select());
    if (this.tools) on(this.tools, 'click', (e) => { const b = e.target.closest('button[data-act]'); if (b) this._tool(b.dataset.act); });
    const more = q('.fxg-more'); if (more) on(more, 'click', () => r.classList.toggle('fxg-tools-open'));
    // v52: lista de lo ya usado en la columna, al escribir en la celda (laptop) o en la barra de fórmulas (celular y tableta)
    const sgSetup = this._sgSetup = () => {
      if (this._dead || !SG || this._sgEd || this.opts.readOnly) return;      // solo lectura (visor del archivo): sin lista
      const label = 'Lo que ya usaste en esta columna';
      // v53: en una columna de meses sale marcado el mes más cercano a hoy (Enter lo usa); con textos, ninguno
      const preselect = (items) => (this._sgMonths && SG.closestMonth && items.every((t) => this._sgMonths.has(t)) ? SG.closestMonth(items) : -1);
      this._sgEd = SG.attachSuggest(this.ed, { source: (t) => this._suggestFor(t, 'ed'), onPick: (t, how) => this._pickSuggestion(t, how, 'ed'), label, preselect, limit: 12, minWidth: 200, maxWidth: 360 });
      this._sgBar = SG.attachSuggest(this.bar, { source: (t) => this._suggestFor(t, 'bar'), onPick: (t, how) => this._pickSuggestion(t, how, 'bar'), label, preselect, limit: 12, minWidth: 200, maxWidth: 520 });
    };
    if (SG) sgSetup(); else SG_READY.then(sgSetup);
  }

  /* ------------------------------------------------------- v52: sugerencias al escribir (lo que ya se usó en la columna) */
  _sgClose() { if (this._sgEd) this._sgEd.close(); if (this._sgBar) this._sgBar.close(); }
  /** Celda que se está escribiendo con `which` ('ed' = la celda misma, 'bar' = la barra de fórmulas), o null. */
  _sgTarget(which) {
    if (!this.sh || this.opts.readOnly || this.xdraft) return null;
    if (which === 'ed') return this.edit ? { r: this.edit.r, c: this.edit.c } : null;
    if (!this.barEditing || this.edit) return null;
    const m = this.sh.mergeAt(this.anchor.r, this.anchor.c);
    return m ? { r: m.r0, c: m.c0 } : { r: this.anchor.r, c: this.anchor.c };
  }
  /** Solo para texto (con al menos una letra): nunca para números, fechas («15 nov», «nov-26»), VERDADERO ni fórmulas (= + − al principio). */
  _suggestFor(text, which) {
    const s = String(text == null ? '' : text), t = s.trimStart();
    if (!SG || !t || '=+-'.includes(t[0]) || !/\p{L}/u.test(t)) return [];
    if (typeof parseInput(s, EMPTY).raw !== 'string') return [];
    const at = this._sgTarget(which);
    if (!at) return [];
    this._sgCell = { sid: this.sid, r: at.r, c: at.c };
    this._sgMonths = null;
    if (SG.matchMonths && this._isMonthCol(at.r, at.c)) {    // v53: columna de meses: «n» → nov-26, nov-27 (desde ene-26 hasta el año que viene)
      const ms = SG.matchMonths(s, { from: SG.MONTHS_FROM || 2026, to: new Date().getFullYear() + 1 });
      if (ms.length) { this._sgMonths = new Set(ms); return ms; }
    }
    const hist = this._colHistory(at.r, at.c);
    if (!hist) return [];
    return SG.matchHistory(hist, s, { limit: 6, ctx: this._leftText(at.r, at.c) });
  }
  /** Texto de la celda de la izquierda (p. ej. la categoría junto al detalle): lo usado junto a ese mismo texto sale primero. */
  _leftText(r, c) {
    if (c < 1) return '';
    const v = this.eng.raw(this.sid, r, c - 1);
    return typeof v === 'string' && v[0] !== '=' ? v : '';
  }
  /**
   * v53: ¿la columna c es de meses («nov-26»)? Sí, si la mayoría de lo escrito arriba (hasta 12 celdas con algo, en 400 filas) son meses:
   * fechas con formato de mes y año, o textos que tecleados serían un mes («nov26», «nov-26»: así quedaron algunos al pasar de Excel).
   * Si arriba no hay nada, decide el formato de la propia celda.
   */
  _isMonthCol(r, c) {
    if (!SG || !SG.isMonthYearFormat) return false;
    const key = this.sid + ':' + r + ':' + c;
    if (this._sgMonthCol && this._sgMonthCol.key === key) return this._sgMonthCol.v;
    const eng = this.eng, sid = this.sid, sh = this.sh, isMY = (k) => SG.isMonthYearFormat((eng.styles[sh.styleAt(k, c)] || EMPTY).nf);
    let seen = 0, months = 0;
    try {
      for (let k = r - 1; k >= 0 && k >= r - 400 && seen < 12; k--) {
        const x = eng.raw(sid, k, c);
        if (x === null || x === undefined || x === '') continue;
        const v = typeof x === 'string' && x[0] === '=' ? eng.value(sid, k, c) : x;     // fórmula: cuenta lo que muestra
        if (v === null || v === undefined || v === '') continue;
        seen++;
        if (typeof v === 'number') { if (isMY(k)) months++; }
        else if (typeof v === 'string') { const p = parseInput(v, EMPTY); if (typeof p.raw === 'number' && SG.isMonthYearFormat(p.nf)) months++; }
      }
    } catch (e) { console.warn('[sugerencias]', e); }
    const v = seen ? months * 2 > seen : isMY(r);
    this._sgMonthCol = { key, v };
    return v;
  }
  /** Textos escritos en la columna c (no fórmulas), de la fila más cercana hacia arriba a la más lejana; luego los de abajo. */
  _colHistory(r, c) {
    const key = this.sid + ':' + r + ':' + c;
    if (this._sgCache && this._sgCache.key === key) return this._sgCache.hist;
    const eng = this.eng, sid = this.sid, rows = this.sh.rows, entries = [];
    const take = (k) => {
      const v = eng.raw(sid, k, c);
      if (typeof v !== 'string' || !v || v[0] === '=') return;
      const t = v.replace(/\s+/g, ' ').trim();
      if (t.length < 2 || t.length > 80 || !/\p{L}/u.test(t) || /^[x\/\s\-_.=*]+$/i.test(t)) return;
      entries.push({ text: t, ctx: this._leftText(k, c) });
    };
    try {
      for (let k = r - 1; k >= 0 && k >= r - 2500; k--) take(k);
      for (let k = r + 1; k < rows && k <= r + 300; k++) take(k);
    } catch (e) { console.warn('[sugerencias]', e); }
    const hist = entries.length ? SG.buildHistory(entries) : null;
    this._sgCache = { key, hist };
    return hist;
  }
  /** Lo que se escribe en la celda (r, c) para guardar `text` tal cual, como texto: «nov-26» o «Verdadero» con un apóstrofo delante. */
  _asText(text, r, c) {
    const st = (this.sh && this.eng.styles[this.sh.styleAt(r, c)]) || EMPTY;
    return parseInput(text, st).raw === text ? text : "'" + text;
  }
  /** Elegida una sugerencia: se escribe en la celda. Tocarla o hacer clic deja la celda elegida; Enter baja (Mayús+Enter sube) y Tab pasa a la derecha. */
  _pickSuggestion(text, how, which) {
    const move = how === 'enter' ? { dr: 1, dc: 0 } : how === 'shift-enter' ? { dr: -1, dc: 0 } : how === 'tab' ? { dr: 0, dc: 1 } : how === 'shift-tab' ? { dr: 0, dc: -1 } : null;
    const month = !!(this._sgMonths && this._sgMonths.has(text));          // v53: un mes se guarda como fecha, igual que teclear «nov-26»
    const val = (r, c) => (month ? text : this._asText(text, r, c));
    if (which === 'ed' && this.edit) {
      const v = val(this.edit.r, this.edit.c);
      this.ed.value = v; this.bar.value = v;
      this._commitEdit(move);
      return;
    }
    if (which === 'bar' && this.barEditing && !this.edit && !this.xdraft) {
      const m = this.sh && this.sh.mergeAt(this.anchor.r, this.anchor.c);
      this.bar.value = val(m ? m.r0 : this.anchor.r, m ? m.c0 : this.anchor.c); this.barDirty = true;
      this._commitBar();
      this._focusKb();                                       // cierra el teclado del celular; la barra vuelve a mostrar la celda
      this.barEditing = false; this._updateBar(); this._paintRefs('');
      if (move) this._move(move.dr, move.dc);
      return;
    }
    // el navegador ya había cerrado la edición (el foco salió antes del toque): se escribe en la celda donde se estaba escribiendo
    const at = this._sgCell;
    if (at && at.sid === this.sid && this.sh && !this.opts.readOnly) { this._applyText(at.r, at.c, val(at.r, at.c)); this._updateBar(); }
  }

  /** Confirma una edición a medias (celda o barra de fórmulas) antes de salir de la hoja. */
  commitPending() { if (this.xdraft) return; if (this.edit) this._commitEdit(null); this._commitBar(); }

  /* ------------------------------------------------------- v37: fórmulas que usan celdas de otra hoja (como en Excel)
   * Mientras se escribe una fórmula se puede elegir otra hoja en la lista: la fórmula viaja con ella, un toque en una celda de esa hoja
   * agrega «'Hoja'!A1» y Enter (o «Listo») la guarda en la celda de origen. La app (app.js) lleva la fórmula de una hoja a otra. */
  /** Fórmula a medio escribir: { sid, r, c, text, name } (hoja y celda de ORIGEN) o null. */
  formulaDraft() {
    if (this.xdraft) return { ...this.xdraft, text: this.bar.value };
    return this._held || this._draftNow();
  }
  _draftNow() {
    if (!this.sh || this.opts.readOnly) return null;
    let text = null, r, c;
    if (this.edit && this.ed.style.display !== 'none') { text = this.ed.value; r = this.edit.r; c = this.edit.c; }
    else if (this.barEditing && this.barDirty) { const m = this.sh.mergeAt(this.anchor.r, this.anchor.c); r = m ? m.r0 : this.anchor.r; c = m ? m.c0 : this.anchor.c; text = this.bar.value; }
    if (!text || !'=+-'.includes(text[0])) return null;
    // v38: solo una fórmula de verdad (o un «+»/«−» recién escrito); «-50», «+12,5» o un teléfono «+593…» son datos y se guardan como siempre
    if (text[0] !== '=' && !/^[+-]\s*$/.test(text)) { const p = parseInput(text, EMPTY); if (!(typeof p.raw === 'string' && p.raw[0] === '=')) return null; }
    return { sid: this.sid, r, c, text, name: this.sh.name };
  }
  /** v38: el foco pasa a `t`: si es la lista de hojas (opts.keepDraftFor) y hay una fórmula a medias, se retiene en vez de guardarla. */
  _keepFor(t) {
    if (!t || this.xdraft || !this.opts.keepDraftFor || !this.opts.keepDraftFor(t)) return false;
    const d = this._draftNow(); if (!d) return false;
    this._held = d; return true;
  }
  /** No se cambió de hoja: se sigue escribiendo donde estaba. */
  /** v38: la lista se cerró SIN cambiar de hoja. `to` = adónde va el foco. Si vuelve al mismo campo de la fórmula, se sigue escribiendo
   *  (la barra conserva su «modificada»); si va a cualquier otro lado (una celda, un botón, nada), la fórmula se guarda en SU celda,
   *  como al salir de una celda en edición. Nunca queda pendiente sobre otra celda. */
  releaseDraft(to) {
    const d = this._held; this._held = null; if (!d || !this.sh) return;
    const el = this.edit ? this.ed : (this.barEditing && this.barDirty ? this.bar : null);
    if (!el) return;
    if (to === el) { if (el === this.bar) this._barResume = true; return; }      // el foco ya vuelve a la fórmula
    if (this.edit) { this._commitEdit(null); return; }
    this.barEditing = false; this.barDirty = false;
    this._applyText(d.r, d.c, d.text);
    this._updateBar(); this._paintRefs('');
  }
  /** La fórmula siguió en otra hoja: aquí no se guarda nada. */
  dropPending() { this._held = null; if (this.edit) { this.edit = null; this.ed.style.display = 'none'; } this.barDirty = false; }
  /** Esta hoja recibe la fórmula de otra: la barra de arriba la muestra y los toques agregan celdas de ESTA hoja. */
  openDraft(d, { onDone, onCancel } = {}) {
    this.xdraft = { sid: d.sid, r: d.r, c: d.c, name: d.name, text: d.text };
    this._draftCb = { onDone, onCancel };
    this.root.classList.add('fxg-xdraft');
    this.bar.value = d.text; this.barEditing = true; this.barDirty = false;
    this._pointReset();
    try { this.bar.focus({ preventScroll: true }); const n = d.text.length; this.bar.setSelectionRange(n, n); } catch (e) { /* */ }
  }
  _draftDone() { const cb = this._draftCb, t = this.bar.value; if (cb && cb.onDone) cb.onDone(t); }
  _draftCancel() { const cb = this._draftCb; if (cb && cb.onCancel) cb.onCancel(); }
  /** De vuelta en la hoja de origen: sigue escribiendo la fórmula (commit=false) o la guarda en su celda (commit=true). */
  resumeDraft(d, { commit = false } = {}) {
    this.select(d.r, d.c, null, null, true);
    if (commit) { this._applyText(d.r, d.c, d.text); return; }
    if (COARSE() && this.bar) {                                  // en el celular se escribe en la barra de arriba
      this.bar.value = d.text; this.barEditing = true;
      try { this.bar.focus({ preventScroll: true }); const n = d.text.length; this.bar.setSelectionRange(n, n); } catch (e) { /* */ }
      this.barDirty = true; this._paintRefs(d.text);
    } else this._beginEdit('enter', d.text);
  }
  /** ¿La celda tiene una fórmula guardada como texto (vino así del Excel)? Al confirmarla otra vez pasa a calcular. */
  _isTextFormulaAt(r, c) { const x = this.eng.raw(this.sid, r, c); return typeof x === 'string' && x[0] === '=' && this.sh.textCells.has(K(r, c)); }

  destroy() {
    this._dead = true;
    if (this._sgEd) this._sgEd.destroy();
    if (this._sgBar) this._sgBar.destroy();
    for (const [t, ev, fn, o] of this._listeners) t.removeEventListener(ev, fn, o);
    this._listeners = []; if (this._ro) this._ro.disconnect();
    if (this._raf) { cancelAnimationFrame(this._raf); this._raf = 0; }      // un repintado pendiente leería el motor DESPUÉS de soltarlo (p. ej. el visor del archivo lo libera al salir)
    clearTimeout(this._tt);
    this.sh = null;                                                           // desde aquí _paint/_updateStatus no hacen nada
    this.root.innerHTML = ''; this.root.classList.remove('fxg');
  }

  /* ------------------------------------------------------------ API pública */
  /** Abre una hoja. opts: {r,c} celda a seleccionar · end:true salta al último dato */
  open(sid, o = {}) {
    if (this.edit) this._cancelEdit();
    this._sgCache = null; this._sgCell = null; this._sgMonthCol = null; this._sgMonths = null;
    this.sid = sid; this.sh = this.eng.sheet(sid);
    this.nodes.forEach(n => n.remove()); this.nodes.clear();
    this.root.classList.toggle('fxg-nogrid', this.sh.gridlines === false);
    this._layout();
    this.anchor = { r: 0, c: 0 }; this.focus = { r: 0, c: 0 }; this.clipEl.style.display = 'none';
    this.scroll.scrollLeft = 0; this.scroll.scrollTop = 0;
    if (o.end) this.goEnd(); else if (o.r != null) this.select(o.r, o.c || 0, null, null, true);
    else this._afterSelect(true);
    this._paint(true);
    return this;
  }
  refresh() { if (!this.sh) return; this._sgCache = null; this._sgMonthCol = null; this._relayoutIfGrown(); this._paint(true); this._updateBar(); this._updateStatus(); }
  /**
   * Modo solo lectura (p. ej. el visor del archivo mensual): sin edición, pegado, relleno, borrado ni deshacer; se puede seleccionar,
   * copiar, cambiar el zoom y moverse. La barra de fórmulas pasa a ser de solo lectura (se puede ver y copiar su contenido).
   */
  setReadOnly(v) {
    const ro = !!v;
    this.opts.readOnly = ro;
    this.root.classList.toggle('fxg-ro', ro);
    if (this.bar) { this.bar.readOnly = ro; if (ro) this.barDirty = false; }
    if (ro) { if (this._sgEd) this._sgEd.destroy(); if (this._sgBar) this._sgBar.destroy(); this._sgEd = this._sgBar = null; }   // v52: la barra de solo lectura no es una lista
    else if (!this._sgEd && this._sgSetup) { if (SG) this._sgSetup(); else SG_READY.then(this._sgSetup); }
    if (this.handle && ro && !COARSE()) this.handle.style.display = 'none';
    if (this.tools) {
      for (const b of this.tools.querySelectorAll('button[data-act]')) {
        const act = b.dataset.act;
        b.hidden = ro && (act === 'undo' || act === 'redo' || act === 'cut' || act === 'paste' || act === 'fill' || act === 'clear' || act === 'bold' || act === 'fc' || act === 'bg' || act === 'bd' || act === 'nf' || act === 'unfmt' || (act === 'find' && !this.opts.onFind));
      }
    }
  }
  getSelection() { const R = this._rect(); return { sid: this.sid, ...R, active: { ...this.anchor } }; }
  focusGrid() { this._focusKb(); }
  select(r, c, r1 = null, c1 = null, scroll = true) {
    this.anchor = { r, c }; this.focus = { r: r1 == null ? r : r1, c: c1 == null ? c : c1 };
    this._afterSelect(scroll);
  }
  goTo(text) {
    const t = String(text).trim().replace(/^.*!/, '').replace(/\$/g, '');
    const m = /^([A-Za-z]{1,3})(\d+)(?::([A-Za-z]{1,3})(\d+))?$/.exec(t);
    if (!m) { this._toast('Referencia no válida: ' + text); this._updateName(); return; }
    const ci = (s) => { let n = 0; for (const ch of s.toUpperCase()) n = n * 26 + ch.charCodeAt(0) - 64; return n - 1; };
    const r = +m[2] - 1, c = ci(m[1]);
    if (m[3]) this.select(r, c, +m[4] - 1, ci(m[3])); else this.select(r, c);
  }
  /** Deja la fila r hacia el 62 % de la altura visible: se ven los movimientos anteriores encima y la fila libre queda a mano. */
  showRowLow(r) {
    const R = this._cellRect(r, 0), sc = this.scroll;
    sc.scrollTop = Math.max(0, R.y - Math.round((sc.clientHeight || 400) * 0.62));
    this._paint(true);
  }
  goEnd() {
    let r = this.eng.lastConstRow(this.sid);
    if (r < 0) r = 0;
    this.select(r, 0, null, null, false);
    const d = this._dNear(r);
    const vh = this.scroll.clientHeight || 400;
    this.scroll.scrollTop = Math.max(0, (d + 1) * this.rowH - vh + this.rowH * 4);
    this._afterSelect(false); this._paint(true);
  }
  setZoom(z) {
    this.zoom = Math.max(0.5, Math.min(2, Math.round(z * 100) / 100));
    if (this.zv) this.zv.textContent = Math.round(this.zoom * 100) + '%';
    const keepR = this.anchor.r; this._layout(); this._paint(true); this._ensureVisible(keepR, this.anchor.c);
  }

  /* -------------------------------------------------------------- geometría */
  _layout() {
    const sh = this.sh, z = this.zoom;
    const nCols = Math.max(sh.cols + 3, 14);
    const colX = new Float64Array(nCols + 1);
    for (let c = 0; c < nCols; c++) {
      const hid = sh.hiddenCols.has(c);
      colX[c + 1] = colX[c] + (hid ? 0 : Math.max(10, Math.round((sh.colWidths.get(c) || DEF_W) * z)));
    }
    this.colX = colX; this.nCols = nCols;
    this.nTotal = Math.max(sh.rows + 40, 60);
    this.rowH = Math.round(ROW_H * z);
    if (sh.hiddenRows.size) {
      this.vis = []; this.visIdx = new Int32Array(this.nTotal).fill(-1);
      for (let r = 0; r < this.nTotal; r++) if (!sh.hiddenRows.has(r)) { this.visIdx[r] = this.vis.length; this.vis.push(r); }
      this.nRows = this.vis.length;
    } else { this.vis = null; this.visIdx = null; this.nRows = this.nTotal; }
    this.sizer.style.width = colX[nCols] + 'px'; this.sizer.style.height = this.nRows * this.rowH + 'px';
    this.root.style.setProperty('--rowh', this.rowH + 'px'); this.root.style.setProperty('--fxz', z);
    // combinadas
    this.mergeTL = new Map(); this.mergeCover = new Set();
    for (const m of sh.merges) {
      this.mergeTL.set(K(m.r0, m.c0), m);
    }
  }
  _relayoutIfGrown() {
    const sh = this.sh;
    if (sh.rows + 40 > this.nTotal || sh.cols + 3 > this.nCols) this._layout();
  }
  _d(r) { return this.visIdx ? this.visIdx[r] : r; }
  _r(d) { return this.vis ? this.vis[d] : d; }
  _dNear(r) { if (!this.visIdx) return r; let d = this.visIdx[r]; while (d < 0 && r < this.nTotal - 1) d = this.visIdx[++r]; return d < 0 ? 0 : d; }
  _colAt(x) {
    const cx = this.colX; let lo = 0, hi = this.nCols - 1;
    while (lo < hi) { const mid = (lo + hi + 1) >> 1; if (cx[mid] <= x) lo = mid; else hi = mid - 1; }
    return lo;
  }
  _cellRect(r, c) {
    const m = this.sh.mergeAt(r, c);
    const r0 = m ? m.r0 : r, c0 = m ? m.c0 : c, r1 = m ? m.r1 : r, c1 = m ? m.c1 : c;
    const x = this.colX[c0], y = this._dNear(r0) * this.rowH;
    return { x, y, w: this.colX[Math.min(c1 + 1, this.nCols)] - x, h: (this._dNear(r1) - this._dNear(r0) + 1) * this.rowH, r0, c0, r1, c1 };
  }

  /* ----------------------------------------------------------------- pintado */
  _schedulePaint() { if (this._raf) return; this._raf = requestAnimationFrame(() => { this._raf = 0; this._paint(false); }); }

  _paint(force) {
    if (!this.sh || !this.colX) return;
    const sc = this.scroll, vw = sc.clientWidth, vh = sc.clientHeight, st = sc.scrollTop, sl = sc.scrollLeft;
    const d0 = Math.max(0, Math.floor(st / this.rowH) - 2), d1 = Math.min(this.nRows - 1, Math.ceil((st + vh) / this.rowH) + 2);
    const c0 = Math.max(0, this._colAt(sl) - 4), c1 = Math.min(this.nCols - 1, this._colAt(sl + vw) + 1);
    this._vis = { d0, d1, c0, c1 };
    const need = new Set(), covered = new Set(), extra = new Map();
    // combinadas que tocan la zona visible
    for (const m of this.sh.merges) {
      const md0 = this._d(m.r0), md1 = this._d(m.r1);
      if (md0 < 0 && md1 < 0) continue;
      if (Math.max(md0, 0) > d1 || md1 < d0 || m.c1 < c0 || m.c0 > c1) continue;
      extra.set(K(m.r0, m.c0), m);
      for (let r = m.r0; r <= m.r1; r++) for (let c = m.c0; c <= m.c1; c++) if (r !== m.r0 || c !== m.c0) covered.add(K(r, c));
    }
    const frag = document.createDocumentFragment();
    for (let d = d0; d <= d1; d++) {
      const r = this._r(d); let skipTo = -1;
      for (let c = c0; c <= c1; c++) {
        if (c <= skipTo) continue;
        if (this.colX[c + 1] === this.colX[c]) continue;               // columna oculta
        const key = K(r, c);
        if (covered.has(key)) continue;
        const m = extra.get(key) || null;
        need.add(key);
        let node = this.nodes.get(key);
        if (!node) { node = document.createElement('div'); node.className = 'fxc'; this.nodes.set(key, node); frag.appendChild(node); node._new = true; }
        if (node._new || force) { node._span = this._fillCell(node, r, c, m); node._new = false; }
        if (node._span > c) skipTo = node._span;
      }
    }
    // combinadas cuyo origen está fuera del rango pero que se ven
    for (const [key, m] of extra) {
      if (need.has(key)) continue;
      need.add(key);
      let node = this.nodes.get(key);
      if (!node) { node = document.createElement('div'); node.className = 'fxc'; this.nodes.set(key, node); frag.appendChild(node); node._new = true; }
      if (node._new || force) { this._fillCell(node, m.r0, m.c0, m); node._new = false; }
    }
    for (const [key, node] of this.nodes) if (!need.has(key)) { node.remove(); this.nodes.delete(key); }
    this.layer.insertBefore(frag, this.selEl);
    this._paintHeaders();
    this._paintSel();
  }

  _fillCell(el, r, c, m) {
    const eng = this.eng, sid = this.sid, sh = this.sh;
    const x = this.colX[c], y = this._dNear(r) * this.rowH;
    let w = this.colX[(m ? m.c1 : c) + 1] - x;
    const h = m ? (this._dNear(m.r1) - this._dNear(m.r0) + 1) * this.rowH : this.rowH;
    const stId = sh.styleAt(r, c);
    const st = eng.styles[stId] || EMPTY;
    const v = eng.value(sid, r, c);
    const f = fmtCell(v, st);
    let span = -1;
    // desborde de texto sobre celdas vacías vecinas
    if (f.k === 'txt' && !m && !st.w && (!st.h || st.h === 'left') && f.t.length * 6.4 * this.zoom > w - 6) {
      this._mctx.font = (st.b ? 'bold ' : '') + (13 * this.zoom) + 'px system-ui, Segoe UI, Arial';
      const need = this._mctx.measureText(f.t).width + 8;
      let acc = w, j = c;
      while (acc < need && acc < MAX_OVERFLOW && j + 1 < this.nCols) {
        const nj = j + 1;
        if (this.colX[nj + 1] === this.colX[nj]) { j = nj; continue; }
        if (eng.value(sid, r, nj) !== null || this.sh.mergeAt(r, nj)) break;
        acc += this.colX[nj + 1] - this.colX[nj]; j = nj;
      }
      if (j > c) { w = acc; span = j; }
    }
    el.className = 'fxc' + (f.k === 'num' ? ' n' : f.k === 'err' ? ' e' : f.k === 'bool' ? ' b' : '') + (span > c ? ' ov' : '') + (m ? ' mg' : '');
    el.textContent = f.t;
    let css = 'left:' + x + 'px;top:' + y + 'px;width:' + w + 'px;height:' + h + 'px;' + styleCss(st);
    if (f.color) css += 'color:' + f.color + ';';
    el.style.cssText = css;
    const note = sh.notes.get(K(r, c));
    if (note) { el.title = note; el.classList.add('nt'); } else if (el.title) { el.removeAttribute('title'); }
    return span;
  }

  _paintHeaders() {
    const { d0, d1, c0, c1 } = this._vis;
    const R = this._rect();
    let h = '';
    for (let c = c0; c <= c1; c++) {
      const w = this.colX[c + 1] - this.colX[c]; if (!w) continue;
      const on = c >= R.c0 && c <= R.c1;
      h += `<div class="${on ? 'on' : ''}" data-c="${c}" style="left:${this.colX[c]}px;width:${w}px">${colLetter(c)}</div>`;
    }
    this.colHdrIn.innerHTML = h;
    this.colHdrIn.style.transform = 'translateX(' + (-this.scroll.scrollLeft) + 'px)';
    let g = '';
    for (let d = d0; d <= d1; d++) {
      const r = this._r(d); const on = r >= R.r0 && r <= R.r1;
      g += `<div class="${on ? 'on' : ''}" data-r="${r}" style="top:${d * this.rowH}px;height:${this.rowH}px;line-height:${this.rowH}px">${r + 1}</div>`;
    }
    this.rowHdrIn.innerHTML = g;
    this.rowHdrIn.style.transform = 'translateY(' + (-this.scroll.scrollTop) + 'px)';
  }

  _rect() {
    return {
      r0: Math.min(this.anchor.r, this.focus.r), r1: Math.max(this.anchor.r, this.focus.r),
      c0: Math.min(this.anchor.c, this.focus.c), c1: Math.max(this.anchor.c, this.focus.c),
    };
  }
  _box(el, R) {
    const a = this._cellRect(R.r0, R.c0), b = this._cellRect(R.r1, R.c1);
    const x = a.x, y = a.y, w = b.x + b.w - x, h = b.y + b.h - y;
    el.style.cssText = `display:block;left:${x}px;top:${y}px;width:${w}px;height:${h}px`;
    return { x, y, w, h };
  }
  _paintSel() {
    if (!this.sh) return;
    let R = this._rect();
    // ampliar la selección para cubrir celdas combinadas que la cruzan
    for (const m of this.sh.merges) {
      if (m.r1 < R.r0 || m.r0 > R.r1 || m.c1 < R.c0 || m.c0 > R.c1) continue;
      if (R.r0 !== R.r1 || R.c0 !== R.c1) { R = { r0: Math.min(R.r0, m.r0), r1: Math.max(R.r1, m.r1), c0: Math.min(R.c0, m.c0), c1: Math.max(R.c1, m.c1) }; }
    }
    const multi = R.r0 !== R.r1 || R.c0 !== R.c1;
    this.root.classList.toggle('fxg-multi', multi);
    if (multi) this._box(this.selEl, R); else this.selEl.style.display = 'none';
    const a = this._cellRect(this.anchor.r, this.anchor.c);
    this.actEl.style.cssText = `display:block;left:${a.x}px;top:${a.y}px;width:${a.w}px;height:${a.h}px`;
    const box = this._box(document.createElement('div'), R);
    // con ratón el asa rellena (no en solo lectura); en pantallas táctiles selecciona un rango, también en solo lectura (para ver la suma)
    this.handle.style.cssText = this.opts.readOnly && !COARSE() ? 'display:none' : `display:block;left:${box.x + box.w - 5}px;top:${box.y + box.h - 5}px`;
    if (this.clip && this.clip.sid === this.sid) { this._box(this.clipEl, this.clip); } else this.clipEl.style.display = 'none';
  }

  /* --------------------------------------------------------------- selección */
  _afterSelect(scroll = true) {
    this._paintSel();
    if (scroll) this._ensureVisible(this.focus.r, this.focus.c);
    if (this._vis) this._paintHeaders();
    this._updateName(); this._updateBar(); this._updateStatus();
    this.opts.onSelect(this.getSelection());
  }
  _ensureVisible(r, c) {
    const R = this._cellRect(r, c), sc = this.scroll;
    const vw = sc.clientWidth, vh = sc.clientHeight;
    if (R.x < sc.scrollLeft) sc.scrollLeft = R.x;
    else if (R.x + R.w > sc.scrollLeft + vw) sc.scrollLeft = Math.min(R.x, R.x + R.w - vw + 4);
    if (R.y < sc.scrollTop) sc.scrollTop = R.y;
    else if (R.y + R.h > sc.scrollTop + vh) sc.scrollTop = R.y + R.h - vh + 2;
    this._paint(false);
  }
  _updateName() {
    const R = this._rect();
    this.nameBox.value = (R.r0 === R.r1 && R.c0 === R.c1) ? addrToA1(R.r0, R.c0) : addrToA1(R.r0, R.c0) + ':' + addrToA1(R.r1, R.c1);
  }
  _rawText(r, c) {
    const raw = this.eng.raw(this.sid, r, c);
    if (raw === null || raw === undefined) return '';
    if (typeof raw === 'string') return raw[0] === '=' && !this.sh.textCells.has(K(r, c)) ? toSpanish(raw) : raw;      // las fórmulas se muestran como en Excel en español (SUMAR.SI, «;»); un texto que empieza con «=» no
    if (typeof raw === 'number') return editText(raw, this.eng.styles[this.sh.styleAt(r, c)]);
    if (typeof raw === 'boolean') return raw ? 'TRUE' : 'FALSE';
    return String(raw);
  }
  _updateBar() { if (this.barEditing || this.edit) return; this.bar.value = this.sh ? this._rawText(this.anchor.r, this.anchor.c) : ''; }
  _updateStatus() {
    if (!this.sh) return;
    const R = this._rect(); this.stL.textContent = this.sh.name.trim() + ' · ' + this.nameBox.value;
    if (R.r0 === R.r1 && R.c0 === R.c1) { this.stR.textContent = ''; return; }
    let n = 0, cnt = 0, sum = 0, max = Math.min(R.r1, R.r0 + 20000);
    for (let r = R.r0; r <= max; r++) for (let c = R.c0; c <= R.c1; c++) {
      const v = this.eng.value(this.sid, r, c);
      if (v === null) continue; cnt++;
      if (typeof v === 'number') { n++; sum += v; }
    }
    const f = (x) => x.toLocaleString('en-US', { maximumFractionDigits: 2, minimumFractionDigits: 2 });
    this.stR.textContent = n ? `Suma ${f(sum)} · Promedio ${f(sum / n)} · Cuenta ${cnt}` : (cnt ? `Cuenta ${cnt}` : '');
    this.stR.classList.toggle('sum', n > 0);
  }

  /* ------------------------------------------------------------------ apuntar (como Excel)
   * Mientras se escribe una fórmula (empieza con = + -) y el cursor está donde va una celda (después de un operador, «(», «,»…), un clic en otra celda,
   * Mayús+clic, arrastrar o una flecha INSERTAN su dirección (H2050, A1:B3) en vez de terminar la edición; otro clic seguido la cambia por la nueva. */
  _pointField() {
    let el = null;
    if (this.xdraft) el = this.bar;                          // v37: fórmula que viene de otra hoja
    else if (this.edit && this.ed.style.display !== 'none') el = this.ed;
    else if (this.barEditing && (document.activeElement === this.bar || (this._held && this.barDirty)) && !this.opts.readOnly) el = this.bar;   // v38: también con la fórmula retenida por la lista
    if (!el) return null;
    const v = el.value, a = el.selectionStart, b = el.selectionEnd;
    if (!v || !'=+-'.includes(v[0]) || a == null) return null;
    const p = this._point;
    if (p && p.el === el && a === p.end && b === p.end && v.slice(p.start, p.end) === p.text) return el;      // justo tras la celda apuntada: se puede cambiar por otra
    const before = v.slice(0, a).replace(/\s+$/, '');
    return before && '=+-*/^(,;&<>:'.includes(before[before.length - 1]) ? el : null;
  }
  _pointInsert(el, r, c, r2 = r, c2 = c) {
    const m = this.sh.mergeAt(r, c); if (m) { r = m.r0; c = m.c0; }
    const a1 = (rr, cc) => colLetter(cc) + (rr + 1);
    const lo = { r: Math.min(r, r2), c: Math.min(c, c2) }, hi = { r: Math.max(r, r2), c: Math.max(c, c2) };
    const pre = this.xdraft ? sheetRef(this.sh.name) + '!' : '';            // v37: en otra hoja la celda lleva el nombre de la hoja
    const text = pre + ((lo.r === hi.r && lo.c === hi.c) ? a1(lo.r, lo.c) : a1(lo.r, lo.c) + ':' + a1(hi.r, hi.c));
    const v = el.value, p = this._point;
    let start = el.selectionStart, end = el.selectionEnd;
    if (p && p.el === el && v.slice(p.start, p.end) === p.text && start === p.end && end === p.end) { start = p.start; end = p.end; }
    el.value = v.slice(0, start) + text + v.slice(end);
    const pos = start + text.length;
    try { el.setSelectionRange(pos, pos); } catch (e) { /* sin selección */ }
    this._point = { el, start, end: pos, text, r: lo.r, c: lo.c };
    this._paintRefs(el.value);
    this._box(this.pointEl, { r0: lo.r, c0: lo.c, r1: hi.r, c1: hi.c });
    try { el.focus({ preventScroll: true }); el.setSelectionRange(pos, pos); } catch (e) { /* */ }
    if (el === this.ed) this.bar.value = el.value; else { this.barEditing = true; this.barDirty = true; }   // después del foco (al enfocar se reinicia barDirty)
  }
  _pointReset() { this._point = null; if (this.pointEl) this.pointEl.style.display = 'none'; }
  /** Enciende con un recuadro de color cada celda o rango de esta hoja que usa la fórmula en edición ('' = apagar). */
  _paintRefs(text) {
    for (const b of this._refBoxes) b.remove();
    this._refBoxes = [];
    if (!this.sh || !text) return;
    const refs = formulaRefs(text, this.sh.name), colors = new Map();
    for (const R of refs.slice(0, 40)) {
      if (R.r0 >= this.nTotal || R.c0 >= this.nCols) continue;
      const box = { r0: R.r0, c0: R.c0, r1: Math.min(R.r1, this.nTotal - 1), c1: Math.min(R.c1, this.nCols - 1) };
      if (box.r0 === box.r1 && box.c0 === box.c1) { const mg = this.sh.mergeAt(box.r0, box.c0); if (mg) Object.assign(box, mg); }
      if (!colors.has(R.text)) colors.set(R.text, REF_COLORS[colors.size % REF_COLORS.length]);
      const col = colors.get(R.text), el = document.createElement('div');
      el.className = 'fxg-refbox'; el.dataset.ref = R.text;
      this._box(el, box);
      el.style.borderColor = col; el.style.background = col + '1f';
      this.layer.insertBefore(el, this.pointEl);
      this._refBoxes.push(el);
    }
  }

  /* ------------------------------------------------------------------ ratón */
  _cellAt(e) {
    const rect = this.scroll.getBoundingClientRect();
    const px = e.clientX - rect.left, py = e.clientY - rect.top;
    const x = px + this.scroll.scrollLeft, y = py + this.scroll.scrollTop;
    const c = this._colAt(Math.max(0, Math.min(x, this.colX[this.nCols] - 1)));
    const d = Math.max(0, Math.min(this.nRows - 1, Math.floor(y / this.rowH)));
    return { r: this._r(d), c, onScrollbar: px > this.scroll.clientWidth || py > this.scroll.clientHeight };
  }
  _focusKb() { try { this.kb.focus({ preventScroll: true }); } catch (e) { this.kb.focus(); } }

  _onPointerDown(e) {
    if (e.target === this.ed || e.target === this.handle) return;
    const cell = this._cellAt(e);
    if (cell.onScrollbar) return;
    if (e.pointerType === 'mouse' && e.button === 0) {
      const pf = this._pointField();
      if (pf) {                                              // escribiendo una fórmula: el clic inserta la celda
        e.preventDefault();
        const p = this._point, from = e.shiftKey && p && p.el === pf ? { r: p.r, c: p.c } : { r: cell.r, c: cell.c };
        this._pointInsert(pf, from.r, from.c, cell.r, cell.c);
        this.drag = { type: 'point', el: pf, from };
        return;
      }
    }
    if (e.pointerType !== 'mouse') {                        // v37: con el dedo también: tocar una celda la agrega a la fórmula (al soltar, si no fue para desplazarse)
      const pf = this._pointField();
      if (pf) { e.preventDefault(); this._touch = { x: e.clientX, y: e.clientY, t: Date.now(), cell, sx: this.scroll.scrollLeft, sy: this.scroll.scrollTop, point: pf }; return; }
    }
    if (this.xdraft && e.pointerType === 'mouse') {        // fórmula de otra hoja y el cursor no está después de un signo
      e.preventDefault();
      this._toast('Escribe un signo (+ − * /) antes de tocar la celda que quieres agregar.');
      return;
    }
    if (this.edit) this._commitEdit(null);
    if (e.pointerType === 'mouse') {
      if (e.button !== 0) return;
      e.preventDefault(); this._focusKb();
      if (e.shiftKey) this.focus = { r: cell.r, c: cell.c }; else { this.anchor = { r: cell.r, c: cell.c }; this.focus = { r: cell.r, c: cell.c }; }
      this.drag = { type: 'select' };
      this._afterSelect(false);
    } else {
      this._touch = { x: e.clientX, y: e.clientY, t: Date.now(), cell, sx: this.scroll.scrollLeft, sy: this.scroll.scrollTop };
    }
  }
  _onPointerMove(e) {
    if (!this.drag) return;
    const cell = this._cellAt(e);
    if (this.drag.type === 'point') { this._pointInsert(this.drag.el, this.drag.from.r, this.drag.from.c, cell.r, cell.c); this._autoScroll(e); return; }
    if (this.drag.type === 'select') {
      if (cell.r !== this.focus.r || cell.c !== this.focus.c) { this.focus = { r: cell.r, c: cell.c }; this._afterSelect(false); this._autoScroll(e); }
    } else if (this.drag.type === 'fill') {
      const R = this.drag.src;
      const down = cell.r > R.r1, right = cell.c > R.c1;
      let box;
      if (down && (cell.r - R.r1) >= (right ? (cell.c - R.c1) : 0) * 0 + 0 && !(right && (cell.c - R.c1) * this.rowH > (cell.r - R.r1) * 60)) box = { r0: R.r0, c0: R.c0, r1: cell.r, c1: R.c1 };
      else if (right) box = { r0: R.r0, c0: R.c0, r1: R.r1, c1: cell.c };
      else box = null;
      this.drag.target = box;
      if (box) this._box(this.fillEl, box); else this.fillEl.style.display = 'none';
    } else if (this.drag.type === 'colresize') {
      const w = Math.max(14, this.drag.w0 + (e.clientX - this.drag.x0));
      this.drag.w = w;
      this.colHdr.style.cursor = 'col-resize';
    }
  }
  _autoScroll(e) {
    const rect = this.scroll.getBoundingClientRect(); const sc = this.scroll;
    if (e.clientY > rect.bottom - 16) sc.scrollTop += 24; else if (e.clientY < rect.top + 16) sc.scrollTop -= 24;
    if (e.clientX > rect.right - 16) sc.scrollLeft += 40; else if (e.clientX < rect.left + 16) sc.scrollLeft -= 40;
  }
  _onPointerUp(e) {
    if (this._touch) {
      const t = this._touch; this._touch = null;
      const moved = Math.abs(e.clientX - t.x) + Math.abs(e.clientY - t.y) + Math.abs(this.scroll.scrollLeft - t.sx) + Math.abs(this.scroll.scrollTop - t.sy);
      if (t.point) {                                         // v37: escribiendo una fórmula: el toque agrega la celda; si se desplazó, se sigue escribiendo
        if (moved < 10 && Date.now() - t.t < 900) this._pointInsert(t.point, t.cell.r, t.cell.c);
        else { try { t.point.focus({ preventScroll: true }); } catch (err) { /* */ } }
        return;
      }
      if (moved < 10 && Date.now() - t.t < 600 && e.target !== this.ed) {
        const same = this.anchor.r === t.cell.r && this.anchor.c === t.cell.c && this.rootHasFocusRing;
        this._focusKb();
        if (same) { this._beginEdit('edit', null); }
        else { this.anchor = { r: t.cell.r, c: t.cell.c }; this.focus = { ...this.anchor }; this._afterSelect(false); this.rootHasFocusRing = true; }
      }
      return;
    }
    if (!this.drag) return;
    const d = this.drag; this.drag = null;
    if (d.type === 'point') { try { d.el.focus({ preventScroll: true }); } catch (err) { /* */ } return; }
    if (d.type === 'fill') {
      this.fillEl.style.display = 'none';
      if (d.target) this._doFill(d.src, d.target);
    } else if (d.type === 'colresize') {
      if (d.w && Math.abs(d.w - d.w0) > 1) {
        this.sh.colWidths.set(d.c, Math.round(d.w / this.zoom)); if (!this.opts.readOnly) this.eng.dirty.add(this.sid);   // en solo lectura el ancho es solo de la vista
        this._layout(); this._paint(true); this._afterSelect(false); this.opts.onChange({ sid: this.sid, changes: [], layout: true });
      }
      this.colHdr.style.cursor = '';
    }
  }
  _onDblClick(e) {
    if (this.edit && e.target === this.ed) return;           // v52: doble clic dentro del editor = elegir una palabra (antes recargaba la celda y se perdía lo escrito)
    const cell = this._cellAt(e);
    if (cell.onScrollbar || this.opts.readOnly) return;
    if (this.xdraft || this._pointField()) return;           // v37: escribiendo una fórmula, el doble clic no abre otra celda
    this.anchor = { r: cell.r, c: cell.c }; this.focus = { ...this.anchor };
    this._beginEdit('edit', null);
  }
  /** Asa de la esquina: con ratón rellena hacia abajo/derecha (como Excel); con el dedo o un lápiz extiende la selección (como Excel y
   *  Google Sheets en el celular), así se ve la suma del rango; para copiar en el celular está «Rellenar ↓». */
  _onHandleDown(e) {
    e.preventDefault(); e.stopPropagation();
    // v38: escribiendo una fórmula, el cuadrito de la esquina (con el dedo cubre ~48 px) es parte de la celda de abajo/derecha:
    // el toque o clic la agrega a la fórmula en vez de guardarla a medias. Con una fórmula de otra hoja no se rellena nada.
    const pf = this._pointField();
    if (pf) {
      const cell = this._cellAt(e);
      if (e.pointerType === 'mouse') { this._pointInsert(pf, cell.r, cell.c); this.drag = { type: 'point', el: pf, from: { r: cell.r, c: cell.c } }; }
      else this._touch = { x: e.clientX, y: e.clientY, t: Date.now(), cell, sx: this.scroll.scrollLeft, sy: this.scroll.scrollTop, point: pf };
      return;
    }
    if (this.xdraft) return;
    if (this.edit) this._commitEdit(null);
    if (e.pointerType === 'mouse' && !this.opts.readOnly) { this.drag = { type: 'fill', src: this._rect(), target: null }; return; }
    this._focusKb();
    this.drag = { type: 'select', grip: true };
  }
  /** El sistema canceló el gesto (p. ej. iOS lo tomó para desplazar): se suelta sin hacer nada. */
  _onPointerCancel() {
    const t = this._touch;
    this._touch = null;
    if (t && t.point) { try { t.point.focus({ preventScroll: true }); } catch (e) { /* */ } }   // v37: se desplazó escribiendo una fórmula
    if (!this.drag) return;
    if (this.drag.type === 'fill') this.fillEl.style.display = 'none';
    if (this.drag.type === 'colresize') this.colHdr.style.cursor = '';
    this.drag = null;
  }
  _onColHdrDown(e) {
    const t = e.target.closest('[data-c]'); if (!t) return;
    const c = +t.dataset.c, rect = t.getBoundingClientRect();
    if (e.clientX > rect.right - 6) {       // borde derecho: cambiar ancho
      e.preventDefault();
      this.drag = { type: 'colresize', c, x0: e.clientX, w0: rect.width, w: rect.width }; return;
    }
    e.preventDefault(); this._focusKb();
    if (e.shiftKey) this.focus = { r: this._r(this.nRows - 1), c }; else { this.anchor = { r: 0, c }; this.focus = { r: this._r(this.nRows - 1), c }; }
    this._afterSelect(false);
  }
  _onRowHdrDown(e) {
    const t = e.target.closest('[data-r]'); if (!t) return;
    const r = +t.dataset.r; e.preventDefault(); this._focusKb();
    if (e.shiftKey) this.focus = { r, c: this.nCols - 1 }; else { this.anchor = { r, c: 0 }; this.focus = { r, c: this.nCols - 1 }; }
    this._afterSelect(false);
  }

  /* ----------------------------------------------------------------- teclado */
  _isEmptyAt(r, c) { return this.eng.value(this.sid, r, c) === null; }
  _step(r, c, dr, dc) {                        // un paso saltando filas/columnas ocultas
    let nr = r + dr, nc = c + dc;
    while (dr && nr >= 0 && nr < this.nTotal && this.sh.hiddenRows.has(nr)) nr += dr;
    while (dc && nc >= 0 && nc < this.nCols && this.sh.hiddenCols.has(nc)) nc += dc;
    return { r: Math.max(0, Math.min(this.nTotal - 1, nr)), c: Math.max(0, Math.min(this.nCols - 1, nc)) };
  }
  _move(dr, dc, extend = false, jump = false) {
    let p = extend ? { ...this.focus } : { ...this.anchor };
    const m0 = this.sh.mergeAt(p.r, p.c);
    if (!extend && m0) { if (dr > 0) p.r = m0.r1; if (dc > 0) p.c = m0.c1; if (dr < 0) p.r = m0.r0; if (dc < 0) p.c = m0.c0; }
    if (jump) {
      const here = !this._isEmptyAt(p.r, p.c);
      let q = this._step(p.r, p.c, dr, dc);
      if (here && !this._isEmptyAt(q.r, q.c)) {
        while (true) { const n = this._step(q.r, q.c, dr, dc); if ((n.r === q.r && n.c === q.c) || this._isEmptyAt(n.r, n.c)) break; q = n; }
      } else {
        while (true) { if (!this._isEmptyAt(q.r, q.c)) break; const n = this._step(q.r, q.c, dr, dc); if (n.r === q.r && n.c === q.c) break; q = n; }
      }
      p = q;
    } else p = this._step(p.r, p.c, dr, dc);
    const m1 = this.sh.mergeAt(p.r, p.c); if (m1 && !extend) { p = { r: m1.r0, c: m1.c0 }; }
    if (extend) this.focus = p; else { this.anchor = p; this.focus = { ...p }; }
    this._afterSelect(true);
  }
  _onKey(e) {
    if (!this.sh) return;
    const ctrl = e.ctrlKey || e.metaKey, shift = e.shiftKey, k = e.key;
    if (this.xdraft) {                                       // v37: fórmula de otra hoja: las teclas siguen escribiéndola en la barra
      if (k === 'Enter') { e.preventDefault(); this._draftDone(); }
      else if (k === 'Escape') { e.preventDefault(); this._draftCancel(); }
      else if (!ctrl && (k.length === 1 || k === 'Backspace' || k === 'Dead' || k === 'Process')) { try { this.bar.focus({ preventScroll: true }); const n = this.bar.value.length; this.bar.setSelectionRange(n, n); } catch (err) { /* */ } }
      else if (!ctrl) e.preventDefault();
      return;
    }
    const arrows = { ArrowUp: [-1, 0], ArrowDown: [1, 0], ArrowLeft: [0, -1], ArrowRight: [0, 1] };
    if (arrows[k]) { e.preventDefault(); this._move(arrows[k][0], arrows[k][1], shift, ctrl); return; }
    if (k === 'Tab') { e.preventDefault(); this._move(0, shift ? -1 : 1); return; }
    if (k === 'Enter') { e.preventDefault(); this._move(shift ? -1 : 1, 0); return; }      // v40: Enter baja (Mayús+Enter sube), como en Excel; se edita con F2, doble clic o escribiendo
    if (k === 'F2') { e.preventDefault(); this._beginEdit('edit', null); return; }
    if (k === 'Home') { e.preventDefault(); if (ctrl) this.select(0, 0); else this._move(0, -9999, shift); return; }
    if (k === 'End') { e.preventDefault(); if (ctrl) { const r = Math.max(0, this.eng.lastRowWithContent(this.sid)); this.select(r, 0); } else this._move(0, 9999, shift); return; }
    if (k === 'PageDown' || k === 'PageUp') { e.preventDefault(); const n = Math.max(1, Math.floor(this.scroll.clientHeight / this.rowH) - 1); this._move((k === 'PageDown' ? 1 : -1) * n, 0, shift); return; }
    if (k === 'Delete' || k === 'Backspace') { e.preventDefault(); this._clearSel(); return; }
    if (k === 'Escape') { this.clip = null; this._paintSel(); return; }
    if (ctrl) {
      const key = k.toLowerCase();
      if (key === 'z') { e.preventDefault(); this._undo(); return; }
      if (key === 'y') { e.preventDefault(); this._redo(); return; }
      if (key === 'a') { e.preventDefault(); this.anchor = { r: 0, c: 0 }; this.focus = { r: this.sh.rows - 1 || 0, c: Math.max(0, this.sh.cols - 1) }; this._afterSelect(false); return; }
      if (key === 'd') { e.preventDefault(); this._fillDown(); return; }
      if (key === 'b') { e.preventDefault(); this._toggleBold(); return; }
      if (key === 'r') { e.preventDefault(); this._fillRight(); return; }
      if (key === 'f') { if (this.opts.onFind) { e.preventDefault(); this.opts.onFind(); } return; }
      return;                                    // Ctrl+C/X/V los atienden los eventos copy/cut/paste
    }
    if (k.length === 1 || k === 'Dead' || k === 'Process') {
      if (this.opts.readOnly) return;
      this._beginEdit('enter', '');              // el carácter tecleado llega al editor porque pasa el foco en keydown
    }
  }

  /* ------------------------------------------------------------------ edición */
  _beginEdit(mode, initial) {
    if (this.opts.readOnly || !this.sh) return;
    this._sgClose();                                         // v52: la lista era de lo escrito antes
    if (this.xdraft) {                                       // v37: aquí no se edita otra celda: se sigue la fórmula de la otra hoja
      try { this.bar.focus({ preventScroll: true }); const n = this.bar.value.length; this.bar.setSelectionRange(n, n); } catch (e) { /* */ }
      if (initial) { this.bar.value += initial; this.bar.dispatchEvent(new Event('input')); }
      return;
    }
    // En pantallas táctiles el teclado virtual taparía una celda de la mitad inferior: se edita en la barra de fórmulas (arriba).
    if (initial == null && window.matchMedia && matchMedia('(pointer: coarse)').matches && this.bar) {
      this._ensureVisible(this.anchor.r, this.anchor.c);
      this.bar.focus({ preventScroll: true });
      try { const n = this.bar.value.length; this.bar.setSelectionRange(n, n); } catch (e) { /* */ }
      return;
    }
    const m = this.sh.mergeAt(this.anchor.r, this.anchor.c);
    const r = m ? m.r0 : this.anchor.r, c = m ? m.c0 : this.anchor.c;
    this._ensureVisible(r, c);
    const orig = this._rawText(r, c);
    const text = initial != null ? initial : orig;
    this.edit = { r, c, mode, orig, fresh: initial != null }; this._pointReset();   // v54: fresh = se empezó tecleando (no con F2 ni doble clic)
    const R = this._cellRect(r, c), ed = this.ed;
    ed.style.cssText = `display:block;left:${R.x}px;top:${R.y}px;min-width:${Math.max(R.w, 80)}px;width:${Math.max(R.w, 80)}px;height:${R.h}px;font-size:${13 * this.zoom}px`;
    ed.value = text; this.bar.value = text; this._paintRefs(text);
    ed.focus({ preventScroll: true });
    const n = text.length; ed.setSelectionRange(n, n);
    if (initial && this._sgEd) this._sgEd.update();         // v52: texto que llegó sin tecla (dictado, teclado del celular): ya sugiere
  }
  _onEdKey(e) {
    if (!this.edit) return;
    if (this._sgEd && this._sgEd.onKey(e)) return;          // v52: ↑ ↓ Enter Tab Esc son para la lista de sugerencias si está abierta
    const k = e.key;
    if (k === 'Enter') { e.preventDefault(); this._commitEdit({ dr: e.shiftKey ? -1 : 1, dc: 0 }); }
    else if (k === 'Tab') { e.preventDefault(); this._commitEdit({ dr: 0, dc: e.shiftKey ? -1 : 1 }); }
    else if (k === 'Escape') { e.preventDefault(); this._cancelEdit(); }
    else if (k === 'F2') { e.preventDefault(); this.edit.mode = this.edit.mode === 'enter' ? 'edit' : 'enter'; }
    else if (this.edit.mode === 'enter' && (k === 'ArrowUp' || k === 'ArrowDown' || k === 'ArrowLeft' || k === 'ArrowRight')) {
      e.preventDefault(); const d = { ArrowUp: [-1, 0], ArrowDown: [1, 0], ArrowLeft: [0, -1], ArrowRight: [0, 1] }[k];
      if (this._pointField() === this.ed) {                  // escribiendo una fórmula: la flecha apunta a la celda vecina
        const p = this._point && this._point.el === this.ed ? this._point : null;
        const base = p ? { r: p.r, c: p.c } : { r: this.edit.r, c: this.edit.c };
        const nr = Math.max(0, base.r + d[0]), nc = Math.max(0, Math.min(this.nCols - 1, base.c + d[1]));
        this._ensureVisible(nr, nc); this._pointInsert(this.ed, nr, nc);
        return;
      }
      this._commitEdit({ dr: d[0], dc: d[1] });
    }
  }
  _commitEdit(move) {
    const e = this.edit; if (!e) return;
    this._sgClose();
    this.edit = null; this._pointReset(); this._paintRefs('');
    const text = this.ed.value;
    this.ed.style.display = 'none';
    // v37: fórmula que era texto: al confirmarla calcula. v54: lo tecleado desde cero se lee siempre, aunque sea igual a lo que había:
    // «nov-26» tecleado sobre el TEXTO «nov-26» queda fecha, como en Excel (_applyText no hace nada si el valor no cambia). Abrir la celda
    // con F2 o doble clic y confirmarla sin cambiar nada no la toca (F2 dentro del editor cambia el modo, por eso no se mira el modo).
    if (text !== e.orig || e.fresh || this._isTextFormulaAt(e.r, e.c)) this._applyText(e.r, e.c, text);
    this._focusKb();
    this._updateBar();
    if (move) this._move(move.dr, move.dc);
  }
  _cancelEdit() { if (!this.edit) return; this._sgClose(); this.edit = null; this._pointReset(); this._paintRefs(''); this.ed.style.display = 'none'; this._focusKb(); this._updateBar(); }
  _commitBar() {
    if (this.opts.readOnly || !this.barDirty || !this.sh) { this.barDirty = false; return; }
    this.barDirty = false;
    const m = this.sh.mergeAt(this.anchor.r, this.anchor.c);
    const r = m ? m.r0 : this.anchor.r, c = m ? m.c0 : this.anchor.c;
    if (this.bar.value !== this._rawText(r, c) || this._isTextFormulaAt(r, c) || this._retypedAsValue(r, c, this.bar.value)) this._applyText(r, c, this.bar.value);
  }
  /** v54: la celda tiene un TEXTO y lo escrito (igual a ese texto) se lee como número, fecha o VERDADERO: se guarda como tal, como al teclearlo. */
  _retypedAsValue(r, c, text) {
    const cur = this.eng.raw(this.sid, r, c);
    if (typeof cur !== 'string' || cur[0] === '=') return false;
    return typeof parseInput(text, this.eng.styles[this.sh.styleAt(r, c)] || EMPTY).raw !== 'string';
  }
  _applyText(r, c, text) {
    if (this.opts.readOnly) return;
    const sid = this.sid, sh = this.sh, eng = this.eng;
    const stId = sh.styleAt(r, c), st = eng.styles[stId] || EMPTY;
    let { raw, nf } = parseInput(text, st);
    // v40: solo siguen como texto los números con ceros a la izquierda (cuentas) o en celdas con formato Texto; un monto tecleado sobre un texto queda NÚMERO (antes no sumaba)
    if (typeof raw === 'number' && /^\d+$/.test(text.trim()) && (st.nf === '@' || (/^0\d/.test(text.trim()) && sh.textCells.has(K(r, c))))) raw = text.trim();
    // v40: en una celda con formato %, «4.25» es 4,25 % (entrada automática de porcentajes de Excel); antes quedaba 425 %
    if (typeof raw === 'number' && Math.abs(raw) >= 1 && st.nf && /%/.test(st.nf) && !/%/.test(text)) raw = raw / 100;
    const cur = eng.raw(sid, r, c);
    if (raw === cur && !(typeof raw === 'string' && raw[0] === '=' && sh.textCells.has(K(r, c)))) return;
    let changes;
    const ext = (raw !== null && !(typeof raw === 'string' && raw[0] === '=') && !this.xdraft) ? this._planExtend(r, c) : [];
    try {
      if (ext.length) {      // v40: valor + fórmulas de la fila en un solo paso (un solo Deshacer)
        changes = eng._changes(eng.hf.batch(() => { eng.set(sid, r, c, raw); for (const x of ext) eng.set(sid, r, x.c, x.f); }));
        for (const x of ext) sh.setStyle(r, x.c, sh.styleAt(r - 1, x.c));
      } else changes = eng.set(sid, r, c, raw);
    } catch (err) { this._toast('No se pudo guardar: ' + err.message); return; }
    const useNf = (!st.nf || st.nf === 'General') ? this._inferNf(r, c, raw, nf, text) : null;
    if (useNf) sh.setStyle(r, c, eng.deriveStyle(stId, { nf: useNf }));
    this._afterChange(changes);
  }
  /**
   * Formato de número para lo que se acaba de teclear en una celda SIN formato: el de la celda de arriba en la misma columna (la más cercana con contenido o con formato,
   * hasta 60 filas) —igual que Excel al seguir una lista—, así las fechas quedan como fechas y los montos como dólares con centavos en las filas nuevas.
   * Una fecha tecleada usa el formato de fecha de la columna; un número o una fórmula, el de números (dólares, decimales, %); con «$» tecleado y sin
   * nada arriba se usa dólares con dos decimales.
   */
  _inferNf(r, c, raw, nfTyped, text) {
    const isNum = typeof raw === 'number', isFormula = typeof raw === 'string' && raw[0] === '=';
    if (isNum || isFormula) {
      for (let k = r - 1; k >= 0 && k >= r - 60; k--) {
        const v = this.eng.raw(this.sid, k, c);
        const above = (this.eng.styles[this.sh.styleAt(k, c)] || EMPTY).nf;
        const hasNf = !!above && above !== 'General' && above !== '@';
        const blank = v === null || v === undefined || v === '';
        if (blank && !hasNf) continue;                                           // fila en blanco y sin formato: se sigue buscando hacia arriba
        if (hasNf) {                                                             // con contenido o con el formato ya puesto (filas preparadas)
          const dateAbove = isDateFormat(above);
          if (nfTyped) return dateAbove ? above : nfTyped;                      // fecha tecleada: formato de fecha de la columna
          if (!dateAbove) return above;                                          // número o fórmula: formato numérico de la columna
        }
        break;                                                                   // la columna usa formato General: no se busca más lejos
      }
    }
    if (nfTyped) return nfTyped;
    if (isNum && /^[-+]?\s*\$/.test(String(text).trim())) return '$#,##0.00';      // «$12.5» sin nada arriba: dólares con centavos
    return undefined;
  }
  /** steps = cuántas operaciones del motor hizo este cambio (rellenar pega fila por fila): Deshacer las revierte todas juntas. */
  _afterChange(changes, { fromUndo = false, steps = 1, dirty = null } = {}) {
    this._sgCache = null; this._sgMonthCol = null;           // v52: lo escrito cuenta para las próximas sugerencias
    if (!fromUndo) { this._pushHist({ hf: true, steps, dirty }); this._redoN = []; }   // v45: dirty = hojas que tocó un «mover» (para guardarlas también al deshacer)
    this._relayoutIfGrown();
    this._paint(true); this._paintSel(); this._updateBar(); this._updateStatus();
    this.opts.onChange({ sid: this.sid, changes });
  }
  /**
   * v40: como Excel («Extender formatos y fórmulas de rangos de datos»). Al escribir un dato en la fila r, cada columna vacía de esa fila
   * recibe la fórmula de la fila de arriba si esa fórmula se repite (misma forma, desplazada) en al menos 3 de las 5 filas anteriores.
   * Así el saldo o el acumulado sigue solo cuando se acaban las filas preparadas. La fila de arriba debe ser una fila con datos.
   */
  _planExtend(r, c) {
    const eng = this.eng, sid = this.sid, sh = this.sh, out = [];
    if (r < 3 || this.opts.readOnly) return out;
    let hasData = false;
    for (let k = 0; k < sh.cols && !hasData; k++) { const x = eng.raw(sid, r - 1, k); if (x !== null && x !== '' && !(typeof x === 'string' && x[0] === '=' && !sh.textCells.has(K(r - 1, k)))) hasData = true; }
    if (!hasData) return out;
    for (let c2 = 0; c2 < sh.cols; c2++) {
      if (c2 === c || eng.raw(sid, r, c2) !== null || sh.mergeAt(r, c2)) continue;
      if (!eng.isFormula(sid, r - 1, c2)) continue;
      const top = eng.raw(sid, r - 1, c2); let n = 1;
      for (let k = r - 2; k >= Math.max(0, r - 5); k--) if (eng.isFormula(sid, k, c2) && shiftRows(eng.raw(sid, k, c2), r - 1 - k) === top) n++;
      if (n >= 3) out.push({ c: c2, f: shiftRows(top, 1) });
    }
    return out;
  }
  _clearSel() {
    if (this.opts.readOnly) return;
    const R = this._rect();
    const ch = this.eng.clear(this.sid, R.r0, R.c0, R.r1, R.c1);
    this._afterChange(ch);
  }
  _undo() {
    if (this.opts.readOnly) return;
    const h = this._hist && this._hist.length ? this._hist.pop() : null;
    if (!h) { this._toast('Nada que deshacer en esta hoja'); return; }      // v40: sin historial propio NO se deshace lo último hecho en otra hoja o en Anotar
    if (h && h.fmt) { for (const [r, c, s] of h.fmt) this.sh.setStyle(r, c, s); this._afterFormat(); return; }   // el último cambio fue de formato
    const n = h && h.hf && h.steps > 1 ? h.steps : 1;
    let all = null;
    try { for (let i = 0; i < n; i++) { const ch = this.eng.undo(); if (ch === null) break; all = (all || []).concat(ch); } }
    catch (err) { this._historyFailed('deshacer', err); return; }
    if (all === null) { this._toast('Nada que deshacer'); return; }
    // v45: deshacer un «mover» devuelve también fórmulas de otras hojas cuyo valor no cambió (CONSOL vuelve a la celda de antes): se guardan
    if (h.dirty) for (const s of h.dirty) this.eng.dirty.add(s);
    (this._redoN || (this._redoN = [])).push(h.dirty ? { n, dirty: h.dirty } : n);
    this._afterChange(all, { fromUndo: true });
  }
  _redo() {
    if (this.opts.readOnly) return;
    if (!(this._redoN && this._redoN.length)) { this._toast('Nada que rehacer en esta hoja'); return; }   // v40
    const x = this._redoN.pop(), n = typeof x === 'number' ? x : x.n, dirty = typeof x === 'number' ? null : x.dirty;
    let all = null;
    try { for (let i = 0; i < n; i++) { const ch = this.eng.redo(); if (ch === null) break; all = (all || []).concat(ch); } }
    catch (err) { this._historyFailed('rehacer', err); return; }
    if (all === null) { this._toast('Nada que rehacer'); return; }
    if (dirty) for (const s of dirty) this.eng.dirty.add(s);
    this._pushHist({ hf: true, steps: n, dirty });                           // vuelve a quedar para Deshacer, en su orden
    this._afterChange(all, { fromUndo: true });
  }
  /**
   * v54: el motor no pudo deshacer o rehacer todo (a HyperFormula le pasa al deshacer algunos «mover» a otra hoja sobre celdas que usan
   * fórmulas). No se sigue deshaciendo (dañaría más). Si el motor quedó a medio cambiar (`broken`), no se guarda nada de él y la app
   * vuelve a lo último guardado (`onBroken`).
   */
  _historyFailed(what, err) {
    this.eng.clearHistory(); this._hist = []; this._redoN = [];
    const broken = this._brokenEngine(what);                 // antes de repintar: con el motor a medias, leer una celda puede fallar
    try { this._paint(true); this._paintSel(); this._updateBar(); this._updateStatus(); } catch (e) { if (!broken) throw e; }
    if (!broken) this._toast('No se pudo ' + what + ' (' + (err && err.message ? err.message : err) + ').');
  }
  /** v54: con el motor a medio cambiar la hoja deja de aceptar cambios y se avisa a la app (que recarga lo guardado). */
  _brokenEngine(what) {
    if (!this.eng.broken) return false;
    this.opts.readOnly = true; this.clip = null;
    if (this.edit) { try { this._cancelEdit(); } catch (e) { /* nada */ } }
    if (typeof this.opts.onBroken === 'function') this.opts.onBroken(what);
    else this._toast('No se pudo ' + what + '. Recarga la app: lo que se ve quedó a medias y no se va a guardar.');
    return true;
  }
  _pushHist(x) { if (!this._hist) this._hist = []; this._hist.push(x); if (this._hist.length > 200) this._hist.shift(); }

  /* ----------------------------------------------------------------- formato: negrita y colores (para conciliar) */
  /** Aplica cambios de estilo a lo seleccionado (valor undefined = quitar). Se deshace con Deshacer o Ctrl+Z. */
  _format(patch) {
    if (this.opts.readOnly || !this.sh) return;
    const R = this._rect();
    if ((R.r1 - R.r0 + 1) * (R.c1 - R.c0 + 1) > 300000) { this._toast('La selección es demasiado grande para darle formato'); return; }
    const prev = [];
    for (let r = R.r0; r <= R.r1; r++) for (let c = R.c0; c <= R.c1; c++) {
      const s = this.sh.styleAt(r, c), ns = this.eng.deriveStyle(s, patch);
      if (ns !== s) { prev.push([r, c, s]); this.sh.setStyle(r, c, ns); }
    }
    if (!prev.length) return;
    this._pushHist({ fmt: prev });
    this._afterFormat();
  }
  _afterFormat() { this._relayoutIfGrown(); this._paint(true); this._paintSel(); this.opts.onChange({ sid: this.sid, changes: [], format: true }); }
  _toggleBold() {
    if (this.opts.readOnly || !this.sh) return;
    const R = this._rect(); let all = true;
    for (let r = R.r0; r <= R.r1 && all; r++) for (let c = R.c0; c <= R.c1 && all; c++) if (!(this.eng.styles[this.sh.styleAt(r, c)] || {}).b) all = false;
    this._format({ b: all ? undefined : true });
  }
  /** Paleta de colores (letra o relleno) junto al botón. */
  _palette(kind) {
    if (this.opts.readOnly) return;
    if (this._pal) { const same = this._pal.dataset.kind === kind; this._pal.remove(); this._pal = null; if (same) return; }
    const colors = kind === 'fc'
      ? [['#000000', 'Negro'], ['#C00000', 'Rojo'], ['#E36C09', 'Naranja'], ['#00803C', 'Verde'], ['#0070C0', 'Azul'], ['#7030A0', 'Morado'], ['#808080', 'Gris']]
      : [['#FFFF00', 'Amarillo'], ['#C6EFCE', 'Verde claro'], ['#FFC7CE', 'Rojo claro'], ['#FCE4D6', 'Naranja claro'], ['#DDEBF7', 'Azul claro'], ['#E4DFEC', 'Morado claro'], ['#D9D9D9', 'Gris']];
    const pal = document.createElement('div');
    pal.className = 'fxg-pal'; pal.dataset.kind = kind; pal.setAttribute('role', 'menu');
    pal.setAttribute('aria-label', kind === 'fc' ? 'Color de letra' : 'Color de relleno');
    const add = (val, label, inner) => {
      const b = document.createElement('button'); b.type = 'button'; b.title = label; b.setAttribute('aria-label', label); b.setAttribute('role', 'menuitem');
      if (inner) b.textContent = inner; else b.style.background = val;
      if (val) b.dataset.color = val;
      b.addEventListener('click', () => { pal.remove(); this._pal = null; this._format({ [kind]: val || undefined }); this._focusKb(); });
      pal.append(b);
    };
    for (const [v, l] of colors) add(v, l);
    add(null, kind === 'fc' ? 'Letra normal' : 'Sin relleno', 'Ninguno');
    const btn = this.tools && this.tools.querySelector('button[data-act="' + kind + '"]');
    const rc = btn ? btn.getBoundingClientRect() : { left: 10, bottom: 60 };
    pal.style.left = Math.max(6, Math.min(rc.left, window.innerWidth - 230)) + 'px';
    pal.style.top = (rc.bottom + 4) + 'px';
    document.body.append(pal); this._pal = pal;
    const away = (e) => {
      if (!pal.isConnected) { document.removeEventListener('pointerdown', away, true); return; }
      if (!pal.contains(e.target) && !(btn && btn.contains(e.target))) { pal.remove(); if (this._pal === pal) this._pal = null; document.removeEventListener('pointerdown', away, true); }
    };
    setTimeout(() => document.addEventListener('pointerdown', away, true), 0);
  }

  /**
   * Bordes de lo seleccionado, como en Excel (rayas finas, las mismas que ya traía el libro):
   *   'b' raya abajo (borde inferior del rango) · 't' raya arriba (borde superior) · 'tb' arriba y abajo · 'all' todos los bordes ·
   *   'box' contorno (solo el borde exterior) · 'none' sin bordes (quita también la raya de la celda vecina que toca lo seleccionado).
   * Se guardan en el estilo de cada celda (bd = lados 't', 'b', 'l', 'r') y se deshacen con Deshacer o Ctrl+Z.
   */
  _borders(kind) {
    if (this.opts.readOnly || !this.sh) return;
    const R = this._rect();
    if ((R.r1 - R.r0 + 1) * (R.c1 - R.c0 + 1) > 300000) { this._toast('La selección es demasiado grande para darle formato'); return; }
    const prev = [], seen = new Set();
    const setBd = (r, c, add, del) => {
      if (r < 0 || c < 0) return;
      const s = this.sh.styleAt(r, c), st = this.eng.styles[s] || {};
      const cur = typeof st.bd === 'string' ? st.bd : '';
      const next = 'tblr'.split('').filter((ch) => (cur.includes(ch) && !del.includes(ch)) || add.includes(ch)).join('');
      if (next === 'tblr'.split('').filter((ch) => cur.includes(ch)).join('')) return;
      const ns = this.eng.deriveStyle(s, { bd: next || undefined });
      if (ns === s) return;
      const k = r + ',' + c;
      if (!seen.has(k)) { seen.add(k); prev.push([r, c, s]); }
      this.sh.setStyle(r, c, ns);
    };
    for (let r = R.r0; r <= R.r1; r++) for (let c = R.c0; c <= R.c1; c++) {
      const top = r === R.r0, bot = r === R.r1, left = c === R.c0, right = c === R.c1;
      if (kind === 'b') { if (bot) setBd(r, c, 'b', ''); }
      else if (kind === 't') { if (top) setBd(r, c, 't', ''); }
      else if (kind === 'tb') { if (top || bot) setBd(r, c, (top ? 't' : '') + (bot ? 'b' : ''), ''); }
      else if (kind === 'all') setBd(r, c, 'tblr', '');
      else if (kind === 'box') { if (top || bot || left || right) setBd(r, c, (top ? 't' : '') + (bot ? 'b' : '') + (left ? 'l' : '') + (right ? 'r' : ''), ''); }
      else if (kind === 'none') {
        setBd(r, c, '', 'tblr');
        if (top) setBd(r - 1, c, '', 'b');
        if (bot) setBd(r + 1, c, '', 't');
        if (left) setBd(r, c - 1, '', 'r');
        if (right) setBd(r, c + 1, '', 'l');
      }
    }
    if (!prev.length) return;
    this._pushHist({ fmt: prev });
    this._afterFormat();
  }
  /** v44: aplica un formato de número a lo seleccionado (nf vacío = General). Solo cambia cómo se ve; el valor y las fórmulas no cambian. Se deshace con Ctrl+Z. */
  _numFormat(nf) {
    if (this.opts.readOnly) return;
    const R = this._rect(), prev = [];
    for (let r = R.r0; r <= R.r1; r++) for (let c = R.c0; c <= R.c1; c++) {
      const s = this.sh.styleAt(r, c), ns = this.eng.deriveStyle(s, { nf: nf || undefined });
      if (ns === s) continue;
      prev.push([r, c, s]); this.sh.setStyle(r, c, ns);
    }
    if (!prev.length) return;
    this._pushHist({ fmt: prev });
    this._afterFormat();
  }
  /** v44: menú «Formato de número» junto al botón (misma forma que el de bordes). */
  _numMenu() {
    if (this.opts.readOnly) return;
    if (this._pal) { const same = this._pal.dataset.kind === 'nf'; this._pal.remove(); this._pal = null; if (same) return; }
    const items = [['$#,##0.00', 'Dólares con centavos', '$1,234.50'], ['$#,##0', 'Dólares sin centavos', '$1,235'],
      ['#,##0.00', 'Número con decimales', '1,234.50'], ['#,##0', 'Número sin decimales', '1,235'],
      ['0%', 'Porcentaje', '4%'], ['0.00%', 'Porcentaje con decimales', '4.25%'],
      ['dd/mm/yyyy', 'Fecha', '15/11/2026'], ['mmm-yy', 'Mes y año', 'nov-26'], ['', 'General (sin formato)', '1234.5']];
    const menu = document.createElement('div');
    menu.className = 'fxg-pal fxg-bdm fxg-nfm'; menu.dataset.kind = 'nf'; menu.setAttribute('role', 'menu'); menu.setAttribute('aria-label', 'Formato de número');
    const close = () => { menu.remove(); if (this._pal === menu) this._pal = null; document.removeEventListener('pointerdown', away, true); };
    for (const [nf, label, sample] of items) {
      const b = document.createElement('button'); b.type = 'button'; b.setAttribute('role', 'menuitem'); b.dataset.nf = nf;
      const l = document.createElement('span'); l.textContent = label; const s = document.createElement('span'); s.className = 'fxg-nfs'; s.textContent = sample;
      b.append(l, s);
      b.addEventListener('click', () => { close(); this._numFormat(nf); this._focusKb(); });
      menu.append(b);
    }
    menu.addEventListener('keydown', (e) => {
      const list = [...menu.querySelectorAll('button')], i = list.indexOf(document.activeElement);
      if (e.key === 'Escape') { e.preventDefault(); e.stopPropagation(); close(); this._focusKb(); }
      else if (e.key === 'ArrowDown') { e.preventDefault(); list[(i + 1) % list.length].focus(); }
      else if (e.key === 'ArrowUp') { e.preventDefault(); list[(i - 1 + list.length) % list.length].focus(); }
    });
    const btn = this.tools && this.tools.querySelector('button[data-act="nf"]');
    const rc = btn ? btn.getBoundingClientRect() : { left: 10, bottom: 60 };
    menu.style.left = Math.max(6, Math.min(rc.left, window.innerWidth - 290)) + 'px';
    menu.style.top = Math.min(rc.bottom + 4, Math.max(6, window.innerHeight - 430)) + 'px';
    document.body.append(menu); this._pal = menu;
    const away = (e) => {
      if (!menu.isConnected) { document.removeEventListener('pointerdown', away, true); return; }
      if (!menu.contains(e.target) && !(btn && btn.contains(e.target))) close();
    };
    setTimeout(() => document.addEventListener('pointerdown', away, true), 0);
    const first = menu.querySelector('button'); if (first) try { first.focus({ preventScroll: true }); } catch (e) { /* nada */ }
  }
  /** Menú «Bordes» junto al botón (como la paleta de colores). */
  _borderMenu() {
    if (this.opts.readOnly) return;
    if (this._pal) { const same = this._pal.dataset.kind === 'bd'; this._pal.remove(); this._pal = null; if (same) return; }
    const icon = (sides, inner) => '<svg viewBox="0 0 20 20" width="20" height="20" aria-hidden="true" focusable="false">' +
      '<rect x="3" y="3" width="14" height="14" fill="none" stroke="#b5bdc1" stroke-dasharray="2 2"/>' +
      (inner ? '<path d="M10 3v14M3 10h14" stroke="#1d2b2e" stroke-width="1.6"/>' : '') +
      (sides.includes('t') ? '<path d="M2 3h16" stroke="#1d2b2e" stroke-width="2.2"/>' : '') +
      (sides.includes('b') ? '<path d="M2 17h16" stroke="#1d2b2e" stroke-width="2.2"/>' : '') +
      (sides.includes('l') ? '<path d="M3 2v16" stroke="#1d2b2e" stroke-width="2.2"/>' : '') +
      (sides.includes('r') ? '<path d="M17 2v16" stroke="#1d2b2e" stroke-width="2.2"/>' : '') + '</svg>';
    const items = [['b', 'Raya abajo', icon('b')], ['t', 'Raya arriba', icon('t')], ['tb', 'Raya arriba y abajo', icon('tb')],
      ['all', 'Todos los bordes', icon('tblr', true)], ['box', 'Contorno', icon('tblr')], ['none', 'Sin bordes', icon('')]];
    const menu = document.createElement('div');
    menu.className = 'fxg-pal fxg-bdm'; menu.dataset.kind = 'bd'; menu.setAttribute('role', 'menu'); menu.setAttribute('aria-label', 'Bordes');
    const close = () => { menu.remove(); if (this._pal === menu) this._pal = null; document.removeEventListener('pointerdown', away, true); };
    for (const [kind, label, svg] of items) {
      const b = document.createElement('button'); b.type = 'button'; b.setAttribute('role', 'menuitem'); b.dataset.bd = kind;
      b.innerHTML = svg + '<span>' + label + '</span>';
      b.addEventListener('click', () => { close(); this._borders(kind); this._focusKb(); });
      menu.append(b);
    }
    menu.addEventListener('keydown', (e) => {
      const list = [...menu.querySelectorAll('button')], i = list.indexOf(document.activeElement);
      if (e.key === 'Escape') { e.preventDefault(); e.stopPropagation(); close(); this._focusKb(); }
      else if (e.key === 'ArrowDown') { e.preventDefault(); list[(i + 1) % list.length].focus(); }
      else if (e.key === 'ArrowUp') { e.preventDefault(); list[(i - 1 + list.length) % list.length].focus(); }
    });
    const btn = this.tools && this.tools.querySelector('button[data-act="bd"]');
    const rc = btn ? btn.getBoundingClientRect() : { left: 10, bottom: 60 };
    menu.style.left = Math.max(6, Math.min(rc.left, window.innerWidth - 230)) + 'px';
    menu.style.top = (rc.bottom + 4) + 'px';
    document.body.append(menu); this._pal = menu;
    const away = (e) => {
      if (!menu.isConnected) { document.removeEventListener('pointerdown', away, true); return; }
      if (!menu.contains(e.target) && !(btn && btn.contains(e.target))) close();
    };
    setTimeout(() => document.addEventListener('pointerdown', away, true), 0);
    const first = menu.querySelector('button'); if (first) try { first.focus({ preventScroll: true }); } catch (e) { /* nada */ }
  }

  /* ----------------------------------------------------------------- rellenar */
  _fillDown() {
    if (this.opts.readOnly) return;
    const R = this._rect(); let ch = [];
    let steps = 1;
    if (R.r0 === R.r1) { if (R.r0 === 0) return; ch = this.eng.copyPaste(this.sid, R.r0 - 1, R.c0, R.r0 - 1, R.c1, this.sid, R.r0, R.c0); }
    else { steps = R.r1 - R.r0; for (let r = R.r0 + 1; r <= R.r1; r++) ch = ch.concat(this.eng.copyPaste(this.sid, R.r0, R.c0, R.r0, R.c1, this.sid, r, R.c0)); }
    this._afterChange(ch, { steps });
  }
  _fillRight() {
    if (this.opts.readOnly) return;
    const R = this._rect(); let ch = [];
    let steps = 1;
    if (R.c0 === R.c1) { if (R.c0 === 0) return; ch = this.eng.copyPaste(this.sid, R.r0, R.c0 - 1, R.r1, R.c0 - 1, this.sid, R.r0, R.c0); }
    else { steps = R.c1 - R.c0; for (let c = R.c0 + 1; c <= R.c1; c++) ch = ch.concat(this.eng.copyPaste(this.sid, R.r0, R.c0, R.r1, R.c0, this.sid, R.r0, c)); }
    this._afterChange(ch, { steps });                       // v54: un Deshacer deshace todas las columnas (antes solo la última)
  }
  _doFill(src, tgt) {
    if (this.opts.readOnly) return;
    let ch = [];
    let steps = 0;
    if (tgt.r1 > src.r1) {
      const rows = src.r1 - src.r0 + 1;
      for (let r = src.r1 + 1; r <= tgt.r1; r++) { const s = src.r0 + ((r - src.r1 - 1) % rows); ch = ch.concat(this.eng.copyPaste(this.sid, s, src.c0, s, src.c1, this.sid, r, src.c0)); steps++; }
    } else if (tgt.c1 > src.c1) {
      const cols = src.c1 - src.c0 + 1;
      for (let c = src.c1 + 1; c <= tgt.c1; c++) { const s = src.c0 + ((c - src.c1 - 1) % cols); ch = ch.concat(this.eng.copyPaste(this.sid, src.r0, s, src.r1, s, this.sid, src.r0, c)); steps++; }
    }
    if (!steps) return;
    this.anchor = { r: tgt.r0, c: tgt.c0 }; this.focus = { r: tgt.r1, c: tgt.c1 };
    this._afterChange(ch, { steps }); this._afterSelect(false);
  }

  /* ---------------------------------------------------------------- portapapeles */
  _selText(R) {
    const lines = [];
    for (let r = R.r0; r <= R.r1; r++) {
      if (this.sh.hiddenRows.has(r)) continue;
      const cells = [];
      for (let c = R.c0; c <= R.c1; c++) {
        if (this.sh.hiddenCols.has(c)) continue;
        const f = fmtCell(this.eng.value(this.sid, r, c), this.eng.styles[this.sh.styleAt(r, c)]);
        cells.push(f.t.replace(/[\t\r\n]+/g, ' '));
      }
      lines.push(cells.join('\t'));
    }
    return lines.join('\n');
  }
  get clip() { return CLIP && CLIP.eng === this.eng ? CLIP : null; }
  set clip(v) { CLIP = v ? { ...v, eng: this.eng } : null; }
  _setClip(cut) {
    const R = this._rect(); const text = this._selText(R);
    this.clip = { sid: this.sid, ...R, text, cut };
    this._paintSel();
    return text;
  }
  _onCopy(e, cut) {
    e.preventDefault();
    if (cut && this.opts.readOnly) cut = false;
    const text = this._setClip(cut);
    e.clipboardData.setData('text/plain', text);
  }
  async _copyButton() {
    const text = this._setClip(false);
    try { await navigator.clipboard.writeText(text); this._toast('Copiado'); } catch (err) { this._toast('Copiado dentro de la app (el navegador no dio acceso al portapapeles)'); }
  }
  /** v45: «Cortar» en la barra (celular y tableta, sin Ctrl+X): marca lo seleccionado para MOVERLO con «Pegar». */
  async _cutButton() {
    if (this.opts.readOnly) return;
    const text = this._setClip(true);
    try { await navigator.clipboard.writeText(text); } catch (err) { /* al pegar se usa lo cortado dentro de la app */ }
    this._toast('Cortado: elige dónde va y toca Pegar');
  }
  async _pasteButton() {
    if (this.opts.readOnly) return;                // sin pegar (y sin pedir permiso para leer el portapapeles)
    let text = null;
    try { text = await navigator.clipboard.readText(); } catch (err) { text = null; }
    if (text == null && this.clip) text = this.clip.text;
    if (text == null) { this._toast('No pude leer el portapapeles: usa Ctrl+V'); return; }
    this._paste(text);
  }
  _paste(text) {
    if (this.opts.readOnly || !this.sh || text == null) return;
    const R = this._rect(); let ch = [];
    let steps = 1;
    let moved = null;
    if (this.clip && clipNorm(text) === clipNorm(this.clip.text)) {      // v40: se compara sin los «\r» que añade Windows
      const k = this.clip, rows = k.r1 - k.r0 + 1, cols = k.c1 - k.c0 + 1;
      if (k.cut) {
        // v45: cortar y pegar = MOVER, como Excel: las fórmulas movidas NO cambian sus referencias (=I44+J44 sigue igual en otra fila), las
        // fórmulas que las usaban las siguen a su nuevo lugar y el formato viaja con ellas. Se pega una sola vez, en la esquina elegida.
        if (k.sid === this.sid && k.r0 === R.r0 && k.c0 === R.c0) { this.clip = null; this._paintSel(); return; }   // v54: en su mismo lugar no se mueve nada (el motor fallaba al deshacerlo)
        let res;
        try { res = this.eng.moveRange(k.sid, k.r0, k.c0, k.r1, k.c1, this.sid, R.r0, R.c0); }
        catch (err) {
          // v54: el motor quedó a medio mover: la app avisa y vuelve a lo guardado (de esto no se guarda nada)
          if (this._brokenEngine('mover')) { try { this._paint(true); this._paintSel(); } catch (e) { /* el aviso ya salió */ } return; }
          // v54: «no se puede mover» no cambió nada y el corte se conserva para pegarlo en otro lugar; con otro error, por si acaso, se olvida
          if (!(err && err.untouched)) { this.clip = null; this._paint(true); this._paintSel(); }
          this._toast('No se pudo mover: ' + (err && err.message ? err.message : err)); return;
        }
        ch = res.changes; moved = res.sids;
        this.clip = null;
        this.anchor = { r: R.r0, c: R.c0 }; this.focus = { r: R.r0 + rows - 1, c: R.c0 + cols - 1 };
      } else {
        const tr = Math.max(1, Math.floor((R.r1 - R.r0 + 1) / rows)), tc = Math.max(1, Math.floor((R.c1 - R.c0 + 1) / cols));
        steps = 0;
        for (let i = 0; i < tr; i++) for (let j = 0; j < tc; j++) { ch = ch.concat(this.eng.copyPaste(k.sid, k.r0, k.c0, k.r1, k.c1, this.sid, R.r0 + i * rows, R.c0 + j * cols)); steps++; }
        this.anchor = { r: R.r0, c: R.c0 }; this.focus = { r: R.r0 + tr * rows - 1, c: R.c0 + tc * cols - 1 };
      }
    } else {
      const lines = text.replace(/\r\n?/g, '\n').replace(/\n$/, '').split('\n');
      const matrix = []; const styleFix = [];
      lines.forEach((ln, i) => {
        const row = ln.split('\t').map((cell, j) => {
          const st = this.eng.styles[this.sh.styleAt(R.r0 + i, R.c0 + j)] || EMPTY;
          const p = parseInput(cell.trim() === '' ? '' : cell, st);
          const useNf = (!st.nf || st.nf === 'General') ? this._inferNf(R.r0 + i, R.c0 + j, p.raw, p.nf, cell) : null;
          if (useNf) styleFix.push([R.r0 + i, R.c0 + j, useNf]);
          return p.raw;
        });
        matrix.push(row);
      });
      if (!matrix.length) return;
      const width = Math.max(...matrix.map(r => r.length));
      matrix.forEach(r => { while (r.length < width) r.push(null); });
      ch = this.eng.setMatrix(this.sid, R.r0, R.c0, matrix);
      for (const [r, c, nf] of styleFix) this.sh.setStyle(r, c, this.eng.deriveStyle(this.sh.styleAt(r, c), { nf }));
      this.anchor = { r: R.r0, c: R.c0 }; this.focus = { r: R.r0 + matrix.length - 1, c: R.c0 + width - 1 };
    }
    this._afterChange(ch, { steps: Math.max(1, steps), dirty: moved }); this._afterSelect(false);
  }

  /* ------------------------------------------------------------------ varios */
  _tool(act) {
    if (act === 'zin') return this.setZoom(this.zoom + 0.1);
    if (act === 'zout') return this.setZoom(this.zoom - 0.1);
    if (act === 'end') return this.goEnd();
    if (this.xdraft) { this._toast('Primero termina la fórmula: «Listo» la guarda y «Cancelar» la deja como estaba.'); return; }   // v37
    if (act === 'find') { if (this.opts.onFind) this.opts.onFind(); return; }
    if (act === 'copy') return this._copyButton();
    if (act === 'cut') return this._cutButton();
    if (act === 'paste') return this._pasteButton();
    if (act === 'undo') return this._undo();
    if (act === 'redo') return this._redo();
    if (act === 'fill') return this._fillDown();
    if (act === 'clear') return this._clearSel();
    if (act === 'bold') return this._toggleBold();
    if (act === 'fc' || act === 'bg') return this._palette(act);
    if (act === 'bd') return this._borderMenu();
    if (act === 'nf') return this._numMenu();
    if (act === 'unfmt') return this._format({ b: undefined, fc: undefined, bg: undefined });
  }
  _toast(msg) { if (this.opts.onToast) this.opts.onToast(msg); else { this.stL.textContent = msg; clearTimeout(this._tt); this._tt = setTimeout(() => this._updateStatus(), 2500); } }
}
