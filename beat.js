// StrumAlong · 🥁 Tap a beat (add-on, experimental): a homemade drum kit becomes the band's drums.
// Tap on anything (a desk, a book, a glass, a pot) and StrumAlong listens through the microphone. Teach it your
// three sounds (kick, snare, hi-hat), tap a bar or two over a click, and it snaps your hits to the beat and plays
// them back on a real drum kit. Fix any hit on the grid, press ✨ Make it cool for a full groove (steady hats,
// ghost notes, a fill every 4 bars, a crash on the 1), and save it as the band's beat: ⚙ Settings → Band → 🥁 My beat.
// The bass then follows your kick drum. No microphone? The F, J and K keys are kick, snare and hi-hat.
// The microphone is analysed live and thrown away: never recorded, saved or sent anywhere.

const BEAT = {
  tempo: store.get('beatTempo', 96), bars: store.get('beatBars', 1), bpb: store.get('beatBpb', 4),
  clickOn: store.get('beatClick', false),             // click while you tap (only with headphones)
  kit: store.get('beatKit', null),                     // what your three sounds sound like: { K:[...], S:[...], H:[...] } feature centroids
  teach: null,                                         // while teaching: { lane, feats: [] }
  teachFeats: { K: [], S: [], H: [] },
  state: 'idle', hits: [], grid: null, cool: null, msg: '', playing: false,
  saved: store.get('myBeat', null),
};
const BEAT_LANES = ['K', 'S', 'H'];
const BEAT_NAMES = { K: 'Kick', S: 'Snare', H: 'Hi-hat' };
const BEAT_ICON = { K: '🦶', S: '🥁', H: '🎩' };
const BEAT_KEYS = { KeyF: 'K', KeyJ: 'S', KeyK: 'H' };
const BEAT_VEL = { x: 1, o: 0.65, g: 0.3 };

// ---------- more drums for the cool version (made in the browser, like the band's own) ----------
const BEAT_DRUMS = {
  K: (at, v) => DRUMS.K(at, v),
  S: (at, v) => DRUMS.S(at, v),
  H: (at, v) => DRUMS.H(at, v),
  O: (at, v) => noiseHit(at, 0.13 * v, 'highpass', 7000, 0.8, 0.002, 0.32),                     // open hi-hat
  C: (at, v) => { noiseHit(at, 0.22 * v, 'highpass', 5000, 0.5, 0.002, 1.3); noiseHit(at, 0.08 * v, 'bandpass', 3200, 0.7, 0.002, 0.6); },   // crash
  P: (at, v) => { for (const d of [0, 0.011, 0.023]) noiseHit(at + d, 0.28 * v, 'bandpass', 1250, 1.1, 0.001, d < 0.02 ? 0.02 : 0.14); },  // clap
  T: (at, v) => { toneHit(at, 0.7 * v, 'sine', 210, 150, 0.32); noiseHit(at, 0.05 * v, 'bandpass', 1500, 0.8, 0.001, 0.05); },   // high tom
  M: (at, v) => { toneHit(at, 0.75 * v, 'sine', 160, 112, 0.36); noiseHit(at, 0.05 * v, 'bandpass', 1200, 0.8, 0.001, 0.05); },  // mid tom
  F: (at, v) => { toneHit(at, 0.8 * v, 'sine', 120, 82, 0.42); noiseHit(at, 0.05 * v, 'bandpass', 900, 0.8, 0.001, 0.05); },     // floor tom
};
function beatHit(lane, at, v) { if (!bandOut()) return; (BEAT_DRUMS[lane] || BEAT_DRUMS.S)(at, v); }

// ---------- listening: an onset detector that runs next to the audio (exact timing) ----------
const BEAT_WORKLET = `
class Taps extends AudioWorkletProcessor {
  constructor() { super(); this.ring = new Float32Array(16384); this.prev = 0; this.floor = 1e-6; this.last = -1e9; this.prevE = 0; this.prevE2 = 0; this.prevE3 = 0;
    this.pend = []; this.acc = 0; this.n = 0; this.lvl = 0; this.lvlN = 0; this.minE = 2e-6; this.port.onmessage = e => { if (e.data && e.data.minE) this.minE = e.data.minE; }; }
  process(inputs, outputs) {
    const x = inputs[0] && inputs[0][0]; if (!x) return true;
    const sr = sampleRate, f0 = currentFrame;
    for (let i = 0; i < x.length; i++) {
      const v = x[i], f = f0 + i; this.ring[f & 16383] = v;
      const d = v - this.prev; this.prev = v; this.acc += d * d; this.n++;
      if (Math.abs(v) > this.lvl) this.lvl = Math.abs(v);
      if (this.n === 32) {
        const E = this.acc / 32, fs = f - 31; this.acc = 0; this.n = 0;
        const before = Math.min(this.prevE, this.prevE2, this.prevE3);
        if (E > this.floor * 15 && E > this.minE && E > before * 4 && fs - this.last > 0.07 * sr) { this.last = fs; this.pend.push(fs); }
        this.floor = E < this.floor ? this.floor * 0.8 + E * 0.2 : this.floor * 0.9995 + E * 0.0005;
        this.prevE3 = this.prevE2; this.prevE2 = this.prevE; this.prevE = E;
      }
    }
    const now = f0 + x.length;
    while (this.pend.length && now >= this.pend[0] + 1024) {
      const fs = this.pend.shift(), buf = new Float32Array(1024); let peak = 0, at = fs;
      for (let k = 0; k < 1024; k++) { const s = this.ring[(fs - 64 + k) & 16383]; buf[k] = s; if (Math.abs(s) > peak) peak = Math.abs(s); }
      for (let k = 0; k < 96; k++) if (Math.abs(this.ring[(fs - 32 + k) & 16383]) > peak * 0.3) { at = fs - 32 + k; break; }   // the sharp start
      this.port.postMessage({ f: at, buf, peak }, [buf.buffer]);
    }
    if (++this.lvlN >= 20) { this.port.postMessage({ lvl: this.lvl }); this.lvl = 0; this.lvlN = 0; }
    return true;
  }
}
registerProcessor('strumalong-taps', Taps);`;

