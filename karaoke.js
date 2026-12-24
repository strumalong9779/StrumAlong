// StrumAlong: 🎤 Karaoke words. A chord sheet has no timing in it, so words placed by its chords land early or late.
// Here you play the record once and tap as each line (or each word) starts. The words then light up in time, with the
// chords above them where they really fall. Lyrics that already carry times ([01:23.45] at the start of each line) load as they are.
// Everything is kept in this browser only: { songId: { lines: [{ s: text, t: beat, w?: [beats] }], nudge } }.
'use strict';

const KAR = { d: null, id: null, key: '', tap: null };
const karStore = () => store.get('karaoke', {});
const karSave = () => { const a = karStore(); if (KAR.d) a[KAR.id] = KAR.d; else delete a[KAR.id]; store.set('karaoke', a); };
const karId = () => { const x = curEntry(); return x ? (x.song.sheetOf || x.id) : null; };
const karOffered = () => { const x = curEntry(); return !!x && (!!x.song.youtube || isUserSong(x.id)); };
const karOn = () => !!KAR.d && !KAR.tap && KAR.d.lines.some(l => l.t != null) && (S.verse === 'all' || S.song.verses.length === 1);
const wordsOf = s => s.split(/\s+/).filter(Boolean);
const syll = w => Math.max(1, (w.toLowerCase().replace(/[^a-z]/g, '').replace(/(?<=[^aeiouyl])e$|es$/, '').match(/[aeiouy]+/g) || []).length);

// where the song is now, in beats (the record's own time, so it holds at any speed and from any source)
function karBeat() {
  if (!S.playing) return -1e9;
  if (!timed()) return S.slots[Math.min(S.pos, S.slots.length - 1)]?.beat ?? 0;
  const lane = (performance.now() - S.t0) / beatMs();
  if (ytSong() && YTV.ready && !YTV.pre && YTV.player.getPlayerState?.() === 1) {
    const rec = ytBeatAt(YTV.player.getCurrentTime()); if (Math.abs(rec - lane) > 0.3) return rec;   // just jumped: trust the record
  }
  return lane;
}

// ---- lines from text ----
function karLines(text) {   // the words of a chord sheet (or plain words), one entry per sung line; "[Chorus]" on its own repeats the earlier one
  const out = [], seen = {}; let sec = null, had = false;
  const flush = () => { if (sec && !had && seen[sec]) out.push(...seen[sec]); };
  const anyChords = String(text).split('\n').some(l => isChordLine(l) || /\[[A-G][^\]]*\]/.test(l));
  for (const raw of String(text).replace(/\r/g, '').split('\n')) {
    const t = raw.trim(); if (!t) continue;
    const h = headerOf(t);
    if (h) { flush(); sec = h.toLowerCase().replace(/[\s\d:]+$/, ''); had = false; continue; }
    if ((anyChords && isChordLine(raw)) || isTabLine(raw) || FIND_JUNK.test(t) || /^\{.*\}$/.test(t) || /^(capo|key|tuning|tempo|bpm)\b.{0,20}$/i.test(t)) continue;
    const s = raw.replace(/\[[A-G][^\]]*\]/g, '').replace(/\s+/g, ' ').trim(); if (!s) continue;
    if (sec) { if (!had) seen[sec] = []; seen[sec].push(s); }
    had = true; out.push(s);
  }
  flush();
  return out;
}
const LRC = /\[(\d{1,2}):(\d{2}(?:[.:]\d{1,3})?)\]/g;
function karTimed(text) {   // lyrics with times: [mm:ss.xx] words
  const out = [];
  for (const raw of String(text).split('\n')) {
    const at = [...raw.matchAll(LRC)]; if (!at.length) continue;
    const s = raw.replace(LRC, '').replace(/<[\d:.]+>/g, '').replace(/\s+/g, ' ').trim(); if (!s) continue;
    at.forEach(m => out.push({ s, sec: +m[1] * 60 + parseFloat(m[2].replace(':', '.')) }));
  }
  return out.length >= 5 ? out.sort((a, b) => a.sec - b.sec) : null;
}
const beatAtSec = sec => (ytSong() ? ytBeatAt(sec) : sec * (S.song.normalTempo || 100) / 60);

