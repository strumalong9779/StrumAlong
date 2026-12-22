// StrumAlong · 👂 Listen & lock: play a Rock Out song from ANY source (Spotify, Apple Music, a CD, a record…)
// Add-on. You play the song in your own music app; StrumAlong never touches that app or its audio. It listens
// through the microphone, works out where in the song the music is (by matching what it hears against the
// song's chord map), and runs the Rock Out clock from that. The microphone sound is analysed live and thrown
// away: never recorded, saved or sent anywhere.
//
// How it plugs in: Rock Out's clock follows "the time in the record" (YTV.player.getCurrentTime()). Here a
// stand-in player (EXT) gives that time from the lock instead of from the YouTube video, so the lane, words,
// grading, band and piano all work exactly as they do with the video.
// Keys while another app plays the music: T = tap on the song's first beat, ← → = nudge 50 ms, L = lock again.

const EXT = {
  on: store.get('extSource', false),
  locked: false, paused: true, v0: 0, t0: 0,          // record time = v0 + (now − t0)/1000 while running
  stream: null, an: null, src: null, timer: null, buf: null,
  frames: [], floor: 1, quietSince: 0, musicSince: 0, sawSilence: false,
  score: 0, status: '', lastSearch: 0, lost: 0, ref: null, refKey: '', ended: false,
};
const EXT_HOP_MS = 100, EXT_KEEP_S = 24, EXT_MIN_MUSIC_S = 6, EXT_GRID = 0.1;
const EXT_LAG_S = 0.13;      // the listening window lags the sound by about this much
const EXT_TRACK_S = 5;        // while locked, only the last few seconds count (so a skip shows up quickly)

// ---- the stand-in player (what Rock Out's clock reads) ----
const extPlayer = {
  getPlayerState: () => (EXT.locked && !EXT.paused ? 1 : 2),   // 1 = playing, 2 = paused (YouTube's numbers)
  getCurrentTime: () => extNow(),
  getPlaybackRate: () => 1, getAvailablePlaybackRates: () => [1], setPlaybackRate() {},
  playVideo() {}, pauseVideo() {}, seekTo() {}, cueVideoById() {},
};
function extNow() { return EXT.paused ? EXT.v0 : EXT.v0 + (performance.now() - EXT.t0) / 1000; }
function extSet(v) { EXT.v0 = v; EXT.t0 = performance.now(); }

// Swap the stand-in in (or the real video back) whenever the song or the choice changes.
function extApply() {
  const rock = typeof ytSong === 'function' && ytSong();
  const want = EXT.on && rock;
  window.YT = window.YT || { PlayerState: { PLAYING: 1, PAUSED: 2, ENDED: 0 } };
  if (want && YTV.player !== extPlayer) { EXT.real = YTV.player; EXT.realReady = YTV.ready; YTV.player = extPlayer; YTV.ready = true; }
  if (!want && YTV.player === extPlayer) {
    YTV.player = EXT.real || null; YTV.ready = !!EXT.realReady && !!EXT.real;
    if (EXT.real) { try { if (YTV.ready && rock) EXT.real.cueVideoById(S.song.youtube.id); } catch {} }
    else if (rock && EXT.origShow) { YTV.id = null; EXT.origShow(); }   // the video player was never made: make it now
  }
  if (!want) extStop();
  if (want && EXT.real && EXT.realReady) try { EXT.real.pauseVideo(); } catch {}
  $('yt-box') && $('yt-box').classList.toggle('hidden', want);
  $('ext-box') && $('ext-box').classList.toggle('hidden', !want);
  $('yt-terms') && $('yt-terms').classList.toggle('hidden', want);
  $('src-seg') && $('src-seg').querySelectorAll('button').forEach(b => b.classList.toggle('on', (b.dataset.src === 'ext') === EXT.on));
  if (typeof renderYtVolume === 'function') renderYtVolume();
  extRender();
}

