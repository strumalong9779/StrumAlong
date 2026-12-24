// StrumAlong: put the words of a chord sheet on a Rock Out song.
// You paste a chord sheet you have (chords above the words, or ChordPro). It is lined up with the
// Rock Out song's own timing: the sheet's chords are matched, in order, to the chords the Listener
// heard in the record. Where they disagree, the sheet wins; where the sheet has nothing (an intro,
// a solo), the Rock Out chords stay. The timing never changes.
// The sheet stays in this browser only (localStorage). It is never uploaded, and never written
// into a song file.
'use strict';

const SHEETS_KEY = 'rockSheets';
const sheetStore = () => store.get(SHEETS_KEY, {});
function sheetFor(id) { return id ? sheetStore()[id] || null : null; }
// "Words only": the sheet's chords are used to time the words, but StrumAlong's own chords stay.
const wordsOnly = id => !!store.get('rockSheetWords', {})[id];
function setWordsOnly(id, on) { const all = store.get('rockSheetWords', {}); if (on) all[id] = 1; else delete all[id]; store.set('rockSheetWords', all); }
function setSheet(id, text) {
  const all = sheetStore();
  if (text) all[id] = text; else delete all[id];
  store.set(SHEETS_KEY, all);
}

// ---- the sheet as a list of chord events: { root, quality, words, lineStart, label } ----
function sheetEvents(text) {
  const p = parseText(text), ev = [];
  let carry = null;
  for (const l of p.lines) {
    l.cells.forEach((c, k) => {
      const ch = c.chord || carry; if (!ch) return;   // words before the first chord: nowhere to put them yet
      carry = ch;
      const w = (c.words || '').replace(/\s+/g, ' ').trim();
      if (!c.chord && ev.length && k === 0) {          // a lyric line with no chords: it rides on the chord before
        ev.push({ root: ch.root, quality: ch.quality, words: w, lineStart: true, label: l.label, carried: true });
        return;
      }
      ev.push({ root: ch.root, quality: ch.quality, words: w, lineStart: k === 0, label: k === 0 ? l.label : null });
    });
  }
  return { title: p.title, artist: p.artist, ev };
}

// how alike two chords are (same chord 2, same root 0.8, sharing two notes 0.4, else -1.2)
const PCS = (root, quality) => quality === 'm' ? [root, root + 3, root + 7].map(x => x % 12)
  : quality === 'dim' ? [root, root + 3, root + 6].map(x => x % 12) : [root, root + 4, root + 7].map(x => x % 12);
function chordSim(a, b) {
  if (!a || !b) return -1.2;
  if (a.root === b.root && a.quality === b.quality) return 2;
  if (a.root === b.root) return 0.8;
  const pa = PCS(a.root, a.quality), pb = new Set(PCS(b.root, b.quality));
  return pa.filter(x => pb.has(x)).length >= 2 ? 0.4 : -1.2;
}
function parseName(name) {
  const c = name && parseChord(String(name).split('/')[0]);
  return c ? { root: ((c.root % 12) + 12) % 12, quality: c.quality } : null;
}
const SPELL = ['C', 'C#', 'D', 'Eb', 'E', 'F', 'F#', 'G', 'Ab', 'A', 'Bb', 'B'];   // the usual spellings on chord sheets
const nameOf = c => SPELL[((c.root % 12) + 12) % 12] + c.quality;

// ---- line the events up with the song's chord runs (one pass per transposition) ----
const GAP_EVENT = 1.0, GAP_RUN = 0.6, STAY = 0.3;
function alignOnce(ev, runs, shift) {
  const n = ev.length, m = runs.length, NEG = -1e9;
  const M = [], X = [], bM = [], bX = [];
  for (let i = 0; i <= n; i++) { M.push(new Float64Array(m + 1).fill(NEG)); X.push(new Float64Array(m + 1).fill(NEG)); bM.push(new Int8Array(m + 1)); bX.push(new Int8Array(m + 1)); }
  X[0][0] = 0;
  const T = (i, j) => Math.max(M[i][j], X[i][j]);
  const sim = ev.map(e => runs.map(r => chordSim({ root: (e.root + shift) % 12, quality: e.quality }, r.c)));
  for (let i = 0; i <= n; i++) for (let j = 0; j <= m; j++) {
    if (i === 0 && j === 0) continue;
    if (i > 0 && j > 0) {
      const a = T(i - 1, j - 1), b = M[i - 1][j] - STAY;
      M[i][j] = sim[i - 1][j - 1] + Math.max(a, b); bM[i][j] = a >= b ? 0 : 1;   // 0 new run, 1 same run as the event before
    }
    const se = i > 0 ? T(i - 1, j) - GAP_EVENT : NEG, sr = j > 0 ? T(i, j - 1) - GAP_RUN : NEG;
    X[i][j] = Math.max(se, sr); bX[i][j] = se >= sr ? 0 : 1;                        // 0 skip an event, 1 skip a run
  }
  // backtrace: which run each event sits on (-1 = left out)
  const at = new Array(n).fill(-1);
  let i = n, j = m, inM = M[n][m] >= X[n][m];
  while (i > 0 || j > 0) {
    if (inM && i > 0 && j > 0) {
      at[i - 1] = j - 1; const how = bM[i][j]; i--;
      if (how === 0) { j--; inM = M[i][j] >= X[i][j]; } else inM = true;
    } else {
      const how = bX[i][j];
      if (how === 0) i--; else j--;
      inM = M[i][j] >= X[i][j];
    }
  }
  return { score: T(n, m), at };
}

