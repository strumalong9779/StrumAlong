// StrumAlong · 🎵 Hum a song (add-on): hum a tune, get a song.
// You hum (or sing "la la") along to a click. StrumAlong hears the notes (pitch tracking, the same idea as the
// singing corrector), snaps them to the beat and to the key it finds, and writes simple, singable chords under
// them (one per bar, or two). Change any chord with a click, or roll the dice for other chords. Save it and it's a
// normal StrumAlong song: play along, sing it, record it in the 🎚 Studio, export an MP3. A tune you made up is yours.
// The microphone is used only while you hum; your humming is kept only if you choose to keep it as a Studio track.

const HUM = {
  tempo: store.get('humTempo', 90), bars: store.get('humBars', 8), bpb: store.get('humBpb', 4), per: store.get('humPer', 1),
  state: 'idle', frames: [], notes: [], key: null, chords: [], keep: true, pcm: null, T0: 0,
};
const NOTE_NAMES_S = ['C', 'C#', 'D', 'D#', 'E', 'F', 'F#', 'G', 'G#', 'A', 'A#', 'B'];
const NOTE_NAMES_F = ['C', 'Db', 'D', 'Eb', 'E', 'F', 'Gb', 'G', 'Ab', 'A', 'Bb', 'B'];
const FLAT_KEYS = new Set([5, 10, 3, 8, 1]);   // F, Bb, Eb, Ab, Db (major); minor keys use their relative major

// ---------- pitch: YIN on short windows of the microphone ----------
function humYin(x, sr) {
  const N = x.length, W = N >> 1, d = new Float32Array(W);
  let rms = 0; for (let i = 0; i < N; i++) rms += x[i] * x[i]; rms = Math.sqrt(rms / N);
  if (rms < 0.01) return { f: 0, rms };
  const tMin = Math.floor(sr / 1000), tMax = Math.min(W - 1, Math.floor(sr / 70));
  for (let t = 1; t <= tMax; t++) { let s = 0; for (let i = 0; i < W; i++) { const v = x[i] - x[i + t]; s += v * v; } d[t] = s; }
  let run = 0, tau = -1;
  for (let t = 1; t <= tMax; t++) { run += d[t]; d[t] = run ? d[t] * t / run : 1; }
  for (let t = tMin; t <= tMax; t++) if (d[t] < 0.15) { while (t + 1 <= tMax && d[t + 1] < d[t]) t++; tau = t; break; }
  if (tau < 0) return { f: 0, rms };
  const a = d[tau - 1], b = d[tau], c = d[tau + 1] ?? b, p = (a - c) / (2 * (a - 2 * b + c) || 1);
  return { f: sr / (tau + (isFinite(p) ? p : 0)), rms, q: 1 - b };
}