// ---- the song's chord map as "which notes sound when" (on a 0.1 s grid of record time) ----
function chordVec(name) {
  if (!name) return null;
  const [main, bass] = String(name).split('/');
  const p = chordPCs(main.trim()); if (!p) return null;
  const v = new Float32Array(12);
  p.pcs.forEach(pc => { v[pc] = 1; });
  v[p.root] = 1.3;
  if (bass && chordPCs(bass.trim())) v[chordPCs(bass.trim()).root] += 0.6;
  let n = 0; for (let i = 0; i < 12; i++) n += v[i] * v[i]; n = Math.sqrt(n);
  for (let i = 0; i < 12; i++) v[i] /= n;
  return v;
}
function extRef() {
  const key = (S.song && S.song.youtube && S.song.youtube.id) + ':' + S.slots.length;
  if (EXT.ref && EXT.refKey === key) return EXT.ref;
  const sl = S.slots; if (!sl.length) return null;
  const vStart = ytTimeOfBeat(sl[0].beat), last = sl[sl.length - 1];
  const vEnd = ytTimeOfBeat(last.beat + (S.slotBeats || 2));
  const n = Math.ceil((vEnd - vStart) / EXT_GRID) + 1, vec = new Array(n);
  let j = 0;
  for (let i = 0; i < n; i++) {
    const b = ytBeatAt(vStart + i * EXT_GRID);
    while (j + 1 < sl.length && sl[j + 1].beat <= b) j++;
    vec[i] = chordVec(sl[j].chord);
  }
  EXT.ref = { vStart, vEnd, n, vec }; EXT.refKey = key;
  return EXT.ref;
}
const refAt = (R, v) => { const i = Math.round((v - R.vStart) / EXT_GRID); return i >= 0 && i < R.n ? R.vec[i] : null; };

// ---- what the microphone hears: loudness + a 12-note "chroma" (how much of each note name is sounding) ----
function extFrame() {
  const an = EXT.an, sr = S.audio.sampleRate, N = an.fftSize, n = an.frequencyBinCount, d = EXT.buf;
  an.getFloatFrequencyData(d);
  const c = new Float32Array(12); let e = 0;
  const lo = Math.ceil(60 * N / sr), hi = Math.min(n - 1, Math.floor(2000 * N / sr));
  for (let k = lo; k <= hi; k++) {
    const m = Math.pow(10, d[k] / 20); if (!(m > 0)) continue;
    e += m * m;
    const f = k * sr / N, pc = ((Math.round(12 * Math.log2(f / 440)) + 69) % 12 + 12) % 12;
    c[pc] += Math.sqrt(m);   // compressed, so loud bass doesn't drown the chord
  }
  let mean = 0; for (let i = 0; i < 12; i++) mean += c[i]; mean /= 12;
  let nn = 0; for (let i = 0; i < 12; i++) { c[i] = Math.max(0, c[i] - 0.6 * mean); nn += c[i] * c[i]; }   // keep the notes that stand out
  nn = Math.sqrt(nn); if (nn > 0) for (let i = 0; i < 12; i++) c[i] /= nn;
  return { t: performance.now() - EXT_LAG_S * 1000, e, c };
}
// How well the last few seconds of sound fit the song if "now" were at record time o.
function extScore(R, F, now, o, span) {
  let s = 0, k = 0;
  for (const fr of F) {
    if (!fr.music || (span && now - fr.t > span * 1000)) continue;
    const r = refAt(R, o - (now - fr.t) / 1000); if (!r) continue;
    let dot = 0; for (let i = 0; i < 12; i++) dot += r[i] * fr.c[i];
    s += dot; k++;
  }
  return k >= 10 ? s / k : -1;
}
// Search a range of record times; returns the best, how far it stands above the rest, and the runner-up elsewhere.
function extSearch(R, from, to, span) {
  const now = performance.now(), F = EXT.frames, res = [];
  for (let o = from; o <= to; o += EXT_GRID) res.push([o, extScore(R, F, now, o, span)]);
  const ok = res.filter(x => x[1] > -1); if (!ok.length) return null;
  let best = ok[0]; for (const x of ok) if (x[1] > best[1]) best = x;
  for (let o = best[0] - 0.08; o <= best[0] + 0.08; o += 0.02) { const s = extScore(R, F, now, o, span); if (s > best[1]) best = [o, s]; }   // finer
  const sorted = ok.map(x => x[1]).sort((a, b) => a - b), med = sorted[Math.floor(sorted.length / 2)];
  let second = -1; for (const x of ok) if (Math.abs(x[0] - best[0]) > 1.5 && x[1] > second) second = x[1];
  // other spots that fit just as well (songs repeat their chords: verse 1 and verse 3 can sound the same)
  const peaks = [];
  for (let i = 0; i < ok.length; i++) {
    const [o, sc] = ok[i];
    if (sc < best[1] - 0.05) continue;
    if ((ok[i - 1] && ok[i - 1][1] > sc) || (ok[i + 1] && ok[i + 1][1] >= sc)) continue;   // local top only
    if (peaks.some(p => Math.abs(p.o - o) < 1.5)) continue;
    peaks.push({ o: Math.abs(o - best[0]) < 0.15 ? best[0] : o, s: sc });
  }
  if (!peaks.some(p => p.o === best[0])) peaks.push({ o: best[0], s: best[1] });
  peaks.sort((a, b) => b.s - a.s);
  return { o: best[0], s: best[1], med, second, peaks: peaks.slice(0, 4), at: now };
}

