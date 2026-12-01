// StrumAlong · 🎚 Studio: record your own tracks over a song and mix them (add-on)
// Tracks live on the song clock, so they line up by themselves:
//   🎸🎹 "What I play" — the notes StrumAlong plays for you (computer guitar / piano, strum styles and piano
//      patterns included) and the keys you press on a USB keyboard, stored as beats (they follow the Tempo).
//   🎤 Voice — the microphone (through the singing corrector if it's on), stored as sound.
// While you record a track the others play along. Each track has a volume, mute and solo. Export mixes them
// into one MP3 or WAV file. Everything stays in this browser (IndexedDB): nothing is ever uploaded.
// The original record (YouTube / another app) is never recorded: it isn't ours to capture.

const STU = {
  tracks: [], songId: '', rec: null, cap: 0, lastB: null, voice: null, open: false, msg: '',
  playing: [],   // audio sources currently playing (voice tracks)
};
const STU_AHEAD_MS = 160;

// ---------- storage: one record per song, in this browser only ----------
let stuDBp = null;
function stuDB() {
  stuDBp ||= new Promise((res, rej) => {
    const r = indexedDB.open('strumalong-studio', 1);
    r.onupgradeneeded = () => r.result.createObjectStore('songs');
    r.onsuccess = () => res(r.result); r.onerror = () => rej(r.error);
  });
  return stuDBp;
}
async function stuSave() {
  if (!STU.songId) return;
  try {
    const db = await stuDB(), tx = db.transaction('songs', 'readwrite');
    tx.objectStore('songs').put({ tracks: STU.tracks.map(t => ({ ...t, buf: undefined, src: undefined })) }, STU.songId);
  } catch (e) { STU.msg = 'Could not save in this browser: ' + e.message; stuRender(); }
}
async function stuLoad(id) {
  STU.songId = id; STU.tracks = []; STU.lastB = null;
  if (!id) { stuRender(); return; }
  try {
    const db = await stuDB();
    const v = await new Promise((res, rej) => { const q = db.transaction('songs').objectStore('songs').get(id); q.onsuccess = () => res(q.result); q.onerror = () => rej(q.error); });
    if (STU.songId !== id) return;
    STU.tracks = (v && v.tracks) || [];
  } catch {}
  stuRender();
}
const stuSongId = () => S.song ? (($('song-pick') && $('song-pick').value) || S.song.title || '') : '';

// ---------- the song clock ----------
const stuBeatAt = perf => (perf - S.t0) / beatMs();
const stuPerfAtAudio = at => performance.now() + (at - S.audio.currentTime) * 1000;
const stuRunning = () => S.playing && typeof timed === 'function' && timed();
function stuAudible(t) {
  const solo = STU.tracks.some(x => x.solo && !x.mute);
  return !t.mute && (!solo || t.solo) && (!STU.rec || STU.rec.track !== t);
}

// ---------- capturing what you play ----------
// Only notes that come from your playing are captured (not Listen, Backing, the melody or the band):
// the functions that start your sound are wrapped, and notes played while inside them count.
function stuWrapPlayer(name) {
  const o = window[name]; if (typeof o !== 'function') return;
  window[name] = function () { STU.cap++; try { return o.apply(this, arguments); } finally { STU.cap--; } };
}
['macPlay', 'spaceStrum', 'playPick', 'playFinger', 'playStyled', 'styleTick', 'playPianoPattern'].forEach(stuWrapPlayer);
const stuPlayNote = window.playNote, stuPianoNote = window.pianoNote;
function stuCaptureOn() { const r = STU.rec; return r && r.track.kind === 'play' && stuRunning() && STU.cap > 0; }
window.playNote = function (key, midi, at, level) {
  if (stuCaptureOn()) { const b = stuBeatAt(stuPerfAtAudio(at)); if (b > -0.25) STU.rec.notes.push({ i: 'g', k: String(key), m: midi, b: +b.toFixed(4), l: +level.toFixed(3) }); }
  return stuPlayNote.apply(this, arguments);
};
window.pianoNote = function (midi, at, level, dur) {
  if (stuCaptureOn()) { const b = stuBeatAt(stuPerfAtAudio(at)); if (b > -0.25) STU.rec.notes.push({ i: 'p', m: midi, b: +b.toFixed(4), l: +level.toFixed(3), d: +(dur * 1000 / beatMs()).toFixed(3) }); }
  return stuPianoNote.apply(this, arguments);
};
// keys played on a USB keyboard (sounding from the keyboard itself) — when it isn't in 1-key / one-finger mode
if (typeof window.klEcho === 'function') {
  const o = window.klEcho;
  window.klEcho = function (ch, d) {
    const echo = o.apply(this, arguments);
    const r = STU.rec;
    if (!echo && r && r.track.kind === 'play' && stuRunning() && d && !(typeof KL !== 'undefined' && (KL.easy || (typeof kbOneFinger === 'function' && kbOneFinger())))) {
      const st = d[0] & 0xf0, b = stuBeatAt(performance.now());
      if (st === 0x90 && d[2] > 0) (r.held ||= {})[d[1]] = { b, l: Math.min(0.9, 0.25 + d[2] / 160) };
      else if ((st === 0x80 || st === 0x90) && r.held && r.held[d[1]]) {
        const h = r.held[d[1]]; delete r.held[d[1]];
        if (h.b > -0.25) r.notes.push({ i: 'p', m: d[1], b: +h.b.toFixed(4), l: +h.l.toFixed(3), d: +Math.max(0.1, b - h.b).toFixed(3) });
      }
    }
    return echo;
  };
}