// ---------- recording: a click, a count-in, then you hum ----------
const humBeatMs = () => 60000 / HUM.tempo;
const humPer = () => (HUM.bpb === 3 ? 1 : HUM.per);   // a waltz bar takes one chord
async function humStart() {
  if (HUM.state === 'rec' || HUM.state === 'count') { humStop(); return; }
  ensureAudio();
  let stream;
  try { stream = await navigator.mediaDevices.getUserMedia({ audio: { echoCancellation: false, noiseSuppression: false, autoGainControl: false } }); }
  catch (e) { HUM.msg = /Permission|NotAllowed/i.test(e.name + e.message) ? 'Microphone blocked: allow it in Chrome\'s address bar' : 'Could not start the microphone'; humRender(); return; }
  const ctx = S.audio;
  HUM.stream = stream; HUM.src = ctx.createMediaStreamSource(stream);
  HUM.an = ctx.createAnalyser(); HUM.an.fftSize = 2048;
  HUM.sink = ctx.createGain(); HUM.sink.gain.value = 0;
  HUM.src.connect(HUM.an); HUM.an.connect(HUM.sink); HUM.sink.connect(ctx.destination);
  HUM.buf = new Float32Array(2048); HUM.frames = []; HUM.notes = []; HUM.chords = []; HUM.msg = '';
  // keep the humming itself too (for an optional 🎤 Studio track): the Studio's recorder, if it's loaded
  HUM.pcmChunks = []; HUM.pcmStart = null;
  try {
    if (!ctx.__stuRec && typeof STU_WORKLET === 'string') { const u = URL.createObjectURL(new Blob([STU_WORKLET], { type: 'text/javascript' })); await ctx.audioWorklet.addModule(u); ctx.__stuRec = true; }
    if (ctx.__stuRec) {
      HUM.rec = new AudioWorkletNode(ctx, 'strumalong-recorder', { numberOfInputs: 1, numberOfOutputs: 1, outputChannelCount: [1] });
      HUM.src.connect(HUM.rec); HUM.rec.connect(HUM.sink);
      HUM.rec.port.onmessage = e => { if (HUM.pcmStart == null) HUM.pcmStart = performance.now() - (ctx.currentTime - e.data.f0 / ctx.sampleRate) * 1000; HUM.pcmChunks.push(e.data.data); };
    }
  } catch {}
  // when what you hum reaches us, it's this late against the click you heard (output + input + analysis window)
  HUM.lag = ((ctx.outputLatency || 0) + (ctx.baseLatency || 0)) * 1000 + 15 + 1024 / ctx.sampleRate * 1000;
  const bm = humBeatMs(), now = performance.now();
  HUM.T0 = now + 400 + HUM.bpb * bm;   // beat 0 = after a one-bar count-in
  HUM.end = HUM.T0 + HUM.bars * HUM.bpb * bm;
  // the click: every beat from the count-in to the end (accent on the 1)
  const at0 = ctx.currentTime + 0.4;
  for (let k = -HUM.bpb; k < HUM.bars * HUM.bpb; k++) {
    const at = at0 + (k + HUM.bpb) * bm / 1000, o = ctx.createOscillator(), g = ctx.createGain();
    o.frequency.value = ((k % HUM.bpb) + HUM.bpb) % HUM.bpb === 0 ? 1500 : 1000;
    g.gain.setValueAtTime(k < 0 ? 0.35 : 0.18, at); g.gain.exponentialRampToValueAtTime(0.001, at + 0.05);
    o.connect(g).connect(S.master || ctx.destination); o.start(at); o.stop(at + 0.06);
    (HUM.clicks ||= []).push(o);
  }
  HUM.state = 'count';
  HUM.timer = setInterval(humTick, 20);
  humRender();
}
function humTick() {
  const now = performance.now();
  if (now >= HUM.end + 300) { humStop(); return; }
  HUM.an.getFloatTimeDomainData(HUM.buf);
  const r = humYin(HUM.buf, S.audio.sampleRate), beat = (now - HUM.lag - HUM.T0) / humBeatMs();
  if (now >= HUM.T0 && HUM.state === 'count') HUM.state = 'rec';
  if (beat >= -0.25 && r.f > 70 && r.f < 1100) HUM.frames.push({ b: beat, m: 69 + 12 * Math.log2(r.f / 440), r: r.rms });
  HUM.live = r.f > 0 ? 69 + 12 * Math.log2(r.f / 440) : null; HUM.liveBeat = (now - HUM.T0) / humBeatMs();
  humDrawLive();
}
function humStop() {
  clearInterval(HUM.timer); HUM.timer = null;
  (HUM.clicks || []).forEach(o => { try { o.stop(); } catch {} }); HUM.clicks = [];
  try { HUM.src && HUM.src.disconnect(); HUM.an && HUM.an.disconnect(); HUM.sink && HUM.sink.disconnect(); HUM.rec && (HUM.rec.port.postMessage('stop'), HUM.rec.disconnect()); } catch {}
  if (HUM.stream) HUM.stream.getTracks().forEach(t => t.stop());
  HUM.stream = HUM.src = HUM.an = null;
  // the humming as sound (for the optional Studio track)
  const n = (HUM.pcmChunks || []).reduce((s, c) => s + c.length, 0);
  if (n && HUM.pcmStart != null) {
    const pcm = new Int16Array(n); let p = 0;
    for (const c of HUM.pcmChunks) for (let i = 0; i < c.length; i++) pcm[p++] = Math.max(-32768, Math.min(32767, Math.round(c[i] * 32767)));
    HUM.pcm = { pcm, rate: S.audio.sampleRate, b: (HUM.pcmStart - HUM.lag + 1024 / S.audio.sampleRate * 1000 - HUM.T0) / humBeatMs(), tempo: HUM.tempo };
  } else HUM.pcm = null;
  HUM.pcmChunks = [];
  humAnalyse();
}