// ---- merge: the song's timing, the sheet's chords and words ----
function mergeSheet(song, text, keepChords) {
  const { ev } = sheetEvents(text);
  if (ev.length < 4) throw new Error('No chords found in that text. Paste a chord sheet with chords above the words (or ChordPro).');
  const cells = song.lines.flat().map(([c]) => c);
  const runs = [];
  cells.forEach((c, k) => {
    if (runs.length && runs[runs.length - 1].name === c) runs[runs.length - 1].len++;
    else runs.push({ name: c, c: parseName(c), start: k, len: 1 });
  });
  let best = null;
  for (let s = 0; s < 12; s++) { const r = alignOnce(ev, runs, s); if (!best || r.score > best.score) best = { ...r, shift: s }; }
  const placed = best.at.filter(x => x >= 0).length;
  if (placed < Math.max(4, ev.length * 0.4)) throw new Error(`That sheet doesn't seem to match this recording (only ${placed} of ${ev.length} chords lined up).`);

  // put each run's events across its cells, in order
  const chord = cells.slice(), word = cells.map(() => ''), lineAt = new Set(), label = {};
  const fromSheet = cells.map(() => false);
  const byRun = new Map();
  best.at.forEach((r, k) => { if (r >= 0) { if (!byRun.has(r)) byRun.set(r, []); byRun.get(r).push(k); } });
  let agree = 0;
  for (const [r, list] of byRun) {
    const run = runs[r];
    list.forEach((k, q) => {
      const e = ev[k], cell = run.start + Math.min(run.len - 1, Math.floor(q * run.len / list.length));
      const nm = nameOf({ root: (e.root + best.shift) % 12, quality: e.quality });
      if (run.c && nm === nameOf(run.c)) agree++;
      // the sheet's chord from here to the next event in this run (or the run's end)
      const nextQ = q + 1 < list.length ? run.start + Math.min(run.len - 1, Math.floor((q + 1) * run.len / list.length)) : run.start + run.len;
      for (let x = cell; x < Math.max(cell + 1, nextQ); x++) { chord[x] = nm; fromSheet[x] = true; }
      word[cell] = (word[cell] ? word[cell] + ' ' : '') + e.words;
      if (e.lineStart) lineAt.add(cell);
      if (e.label && !label[cell]) label[cell] = e.label;
    });
  }
  // a short stretch the sheet didn't cover (a wobble in the Listener's chart) keeps the sheet's chord;
  // a long one (an intro, a solo) keeps the record's chords
  for (let k = 0; k < cells.length;) {
    if (fromSheet[k]) { k++; continue; }
    let e = k; while (e < cells.length && !fromSheet[e]) e++;
    if (k > 0 && e < cells.length && e - k <= 4) for (let x = k; x < e; x++) chord[x] = chord[k - 1];
    k = e;
  }
  if (keepChords) cells.forEach((c, k) => { chord[k] = c; });
  // lines: a new line where a sheet line starts, otherwise every 8 cells
  const lines = []; let cur = [];
  cells.forEach((_, k) => {
    if (cur.length && (lineAt.has(k) || cur.length >= 8 && !word[k])) { lines.push(cur); cur = []; }
    const w = word[k].trim();
    cur.push([chord[k], label[k] ? `⟨${label[k]}⟩ ${w}`.trim() : w]);
  });
  if (cur.length) lines.push(cur);

  const moved = best.shift ? ` · moved ${best.shift <= 6 ? 'up ' + best.shift : 'down ' + (12 - best.shift)} to match the record` : '';
  const report = keepChords ? `Words from your sheet, StrumAlong's chords (${placed} of ${ev.length} places lined up)` : `${placed}/${ev.length} sheet chords lined up · ${Math.round(100 * agree / Math.max(1, placed))}% agree with the Listener${moved}`;
  const merged = { ...song, lines, verses: [{ name: 'Whole song' }], withSheet: true };
  return { song: merged, report, placed: placed / ev.length, agree: agree / Math.max(1, placed) };
}