// ---- the listening loop ----
function extTick() {
  if (!EXT.an) return;
  const fr = extFrame(), now = performance.now(), F = EXT.frames;
  // Loud = the music; quiet = well below how loud it has recently been (a pause, or the song hasn't started).
  // Armed (you clicked Listen & lock, then press play): the first jump in sound = the song starting. Lock at once,
  // to the song's start; the check a few seconds later fine-tunes it (records differ in how long their intro is).
  if (EXT.armed) {
    const prev = F.filter(x => now - x.t < 1500).map(x => x.e).sort((a, z) => a - z), med = prev.length ? prev[Math.floor(prev.length / 2)] : 0;
    if (prev.length >= 5 && fr.e > Math.max(1e-8, 8 * med)) {
      const R0 = extRef();
      EXT.armed = false; EXT.frames = []; EXT.musicSince = now; EXT.sawSilence = true; EXT.inQuiet = false; EXT.quietSince = 0;
      if (R0) { extSet(R0.vStart); EXT.lockScore = 0; EXT.locked = true; EXT.paused = false; EXT.provisional = true; EXT.lost = 0; EXT.cands = null; EXT.status = 'locked'; }
    }
  }
  const recent = F.filter(x => now - x.t < 20000).map(x => x.e).sort((a, z) => a - z);
  const loudRef = recent.length > 10 ? recent[Math.floor(recent.length * 0.8)] : fr.e;
  fr.music = fr.e > 1e-8 && fr.e > loudRef * 0.05;
  F.push(fr); while (F.length && now - F[0].t > EXT_KEEP_S * 1000) F.shift();
  if (!fr.music) { EXT.quietSince ||= now; EXT.musicSince = 0; } else { EXT.musicSince ||= now; EXT.quietSince = 0; }
  // music stopped (paused in the other app, or the song ended) → the lane holds where the music stopped
  if (EXT.quietSince && now - EXT.quietSince > 1200 && !EXT.inQuiet) {
    EXT.inQuiet = true; EXT.sawSilence = true;
    if (EXT.locked && !EXT.paused) { EXT.v0 = extNow() - (now - EXT.quietSince) / 1000; EXT.paused = true; }
  }
  if (fr.music && EXT.inQuiet && EXT.musicSince && now - EXT.musicSince > 300) {
    EXT.inQuiet = false;
    EXT.frames = F.filter(x => x.t >= EXT.musicSince - 50);   // what came before the pause belongs to another stretch of time
    if (EXT.locked && EXT.paused) { EXT.t0 = EXT.musicSince; EXT.paused = false; EXT.resumeCheck = true; }   // carry on from where it stopped; the next check corrects a skip
  }
  const R = extRef(); if (!R) return;
  const musicS = EXT.frames.filter(x => x.music).length * EXT_HOP_MS / 1000;
  if (now - EXT.lastSearch < 1000 || musicS < 3) { extRender(); return; }
  EXT.lastSearch = now;
  if (!EXT.locked) {
    if (musicS < EXT_MIN_MUSIC_S) { EXT.status = 'listening'; extRender(); return; }
    // Fresh start (music began after a quiet moment while listening): the song is near its beginning, so look
    // there first. Otherwise (it was already playing) search the whole song.
    let r = null, fresh = false;
    if (EXT.sawSilence && EXT.musicSince) {
      const heard = (now - EXT.musicSince) / 1000;
      r = extSearch(R, R.vStart - 30 + heard, R.vStart + 25 + heard);
      if (r && r.s > 0.45 && r.s - r.med >= 0.12) {   // the music only just started: the earliest good match is the one
        fresh = true;
        const first = r.peaks.slice().sort((a, b) => a.o - b.o)[0]; if (first) { r.o = first.o; r.peaks = [first]; }
      }
    }
    if (!fresh) { if (musicS < EXT_MIN_MUSIC_S + (EXT.relock ? 2 : 0)) { EXT.status = 'searching'; extRender(); return; } r = extSearch(R, R.vStart, R.vEnd); }
    if (r && r.s > 0.45 && r.s - r.med > 0.12) {
      extSet(r.o); EXT.locked = true; EXT.paused = false; EXT.lost = 0; EXT.score = EXT.lockScore = r.s; EXT.ended = false; EXT.relock = false; EXT.armed = false;
      EXT.cands = r.peaks.length > 1 ? r.peaks.map(p => ({ o: p.o, at: r.at })).sort((a, b) => a.o - b.o) : null;
      EXT.unsure = !!EXT.cands;   // a repeated verse can look the same as another: offer the choices
      EXT.status = 'locked';
    } else EXT.status = 'searching';
  } else if (EXT.provisional) {
    if (musicS >= EXT_MIN_MUSIC_S - 1) {
      const heard = (now - EXT.musicSince) / 1000, r = extSearch(R, R.vStart - 30 + heard, R.vStart + 25 + heard);
      EXT.provisional = false;
      if (r && r.s > 0.45 && r.s - r.med >= 0.12) {
        const first = r.peaks.slice().sort((a, b) => a.o - b.o)[0] || r;   // the music just started: the earliest good match
        extSet(first.o); EXT.score = EXT.lockScore = r.s; EXT.status = 'locked';
      } else { EXT.locked = false; EXT.status = 'searching'; }   // didn't fit the start: search the whole song
    }
  } else if (!EXT.paused) {
    // Locked: check a small window around where we think we are, and follow gently.
    const p = extNow(), w = EXT.resumeCheck ? 4 : 1.2;
    const r = extSearch(R, p - w, p + w, EXT_TRACK_S);
    if (r && r.s > Math.max(0.4, (EXT.lockScore || 0.5) * 0.85) && r.s - r.med > 0.05) {
      const d = r.o - p;
      if (Math.abs(d) > 0.06) extSet(p + (Math.abs(d) > 0.5 ? d : d * 0.5));
      EXT.lost = 0; EXT.score = r.s; EXT.resumeCheck = false; EXT.status = 'locked';
      if (!EXT.lockScore) EXT.lockScore = r.s;   // how well a good lock fits (a skip shows up as a clear drop)
    } else if (++EXT.lost >= 2) {   // lost it (a skip in the other app?): start over with only the newest sound
      EXT.locked = false; EXT.status = 'searching'; EXT.sawSilence = false; EXT.relock = true; EXT.cands = null;
      EXT.frames = EXT.frames.filter(x => now - x.t < 3500);
    }
  }
  // the song is over
  if (EXT.locked && !EXT.ended && extNow() > R.vEnd + 2) { EXT.ended = true; EXT.locked = false; if (S.playing) finish(); }
  extRender();
}

