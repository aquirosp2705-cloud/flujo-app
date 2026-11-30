/* voice.js — «Consumo por voz» (v46): anotar un consumo de la Tarjeta Pichincha conversando, en el iPhone o el iPad.
 *
 * La app pregunta en voz alta cada campo del formulario de la tarjeta (mes, categoría o comercio, detalle, monto y ajuste),
 * escucha la respuesta, lee el resumen y, con un «sí», guarda con el MISMO formulario de «Anotar» (quick.js → tcpich.add):
 * mismas validaciones, misma fila, mismo Deshacer. En la laptop no se ofrece (ahí se anota a mano).
 *
 * Tres capas:
 *   1) Lógica pura (sin navegador; se prueba en Node): parseSpokenAmount, parseYesNo, parseSpokenMonth, matchCategory,
 *      sayMoney y createTcpDialog, la conversación como máquina de estados: question() → {key, say, show, hint};
 *      answer(texto, alternativas) → {action, say}.
 *   2) Voz del navegador: reconocimiento (webkitSpeechRecognition: Safari en iPhone/iPad, Chrome) y síntesis (speechSynthesis).
 *      Si el navegador no deja escuchar, se responde escribiendo o con el micrófono del teclado: la conversación es la misma.
 *   3) Ventana: openVoiceEntry(ctx) · voiceButton(ctx) · canOfferVoice().
 */
import { el, money } from './ui.js';
import { getForm, monthNum, monthStart, serialToYmd, round2 } from './quick.js';

/* ================================================================== 1. lógica pura */
const MESES = ['enero', 'febrero', 'marzo', 'abril', 'mayo', 'junio', 'julio', 'agosto', 'septiembre', 'octubre', 'noviembre', 'diciembre'];
const COMBINING = new RegExp('[\\u0300-\\u036f]', 'g');
/** sin tildes, minúsculas y espacios simples */
export const normText = (t) => String(t ?? '').normalize('NFD').replace(COMBINING, '').toLowerCase().replace(/\s+/g, ' ').trim();
/** lo dictado sin el punto final ni los signos de apertura que agrega el reconocedor («Supermercado.» → «Supermercado») */
export const cleanSaid = (t) => String(t ?? '').replace(/\s+/g, ' ').trim().replace(/^[¡¿"«]+/, '').replace(/[.,;:!?"»]+$/, '').trim();
const cap = (s) => (s ? s.charAt(0).toUpperCase() + s.slice(1) : s);

const WORDS = {
  cero: 0, un: 1, uno: 1, una: 1, dos: 2, tres: 3, cuatro: 4, cinco: 5, seis: 6, siete: 7, ocho: 8, nueve: 9, diez: 10,
  once: 11, doce: 12, trece: 13, catorce: 14, quince: 15, dieciseis: 16, diecisiete: 17, dieciocho: 18, diecinueve: 19,
  veinte: 20, veintiun: 21, veintiuno: 21, veintiuna: 21, veintidos: 22, veintitres: 23, veinticuatro: 24, veinticinco: 25,
  veintiseis: 26, veintisiete: 27, veintiocho: 28, veintinueve: 29, treinta: 30, cuarenta: 40, cincuenta: 50, sesenta: 60,
  setenta: 70, ochenta: 80, noventa: 90, cien: 100, ciento: 100, doscientos: 200, doscientas: 200, trescientos: 300, trescientas: 300,
  cuatrocientos: 400, cuatrocientas: 400, quinientos: 500, quinientas: 500, seiscientos: 600, seiscientas: 600, setecientos: 700,
  setecientas: 700, ochocientos: 800, ochocientas: 800, novecientos: 900, novecientas: 900, mil: 1000, millon: 1e6, millones: 1e6,
};
/** «45.30», «45,30», «1,200», «1.200», «1.234,56», «$45» → número (un solo separador seguido de 3 cifras = miles) */
function digitToken(t) {
  t = t.replace(/^\$/, '');
  const dot = t.includes('.'), com = t.includes(',');
  if (dot && com) { const dec = t.lastIndexOf('.') > t.lastIndexOf(',') ? '.' : ','; return parseFloat(t.split(dec === '.' ? ',' : '.').join('').replace(dec, '.')); }
  const sep = dot ? '.' : com ? ',' : null;
  if (!sep) return parseFloat(t);
  const parts = t.split(sep);
  if (parts.some((p) => p === '')) return NaN;
  if (parts.length > 2 || parts[1].length === 3) return parseFloat(parts.join(''));
  return parseFloat(parts[0] + '.' + parts[1]);
}
/** número dicho con palabras y/o cifras → { int, extra } (extra = un número suelto al final, que son los centavos: «45 30»,
 *  «cuarenta y cinco treinta»), o null si hay algo que no es número */