async function beatMicOn() {
  if (BEAT.node) return true;
  ensureAudio(); const ctx = S.audio; if (!ctx) return false;
  try { BEAT.stream = await navigator.mediaDevices.getUserMedia({ audio: { echoCancellation: false, noiseSuppression: false, autoGainControl: false } }); }
  catch (e) { BEAT.msg = /Permission|NotAllowed/i.test(e.name + e.message) ? 'Microphone blocked: allow it in Chrome\'s address bar, or use the F J K keys.' : 'No microphone: use the F J K keys instead.'; beatRender(); return false; }
  try {
    if (!ctx.__beatTaps) { const u = URL.createObjectURL(new Blob([BEAT_WORKLET], { type: 'text/javascript' })); await ctx.audioWorklet.addModule(u); ctx.__beatTaps = true; }
    BEAT.src = ctx.createMediaStreamSource(BEAT.stream);
    BEAT.node = new AudioWorkletNode(ctx, 'strumalong-taps', { numberOfInputs: 1, numberOfOutputs: 1, outputChannelCount: [1] });
    BEAT.sink = ctx.createGain(); BEAT.sink.gain.value = 0;   // silent: keeps the detector running, plays nothing
    BEAT.src.connect(BEAT.node); BEAT.node.connect(BEAT.sink); BEAT.sink.connect(ctx.destination);
    BEAT.node.port.onmessage = e => beatOnMsg(e.data);
  } catch (e) { beatMicOff(); BEAT.msg = 'Could not listen: ' + e.message; beatRender(); return false; }
  return true;
}
function beatMicOff() {
  try { BEAT.src && BEAT.src.disconnect(); BEAT.node && BEAT.node.disconnect(); BEAT.sink && BEAT.sink.disconnect(); } catch {}
  if (BEAT.stream) BEAT.stream.getTracks().forEach(t => t.stop());
  BEAT.stream = BEAT.src = BEAT.node = BEAT.sink = null; BEAT.level = 0;
}
function beatOnMsg(d) {
  if (d.lvl != null) { BEAT.level = d.lvl; beatMeter(); return; }
  const t = d.f / S.audio.sampleRate, feat = beatFeatures(d.buf, S.audio.sampleRate);
  if (BEAT.teach) {
    const T = BEAT.teach; T.feats.push(feat); beatFlash(T.lane);
    if (T.feats.length >= 4) beatTeachDone(); else beatRender();
  } else if (BEAT.state === 'count' || BEAT.state === 'rec') {
    BEAT.hits.push({ t, feat, peak: d.peak, src: 'mic' });
    beatFlash(BEAT.kit ? beatClassify(feat) : null);
  }
}

// ---------- what a hit sounds like: the shape of its spectrum, and how fast it dies away ----------
function beatFFT(re, im) {
  const n = re.length;
  for (let i = 1, j = 0; i < n; i++) { let b = n >> 1; for (; j & b; b >>= 1) j ^= b; j ^= b; if (i < j) { [re[i], re[j]] = [re[j], re[i]]; [im[i], im[j]] = [im[j], im[i]]; } }
  for (let len = 2; len <= n; len <<= 1) {
    const a = -2 * Math.PI / len, wr = Math.cos(a), wi = Math.sin(a);
    for (let i = 0; i < n; i += len) { let cr = 1, ci = 0;
      for (let k = 0; k < len / 2; k++) { const p = i + k, q = p + len / 2, tr = re[q] * cr - im[q] * ci, ti = re[q] * ci + im[q] * cr;
        re[q] = re[p] - tr; im[q] = im[p] - ti; re[p] += tr; im[p] += ti; const nr = cr * wr - ci * wi; ci = cr * wi + ci * wr; cr = nr; } }
  }
}
const BEAT_BANDS = [40, 120, 250, 500, 1000, 2000, 4000, 8000, 16000];
function beatFeatures(buf, sr) {
  const n = 1024, re = new Float64Array(n), im = new Float64Array(n);
  for (let i = 0; i < n; i++) re[i] = buf[i] * (0.5 - 0.5 * Math.cos(2 * Math.PI * i / (n - 1)));
  beatFFT(re, im);
  const E = new Array(BEAT_BANDS.length - 1).fill(1e-12); let tot = 1e-12, cen = 0;
  for (let k = 1; k < n / 2; k++) { const f = k * sr / n, p = re[k] * re[k] + im[k] * im[k]; tot += p; cen += p * f;
    for (let b = 0; b < E.length; b++) if (f >= BEAT_BANDS[b] && f < BEAT_BANDS[b + 1]) { E[b] += p; break; } }
  const L = E.map(e => Math.log10(e / tot + 1e-9)), m = L.reduce((a, b) => a + b, 0) / L.length;
  let a = 1e-12, z = 1e-12; for (let i = 64; i < 64 + 256; i++) a += buf[i] * buf[i]; for (let i = 64 + 512; i < 1024; i++) z += buf[i] * buf[i];
  const decay = Math.max(-3, Math.min(1, Math.log10(z / a)));
  return { v: [...L.map(x => x - m), decay * 0.8], bright: Math.log2(cen / tot + 1) };
}
const beatDist = (a, b) => Math.sqrt(a.reduce((s, x, i) => s + (x - b[i]) ** 2, 0));
const beatMean = vs => vs[0].map((_, i) => vs.reduce((s, v) => s + v[i], 0) / vs.length);
function beatClassify(feat) {
  const k = BEAT.kit; if (!k) return null;
  let best = null, bd = 1e9; for (const l of BEAT_LANES) { const d = beatDist(feat.v, k[l]); if (d < bd) { bd = d; best = l; } }
  return best;
}

