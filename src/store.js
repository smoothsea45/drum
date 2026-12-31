// 넣은 곡은 이 기기에만 남긴다
const open = () => new Promise((ok, no) => { const r = indexedDB.open('drum', 1); r.onupgradeneeded = () => r.result.createObjectStore('songs'); r.onsuccess = () => ok(r.result); r.onerror = () => no(r.error); });
const run = async (mode, f) => { const db = await open(); return new Promise((ok, no) => { const t = db.transaction('songs', mode), q = f(t.objectStore('songs')); t.oncomplete = () => { db.close(); ok(q.result); }; t.onerror = t.onabort = () => { db.close(); no(t.error); }; }); };
export const keepSong = bytes => run('readwrite', s => s.put(bytes, 'last'));
export const lastSong = () => run('readonly', s => s.get('last'));
const J = (k, d) => { try { return JSON.parse(localStorage.getItem(k)) ?? d; } catch { return d; } };
export const opt = Object.assign({ level: 0, speed: 1, song: 70, kit: 100, guide: true, fill: false, lag: 0, pads: {}, own: false }, J('drum-opt', {}));
export const best = J('drum-best', {});
export const save = () => { try { localStorage.setItem('drum-opt', JSON.stringify(opt)); localStorage.setItem('drum-best', JSON.stringify(best)); } catch { /* 못 적어도 게임은 된다 */ } };