// ---- times for every word: tapped ones as they are, the rest spread over the line by syllables ----
function karPlan() {
  const L = KAR.d.lines.filter(l => l.t != null).slice().sort((a, b) => a.t - b.t);
  const sy = L.map(l => wordsOf(l.s).reduce((a, w) => a + syll(w), 0));
  const pace = L.map((l, i) => (i + 1 < L.length ? (L[i + 1].t - l.t) / sy[i] : 9)).sort((a, b) => a - b);
  const per = Math.min(1.2, Math.max(0.2, pace[Math.floor(pace.length * 0.35)] || 0.5));   // beats a syllable, from the lines that follow each other closely
  return L.map((l, i) => {
    const gap = i + 1 < L.length ? L[i + 1].t - l.t : 1e9, ws = wordsOf(l.s), len = Math.min(gap * 0.96, sy[i] * per * 1.1);
    let acc = 0; const w = ws.map((x, k) => { const t = l.w?.[k] ?? l.t + len * acc / sy[i]; acc += syll(x); return t; });
    const end = l.w?.length ? Math.min(l.t + gap, w[w.length - 1] + Math.max(0.5, syll(ws[ws.length - 1]) * per)) : l.t + len;
    return { t: l.t, end, ws, w };
  });
}

// ---- show it ----
function karHTML(p, nextT, cls) {
  const marks = p.ws.map(() => []), tail = [];
  let prev = null;
  for (const s of S.slots) {   // chord changes that fall in this line, over the word being sung there
    const change = s.chord !== prev; prev = s.chord;
    if (s.beat < p.t - 0.6 || s.beat >= nextT - 0.6) continue;
    if (!change && s.beat > p.t + 0.6) continue;
    if (s.beat > p.end + 0.3) { tail.push(s.chord); continue; }
    let k = 0; p.w.forEach((t, j) => { if (t <= s.beat + 0.3) k = j; });
    if (marks[k][marks[k].length - 1] !== s.chord) marks[k].push(s.chord);
  }
  const ch = c => `<b style="color:${chordColor(c)}">${esc(c)}</b>`;
  return `<div class="kl ${cls}">` + p.ws.map((w, k) => `<span class="kw"><span class="kc">${marks[k].map(ch).join(' ') || '&nbsp;'}</span><span class="kt">${esc(w)}</span></span>`).join('') +
    (tail.length ? `<span class="kw"><span class="kc">${tail.slice(0, 6).map(ch).join(' ')}</span><span class="kt dim">♪</span></span>` : '') + '</div>';
}
function karDraw() {
  const box = $('kar-view'), on = karOn();
  if ($('lyrics').classList.contains('kar') !== (on || !!KAR.tap)) $('lyrics').classList.toggle('kar', on || !!KAR.tap);
  if (KAR.tap) { karTapDraw(); return; }
  if (!on) { if (KAR.key) { KAR.key = ''; box.innerHTML = ''; } return; }
  if (!KAR.plan) KAR.plan = karPlan();
  const P = KAR.plan, b = karBeat() - (KAR.d.nudge || 0) * (S.tempo || 100) / 60;
  let i = 0; for (let k = 1; k < P.length; k++) if (b >= Math.max(P[k - 1].end, P[k].t - 2)) i = k;   // the next line moves up as soon as this one is over
  const key = i + '|' + S.song.title + '|' + S.slots.length;
  if (key !== KAR.key) {
    KAR.key = key; const nx = k => (k + 1 < P.length ? P[k + 1].t : 1e9);
    box.innerHTML = '<div id="kar-dots"></div>' + (i > 0 ? karHTML(P[i - 1], nx(i - 1), 'past') : '') + karHTML(P[i], nx(i), 'now') + [1, 2].map(d => (P[i + d] ? karHTML(P[i + d], nx(i + d), 'n' + d) : '')).join('');
    KAR.els = [...box.querySelectorAll('.kl.now .kt:not(.dim)')];
  }
  const p = P[i];
  KAR.els.forEach((el, k) => { const a = p.w[k], z = k + 1 < p.w.length ? p.w[k + 1] : p.end, f = b <= a ? 0 : b >= z ? 100 : Math.round(100 * (b - a) / Math.max(0.05, z - a)); if (el._f !== f) { el._f = f; el.style.backgroundPosition = `${100 - f}% 0`; } });
  const wait = p.t - b, lead = i ? p.t - P[i - 1].end : 99, dots = wait > 0 && wait <= 4 && lead >= 4 ? '●'.repeat(Math.ceil(wait)) : '';   // a count-in after a long break
  const D = $('kar-dots'); if (D && D.textContent !== dots) D.textContent = dots;
}