// ---------- teach your kit: 4 taps of each sound ----------
async function beatTeach(lane) {
  if (BEAT.state === 'count' || BEAT.state === 'rec') return;
  if (BEAT.teach && BEAT.teach.lane === lane) { beatTeachDone(true); return; }
  if (!(await beatMicOn())) return;
  BEAT.teach = { lane, feats: [] }; BEAT.msg = '';
  clearTimeout(BEAT.teachTimer); BEAT.teachTimer = setTimeout(() => beatTeachDone(), 10000);
  beatRender();
}
function beatTeachDone(cancel) {
  const T = BEAT.teach; if (!T) return; BEAT.teach = null; clearTimeout(BEAT.teachTimer);
  if (!cancel && T.feats.length >= 2) BEAT.teachFeats[T.lane] = T.feats.map(f => f.v);
  else if (!cancel) BEAT.msg = `I heard ${T.feats.length ? 'only one tap' : 'nothing'}. Tap a little harder, close to the computer.`;
  if (BEAT_LANES.every(l => BEAT.teachFeats[l].length)) {
    BEAT.kit = Object.fromEntries(BEAT_LANES.map(l => [l, beatMean(BEAT.teachFeats[l])]));
    store.set('beatKit', BEAT.kit);
    BEAT.msg = beatKitCheck() || '✅ Got your kit. Now press ⏺ Tap and play a beat.';
  }
  if (BEAT.state === 'idle' || BEAT.state === 'done') beatMicOff();
  beatRender();
}
function beatKitCheck() {   // two sounds too alike? say so
  const k = BEAT.kit, F = BEAT.teachFeats, spread = l => F[l].length ? F[l].reduce((s, v) => s + beatDist(v, k[l]), 0) / F[l].length : 0.3;
  const bad = []; BEAT.kitDbg = {};
  for (const [a, b] of [['K', 'S'], ['S', 'H'], ['K', 'H']]) BEAT.kitDbg[a + b] = [+beatDist(k[a], k[b]).toFixed(2), +spread(a).toFixed(2), +spread(b).toFixed(2)];
  for (const [a, b] of [['K', 'S'], ['S', 'H'], ['K', 'H']]) if (beatDist(k[a], k[b]) < 1.3 * Math.max(0.15, (spread(a) + spread(b)) / 2)) bad.push(`${BEAT_NAMES[a]} and ${BEAT_NAMES[b]}`);
  return bad.length ? `⚠️ ${bad.join(', ')} sound alike, so I may mix them up. Try a different surface for one of them (and teach it again), or just fix the grid afterwards.` : '';
}

