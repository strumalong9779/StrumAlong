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
  if (now) { on.set(now.bass, 'L'); now.pcs.forEach(pc => on.set(12 + pc, 'R')); }
  if (next) { dot.set(next.bass, 1); next.pcs.forEach(pc => dot.set(12 + pc, 1)); }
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

function kbdRender(force) {
  const card = $('kbd-card'); if (!card) return;
  card.classList.toggle('hidden', !KBD.on);
  if (!KBD.on) return;
  const nowName = ($('now-chord')?.textContent || '').trim();
  const nextName = ($('next-name')?.textContent || '').trim();
  if (!force && nowName === KBD.nowName && nextName === KBD.nextName) return;
  KBD.nowName = nowName; KBD.nextName = nextName;
  const now = kbdChord(nowName), next = kbdChord(nextName);
  $('kbd-svg').innerHTML = kbdSVG(now, next);
  $('kbd-label').innerHTML = now
    ? `<b style="color:${chordColor(now.name)}">${now.name}</b> &nbsp;right hand <b>${now.notes.join(' · ')}</b> &nbsp;left hand <b>${now.bassName}</b>`
    : 'Keys for the chord show here';
  $('kbd-next').innerHTML = next && next.name !== now?.name ? `next <b style="color:${chordColor(next.name)}">${next.name}</b>: ${next.notes.join(' · ')} (dots)` : '';
}

function initKeys() {
  const box = $('kbd-on'); if (!box) return;
  box.checked = KBD.on;
  box.onchange = e => { KBD.on = e.target.checked; store.set('kbdView', KBD.on); kbdRender(true); };
  kbdRender(true);
  setInterval(kbdRender, 80);
}
initKeys();