async function extListen() {
  if (EXT.an) { extStop(); extRender(); return; }
  ensureAudio(); if (!S.audio) return;
  try {
    EXT.stream = await navigator.mediaDevices.getUserMedia({ audio: { echoCancellation: false, noiseSuppression: false, autoGainControl: false } });
  } catch (e) { EXT.status = 'blocked'; extRender(); return; }
  EXT.src = S.audio.createMediaStreamSource(EXT.stream);
  EXT.an = S.audio.createAnalyser(); EXT.an.fftSize = 8192; EXT.an.smoothingTimeConstant = 0.5;
  EXT.src.connect(EXT.an);   // analysed only, never recorded
  EXT.sink = S.audio.createGain(); EXT.sink.gain.value = 0;   // silent: keeps Chrome feeding the analyser, nothing reaches the speakers
  EXT.an.connect(EXT.sink); EXT.sink.connect(S.audio.destination);
  EXT.buf = new Float32Array(EXT.an.frequencyBinCount);
  Object.assign(EXT, { frames: [], floor: 1, quietSince: 0, musicSince: 0, sawSilence: false, inQuiet: false, unsure: false, armed: true, provisional: false, locked: false, paused: true, lost: 0, status: 'listening', lastSearch: 0, manualPause: false, ended: false });
  EXT.timer = setInterval(extTick, EXT_HOP_MS);
  if (S.mode !== 'fixed' && !S.demo) { S.mode = 'fixed'; resetRun(); renderControls(); }
  if (!S.playing) start();   // the lane waits (count-in) until the lock lands
  extRender();
}
function extStop() {
  clearInterval(EXT.timer); EXT.timer = null;
  try { EXT.src && EXT.src.disconnect(); EXT.sink && EXT.sink.disconnect(); } catch {}
  if (EXT.stream) EXT.stream.getTracks().forEach(t => t.stop());
  EXT.stream = EXT.src = EXT.an = null; EXT.locked = false; EXT.paused = true; EXT.status = '';
}
// Tap on the song's first beat (no mic needed)
function extTap() {
  if (!S.slots.length) return;
  if (!S.playing) start();
  extSet(ytTimeOfBeat(S.slots[0].beat)); EXT.locked = true; EXT.paused = false; EXT.lost = 0; EXT.status = 'tapped'; EXT.ended = false;
  extRender();
}
function extPick(i) {   // "it's this spot": one of the equally good matches
  const c = EXT.cands && EXT.cands[i]; if (!c) return;
  extSet(c.o + (performance.now() - c.at) / 1000); EXT.cands = null; EXT.unsure = false; EXT.locked = true; EXT.paused = false; EXT.lost = 0; EXT.status = 'locked';
  extRender();
}
function extNudge(sec) { if (EXT.locked) { extSet(extNow() + sec); EXT.status = EXT.status === 'tapped' ? 'tapped' : 'locked'; extRender(); } }