// ---------- tap: one bar of count-in, then 1 or 2 bars of your beat ----------
const beatBeatS = () => 60 / BEAT.tempo;
async function beatStart() {
  if (BEAT.state === 'count' || BEAT.state === 'rec') { beatStop(); return; }
  if (BEAT.playing) beatPreview(false);
  if (BEAT.teach) beatTeachDone(true);
  ensureAudio(); const ctx = S.audio; if (!ctx) return;
  if (S.playing) stop();
  BEAT.useMic = await beatMicOn();   // no microphone: the keys still work
  BEAT.msg = ''; BEAT.hits = []; BEAT.clickHits = [];
  const bs = beatBeatS(), at0 = ctx.currentTime + 0.4;
  BEAT.T0 = at0 + BEAT.bpb * bs;                             // beat 0, in the audio clock
  BEAT.end = BEAT.T0 + BEAT.bars * BEAT.bpb * bs;
  BEAT.clickTimes = [];
  for (let k = -BEAT.bpb; k < BEAT.bars * BEAT.bpb; k++) {
    if (k >= 0 && !BEAT.clickOn) break;
    const at = BEAT.T0 + k * bs, o = ctx.createOscillator(), g = ctx.createGain();
    o.frequency.value = ((k % BEAT.bpb) + BEAT.bpb) % BEAT.bpb === 0 ? 1500 : 1000;
    g.gain.setValueAtTime(k < 0 ? 0.35 : 0.16, at); g.gain.exponentialRampToValueAtTime(0.001, at + 0.05);
    o.connect(g).connect(S.master || ctx.destination); o.start(at); o.stop(at + 0.06);
    (BEAT.clicks ||= []).push(o); BEAT.clickTimes.push(at);
  }
  BEAT.state = 'count';
  BEAT.timer = setInterval(beatTick, 25);
  beatRender();
}
function beatTick() {
  const t = S.audio.currentTime;
  if (BEAT.state === 'count' && t >= BEAT.T0) { BEAT.state = 'rec'; beatRender(); }
  beatPulse((t - BEAT.T0) / beatBeatS());
  if (t >= BEAT.end + beatBeatS() / 4 + 0.15) beatStop(true);
}
function beatStop(finished) {
  clearInterval(BEAT.timer); BEAT.timer = null;
  (BEAT.clicks || []).forEach(o => { try { o.stop(); } catch {} }); BEAT.clicks = [];
  beatMicOff(); beatPulse(null);
  if (!finished) { BEAT.state = BEAT.grid ? 'done' : 'idle'; beatRender(); return; }
  beatAnalyse();
  beatRender();
}
// Your hits → a grid of 16th notes.
function beatAnalyse() {
  const ctx = S.audio, bs = beatBeatS(), steps = BEAT.bars * BEAT.bpb * 4;
  // How late a sound reaches us after the click you heard. Measured from the count-in clicks if the
  // microphone heard them (speakers); otherwise the sound card's own latency.
  const outLat = (ctx.outputLatency || 0) + (ctx.baseLatency || 0);
  const mic = BEAT.hits.filter(h => h.src === 'mic'), keys = BEAT.hits.filter(h => h.src === 'key');
  const heard = [];
  for (const c of BEAT.clickTimes.filter(c => c < BEAT.T0 - 1e-3)) { const h = mic.find(m => m.t > c && m.t < c + 0.16); if (h) heard.push(h.t - c); }
  heard.sort((a, b) => a - b);
  const micLag = heard.length >= 2 ? heard[heard.length >> 1] : outLat + 0.012;
  const clicks = new Set(); if (heard.length >= 2) for (const c of BEAT.clickTimes) for (const m of mic) if (Math.abs(m.t - c - micLag) < 0.02 && (c < BEAT.T0 || BEAT.clickOn)) clicks.add(m);
  const all = [
    ...mic.filter(m => !clicks.has(m)).map(m => ({ ...m, b: (m.t - micLag - BEAT.T0) / bs })),
    ...keys.map(k => ({ ...k, b: (k.t - outLat - BEAT.T0) / bs })),
  ].filter(h => h.b >= -0.25 && h.b < BEAT.bars * BEAT.bpb + 0.2);
  if (!all.length) { BEAT.state = BEAT.grid ? 'done' : 'idle'; BEAT.msg = 'I didn\'t hear any taps. Tap louder, closer to the computer, or use the F J K keys.'; return; }
  // Most people tap a little early or late all the time: take that out before snapping to the grid. Try every
  // small shift and keep the one that puts the hits on the beats and eighths (a beat is far likelier than a 16th).
  const W = [1, 0.15, 0.6, 0.15];
  let off = 0, bestSc = -1e9;
  for (let o = -0.7; o <= 0.7001; o += 0.05) {
    let sc = 0;
    for (const h of all) { const x = h.b * 4 - o, q = Math.round(x); sc += W[((q % 4) + 4) % 4] - 1.2 * Math.abs(x - q); }
    sc -= 0.4 * Math.abs(o) * all.length / 4;
    if (sc > bestSc + 1e-9) { bestSc = sc; off = o; }
  }
  // Which drum? Keys say so; for sounds, your taught kit (or, untaught, StrumAlong sorts them itself).
  const micHits = all.filter(h => h.src === 'mic');
  const lanes = BEAT.kit ? micHits.map(h => beatClassify(h.feat)) : beatSort(micHits);
  micHits.forEach((h, i) => { h.lane = lanes[i]; });
  const maxPeak = Math.max(1e-6, ...micHits.map(h => h.peak));
  const grid = { K: Array(steps).fill('.'), S: Array(steps).fill('.'), H: Array(steps).fill('.') };
  for (const h of all) {
    let s = Math.round(h.b * 4 - off); if (s < 0) s = 0; if (s >= steps) s = s - steps;
    if (s < 0 || s >= steps) continue;
    const lane = h.lane || 'S', v = h.src === 'key' ? 'x' : (h.peak / maxPeak >= 0.45 ? 'x' : 'o');
    if (grid[lane][s] !== 'x') grid[lane][s] = v;
  }
  BEAT.grid = grid; BEAT.cool = null; BEAT.state = 'done';
  const n = all.length;
  BEAT.msg = `🥁 ${n} hit${n > 1 ? 's' : ''} on the grid${BEAT.kit || !micHits.length ? '' : ' (I sorted your sounds myself: ' + (BEAT.sortNote || '') + ')'}. Click a square to change it, ▶ to hear it, ✨ to make it cool.`;
}
// Untaught: group the sounds by what they sound like, lowest = kick, brightest = hi-hat. If they all sound
// the same (one surface), go by where they fall: kick on 1 and 3, snare on 2 and 4, hi-hat in between.
function beatSort(hits) {
  if (!hits.length) return [];
  const vs = hits.map(h => h.feat.v);
  let best = null;
  if (hits.length >= 3) {
    const order = hits.map((h, i) => i).sort((a, b) => hits[a].feat.bright - hits[b].feat.bright);
    let C = [order[0], order[order.length >> 1], order[order.length - 1]].map(i => vs[i].slice());
    let asg = [];
    for (let it = 0; it < 12; it++) {
      asg = vs.map(v => { let bi = 0, bd = 1e9; C.forEach((c, i) => { const d = beatDist(v, c); if (d < bd) { bd = d; bi = i; } }); return bi; });
      C = C.map((c, i) => { const m = vs.filter((_, j) => asg[j] === i); return m.length ? beatMean(m) : c; });
    }
    const used = [...new Set(asg)];
    const within = vs.reduce((s, v, j) => s + beatDist(v, C[asg[j]]), 0) / vs.length;
    let between = 1e9; for (const a of used) for (const b of used) if (a < b) between = Math.min(between, beatDist(C[a], C[b]));
    BEAT.sortDbg = { within: +within.toFixed(3), between: +between.toFixed(3), used: used.length };
    if (used.length >= 2 && between > 2.2 * Math.max(0.1, within)) {
      const br = used.map(i => ({ i, b: hits.filter((_, j) => asg[j] === i).reduce((s, h) => s + h.feat.bright, 0) / asg.filter(x => x === i).length })).sort((a, b) => a.b - b.b);
      const map = {}; if (br.length === 2) { map[br[0].i] = 'K'; map[br[1].i] = 'S'; } else { map[br[0].i] = 'K'; map[br[1].i] = 'S'; map[br[2].i] = 'H'; }
      BEAT.sortNote = br.length === 2 ? 'low = kick, high = snare' : 'lowest = kick, middle = snare, brightest = hi-hat';
      best = asg.map(i => map[i]);
    }
  }
  if (best) return best;
  BEAT.sortNote = 'they sound alike, so: kick on 1 and 3, snare on 2 and 4, hi-hat in between';
  return hits.map(h => {
    const s = Math.round(h.b * 4), beat = Math.floor(s / 4) % BEAT.bpb, on = s % 4 === 0;
    if (!on) return 'H';
    if (BEAT.bpb === 3) return beat === 0 ? 'K' : 'S';
    return beat % 2 === 0 ? 'K' : 'S';
  });
}
function beatKey(e) {   // F J K: kick, snare, hi-hat, while tapping (and any time the panel is open)
  const lane = BEAT_KEYS[e.code]; if (!lane) return false;
  ensureAudio(); if (!S.audio) return true;
  const at = S.audio.currentTime;
  beatHit(lane, at + 0.003, 1); beatFlash(lane);
  if (BEAT.state === 'count' || BEAT.state === 'rec') BEAT.hits.push({ t: at - Math.max(0, (performance.now() - e.timeStamp) / 1000), lane, src: 'key', peak: 1 });
  return true;
}