function numberFrom(str) {
  const toks = String(str).split(' ').filter(Boolean);
  if (!toks.length) return null;
  let total = 0, cur = 0, any = false, extra = null, prevDigit = false;
  for (const t of toks) {
    if (t === 'y') continue;
    if (extra !== null) return null;                                   // nada después de los centavos
    let n, isDigit = false;
    if (/^\$?\d[\d.,]*$/.test(t)) { n = digitToken(t); isDigit = true; } else if (Object.prototype.hasOwnProperty.call(WORDS, t)) n = WORDS[t]; else return null;
    if (!Number.isFinite(n)) return null;
    if (!isDigit && (n === 1000 || n === 1e6)) { cur = (cur || 1) * n; total += cur; cur = 0; any = true; prevDigit = false; continue; }
    if (!any) { cur = n; any = true; prevDigit = isDigit; continue; }
    if (isDigit && prevDigit) { if (n < 100 && Number.isInteger(n)) { extra = n; continue; } return null; }
    const last = cur % 100;
    if (n >= 100 && n < 1000 && cur === 0) cur = n;                     // «mil doscientos»
    else if (n < 100 && last === 0 && (cur + total) % 1000 !== 0 && cur % 100 === 0 && cur > 0) cur += n;   // «ciento veinte»
    else if (n < 100 && cur === 0) cur = n;                             // «dos mil cuarenta»
    else if (n < 10 && last >= 20 && last % 10 === 0) cur += n;        // «cuarenta y cinco»
    else if (n < 100) extra = n;                                       // «cuarenta y cinco treinta» → 30 centavos
    else return null;
    prevDigit = isDigit;
  }
  return any ? { int: total + cur, extra } : null;
}
function parseOne(s) {
  s = ' ' + s + ' ';
  s = s.replace(/\$/g, ' $').replace(/\b(dolares|dolar|usd|centavos|centavo|ctvs)\b/g, ' ').replace(/\s+/g, ' ').trim();
  let neg = false;
  if (/^(menos|negativo)\b/.test(s)) { neg = true; s = s.replace(/^(menos|negativo)\b/, '').trim(); } else if (/^-/.test(s)) { neg = true; s = s.slice(1).trim(); }
  s = s.replace(/^\$\s*/, '');
  const m = /^(.*?)\s(con|punto|coma)\s(.*)$/.exec(s);
  const A = numberFrom(m ? m[1] : s);
  if (!A) return null;
  let value = A.int;
  if (m) {
    if (A.extra !== null) return null;
    const b = m[3].trim();
    if (m[2] !== 'con' && /^\d{1,2}$/.test(b)) value = parseFloat(A.int + '.' + b);           // «45 punto 5» = 45.5 · «45 punto 05» = 45.05
    else {
      const B = numberFrom(b);
      if (!B || B.extra !== null || !Number.isInteger(B.int) || B.int >= 100) return null;
      value = A.int + (m[2] !== 'con' && B.int < 10 ? B.int / 10 : B.int / 100);
    }
  } else if (A.extra !== null) value = A.int + A.extra / 100;
  value = round2(value);
  return neg ? -value : value;
}
const fmtNum = (v) => String(round2(v));
/**
 * Monto dicho → { value, text } o null. Entiende cifras («45.30», «$1,200», «45,30»), palabras («cuarenta y cinco con treinta»,
 * «mil doscientos»), mezclas («45 dólares con 30 centavos»), «menos 20» y sumas («42.48 más 6.01»). `text` es lo que se le pasa al
 * formulario: el número o la suma (que se guarda como fórmula, igual que al teclearla).
 */
export function parseSpokenAmount(text) {
  const s = normText(text).replace(/[−–—]/g, '-').replace(/(\d)\s*%/g, '$1');
  if (!s) return null;
  const parts = s.split(/\s+(?:mas|\+)\s+|\s*\+\s*/).filter((p) => p.trim());
  if (parts.length > 1) {
    const vals = parts.map(parseOne);
    if (vals.some((v) => v === null)) return null;
    return { value: round2(vals.reduce((a, b) => a + b, 0)), text: vals.map(fmtNum).join('+').replace(/\+-/g, '-') };
  }
  const v = parseOne(s);
  return v === null || !Number.isFinite(v) ? null : { value: v, text: fmtNum(v) };
}
/** monto para leerlo en voz alta: «45 dólares con 30 centavos» (las cifras se leen bien en español; sin separador de miles) */
export function sayMoney(v) {
  if (typeof v !== 'number' || !Number.isFinite(v)) return '';
  const a = Math.abs(round2(v)), int = Math.floor(a + 1e-9), cents = Math.round((a - int) * 100);
  return (v < 0 ? 'menos ' : '') + int + (int === 1 ? ' dólar' : ' dólares') + (cents ? ' con ' + cents + (cents === 1 ? ' centavo' : ' centavos') : '');
}
/** «sí» → true · «no» → false · otra cosa → null */
export function parseYesNo(text) {
  const t = normText(cleanSaid(text));
  if (!t) return null;
  if (/^(si|claro|correcto|exacto|ok|okay|okey|dale|listo|guardalo|guarda|guardar|afirmativo|de acuerdo|perfecto|esta bien|asi es|eso es|confirmo|confirmado|bueno|ya)\b/.test(t)) return true;
  if (/^(no|nada|ninguno|ninguna|negativo|tampoco|sin)\b/.test(t)) return false;
  return null;
}
const monthOfSerial = (serial) => { const { y, m } = serialToYmd(serial); return { y, m }; };
/** «noviembre», «octubre de 2025», «este mes», «el mes pasado» → número de serie del día 1 de ese mes, o null.
 *  Un mes sin año es el de este año, salvo que aún no llegue (más allá del mes siguiente): entonces es el del año pasado. */
