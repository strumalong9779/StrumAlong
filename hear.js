// StrumAlong: 👂 "Listen for the words" (experimental). Plays the record once, out loud, and times the words by itself:
// the microphone hears the record, a speech model running in this browser (Whisper, open source) works out which word is
// sung when, and the words go into 🎤 Karaoke words. With a chord sheet or typed words, those words are kept exactly and
// the listening only gives them their times. Without, the heard words are used, and can be corrected.
// The sound stays in memory while it listens and is thrown away: never saved, never sent. The model is downloaded once
// (about 210 MB) from Hugging Face and kept by the browser.
'use strict';

const HEAR = { on: false, words: [], done: 0, map: [], worker: null, state: '' };
const HEAR_LIB = 'https://cdn.jsdelivr.net/npm/@huggingface/transformers@3.7.1', HEAR_MODEL = 'onnx-community/whisper-base_timestamped';
const HEAR_WIN = 28, HEAR_STEP = 10;   // seconds the model hears at a time, and how far it moves on. Every other window belongs to a second, separate
const HEAR_KEEP = [4, 24];             // hearing (each keeps the middle 20 s of its windows), so the whole song is heard twice and the two are compared

// ---- the model, in a worker so the music and the lane never stutter ----
function hearWorker() {
  if (HEAR.worker) return HEAR.ready;
  const src = `let asr=null;onmessage=async e=>{const m=e.data;try{
if(m.load){const T=await import('${HEAR_LIB}');T.env.allowLocalModels=false;const f={};
 asr=await T.pipeline('automatic-speech-recognition','${HEAR_MODEL}',{device:'webgpu',dtype:{encoder_model:'fp32',decoder_model_merged:'q4'},progress_callback:p=>{if(p.total>1e6){f[p.file]=[p.loaded,p.total];let a=0,b=0;for(const k in f){a+=f[k][0];b+=f[k][1]}postMessage({progress:a/Math.max(b,2.05e8)})}}});
 await asr(new Float32Array(16000),{return_timestamps:'word',language:'en'});postMessage({ready:true})}
else{const o=await asr(m.pcm,{return_timestamps:'word',language:'en',no_repeat_ngram_size:8});postMessage({id:m.id,chunks:o.chunks||[]})}}catch(x){postMessage({id:m.id,error:String(x&&x.message||x)})}}`;
  const w = HEAR.worker = new Worker(URL.createObjectURL(new Blob([src], { type: 'text/javascript' })), { type: 'module' });
  HEAR.wait = {}; let id = 0;
  HEAR.ready = new Promise((res, rej) => {
    w.onmessage = e => {
      const m = e.data;
      if (m.progress != null) { HEAR.progress = m.progress; hearSay(); return; }
      if (m.ready) { HEAR.loaded = true; store.set('hearModel', 1); hearSay(); res(); return; }
      const p = HEAR.wait[m.id]; if (p) { delete HEAR.wait[m.id]; m.error ? p.rej(new Error(m.error)) : p.res(m.chunks); } else if (m.error) rej(new Error(m.error));
    };
    w.onerror = e => rej(new Error(e.message || 'The speech model didn’t load'));
  });
  HEAR.ready.catch(() => { w.terminate(); HEAR.worker = null; HEAR.loaded = false; HEAR.progress = 0; });   // so that the next press tries again
  HEAR.ask = pcm => new Promise((res, rej) => { const k = ++id; HEAR.wait[k] = { res, rej }; w.postMessage({ id: k, pcm }, [pcm.buffer]); });
  w.postMessage({ load: true });
  return HEAR.ready;
}