// ---------- ✨ Make it cool: your beat as the heart of a full 4-bar groove ----------
const BEAT_FLAVORS = [
  { id: 'drive', name: '🎸 Drive', about: 'steady eighth-note hi-hats with accents, an open hi-hat at the end of bars 2 and 4, an extra kick before the backbeat' },
  { id: 'funk', name: '🕺 Funk', about: 'sixteenth-note hi-hats, quiet ghost notes on the snare, a syncopated kick' },
  { id: 'big', name: '🏟 Big room', about: 'four-on-the-floor kick, claps on your snares, open hi-hats on the off-beats' },
  { id: 'shuffle', name: '🎷 Shuffle', about: 'a swung, bouncy feel with a ride-style hi-hat' },
];
function beatRand(seed) { let s = seed >>> 0 || 1; return () => ((s = (s * 1664525 + 1013904223) >>> 0) / 4294967296); }
function beatCool(grid, bpb, flavorId, seed) {
  const rnd = beatRand(seed), bar = bpb * 4, baseSteps = grid.K.length, P = bar * 4;
  const L = {}; for (const l of ['K', 'S', 'H', 'O', 'C', 'P', 'T', 'M', 'F']) L[l] = Array(P).fill('.');
  for (let s = 0; s < P; s++) for (const l of BEAT_LANES) L[l][s] = grid[l][s % baseSteps];
  const isBeat = s => s % 4 === 0, barOf = s => Math.floor(s / bar), inBar = s => s % bar;
  const snareAt = s => L.S[s] !== '.';
  if (flavorId === 'drive' || flavorId === 'shuffle') {
    for (let s = 0; s < P; s++) if (s % 2 === 0) L.H[s] = isBeat(s) ? 'x' : 'o'; else if (flavorId === 'shuffle') L.H[s] = '.';
    if (flavorId === 'drive') for (const b of [1, 3]) { const s = b * bar + bar - 2; L.H[s] = '.'; L.O[s] = 'x'; }
    if (flavorId === 'drive') for (let s = 1; s < P; s++) if (barOf(s) === 2 && snareAt(s) && isBeat(s) && L.K[s - 1] === '.' && rnd() < 0.7) L.K[s - 1] = 'o';
  } else if (flavorId === 'funk') {
    const acc = ['x', 'g', 'o', 'g'];
    for (let s = 0; s < P; s++) L.H[s] = acc[s % 4];
    for (let s = 0; s < P; s++) if (!snareAt(s) && L.K[s] === '.' && (s % 4 === 1 || s % 4 === 3) && !snareAt(s - 1) && !snareAt(s + 1) && rnd() < 0.35) L.S[s] = 'g';
    for (const b of [1, 3]) { const s = b * bar + 10; if (s < (b + 1) * bar && L.K[s] === '.' && !snareAt(s)) L.K[s] = 'o'; }
  } else if (flavorId === 'big') {
    for (let s = 0; s < P; s++) { if (isBeat(s)) L.K[s] = 'x'; if (snareAt(s)) L.P[s] = 'x'; L.H[s] = '.'; if (s % 4 === 2) L.O[s] = 'o'; }
  }
  // a fill to finish every 4 bars, then a crash on the 1
  const fills = [['S', 'S', 'S', 'S'], ['T', 'T', 'M', 'F'], ['S', 'T', 'M', 'F'], ['S', 'S', 'T', 'F']];
  const fill = fills[Math.floor(rnd() * fills.length)], long = bpb === 4 && rnd() < 0.4, n = long ? 8 : 4;
  for (let i = 0; i < n; i++) {
    const s = P - n + i; for (const l of ['K', 'S', 'H', 'O', 'P']) L[l][s] = '.';
    const d = long ? fill[Math.floor(i / 2)] : fill[i]; if (long && i % 2 === 1 && d !== 'S') continue;
    L[d][s] = i < n / 2 ? 'o' : 'x';
  }
  L.K[P - n] = 'x';
  L.C[0] = 'x'; L.K[0] = 'x';
  return { lanes: L, steps: P, swing: flavorId === 'shuffle', flavor: flavorId, seed };
}