export function parseSpokenMonth(text, today) {
  const t = normText(text).replace(/\bsetiembre\b/, 'septiembre');
  if (!t) return null;
  const base = monthNum(today);
  if (/\b(este mes|mes actual|mes en curso|actual)\b/.test(t)) return monthStart(base);
  if (/\b(mes pasado|mes anterior|pasado)\b/.test(t) && !/\b(enero|febrero|marzo|abril|mayo|junio|julio|agosto|septiembre|octubre|noviembre|diciembre)\b/.test(t)) return monthStart(base - 1);
  if (/\b(proximo mes|mes siguiente|mes que viene)\b/.test(t)) return monthStart(base + 1);
  const mi = MESES.findIndex((n) => new RegExp('\\b' + n + '\\b').test(t));
  if (mi < 0) return null;
  const yy = /\b(20\d{2})\b/.exec(t);
  const ty = monthOfSerial(today).y;
  let year;
  if (yy) year = +yy[1];
  else if (/\bano pasado\b/.test(t)) year = ty - 1;
  else year = mi > (base % 12) + 1 ? ty - 1 : ty;            // los consumos son de meses ya pasados (o, a lo más, del mes siguiente)
  return monthStart(year * 12 + mi);
}
/** «noviembre de 2026» */
export const monthWords = (serial) => { const { y, m } = monthOfSerial(serial); return MESES[m - 1] + ' de ' + y; };
/** el mes nombrado en lo dicho (0 = enero) o -1 */
export const monthIndexIn = (text) => { const t = normText(text).replace(/\bsetiembre\b/, 'septiembre'); return MESES.findIndex((n) => new RegExp('\\b' + n + '\\b').test(t)); };
/** año dicho: «2025», «dos mil veinticinco», «veinticinco», «este año», «el año pasado», «el próximo año» → 2025…, o null */
export function parseSpokenYear(text, today) {
  const t = normText(cleanSaid(text)), ty = monthOfSerial(today).y;
  if (!t) return null;
  if (/\b(este ano|ano actual|ano en curso)\b/.test(t)) return ty;
  if (/\b(ano pasado|ano anterior)\b/.test(t)) return ty - 1;
  if (/\b(proximo ano|ano siguiente|ano que viene)\b/.test(t)) return ty + 1;
  const d = /\b(19\d{2}|20\d{2})\b/.exec(t);
  if (d) return +d[1];
  const words = t.replace(/\b(del?|el|ano|en)\b/g, ' ').replace(/\s+/g, ' ').trim();
  const n = words ? numberFrom(words) : null;
  if (!n || n.extra !== null) return null;
  if (n.int >= 1990 && n.int <= 2100) return n.int;
  if (n.int >= 0 && n.int < 100 && Number.isInteger(n.int)) return 2000 + n.int;       // «veinticinco» = 2025
  return null;
}
function lev(a, b) {
  const d = Array.from({ length: a.length + 1 }, (_, i) => [i]);
  for (let j = 1; j <= b.length; j++) d[0][j] = j;
  for (let i = 1; i <= a.length; i++) for (let j = 1; j <= b.length; j++) d[i][j] = Math.min(d[i - 1][j] + 1, d[i][j - 1] + 1, d[i - 1][j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1));
  return d[a.length][b.length];
}
/**
 * Categoría dicha → la escritura que YA usas en la hoja (para que las tablas por categoría sumen juntas): igual sin tildes ni
 * mayúsculas, singular/plural, o casi igual (el reconocedor cambió una o dos letras). Si no se parece a ninguna: categoría nueva.
 * @returns {{text:string, known:boolean}|null}
 */
export function matchCategory(text, list) {
  const said = cleanSaid(text);
  if (!said) return null;
  const k = normText(said), sing = (x) => x.replace(/(es|s)$/, '');
  const items = (list || []).map((c) => ({ c, k: normText(c) }));
  let hit = items.find((x) => x.k === k) || items.find((x) => sing(x.k) === sing(k));
  if (!hit && k.length >= 5) {
    const max = k.length >= 10 ? 2 : 1;
    const near = items.map((x) => ({ x, d: lev(x.k, k) })).filter((o) => o.d <= max).sort((a, b) => a.d - b.d);
    if (near.length && (near.length === 1 || near[0].d < near[1].d)) hit = near[0].x;
  }
  return hit ? { text: hit.c, known: true } : { text: cap(said), known: false };
}

const FIELD_WORDS = [['month', /\bmes\b/], ['B', /\b(categoria|comercio|lugar)\b/], ['C', /\b(detalle|diferido)\b/], ['D', /\b(monto|valor|cuota|importe|precio)\b/], ['E', /\b(ajuste|comision|interes)\b/]];
const fieldOf = (t) => { for (const [k, re] of FIELD_WORDS) if (re.test(t)) return k; return null; };

/**
 * La conversación del consumo de tarjeta (sin navegador). question() dice qué preguntar; answer() procesa lo que se respondió.
 * answer devuelve { action, say }: action = null (sigue la conversación con question()), 'save', 'saveForce', 'cancel' o 'close';
 * `say` es lo que se dice antes de la siguiente pregunta («Supermercado.», «No entendí el monto.»).
 * @param {{month:number, categories:string[]}} o  month = mes propuesto (serie del día 1); categories = las de la hoja
 */
