// StrumAlong · 🎙 Singing corrector (add-on; nothing else changes when it is off)
// Your voice goes in through the microphone and comes back out of your headphones, nudged onto the
// notes of the key YOU set. The key never changes by itself: you change it with ▲▼, the [ ] keys,
// Page Up / Page Down, a foot pedal, or a thumbs up / down to the camera. StrumAlong can show the key
// the song's chords suggest, but you decide. Nothing is recorded, saved or uploaded.
const SING = {
  on: false, ctx: null, node: null, stream: null, src: null, connected: false, speakersOK: false,
  key: null, strength: store.get('singStrength', 70), vol: store.get('singVol', 1),
  pedal: store.get('singPedal', null), learn: null, gest: false, info: null, out: '', timer: null,
};
const SING_MAJ = ['C', 'Db', 'D', 'Eb', 'E', 'F', 'F#', 'G', 'Ab', 'A', 'Bb', 'B'];
const SING_MIN = ['Am', 'Bbm', 'Bm', 'Cm', 'C#m', 'Dm', 'D#m', 'Em', 'Fm', 'F#m', 'Gm', 'G#m'];
const SING_NOTE = ['C', 'C#', 'D', 'Eb', 'E', 'F', 'F#', 'G', 'Ab', 'A', 'Bb', 'B'];
const singScale = k => [0, 2, 4, 5, 7, 9, 11].map(i => (k + i) % 12);
const singKeyName = k => k == null ? 'no key set' : `${SING_MAJ[k]} major`;
const singRelName = k => k == null ? '' : `or ${SING_MIN[k]}`;
const singSongId = () => store.get('song', null) || '';
const BT_RE = /airpods|bluetooth|beats|buds|bose|jabra|sony wh|wh-1000|soundcore|aero/i;

// the key a run of chords fits best (shown as a suggestion only)
function singBestKey(chords) {
  const pcs = chords.map(c => chordPCs(c)).filter(Boolean);
  if (!pcs.length) return null;
  let best = null, bs = -1e9;
  for (let k = 0; k < 12; k++) {
    const sc = new Set(singScale(k)); let s = 0;
    pcs.forEach((p, i) => {
      const inn = p.pcs.filter(x => sc.has(x)).length;
      s += inn === p.pcs.length ? 1 : inn >= 2 ? -0.5 : -1;
      if (p.root === k && p.pcs.includes((k + 4) % 12)) s += 0.35;
      if (p.root === (k + 9) % 12 && p.pcs.includes((k + 9 + 3) % 12)) s += 0.15;
      if (i === 0 && p.root === k) s += 0.2;
    });
    if (s > bs) { bs = s; best = k; }
  }
  return best;
}
const singCells = () => (S.slots || []).filter(s => s.firstOfCell);
function singSongKey() { return singBestKey(singCells().map(s => s.chord)); }
function singAhead() {
  if (!S.slots?.length || SING.key == null) return null;
  const i = currentIndex(), cells = singCells();
  const at = cells.findIndex(c => S.slots.indexOf(c) >= i); if (at < 0) return null;
  const next = cells.slice(at, at + 10).map(c => c.chord);
  const sc = new Set(singScale(SING.key));
  const fits = c => { const p = chordPCs(c); return !p || p.pcs.every(x => sc.has(x)); };
  if (next.slice(0, 6).every(fits)) return null;
  const k = singBestKey(next.filter(c => !fits(c)).concat(next.filter(fits).slice(0, 2)));
  return k == null || k === SING.key ? null : k;
}
const singSteps = (from, to) => { const d = ((to - from) % 12 + 12) % 12; return d <= 6 ? `▲ ${d}` : `▼ ${12 - d}`; };

