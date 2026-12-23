// StrumAlong · 🎹 Keyboard view (add-on; off unless you tick it in ⚙ Settings)
// Draws two octaves and shows which keys make the chord to play now (filled, in the chord's colour)
// and the next chord (dots). Right hand: the chord's three notes in the upper octave.
// Left hand: the chord's root (or the bass note of a slash chord like Bb/D) in the lower octave.
const KBD = { on: store.get('kbdView', false), now: null, next: null };
const KBD_SHARP = ['C', 'C#', 'D', 'D#', 'E', 'F', 'F#', 'G', 'G#', 'A', 'A#', 'B'];
const KBD_FLAT = ['C', 'Db', 'D', 'Eb', 'E', 'F', 'Gb', 'G', 'Ab', 'A', 'Bb', 'B'];
const KBD_WHITE = [0, 2, 4, 5, 7, 9, 11], KBD_BLACK = { 1: 0, 3: 1, 6: 3, 8: 4, 10: 5 };   // black key → white key to its left

function kbdChord(name) {
  if (!name) return null;
  const [main, bass] = String(name).split('/');
  const p = chordPCs(main.trim());
  if (!p) return null;
  const flats = /^[A-G]b/.test(main) || /^(F|Dm|Gm|Cm|Fm)$/.test(main) || /b/.test(bass || '');
  const names = flats ? KBD_FLAT : KBD_SHARP;
  const b = bass && chordPCs(bass.trim()) ? chordPCs(bass.trim()).root : p.root;
  return { name, pcs: p.pcs, root: p.root, bass: b, notes: p.pcs.map(pc => names[pc]), bassName: names[b] };
}

// two octaves: keys 0–11 = left hand octave, 12–23 = right hand octave
function kbdSVG(now, next) {
  const W = 22, H = 78, BW = 14, BH = 48, col = now ? chordColor(now.name) : '#777', ncol = next ? chordColor(next.name) : '#777';
  const on = new Map(), dot = new Map();
  if (now) { on.set(now.bass, 'L'); if (!KL.easy) now.pcs.forEach(pc => on.set(12 + pc, 'R')); }
  if (next) { dot.set(next.bass, 1); if (!KL.easy) next.pcs.forEach(pc => dot.set(12 + pc, 1)); }
  let white = '', black = '';
  const xOf = k => { const o = Math.floor(k / 12), pc = k % 12; return KBD_WHITE.includes(pc) ? (o * 7 + KBD_WHITE.indexOf(pc)) * W : (o * 7 + KBD_BLACK[pc]) * W + W - BW / 2; };
  for (let k = 0; k < 24; k++) {
    const pc = k % 12, isW = KBD_WHITE.includes(pc), x0 = xOf(k);
    const fill = on.has(k) ? col : isW ? '#f4f4f2' : '#1b1d22';
    const w = isW ? W : BW, h = isW ? H : BH;
    const shape = `<rect x="${x0 + 0.5}" y="0.5" width="${w - 1}" height="${h - 1}" rx="3" fill="${fill}" stroke="#555" stroke-width="1"/>`;
    const d = dot.has(k) ? `<circle cx="${x0 + w / 2}" cy="${h - (isW ? 12 : 9)}" r="${isW ? 5 : 4}" fill="none" stroke="${ncol}" stroke-width="2.5"/>` : '';
    const t = on.has(k) && isW ? `<text x="${x0 + w / 2}" y="${H - 26}" text-anchor="middle" font-size="9" font-weight="700" fill="#111">${on.get(k)}</text>` : '';
    if (isW) white += shape + d + t; else black += shape + d;
  }
  return `<svg viewBox="0 0 ${14 * W} ${H}" preserveAspectRatio="xMidYMid meet" role="img" aria-label="Keyboard: keys for the current chord">${white}${black}</svg>`;
}

// ---- 💡 light the keys on a USB keyboard with lighted keys (Casio "MIDI IN Navigate") ----
// The keyboard lights the keys of notes it receives on its navigate channels (Casio's are 4 for the
// right hand and 3 for the left). Set the keyboard's MIDI IN Navigate to "BothHand Off" so it only lights them.
const KL = { on: store.get('kbdLights', false), rch: store.get('kbdRch', 4), lch: store.get('kbdLch', 3), out: null, lit: [], access: null,
  easy: store.get('kbdEasy', false), tone: store.get('kbdEasyTone', 18), held: new Map(), lead: store.get('kbdLeadS', 0.4), litName: '' };