export function createTcpDialog({ month, categories = [] }) {
  const v = { month, B: '', cKind: 'detalle', C: '', D: '', E: '' };
  const shown = { D: null, E: null, C: null, newCat: false };
  const S = { step: 'month', back: [], fixing: false, force: '', saved: null, pendMonth: -1, yGuess: null };
  const ORDER = ['month', 'B', 'C', 'D', 'E', 'confirm'];
  const go = (step, remember = true) => { if (remember && S.step !== step) S.back.push(S.step); S.step = step; };
  const nextAfter = (k) => {
    if (S.fixing) { S.fixing = false; go('confirm'); return; }
    if (k === 'C' && v.cKind === 'diferido' && !v.C) { go('Cdif'); return; }
    const i = ORDER.indexOf({ Cdif: 'C', monthAsk: 'month', yearAsk: 'month' }[k] || k);
    go(ORDER[i + 1]);
  };
  const summaryWords = () => {
    const out = ['consumo de ' + monthWords(v.month), v.B];
    if (v.cKind === 'diferido') out.push('saldo diferido ' + sayMoney(shown.C));
    else if (v.C) out.push('detalle ' + v.C);
    out.push(sayMoney(shown.D));
    if (shown.E !== null) out.push('ajuste ' + sayMoney(shown.E));
    return cap(out.join(', '));
  };
  const Q = {
    month: () => ({ say: '¿El consumo es de ' + monthWords(v.month) + '?', show: '¿El consumo es de ' + monthWords(v.month) + '?', hint: 'Di «sí», o el mes y el año: «octubre de 2025».' }),
    monthAsk: () => ({ say: '¿De qué mes y año es el consumo?', show: '¿De qué mes y año es el consumo?', hint: 'Por ejemplo: «octubre de 2025» o «el mes pasado».' }),
    yearAsk: () => ({ say: '¿De qué año? ¿De ' + S.yGuess + '?', show: '¿' + cap(MESES[S.pendMonth]) + ' de qué año?', hint: 'Di el año, o «sí» si es ' + S.yGuess + '.' }),
    B: () => ({ say: '¿Categoría o comercio?', show: '¿Categoría o comercio?', hint: 'Por ejemplo: «Supermercado».' }),
    C: () => ({ say: '¿Algún detalle? Si no hay, di no.', show: '¿Algún detalle?', hint: 'Di «no» si no hay. Si es una cuota diferida, di «diferido».' }),
    Cdif: () => ({ say: '¿Cuál es el saldo diferido pendiente?', show: '¿Saldo diferido pendiente?', hint: 'Lo que queda por pagar después de la cuota de este mes.' }),
    D: () => (v.cKind === 'diferido' ? { say: '¿Cuál es la cuota del mes?', show: '¿Cuota del mes?', hint: 'Por ejemplo: «cuarenta y cinco con treinta».' }
      : { say: '¿Cuál es el monto?', show: '¿Monto del consumo?', hint: 'Por ejemplo: «cuarenta y cinco con treinta».' }),
    E: () => ({ say: '¿Algún ajuste, como comisión o interés? Si no hay, di no.', show: '¿Algún ajuste?', hint: 'Comisión, IVA o interés. Di «no» si no hay.' }),
    confirm: () => ({ say: summaryWords() + '. ¿Lo guardo?', show: '¿Lo guardo?', hint: 'Di «sí», o lo que quieres corregir: «el monto».' }),
    fix: () => ({ say: '¿Qué corrijo? Mes, categoría, detalle, monto o ajuste.', show: '¿Qué corrijo?', hint: 'Mes, categoría, detalle, monto o ajuste.' }),
    force: () => ({ say: S.force + ' ¿Lo guardo de todos modos?', show: '¿Lo guardo de todos modos?', hint: S.force }),
    again: () => ({ say: '¿Anotas otro consumo?', show: '¿Anotas otro consumo?', hint: 'Di «sí» o «no».' }),
  };
  /** mes y año dichos: 'full' (quedó v.month), 'needYear' (dijo el mes sin año: falta preguntar el año) o null */
  function takeMonth(said) {
    const t = normText(said);
    if (/\b(este mes|mes actual|mes en curso|mes pasado|mes anterior|proximo mes|mes siguiente|mes que viene)\b/.test(t)) { const m = parseSpokenMonth(said, v.month); if (m !== null) { v.month = m; return 'full'; } }
    const mi = monthIndexIn(said);
    if (mi < 0) return null;
    const rest = t.replace(/\bsetiembre\b/, 'septiembre').replace(new RegExp('\\b' + MESES[mi] + '\\b'), ' ').trim();
    const y = rest ? parseSpokenYear(rest, v.month) : null;
    if (y !== null) { v.month = monthStart(y * 12 + mi); return 'full'; }
    S.pendMonth = mi; S.yGuess = monthOfSerial(parseSpokenMonth(MESES[mi], v.month)).y;
    return 'needYear';
  }
  function afterMonth(r, from) {
    if (r === 'full') { nextAfter(from); return { action: null, say: cap(monthWords(v.month)) + '.' }; }
    go('yearAsk'); return { action: null, say: cap(MESES[S.pendMonth]) + '.' };
  }
  function amountOf(text, alts) { for (const t of [text, ...(alts || [])]) { const a = parseSpokenAmount(t); if (a) return a; } return null; }
  function answer(text, alts = []) {
    const said = cleanSaid(text), t = normText(said);
    if (!t) return { action: null, say: 'No te escuché.' };
    if (/^(cancela|cancelar|cancelalo|salir|sal|termina|terminar|olvidalo|detente)\b/.test(t)) return { action: 'cancel', say: '' };
    if (/^(repite|repitelo|repetir|otra vez|no te entendi)$/.test(t)) return { action: null, say: '' };
    if (/^(atras|volver|regresa|regresar|anterior)$/.test(t)) { if (S.back.length) S.step = S.back.pop(); return { action: null, say: '' }; }
    const fixCmd = /^(corrige|corregir|corrija|cambia|cambiar|cambie|arregla)\b/.test(t) ? fieldOf(t) : null;
    if (fixCmd && !['month', 'monthAsk', 'again'].includes(S.step)) { go(fixCmd === 'month' ? 'monthAsk' : fixCmd); S.fixing = true; return { action: null, say: '' }; }
    const yn = parseYesNo(said);
    switch (S.step) {
      case 'month': {
        const r = takeMonth(said);
        if (r) return afterMonth(r, 'month');
        if (yn === true) { nextAfter('month'); return { action: null, say: '' }; }
        if (yn === false) { go('monthAsk'); return { action: null, say: '' }; }
        return { action: null, say: 'No entendí el mes.' };
      }
      case 'monthAsk': {
        const r = takeMonth(said);
        if (!r) return { action: null, say: 'No entendí. Dime el mes y el año, por ejemplo: octubre de 2025.' };
        return afterMonth(r, 'monthAsk');
      }
      case 'yearAsk': {
        const r = takeMonth(said);
        if (r) return afterMonth(r, 'yearAsk');
        const y = yn === true ? S.yGuess : parseSpokenYear(said, v.month);
        if (y === null) return { action: null, say: 'No entendí el año.' };
        v.month = monthStart(y * 12 + S.pendMonth); nextAfter('yearAsk');
        return { action: null, say: cap(monthWords(v.month)) + '.' };
      }
      case 'B': {
        if (yn === false && t.split(' ').length === 1) return { action: null, say: 'La categoría es obligatoria.' };
        const c = matchCategory(said, categories);
        if (!c) return { action: null, say: 'No entendí la categoría.' };
        if (c.text.length > 60) return { action: null, say: 'La categoría es demasiado larga.' };
        v.B = c.text; shown.newCat = !c.known; nextAfter('B');
        return { action: null, say: c.text + (c.known ? '.' : ', categoría nueva.') };
      }
      case 'C': {
        if (/\bdiferid/.test(t)) { v.cKind = 'diferido'; v.C = ''; shown.C = null; S.fixing = false; go('Cdif'); return { action: null, say: 'Cuota diferida.' }; }
        v.cKind = 'detalle'; shown.C = null;
        v.C = yn === false && t.split(' ').length <= 2 ? '' : cap(said);
        nextAfter('C'); return { action: null, say: v.C ? v.C + '.' : 'Sin detalle.' };
      }
      case 'Cdif': {
        const a = amountOf(said, alts);
        if (!a) return { action: null, say: 'No entendí el saldo diferido.' };
        if (a.value < 0) return { action: null, say: 'El saldo diferido no puede ser negativo.' };
        v.C = a.text; shown.C = a.value; nextAfter('Cdif'); return { action: null, say: sayMoney(a.value) + '.' };
      }
      case 'D': {
        const a = amountOf(said, alts);
        if (!a) return { action: null, say: 'No entendí el monto. Dilo, por ejemplo, así: cuarenta y cinco con treinta.' };
        if (a.value === 0) return { action: null, say: 'El monto no puede ser cero.' };
        v.D = a.text; shown.D = a.value; nextAfter('D'); return { action: null, say: sayMoney(a.value) + '.' };
      }
      case 'E': {
        if (yn === false) { v.E = ''; shown.E = null; nextAfter('E'); return { action: null, say: 'Sin ajuste.' }; }
        const a = amountOf(said, alts);
        if (!a) return { action: null, say: 'No entendí el ajuste.' };
        v.E = a.text; shown.E = a.value; nextAfter('E'); return { action: null, say: 'Ajuste de ' + sayMoney(a.value) + '.' };
      }
      case 'confirm': {
        if (yn === true) return { action: 'save', say: '' };
        const f = fieldOf(t);
        if (f) { go(f === 'month' ? 'monthAsk' : f); S.fixing = true; return { action: null, say: '' }; }
        if (yn === false) { go('fix'); return { action: null, say: '' }; }
        return { action: null, say: 'Di sí para guardarlo, o lo que quieres corregir.' };
      }
      case 'fix': {
        const f = fieldOf(t);
        if (!f) return { action: null, say: 'No entendí qué corregir.' };
        go(f === 'month' ? 'monthAsk' : f); S.fixing = true; return { action: null, say: '' };
      }
      case 'force': {
        if (yn === true) return { action: 'saveForce', say: '' };
        if (yn === false) { go('fix'); return { action: null, say: '' }; }
        return { action: null, say: 'Di sí o no.' };
      }
      case 'again': {
        if (yn === true) { reset(); return { action: null, say: '' }; }
        if (yn === false) return { action: 'close', say: '' };
        return { action: null, say: 'Di sí o no.' };
      }
      default: return { action: null, say: '' };
    }
  }
  function reset() {
    Object.assign(v, { B: '', cKind: 'detalle', C: '', D: '', E: '' });
    Object.assign(shown, { D: null, E: null, C: null, newCat: false });
    Object.assign(S, { step: 'month', back: [], fixing: false, force: '', saved: null });
  }
  return {
    question() { const q = (Q[S.step] || Q.confirm)(); return { key: S.step, ...q }; },
    answer,
    /** valores para el formulario de la tarjeta (quick.js → tcpich.add) */
    values() { return { month: v.month, B: v.B, cKind: v.cKind, C: v.C, D: v.D, E: v.E }; },
    /** lo que se muestra en pantalla: [[rótulo, texto]] */
    view() {
      return [['Mes', v.month ? cap(monthWords(v.month)) : ''], ['Categoría', v.B ? v.B + (shown.newCat ? ' (nueva)' : '') : ''],
        [v.cKind === 'diferido' ? 'Saldo diferido' : 'Detalle', v.cKind === 'diferido' ? (shown.C === null ? '' : money(shown.C)) : (v.C || (ORDER.indexOf(S.step) > 2 || S.step === 'confirm' ? '—' : ''))],
        [v.cKind === 'diferido' ? 'Cuota del mes' : 'Monto', shown.D === null ? '' : money(shown.D)], ['Ajuste', shown.E === null ? (['confirm', 'fix', 'force', 'again'].includes(S.step) ? '—' : '') : money(shown.E)]];
    },
    get step() { return S.step; },
    /** el formulario pidió confirmar (mes lejano, monto negativo, ajuste grande…) */
    needConfirm(msgs) { S.force = msgs.join(' '); go('force'); },
    /** el formulario rechazó un dato: se vuelve a preguntar ese campo */
    fixField(field) { const k = ['month', 'B', 'C', 'D', 'E'].includes(field) ? field : 'D'; go(k === 'month' ? 'monthAsk' : k); S.fixing = true; },
    saved() { const m = v.month; reset(); v.month = m; S.step = 'again'; },
  };
}

