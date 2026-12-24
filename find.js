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
const FIND_PIC = 'Some pages (Facebook, Pinterest) show the words as a picture, and a picture can’t be copied as text: if you can’t highlight single words with the mouse, pick another page.';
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
  findSay(''); $('find-box').value = ''; $('find-done').classList.add('hidden'); $('find-form').classList.remove('hidden');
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

// Chrome answers nothing until its "see the clipboard" question is clicked, so say what it's waiting for, and offer the
// way that needs no permission: pasting with the keyboard.
async function findClip() {
  const t = setTimeout(() => { if ($('find-dlg').open) { findSay(`Chrome is asking to see the clipboard: click Allow at the top left of the window. Or skip that: click the box below and press ${MOD}V.`, 'ask'); $('find-box').focus(); } }, 500);
  try { return await navigator.clipboard.readText(); } finally { clearTimeout(t); }
}
// back from the other tab: is there a chord sheet on the clipboard?
async function findReturn() {
  if (!FIND.armed || FIND.busy || !$('find-dlg').open || document.hidden || !document.hasFocus()) return;
  FIND.busy = true;
  try { const text = await findClip(); if ($('find-dlg').open) findUse(text, true); }
  catch { findSay(`Got it copied? Click the box below and press ${MOD}V.`, 'ask'); $('find-box').focus(); }
  finally { FIND.busy = false; }
}
async function findPaste() {
  findSay('Reading what you copied…');
  try { const text = await findClip(); if ($('find-dlg').open) findUse(text); }
  catch { findSay(`Chrome didn’t let StrumAlong see the clipboard. Click the box below and press ${MOD}V: that always works.`, 'bad'); $('find-box').focus(); }
}
const titleCase = t => (t === t.toLowerCase() ? t.replace(/(^|\s)\S/g, c => c.toUpperCase()) : t);

