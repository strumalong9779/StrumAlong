// StrumAlong: 🔎 Find a chord sheet. The least work we can make it without copying anyone's sheet for them:
//   1. one click opens a web search for the song in a new tab (title and artist filled in),
//   2. you copy a sheet there (the whole page is fine: ⌘A ⌘C),
//   3. you come back, and it loads by itself.
// StrumAlong never fetches chord sheets from a website: most sites don't allow it, and the words of modern songs
// belong to their writers. The clipboard is read only while this window is open, after you pressed Search or Paste.
// Only text that looks like a chord sheet is used, and it stays in this browser.
'use strict';

const FIND = { armed: false, busy: false, rock: null };
const IS_MAC = /Mac/i.test(navigator.platform || navigator.userAgent);
const MOD = IS_MAC ? '⌘' : 'Ctrl + ';
const FIND_JUNK = /^(advertisement|sponsored|report|share|print|download( pdf)?|transpose|font( size)?|autoscroll|add to (favou?rites|playlist).*|save( tab)?|edit|comments?.*|log ?in|sign up.*|page \d+\/\d+|[\d.,]+k?\s*(views|ratings?|saves|votes|comments).*|https?:\S+|©.*|x|\+|-)$/i;

// A copied web page is mostly menus and adverts. Keep the stretch with the chord sheet in it.
function cleanSheet(text) {
  const L = String(text).replace(/\r/g, '').replace(/[\u00a0\u2007\u202f]/g, ' ').replace(/[\u200b\ufeff]/g, '').replace(/♭/g, 'b').replace(/♯/g, '#')
    .split('\n').map(l => l.replace(/\s+$/, ''));
  const pro = l => /\[[A-G][#b]?[^\]\s]*\]/.test(l) && !headerOf(l);
  const isC = l => isChordLine(l) || pro(l);
  const at = L.map((l, i) => (isC(l) ? i : -1)).filter(i => i >= 0);
  if (!at.length) return { text: '', chords: 0, sung: 0 };
  // chord lines close together belong to one sheet; the biggest group wins
  const words = i => L[i].trim() && !isC(L[i]) && !headerOf(L[i]) && !isTabLine(L[i]) && !FIND_JUNK.test(L[i].trim());
  const under = i => (pro(L[i]) ? !isChordLine(L[i].replace(/\[[^\]]*\]/g, ' ')) && /[a-z]{2}/i.test(L[i].replace(/\[[^\]]*\]/g, ' ')) : i + 1 < L.length && words(i + 1));
  const ends = l => /^(x|comments?\b.*|last (update|edit).*|rating.*|related .*|more versions.*|you may also like.*|about us)$/i.test(l.trim());   // what comes after a sheet on a web page
  const groups = []; let g = [], last = -1;
  for (const i of at) {
    const between = last < 0 ? [] : L.slice(last + 1, i).filter(x => x.trim());
    const lone = !pro(L[i]) && !/\s/.test(L[i].trim());   // a single letter like "A" may just be a word
    if (g.length && (between.length > (lone ? 4 : 16) || between.some(ends))) { groups.push(g); g = []; }
    g.push(i); last = i;
  }
  groups.push(g);
  const worth = q => q.reduce((s, i) => s + (under(i) ? 3 : 1), 0);
  g = groups.reduce((a, b) => (worth(b) > worth(a) ? b : a));
  let from = g[0], to = g[g.length - 1];
  // a row of chord names before the first section is the page's list of chord pictures, not music
  const head = L.findIndex((l, i) => i >= from && i <= to && headerOf(l));
  if (head > 0 && !g.some(i => i < head && (pro(L[i]) || /\s/.test(L[i].trim())) && under(i))) { from = head; g = g.filter(i => i >= head); }
  for (let k = from - 1; k >= 0 && from - k <= 3; k--) if (headerOf(L[k])) { from = k; break; } else if (L[k].trim()) break;
  if (!pro(L[to])) for (let k = to + 1, n = 0; k < L.length && n < 4 && words(k) && !ends(L[k]); k++, n++) to = k;
  const keep = L.slice(from, to + 1).filter(l => !FIND_JUNK.test(l.trim()));
  return { text: keep.join('\n').trim() ? keep.join('\n') : '', chords: g.length, sung: g.filter(under).length };
}
const isSheet = c => c.chords >= 3 && c.sung >= 2;