// ---------- recording the voice ----------
const STU_WORKLET = `class R extends AudioWorkletProcessor{constructor(){super();this.on=true;this.port.onmessage=e=>{if(e.data==='stop')this.on=false;};this.buf=[];this.n=0;this.f0=-1;}
process(ins){const x=ins[0]&&ins[0][0];if(!this.on)return false;if(x){if(this.f0<0)this.f0=currentFrame;this.buf.push(x.slice(0));this.n+=x.length;
if(this.n>=4096){const o=new Float32Array(this.n);let p=0;for(const b of this.buf){o.set(b,p);p+=b.length;}this.port.postMessage({f0:this.f0,data:o},[o.buffer]);this.buf=[];this.n=0;this.f0=-1;}}return true;}}
registerProcessor('strumalong-recorder',R);`;
async function stuVoiceStart() {
  // with the singing corrector on, record what it sings back (in tune); otherwise the microphone itself
  const corrected = typeof SING !== 'undefined' && SING.on && SING.node && SING.ctx;
  const ctx = corrected ? SING.ctx : (ensureAudio(), S.audio);
  if (!ctx.__stuRec) { const u = URL.createObjectURL(new Blob([STU_WORKLET], { type: 'text/javascript' })); await ctx.audioWorklet.addModule(u); ctx.__stuRec = true; }
  let src, stream = null;
  if (corrected) src = SING.node;
  else {
    stream = await navigator.mediaDevices.getUserMedia({ audio: { echoCancellation: false, noiseSuppression: false, autoGainControl: false } });
    src = ctx.createMediaStreamSource(stream);
  }
  const node = new AudioWorkletNode(ctx, 'strumalong-recorder', { numberOfInputs: 1, numberOfOutputs: 1, outputChannelCount: [1] });
  const sink = ctx.createGain(); sink.gain.value = 0; src.connect(node); node.connect(sink); sink.connect(ctx.destination);   // silent: nothing new reaches the speakers
  const chunks = [], v = { ctx, node, src, sink, stream, chunks, corrected, startPerf: null, rate: ctx.sampleRate };
  node.port.onmessage = e => {
    if (v.startPerf == null) {
      // when the first sample was heard, on the song clock: processing time minus what the sound took to get here
      // (the computer's output delay, the microphone's input delay, and the corrector's own delay)
      const procPerf = performance.now() - (ctx.currentTime - e.data.f0 / ctx.sampleRate) * 1000;
      const outLat = ((S.audio.outputLatency || 0) + (S.audio.baseLatency || 0)) * 1000;
      v.startPerf = procPerf - outLat - 15 - (corrected ? 29 : 0);
    }
    chunks.push(e.data.data);
  };
  STU.voice = v;
}
function stuVoiceStop() {
  const v = STU.voice; STU.voice = null; if (!v) return null;
  try { v.node.port.postMessage('stop'); v.src.disconnect(v.node); v.node.disconnect(); v.sink.disconnect(); } catch {}
  if (v.stream) v.stream.getTracks().forEach(t => t.stop());
  const n = v.chunks.reduce((s, c) => s + c.length, 0); if (!n || v.startPerf == null) return null;
  const pcm = new Int16Array(n); let p = 0;
  for (const c of v.chunks) for (let i = 0; i < c.length; i++) pcm[p++] = Math.max(-32768, Math.min(32767, Math.round(c[i] * 32767)));
  return { pcm, rate: v.rate, b: stuBeatAt(v.startPerf), tempo: S.tempo };
}