// ---- what came in: shown until the person moves on ----
const plural = (n, w) => `${n} ${w}${n === 1 ? '' : 's'}`;
function findDone({ title, facts, list, start, undo }) {
  FIND.armed = false; $('find-form').classList.add('hidden'); $('find-done').classList.remove('hidden');
  $('find-done').innerHTML = `<div class="ok">✅ ${esc(title)}</div><ul>${facts.filter(Boolean).map(f => `<li>${f}</li>`).join('')}</ul>${list ? `<div class="cap">${list.cap}</div><div class="list" tabindex="0">${list.html}</div>` : ''}
<div class="row"><button type="button" class="primary" id="find-start">${start.label}</button><button type="button" id="find-ok">Done</button>${undo ? '<button type="button" id="find-undo">↶ Undo</button>' : ''}</div>`;
  const d = $('find-dlg');
  $('find-start').onclick = () => { d.close(); start.go(); }; $('find-ok').onclick = () => d.close();
  if (undo) $('find-undo').onclick = () => { undo(); d.close(); showMsg('Back as it was', 1400); };
  $('find-start').focus();
}
function findChecked(r) {
  let n = 0;
  findDone({ title: `Got it: ${plural(r.words, 'word')}, ${plural(r.lines.length, 'line')}`,
    facts: [r.fixed ? '' : 'Every word was already right.', r.changed && `<b>${r.changed}</b> put right`, r.added && `<b>${r.added}</b> missing ${r.added === 1 ? 'word' : 'words'} added`, r.gone && `<b>${r.gone}</b> made-up ${r.gone === 1 ? 'word' : 'words'} removed`, r.part ? 'You copied a part of the song. The rest is unchanged.' : '', 'The timing stays as it was.'],
    list: { cap: r.fixed ? 'Your words now. <i>Green</i> is new:' : 'Your words:', html: r.lines.map(l => `<p>${wordsOf(l.s).map(w => (r.fresh[n++] ? `<i>${esc(w)}</i>` : esc(w))).join(' ')}</p>`).join('') },
    start: { label: '▶ Start, and sing', go: () => { if (!S.playing) { if (S.who !== 'listen') setWho('auto'); startStop(); } } }, undo: hearUndo });
}
function findUse(raw, quiet) {
  if (FIND.rock && typeof karTimed === 'function') { const L = karTimed(raw || ''); if (L) { $('find-dlg').close(); karLoadTimed(L); FIND.used = raw; FIND.armed = false; store.set('findDone', true); return true; } }
  if (quiet && raw && raw === FIND.used) { findSay('Waiting for your page… the clipboard still has the last one.'); return false; }
  const c = cleanSheet(raw || ''), ear = FIND.rock && typeof hearUse === 'function' && KAR.d?.ear && KAR.id === FIND.rock;
  const words = document.querySelector('input[name=find-mode]:checked')?.value !== 'sheet';
  if (ear && (FIND.lyr || words || !isSheet(c))) {
    const r = hearUse(raw || '', true); if (r) { FIND.used = raw; findChecked(r); return true; }
    if (FIND.lyr) { const few = String(raw || '').split('\n').filter(l => l.trim()).length < 8; findSay(few ? `No lyrics copied yet. In the other tab press ${MOD}A, then ${MOD}C, and come back.` : 'The song’s words aren’t in what you copied. '+FIND_PIC, few && quiet ? '' : 'bad'); if (!few) FIND.used = raw; return false; }
  }
  if (!isSheet(c)) {
    const lines = String(raw || '').split('\n').filter(l => l.trim()).length;
    if (lines >= 8) findSay('That has no chords in it. StrumAlong uses the chords to work out when each line is sung, so pick a page with chords above the words. (Or paste just the words into 🎤 Karaoke words and press 👂 there.) ' + FIND_PIC, 'bad');
    else findSay(quiet ? `No sheet copied yet. In the other tab press ${MOD}A, then ${MOD}C, and come back.` : 'That doesn’t look like a chord sheet: it needs chords above the words. ' + FIND_PIC, quiet ? '' : 'bad');
    return false;
  }
  try {
    if (FIND.rock) {
      const id = FIND.rock, base = S.songs.find(s => s.id === id), only = document.querySelector('input[name=find-mode]:checked')?.value !== 'sheet';
      const fit = mergeSheet(base.song, c.text, only);
      // the right song agrees with the record on most chords; a page that doesn't even name the song has to agree on more
      const plain = t => t.toLowerCase().replace(/[^a-z0-9]+/g, ' ').trim(), named = plain(raw).includes(plain(base.song.title));
      if (fit.placed < 0.5 || fit.agree < (named ? 0.4 : 0.7)) throw new Error('That looks like a different song: its chords don’t follow this record');
      const had = sheetStore()[id]; setSheet(id, c.text); setWordsOnly(id, only);
      if (!S.songs.some(s => s.id === sheetEntryId(id))) S.songs.push(sheetEntry(id));
      pickSong(sheetEntryId(id)); const hu = ear && hearUse(karLines(c.text), true); if (ear && !hu) setTimeout(() => { S.sheetReport = '⚠ The sheet’s words don’t match what was sung, so the karaoke words stay as they were. · ' + S.sheetReport; $('sheet-status').textContent = S.sheetReport; }, 0);   // heard before: the sheet's words take over its times
      if (typeof karOn === 'function' && !karOn()) setTimeout(() => { S.sheetReport = 'Words early or late? Press 🎤 Karaoke words, then 👂 Listen for the words. · ' + S.sheetReport; $('sheet-status').textContent = S.sheetReport; }, 0);
      if (hu) findChecked(hu);
      else { const n = karLines(c.text).reduce((a, l) => a + wordsOf(l).length, 0), timed = typeof karOn === 'function' && karOn();
        findDone({ title: `Got it: ${plural(n, 'word')} for ${base.title}`, facts: [only ? 'The chords are StrumAlong’s own, as before.' : 'The chords come from your sheet.', named ? '' : 'The page didn’t name this song. Is it the right one?', timed ? '' : 'The words are placed by the chords, so they can be early or late. To have them light up as they’re sung: 🎤 <b>Karaoke words</b>, then 👂 <b>Listen for the words</b>.'],
          start: { label: '▶ Start', go: () => { if (!S.playing) startStop(); } }, undo: () => { setSheet(id, had || ''); if (!had) S.songs = S.songs.filter(x => x.id !== sheetEntryId(id)); pickSong(had ? sheetEntryId(id) : id); } }); }
      if (!named) { S.sheetReport = 'Is this the right song? The page you copied didn’t name it. · ' + S.sheetReport; $('sheet-status').textContent = S.sheetReport; }
    } else {
      const t = titleCase($('find-title').value.trim()), artist = $('find-artist').value.trim();
      const r = importSongText(c.text, t || 'My song'), s = r.song;
      if (t) s.title = t;
      if (artist) s.artist = artist + ' · imported';
      const id = 'import:' + s.title;
      S.importReport = `Added “${s.title}”: ${r.report}`; saveImport(id, s);
      S.songs = S.songs.filter(x => x.id !== id); S.songs.push({ id, song: s });
      pickSong(id); findDone({ title: `Added “${s.title}”`, facts: [esc(r.report), 'It’s in the song menu from now on.'], start: { label: '▶ Start', go: () => { if (!S.playing) startStop(); } } });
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
#find-dlg ol{margin:12px 0;padding-left:22px;line-height:1.75;font-size:14px} #find-msg{min-height:2.8em;font-size:14px;line-height:1.4;color:#9fd0ff} #find-done.hidden,#find-form.hidden{display:none} #find-done .ok{font-size:22px;font-weight:700;color:#7ddc9a;margin:4px 0 8px} #find-done ul{margin:0 0 12px;padding-left:22px;line-height:1.7;font-size:15px} #find-done .cap{font-size:13px;color:#9aa3b2;margin-bottom:4px} #find-done i{font-style:normal;color:#7ddc9a;font-weight:600} #find-done .list{max-height:240px;overflow:auto;background:#0e1116;border:1px solid #3a404b;border-radius:8px;padding:6px 12px;font-size:14px} #find-done .list p{margin:4px 0} #find-done .row{display:flex;gap:10px;margin-top:14px} #find-msg.bad{color:var(--bad)} #find-msg.ask{color:#ffcf33;font-weight:600} #find-box{display:block;width:100%;height:46px;box-sizing:border-box;resize:none;background:#0e1116;color:var(--fg);border:2px dashed #4b5563;border-radius:10px;padding:11px 12px;font-size:15px;text-align:center} #find-box:focus{border-color:#ffcf33;outline:none} #find-go{font-size:16px;padding:10px 16px;width:100%}
#find-dlg kbd{background:#0e1116;border:1px solid #3a404b;border-radius:5px;padding:1px 6px;font:12px ui-monospace,Menlo,monospace}`;
  document.head.appendChild(st);
  const d = document.createElement('dialog'); d.id = 'find-dlg';
  d.innerHTML = `<h2 id="find-h" style="margin-top:0"></h2>
<div id="find-done" class="hidden"></div>
<div id="find-form">
<div class="fr"><label>Song<input type="text" id="find-title" autocomplete="off" spellcheck="false"></label><label>Artist (helps the search)<input type="text" id="find-artist" autocomplete="off" spellcheck="false"></label></div>
<div id="find-mode"><label><input type="radio" name="find-mode" value="words"> <b>Words only</b>: keep StrumAlong’s chords</label><label><input type="radio" name="find-mode" value="sheet"> <b>Words and chords</b>: use the sheet’s chords too</label></div>
<button id="find-go" type="button" class="primary">🔎 Search for it ↗</button>
<ol><li id="find-l1"></li><li>Copy the whole page: <kbd>${MOD}A</kbd> then <kbd>${MOD}C</kbd>. <span id="find-l2"></span></li><li><b>Come back to this tab.</b> It loads by itself. (The first time, Chrome asks to see the clipboard: click Allow.)</li></ol>
<div id="find-msg" role="status"></div>
<textarea id="find-box" spellcheck="false" aria-label="Paste the copied page here" placeholder="Didn’t load? Click here and press ${MOD}V"></textarea>
<div style="display:flex;justify-content:space-between;align-items:center;margin-top:8px"><span><button id="find-paste" type="button">📋 Paste</button> <button id="find-edit" type="button">✏️ Type it in</button></span><button id="find-cancel" type="button">Cancel</button></div>
<div class="kbd" style="margin-top:10px">For your own use. The sheet stays in this browser and is never uploaded. Use sites that have the right to show it. ${typeof guideLink === 'function' ? guideLink('kar', '📖 Guide: karaoke words') : ''}</div></div>`;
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