// ---- sound ----
async function singStart() {
  if (SING.on) return;
  try {
    SING.ctx = new AudioContext({ latencyHint: 'interactive' });
    await SING.ctx.audioWorklet.addModule('singer-dsp.js?t=' + Date.now());
    SING.stream = await navigator.mediaDevices.getUserMedia({ audio: { echoCancellation: false, noiseSuppression: false, autoGainControl: false, latency: 0 } });
  } catch (e) {
    singStopAudio(); SING.err = /Permission|NotAllowed/i.test(e.name + e.message) ? 'Microphone blocked: allow it in Chrome\'s address bar' : 'Could not start: ' + e.message;
    singRender(); return;
  }
  SING.err = null;
  SING.src = SING.ctx.createMediaStreamSource(SING.stream);
  SING.node = new AudioWorkletNode(SING.ctx, 'strumalong-singer', { numberOfInputs: 1, numberOfOutputs: 1, outputChannelCount: [1] });
  SING.node.port.onmessage = e => { SING.info = e.data; };
  SING.src.connect(SING.node);
  SING.on = true;
  if (SING.key == null) { const saved = store.get('singKeys', {})[singSongId()]; if (saved != null) SING.key = saved; }
  singSend();
  await singCheckOutput();
  navigator.mediaDevices.addEventListener('devicechange', singCheckOutput);
  SING.timer = setInterval(singRender, 150);
  $('sing-card').classList.remove('hidden');
  singRender();
}
function singStopAudio() {
  try { SING.src && SING.src.disconnect(); SING.node && SING.node.disconnect(); } catch {}
  if (SING.stream) SING.stream.getTracks().forEach(t => t.stop());
  if (SING.ctx) SING.ctx.close().catch(() => {});
  SING.ctx = SING.node = SING.stream = SING.src = null; SING.connected = false;
}
function singStop() {
  SING.on = false; clearInterval(SING.timer);
  navigator.mediaDevices.removeEventListener?.('devicechange', singCheckOutput);
  singStopAudio(); singGestures(false);
  $('sing-card').classList.add('hidden'); SING.info = null;
  singRender();
}
// Only play the voice back when it goes to headphones: on speakers the microphone hears it and howls.
async function singCheckOutput() {
  if (!SING.ctx) return;
  let label = '';
  try { const outs = (await navigator.mediaDevices.enumerateDevices()).filter(d => d.kind === 'audiooutput'); label = cleanName((outs.find(d => d.deviceId === 'default') || outs[0])?.label); } catch {}
  SING.out = label;
  const speakers = !label || SPEAKER_RE.test(label);
  const want = !speakers || SING.speakersOK;
  if (want && !SING.connected) { SING.node.connect(SING.ctx.destination); SING.connected = true; }
  if (!want && SING.connected) { SING.node.disconnect(); SING.connected = false; }
  singRender();
}
function singSend() {
  if (!SING.node) return;
  const sc = new Array(12).fill(0); if (SING.key != null) singScale(SING.key).forEach(i => sc[i] = 1);
  SING.node.port.postMessage({ scale: sc, strength: SING.strength / 100, gain: SING.vol, correct: SING.key != null });
}
function singSetKey(k) {
  SING.key = k == null ? null : ((k % 12) + 12) % 12;
  const all = store.get('singKeys', {}); all[singSongId()] = SING.key; store.set('singKeys', all);   // your choice, remembered per song
  singSend(); singRender();
}
function singStep(d) {
  if (!SING.on) return;
  if (SING.key == null) { const s = singSongKey(); singSetKey(s ?? 0); }
  else singSetKey(SING.key + d);
  const c = $('sing-key'); c.classList.remove('flash'); void c.offsetWidth; c.classList.add('flash');
}