// ---- the microphone: 16 kHz sound in memory, each block stamped with when it was heard ----
async function hearMic() {
  const stream = await navigator.mediaDevices.getUserMedia({ audio: { echoCancellation: false, noiseSuppression: false, autoGainControl: false } });
  const ctx = new AudioContext();
  const code = `registerProcessor('strumalong-hear',class extends AudioWorkletProcessor{constructor(){super();this.b=new Float32Array(4096);this.n=0}
process(i){const c=i[0][0];if(c)for(let k=0;k<c.length;k++){this.b[this.n++]=c[k];if(this.n===4096){this.port.postMessage({f:currentFrame+k+1-4096,x:this.b.slice()});this.n=0}}return true}})`;
  await ctx.audioWorklet.addModule(URL.createObjectURL(new Blob([code], { type: 'text/javascript' })));
  const node = new AudioWorkletNode(ctx, 'strumalong-hear'), src = ctx.createMediaStreamSource(stream); src.connect(node);
  const A = { ctx, stream, rate: ctx.sampleRate, buf: new Float32Array(16000 * 900), n: 0, f0: null, acc: 0, cnt: 0, ph: 0, clocks: [], level: 0 };
  const step = 16000 / A.rate;
  node.port.onmessage = e => {
    const { f, x } = e.data; if (A.f0 == null) A.f0 = f;
    let p = 0;
    for (let k = 0; k < x.length; k++) {   // average down to 16 kHz
      A.acc += x[k]; A.cnt++; A.ph += step; const v = Math.abs(x[k]); if (v > p) p = v;
      if (A.ph >= 1) { A.ph -= 1; if (A.n < A.buf.length) A.buf[A.n++] = A.acc / A.cnt; A.acc = 0; A.cnt = 0; }
    }
    A.level = Math.max(p, A.level * 0.9);
  };
  A.stop = () => { stream.getTracks().forEach(t => t.stop()); ctx.close().catch(() => {}); };
  // page time of a second of sound: the audio clock against the page clock, averaged so a busy moment doesn't matter
  A.pageTime = sec => { const c = A.clocks; if (!c.length) return 0; return A.off + sec * 1000; };
  A.tick = () => { const c = ctx.currentTime, d = performance.now() - (c - A.f0 / A.rate) * 1000; if (A.f0 != null) { A.clocks.push(d); if (A.clocks.length > 400) A.clocks.shift(); A.off = A.clocks.slice().sort((a, b) => a - b)[Math.floor(A.clocks.length / 4)]; } };
  return A;
}

// how late the microphone hears what the computer plays: from the count-in clicks, whose times are known
function hearDelay(A, clicks) {
  const out = [];
  for (const [t, hz] of clicks) {
    const s0 = Math.round((t - A.off) / 1000 * 16000), W = 80, e = [];
    if (s0 < 1600 || s0 + 6400 > A.n) continue;
    for (let i = s0 - 1600; i < s0 + 6400; i += 32) { let re = 0, im = 0; for (let k = 0; k < W * 2; k++) { const a = 2 * Math.PI * hz * k / 16000; re += A.buf[i + k] * Math.cos(a); im += A.buf[i + k] * Math.sin(a); } e.push(Math.hypot(re, im)); }
    const mx = Math.max(...e), base = e.slice(0, 40).sort((a, b) => a - b)[20]; if (mx < base * 5) continue;
    const j = e.findIndex(v => v > base + (mx - base) * 0.4); out.push((j * 32 - 1600 + W) / 16);
  }
  out.sort((a, b) => a - b); return out.length ? Math.max(0, Math.min(400, out[Math.floor(out.length / 2)])) : null;
}