// ---------- frames → notes → key → snapped, quantized melody ----------
function humSegment(F) {
  // smooth the pitch (median of 5), then cut wherever the pitch moves away or the voice stops
  const m = F.map((f, i) => { const w = F.slice(Math.max(0, i - 2), i + 3).filter(x => Math.abs(x.b - f.b) < 0.4).map(x => x.m).sort((a, b) => a - b); return { ...f, s: w[w.length >> 1] }; });
  const out = []; let cur = null;
  const close = () => { if (cur && cur.e - cur.b >= 0.15) { const ps = cur.ps.slice().sort((a, b) => a - b); out.push({ b: cur.b, e: cur.e, m: ps[ps.length >> 1] }); } cur = null; };
  const hop = 20 / humBeatMs();
  for (const f of m) {
    if (cur && (f.b - cur.last > 3 * hop || Math.abs(f.s - median(cur.ps)) > 0.7)) {
      // a jump: only cut if it holds for a few frames (not a scoop or a wobble)
      if (f.b - cur.last > 3 * hop) close();
      else { cur.jump = (cur.jump || 0) + 1; if (cur.jump >= 3) { const keep = cur.ps.slice(0, -2); cur.ps = keep.length ? keep : cur.ps; cur.e = f.b - 2 * hop; const nb = f.b - 2 * hop; close(); cur = { b: nb, e: f.b, last: f.b, ps: [f.s] }; } else { cur.last = f.b; cur.e = f.b + hop; } continue; }
    }
    // the same pitch again ("da-da"): the voice dips between the two, so a dip then a rise starts a new note
    if (cur && cur.peak && f.r < 0.45 * cur.peak) cur.dip = true;
    else if (cur && cur.dip && f.r > 0.7 * cur.peak && f.b - cur.b > 0.25) { cur.e = f.b; close(); }
    if (!cur) cur = { b: f.b, e: f.b + hop, last: f.b, ps: [], peak: 0 };
    cur.ps.push(f.s); cur.e = f.b + hop; cur.last = f.b; cur.jump = 0; cur.peak = Math.max(cur.peak || 0, f.r);
  }
  close();
  return out;
  function median(a) { const s = a.slice().sort((x, y) => x - y); return s[s.length >> 1]; }
}
// Krumhansl–Kessler key profiles
const KK_MAJ = [6.35, 2.23, 3.48, 2.33, 4.38, 4.09, 2.52, 5.19, 2.39, 3.66, 2.29, 2.88];
const KK_MIN = [6.33, 2.68, 3.52, 5.38, 2.60, 3.53, 2.54, 4.75, 3.98, 2.69, 3.34, 3.17];
function humKey(notes) {
  const h = new Array(12).fill(0);
  notes.forEach(n => { h[((Math.round(n.m) % 12) + 12) % 12] += (n.e - n.b) * (n.first ? 1.5 : 1); });
  if (notes.length) h[((Math.round(notes[notes.length - 1].m) % 12) + 12) % 12] += 1.5;   // tunes tend to end on home
  const corr = (p, r) => { const mx = h.reduce((a, b) => a + b) / 12, mp = p.reduce((a, b) => a + b) / 12; let s = 0, a = 0, b = 0;
    for (let i = 0; i < 12; i++) { const x = h[(i + r) % 12] - mx, y = p[i] - mp; s += x * y; a += x * x; b += y * y; } return s / Math.sqrt(a * b || 1); };
  let best = { tonic: 0, minor: false, c: -2 };
  for (let r = 0; r < 12; r++) { const a = corr(KK_MAJ, r), b = corr(KK_MIN, r) - 0.03; if (a > best.c) best = { tonic: r, minor: false, c: a }; if (b > best.c) best = { tonic: r, minor: true, c: b }; }
  return best;
}
const SCALE = { maj: [0, 2, 4, 5, 7, 9, 11], min: [0, 2, 3, 5, 7, 8, 10, 11] };   // minor: natural + raised 7th
function humSnap(m, key, tune) {
  // A clearly sung note stays exactly what you sang (even outside the key). Only a note that landed between two
  // pitches is nudged, to whichever of the two belongs to the key.
  const x0 = m - tune, r = Math.round(x0);
  if (Math.abs(x0 - r) <= 0.3) return r;
  const lo = Math.floor(x0), hi = lo + 1, sc = SCALE[key.minor ? 'min' : 'maj'].map(d => (key.tonic + d) % 12), inK = v => sc.includes(((v % 12) + 12) % 12);
  if (inK(lo) !== inK(hi)) return inK(lo) ? lo : hi;
  return r;
}
function humSnapOld(m, key, tune) {
  const x = m - tune, cands = [];
  for (let o = -1; o <= 1; o++) for (const d of SCALE[key.minor ? 'min' : 'maj']) cands.push(Math.round(x / 12) * 12 + (o * 12) + key.tonic + d - (Math.round(x / 12) * 12 + key.tonic > x + 6 ? 12 : 0));
  let best = Math.round(x), bd = 9; for (const c of cands) { const dd = Math.abs(c - x); if (dd < bd) { bd = dd; best = c; } }
  return best;
}
function humAnalyse() {
  const total = HUM.bars * HUM.bpb;
  let segs = humSegment(HUM.frames).filter(s => s.e > 0 && s.b < total);
  if (segs.length < 2) { HUM.state = 'idle'; HUM.msg = 'I didn\'t hear a tune. Hum a little louder, close to the computer, and try again.'; humRender(); return; }
  // most people hum a bit sharp or flat overall: measure that and leave it out
  const offs = segs.map(s => s.m - Math.round(s.m)).sort((a, b) => a - b), tune = offs[offs.length >> 1];
  segs.forEach(s => { s.m0 = s.m; s.m -= tune; });
  HUM.key = humKey(segs);
  // quantize to the eighth-note grid (sixteenths when slow), snap pitches to the key
  const g = HUM.tempo < 75 ? 0.25 : 0.5;
  let notes = segs.map(s => ({ b: Math.max(0, Math.round(s.b / g) * g), e: Math.min(total, Math.max(Math.round(s.e / g) * g, Math.round(s.b / g) * g + g)), m: humSnap(s.m, HUM.key, 0) }));
  notes.sort((a, b) => a.b - b.b);
  const clean = [];
  for (const n of notes) {
    const last = clean[clean.length - 1];
    if (last && n.b < last.e) { if (n.b <= last.b) { if (n.e - n.b > last.e - last.b) clean[clean.length - 1] = n; continue; } last.e = n.b; }
    if (last && last.m === n.m && n.b - last.e <= g && n.b - last.e > 0 && false) { last.e = n.e; continue; }
    if (n.e > n.b) clean.push(n);
  }
  // keep the melody in a comfortable singing range (C4–C6) for playback
  const avg = clean.reduce((s, n) => s + n.m, 0) / clean.length; let sh = 0; while (avg + sh < 62) sh += 12; while (avg + sh > 79) sh -= 12;
  clean.forEach(n => n.m += sh);
  HUM.notes = clean; HUM.tune = tune;
  humHarmonize(false);
  HUM.state = 'done'; humRender();
}