// In Fixed tempo and Listen each block's keys light KL.lead seconds before the block reaches the line,
// so your hand is already moving. Follow me waits for you, so there the lights show the current chord.
function klLightIndex() {
  if (!S.slots?.length) return -1;
  const timed = S.playing && (S.mode !== 'follow' || S.demo);
  if (!timed) return currentIndex();
  return Math.max(0, Math.min(S.slots.length - 1, Math.floor(fixedPos() + KL.lead * 1000 / slotMs() + 1e-6)));
}
// 1-key chords: you press the chord's root (the one lit key, in the left-hand octave) and the keyboard
// itself plays the whole chord, for as long as you hold the key. Played on its own MIDI channel.
const KL_PLAY_CH = 6;
const KL_TONES = [[18, 'Rock organ'], [16, 'Organ'], [0, 'Piano'], [4, 'Electric piano'], [48, 'Strings'], [25, 'Steel guitar']];
function klSetTone() {
  if (!KL.out) return;
  try { KL.out.send([0xB0 | (KL_PLAY_CH - 1), 0, 0]); KL.out.send([0xB0 | (KL_PLAY_CH - 1), 32, 0]); KL.out.send([0xC0 | (KL_PLAY_CH - 1), KL.tone]); KL.out.send([0xB0 | (KL_PLAY_CH - 1), 7, 110]); } catch {}
}
// ☝️ One-finger wonder on a keyboard: ANY key makes the keyboard play the chord that's due; it is scored
// as right only if you pressed that chord's root (the lit key), otherwise as a miss.
const kbOneFinger = () => typeof oneFingerOn === 'function' && oneFingerOn();
function klEasyKey(note, vel, on) {
  if (!on) {   // let go: the chord stops
    const ns = KL.held.get(note); if (!ns) return;
    KL.held.delete(note);
    if (KL.out) for (const n of ns) { try { KL.out.send([0x80 | (KL_PLAY_CH - 1), n, 0]); } catch {} }
    return;
  }
  const now = kbdChord(KL.litName || KBD.nowName); if (!now) return;
  const one = kbOneFinger(), rootKey = note % 12 === now.bass % 12;
  if (!one && (!rootKey || note >= 60)) return;             // 1-key chords: only the lit root key (below middle C) makes the chord
  if (KL.held.has(note)) return;
  const ns = now.pcs.map(pc => 60 + pc);                    // the chord from middle C up; your own key is the bass
  const t = performance.now();
  if (S.inst === 'piano' && !(KL.easy && S.instAuto && KL.out)) {     // 🎹 piano sound (1-key chords keep their own sound unless you picked Piano yourself): the key starts a piano pattern instead of a held chord
    KL.held.set(note, []);
    playPianoPattern(now.name, 'down', vel, t);
  } else {
    KL.held.set(note, ns);
    if (KL.out) for (const n of ns) { try { KL.out.send([0x90 | (KL_PLAY_CH - 1), n, Math.max(40, vel)]); } catch {} }
  }
  // what StrumAlong scores: the chord that's due if you hit its root, otherwise the major chord on the key you pressed
  const judged = rootKey ? ns : [0, 4, 7].map(i => note + i);
  judged.forEach(n => setTimeout(() => onNote(n, vel, t, -2), 0));   // -2: from a keyboard key (the sound is already taken care of)
  return true;                                              // this key is dealt with: don't count it again as a plain note
}
function klPick() {
  if (!KL.access) return null;
  const outs = [...KL.access.outputs.values()].filter(o => o.state !== 'disconnected');
  KL.auto = false;
  KL.out = outs.find(o => /casio/i.test(o.name)) || outs.find(o => !/iac|through|network/i.test(o.name)) || null;
  klStatus(); return KL.out;
}
async function klConnect() {
  if (!navigator.requestMIDIAccess) { KL.err = 'needs Chrome'; klStatus(); return; }
  try {
    KL.access ||= await navigator.requestMIDIAccess({ sysex: false });
    KL.access.addEventListener('statechange', () => { const had = KL.out; klPick(); if (KL.out && KL.out !== had) { KL.lit = []; klShow(kbdChord(KBD.nowName)); } });
    KL.err = null; klPick();
  } catch (e) { KL.err = 'MIDI blocked: allow MIDI devices for this site in Chrome'; klStatus(); }
}
// 🎹 Piano sound with "Piano plays from: The keyboard": find the keyboard by itself, no other option needed. Only
// keyboards known to have their own speaker (a MIDI controller without one would just be silent), and never the guitar.
const KL_SPEAKER = /casio|yamaha|kawai|digital (piano|keyboard)/i;
const klWanted = () => KL.on || KL.easy || S.oneFinger;   // options that connect the keyboard themselves
async function klAutoPiano() {
  if (!navigator.requestMIDIAccess) return;
  if (S.inst !== 'piano' || S.pianoOut === 'computer') { if (KL.auto && !klWanted()) KL.out = null; KL.auto = false; klStatus(); return; }
  if (!KL.out || KL.auto) {
    try {
      KL.access ||= await navigator.requestMIDIAccess({ sysex: false });
      if (!KL.autoOn) { KL.autoOn = true; KL.access.addEventListener('statechange', klAutoPiano); }   // plugged in or unplugged later
      if (S.inst !== 'piano' || S.pianoOut === 'computer') return;                                     // changed while we waited
      if (!KL.out || KL.auto) {
        const o = [...KL.access.outputs.values()].find(x => x.state !== 'disconnected' && KL_SPEAKER.test(x.name)) || null;
        if (o !== KL.out) { KL.out = o; KL.auto = !!o; klSetTone(); }
      }
    } catch {}
  }
  klStatus();
}
function klOff() {
  if (KL.out) for (const [ch, n] of KL.lit) { try { KL.out.send([0x80 | (ch - 1), n, 0]); } catch {} }
  KL.lit = [];
}
function klShow(now) {
  klOff();
  if (!KL.on || !KL.out || !now) return;
  const send = (ch, n) => { try { KL.out.send([0x90 | (ch - 1), n, 64]); KL.lit.push([ch, n]); } catch {} };
  send(KL.lch, 48 + now.bass);                         // left hand: the root, in the octave below middle C
  if (KL.easy) return;                                  // 1-key chords: only the root lights
  now.pcs.forEach(pc => send(KL.rch, 60 + pc));         // right hand: the chord, from middle C up
}
// The keyboard turns a key's light off once that key is played, so the lights are sent again
// a moment after you let go, and blink back on at every new block (like the AeroBand's frets).
function klRelight() {
  if (!KL.on || !KL.out || !KL.lit.length) return;
  for (const [ch, n] of KL.lit) { try { KL.out.send([0x90 | (ch - 1), n, 64]); } catch {} }
}
// notes the keyboard might echo back on the light channels are not your playing
function klEcho(ch, d) {
  if (!KL.on && !KL.easy && !kbOneFinger()) return false;
  if (ch === KL.rch - 1 || ch === KL.lch - 1 || ch === KL_PLAY_CH - 1 || ch === 6) return true;   // 6 = channel 7, piano patterns
  let done = false;
  if ((KL.easy || kbOneFinger()) && d) { const st = d[0] & 0xf0; if (st === 0x90 && d[2] > 0) done = !!klEasyKey(d[1], d[2], true); else if (st === 0x80 || st === 0x90) klEasyKey(d[1], 0, false); }
  clearTimeout(KL.relightT); KL.relightT = setTimeout(klRelight, 350);   // you played: light the chord again once you let go
  if (done) L.lastUsbNote = performance.now();
  return done;
}
function klStatus() {
  const el = $('kl-status'); if (!el) return;
  const lights = !KL.on ? '' : KL.err ? KL.err : KL.out ? `lighting keys on ${KL.out.name}` : 'plug in a keyboard with lighted keys (USB)';
  const piano = S.inst !== 'piano' ? '' : KL.out && S.pianoOut !== 'computer' ? `piano plays from ${KL.out.name}` : 'piano plays from the computer' + (S.pianoOut !== 'computer' ? ' (no keyboard with a speaker found on USB)' : '');
  el.textContent = [piano, lights].filter(Boolean).join(' · ');
}
window.addEventListener('pagehide', klOff);