function extRender() {
  const st = $('ext-status'), b = $('ext-listen'); if (!st || !b) return;
  b.classList.toggle('on', !!EXT.an);
  b.textContent = EXT.an ? '■ Stop listening' : '👂 Listen & lock';
  const mm = v => { v = Math.max(0, v); return Math.floor(v / 60) + ':' + String(Math.floor(v % 60)).padStart(2, '0'); };
  const msg = {
    '': 'Start the song in your music app, then click <b>👂 Listen &amp; lock</b> (or press <b>T</b> right on its first beat).',
    listening: '👂 Ready: press <b>play</b> in your music app. StrumAlong locks on the first sound.',
    searching: '🔎 Finding the spot in the song…',
    locked: `✅ Locked at <b>${mm(extNow())}</b>${EXT.paused ? ' · paused (music stopped)' : ''}`,
    tapped: `👆 Tapped · <b>${mm(extNow())}</b> · <b>←</b> <b>→</b> nudge if it's early or late`,
    blocked: 'Microphone blocked: allow it in Chrome\'s address bar, then try again.',
  }[EXT.status] ?? '';
  if (st.innerHTML !== msg) st.innerHTML = msg;
  // Not sure which repeat of the chords we're in: show the spots (with their words, if a chord sheet was added).
  // Drawn only when the choices change, so a button never changes under your mouse.
  const pk = $('ext-pick'), cands = EXT.status === 'locked' ? EXT.cands : null;
  if (pk && pk._c !== cands) {
    pk._c = cands;
    if (!cands) { pk.innerHTML = ''; return; }
    const label = c => {
      const v = c.o + (performance.now() - c.at) / 1000, b = ytBeatAt(v);
      let j = 0; while (j + 1 < S.slots.length && S.slots[j + 1].beat <= b) j++;
      const sl = S.slots[j];
      let w = ''; try { w = lineCells(sl.verse, sl.line).map(x => x.word || '').join(' ').replace(/\s+/g, ' ').trim().slice(0, 28); } catch {}
      return mm(v) + (w ? ' · ' + w.replace(/[<>&]/g, '') + '…' : '');
    };
    pk.innerHTML = 'Same chords in more than one place. Where are you? ' +
      cands.map((c, i) => `<button type="button" data-pick="${i}">${label(c)}</button>`).join(' ');
    pk.querySelectorAll('[data-pick]').forEach(b => b.onclick = () => extPick(+b.dataset.pick));
  }
}

// ---- wiring ----
(function extInit() {
  const seg = $('src-seg');
  if (seg) seg.querySelectorAll('button').forEach(b => b.onclick = () => {
    EXT.on = b.dataset.src === 'ext'; store.set('extSource', EXT.on);
    if (S.playing) stop();
    extApply();
  });
  $('ext-listen') && ($('ext-listen').onclick = () => extListen());
  $('ext-tap') && ($('ext-tap').onclick = () => extTap());
  window.addEventListener('keydown', e => {
    if (!EXT.on || !ytSong() || e.target.closest('input, textarea, select')) return;
    if (e.key === 't' || e.key === 'T') { e.preventDefault(); extTap(); }
    else if (e.key === 'l' || e.key === 'L') { e.preventDefault(); EXT.locked = false; EXT.cands = null; EXT.lost = 0; EXT.sawSilence = false; if (!EXT.an) extListen(); else { EXT.status = 'searching'; extRender(); } }
    else if (e.key === 'ArrowLeft' && S.mode !== 'follow') { e.preventDefault(); extNudge(-0.05); }
    else if (e.key === 'ArrowRight' && S.mode !== 'follow') { e.preventDefault(); extNudge(0.05); }
  });
  // follow song changes (useSong → ytShow)
  const origShow = EXT.origShow = window.ytShow;
  window.ytShow = function () {   // don't wait for YouTube's player script: another app's music needs no YouTube at all
    EXT.ref = null; EXT.locked = false; EXT.status = EXT.an ? 'listening' : '';
    const r = origShow.apply(this, arguments); extApply();
    Promise.resolve(r).then(() => extApply(), () => {});
    return r;
  };
  extApply();
  window.EXT = EXT; window.extListen = extListen; window.extTap = extTap;
})();