// ---------- hearing it: the panel's own loop ----------
function beatPhrase(saved) {
  const b = saved || { grid: BEAT.grid && Object.fromEntries(BEAT_LANES.map(l => [l, BEAT.grid[l].join('')])), bpb: BEAT.bpb, cool: BEAT.cool };
  if (!b || !b.grid) return null;
  const g = Object.fromEntries(BEAT_LANES.map(l => [l, [...b.grid[l]]]));
  if (b.cool) return beatCool(g, b.bpb, b.cool.flavor, b.cool.seed);
  return { lanes: g, steps: g.K.length, swing: false };
}
function beatPlayStep(ph, j, at, human) {
  for (const l in ph.lanes) { const c = ph.lanes[l][j]; if (c && c !== '.') {
    const v = (BEAT_VEL[c] || 1) * (human ? 0.9 + Math.random() * 0.2 : 1), dt = human ? (Math.random() - 0.5) * 0.008 : 0;
    beatHit(l, at + Math.max(0, dt), v); } }
}
function beatPreview(on = !BEAT.playing) {
  clearInterval(BEAT.prevTimer); BEAT.prevTimer = null; BEAT.playing = false;
  if (on) {
    const ph = beatPhrase(); if (!ph) return;
    ensureAudio(); if (S.playing) stop();
    const st = 60 / BEAT.tempo / 4; let k = 0, t0 = S.audio.currentTime + 0.1;
    BEAT.playing = true;
    BEAT.prevTimer = setInterval(() => {
      const now = S.audio.currentTime, ph2 = beatPhrase() || ph;
      while (t0 + k * st < now + 0.12) {
        const j = k % ph2.steps, sw = ph2.swing && k % 2 ? st / 3 : 0;
        beatPlayStep(ph2, j, t0 + k * st + sw, !!BEAT.cool);
        if (j % 4 === 0) beatPulseAt(t0 + k * st, j / 4, ph2.steps / 4);
        k++;
      }
    }, 25);
  }
  beatRender();
}

// ---------- the band plays your beat (⚙ Settings → Band → 🥁 My beat) ----------
function beatEnsureStyle() {
  if (BEAT.saved && BEAT.saved.grid) BAND_STYLES.mine = { 4: { K: '', L: '' } };   // so the band knows the style exists
  else delete BAND_STYLES.mine;
  const sel = $('band'); if (!sel) return;
  let o = sel.querySelector('option[value="mine"]');
  if (BEAT.saved && !o) { o = document.createElement('option'); o.value = 'mine'; o.textContent = '🥁 My beat'; sel.insertBefore(o, sel.querySelector('option[value="off"]')); }
  if (!BEAT.saved && o) o.remove();
  if (!sel.querySelector('option[value="__tap"]')) { const t = document.createElement('option'); t.value = '__tap'; t.textContent = '🥁 Tap my own beat… (experimental)'; sel.appendChild(t); }
  sel.value = S.band;
}
const beatOrigSchedule = scheduleBand;
scheduleBand = function () {
  if (bandStyle() !== 'mine') return beatOrigSchedule.apply(this, arguments);
  if (BEAT.saved && BEAT.saved.bpb !== (S.song?.beatsPerBar || 4)) {   // a 4/4 beat under a waltz (or the other way round): the folk band plays instead
    const keep = S.band; S.band = 'folk'; try { return beatOrigSchedule.apply(this, arguments); } finally { S.band = keep; }
  }
  if (!timed() || !S.audio || !S.slots.length || !bandOut()) return;
  const ph = BEAT.savedPhrase || (BEAT.savedPhrase = beatPhrase(BEAT.saved)); if (!ph) return;
  if (S.bassState !== 'ready') loadBass();
  if ((S.bandTick || 0) !== BEAT.myTick) BEAT.tick16 = (S.bandTick || 0) * 2;   // the song started over or jumped
  const now = performance.now(), bm = beatMs(), endBeat = S.slots[S.slots.length - 1].beat + (S.slotBeats || 1);
  const kicks = []; for (let j = 0; j < ph.steps; j++) if (ph.lanes.K[j] !== '.') kicks.push(j);
  while (BEAT.tick16 < endBeat * 4) {
    const k = BEAT.tick16, sw = (ph.swing || S.song.swing) && k % 2 ? 1 / 3 : 0, beat = (k + sw) / 4, tk = S.t0 + beat * bm;
    if (tk > now + 120) break;
    BEAT.tick16 = k + 1;
    if (tk < now - 30) continue;
    const at = S.audio.currentTime + Math.max(0, (tk - now) / 1000), j = k % ph.steps;
    beatPlayStep(ph, j, at, !!BEAT.saved.cool);
    // the bass follows your kick drum (and lands on every chord change)
    const kick = ph.lanes.K[j] !== '.', change = k % 4 === 0 && chordAtBeat(k / 4) !== chordAtBeat(k / 4 - 0.25);
    if (kick || change) {
      const b = bassNotes(chordAtBeat(k / 4)); if (!b) continue;
      let len = 1; while (len < 8 && ph.lanes.K[(j + len) % ph.steps] === '.' && chordAtBeat((k + len) / 4) === chordAtBeat(k / 4)) len++;
      playBassNote(b.root, at, len * bm / 4000, kick ? 0.95 : 0.8);
    }
  }
  S.bandTick = BEAT.myTick = Math.floor(BEAT.tick16 / 2);
};
function beatSave() {
  if (!BEAT.grid) return;
  BEAT.saved = { grid: Object.fromEntries(BEAT_LANES.map(l => [l, BEAT.grid[l].join('')])), bpb: BEAT.bpb, tempo: BEAT.tempo, cool: BEAT.cool ? { flavor: BEAT.cool.flavor, seed: BEAT.cool.seed } : null };
  store.set('myBeat', BEAT.saved); BEAT.savedPhrase = null;
  S.band = 'mine'; store.set('band', 'mine'); beatEnsureStyle();
  if (typeof loadBass === 'function') loadBass();
  if (typeof renderControls === 'function') renderControls();
  BEAT.msg = '💾 Saved. The band now plays your beat: ⚙ Settings → Band → 🥁 My beat. Choose 🎧 Just listen or Fixed tempo, then press Start.';
  beatRender();
}