// ---------- chords under the tune ----------
// The chords of the key, as degrees: name, root (semitones above the tonic), quality.
// Folk and rock tunes often borrow a chord from the parallel key (a C in D major, a Dm instead of D…):
// these are allowed too, with a small penalty, so they're only chosen when the tune clearly asks for them.
const HUM_BORROW = { maj: [['i', 0, 'm'], ['bVII', 10, ''], ['iv', 5, 'm']], min: [['I', 0, ''], ['IV', 4 + 1, ''], ['v', 7, 'm']] };
function humChordSet(key) { return humDiatonic(key).concat(HUM_BORROW[key.minor ? 'min' : 'maj'].map(c => [...c, 'b'])); }
function humDiatonic(key) {
  return key.minor
    ? [['i', 0, 'm'], ['III', 3, ''], ['iv', 5, 'm'], ['V', 7, ''], ['VI', 8, ''], ['VII', 10, '']]
    : [['I', 0, ''], ['ii', 2, 'm'], ['iii', 4, 'm'], ['IV', 5, ''], ['V', 7, ''], ['vi', 9, 'm']];
}
const HUM_MOVES = {   // how naturally one chord follows another (simple folk / pop habits)
  maj: { I: { IV: .5, V: .5, vi: .4, ii: .2, iii: .1, I: .15 }, ii: { V: .6, IV: .2, I: .1 }, iii: { vi: .4, IV: .3 }, IV: { V: .5, I: .45, ii: .2, IV: .15, vi: .1 }, V: { I: .65, vi: .35, IV: .2, V: .15 }, vi: { IV: .5, ii: .35, V: .25, I: .15, vi: .15 } },
  min: { i: { iv: .5, VI: .45, V: .4, VII: .35, III: .2, i: .15 }, III: { VI: .4, VII: .3, iv: .3 }, iv: { V: .5, i: .4, VII: .3, iv: .15 }, V: { i: .65, VI: .35, V: .15 }, VI: { VII: .45, iv: .35, III: .3, V: .25, VI: .15 }, VII: { III: .45, i: .4, VI: .2 } },
};
function humChordName(key, ch) {
  const pc = (key.tonic + ch[1]) % 12, flats = FLAT_KEYS.has(key.minor ? (key.tonic + 3) % 12 : key.tonic);
  return (flats ? NOTE_NAMES_F : NOTE_NAMES_S)[pc] + ch[2];
}
function humFit(key, ch, from, to) {
  const root = (key.tonic + ch[1]) % 12, tones = ch[2] === 'm' ? [0, 3, 7] : [0, 4, 7], set = tones.map(t => (root + t) % 12);
  let s = 0, w = 0;
  for (const n of HUM.notes) {
    const a = Math.max(from, n.b), b = Math.min(to, n.e); if (b <= a) continue;
    const strong = Math.abs(n.b - Math.round(n.b)) < 1e-6 && (Math.round(n.b) % HUM.bpb === 0 ? 1.6 : 1.2);
    const d = (b - a) * (strong || 1), pc = ((n.m % 12) + 12) % 12;
    s += d * (pc === root ? 1.25 : set.includes(pc) ? 1 : -0.45); w += d;
  }
  return w ? s / w : 0;
}
function humHarmonize(dice) {
  const key = HUM.key, D = humChordSet(key), mv = HUM_MOVES[key.minor ? 'min' : 'maj'];
  const move = (a, b) => (mv[a] || {})[b] ?? ((a === 'I' && b === 'bVII') || (a === 'bVII' && b === 'I') || (a === 'i' && b === 'bVII') ? 0.4 : a === b ? 0.15 : 0.05);
  const span = HUM.bpb / humPer(), n = HUM.bars * humPer();
  const fit = [];
  for (let i = 0; i < n; i++) fit.push(D.map(c => humFit(key, c, i * span, (i + 1) * span) * 2 - (c[3] === 'b' ? 0.35 : 0) + (dice ? (Math.random() - 0.5) * 0.9 : 0)));
  // the best path: fits the tune, moves naturally, starts and ends at home
  let V = D.map((c, j) => fit[0][j] + (j === 0 ? 0.6 : 0) + (c[0] === 'i' && !key.minor ? 0.4 : 0)), back = [];
  for (let i = 1; i < n; i++) {
    const nv = [], bk = [];
    D.forEach((c, j) => {
      let best = -1e9, bj = 0;
      D.forEach((p, k) => { const t = V[k] + move(p[0], c[0]) + (dice ? (Math.random() - 0.5) * 0.4 : 0); if (t > best) { best = t; bj = k; } });
      let end = 0; if (i === n - 1) end = j === 0 ? 1.2 : c[1] === 0 ? 1.0 : -0.3; if (i === n - 2) end = (c[0] === 'V' ? 0.35 : c[0] === 'IV' || c[0] === 'iv' ? 0.15 : 0);
      nv.push(best + fit[i][j] + end); bk.push(bj);
    });
    V = nv; back.push(bk);
  }
  let j = V.indexOf(Math.max(...V)); const path = [j];
  for (let i = back.length - 1; i >= 0; i--) { j = back[i][j]; path.unshift(j); }
  const chords = path.map(k => humChordName(key, D[k]));
  if (dice && chords.join() === HUM.chords.join() && HUM.diceTries++ < 6) return humHarmonize(true);
  HUM.diceTries = 0; HUM.chords = chords;
}
function humChoices(i) {   // every chord of the key for chord box i, best fit first
  const key = HUM.key, D = humChordSet(key), span = HUM.bpb / humPer();
  return D.map(c => ({ name: humChordName(key, c), fit: humFit(key, c, i * span, (i + 1) * span) })).sort((a, b) => b.fit - a.fit);
}
function humKeyName(k) { const flats = FLAT_KEYS.has(k.minor ? (k.tonic + 3) % 12 : k.tonic); return (flats ? NOTE_NAMES_F : NOTE_NAMES_S)[k.tonic] + (k.minor ? ' minor' : ' major'); }
function humSetKey(tonic, minor) {   // you know better: re-snap the tune to this key and redo the chords
  HUM.key = { tonic, minor };
  HUM.notes.forEach(n => { n.m = humSnap(n.m, HUM.key, 0); });
  humHarmonize(false); humRender();
}

