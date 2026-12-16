/* history.js — v56: historial de cambios con DESHACER y REHACER que sobrevive a cerrar la app.
 *
 * Cada vez que el guardado automático (store.js · AutoSaver) escribe hojas en IndexedDB se anota un «paso»: cómo estaban
 * esas hojas ANTES (lo que había guardado) y una huella de cómo quedaron. Deshacer escribe de vuelta el «antes» y la app se
 * recarga; rehacer vuelve a escribir lo que se había deshecho. Se guardan los últimos MAX pasos.
 *
 * Almacén «kv» (las claves con «_» no entran en respaldos):
 *   _hist:idx        {v:1, undo:[paso], redo:[paso]}  sin hojas, pequeño
 *   _hist:e:<id>     {before:{sid:hoja|null}, after?:{sid:hoja}}  las hojas de cada paso
 * paso = {id, at, label, sids, afterHash:{sid:huella}}  (en redo: restoredHash = huella de lo que dejó el deshacer)
 *
 * Las huellas permiten saber si la hoja cambió por otro lado (otro dispositivo, un respaldo): entonces se pide confirmación.
 */
export const IDX_KEY = '_hist:idx';
const ENTRY = (id) => '_hist:e:' + id;
export const MAX = 20;

/** Huella corta (FNV-1a de 32 bits sobre el JSON) para comparar versiones de una hoja sin guardarlas dos veces. */
export function hashOf(obj) {
  if (obj === null || obj === undefined) return 'null';
  const s = typeof obj === 'string' ? obj : JSON.stringify(obj);
  let h = 0x811c9dc5;
  for (let i = 0; i < s.length; i++) { h ^= s.charCodeAt(i); h = Math.imul(h, 0x01000193); }
  return (h >>> 0).toString(36) + ':' + s.length;
}

export class History {
  /** @param {object} store  Store de store.js (getSetting/setSetting/delSetting/getSheet/writeBatch) */
  constructor(store) { this.store = store; this._q = Promise.resolve(); this._seq = 0; }

  /** Serializa las operaciones (un guardado y un deshacer no se cruzan). */
  _run(fn) { const p = this._q.then(fn, fn); this._q = p.catch(() => {}); return p; }

  async _idx() {
    const x = await this.store.getSetting(IDX_KEY, null);
    return x && x.v === 1 && Array.isArray(x.undo) && Array.isArray(x.redo) ? x : { v: 1, undo: [], redo: [] };
  }
  async _save(idx, drop = []) {
    await this.store.setSetting(IDX_KEY, idx);
    for (const id of drop) { try { await this.store.delSetting(ENTRY(id)); } catch (e) { /* nada */ } }
  }

  /** Lo que se muestra: pasos para deshacer (el más reciente al final) y para rehacer (el próximo al final). Sin hojas. */
  list() { return this._run(async () => { const i = await this._idx(); return { undo: i.undo.slice(), redo: i.redo.slice() }; }); }

  /**
   * Anota un guardado. before: {sid: hoja guardada antes (o null si no existía)}; after: {sid: hoja que se guardó}.
   * Un cambio nuevo descarta lo que se podía rehacer en esas mismas hojas.
   */
  record({ before, after, label, at = Date.now() }) {
    return this._run(async () => {
      const sids = Object.keys(after).filter((s) => before[s] !== null && before[s] !== undefined && hashOf(before[s]) !== hashOf(after[s]));
      if (!sids.length) return null;
      const id = at.toString(36) + '-' + (++this._seq).toString(36) + Math.random().toString(36).slice(2, 6);
      const b = {}, afterHash = {};
      for (const s of sids) { b[s] = before[s]; afterHash[s] = hashOf(after[s]); }
      await this.store.setSetting(ENTRY(id), { before: b });
      const idx = await this._idx();
      const drop = [];
      idx.redo = idx.redo.filter((r) => { const keep = !r.sids.some((s) => sids.includes(s)); if (!keep) drop.push(r.id); return keep; });
      idx.undo.push({ id, at, label: label || '', sids, afterHash });
      while (idx.undo.length > MAX) drop.push(idx.undo.shift().id);
      await this._save(idx, drop);
      return { id, sids };
    });
  }

  async _current(sids) { const o = {}; for (const s of sids) o[s] = await this.store.getSheet(s); return o; }

  /**
   * Deshace el paso más reciente. Escribe las hojas en IndexedDB (y las deja pendientes de subir a GitHub); la app debe
   * recargarse para verlas. {ok, label} · {ok:false, conflict:true, sids} si esas hojas cambiaron después por otro lado.
   */
  undo({ force = false } = {}) {
    return this._run(async () => {
      const idx = await this._idx();
      const e = idx.undo[idx.undo.length - 1];
      if (!e) return { ok: false, empty: true, error: 'No hay cambios para deshacer.' };
      const data = await this.store.getSetting(ENTRY(e.id), null);
      if (!data || !data.before) { idx.undo.pop(); await this._save(idx, [e.id]); return { ok: false, error: 'Ese paso ya no está guardado.' }; }
      const cur = await this._current(e.sids);
      const changed = e.sids.filter((s) => hashOf(cur[s]) !== e.afterHash[s]);
      if (changed.length && !force) return { ok: false, conflict: true, sids: changed, label: e.label };
      await this.store.writeBatch({ sheets: data.before, markPending: e.sids.slice() });
      const restoredHash = {}; for (const s of e.sids) restoredHash[s] = hashOf(data.before[s]);
      await this.store.setSetting(ENTRY(e.id), { before: data.before, after: cur });
      idx.undo.pop();
      idx.redo.push({ id: e.id, at: e.at, label: e.label, sids: e.sids, restoredHash, undoneAt: Date.now() });
      await this._save(idx);
      return { ok: true, label: e.label, at: e.at, sids: e.sids };
    });
  }

  /** Rehace lo último que se deshizo. Mismo contrato que undo(). */
  redo({ force = false } = {}) {
    return this._run(async () => {
      const idx = await this._idx();
      const r = idx.redo[idx.redo.length - 1];
      if (!r) return { ok: false, empty: true, error: 'No hay nada para rehacer.' };
      const data = await this.store.getSetting(ENTRY(r.id), null);
      if (!data || !data.after) { idx.redo.pop(); await this._save(idx, [r.id]); return { ok: false, error: 'Ese paso ya no está guardado.' }; }
      const cur = await this._current(r.sids);
      const changed = r.sids.filter((s) => hashOf(cur[s]) !== r.restoredHash[s]);
      if (changed.length && !force) return { ok: false, conflict: true, sids: changed, label: r.label };
      await this.store.writeBatch({ sheets: data.after, markPending: r.sids.slice() });
      const afterHash = {}; for (const s of r.sids) afterHash[s] = hashOf(data.after[s]);
      await this.store.setSetting(ENTRY(r.id), { before: cur });
      idx.redo.pop();
      idx.undo.push({ id: r.id, at: r.at, label: r.label, sids: r.sids, afterHash });
      await this._save(idx);
      return { ok: true, label: r.label, at: r.at, sids: r.sids };
    });
  }
}