// ---- screen ----
const singNote = m => SING_NOTE[((Math.round(m) % 12) + 12) % 12] + (Math.floor(Math.round(m) / 12) - 1);
function singRender() {
  const b = $('sing-btn'), chip = $('sing-chip'); if (!b) return;
  b.classList.toggle('on', SING.on);
  $('sing-toggle').textContent = SING.on ? 'Turn off' : 'Turn on';
  const bt = SING.on && BT_RE.test(SING.out);
  chip.className = 'chip' + (SING.on && SING.connected && !bt ? ' ok' : '');
  chip.textContent = SING.err ? SING.err : !SING.on ? 'experimental'
    : !SING.connected ? 'plug in wired headphones' : bt ? 'Bluetooth: you will hear a delay' : 'on';
  $('sing-speakers').classList.toggle('hidden', !(SING.on && !SING.connected));
  $('sing-str-val').textContent = SING.strength < 35 ? 'gentle' : SING.strength < 75 ? 'medium' : SING.strength < 95 ? 'strong' : 'hard (robot)';
  const p = SING.pedal; $('sing-pedal-keys').textContent = SING.learn ? (SING.learn === 'up' ? 'Press the pedal you want for ▲ up…' : 'Now press the one for ▼ down…')
    : p ? `▲ ${p.up} · ▼ ${p.down}` : 'not set (Page Up / Page Down work already)';
  if (SING.ctx && SING.connected) {
    const ms = Math.round(((SING.ctx.baseLatency || 0) + (SING.ctx.outputLatency || 0) + (SING.info?.delay || 0.029)) * 1000);
    $('sing-delay').textContent = `Delay through the corrector ≈ ${ms} ms${SING.out ? ' · out: ' + SING.out : ''}`;
  } else $('sing-delay').textContent = '';
  if (!SING.on) return;
  $('sing-key').textContent = singKeyName(SING.key);
  $('sing-rel').textContent = singRelName(SING.key);
  const sk = singSongKey(), ahead = singAhead();
  $('sing-hint').innerHTML = SING.key == null
    ? (sk != null ? `The chords suggest <b>${SING_MAJ[sk]} major</b> <button id="sing-use" type="button">Use it</button>` : 'Press ▲ or ▼ to pick a key')
    : ahead != null ? `<span class="ahead">Coming up: <b>${SING_MAJ[ahead]} major</b> · ${singSteps(SING.key, ahead)}</span>`
    : sk != null && sk !== SING.key ? `The chords suggest ${SING_MAJ[sk]} major` : '';
  const u = $('sing-use'); if (u) u.onclick = () => singSetKey(sk);
  const i = SING.info;
  $('sing-you').textContent = !i ? '' : !i.f ? (i.level > 0.006 ? 'you: …' : 'sing…')
    : SING.key == null ? `you: ${singNote(i.note)}` : `you: ${singNote(i.note)} ${Math.round((i.note - Math.round(i.note)) * 100) >= 0 ? '+' : ''}${Math.round((i.note - Math.round(i.note)) * 100)}¢ → ${singNote(i.target)}`;
}

// ---- keys and foot pedal (most USB pedals type a key, often Page Up / Page Down) ----
window.addEventListener('keydown', e => {
  if (SING.learn) {
    e.preventDefault(); e.stopImmediatePropagation();
    if (e.code === 'Escape') { SING.learn = null; singRender(); return; }
    if (SING.learn === 'up') { SING.newUp = e.code; SING.learn = 'down'; }
    else { SING.pedal = { up: SING.newUp, down: e.code }; store.set('singPedal', SING.pedal); SING.learn = null; }
    singRender(); return;
  }
  if (!SING.on || /^(INPUT|TEXTAREA|SELECT)$/.test(e.target.tagName)) return;
  const p = SING.pedal || {};
  const up = e.code === p.up || e.code === 'BracketRight' || e.code === 'PageUp';
  const down = e.code === p.down || e.code === 'BracketLeft' || e.code === 'PageDown';
  if (up || down) { e.preventDefault(); e.stopImmediatePropagation(); singStep(up ? 1 : -1); }
}, true);