// ---------- the panel ----------
function beatFlash(lane) {
  const el = lane ? document.querySelector(`#beat-panel .beat-pad[data-l="${lane}"]`) : document.querySelector('#beat-panel .beat-pulse');
  if (!el) return; el.classList.remove('hit'); void el.offsetWidth; el.classList.add('hit');
}
function beatPulse(b) {
  const dots = document.querySelectorAll('#beat-dots span'); if (!dots.length) return;
  const i = b == null ? -1 : Math.floor(b) < 0 ? Math.floor(b) + BEAT.bpb : Math.floor(b) % BEAT.bpb;
  dots.forEach((d, k) => d.classList.toggle('on', k === i));
  const c = $('beat-count'); if (c) c.textContent = b == null ? '' : b < 0 ? `count-in ${Math.floor(b) + BEAT.bpb + 1}` : `bar ${Math.floor(b / BEAT.bpb) + 1} of ${BEAT.bars}`;
}
function beatPulseAt(at, beat) { const d = Math.max(0, (at - S.audio.currentTime) * 1000); setTimeout(() => { const g = document.querySelectorAll('#beat-grid .beat-col'); g.forEach(c => c.classList.toggle('now', +c.dataset.b === beat % (BEAT.grid ? BEAT.grid.K.length / 4 : 1))); }, d); }
function beatMeter() { const m = $('beat-meter'); if (m) m.style.width = Math.min(100, Math.round(Math.sqrt(BEAT.level || 0) * 140)) + '%'; }
function beatRender() {
  const p = $('beat-panel'); if (!p || p.classList.contains('hidden')) return;
  const busy = BEAT.state === 'count' || BEAT.state === 'rec';
  // teach pads
  p.querySelectorAll('.beat-pad').forEach(el => {
    const l = el.dataset.l, n = BEAT.teach && BEAT.teach.lane === l ? BEAT.teach.feats.length : 0, have = BEAT.teachFeats[l].length || (BEAT.kit && BEAT.kit[l]);
    el.classList.toggle('teaching', !!(BEAT.teach && BEAT.teach.lane === l));
    el.querySelector('.st').innerHTML = BEAT.teach && BEAT.teach.lane === l ? `Tap it now… ${'●'.repeat(n)}${'○'.repeat(4 - n)}` : have ? '✓ learned · teach again' : 'Teach';
    el.disabled = busy;
  });
  $('beat-go').textContent = busy ? '■ Stop' : BEAT.grid ? '⏺ Tap again' : '⏺ Tap';
  $('beat-go').classList.toggle('rec', busy);
  $('beat-dots').innerHTML = Array.from({ length: BEAT.bpb }, (_, i) => `<span>${i + 1}</span>`).join('');
  $('beat-msg').innerHTML = BEAT.msg || (busy ? (BEAT.state === 'count' ? 'Get ready… (count-in)' : `🥁 Tap your beat! ${BEAT.bars} bar${BEAT.bars > 1 ? 's' : ''}.`) :
    BEAT.teach ? `Tap your <b>${BEAT_NAMES[BEAT.teach.lane].toLowerCase()}</b> sound 4 times.` :
    BEAT.grid ? 'Click a square to change it, <b>▶ Hear it</b>, <b>✨ Make it cool</b>, then <b>💾 Use as the band\'s beat</b>. Or <b>⏺ Tap again</b>.' :
    `Teach StrumAlong your three sounds (or skip it), then press <b>⏺ Tap</b>: one bar of clicks counts you in, then tap ${BEAT.bars} bar${BEAT.bars > 1 ? 's' : ''}. Keys work too: <b>F</b> kick · <b>J</b> snare · <b>K</b> hi-hat.`);
  const res = $('beat-result'); res.classList.toggle('hidden', !BEAT.grid);
  if (BEAT.grid) {
    const steps = BEAT.grid.K.length;
    $('beat-grid').innerHTML = BEAT_LANES.map(l => `<div class="beat-row"><span class="beat-lbl">${BEAT_ICON[l]} ${BEAT_NAMES[l]}</span>${
      BEAT.grid[l].map((c, s) => `<button type="button" class="beat-cell beat-col ${c === 'x' ? 'x' : c === 'o' ? 'o' : ''}${s % 4 === 0 ? ' beat' : ''}${s % (BEAT.bpb * 4) === 0 ? ' bar' : ''}" data-l="${l}" data-s="${s}" data-b="${Math.floor(s / 4)}" title="${BEAT_NAMES[l]}, beat ${Math.floor(s / 4) % BEAT.bpb + 1}${['', ' e', ' and', ' a'][s % 4]}"></button>`).join('')}</div>`).join('') +
      `<div class="beat-row beat-nums"><span class="beat-lbl"></span>${Array.from({ length: steps }, (_, s) => `<span class="beat-n">${s % 4 === 0 ? Math.floor(s / 4) % BEAT.bpb + 1 : s % 4 === 2 ? '&' : ''}</span>`).join('')}</div>`;
    $('beat-grid').querySelectorAll('.beat-cell').forEach(b => b.onclick = () => {
      const l = b.dataset.l, s = +b.dataset.s, c = BEAT.grid[l][s];
      BEAT.grid[l][s] = c === '.' ? 'x' : c === 'x' ? 'o' : '.';
      if (BEAT.grid[l][s] !== '.') { ensureAudio(); beatHit(l, S.audio.currentTime + 0.01, BEAT_VEL[BEAT.grid[l][s]]); }
      BEAT.msg = ''; beatRender();
    });
    $('beat-play').textContent = BEAT.playing ? '■ Stop' : '▶ Hear it';
    const f = BEAT.cool && BEAT_FLAVORS.find(x => x.id === BEAT.cool.flavor);
    $('beat-cool').textContent = BEAT.cool ? '✨ Cool: on' : '✨ Make it cool';
    $('beat-cool').classList.toggle('on', !!BEAT.cool);
    $('beat-dice').classList.toggle('hidden', !BEAT.cool);
    $('beat-cool-about').innerHTML = f ? `<b>${f.name}</b>: ${f.about}, a fill every 4 bars and a crash on the 1. Your kick and snare stay the heart of it.` : 'Turns your beat into a full 4-bar groove. Your kick and snare stay the heart of it.';
  }
  $('beat-tempo-v').textContent = BEAT.tempo;
  ['beat-tempo', 'beat-bars', 'beat-bpb', 'beat-click'].forEach(id => $(id).disabled = busy);
  $('beat-save').disabled = !BEAT.grid || busy;
}
function openBeat() {
  const p = $('beat-panel'); if (!p) return;
  if (S.playing) stop();
  p.classList.remove('hidden');
  $('beat-tempo').value = BEAT.tempo; $('beat-bars').value = BEAT.bars; $('beat-bpb').value = BEAT.bpb; $('beat-click').checked = BEAT.clickOn;
  if (!BEAT.grid && BEAT.saved) { BEAT.grid = Object.fromEntries(BEAT_LANES.map(l => [l, [...BEAT.saved.grid[l]]])); BEAT.bpb = BEAT.saved.bpb; BEAT.tempo = BEAT.saved.tempo || BEAT.tempo;
    BEAT.bars = BEAT.grid.K.length / (BEAT.bpb * 4); BEAT.cool = BEAT.saved.cool ? { ...BEAT.saved.cool } : null; BEAT.state = 'done';
    $('beat-tempo').value = BEAT.tempo; $('beat-bars').value = BEAT.bars; $('beat-bpb').value = BEAT.bpb; }
  if (BEAT.kit) BEAT_LANES.forEach(l => { if (!BEAT.teachFeats[l].length) BEAT.teachFeats[l] = []; });
  beatRender();
}
function closeBeat() {
  if (BEAT.timer) beatStop(); if (BEAT.teach) beatTeachDone(true); if (BEAT.playing) beatPreview(false);
  beatMicOff(); $('beat-panel').classList.add('hidden');
}
(function beatInit() {
  if (!$('beat-panel')) return;
  $('beat-close').onclick = closeBeat;
  $('beat-panel').addEventListener('click', e => { if (e.target.id === 'beat-panel') closeBeat(); });
  document.querySelectorAll('#beat-panel .beat-pad').forEach(b => b.onclick = () => beatTeach(b.dataset.l));
  $('beat-go').onclick = () => beatStart();
  $('beat-play').onclick = () => beatPreview();
  $('beat-cool').onclick = () => { BEAT.cool = BEAT.cool ? null : { flavor: BEAT_FLAVORS[0].id, seed: 1 + Math.floor(Math.random() * 1e6) }; BEAT.msg = ''; beatRender(); };
  $('beat-dice').onclick = () => { const i = BEAT_FLAVORS.findIndex(f => f.id === BEAT.cool.flavor); BEAT.cool = { flavor: BEAT_FLAVORS[(i + 1) % BEAT_FLAVORS.length].id, seed: 1 + Math.floor(Math.random() * 1e6) }; BEAT.msg = ''; beatRender(); };
  $('beat-save').onclick = () => beatSave();
  $('beat-forget').onclick = () => { BEAT.kit = null; BEAT.teachFeats = { K: [], S: [], H: [] }; store.set('beatKit', null); BEAT.msg = 'Forgot your kit. Teach it again, or just tap: I\'ll sort the sounds myself.'; beatRender(); };
  $('beat-tempo').oninput = e => { BEAT.tempo = +e.target.value; store.set('beatTempo', BEAT.tempo); $('beat-tempo-v').textContent = BEAT.tempo; };
  $('beat-bars').onchange = e => { BEAT.bars = +e.target.value; store.set('beatBars', BEAT.bars); beatRender(); };
  $('beat-bpb').onchange = e => { BEAT.bpb = +e.target.value; store.set('beatBpb', BEAT.bpb); beatRender(); };
  $('beat-click').onchange = e => { BEAT.clickOn = e.target.checked; store.set('beatClick', BEAT.clickOn); };
  // keys while the panel is open: F J K play drums; Space taps / stops; Esc closes. The rest of the app doesn't see them.
  window.addEventListener('keydown', e => {
    if ($('beat-panel').classList.contains('hidden') || e.target.tagName === 'INPUT' || e.target.tagName === 'SELECT') return;
    if (BEAT_KEYS[e.code]) { e.preventDefault(); e.stopImmediatePropagation(); if (!e.repeat) beatKey(e); }
    else if (e.code === 'Space') { e.preventDefault(); e.stopImmediatePropagation(); if (!e.repeat) { if (BEAT.grid && !BEAT.timer && document.activeElement?.id !== 'beat-go') beatPreview(); else beatStart(); } }
    else if (e.key === 'Escape') { e.stopImmediatePropagation(); closeBeat(); }
    else if (/^Digit[1-7]$/.test(e.code)) e.stopImmediatePropagation();
  }, true);
  // ⚙ Settings → Band: "🥁 Tap my own beat…" opens the panel; "🥁 My beat" plays it
  beatEnsureStyle();
  const sel = $('band'), orig = sel.onchange;
  sel.onchange = e => { if (sel.value === '__tap') { sel.value = S.band; $('settings-panel')?.classList.add('hidden'); openBeat(); return; } BEAT.savedPhrase = null; orig.call(sel, e); };
  const sb = $('stu-beat'); if (sb) sb.onclick = e => { e.stopPropagation(); $('studio-panel').classList.add('hidden'); openBeat(); };
  window.openBeat = openBeat; window.BEAT = BEAT; window.beatCool = beatCool; window.beatAnalyse = beatAnalyse; window.beatSort = beatSort;
})();