// ---------- record / stop ----------
async function stuRecord(track) {
  if (STU.rec) { await stuStopRec(); return; }
  if (!S.song) return;
  ensureAudio();
  if (S.mode !== 'fixed' && !(typeof ytSong === 'function' && ytSong())) { S.mode = 'fixed'; resetRun(); renderControls(); }
  STU.rec = { track, notes: [], held: {} };
  if (track.kind === 'voice') {
    try { await stuVoiceStart(); }
    catch (e) { STU.rec = null; STU.msg = /Permission|NotAllowed/i.test(e.name + e.message) ? 'Microphone blocked: allow it in Chrome\'s address bar' : 'Could not start the microphone: ' + e.message; stuRender(); return; }
  }
  STU.msg = ''; STU.lastB = null;
  if (!S.playing) start();   // one bar of count-in, then the song (and your other tracks) play
  stuRender();
}
async function stuStopRec() {
  const r = STU.rec; if (!r) return;
  STU.rec = null;
  const t = r.track;
  if (t.kind === 'voice') {
    const a = stuVoiceStop();
    if (a) { t.prev = t.audio ? { audio: t.audio } : null; t.audio = { rate: a.rate, b: +a.b.toFixed(4), tempo: a.tempo, pcm: a.pcm }; t.buf = null; t.nudge ||= 0; }
  } else if (r.notes.length) {
    t.prev = t.notes && t.notes.length ? { notes: t.notes } : null;
    t.notes = r.notes.sort((x, y) => x.b - y.b);
  }
  if (S.playing) stop();
  await stuSave(); stuRender();
}
function stuUndo(t) { if (!t.prev) return; if (t.prev.notes) t.notes = t.prev.notes; if (t.prev.audio) { t.audio = t.prev.audio; t.buf = null; } t.prev = null; stuSave(); stuRender(); }

// ---------- playing your tracks along with the song ----------
function stuVoiceBuf(t) {
  if (t.buf || !t.audio || !S.audio) return t.buf;
  const a = t.audio, pcm = a.pcm instanceof Int16Array ? a.pcm : new Int16Array(a.pcm.buffer || a.pcm);
  const buf = S.audio.createBuffer(1, pcm.length, a.rate), d = buf.getChannelData(0);
  for (let i = 0; i < pcm.length; i++) d[i] = pcm[i] / 32768;
  t.buf = buf; return buf;
}
function stuStopVoices() { STU.playing.forEach(p => { try { p.src.stop(); } catch {} }); STU.playing = []; }
function stuTick() {
  if (!S.audio || !stuRunning() || !STU.tracks.length) { if (STU.playing.length) stuStopVoices(); STU.lastB = null; return; }
  const now = performance.now(), bm = beatMs(), b0 = stuBeatAt(now), b1 = stuBeatAt(now + STU_AHEAD_MS);
  // a jump (restart, seek, a re-lock) or a hold (paused record): start again from here
  if (STU.lastB == null || b0 < STU.lastB - 1.5 || b0 > STU.lastB + 4) { STU.lastB = b0; stuStopVoices(); }
  const from = Math.max(STU.lastB, b0 - 0.05);
  for (const t of STU.tracks) {
    if (!stuAudible(t)) continue;
    const vol = t.vol ?? 1;
    if (t.notes && t.notes.length && vol > 0) {
      for (const n of t.notes) {
        if (n.b < from) continue; if (n.b >= b1) break;
        const at = S.audio.currentTime + Math.max(0.002, (S.t0 + n.b * bm - now) / 1000);
        if (n.i === 'g') stuPlayNote('t' + t.id + n.k, n.m, at, n.l * vol);
        else stuPianoNote(n.m, at, n.l * vol, (n.d || 0.5) * bm / 1000);
      }
    }
    if (t.audio && vol > 0 && !STU.playing.some(p => p.t === t)) {
      const startPerf = S.t0 + t.audio.b * bm + (t.nudge || 0), buf = stuVoiceBuf(t);
      const off = (now - startPerf) / 1000;
      if (buf && off < buf.duration && startPerf < now + STU_AHEAD_MS) {
        const src = S.audio.createBufferSource(), g = S.audio.createGain();
        src.buffer = buf; g.gain.value = vol;
        src.connect(g).connect(S.master || S.audio.destination);
        const at = S.audio.currentTime + Math.max(0, -off);
        src.start(at, Math.max(0, off));
        const p = { t, src, g, t0: S.t0 }; STU.playing.push(p);
        src.onended = () => { STU.playing = STU.playing.filter(x => x !== p); };
      }
    }
  }
  // voices follow volume changes, and stop if the clock moved under them (seek / re-lock / pause)
  for (const p of STU.playing.slice()) {
    if (Math.abs(S.t0 - p.t0) > 40 || !stuAudible(p.t)) { try { p.src.stop(); } catch {} STU.playing = STU.playing.filter(x => x !== p); }
    else p.g.gain.value = p.t.vol ?? 1;
  }
  STU.lastB = b1;
}