function kbdRender(force) {
  const card = $('kbd-card'); if (!card) return;
  card.classList.toggle('hidden', !KBD.on);
  // 1-key chords and a ticked One-finger wonder need to know the chord too, with nothing to draw or light
  if (!KBD.on && !KL.on && !KL.easy && !(S.oneFinger && !isRock())) { KBD.nowName = KBD.nextName = KL.litName = ''; KL.litIdx = null; return; }
  const nowName = ($('now-chord')?.textContent || '').trim();
  const nextName = ($('next-name')?.textContent || '').trim();
  // the keys to light: the block KL.lead ahead (timed modes), lit again at every new block (the keyboard
  // clears a light once its key is played); in Free play / Natural the chord on screen
  if (KL.on || KL.easy) {
    const li = typeof currentIndex === 'function' ? klLightIndex() : -1;
    const litName = li >= 0 && S.mode !== 'free' && S.sound !== 'finger' ? S.slots[li].chord : nowName;
    if (force || li !== KL.litIdx || litName !== KL.litName) { KL.litIdx = li; KL.litName = litName; klShow(kbdChord(litName)); }
  }
  if (!force && nowName === KBD.nowName && nextName === KBD.nextName) return;
  KBD.nowName = nowName; KBD.nextName = nextName;
  const now = kbdChord(nowName), next = kbdChord(nextName);
  if (!KBD.on) return;
  $('kbd-svg').innerHTML = kbdSVG(now, next);
  $('kbd-label').innerHTML = now && KL.easy
    ? `<b style="color:${chordColor(now.name)}">${now.name}</b> &nbsp;1-key chord: press <b>${now.bassName}</b> (L)`
    : now
    ? `<b style="color:${chordColor(now.name)}">${now.name}</b> &nbsp;right hand <b>${now.notes.join(' · ')}</b> &nbsp;left hand <b>${now.bassName}</b>`
    : 'Keys for the chord show here';
  $('kbd-next').innerHTML = next && next.name !== now?.name ? `next <b style="color:${chordColor(next.name)}">${next.name}</b>: ${next.notes.join(' · ')} (dots)` : '';
}