function findUrl(title, artist, what = 'chords') {
  return 'https://www.google.com/search?q=' + encodeURIComponent([title, artist, what].filter(Boolean).join(' '));
}
const findSay = (t, kind) => { const m = $('find-msg'); m.textContent = t; m.className = kind || ''; };

function openFind(rock, go, lyr) {   // lyr: 👂 has heard the song already, and only the words need checking
  if (S.playing) stop(); FIND.lyr = !!lyr;
  const x = rock ? curEntry() : null;
  FIND.rock = x?.song?.youtube ? baseIdOf(x) : null; FIND.armed = false;
  const base = FIND.rock && S.songs.find(s => s.id === FIND.rock)?.song;
  $('find-title').value = base ? base.title : ''; $('find-artist').value = base ? (base.artist || '') : '';
  $('find-mode').classList.toggle('hidden', !base || FIND.lyr); $('find-edit').classList.toggle('hidden', !base);
  const words = store.get('sheetWordsOnly', true);
  document.querySelectorAll('input[name=find-mode]').forEach(r => { r.checked = (r.value === 'words') === words; });
  $('find-l1').innerHTML = FIND.lyr ? 'In the new tab, open a page with the <b>song’s words</b>. With or without chords, both work.' : 'In the new tab, open a result with <b>chords above the words</b>.';
  $('find-l2').textContent = FIND.lyr ? 'StrumAlong finds the words in it, puts wrong ones right and drops made-up ones. The timing stays, and the song doesn’t have to play again.' : 'StrumAlong finds the sheet in it.';
  $('find-edit').classList.toggle('hidden', !base || FIND.lyr);
  $('find-h').textContent = FIND.lyr ? 'Check the words of ' + base.title : base ? 'Find the words for ' + base.title : 'Find a song’s chords and words';
  findSay('');
  if (!$('find-dlg').open) $('find-dlg').showModal();
  (base ? $('find-go') : $('find-title')).focus();
  if (go && base && store.get('findDone', false)) findGo();   // you know the way: straight to the search
}
function findGo() {
  const t = $('find-title').value.trim();
  if (!t) { findSay('Type the song’s name first.', 'bad'); $('find-title').focus(); return; }
  FIND.armed = true;
  window.open(findUrl(t, $('find-artist').value.trim(), FIND.lyr ? 'lyrics' : 'chords'), '_blank', 'noopener');
  findSay(`Waiting for the ${FIND.lyr ? 'words' : 'sheet'}… copy the page in the other tab, then come back here.`);
}

// back from the other tab: is there a chord sheet on the clipboard?
async function findReturn() {
  if (!FIND.armed || FIND.busy || !$('find-dlg').open || document.hidden || !document.hasFocus()) return;
  FIND.busy = true;
  try { const text = await navigator.clipboard.readText(); if ($('find-dlg').open) findUse(text, true); }
  catch { findSay(`Got it copied? Press ${MOD}V, or click 📋 Paste.`); }
  finally { FIND.busy = false; }
}
async function findPaste() {
  try { findUse(await navigator.clipboard.readText()); }
  catch { findSay(`Chrome didn’t let StrumAlong see the clipboard. Press ${MOD}V instead: that always works.`, 'bad'); }
}
const titleCase = t => (t === t.toLowerCase() ? t.replace(/(^|\s)\S/g, c => c.toUpperCase()) : t);

