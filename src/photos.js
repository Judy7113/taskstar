/* 打卡照片：縮小後存在這個瀏覽器的 IndexedDB，不放進存檔文字裡，也不會傳出去 */
let db; const open = () => (db ||= new Promise((ok, no) => { const r = indexedDB.open('taskisland', 1); r.onupgradeneeded = () => r.result.createObjectStore('photos'); r.onsuccess = () => ok(r.result); r.onerror = () => { db = null; no(r.error); }; }));
const run = async (mode, f) => { const d = await open(); return new Promise((ok, no) => { const t = d.transaction('photos', mode), q = f(t.objectStore('photos')); t.oncomplete = () => ok(q.result); t.onerror = t.onabort = () => no(t.error); }); };
export const putPhoto = (k, blob) => run('readwrite', (s) => s.put(blob, k));
export const getPhoto = (k) => run('readonly', (s) => s.get(k));
export const delPhoto = (k) => run('readwrite', (s) => s.delete(k));
export const clearPhotos = () => run('readwrite', (s) => s.clear());
/* 重新畫一次再存：檔案變小，也順便去掉照片裡的拍攝地點 */
export async function shrink(file, max = 1000) {
  const u = URL.createObjectURL(file); try { const im = new Image(); im.src = u; await im.decode(); const k = Math.min(1, max / Math.max(im.naturalWidth, im.naturalHeight)), c = document.createElement('canvas'); c.width = Math.max(1, Math.round(im.naturalWidth * k)); c.height = Math.max(1, Math.round(im.naturalHeight * k)); c.getContext('2d').drawImage(im, 0, 0, c.width, c.height); return await new Promise((ok, no) => c.toBlob((b) => (b ? ok(b) : no(new Error('empty'))), 'image/jpeg', 0.8)); } finally { URL.revokeObjectURL(u); }
}
