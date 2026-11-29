// StrumAlong singing corrector: the sound engine (runs in an AudioWorklet).
// Hears your voice, finds its pitch (YIN: de Cheveigné & Kawahara, 2002), and moves it to the nearest
// note of the key YOU set, with pitch-synchronous overlap-add (TD-PSOLA: Moulines & Charpentier, 1990).
// Both are published methods. The key is never worked out automatically: you choose it.
// Nothing is recorded or saved; the sound only goes to your headphones.
class StrumAlongSinger extends AudioWorkletProcessor {
  constructor() {
    super();
    const sr = sampleRate;
    this.sr = sr;
    this.N = 1 << 15; this.mask = this.N - 1;
    this.inb = new Float32Array(this.N); this.acc = new Float32Array(this.N);
    this.Pmax = Math.ceil(sr / 80);                 // lowest voice: 80 Hz (a low E is 82 Hz)
    this.Pmin = Math.floor(sr / 1100);              // highest: 1100 Hz
    this.UNV = Math.round(sr * 0.004);              // grain spacing for breaths and consonants (passed through)
    this.L = 2 * this.Pmax + 192;                   // fixed delay so every grain is whole (about 30 ms)
    this.n = 0; this.hop = 0;
    this.marks = []; this.lastAna = 0; this.nextSyn = 0;
    this.P = this.UNV; this.voiced = false; this.ratio = 1; this.held = -1;
    // YIN on the voice at half the sample rate
    this.D = 2; this.tauMax = Math.ceil(sr / this.D / 80); this.tauMin = Math.max(2, Math.floor(sr / this.D / 1100));
    this.W = this.tauMax;                           // one period of the lowest voice (12.5 ms)
    this.dec = new Float32Array(this.W + this.tauMax + 2); this.dd = new Float32Array(this.tauMax + 2);
    this.scale = [1, 0, 1, 0, 1, 1, 0, 1, 0, 1, 0, 1];   // C major until told otherwise
    this.strength = 0.7; this.gain = 1; this.correct = true;
    this.f = 0; this.note = -1; this.target = -1; this.level = 0; this.post = 0;
    this.port.onmessage = e => {
      const m = e.data;
      if (m.scale) this.scale = m.scale;
      if (m.strength != null) this.strength = m.strength;
      if (m.gain != null) this.gain = m.gain;
      if (m.correct != null) this.correct = m.correct;
    };
  }
  detect() {
    const { inb, mask, D, W, tauMax, tauMin, dec, dd } = this;
    const len = W + tauMax, end = this.n;
    let e = 0;
    for (let j = 0; j < len; j++) {
      const p = end - (len - j) * D;
      let s = 0; for (let k = 0; k < D; k++) s += inb[(p + k) & mask];
      dec[j] = s / D; e += dec[j] * dec[j];
    }
    const rms = Math.sqrt(e / len); this.level = rms;
    if (rms < 0.006) return 0;
    // difference function and its cumulative-mean normalisation
    let run = 0, tau = -1;
    dd[0] = 1;
    for (let t = 1; t <= tauMax; t++) {
      let s = 0;
      for (let j = 0; j < W; j++) { const d = dec[j] - dec[j + t]; s += d * d; }
      run += s; dd[t] = run > 0 ? s * t / run : 1;
    }
    for (let t = tauMin; t < tauMax; t++) {
      if (dd[t] < 0.12) { while (t + 1 < tauMax && dd[t + 1] < dd[t]) t++; tau = t; break; }
    }
    if (tau < 0) return 0;
    const a = dd[tau - 1], b = dd[tau], c = dd[tau + 1], den = a - 2 * b + c;
    const ft = den > 0 ? tau + 0.5 * (a - c) / den : tau;
    return this.sr / (ft * D);
  }
  retune(f) {
    if (!f) { this.voiced = false; this.note = -1; this.target = -1; this.f = 0; this.held = -1; return; }
    this.f = f;
    const m = 69 + 12 * Math.log2(f / 440); this.note = m;
    // nearest note of the key, with a little stickiness so it doesn't flip between two notes
    let tgt = this.held;
    if (tgt < 0 || Math.abs(m - tgt) > 0.62 || !this.scale[((tgt % 12) + 12) % 12]) {
      let best = -1, bd = 99;
      for (let k = Math.floor(m) - 2; k <= Math.ceil(m) + 2; k++) {
        if (!this.scale[((k % 12) + 12) % 12]) continue;
        const d = Math.abs(m - k); if (d < bd) { bd = d; best = k; }
      }
      tgt = best;
    }
    this.held = tgt; this.target = tgt;
    const s = this.correct ? this.strength : 0;
    const want = Math.pow(2, (tgt - m) * s / 12);
    const tau = 0.004 + 0.16 * (1 - s) * (1 - s);           // full strength snaps, low strength glides
    const alpha = 1 - Math.exp(-(256 / this.sr) / tau);
    if (!this.voiced) this.ratio = 1 + (want - 1) * Math.min(1, alpha * 3);
    else this.ratio += (want - this.ratio) * alpha;
    this.voiced = true;
    this.P = Math.max(this.Pmin, Math.min(this.Pmax, this.sr / f));   // exact period (not rounded)
  }
  process(inputs, outputs) {
    const x = inputs[0] && inputs[0][0], out = outputs[0], len = out[0].length;
    const { inb, acc, mask, L } = this;
    for (let i = 0; i < len; i++) inb[(this.n + i) & mask] = x ? x[i] : 0;
    this.n += len;
    this.hop += len;
    if (this.hop >= 256) { this.hop = 0; this.retune(this.detect()); }
    // analysis marks, one pitch period apart (or a fixed spacing when there is no pitch)
    const P = this.voiced ? this.P : this.UNV;
    while (this.lastAna + P <= this.n - P) {
      this.lastAna += P;
      this.marks.push({ a: Math.round(this.lastAna), P, v: this.voiced });
    }
    // synthesis marks, moved closer together (higher) or further apart (lower)
    const marks = this.marks;
    while (marks.length && this.nextSyn + marks[marks.length - 1].P + 1 <= this.n) {
      let mi = 0, bd = Infinity;
      for (let k = 0; k < marks.length; k++) { const d = Math.abs(marks[k].a - this.nextSyn); if (d < bd) { bd = d; mi = k; } else if (marks[k].a > this.nextSyn) break; }
      const mk = marks[mi], Q = Math.round(mk.P), s = Math.round(this.nextSyn);
      for (let k = -Q; k < Q; k++) {
        const w = 0.5 - 0.5 * Math.cos(Math.PI * (k + Q) / Q);
        acc[(s + k) & mask] += w * inb[(mk.a + k) & mask];
      }
      this.nextSyn += Math.max(8, mk.v ? mk.P / this.ratio : mk.P);
      while (marks.length > 2 && marks[0].a < this.nextSyn - 2 * this.Pmax) marks.shift();
    }
    const t0 = this.n - len - L;
    for (let c = 0; c < out.length; c++) {
      const y = out[c];
      for (let i = 0; i < len; i++) {
        const t = t0 + i;
        y[i] = t < 0 ? 0 : acc[t & mask] * this.gain;
      }
    }
    for (let i = 0; i < len; i++) { const t = t0 + i; if (t >= 0) acc[t & mask] = 0; }
    if (++this.post >= 24) {
      this.post = 0;
      this.port.postMessage({ f: this.voiced ? this.f : 0, note: this.note, target: this.target, level: this.level, delay: L / this.sr });
    }
    return true;
  }
}
registerProcessor('strumalong-singer', StrumAlongSinger);