function findUse(raw, quiet) {
  if (FIND.rock && typeof karTimed === 'function') { const L = karTimed(raw || ''); if (L) { $('find-dlg').close(); karLoadTimed(L); FIND.used = raw; FIND.armed = false; store.set('findDone', true); return true; } }
  if (quiet && raw && raw === FIND.used) { findSay('Waiting for your page… the clipboard still has the last one.'); return false; }
  const c = cleanSheet(raw || ''), ear = FIND.rock && typeof hearUse === 'function' && KAR.d?.ear && KAR.id === FIND.rock;
  if (ear && (FIND.lyr || !isSheet(c))) {
    if (hearUse(raw || '')) { $('find-dlg').close(); FIND.used = raw; FIND.armed = false; return true; }
    if (FIND.lyr) { const few = String(raw || '').split('\n').filter(l => l.trim()).length < 8; findSay(few ? `No lyrics copied yet. In the other tab press ${MOD}A, then ${MOD}C, and come back.` : 'Those words don’t match what was sung. Is it the right song, and did you copy the whole page?', few && quiet ? '' : 'bad'); if (!few) FIND.used = raw; return false; }
  }
  if (!isSheet(c)) {
    const lines = String(raw || '').split('\n').filter(l => l.trim()).length;
    if (lines >= 8) findSay('That has no chords in it. StrumAlong uses the chords to work out when each line is sung, so pick a page with chords above the words. (Or paste just the words into 🎤 Karaoke words and press 👂 there.)', 'bad');
    else findSay(quiet ? `No sheet copied yet. In the other tab press ${MOD}A, then ${MOD}C, and come back.` : 'That doesn’t look like a chord sheet: it needs chords above the words.', quiet ? '' : 'bad');
    return false;
  }
  try {
    if (FIND.rock) {
      const id = FIND.rock, base = S.songs.find(s => s.id === id), only = document.querySelector('input[name=find-mode]:checked')?.value !== 'sheet';
      const fit = mergeSheet(base.song, c.text, only);
      // the right song agrees with the record on most chords; a page that doesn't even name the song has to agree on more
      const plain = t => t.toLowerCase().replace(/[^a-z0-9]+/g, ' ').trim(), named = plain(raw).includes(plain(base.song.title));
      if (fit.placed < 0.5 || fit.agree < (named ? 0.4 : 0.7)) throw new Error('That looks like a different song: its chords don’t follow this record');
      setSheet(id, c.text); setWordsOnly(id, only);
      if (!S.songs.some(s => s.id === sheetEntryId(id))) S.songs.push(sheetEntry(id));
      $('find-dlg').close(); pickSong(sheetEntryId(id)); showMsg('Words added', 1400); if (ear) hearUse(karLines(c.text));   // heard before: the sheet's words take over its times
      if (typeof karOn === 'function' && !karOn()) setTimeout(() => { S.sheetReport = 'Words early or late? Press 🎤 Karaoke words, then 👂 Listen for the words. · ' + S.sheetReport; $('sheet-status').textContent = S.sheetReport; }, 0);
      if (!named) { S.sheetReport = 'Is this the right song? The page you copied didn’t name it. · ' + S.sheetReport; $('sheet-status').textContent = S.sheetReport; }
    } else {
      const t = titleCase($('find-title').value.trim()), artist = $('find-artist').value.trim();
      const r = importSongText(c.text, t || 'My song'), s = r.song;
      if (t) s.title = t;
      if (artist) s.artist = artist + ' · imported';
      const id = 'import:' + s.title;
      S.importReport = `Added “${s.title}”: ${r.report}`; saveImport(id, s);
      S.songs = S.songs.filter(x => x.id !== id); S.songs.push({ id, song: s });
      $('find-dlg').close(); pickSong(id); showMsg('Song added', 1400);
    }
  } catch (err) { findSay(err.message.replace(/\.$/, '') + '. Try another result.', 'bad'); FIND.used = raw; return false; }
  FIND.used = raw; FIND.armed = false; store.set('findDone', true);
  return true;
}