// ---- 👍 / 👎 to the camera (off unless you turn it on; the picture never leaves this computer) ----
const MP_VER = '1.2.3', MP_CDN = `https://cdn.jsdelivr.net/npm/@mediapipe/tasks-vision@${MP_VER}`;
async function singGestures(on) {
  SING.gest = on; $('sing-gest').checked = on;
  const v = $('sing-cam');
  if (!on) {
    cancelAnimationFrame(SING.gRaf); SING.gRaf = 0;
    if (SING.cam) SING.cam.getTracks().forEach(t => t.stop()); SING.cam = null;
    v.classList.add('hidden'); $('sing-gest-msg').textContent = ''; return;
  }
  try {
    $('sing-gest-msg').textContent = 'Loading the hand-sign reader…';
    if (!SING.rec) {
      const mp = await import(`${MP_CDN}/vision_bundle.mjs`);
      const files = await mp.FilesetResolver.forVisionTasks(`${MP_CDN}/wasm`);
      SING.rec = await mp.GestureRecognizer.createFromOptions(files, {
        baseOptions: { modelAssetPath: 'https://storage.googleapis.com/mediapipe-models/gesture_recognizer/gesture_recognizer/float16/1/gesture_recognizer.task', delegate: 'GPU' },
        runningMode: 'VIDEO', numHands: 1,
      });
    }
    SING.cam = await navigator.mediaDevices.getUserMedia({ video: { width: 320, height: 240 } });
    v.srcObject = SING.cam; await v.play(); v.classList.remove('hidden');
    $('sing-gest-msg').textContent = 'Hold 👍 for up, 👎 for down';
  } catch (e) { $('sing-gest-msg').textContent = 'Camera or hand-sign reader not available: ' + e.message; SING.gest = false; $('sing-gest').checked = false; return; }
  let held = null, since = 0, last = 0, lastT = 0;
  const loop = t => {
    SING.gRaf = requestAnimationFrame(loop);
    if (t - lastT < 100 || v.readyState < 2) return; lastT = t;
    const r = SING.rec.recognizeForVideo(v, t), g = r.gestures?.[0]?.[0];
    const name = g && g.score > 0.6 ? g.categoryName : null;
    const dir = name === 'Thumb_Up' ? 1 : name === 'Thumb_Down' ? -1 : 0;
    if (dir !== held) { held = dir; since = t; return; }
    if (dir && t - since > 400 && t - last > 1500) { last = t; singStep(dir); }
  };
  SING.gRaf = requestAnimationFrame(loop);
}

function initSinger() {
  if (!$('sing-btn')) return;
  $('sing-btn').onclick = e => { e.stopPropagation(); $('sing-panel').classList.toggle('hidden'); if (typeof keepOnScreen === 'function') keepOnScreen($('sing-panel')); };
  document.addEventListener('click', e => { const p = $('sing-panel'); if (!p.classList.contains('hidden') && !p.contains(e.target) && e.target !== $('sing-btn')) p.classList.add('hidden'); });
  $('sing-toggle').onclick = () => SING.on ? singStop() : singStart();
  $('sing-str').value = SING.strength; $('sing-str').oninput = e => { SING.strength = +e.target.value; store.set('singStrength', SING.strength); singSend(); singRender(); };
  $('sing-vol').value = SING.vol; $('sing-vol').oninput = e => { SING.vol = +e.target.value; store.set('singVol', SING.vol); singSend(); };
  $('sing-learn').onclick = () => { SING.learn = 'up'; singRender(); };
  $('sing-speakers').onclick = () => { SING.speakersOK = true; singCheckOutput(); };
  $('sing-gest').onchange = e => singGestures(e.target.checked);
  $('sing-up').onclick = () => singStep(1);
  $('sing-down').onclick = () => singStep(-1);
  singRender();
}
// a different song: forget the key (each song remembers the key you picked for it)
const singSongWatch = setInterval(() => {
  if (!SING.on) return;
  const id = singSongId();
  if (id !== SING.songId) { SING.songId = id; const k = store.get('singKeys', {})[id]; SING.key = k ?? null; singSend(); }
}, 500);
initSinger();