// ---- lining the known words up with the heard ones ----
const hNorm = w => w.toLowerCase().replace(/[’`]/g, "'").replace(/in'$/, 'ing').replace(/[^a-z0-9]/g, '');
function hSim(a, b) {
  if (a === b) return 1; if (!a || !b) return 0;
  const m = a.length, n = b.length, d = Array.from({ length: n + 1 }, (_, j) => j);
  for (let i = 1; i <= m; i++) { let p = d[0]; d[0] = i; for (let j = 1; j <= n; j++) { const t = d[j]; d[j] = Math.min(d[j] + 1, d[j - 1] + 1, p + (a[i - 1] === b[j - 1] ? 0 : 1)); p = t; } }
  return 1 - d[n] / Math.max(m, n);
}
function hearMatch(known, heard) {   // for each known word, the heard word it is (or -1), in order
  const n = known.length, m = heard.length, G = 0.45, S0 = [], from = [], memo = new Map();
  const sim = (a, b) => { const k = a + '|' + b; let v = memo.get(k); if (v == null) memo.set(k, v = hSim(a, b)); return v; };
  for (let i = 0; i <= n; i++) { S0.push(new Float32Array(m + 1)); from.push(new Uint8Array(m + 1)); }
  for (let i = 1; i <= n; i++) { S0[i][0] = -G * i; from[i][0] = 1; } for (let j = 1; j <= m; j++) { S0[0][j] = -G * j; from[0][j] = 2; }
  for (let i = 1; i <= n; i++) for (let j = 1; j <= m; j++) {
    const s = sim(known[i - 1], heard[j - 1]), a = S0[i - 1][j - 1] + (s >= 0.6 ? 2 * s - 0.6 : -0.7), b = S0[i - 1][j] - G, c = S0[i][j - 1] - G;
    if (a >= b && a >= c) { S0[i][j] = a; } else if (b >= c) { S0[i][j] = b; from[i][j] = 1; } else { S0[i][j] = c; from[i][j] = 2; }
  }
  const at = new Array(n).fill(-1); let i = n, j = m;
  while (i > 0 || j > 0) { const f = from[i][j]; if (f === 0) { if (hSim(known[i - 1], heard[j - 1]) >= 0.6) at[i - 1] = j - 1; i--; j--; } else if (f === 1) i--; else j--; }
  return at;
}
const HEAR_PER = 0.45;   // beats a sung syllable takes, about: only for words that weren't heard
// where each known word falls, from both hearings: agreed times count, one hearing alone counts if it fits between its neighbours
function hearPlace(words, H0, H1) {
  const K = words.map(hNorm), one = H => hearMatch(K, H.map(x => hNorm(x.w))).map((j, i) => (j >= 0 ? { ...H[j], q: hSim(K[i], hNorm(H[j].w)) } : null)), A = one(H0), B = one(H1), out = K.map(() => null);
  K.forEach((_, i) => { if (A[i] && B[i] && Math.abs(A[i].a - B[i].a) < 0.5) out[i] = { a: (A[i].a + B[i].a) / 2, b: Math.max(A[i].b, B[i].b), q: Math.max(A[i].q, B[i].q) }; });
  const sure = out.map((x, i) => (x ? i : -1)).filter(i => i >= 0), pos = [0]; words.forEach(w => pos.push(pos[pos.length - 1] + syll(w)));
  K.forEach((_, i) => {
    if (out[i]) return; const c = [A[i], B[i]].filter(Boolean); if (!c.length) return;
    let L = null, R = null; for (const k of sure) { if (k < i) L = k; else { R = k; break; } }
    const lo = L != null ? out[L].a : -1e9, hi = R != null ? out[R].a : 1e9, ok = c.filter(x => x.a > lo && x.a < hi); if (!ok.length) return;
    const want = [L != null && lo + (pos[i] - pos[L]) * HEAR_PER, R != null && hi - (pos[R] - pos[i]) * HEAR_PER].filter(v => v !== false), far = x => (want.length ? Math.min(...want.map(v => Math.abs(v - x.a))) : 0);
    out[i] = ok.sort((x, y) => far(x) - far(y))[0];
  });
  let last = -1e9; out.forEach((x, i) => { if (!x) return; if (x.a < last - 0.01) out[i] = null; else last = x.a; });
  return out;
}
// known lines and the two hearings ({ w, a, b } in beats) → karaoke lines
function hearTimes(lines, H0, H1) {
  const flat = lines.flatMap(l => wordsOf(l)), at = hearPlace(flat, H0, H1), per = HEAR_PER, out = lines.map(s => ({ s, t: null })); let q = 0, hit = 0;
  lines.forEach((s, i) => {
    const ws = wordsOf(s), hs = ws.map(() => at[q++]), t = hs.map(x => (x ? x.a : null)), got = hs.filter(Boolean).length; hit += got; out[i].hit = hs.reduce((a, x) => a + (x ? (x.q >= 0.8 ? 1 : 0.4) : 0), 0) / Math.max(1, ws.length); out[i].z = got ? Math.max(...hs.filter(Boolean).map(x => x.b)) : null;
    const known = t.map((v, k) => (v != null ? k : -1)).filter(k => k >= 0); if (!known.length || (known.length === 1 && ws.length > 3 && hNorm(ws[known[0]]).length < 3)) return;
    // a word that opens a line and seems to last very long really starts just before the next one (the pause was counted in)
    const x0 = hs[0]; if (x0) { const len = x0.b - x0.a, est = syll(ws[0]) * per + 0.3; if (len > Math.max(1.6, est * 2)) t[0] = x0.b - est; }
    const pos = [0]; ws.forEach(w => pos.push(pos[pos.length - 1] + syll(w)));
    for (let k = 0; k < ws.length; k++) if (t[k] == null) {
      const L = known.filter(x => x < k).pop(), R = known.find(x => x > k);
      if (L != null && R != null) t[k] = t[L] + (t[R] - t[L]) * (pos[k] - pos[L]) / (pos[R] - pos[L]);
      else if (L != null) t[k] = t[L] + (pos[k] - pos[L]) * per; else t[k] = t[R] - (pos[R] - pos[k]) * per;
    }
    for (let k = 1; k < t.length; k++) t[k] = Math.max(t[k], t[k - 1] + 0.05);
    out[i].t = t[0]; out[i].w = t;
  });
  for (let i = 0; i < out.length; i++) if (out[i].t == null) {   // a line it couldn't hear: between its neighbours
    const L = i - 1, R = out.findIndex((x, k) => k > i && x.t != null); if (L < 0 || out[L].t == null || R < 0) continue;
    const a = out[L].w ? out[L].w[out[L].w.length - 1] + 1 : out[L].t + 4; out[i].t = Math.min(out[R].t - 0.5, a + (out[R].t - a) / (R - L) * 0.5); out[i].guess = 1;
  }
  let prev = -1e9; for (const l of out) { if (l.t == null) continue; if (l.t < prev) { l.t = prev + 0.3; delete l.w; } prev = l.t; }
  return { lines: out, heard: hit / Math.max(1, flat.length) };
}
// ---- checking against a lyric sheet: no replay, the times are already known ----
const hearKeep = H => H.map(x => [x.w, Math.round(x.a * 100) / 100, Math.round(x.b * 100) / 100, x.p]);
function hearKept(d) {   // what was heard, as the two hearings (from the lines themselves if the hearings weren't kept)
  if (d?.h) return [0, 1].map(p => d.h.filter(x => x[3] === p).map(([w, a, b]) => ({ w, a, b })));
  if (!d?.ear) return null;
  const H = (d.was || d.lines).flatMap(l => (l.w ? wordsOf(l.s).map((w, k) => ({ w, a: l.w[k], b: Math.min(l.w[k + 1] ?? 1e9, l.w[k] + 0.3 + 0.45 * syll(w)) })) : [])).filter(x => x.a != null); return H.length > 9 ? [H, H] : null;
}
const HEAR_AD = /^(you (might|may) also like.*|see .{0,40} live|get tickets.*|\d*\s*embed|\d+ contributors?.*|translations?|written by.*|writer\(?s?\)?:.*|source:.*|lyrics powered by.*|submit corrections.*|related.*|.{0,60}lyrics)$/i;   // what lyric pages put between the lines
function hearCheck(text, d) {   // lyrics (or a whole copied web page) against what was heard → { lines, heard, fixed } or null if it's another song
  const HH = hearKept(d); if (!HH) return null; const [H0, H1] = HH;
  if (!Array.isArray(text)) text = String(text).split('\n').filter(l => !HEAR_AD.test(l.trim())).join('\n');
  let L = (Array.isArray(text) ? text : karLines(text)).map(s => s.replace(/\s*[([]?\b[x×]\s?\d\b[)\]]?\s*$/i, '').trim()).filter(s => s && s.length < 110 && /[a-z]/i.test(s)).slice(0, 1500); if (L.length < 2) return null;
  // the page around the lyrics: keep the longest stretch whose lines were really heard
  const at = hearTimes(L, H0, H1).lines.map((l, i) => (l.hit >= 0.5 && wordsOf(l.s).length >= 2 ? i : -1)).filter(i => i >= 0); if (!at.length) return null;
  const G = []; at.forEach((i, k) => { if (k && i - at[k - 1] <= 7) G[G.length - 1].push(i); else G.push([i]); });
  const g = G.reduce((a, b) => (b.length > a.length ? b : a)); L = L.slice(g[0], g[g.length - 1] + 1);
  const r = hearTimes(L, H0, H1), sung = r.lines.filter(l => l.hit > 0).length; if (r.heard < 0.5 || sung < Math.min(4, Math.max(2, L.length))) return null;
  // a line nobody heard stays only if there is room for it between its neighbours
  const room = s => wordsOf(s).reduce((a, w) => a + syll(w), 0) * 0.25;
  let out = r.lines.filter((l, i) => { if (l.t == null) return false; if (!l.guess) return true; const p = r.lines[i - 1], n = r.lines.slice(i + 1).find(x => !x.guess && x.t != null); return n && n.t - Math.max(p.z ?? p.t, l.t) >= room(l.s); });
  // singing between the sheet's lines, heard twice: a repeat the sheet left out if it matches one of its lines, otherwise a mishearing, which goes
  const both = H0.filter(x => H1.some(y => Math.abs(y.a - x.a) < 0.5 && hSim(hNorm(x.w), hNorm(y.w)) >= 0.6)), spans = out.map(l => [l.t - 0.3, Math.max(l.z ?? l.t, l.w ? l.w[l.w.length - 1] : l.t) + 0.3]);
  const free = both.filter(x => !spans.some(([a, b]) => x.a >= a && x.a <= b)), runs = [], K = [...new Set(L)].filter(s => wordsOf(s).length >= 2);
  free.forEach((x, i) => { const p = free[i - 1]; if (p && x.a - p.a < 6 && !out.some(l => l.t > p.a && l.t < x.a)) runs[runs.length - 1].push(x); else runs.push([x]); });
  for (let R of runs) while (R.length >= 2) {
    let best = null; for (const s of K) { const n = wordsOf(s).length, W = R.slice(0, n + 3), [l] = hearTimes([s], W, W).lines; if (l.w && l.hit >= 0.6) { const v = l.hit * Math.min(n, 8) - 0.5 * W.filter(x => x.a < l.t - 0.01).length; if (!best || v > best.v) best = { l, v, end: l.z }; } }
    if (!best) { R = R.slice(1); continue; } out.push(best.l); R = R.filter(x => x.a > best.end - 0.05 && x.a > best.l.t);
  }
  out.push(...hearRepeat(L, out, H0, H1));
  // only a part of the song was pasted (one verse, say): change that part and leave the rest alone
  const oldN = d.lines.reduce((a, l) => a + wordsOf(l.s).length, 0), newN = r.lines.reduce((a, l) => a + (l.t != null ? wordsOf(l.s).length : 0), 0), part = L.length < 8 || newN < oldN * 0.4;
  if (part) { const own = r.lines.filter(l => l.t != null && !l.guess), a = own[0].t - 1, b = Math.max(...own.map(l => l.z ?? l.t)); out = r.lines.filter(l => l.t != null).concat(d.lines.filter(l => l.t != null && (l.t < a || l.t > b))); }
  out.sort((a, b) => a.t - b.t);
  const old = d.lines.flatMap(l => wordsOf(l.s).map(hNorm)), neu = out.flatMap(l => wordsOf(l.s).map(hNorm)), m = hearMatch(old, neu);
  const was = new Array(neu.length).fill(null); m.forEach((j, i) => { if (j >= 0) was[j] = old[i]; });
  let gone = m.filter(j => j < 0).length, added = was.filter(w => w == null).length; const swap = Math.min(gone, added), changed = swap + was.filter((w, j) => w != null && w !== neu[j]).length;
  gone -= swap; added -= swap;   // a wrong word out and the right one in is one word put right
  return { lines: out.map(({ s, t, w }) => (w ? { s, t, w } : { s, t })), heard: r.heard, part, words: neu.length, gone, changed, added, fresh: was.map((w, j) => w !== neu[j]), fixed: gone + changed + added };
}
// A stretch where somebody clearly sings but too much was misheard to match any line: the sheet's own run of lines that lasts
// as long and sounds most like it, with the word timing those lines had elsewhere in the song.
function hearRepeat(L, out, H0, H1) {
  const S0 = out.slice().sort((a, b) => a.t - b.t), span = l => [l.t - 0.3, Math.max(l.z ?? l.t, l.w ? l.w[l.w.length - 1] : l.t) + 0.3], spans = S0.map(span), add = [], times = {}; L.concat(S0.map(l => l.s).filter((x, i, A) => A.indexOf(x) !== i)).forEach(x => { times[x] = (times[x] || 0) + 1; });
  const tpl = {}; S0.forEach((l, i) => { if (!l.w || !(l.hit >= 0.6)) return; const n = S0[i + 1], e = span(l)[1] - l.t + 0.7, d = n && n.t - l.t < e + 4 ? n.t - l.t : e; if (!tpl[l.s] || l.hit > tpl[l.s].hit) tpl[l.s] = { hit: l.hit, d, w: l.w.map(x => x - l.t) }; });
  const free = H0.filter(x => !spans.some(([a, b]) => x.a >= a && x.a <= b)), runs = [];
  free.forEach((x, i) => { const p = free[i - 1]; if (p && x.a - p.a < 5 && !S0.some(l => l.t > p.a && l.t < x.a)) runs[runs.length - 1].push(x); else runs.push([x]); });
  for (const R of runs) {
    const a = R[0].a, len = R[R.length - 1].b - a; if (R.length < 6 || len < 6 || R.length / len < 0.5) continue;
    const twice = R.filter(x => H1.some(y => Math.abs(y.a - x.a) < 1)).length; if (twice < R.length / 2) continue;   // only one hearing thought so
    const pv = S0.filter(l => l.t <= a).pop(), lo = pv ? span(pv)[1] - 0.3 : -1e9, nx = S0.find(l => l.t > a), hi = nx ? nx.t : 1e9; let best = null;
    for (let i = 0; i < L.length; i++) { const seq = []; let d = 0; for (let j = i; j < Math.min(L.length, i + 6); j++) {
      const T = tpl[L[j]]; if (!T || times[L[j]] < 2) break;   // only what the song repeats: a chorus, not a verse
      seq.push([L[j], d]); d += T.d; if (d > len * 1.4 + 2) break; if (d < len * 0.75) continue;
      for (let k = 0; k < Math.min(4, tpl[L[i]].w.length); k++) {   // the first word heard may be the line's second or third
        const t = a - tpl[L[i]].w[k]; if (t < lo - 0.3 || t + d > hi + 1.5) continue; let hits = 0, n = 0;
        for (const [x, o] of seq) wordsOf(x).forEach((w, q) => { n++; const at = t + o + tpl[x].w[q]; if (R.some(y => Math.abs(y.a - at) < 1.2 && hSim(hNorm(w), hNorm(y.w)) >= 0.6)) hits++; });
        const v = hits / n - Math.abs(d - len) / len * 0.3; if (hits >= 3 && hits / n >= 0.15 && (!best || v > best.v + 1e-6)) best = { v, t, seq: seq.slice() };
      }
    } }
    if (best) for (const [x, o] of best.seq) { const T = tpl[x], t = best.t + o; add.push({ s: x, t, w: T.w.map(y => t + y), z: t + T.w[T.w.length - 1] }); }
  }
  return add;
}
function hearUndo() { if (!KAR.d?.was) return; const { was, mine, ...k } = KAR.d; KAR.d = { ...k, lines: was }; S.sheetReport = ''; karSave(); karLoad(); lastKey = ''; renderAll(); }
function hearUse(text, quiet) {   // put the checked words in place; the ones it heard are kept for going back
  const d = KAR.d, r = hearCheck(text, d); if (!r) return null;
  KAR.d = { ...d, lines: r.lines, ear: 1, mine: 1, was: d.was || d.lines }; KAR.plan = null; KAR.key = ''; karSave(); karButtons(); lastKey = ''; renderAll();
  S.sheetReport = `✅ Checked against your lyrics: ${r.fixed} word${r.fixed === 1 ? '' : 's'} put right${r.part ? '. You copied part of the song, so the rest is unchanged' : ''}`; if ($('sheet-status')) $('sheet-status').textContent = S.sheetReport; if (!quiet) showMsg(r.fixed ? `✅ ${r.fixed} word${r.fixed === 1 ? '' : 's'} put right` : '✅ All words were right', 2600);
  return r;
}
function hearJoin(H0, H1) {   // no words given: the first hearing, without what only it "heard" in a quiet spot, plus runs only the second one caught
  const near = (x, H, d) => H.some(y => Math.abs(y.a - x.a) < d), a = H0.filter(x => near(x, H1, 3)), b = H1.filter(x => !near(x, H0, 3)), runs = [];
  b.forEach((x, i) => { if (i && x.a - b[i - 1].b < 2) runs[runs.length - 1].push(x); else runs.push([x]); });
  return a.concat(...runs.filter(r => r.length >= 3)).sort((x, y) => x.a - y.a);
}
function hearLines(H, beatSec) {   // no words given: make lines out of what was heard
  const out = []; let cur = [];
  const end = () => { if (cur.length) { const s = cur.map(x => x.w).join(' ').replace(/[.,;]+$/, ''); out.push({ s: s[0].toUpperCase() + s.slice(1), t: cur[0].a, w: cur.map(x => x.a) }); } cur = []; };
  H.forEach((x, i) => {
    const p = H[i - 1];
    if (p && cur.length) { const gap = (x.a - p.b) * beatSec, stop = /[.,;!?]$/.test(p.w), len = cur.reduce((a, y) => a + y.w.length + 1, 0);
      if (gap > 0.7 || (stop && len > 12) || (/^[A-Z]/.test(x.w) && !/^I\b|^I'/.test(x.w) && len > 14) || len > 46) end(); }
    const first = !cur.length, L = x.b - x.a, est = syll(x.w) * 0.45 + 0.3;
    cur.push(first && L > Math.max(1.6, est * 2) ? { ...x, a: x.b - est } : x);
  });
  end(); return out;
}

// ---- run it ----
const hearSay = t => { if (t != null) HEAR.state = t; KAR.key = ''; };
async function hearRun(A, last) {   // everything recorded so far, one window at a time
  while (HEAR.on && (A.n / 16000 >= HEAR.done + HEAR_WIN || (last && A.n / 16000 > HEAR.done + 1))) {
    const k = HEAR.win++, a = HEAR.done, T = A.n / 16000, b = Math.min(T, a + HEAR_WIN), x = A.buf.slice(Math.round(a * 16000), Math.round(b * 16000)), end = last && a + HEAR_WIN >= T;
    let p = 1e-6, e = 0; for (const v of x) { p = Math.max(p, Math.abs(v)); e += v * v; } for (let i = 0; i < x.length; i++) x[i] *= 0.9 / p;
    if (Math.sqrt(e / x.length) > 0.0004) {
      const lo = k < 2 ? -1 : a + HEAR_KEEP[0], hi = end ? 1e9 : a + HEAR_KEEP[1];
      for (const c of await HEAR.ask(x)) {
        const w = c.text.trim(), s = a + (c.timestamp[0] ?? 0), t = a + (c.timestamp[1] ?? c.timestamp[0] ?? 0);
        if (s >= lo && s < hi && t - s > 0.03 && t < b + 1.5 && /[a-z0-9]/i.test(w) && !/^[\[(♪*]/.test(w)) HEAR.words.push({ w, s, e: t, p: k % 2 });   // no length: the model was guessing
      }
    }
    HEAR.done = a + HEAR_STEP; hearSay();
  }
}
function hearToBeats(A) {
  const M = HEAR.map, yt = ytSong(), D = HEAR.delay ?? 60;
  const beat = sec => {   // seconds into the recording: page time when it left the speaker, then the record's time there
    const p = A.pageTime(sec) - D; let lo = 0, hi = M.length - 1; if (hi < 1 || p < M[0][0] - 1500 || p > M[hi][0] + 1500) return null;
    while (hi - lo > 1) { const m = (lo + hi) >> 1; if (M[m][0] <= p) lo = m; else hi = m; }
    const [p0, v0] = M[lo], [p1, v1] = M[hi], v = p1 - p0 < 600 ? v0 + (v1 - v0) * (p - p0) / Math.max(1, p1 - p0) : v0 + (p - p0) / 1000 * HEAR.rate; return yt ? ytBeatAt(v) : v;
  };
  return HEAR.words.map(x => ({ w: x.w, p: x.p, a: beat(x.s), b: beat(x.e) })).filter(x => x.a != null && x.b != null && x.a > -2).sort((x, y) => x.a - y.a);
}
async function hearStart(lines) {
  if (S.playing) stop(); if (S.auto) setAuto(false);
  Object.assign(HEAR, { on: true, words: [], done: 0, win: 0, map: [], delay: null, err: null, busy: null, lines, progress: HEAR.loaded ? 1 : HEAR.progress || 0 });
  KAR.tap = { hear: true, U: [[0, 0]], u: 0 }; hearSay('mic'); let A = null, sm = null;
  try {
    A = HEAR.A = await hearMic(); hearSay('load'); const model = hearWorker(); model.catch(() => {});
    if (!HEAR.loaded) await model;                       // the first time: download, then play
    if (!HEAR.on) return;
    if (MIC.on) micStop();
    await A.ctx.resume(); A.n = 0; A.f0 = null; A.clocks = []; A.acc = A.cnt = A.ph = 0;   // the sound starts here
    hearSay('play'); await listen(); HEAR.rate = ytSong() ? (YTV.player.getPlaybackRate?.() || 1) : 1;
    const clicks = []; let quiet = 0, seen = false;
    await new Promise(res => {
      const f = () => {
        if (!HEAR.on || !HEAR.A) return res();
        A.tick();
        const now = performance.now();
        if (S.playing && !clicks.length && YTV.pre?.phase !== 'load' && S.t0 > now - 50) { const n = S.song.beatsPerBar || 4; for (let k = -n; k < 0; k++) clicks.push([S.t0 + k * beatMs(), k === -n ? 1560 : 1040]); }
        if (S.playing) { seen = true; const yt = ytSong(); if (yt ? !YTV.pre && YTV.player.getPlayerState?.() === 1 : now > S.t0) HEAR.map.push([now, yt ? YTV.player.getCurrentTime() : (now - S.t0) / beatMs()]); }
        if (HEAR.delay == null && clicks.length && now > S.t0 + 900) { HEAR.delay = hearDelay(A, clicks); HEAR.clicked = HEAR.delay != null; if (!HEAR.clicked) HEAR.delay = 60; }
        if (A.n / 16000 >= HEAR.done + HEAR_WIN && !HEAR.busy) { HEAR.busy = hearRun(A).catch(e => { HEAR.err = e; }).finally(() => { HEAR.busy = null; }); }
        if (seen && !S.playing) return res();
        if (++quiet % 12 === 0) hearSay();
        setTimeout(f, 40);
      }; f();
    });
    if (HEAR.on) { hearSay('think'); while (HEAR.busy) await HEAR.busy; await hearRun(A, true); if (!HEAR.on) return; if (HEAR.err && !HEAR.words.length) throw HEAR.err; hearFinish(A); }
  } catch (e) { console.warn(e); hearEnd(); showMsg('Couldn’t listen', 1800); openKar(lines.join('\n')); karNote(hearWhy(e), 1); }
  finally { A && A.stop(); HEAR.A = null; HEAR.on = false; }
}
function hearWhy(e) {
  if (e.name === 'NotAllowedError') return 'Chrome needs the microphone for this. Click the icon left of the web address and allow it.';
  return /webgpu|gpu|adapter/i.test(e.message) ? 'This computer’s graphics can’t run the speech model. You can still tap the words in yourself.' : 'The listening stopped: ' + e.message;
}
function hearEnd() { HEAR.on = false; if (KAR.tap?.hear) KAR.tap = null; KAR.key = ''; if (S.playing) stop(); }
function hearFinish(A) {
  const all = hearToBeats(A), H = [0, 1].map(p => all.filter(x => x.p === p)), beatSec = 60 / (S.song.normalTempo || 100); hearEnd();
  if (all.length < 10) { openKar(HEAR.lines.join('\n')); karNote('It didn’t hear any words. Play the record out loud through the speakers (no headphones), and turn it up a little.', 1); return; }
  let msg, L;
  if (HEAR.lines.length) { const r = hearTimes(HEAR.lines, H[0], H[1]); L = r.lines; HEAR.score = r.heard; msg = r.heard < 0.25 ? 'Few words matched: are these the words of this recording?' : `Heard ${Math.round(100 * r.heard)}% of the words`; }
  else { L = hearLines(hearJoin(H[0], H[1]), beatSec); msg = `${L.length} lines heard. Wrong or made-up words? Click 🔎 Check the words`; }
  KAR.d = { lines: L.map(({ s, t, w }) => (w ? { s, t, w } : { s, t })), nudge: KAR.d?.nudge || 0, ear: 1, h: hearKeep(all), ...(HEAR.lines.length ? { mine: 1 } : {}) }; KAR.plan = null; karSave(); karButtons(); lastKey = ''; renderAll();
  showMsg('🎤 Words are in', 1800); S.sheetReport = '👂 ' + msg; if ($('sheet-status')) $('sheet-status').textContent = S.sheetReport;
}
function hearDraw() {   // what the words area shows while it listens
  const k = 'hear' + HEAR.state + Math.round((HEAR.progress || 0) * 100) + '|' + HEAR.words.length + '|' + Math.floor(performance.now() / 500); if (k === KAR.key) return; KAR.key = k;
  const v = HEAR.map.length ? HEAR.map[HEAR.map.length - 1][1] : 0, sec = ytSong() ? v : v * 60 / (S.song.normalTempo || 100), dur = ytSong() ? YTV.player?.getDuration?.() || 0 : 0, mm = s => `${Math.floor(s / 60)}:${String(Math.floor(s % 60)).padStart(2, '0')}`;
  const low = HEAR.state === 'play' && HEAR.map.length > 100 && HEAR.A && HEAR.A.level < 0.004;
  const t = { mic: 'Click <b>Allow</b> if Chrome asks for the microphone.', load: `Getting the speech model, once only: <b>${Math.round(100 * Math.min(1, HEAR.progress || 0))}%</b> of about 210 MB`, play: `Listening for the words… <b>${mm(sec)}</b>${dur ? ' of ' + mm(dur) : ''}`, think: 'Nearly there…' }[HEAR.state];
  $('kar-view').innerHTML = `<div class="ktip">👂 Leave it playing <b>out loud</b> until the end. <kbd>Esc</kbd> stops.${low ? '<br><b style="color:var(--bad)">It’s very quiet: turn the sound up, no headphones.</b>' : ''}</div><div class="kb" style="font-size:24px">${t}</div><div class="kp">${esc(HEAR.words.filter(x => !x.p).slice(-14).map(x => x.w).join(' '))}</div>`;
}
