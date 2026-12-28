/* 書櫃：看書就打開論文網站（另開分頁，遊戲留在原地） */
export const PAPERS = 'https://judy7113.github.io/litspace/';
export function openPapers(w) {
  let t = null; try { t = window.open(PAPERS, '_blank'); } catch { /* 被瀏覽器擋下就改成讓人自己點 */ }
  if (t) { try { t.opener = null; } catch { /* 有些瀏覽器不給改 */ } w.ui.toast('論文網站在新分頁打開了，看完再回來。'); return true; }
  w.ui.dialog({ name: '書櫃', text: '瀏覽器擋住了新分頁，按下面再開一次。', options: [['打開論文網站', () => { if (!window.open(PAPERS, '_blank')) location.href = PAPERS; }], ['先不看', () => {}]] }); return false;
}