// ---------- hear it ----------
function humPreview() {
  if (HUM.playing) { HUM.playing.forEach(o => { try { o.stop(); } catch {} }); HUM.playing = null; humRender(); return; }
  ensureAudio(); if (typeof loadPiano === 'function' && !(typeof pianoToKbd === 'function' && pianoToKbd())) loadPiano();
  const ctx = S.audio, bm = humBeatMs() / 1000, at0 = ctx.currentTime + 0.15, span = HUM.bpb / humPer(), srcs = [];
  const tone = (m, at, dur, lvl, type) => {   // a soft synth voice for the tune (the piano may still be loading)
    const o = ctx.createOscillator(), g = ctx.createGain(); o.type = type; o.frequency.value = 440 * Math.pow(2, (m - 69) / 12);
    g.gain.setValueAtTime(0, at); g.gain.linearRampToValueAtTime(lvl, at + 0.02); g.gain.setTargetAtTime(0, at + dur * 0.9, 0.05);
    o.connect(g).connect(S.master || ctx.destination); o.start(at); o.stop(at + dur + 0.3); srcs.push(o);
  };
  HUM.chords.forEach((c, i) => {
    const pv = typeof pianoVoicing === 'function' && pianoVoicing(c), at = at0 + i * span * bm;
    if (!pv) return;
    for (let k = 0; k < span; k++) {
      const t = at + k * bm;
      if (S.pianoState === 'ready' && typeof pianoNote === 'function') { if (k === 0) pianoNote(pv.bass, t, 0.5, span * bm); pv.rh.forEach(m => pianoNote(m, t, 0.3, bm * 0.9)); }
      else { if (k === 0) tone(pv.bass, t, span * bm, 0.12, 'triangle'); pv.rh.forEach(m => tone(m, t, bm * 0.8, 0.05, 'triangle')); }
    }
  });
  HUM.notes.forEach(n => tone(n.m, at0 + n.b * bm, (n.e - n.b) * bm, 0.16, 'sine'));
  HUM.playing = srcs;
  setTimeout(() => { if (HUM.playing === srcs) { HUM.playing = null; humRender(); } }, (HUM.bars * HUM.bpb * bm + 1) * 1000);
  humRender();
}