// ---- tap it ----
function karUnits() { return KAR.tap.words ? KAR.d.lines.flatMap((l, i) => wordsOf(l.s).map((_, k) => [i, k])) : KAR.d.lines.map((_, i) => [i, 0]); }
async function karStart(from, words) {
  if (S.playing) stop();
  if (S.auto) setAuto(false);
  KAR.tap = { words, u: 0, n0: performance.now() }; const U = karUnits(); KAR.tap.U = U; KAR.tap.u = Math.max(0, U.findIndex(x => x[0] === from)); KAR.key = '';
  document.activeElement?.blur?.(); karDraw();
  await listen();
  const back = from > 0 ? KAR.d.lines.slice(0, from).reverse().find(l => l.t != null) : null;
  if (back && ytSong() && !EXT.on) { for (let k = 0; k < 100 && KAR.tap && (YTV.pre || YTV.player.getPlayerState() !== 1); k++) await new Promise(r => setTimeout(r, 100)); if (KAR.tap) YTV.player.seekTo(Math.max(0, ytTimeOfBeat(Math.max(0, back.t - 4))), true); }
}
function karTapNow() {
  const T = KAR.tap; if (!T || T.hear || !S.playing || T.u >= T.U.length) return;
  const b = karBeat() - (KAR.d.nudge || 0) * (S.tempo || 100) / 60; if (b < -1.5) return;   // still counting in
  const [i, k] = T.U[T.u], l = KAR.d.lines[i];
  if (T.words) { if (k === 0) { l.t = b; l.w = [b]; } else (l.w ||= [])[k] = b; } else { l.t = b; delete l.w; }
  T.u++; KAR.key = ''; KAR.plan = null; T.flash = performance.now();
  if (T.u >= T.U.length) karDone(true);
}
function karBack() {   // that one was wrong: go back a line and hear it again
  const T = KAR.tap; if (!T || T.hear) return;
  const i = Math.max(0, (T.U[Math.min(T.u, T.U.length - 1)][0]) - (T.U[T.u]?.[1] ? 0 : 1));
  T.u = T.U.findIndex(x => x[0] === i); const at = KAR.d.lines[i].t; KAR.key = '';
  if (at != null && ytSong() && !EXT.on && YTV.ready) YTV.player.seekTo(Math.max(0, ytTimeOfBeat(Math.max(0, at - 4))), true);
}
function karDone(all) {
  const T = KAR.tap; if (!T || T.hear) return; KAR.tap = null; KAR.key = ''; KAR.plan = null;
  const cut = T.U[T.u]; if (T.words && cut && cut[1] > 0) { const l = KAR.d.lines[cut[0]]; delete l.w; }   // stopped in the middle of a line: spread that one
  karSave(); if (S.playing) stop(); karButtons(); lastKey = ''; renderAll();
  if (all) showMsg('🎤 Timed!', 1600);
}
function karTapDraw() {
  if (KAR.tap.hear) { hearDraw(); return; }
  const T = KAR.tap, box = $('kar-view'), key = 'tap' + T.u + S.playing; if (key === KAR.key) return; KAR.key = key;
  const [i, k] = T.U[Math.min(T.u, T.U.length - 1)], L = KAR.d.lines, ws = wordsOf(L[i].s);
  const big = T.words ? ws.map((w, j) => `<span class="${j < k ? 'td' : j === k ? 'tn' : ''}">${esc(w)}</span>`).join(' ') : `<span class="tn">${esc(L[i].s)}</span>`;
  box.innerHTML = `<div class="ktip">Press <kbd>Space</kbd> the moment ${T.words ? 'each <b>word</b> is' : 'this <b>line</b> starts being'} sung · <kbd>⌫</kbd> back a line · <kbd>Esc</kbd> stop and keep · ${i + 1} of ${L.length}</div>
<div class="kp">${i ? esc(L[i - 1].s) : '&nbsp;'}</div><div class="kb">${big}</div><div class="kp">${L[i + 1] ? esc(L[i + 1].s) : ''}</div><div class="kp">${L[i + 2] ? esc(L[i + 2].s) : ''}</div>
<button id="kar-tapbtn" type="button" class="primary">👆 Tap (Space)</button>`;
  $('kar-tapbtn').onpointerdown = e => { e.preventDefault(); karTapNow(); };
}