/* ================================================================== 2. voz del navegador */
const LANG = 'es-MX';
let LISTEN_MS = 10000;
/** solo para pruebas: tope de espera de la escucha */
export function setListenTimeout(ms) { LISTEN_MS = ms; }
/** iPhone o iPad (el iPad moderno se presenta como Mac con pantalla táctil) */
export function isIOS() {
  if (typeof navigator === 'undefined') return false;
  const ua = navigator.userAgent || '';
  return /iPhone|iPad|iPod/.test(ua) || (/Macintosh/.test(ua) && navigator.maxTouchPoints > 1);
}
function speechIO() {
  const SR = typeof window !== 'undefined' ? (window.SpeechRecognition || window.webkitSpeechRecognition || null) : null;
  const synth = typeof window !== 'undefined' && window.speechSynthesis ? window.speechSynthesis : null;
  let voice = null, rec = null, utter = null;
  const pick = () => { try { const vs = synth.getVoices(); voice = vs.find((x) => /^es[-_](MX|US|419|EC|CO)/i.test(x.lang)) || vs.find((x) => /^es/i.test(x.lang)) || null; } catch (e) { voice = null; } };
  if (synth) { pick(); try { synth.addEventListener('voiceschanged', pick); } catch (e) { /* */ } }
  return {
    canListen: !!SR, canSpeak: !!synth,
    /** dice el texto; la promesa se cumple al terminar (con un tope por si el navegador no avisa) */
    speak(text) {
      return new Promise((resolve) => {
        if (!synth || !text) { resolve(); return; }
        let done = false; const fin = () => { if (!done) { done = true; clearTimeout(tm); resolve(); } };
        const tm = setTimeout(fin, 2500 + text.length * 90);
        try {
          synth.cancel();
          utter = new SpeechSynthesisUtterance(text); utter.lang = LANG; if (voice) utter.voice = voice; utter.rate = 1.02;
          utter.onend = fin; utter.onerror = fin;
          synth.speak(utter);
        } catch (e) { fin(); }
      });
    },
    /** escucha una respuesta → { text, alts } o { error } ('not-allowed', 'no-speech', 'network', 'unsupported'…) */
    listen(onInterim) {
      return new Promise((resolve) => {
        if (!SR) { resolve({ error: 'unsupported' }); return; }
        let finalText = '', interim = '', alts = [], err = null, done = false;
        const fin = (x) => { if (!done) { done = true; clearTimeout(tm); rec = null; resolve(x); } };
        try { rec = new SR(); } catch (e) { fin({ error: 'unsupported' }); return; }
        rec.lang = LANG; rec.interimResults = true; rec.maxAlternatives = 3; rec.continuous = false;
        rec.onresult = (e) => {
          interim = '';
          for (let i = e.resultIndex; i < e.results.length; i++) {
            const r = e.results[i];
            if (r.isFinal) { finalText += r[0].transcript; alts = Array.from(r).slice(1).map((a) => a.transcript); } else interim += r[0].transcript;
          }
          if (onInterim) onInterim((finalText + ' ' + interim).trim());
        };
        rec.onerror = (e) => { err = (e && e.error) || 'error'; };
        rec.onend = () => { const text = (finalText || interim).trim(); fin(text ? { text, alts } : { error: err || 'no-speech' }); };
        // tope duro: hay navegadores (iPhone) que nunca entregan resultado ni avisan el final; no se queda «Escuchando…» para siempre
        const tm = setTimeout(() => { try { rec && rec.abort(); } catch (e) { /* */ } const text = (finalText || interim).trim(); fin(text ? { text, alts } : { error: 'timeout' }); }, LISTEN_MS);
        try { rec.start(); } catch (e) { fin({ error: (e && e.name === 'NotAllowedError') ? 'not-allowed' : 'start' }); }
      });
    },
    stopListening() { try { if (rec) rec.stop(); } catch (e) { /* */ } },
    stopSpeaking() { try { if (synth) synth.cancel(); } catch (e) { /* */ } },
    stopAll() { try { if (rec) rec.abort(); } catch (e) { /* */ } try { if (synth) synth.cancel(); } catch (e) { /* */ } },
  };
}