// ---------- save it as a song ----------
function humSong(title) {
  const cb = HUM.bpb / humPer(), cellsPerLine = 4 * humPer(), lines = [];
  for (let i = 0; i < HUM.chords.length; i += cellsPerLine) lines.push(HUM.chords.slice(i, i + cellsPerLine).map(c => [c, '']));
  const total = HUM.bars * HUM.bpb, mel = []; let t = 0;
  const name = m => (FLAT_KEYS.has(HUM.key.minor ? (HUM.key.tonic + 3) % 12 : HUM.key.tonic) ? NOTE_NAMES_F : NOTE_NAMES_S)[((m % 12) + 12) % 12] + (Math.floor(m / 12) - 1);
  for (const n of HUM.notes) { if (n.b > t + 1e-6) mel.push(['R', +(n.b - t).toFixed(3)]); mel.push([name(n.m), +(n.e - n.b).toFixed(3)]); t = n.e; }
  if (t < total) mel.push(['R', +(total - t).toFixed(3)]);
  const used = [...new Set(HUM.chords)];
  return {
    title, artist: 'My own tune (hummed in StrumAlong)', key: humKeyName(HUM.key).replace(' major', '').replace(' minor', 'm'),
    beatsPerBar: HUM.bpb, cellBeats: cb, normalTempo: HUM.tempo, band: 'folk',
    easyChord: Object.fromEntries(used.slice(0, 7).map((c, i) => [String(i + 1), c])),
    lines, verses: [{ name: 'Your tune' }], melodyStart: 0, melody: mel, hummed: true,
    credit: 'Hummed in StrumAlong. A tune you made up is yours; someone else\'s tune stays theirs.',
  };
}
async function humSave() {
  const title = ($('hum-title').value || '').trim() || 'My song';
  const song = humSong(title), id = 'import:' + title;
  saveImport(id, song);
  S.songs = S.songs.filter(x => x.id !== id); S.songs.push({ id, song });
  fillSongPicker(); $('song-pick').value = id; store.set('song', id); useSong(song);
  // keep the humming as a 🎤 track in the Studio (so you can hear yourself with the band, or replace it later)
  if (HUM.keep && HUM.pcm && typeof stuDB === 'function') {
    try {
      const db = await stuDB();
      const t = { id: Date.now().toString(36), kind: 'voice', name: 'My humming', vol: 1, mute: false, solo: false, notes: [], audio: { ...HUM.pcm, b: +HUM.pcm.b.toFixed(4) }, nudge: 0 };
      db.transaction('songs', 'readwrite').objectStore('songs').put({ tracks: [t] }, id);
      if (typeof STU === 'object') { STU.songId = ''; }   // the Studio reloads this song's tracks
    } catch {}
  }
  $('hum-panel').classList.add('hidden');
  showMsg(`Saved “${title}”`, 1800);
}