// ---- save every song's words to a file, and load them in another browser or at another address ----
const KAR_FILE = 'strumalong-karaoke';
function karExport() {
  const a = karStore(), ids = Object.keys(a).filter(id => a[id]?.lines?.length); if (!ids.length) return null;
  const songs = {}; ids.forEach(id => { songs[id] = { title: (S.songs.find(x => x.id === id)?.song.title || '').replace(' (with my sheet)', ''), ...a[id] }; });
  return { file: KAR_FILE, version: 1, songs };
}
function karSaveFile() {
  const x = karExport(); if (!x) { karNote('No timed words to save yet.', 1); return; }
  const a = document.createElement('a'); a.href = URL.createObjectURL(new Blob([JSON.stringify(x)], { type: 'application/json' })); a.download = 'StrumAlong-my-words.json'; a.click(); setTimeout(() => URL.revokeObjectURL(a.href), 5000);
  const n = Object.keys(x.songs).length; karNote(`Saved ${n} song${n === 1 ? '' : 's'} to your Downloads folder: ${a.download}`);
}
const karNote = (t, bad) => { const m = $('kar-msg'); m.textContent = t; m.classList.toggle('ok', !bad); };
function karClean(d) {   // only what the app itself writes, whatever is in the file
  const num = v => typeof v === 'number' && Number.isFinite(v) && Math.abs(v) < 1e5, str = v => (typeof v === 'string' ? v.replace(/\s+/g, ' ').trim().slice(0, 300) : '');
  const lines = L => (Array.isArray(L) ? L.slice(0, 2000).map(l => { const s = str(l?.s); if (!s) return null; const o = { s, t: num(l.t) ? l.t : null }; if (o.t != null && Array.isArray(l.w) && l.w.length === wordsOf(s).length && l.w.every(num)) o.w = l.w.slice(); return o; }).filter(Boolean) : []);
  const o = { lines: lines(d?.lines), nudge: num(d?.nudge) ? Math.max(-5, Math.min(5, d.nudge)) : 0 }; if (!o.lines.some(l => l.t != null)) return null;
  if (d.ear) o.ear = 1; if (d.mine) o.mine = 1; const was = lines(d.was); if (was.length) o.was = was;
  if (Array.isArray(d.h)) o.h = d.h.slice(0, 20000).filter(x => Array.isArray(x) && str(x[0]) && num(x[1]) && num(x[2]) && (x[3] === 0 || x[3] === 1)).map(x => [str(x[0]), x[1], x[2], x[3]]);
  return o;
}
function karImport(text) {   // adds songs that have no words here; the ones that do are only replaced when asked
  let x; try { x = JSON.parse(text); } catch { x = null; }
  if (x?.file !== KAR_FILE || typeof x.songs !== 'object' || !x.songs) { karNote('That isn’t a file made with 💾 Save to a file.', 1); return; }
  const a = karStore(), add = [], same = [], clash = {};
  for (const [id, d] of Object.entries(x.songs).slice(0, 2000)) {
    if (id === '__proto__' || id.length > 300) continue; const c = karClean(d); if (!c) continue; const name = String(d.title || '').slice(0, 80) || id.replace(/\.json$|^import:/g, '');
    if (!a[id]) { a[id] = c; add.push(name); } else if (JSON.stringify(a[id].lines) === JSON.stringify(c.lines)) same.push(name); else clash[id] = { c, name };
  }
  const put = () => { store.set('karaoke', a); const ok = JSON.stringify(karStore()) === JSON.stringify(a); karLoad(); lastKey = ''; renderAll(); openKar(); if (!ok) karNote('This browser has no room left for them. Remove some songs’ words first.', 1); return ok; };
  if (!put()) return;
  const names = Object.values(clash).map(v => v.name), bits = [];
  if (add.length) bits.push(`Loaded: ${add.join(', ')}.`); if (same.length) bits.push(`Already here: ${same.join(', ')}.`); if (names.length) bits.push(`You already have other words for ${names.join(', ')}. `);
  karNote(bits.join(' ') || 'There are no timed words in that file.', !bits.length);
  if (names.length) { const b = document.createElement('button'); b.type = 'button'; b.textContent = 'Use the ones from the file'; b.onclick = () => { for (const id in clash) a[id] = clash[id].c; if (put()) karNote(`Loaded: ${names.join(', ')}.`); }; $('kar-msg').append(b); }
}