(function initFind() {
  const st = document.createElement('style');
  st.textContent = `dialog#find-dlg{background:var(--panel);color:var(--fg);border:1px solid #3a404b;border-radius:14px;padding:18px 20px;width:min(600px,94vw)} dialog#find-dlg::backdrop{background:#0009}
#find-dlg .fr{display:flex;gap:10px;margin:10px 0} #find-dlg .fr label{flex:1;font-size:12px;color:#9aa3b2} #find-dlg input[type=text]{display:block;width:100%;box-sizing:border-box;margin-top:4px;background:#0e1116;color:var(--fg);border:1px solid #3a404b;border-radius:8px;padding:9px 10px;font-size:15px}
#find-mode{border:1px solid #3a404b;border-radius:10px;padding:8px 12px;margin:10px 0;font-size:14px;line-height:1.9} #find-mode.hidden,#find-edit.hidden{display:none} #find-mode label{display:block;cursor:pointer}
#find-dlg ol{margin:12px 0;padding-left:22px;line-height:1.75;font-size:14px} #find-msg{min-height:2.8em;font-size:14px;line-height:1.4;color:#9fd0ff} #find-msg.bad{color:var(--bad)} #find-go{font-size:16px;padding:10px 16px;width:100%}
#find-dlg kbd{background:#0e1116;border:1px solid #3a404b;border-radius:5px;padding:1px 6px;font:12px ui-monospace,Menlo,monospace}`;
  document.head.appendChild(st);
  const d = document.createElement('dialog'); d.id = 'find-dlg';
  d.innerHTML = `<h2 id="find-h" style="margin-top:0"></h2>
<div class="fr"><label>Song<input type="text" id="find-title" autocomplete="off" spellcheck="false"></label><label>Artist (helps the search)<input type="text" id="find-artist" autocomplete="off" spellcheck="false"></label></div>
<div id="find-mode"><label><input type="radio" name="find-mode" value="words"> <b>Words only</b>: keep StrumAlong’s chords</label><label><input type="radio" name="find-mode" value="sheet"> <b>Words and chords</b>: use the sheet’s chords too</label></div>
<button id="find-go" type="button" class="primary">🔎 Search for it ↗</button>
<ol><li id="find-l1"></li><li>Copy the whole page: <kbd>${MOD}A</kbd> then <kbd>${MOD}C</kbd>. <span id="find-l2"></span></li><li><b>Come back to this tab.</b> It loads by itself. (The first time, Chrome asks to see the clipboard: click Allow.)</li></ol>
<div id="find-msg"></div>
<div style="display:flex;justify-content:space-between;align-items:center;margin-top:8px"><span><button id="find-paste" type="button">📋 Paste</button> <button id="find-edit" type="button">✏️ Type it in</button></span><button id="find-cancel" type="button">Cancel</button></div>
<div class="kbd" style="margin-top:10px">For your own use. The sheet stays in this browser and is never uploaded. Use sites that have the right to show it. ${typeof guideLink === 'function' ? guideLink('kar', '📖 Guide: karaoke words') : ''}</div>`;
  document.body.appendChild(d);
  d.addEventListener('keydown', e => { e.stopPropagation(); if (e.key === 'Enter' && e.target.type === 'text') { e.preventDefault(); findGo(); } });
  d.addEventListener('paste', e => {   // ⌘V anywhere in the window (short text into a box is just typing)
    const t = e.clipboardData?.getData('text') || '';
    if (e.target.type === 'text' && !/\n/.test(t)) return;
    e.preventDefault(); findUse(t);
  });
  d.addEventListener('close', () => { FIND.armed = false; });
  $('find-go').onclick = findGo; $('find-paste').onclick = findPaste; $('find-cancel').onclick = () => d.close();
  $('find-edit').onclick = () => { d.close(); openSheetDlg(true); };
  document.querySelectorAll('input[name=find-mode]').forEach(r => { r.onchange = () => store.set('sheetWordsOnly', r.value === 'words'); });
  window.addEventListener('focus', () => setTimeout(findReturn, 200));
  document.addEventListener('visibilitychange', () => setTimeout(findReturn, 200));
})();