// ---- hook into the app ----
// The original Rock Out song is never changed. A song with your sheet is a separate entry in the
// song menu, "<title> (with my sheet)", rebuilt from the original and your saved sheet each time.
function songIdOf(song) { return S.songs?.find(x => x.song === song)?.id || null; }
const SHEET_PREFIX = 'sheet:';
const sheetEntryId = baseId => SHEET_PREFIX + baseId;
function sheetEntry(baseId) {
  const base = S.songs.find(x => x.id === baseId); if (!base?.song?.youtube) return null;
  return { id: sheetEntryId(baseId), song: { ...base.song, title: base.song.title + ' (with my sheet)', sheetOf: baseId } };
}
function addSheetEntries() {
  for (const baseId of Object.keys(sheetStore())) {
    const e = sheetEntry(baseId);
    if (e && !S.songs.some(x => x.id === e.id)) S.songs.push(e);
  }
}
function applyRockSheet(song) {
  S.sheetReport = '';
  if (!song?.youtube) return song;
  let out = song;
  if (song.sheetOf) {
    const text = sheetFor(song.sheetOf);
    if (text) {
      try { const r = mergeSheet(song, text, wordsOnly(song.sheetOf)); S.sheetReport = r.report; out = r.song; }
      catch (err) { S.sheetReport = 'Chord sheet not used: ' + err.message; }
    }
  }
  renderSheetBtn(song);
  return out;
}
function renderSheetBtn(song) {
  const b = document.getElementById('sheet-btn'); if (!b) return;
  b.textContent = song.sheetOf ? '📋 Change or remove my chord sheet'
    : sheetFor(songIdOf(song)) ? '📋 Go to the version with my chord sheet' : '🔎 Find the words (and chords)';
  const mb = document.getElementById('sheet-mode');
  if (mb) { mb.classList.toggle('hidden', !song.sheetOf); mb.textContent = wordsOnly(song.sheetOf) ? '🎸 Use the sheet’s chords too' : '🎸 Words only: keep StrumAlong’s chords'; }
  const st = document.getElementById('sheet-status'); if (st) st.textContent = S.sheetReport || '';
}
const curEntry = () => S.songs.find(x => x.id === store.get('song', null)) || S.songs.find(x => x.id === $('song-pick').value);   // first visit: nothing picked yet
const baseIdOf = x => x.song.sheetOf || x.id;
function pickSong(id) {
  const x = S.songs.find(s => s.id === id); if (!x) return;
  fillSongPicker(); $('song-pick').value = id; store.set('song', id); useSong(x.song);
}
function openSheetDlg(type) {
  const x = curEntry(); if (!x?.song?.youtube) return;
  const baseId = baseIdOf(x);
  if (!x.song.sheetOf && sheetFor(baseId)) { pickSong(sheetEntryId(baseId)); return; }   // already has a sheet: go there
  if (!sheetFor(baseId) && type !== true && typeof openFind === 'function') { openFind(true, true); return; }   // none yet: help find one
  document.getElementById('sheet-song').textContent = S.songs.find(s => s.id === baseId)?.song.title || x.song.title;
  document.getElementById('sheet-text').value = sheetFor(baseId) || '';
  document.getElementById('sheet-msg').textContent = '';
  document.getElementById('sheet-remove').style.visibility = sheetFor(baseId) ? 'visible' : 'hidden';
  document.getElementById('sheet-dlg').showModal();
}
function removeSheet(baseId) {
  setSheet(baseId, null); setWordsOnly(baseId, false);
  S.songs = S.songs.filter(s => s.id !== sheetEntryId(baseId));
}
function initSheetUI() {
  const btn = document.getElementById('sheet-btn'); if (!btn) return;
  btn.onclick = () => openSheetDlg();
  document.getElementById('sheet-find').onclick = () => { document.getElementById('sheet-dlg').close(); openFind(true); };
  document.getElementById('sheet-mode').onclick = () => { const x = curEntry(); if (!x?.song?.sheetOf) return; if (S.playing) stop(); setWordsOnly(x.song.sheetOf, !wordsOnly(x.song.sheetOf)); pickSong(x.id); };
  document.getElementById('sheet-cancel').onclick = () => document.getElementById('sheet-dlg').close();
  document.getElementById('sheet-remove').onclick = () => {
    const x = curEntry(); if (!x) return;
    const baseId = baseIdOf(x);
    removeSheet(baseId);
    document.getElementById('sheet-dlg').close();
    pickSong(baseId);
    showMsg('Chord sheet removed', 1200);
  };
  document.getElementById('sheet-use').onclick = () => {
    const x = curEntry(); if (!x) return;
    const baseId = baseIdOf(x), base = S.songs.find(s => s.id === baseId), text = document.getElementById('sheet-text').value;
    if (!base) return;
    try { mergeSheet(base.song, text); }
    catch (err) { document.getElementById('sheet-msg').textContent = err.message; return; }
    setSheet(baseId, text);
    if (!S.songs.some(s => s.id === sheetEntryId(baseId))) S.songs.push(sheetEntry(baseId));
    document.getElementById('sheet-dlg').close();
    pickSong(sheetEntryId(baseId));
    showMsg('Chord sheet added', 1200);
  };
}
initSheetUI();