// ---- the window ----
function openKar(text) {
  if (KAR.tap?.hear) hearEnd();
  if (S.playing) stop();
  KAR.id = karId(); KAR.d = karStore()[KAR.id] || null;
  const sheet = sheetFor(KAR.id), x = curEntry();
  const words = text != null ? text : KAR.d ? KAR.d.lines.map(l => l.s).join('\n') : sheet ? karLines(sheet).join('\n')
    : isUserSong(x.id) ? S.song.lines.map(l => l.map(c => c[1].replace(/⟨[^⟩]*⟩/g, '')).join(' ').replace(/\s+/g, ' ').trim()).filter(Boolean).join('\n') : '';
  $('kar-text').value = words; $('kar-h').textContent = '🎤 Karaoke words for ' + x.song.title.replace(' (with my sheet)', '');
  $('kar-remove').style.visibility = KAR.d ? 'visible' : 'hidden'; karNote('', 1); $('kar-export').classList.toggle('hidden', !Object.keys(karStore()).length); karFrom();
  $('kar-find').classList.toggle('hidden', !x.song.youtube); $('kar-ear').classList.toggle('hidden', !x.song.youtube); $('kar-keep').classList.toggle('hidden', !KAR.d); $('kar-was').classList.toggle('hidden', !KAR.d?.was); $('kar-find').textContent = KAR.d?.ear ? '🔎 Check the words' : '🔎 Find the words'; $('kar-self').open = !x.song.youtube;
  $('kar-dl').textContent = HEAR.loaded || store.get('hearModel', 0) ? '' : 'The first time, it gets a speech model for this browser (about 210 MB, once).';
  if (!$('kar-dlg').open) $('kar-dlg').showModal();
}
function karFrom() {   // start at the top, or go on from a later line
  const L = $('kar-text').value.split('\n').map(s => s.trim()).filter(Boolean), old = KAR.d?.lines || [], sel = $('kar-from');
  const first = L.findIndex((s, i) => !(old[i] && old[i].s === s && old[i].t != null));
  sel.innerHTML = L.map((s, i) => `<option value="${i}">${i + 1}. ${esc(s.slice(0, 44))}</option>`).join('');
  sel.value = first > 0 ? first : 0; $('kar-count').textContent = L.length ? `${L.length} lines` : 'No words yet';
}
function karTake() {   // keep the times of lines that didn't change
  const L = $('kar-text').value.split('\n').map(s => s.replace(/\s+/g, ' ').trim()).filter(Boolean), old = KAR.d?.lines || []; let j = 0;
  const lines = L.map(s => { for (let k = j; k < old.length; k++) if (old[k].s === s) { j = k + 1; return old[k]; } return { s, t: null }; });
  KAR.d = { lines, nudge: KAR.d?.nudge || 0 }; KAR.plan = null; KAR.key = '';
}
function karFix() {   // corrected words take over the times of the line they were typed in
  const L = $('kar-text').value.split('\n').map(s => s.replace(/\s+/g, ' ').trim()).filter(Boolean), old = KAR.d.lines, same = L.filter(s => old.some(o => o.s === s)).length;
  if (KAR.d.ear && L.length > 3 && same < L.length / 2 && hearUse(L)) return;   // a whole new set of words: match them with what was heard
  const sim = (a, b) => { const x = wordsOf(a.toLowerCase()), y = wordsOf(b.toLowerCase()); return x.filter(w => y.includes(w)).length / Math.max(x.length, y.length); };
  const n = L.length, m = old.length, D = Array.from({ length: n + 1 }, () => new Float32Array(m + 1)); // pair the lines up in order, by how alike they are
  for (let i = n - 1; i >= 0; i--) for (let j = m - 1; j >= 0; j--) D[i][j] = Math.max(D[i + 1][j], D[i][j + 1], D[i + 1][j + 1] + 0.1 + sim(L[i], old[j].s));
  const out = []; let i = 0, j = 0;
  while (i < n) {
    if (j < m && D[i][j] === Math.fround(D[i + 1][j + 1] + 0.1 + sim(L[i], old[j].s))) { const o = old[j], s = L[i], same = wordsOf(s).length === wordsOf(o.s).length; out.push(o.s === s ? o : { s, t: o.t, ...(o.w && same ? { w: o.w } : {}) }); i++; j++; }
    else if (j < m && D[i][j] === D[i][j + 1]) j++; else { out.push({ s: L[i], t: null }); i++; }
  }
  KAR.d = { ...KAR.d, lines: out, mine: 1 };
}
function karLoadTimed(list) {   // lyrics that came with times: ready at once
  KAR.id = karId(); KAR.d = { lines: list.map(x => ({ s: x.s, t: beatAtSec(x.sec) })), nudge: 0 }; KAR.plan = null; KAR.key = '';
  karSave(); karButtons(); lastKey = ''; renderAll(); showMsg('🎤 Timed words added', 1600);
}
function karLoad() { KAR.id = karId(); KAR.d = karOffered() ? karStore()[KAR.id] || null : null; KAR.plan = null; KAR.key = ''; if (KAR.tap) { if (KAR.tap.hear) HEAR.on = false; KAR.tap = null; } karButtons(); }
function karButtons() {
  const has = !!KAR.d?.lines.some(l => l.t != null);
  $('kar-btn').classList.toggle('hidden', !karOffered()); $('kar-btn').textContent = has ? '🎤 Fix the words' : '🎤 Karaoke words';
  $('kar-check').classList.toggle('hidden', !KAR.d?.ear || !!KAR.d.was); $('kar-nudge').classList.toggle('hidden', !has); $('kar-nv').textContent = has && KAR.d.nudge ? `${KAR.d.nudge > 0 ? '+' : '−'}${Math.abs(KAR.d.nudge).toFixed(2)} s` : '';
}
function karNudge(v) { if (!KAR.d) return; KAR.d.nudge = Math.round(((KAR.d.nudge || 0) + v) * 100) / 100; karSave(); karButtons(); }