// ---------- export: mix every track into one file ----------
function stuTimeline() {   // beat → seconds in the exported file
  const rock = typeof ytSong === 'function' && ytSong() && S.song.youtube.beats;
  return rock ? (b => ytTimeOfBeat(b)) : (b => b * 60 / S.tempo);
}
async function stuMix() {
  const live = STU.tracks.filter(t => { const solo = STU.tracks.some(x => x.solo && !x.mute); return !t.mute && (!solo || t.solo) && (t.vol ?? 1) > 0; });
  if (!live.length) throw new Error('No tracks to mix (all muted?)');
  await loadSamples(); if (live.some(t => (t.notes || []).some(n => n.i === 'p'))) await loadPiano();
  const T = stuTimeline(), rate = 44100;
  // the file starts just before the first sound and ends shortly after the last (no count-in or silence)
  const loud = a => { const pcm = a.pcm instanceof Int16Array ? a.pcm : new Int16Array(a.pcm.buffer || a.pcm); let i0 = -1, i1 = -1;
    for (let i = 0; i < pcm.length; i++) if (Math.abs(pcm[i]) > 600) { i0 = i; break; }
    for (let i = pcm.length - 1; i >= 0; i--) if (Math.abs(pcm[i]) > 600) { i1 = i; break; }
    return i0 < 0 ? null : [i0 / a.rate, i1 / a.rate]; };
  let s0 = Infinity, end = 0;
  for (const t of live) {
    if (t.notes && t.notes.length) { s0 = Math.min(s0, T(t.notes[0].b)); end = Math.max(end, T(t.notes[t.notes.length - 1].b) + 3); }
    if (t.audio) { const l = loud(t.audio); if (l) { const st = T(t.audio.b) + (t.nudge || 0) / 1000; s0 = Math.min(s0, st + l[0]); end = Math.max(end, st + l[1] + 1.5); } }
  }
  if (!isFinite(s0)) throw new Error('The tracks are silent');
  s0 -= 0.3;
  const len = Math.ceil((end - s0) * rate);
  const ctx = new OfflineAudioContext(2, len, rate);
  const comp = ctx.createDynamicsCompressor(); comp.threshold.value = -10; comp.ratio.value = 4; comp.attack.value = 0.005; comp.release.value = 0.2;
  comp.connect(ctx.destination);
  const near = (bank, m) => { for (let d = 0; d <= 3; d++) for (const x of [m - d, m + d]) if (bank && bank[x]) return { m: x, buf: bank[x] }; return null; };
  for (const t of live) {
    const vol = t.vol ?? 1, bus = ctx.createGain(); bus.gain.value = vol; bus.connect(comp);
    const strings = {};
    for (const n of t.notes || []) {
      const at = T(n.b) - s0; if (at < 0) continue;
      if (n.i === 'g') {   // the guitar: a new note on a string stops the old one, as when playing
        const smp = near(S.samples, n.m); if (!smp) continue;
        const old = strings[n.k]; if (old) { old.g.gain.setTargetAtTime(0, at, 0.02); old.src.stop(at + 0.15); }
        const src = ctx.createBufferSource(), g = ctx.createGain();
        src.buffer = smp.buf; src.playbackRate.value = Math.pow(2, (n.m - smp.m) / 12); g.gain.setValueAtTime(n.l, at);
        src.connect(g).connect(bus); src.start(at); strings[n.k] = { src, g };
      } else {             // the piano: held for its length, then released
        const smp = near(S.pianoSamples, n.m); if (!smp) continue;
        const dur = (T(n.b + (n.d || 0.5)) - T(n.b));
        const src = ctx.createBufferSource(), g = ctx.createGain();
        src.buffer = smp.buf; src.playbackRate.value = Math.pow(2, (n.m - smp.m) / 12);
        g.gain.setValueAtTime(n.l, at); g.gain.setTargetAtTime(0, at + dur, 0.09);
        src.connect(g).connect(bus); src.start(at); src.stop(at + dur + 0.6);
      }
    }
    if (t.audio) {
      const a = t.audio, pcm = a.pcm instanceof Int16Array ? a.pcm : new Int16Array(a.pcm.buffer || a.pcm);
      const buf = ctx.createBuffer(1, pcm.length, a.rate), d = buf.getChannelData(0);
      for (let i = 0; i < pcm.length; i++) d[i] = pcm[i] / 32768;
      const src = ctx.createBufferSource(); src.buffer = buf; src.connect(bus);
      const at = T(a.b) - s0 + (t.nudge || 0) / 1000;
      src.start(Math.max(0, at), Math.max(0, -at));
    }
  }
  const out = await ctx.startRendering();
  // bring the loudest moment to just under full scale
  let pk = 0; for (let c = 0; c < 2; c++) { const d = out.getChannelData(c); for (let i = 0; i < d.length; i++) { const x = Math.abs(d[i]); if (x > pk) pk = x; } }
  const k = pk > 0 ? 0.89 / pk : 1;
  return { L: out.getChannelData(0), R: out.getChannelData(1), rate, k };
}
function stuWav(m) {
  const n = m.L.length, b = new ArrayBuffer(44 + n * 4), v = new DataView(b);
  const w = (o, s) => { for (let i = 0; i < s.length; i++) v.setUint8(o + i, s.charCodeAt(i)); };
  w(0, 'RIFF'); v.setUint32(4, 36 + n * 4, true); w(8, 'WAVE'); w(12, 'fmt '); v.setUint32(16, 16, true); v.setUint16(20, 1, true); v.setUint16(22, 2, true);
  v.setUint32(24, m.rate, true); v.setUint32(28, m.rate * 4, true); v.setUint16(32, 4, true); v.setUint16(34, 16, true); w(36, 'data'); v.setUint32(40, n * 4, true);
  for (let i = 0, o = 44; i < n; i++, o += 4) { v.setInt16(o, Math.max(-1, Math.min(1, m.L[i] * m.k)) * 32767, true); v.setInt16(o + 2, Math.max(-1, Math.min(1, m.R[i] * m.k)) * 32767, true); }
  return new Blob([b], { type: 'audio/wav' });
}
function stuLoadLame() {
  if (window.lamejs) return Promise.resolve();
  return new Promise((res, rej) => { const s = document.createElement('script'); s.src = 'vendor/lame.min.js'; s.onload = res; s.onerror = () => rej(new Error('MP3 encoder did not load')); document.head.appendChild(s); });
}
async function stuMp3(m) {
  await stuLoadLame();
  const enc = new lamejs.Mp3Encoder(2, m.rate, 192), n = m.L.length, step = 1152, out = [];
  const L = new Int16Array(step), R = new Int16Array(step);
  for (let i = 0; i < n; i += step) {
    const c = Math.min(step, n - i);
    for (let j = 0; j < c; j++) { L[j] = Math.max(-1, Math.min(1, m.L[i + j] * m.k)) * 32767; R[j] = Math.max(-1, Math.min(1, m.R[i + j] * m.k)) * 32767; }
    const o = enc.encodeBuffer(c < step ? L.subarray(0, c) : L, c < step ? R.subarray(0, c) : R); if (o.length) out.push(new Uint8Array(o));
    if (i % (step * 400) === 0) await new Promise(r => setTimeout(r, 0));   // keep the page responsive
  }
  const f = enc.flush(); if (f.length) out.push(new Uint8Array(f));
  return new Blob(out, { type: 'audio/mpeg' });
}
async function stuExport(kind) {
  STU.msg = '⏳ Mixing…'; stuRender();
  try {
    const m = await stuMix();
    STU.msg = kind === 'mp3' ? '⏳ Making the MP3…' : '⏳ Making the WAV…'; stuRender();
    const blob = kind === 'mp3' ? await stuMp3(m) : stuWav(m);
    const name = (S.song.title || 'song').replace(/[^\w\- ']+/g, '').trim() + ' - my mix.' + kind;
    const a = document.createElement('a'); a.href = URL.createObjectURL(blob); a.download = name;
    a.addEventListener('click', e => e.stopPropagation());   // keep the Studio panel open
    document.body.appendChild(a); a.click(); a.remove();
    setTimeout(() => URL.revokeObjectURL(a.href), 60000);
    STU.msg = `✅ Saved “${name}” (${(blob.size / 1e6).toFixed(1)} MB) to your Downloads.`;
    window.STU_LAST = { kind, size: blob.size, secs: m.L.length / m.rate, blob };
  } catch (e) { STU.msg = '⚠️ ' + e.message; }
  stuRender();
}

// ---------- the panel ----------
function stuAdd(kind) {
  const base = kind === 'voice' ? 'Voice' : (S.inst === 'piano' ? 'Piano' : 'Guitar');
  const n = STU.tracks.filter(t => (t.name || '').replace(/ \d+$/, '') === base).length + 1;
  const name = base + (n > 1 ? ' ' + n : '');
  const t = { id: Date.now().toString(36) + Math.random().toString(36).slice(2, 5), kind, name, vol: 1, mute: false, solo: false, notes: [], audio: null, nudge: 0 };
  STU.tracks.push(t); stuSave(); stuRender();
  return t;
}
function stuDel(t) {
  if (!confirm(`Delete the track “${t.name}”? This can't be undone.`)) return;
  STU.tracks = STU.tracks.filter(x => x !== t); stuSave(); stuRender();
}
function stuInfo(t) {
  if (t.kind === 'voice') {
    if (!t.audio) return 'empty';
    const s = (t.audio.pcm.length / t.audio.rate).toFixed(0) + ' s';
    return s + (Math.abs((t.audio.tempo || S.tempo) - S.tempo) > 0.5 ? ` · ⚠️ sung at tempo ${Math.round(t.audio.tempo)}: set Tempo back to play in time` : '');
  }
  return t.notes && t.notes.length ? t.notes.length + ' notes' : 'empty';
}
function stuRender() {
  const p = $('studio-panel'), b = $('studio-btn'); if (!p || !b) return;
  b.classList.toggle('rec', !!STU.rec);
  b.textContent = STU.rec ? '⏺ Recording…' : '🎚 Studio' + (STU.tracks.length ? ' (' + STU.tracks.length + ')' : '');
  if (p.classList.contains('hidden')) return;
  const rows = STU.tracks.map((t, i) => {
    const rec = STU.rec && STU.rec.track === t;
    return `<div class="stu-row${rec ? ' recing' : ''}" data-i="${i}">
      <span class="stu-ic">${t.kind === 'voice' ? '🎤' : (t.notes || []).some(n => n.i === 'p') || (!(t.notes || []).length && /^Piano/.test(t.name)) ? '🎹' : '🎸'}</span>
      <input class="stu-name" value="${(t.name || '').replace(/"/g, '&quot;')}" maxlength="24" title="Track name">
      <button class="stu-rec${rec ? ' on' : ''}" title="${rec ? 'Stop recording' : 'Record this track (replaces what is on it; ↶ brings the last take back)'}">${rec ? '⏹' : '⏺'}</button>
      <input class="stu-vol" type="range" min="0" max="1.5" step="0.05" value="${t.vol ?? 1}" title="Volume">
      <button class="stu-m${t.mute ? ' on' : ''}" title="Mute">M</button><button class="stu-s${t.solo ? ' on' : ''}" title="Solo: hear only the soloed tracks">S</button>
      <button class="stu-undo" ${t.prev ? '' : 'disabled'} title="Bring back the take before this one">↶</button>
      <button class="stu-del" title="Delete this track">🗑</button>
      <span class="stu-info">${stuInfo(t)}</span>
      ${t.kind === 'voice' && t.audio ? `<label class="stu-nudge" title="If the voice sounds early or late against the music, slide it here">timing <input class="stu-ndg" type="range" min="-300" max="300" step="10" value="${t.nudge || 0}"> <span>${t.nudge || 0} ms</span></label>` : ''}
    </div>`;
  }).join('');
  p.querySelector('#stu-tracks').innerHTML = rows || '<div class="stu-empty">No tracks yet. Add one below, press ⏺, and play along.</div>';
  p.querySelector('#stu-msg').innerHTML = STU.msg || (STU.rec ? (STU.rec.track.kind === 'voice' ? '🎤 Recording your voice (headphones on, so the microphone hears only you). Press ⏹ to stop.' : '🎸 Recording what you play. Press ⏹ to stop.') : '');
  p.querySelectorAll('.stu-row').forEach(r => {
    const t = STU.tracks[+r.dataset.i];
    r.querySelector('.stu-name').onchange = e => { t.name = e.target.value.trim() || t.name; stuSave(); };
    r.querySelector('.stu-rec').onclick = () => stuRecord(t);
    r.querySelector('.stu-vol').oninput = e => { t.vol = +e.target.value; clearTimeout(STU.saveT); STU.saveT = setTimeout(stuSave, 400); };
    r.querySelector('.stu-m').onclick = () => { t.mute = !t.mute; stuSave(); stuRender(); };
    r.querySelector('.stu-s').onclick = () => { t.solo = !t.solo; stuSave(); stuRender(); };
    r.querySelector('.stu-undo').onclick = () => stuUndo(t);
    r.querySelector('.stu-del').onclick = () => stuDel(t);
    const nd = r.querySelector('.stu-ndg'); if (nd) nd.oninput = e => { t.nudge = +e.target.value; e.target.nextElementSibling.textContent = t.nudge + ' ms'; clearTimeout(STU.saveT); STU.saveT = setTimeout(stuSave, 400); };
  });
  const has = STU.tracks.some(t => (t.notes && t.notes.length) || t.audio);
  p.querySelectorAll('.stu-exp').forEach(x => x.disabled = !has || !!STU.rec);
}

(function stuInit() {
  const b = $('studio-btn'), p = $('studio-panel'); if (!b || !p) return;
  b.onclick = e => { e.stopPropagation(); p.classList.toggle('hidden'); if (typeof keepOnScreen === 'function') keepOnScreen(p); stuRender(); };
  document.addEventListener('click', e => { if (!e.target.isConnected) return; /* a button the panel just redrew */ if (!p.classList.contains('hidden') && !p.contains(e.target) && e.target !== b && !STU.rec) p.classList.add('hidden'); });
  $('stu-add-play').onclick = () => { const t = stuAdd('play'); stuRecord(t); };
  $('stu-add-voice').onclick = () => { const t = stuAdd('voice'); stuRecord(t); };
  $('stu-play').onclick = () => { if (S.playing) stop(); else { if (S.mode !== 'fixed' && !(typeof ytSong === 'function' && ytSong())) { S.mode = 'fixed'; resetRun(); renderControls(); } start(); } };
  $('stu-mp3').onclick = () => stuExport('mp3');
  $('stu-wav').onclick = () => stuExport('wav');
  window.addEventListener('resize', () => keepOnScreen && keepOnScreen(p));
  setInterval(stuTick, 30);
  // a finished song ends the take
  const of = window.finish; if (typeof of === 'function') window.finish = function () { const r = of.apply(this, arguments); if (STU.rec) stuStopRec(); return r; };
  const os = window.stop; if (typeof os === 'function') window.stop = function () { const r = os.apply(this, arguments); if (STU.rec) stuStopRec(); stuStopVoices(); return r; };
  // each song has its own tracks
  setInterval(() => { const id = stuSongId(); if (id !== STU.songId && !STU.rec) stuLoad(id); }, 500);
  window.STU = STU; window.stuExport = stuExport; window.stuMix = stuMix; window.stuRecord = stuRecord; window.stuAdd = stuAdd; window.stuStopRec = stuStopRec;
})();