// ---------- the panel ----------
function humDrawLive() {
  const cv = $('hum-roll'); if (!cv) return;
  humDraw(true);
}
function humDraw(live) {
  const cv = $('hum-roll'); if (!cv) return;
  const W = cv.width = cv.clientWidth * devicePixelRatio, H = cv.height = cv.clientHeight * devicePixelRatio, g = cv.getContext('2d');
  const total = HUM.bars * HUM.bpb, dpr = devicePixelRatio;
  g.clearRect(0, 0, W, H);
  const src = live ? HUM.frames.map(f => f.m) : HUM.notes.map(n => n.m);
  const lo = src.length ? Math.min(...src) - 3 : 55, hi = src.length ? Math.max(...src) + 3 : 79;
  const x = b => b / total * W, y = m => H - 34 * dpr - (m - lo) / Math.max(6, hi - lo) * (H - 44 * dpr);
  // bars and beats
  for (let b = 0; b <= total; b++) { g.fillStyle = b % HUM.bpb ? '#2a2f38' : '#4a5160'; g.fillRect(x(b), 0, b % HUM.bpb ? 1 : 2, H - 30 * dpr); }
  if (live) {
    g.fillStyle = '#7fb4ff'; HUM.frames.forEach(f => g.fillRect(x(f.b), y(f.m), 2 * dpr, 2 * dpr));
    if (HUM.liveBeat != null) { g.fillStyle = '#ff5a4a'; g.fillRect(x(Math.max(0, HUM.liveBeat)), 0, 2 * dpr, H - 30 * dpr); }
    g.fillStyle = '#ccc'; g.font = `${14 * dpr}px system-ui`;
    g.fillText(HUM.state === 'count' ? `Get ready… ${Math.ceil(-HUM.liveBeat)}` : '🎵 Hum now', 8 * dpr, 18 * dpr);
    return;
  }
  // notes
  HUM.notes.forEach(n => { g.fillStyle = '#ffb020'; g.fillRect(x(n.b) + 1, y(n.m) - 4 * dpr, Math.max(3, x(n.e) - x(n.b) - 2), 8 * dpr); });
  // chord boxes along the bottom (the clickable buttons sit over them)
}
function humRender() {
  const p = $('hum-panel'); if (!p) return;
  const done = HUM.state === 'done', rec = HUM.state === 'rec' || HUM.state === 'count';
  $('hum-go').textContent = rec ? '■ Stop' : done ? '⏺ Hum again' : '⏺ Hum';
  $('hum-go').classList.toggle('rec', rec);
  $('hum-msg').innerHTML = HUM.msg || (rec ? '' : done ? '' : `Press <b>⏺ Hum</b>: a click counts you in for one bar, then hum any tune for ${HUM.bars} bars (“da da da” or “la la” works great). Close to the computer is best.`);
  $('hum-result').classList.toggle('hidden', !done);
  if (done) {
    $('hum-key').innerHTML = Array.from({ length: 24 }, (_, i) => { const k = { tonic: i % 12, minor: i >= 12 }; return `<option value="${i}" ${k.tonic === HUM.key.tonic && k.minor === !!HUM.key.minor ? 'selected' : ''}>${humKeyName(k)}</option>`; }).join('');
    const box = $('hum-chords');
    box.style.gridTemplateColumns = `repeat(${HUM.chords.length}, 1fr)`;
    box.innerHTML = HUM.chords.map((c, i) => `<select data-i="${i}" style="border-left:4px solid ${typeof chordColor === 'function' ? chordColor(c) : '#888'}">${humChoices(i).map(o => `<option ${o.name === c ? 'selected' : ''}>${o.name}</option>`).join('')}</select>`).join('');
    box.querySelectorAll('select').forEach(s => s.onchange = e => { HUM.chords[+e.target.dataset.i] = e.target.value; humRender(); });
    $('hum-play').textContent = HUM.playing ? '■ Stop' : '▶ Hear it';
    if (!$('hum-title').value) $('hum-title').value = 'My song ' + (1 + savedImports().filter(x => x.song && x.song.hummed).length);
    $('hum-keep').disabled = !HUM.pcm; $('hum-keep').checked = HUM.keep && !!HUM.pcm;
    humDraw(false);
  } else if (!rec) humDraw(false);
}
function openHum() {
  const p = $('hum-panel'); p.classList.remove('hidden');
  $('hum-tempo').value = HUM.tempo; $('hum-tempo-v').textContent = HUM.tempo;
  $('hum-bars').value = HUM.bars; $('hum-bpb').value = HUM.bpb; $('hum-per').value = HUM.per;
  if (S.playing) stop();
  humRender();
}
(function humInit() {
  if (!$('hum-panel')) return;
  $('hum-close').onclick = () => { if (HUM.timer) humStop(); if (HUM.playing) humPreview(); $('hum-panel').classList.add('hidden'); };
  $('hum-go').onclick = () => humStart();
  $('hum-tempo').oninput = e => { HUM.tempo = +e.target.value; $('hum-tempo-v').textContent = HUM.tempo; store.set('humTempo', HUM.tempo); };
  $('hum-bars').onchange = e => { HUM.bars = +e.target.value; store.set('humBars', HUM.bars); humRender(); };
  $('hum-bpb').onchange = e => { HUM.bpb = +e.target.value; store.set('humBpb', HUM.bpb); humRender(); };
  $('hum-per').onchange = e => { HUM.per = +e.target.value; store.set('humPer', HUM.per); if (HUM.state === 'done') { humHarmonize(false); humRender(); } };
  $('hum-key').onchange = e => { const i = +e.target.value; humSetKey(i % 12, i >= 12); };
  $('hum-dice').onclick = () => { humHarmonize(true); humRender(); };
  $('hum-play').onclick = () => humPreview();
  $('hum-save').onclick = () => humSave();
  $('hum-keep').onchange = e => { HUM.keep = e.target.checked; };
  window.addEventListener('resize', () => { if (!$('hum-panel').classList.contains('hidden')) humRender(); });
  window.openHum = openHum; window.HUM = HUM; window.humAnalyse = humAnalyse; window.humSong = humSong;
})();