/* ================================================================== 3. ventana */
/** Solo en el iPhone, el iPad y los celulares (en la laptop se anota a mano). «?voz=1» la muestra igual, para probar. */
export function canOfferVoice() {
  if (typeof navigator === 'undefined') return false;
  const ua = navigator.userAgent || '';
  return /iPhone|iPad|iPod|Android/i.test(ua) || (/Macintosh/.test(ua) && navigator.maxTouchPoints > 1) || /[?&]voz=1\b/.test(location.search);
}
/** Botón «Consumo por voz» (null si no corresponde en este equipo o el libro no tiene la hoja de la tarjeta). */
export function voiceButton(ctx, { compact = false } = {}) {
  const form = getForm('tcpich');
  if (!canOfferVoice() || !form || !ctx.engine || !ctx.engine.sheet(form.sid)) return null;
  return el('button', { type: 'button', class: 'btn vz-open' + (compact ? '' : ' primary vz-big'), 'aria-label': 'Anotar un consumo de la Tarjeta Pichincha por voz', onclick: () => openVoiceEntry(ctx) },
    el('span', { class: 'vz-open-ic', 'aria-hidden': 'true', text: '🎤' }), compact ? ' Por voz' : ' Consumo por voz · Tarjeta Pichincha');
}

const SPEAK_KEY = 'fx-voz-hablar';
/**
 * La ventana de la conversación. Dos maneras de responder:
 *  - «teclado» (iPhone y iPad, v47): se responde con el DICTADO DEL TECLADO (el 🎤 del teclado de Apple) y «Enviar». En iPhone el
 *    reconocimiento de voz de las páginas no entrega lo dicho dentro de la app instalada (WebKit) y falla tras hablar la app, así
 *    que no se usa: el dictado del teclado funciona siempre. La app igual hace las preguntas en voz alta y en pantalla.
 *  - «micrófono» (Android y Chrome): la app escucha sola después de cada pregunta; si dos veces no oye nada, pasa a «teclado».
 */