(function initKar() {
  const st = document.createElement('style');
  st.textContent = `#lyrics.kar .lyr-line{display:none!important} #kar-view{display:none} #lyrics.kar #kar-view{display:block}
#kar-bar{float:right;font-size:12px;display:flex;gap:6px;align-items:center;text-transform:none;letter-spacing:0} #kar-bar button{font-size:12px;padding:4px 9px} #kar-nudge{display:inline-flex;gap:4px;align-items:center;color:#9aa3b2} #kar-nudge.hidden,#kar-btn.hidden,#kar-check.hidden,#kar-was.hidden{display:none}
.kl{display:flex;flex-wrap:wrap;column-gap:.32em;margin:0 0 10px;line-height:1.2} .kw{display:inline-flex;flex-direction:column} .kc{font-size:15px;min-height:19px;white-space:nowrap} .kt{font-size:21px}
.kl.now .kc{font-size:19px;min-height:24px} .kl.now .kt{font-size:33px;font-weight:700;background:linear-gradient(90deg,#ffcf33 50%,#eef1f6 50%);background-size:200% 100%;background-position:100% 0;-webkit-background-clip:text;background-clip:text;color:transparent} .kl.now .kt.dim{background:none;color:#6b7280}
.kl.past{opacity:.28} .kl.n1{opacity:.6} .kl.n2{opacity:.34} .kt.dim{color:#6b7280} #kar-dots{height:22px;color:#ffcf33;font-size:18px;letter-spacing:6px}
.ktip{font-size:13px;color:#9aa3b2;margin-bottom:12px} .ktip kbd,#kar-dlg kbd{background:#0e1116;border:1px solid #3a404b;border-radius:5px;padding:1px 6px;font:12px ui-monospace,Menlo,monospace} .kp{font-size:18px;opacity:.4;margin:6px 0} .kb{font-size:32px;font-weight:700;margin:8px 0;line-height:1.25} .kb .tn{color:#ffcf33} .kb .td{opacity:.35} #kar-tapbtn{margin-top:12px;font-size:17px;padding:12px 26px}
dialog#kar-dlg{background:var(--panel);color:var(--fg);border:1px solid #3a404b;border-radius:14px;padding:18px 20px;width:min(640px,94vw)} dialog#kar-dlg::backdrop{background:#0009} #kar-text{width:100%;height:250px;box-sizing:border-box;background:#0e1116;color:var(--fg);border:1px solid #3a404b;border-radius:8px;padding:8px;font:14px/1.5 system-ui} #kar-dlg .r{display:flex;justify-content:space-between;align-items:center;gap:10px;margin-top:10px;flex-wrap:wrap;font-size:14px} #kar-from{max-width:300px} #kar-msg{color:var(--bad);min-height:1.3em;font-size:14px;margin-top:6px} #kar-msg.ok{color:#7ddc9a} #kar-msg button{margin-left:6px} #kar-files{border-top:1px solid #3a404b;padding-top:10px;color:#9aa3b2} #kar-export.hidden,#kar-find.hidden,#kar-ear.hidden,#kar-keep.hidden{display:none} #kar-ear{margin-bottom:10px} #kar-ear .kbd{margin-top:8px} #kar-hear{font-size:16px;padding:10px 18px} #kar-self{margin-top:10px;font-size:14px} #kar-self summary{cursor:pointer;color:#9aa3b2}`;
  document.head.appendChild(st);
  const bar = document.createElement('div'); bar.id = 'kar-bar';
  bar.innerHTML = '<span id="kar-nudge" title="All the words a little earlier or later. Works while the song plays"><button type="button" id="kar-early">◀ earlier</button><button type="button" id="kar-late">later ▶</button><span id="kar-nv"></span></span><button type="button" id="kar-check" title="Copy a lyrics page and it puts wrong and made-up words right. The timing stays">🔎 Check the words</button><button type="button" id="kar-btn"></button>';
  $('lyrics').prepend(bar); const v = document.createElement('div'); v.id = 'kar-view'; $('lyrics').querySelector('h2').after(v);
  const d = document.createElement('dialog'); d.id = 'kar-dlg';
  d.innerHTML = `<h2 id="kar-h" style="margin-top:0"></h2>
<div id="kar-ear"><button type="button" id="kar-hear" class="primary">👂 Listen for the words</button>
<div class="kbd">Plays the song once, out loud, and listens. It works out which word is sung when, by itself. Leave the box empty and it writes down what it hears; with the words in the box, it keeps yours and only times them (best). <span id="kar-dl"></span></div></div>
<textarea id="kar-text" spellcheck="false" placeholder="Empty: the words are written down by ear. Or paste them here, one line for each line that's sung, in order (repeat the chorus each time). Lyrics with times, like [00:12.30], load ready-timed."></textarea>
<div class="r"><span id="kar-count"></span><span><button type="button" id="kar-find">🔎 Find the words</button> <button type="button" id="kar-keep">Save the words</button></span></div>
<details id="kar-self"><summary>Or tap the timing yourself</summary><div class="r"><span>Press <kbd>Space</kbd> as <label><input type="radio" name="kar-u" value="line" checked> each line</label> <label><input type="radio" name="kar-u" value="word"> each word</label> is sung</span></div>
<div class="r"><label>Start at <select id="kar-from"></select></label> <button type="button" id="kar-go">▶ Start and tap</button></div></details>
<div id="kar-msg"></div>
<div class="r" id="kar-files"><span>Use them in another browser:</span><span><button type="button" id="kar-export" title="One file with the timed words of all your songs">💾 Save to a file</button> <button type="button" id="kar-import" title="Load a file made with Save to a file">📂 Load from a file</button><input type="file" id="kar-file" accept=".json,application/json" hidden></span></div>
<div class="r"><span><button type="button" id="kar-remove">Remove</button> <button type="button" id="kar-was">↶ Back to what it heard</button></span><span><button type="button" id="kar-cancel">Cancel</button></span></div>
<div class="kbd" style="margin-top:8px">For your own use. The words stay in this browser and are never uploaded. ${typeof guideLink === 'function' ? guideLink('kar', '📖 Guide: karaoke words') : ''}</div>`;
  document.body.appendChild(d);
  d.addEventListener('keydown', e => e.stopPropagation());
  $('kar-btn').onclick = () => openKar(); $('kar-cancel').onclick = () => { d.close(); karLoad(); }; $('kar-text').oninput = karFrom;
  $('kar-text').addEventListener('paste', e => { const L = karTimed(e.clipboardData?.getData('text') || ''); if (L) { e.preventDefault(); d.close(); karLoadTimed(L); } });
  $('kar-find').onclick = () => { d.close(); KAR.d?.ear ? openFind(true, false, true) : openFind(true); };
  $('kar-check').onclick = () => openFind(true, false, true);
  $('kar-export').onclick = karSaveFile; $('kar-import').onclick = () => $('kar-file').click();
  $('kar-file').onchange = async e => { const f = e.target.files[0]; e.target.value = ''; if (!f) return; if (f.size > 2e7) { karNote('That file is too big to be a words file.', 1); return; } karImport(await f.text()); };
  $('kar-was').onclick = () => { const { was, mine, ...k } = KAR.d; KAR.d = { ...k, lines: was }; karSave(); d.close(); karLoad(); lastKey = ''; renderAll(); };
  $('kar-remove').onclick = () => { KAR.d = null; karSave(); d.close(); karLoad(); lastKey = ''; renderAll(); };
  $('kar-go').onclick = () => {
    karTake(); if (!KAR.d.lines.length) { karNote('Put the words in first.', 1); KAR.d = null; return; }
    const from = +$('kar-from').value || 0, words = document.querySelector('input[name=kar-u]:checked').value === 'word';
    karSave(); d.close(); karStart(from, words);
  };
  $('kar-keep').onclick = () => {   // a word put right: every time stays
    if (!KAR.d) { karNote('These words have no timing yet. Press 👂 Listen for the words.', 1); return; }
    karFix(); karSave(); d.close(); karLoad(); lastKey = ''; renderAll(); showMsg('Saved', 1000);
  };
  $('kar-hear').onclick = () => { const L = $('kar-text').value.split('\n').map(s => s.replace(/\s+/g, ' ').trim()).filter(Boolean); d.close(); hearStart(KAR.d?.ear && L.join('\n') === KAR.d.lines.map(l => l.s).join('\n') && !KAR.d.mine ? [] : L); };
  $('kar-early').onclick = e => { e.currentTarget.blur(); karNudge(-0.05); }; $('kar-late').onclick = e => { e.currentTarget.blur(); karNudge(0.05); };
  // while tapping, the keyboard belongs to the tapping
  window.addEventListener('keydown', e => {
    if (!KAR.tap || document.querySelector('dialog[open]')) return;
    if (e.code === 'Space') { e.preventDefault(); e.stopImmediatePropagation(); if (!e.repeat) karTapNow(); }
    else if (e.key === 'Backspace') { e.preventDefault(); e.stopImmediatePropagation(); karBack(); }
    else if (e.key === 'Escape') { e.preventDefault(); e.stopImmediatePropagation(); if (KAR.tap.hear) hearEnd(); else karDone(false); }
  }, true);
  const us = window.useSong; window.useSong = function (s) { const r = us(s); karLoad(); return r; };
  for (const f of ['stop', 'finish']) { const o = window[f]; window[f] = function () { const r = o.apply(this, arguments); if (KAR.tap) karDone(false); return r; }; }
  const loopK = () => { try { karDraw(); } catch (e) { console.warn(e); } requestAnimationFrame(loopK); }; requestAnimationFrame(loopK);
})();