function initKeys() {
  const box = $('kbd-on'); if (!box) return;
  box.checked = KBD.on;
  box.onchange = e => { KBD.on = e.target.checked; store.set('kbdView', KBD.on); kbdRender(true); };
  const lb = $('kl-on'), rc = $('kl-rch'), lc = $('kl-lch');
  for (let c = 1; c <= 16; c++) { rc.add(new Option(c, c)); lc.add(new Option(c, c)); }
  lb.checked = KL.on; rc.value = KL.rch; lc.value = KL.lch;
  lb.onchange = async e => { KL.on = e.target.checked; store.set('kbdLights', KL.on); if (KL.on) await klConnect(); else klOff(); klStatus(); kbdRender(true); };
  rc.onchange = e => { klOff(); KL.rch = +e.target.value; store.set('kbdRch', KL.rch); kbdRender(true); };
  lc.onchange = e => { klOff(); KL.lch = +e.target.value; store.set('kbdLch', KL.lch); kbdRender(true); };
  const ld = $('kl-lead'), ldv = $('kl-lead-v');
  const showLead = () => { ldv.textContent = KL.lead === 0 ? 'right on the line' : `${KL.lead.toFixed(1)} s ahead`; };
  ld.value = KL.lead; showLead();
  ld.oninput = e => { KL.lead = +e.target.value; store.set('kbdLeadS', KL.lead); showLead(); };
  const eb = $('kl-easy'), et = $('kl-tone');
  KL_TONES.forEach(([p, n]) => et.add(new Option(n, p)));
  eb.checked = KL.easy; et.value = KL.tone;
  eb.onchange = async e => { KL.easy = e.target.checked; store.set('kbdEasy', KL.easy); if (KL.easy && !KL.out) await klConnect(); klSetTone(); kbdRender(true); };
  et.onchange = e => { KL.tone = +e.target.value; store.set('kbdEasyTone', KL.tone); klSetTone(); };
  if (KL.on || KL.easy || S.oneFinger) klConnect().then(() => { klSetTone(); kbdRender(true); });
  $('one-finger').addEventListener('change', async e => { if (e.target.checked && !KL.out) { await klConnect(); klSetTone(); } });
  kbdRender(true);
  setInterval(kbdRender, 80);
}
// ⚙ Settings: one page for the guitar, one for the keyboard (remembered; keyboard first if you use one)
function initSetTabs() {
  const tabs = $('set-tabs'); if (!tabs) return;
  const show = t => {
    tabs.querySelectorAll('button').forEach(b => b.classList.toggle('on', b.dataset.tab === t));
    $('set-guitar').classList.toggle('hidden', t !== 'guitar'); $('set-keys').classList.toggle('hidden', t !== 'keys');
    store.set('setTab', t); if (typeof keepOnScreen === 'function') keepOnScreen($('settings-panel'));
  };
  tabs.onclick = e => { const b = e.target.closest('button'); if (b) { e.stopPropagation(); show(b.dataset.tab); sound(b.dataset.tab); } };
  // 🎹 Keyboard gives you a piano, 🎸 Guitar a guitar. Chord sound (below) can still be changed on its own afterwards.
  const sound = t => { const inst = t === 'keys' ? 'piano' : 'guitar', sel = $('inst'); if (S.inst !== inst) { sel.value = inst; sel.onchange({ target: sel }); S.instAuto = true; store.set('instAuto', true); } };
  // Chose Keyboard before the button did this, and never picked a chord sound: you wanted the piano.
  if (store.get('setTab', null) === 'keys' && store.get('tabPicked', null) === null && store.get('inst', null) === null && (KBD.on || KL.on || KL.easy)) {
    S.inst = 'piano'; S.instAuto = true; store.set('inst', 'piano'); store.set('instAuto', true); $('inst').value = 'piano'; showInst();
    window.addEventListener('pointerdown', () => loadPiano(), { once: true });   // sound may only start after a click or key
  }
  store.set('tabPicked', true);
  if (S.inst === 'piano') klAutoPiano();
  show(store.get('setTab', null) || (KBD.on || KL.on || KL.easy ? 'keys' : 'guitar'));
}
initKeys();
initSetTabs();