export function openVoiceEntry(ctx) {
  const form = getForm('tcpich');
  const eng = () => ctx.engine;
  const today = ctx.today();
  const prep = form.prepare(eng(), { today });
  if (!prep || !prep.ok) { ctx.toast((prep && prep.error) || 'No se puede anotar en la hoja de la tarjeta.', { type: 'error', ms: 6000 }); return null; }
  const io = speechIO();
  let speakOn = true; try { speakOn = localStorage.getItem(SPEAK_KEY) !== '0'; } catch (e) { /* */ }
  const dlg = createTcpDialog({ month: prep.hints.month, categories: prep.categories });
  const st = { closed: false, listening: false, mode: !isIOS() && io.canListen ? 'auto' : 'keyboard', misses: 0, prefix: 'Tarjeta Pichincha.', saving: false };

  const qEl = el('p', { class: 'vz-q', 'aria-live': 'polite' });
  const hintEl = el('p', { class: 'vz-hint' });
  const heardEl = el('p', { class: 'vz-heard', 'aria-live': 'polite' });
  const stEl = el('p', { class: 'vz-st' });
  const mic = el('button', { type: 'button', class: 'vz-mic', 'aria-label': 'Responder hablando', onclick: () => { if (st.listening) io.stopListening(); else listenNow(); } }, el('span', { 'aria-hidden': 'true', text: '🎤' }));
  const micRow = el('div', { class: 'vz-microw' }, mic, stEl);
  if (st.mode === 'auto') mic.setAttribute('autofocus', '');               // con micrófono de la app no se abre el teclado al empezar
  const sumEl = el('dl', { class: 'vz-sum' });
  const input = el('input', { type: 'text', class: 'vz-in', autocomplete: 'off', autocapitalize: 'sentences', enterkeyhint: 'send', 'aria-label': 'Tu respuesta' });
  input.addEventListener('input', () => io.stopSpeaking());                  // empezó a dictar o escribir: la app deja de hablar
  const typeForm = el('form', { class: 'vz-type', onsubmit: (e) => {
    e.preventDefault();
    const t = input.value; input.value = '';
    if (st.mode === 'keyboard') input.focus();                              // el teclado queda abierto para la siguiente respuesta
    if (t.trim()) handle(t, []);
  } }, input, el('button', { type: 'submit', class: 'btn primary', text: 'Enviar' }));
  const kbNote = el('p', { class: 'vz-kb small' });
  const speakBox = el('input', { type: 'checkbox', checked: speakOn, onchange: () => { speakOn = speakBox.checked; try { localStorage.setItem(SPEAK_KEY, speakOn ? '1' : '0'); } catch (e) { /* */ } if (!speakOn) io.stopAll(); } });
  const body = el('div', { class: 'vz' }, qEl, hintEl, micRow, typeForm, kbNote, heardEl, sumEl,
    el('label', { class: 'vz-opt' }, speakBox, ' Leer las preguntas en voz alta'),
    el('p', { class: 'vz-help muted small', text: 'Puedes responder «atrás», «repite», «corrige el monto» o «cancelar».' }));
  const modal = ctx.modal(body, { title: '🎤 Consumo por voz · Tarjeta Pichincha', onClose: () => { st.closed = true; io.stopAll(); } });

  function applyMode() {
    const kb = st.mode === 'keyboard';
    micRow.hidden = kb;
    try { modal.el.parentElement.classList.toggle('vz-top', kb); } catch (e) { /* */ }      // arriba: el teclado no tapa la pregunta
    input.placeholder = kb ? 'Dicta o escribe aquí' : 'O escribe aquí';
    kbNote.textContent = kb ? 'Toca el 🎤 del teclado, di la respuesta y toca «Enviar». Si el teclado no tiene 🎤: Ajustes › General › Teclado › Activar dictado.' : '';
    kbNote.hidden = !kb;
  }
  const setStatus = (s) => {
    st.listening = s === 'listening';
    mic.classList.toggle('on', s === 'listening');
    stEl.textContent = s === 'listening' ? 'Escuchando… (toca el micrófono para terminar)' : s === 'speaking' ? 'Hablando…' : s === 'saving' ? 'Guardando…' : 'Toca el micrófono para responder.';
  };
  const paintSum = () => sumEl.replaceChildren(...dlg.view().flatMap(([k, val]) => [el('dt', { text: k }), el('dd', { class: val ? '' : 'vz-empty', text: val || '·' })]));

  /** Muestra la pregunta y la dice. Se llama SIEMPRE dentro de un toque o de «Enviar» (iPhone no deja hablar fuera de un toque). */
  async function turn() {
    if (st.closed) return;
    const q = dlg.question();
    qEl.textContent = q.show; hintEl.textContent = q.hint || ''; paintSum();
    const say = ((st.prefix ? st.prefix + ' ' : '') + q.say).trim(); st.prefix = '';
    if (st.mode === 'keyboard') { if (speakOn && io.canSpeak) io.speak(say); return; }      // no se espera: se puede dictar mientras habla
    if (speakOn && io.canSpeak) { setStatus('speaking'); await io.speak(say); }
    if (st.closed) return;
    if (st.mode === 'auto') listenNow(); else setStatus('idle');
  }
  function toKeyboard(msg) {
    st.mode = 'keyboard'; applyMode(); setStatus('idle');
    heardEl.textContent = msg;
  }
  async function listenNow() {
    if (st.closed || st.listening || st.saving || st.mode === 'keyboard') return;
    heardEl.textContent = '';
    setStatus('listening');
    const r = await io.listen((txt) => { heardEl.textContent = '«' + txt + '»'; });
    if (st.closed) return;
    st.listening = false;
    if (r.error) {
      if (['not-allowed', 'service-not-allowed', 'unsupported', 'audio-capture', 'start'].includes(r.error)) { toKeyboard('Este navegador no deja usar el micrófono de la app (' + r.error + '). Responde con el micrófono del teclado o escribiendo.'); return; }
      st.misses++;
      if (st.misses >= 2) { toKeyboard('No logro escucharte con el micrófono de la app. Responde con el micrófono del teclado o escribiendo.'); return; }
      st.mode = 'tap'; setStatus('idle');
      heardEl.textContent = r.error === 'network' ? 'Sin conexión para reconocer la voz. Toca el micrófono para intentar otra vez, o escribe.' : 'No te escuché. Toca el micrófono para intentar otra vez.';
      return;
    }
    st.misses = 0;
    heardEl.textContent = '«' + r.text + '»';
    handle(r.text, r.alts);
  }
  function handle(text, alts) {
    if (st.closed || st.saving) return;
    if (st.mode === 'tap') st.mode = 'auto';                                  // respondió: vuelve a escuchar solo
    if (st.mode === 'keyboard') heardEl.textContent = '«' + cleanSaid(text) + '»';
    const res = dlg.answer(text, alts);
    if (res.action === 'cancel') { modal.close(); ctx.toast('Consumo por voz cancelado: no se guardó nada.', { ms: 3500 }); return; }
    if (res.action === 'close') { modal.close(); return; }
    if (res.action === 'save' || res.action === 'saveForce') { save(res.action === 'saveForce'); return; }
    st.prefix = res.say || '';
    turn();
  }
  function save(force) {
    st.saving = true; if (st.mode !== 'keyboard') setStatus('saving');
    let r;
    try { r = form.add(eng(), dlg.values(), { today: ctx.today(), confirmed: force }); } catch (e) { r = { ok: false, errors: [{ msg: 'No se pudo guardar: ' + (e && e.message || e) }] }; }
    st.saving = false;
    if (!r.ok && r.needsConfirm) { dlg.needConfirm(r.confirm.map((w) => w.msg)); turn(); return; }
    if (!r.ok) { const e = (r.errors || [])[0] || { msg: 'No se pudo guardar.' }; dlg.fixField(e.field); st.prefix = e.msg; turn(); return; }
    ctx.changed([r.sid || form.sid]);
    const undoBtn = el('button', { class: 'qk-toast-btn', type: 'button', text: 'Deshacer', onclick: () => { const u = form.undoLast(eng(), { token: r.token }); if (u.ok) { ctx.changed([u.sid || form.sid]); ctx.toast('Se deshizo el consumo.', { type: 'ok' }); } else ctx.toast(u.reason, { type: 'warn', ms: 6000 }); } });
    ctx.toast(el('span', {}, 'Guardado por voz: ' + r.label + (r.rowNumber ? ' en la fila ' + r.rowNumber : '') + '. ', undoBtn), { type: 'ok', ms: 10000 });
    const debt = (r.summary || []).find((x) => x.key === 'deuda') || (r.summary || []).find((x) => x.key === 'acum');
    st.prefix = 'Guardado' + (r.rowNumber ? ' en la fila ' + r.rowNumber : '') + '.' + (debt && typeof debt.after === 'number' ? ' ' + debt.label + ': ' + sayMoney(debt.after) + '.' : '');
    dlg.saved();
    turn();
  }
  applyMode(); setStatus('idle');
  if (st.mode === 'keyboard') input.focus();    // dentro del toque: en el iPhone así se abre el teclado
  turn();                                       // la primera pregunta se dice dentro del toque (iPhone exige un toque para hablar)
  return { close: () => modal.close(), dialog: dlg };
}
