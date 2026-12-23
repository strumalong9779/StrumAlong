// StrumAlong: ✨ Auto-strum. Presses Space for you, perfectly: every strum lands on the beat, in your own chord sound
// (guitar with your strum style, or piano with your pattern), in step with the record, the words and the band.
// Use it to hear how the part should go, then press Space and you've taken over.
'use strict';

S.auto = false;
const AUTO = { tick: null, at: -1e9, ahead: 60 };   // last eighth played, when it sounded, how far ahead to schedule (ms)

function setAuto(on) {
  S.auto = !!on; AUTO.tick = null;
  const b = $('auto-btn'); b.classList.toggle('on', S.auto); b.setAttribute('aria-pressed', S.auto);
  if (on) { ensureAudio(); loadSamples(); if (S.inst === 'piano' && !pianoToKbd()) loadPiano(); }
  lastKey = ''; renderAll();
}
function toggleAuto() {
  if (S.auto && S.playing && !S.demo) { setAuto(false); return; }   // playing on: your turn
  if (S.demo) stop();
  if (S.mode !== 'fixed') document.querySelector('#mode-seg [data-mode=fixed]').click();   // it keeps time, so the song has to
  setAuto(true);
  if (!S.playing) start();
}
// Called every frame. Works on a grid of eighths, like the Easy / Medium / Full strum patterns.
function autoTick() {
  if (!S.auto || !timed() || S.demo || !S.audio || !S.slots.length) return;
  if (typeof YTV !== 'undefined' && ytSong() && !YTV.pre && !(typeof EXT !== 'undefined' && EXT.on) && YTV.ready && YTV.player.getPlayerState?.() !== 1) return;   // the record is paused
  const now = performance.now(), e8 = beatMs() / 2, sb = S.slotBeats || 1, end = (S.slots[S.slots.length - 1].beat + sb) * 2;
  const here = Math.ceil((now - 40 - S.t0) / e8);          // a strum up to 40 ms late still sounds right
  if (AUTO.tick == null || Math.abs(AUTO.tick - here) > 3) AUTO.tick = here - 1;   // just switched on, or the song jumped
  const styled = S.inst === 'piano' || S.strumStyle !== 'plain', pat = songPattern();
  for (let k = Math.max(0, AUTO.tick + 1); k < end; k++) {
    const swing = S.song.swing && k % 2 ? 1 / 6 : 0, tk = S.t0 + (k / 2 + swing) * beatMs();
    if (tk > now + AUTO.ahead) break;
    AUTO.tick = k;
    const slot = S.slots[Math.floor(k / 2 / sb + 1e-6)]; if (!slot) continue;
    const first = Math.abs(k / 2 - slot.beat) < 1e-6; if (first) slot.auto = true;
    const at = S.audio.currentTime + Math.max(0.003, (tk - now) / 1000), vel = slot.firstOfBar && first ? 90 : 80;
    if (styled) { if (first) { AUTO.at = tk; playStyled(slot.chord, 'down', vel, tk); } continue; }   // the style fills the block itself
    const ch = pat[k % pat.length];
    if (ch === 'D' || ch === 'U') { AUTO.at = tk; autoStrum(slot.chord, ch === 'D' ? 'down' : 'up', ch === 'U' ? 64 : vel, at); }
    else if (ch === 'B' || ch === 'A') { AUTO.at = tk; autoBass(slot.chord, ch === 'A', at, vel); }
  }
}
function autoStrum(chord, dir, vel, at) { strumChord(chord, dir, vel, at); }
function autoBass(chord, alt, at, vel) { playBass(chord, alt, at, vel); }

(function initAuto() {
  const b = document.createElement('button'); b.id = 'auto-btn'; b.type = 'button'; b.textContent = '✨ Auto-strum';
  b.title = 'StrumAlong strums for you, perfectly in time, so you can hear how your part goes. Press Space to take over (key: A)';
  $('listen').after(b); b.onclick = () => { b.blur(); toggleAuto(); };
  const st = document.createElement('style'); st.textContent = '#auto-btn.on{background:#5b3fd6;border-color:#8f78ff;color:#fff}'; document.head.appendChild(st);
  window.addEventListener('keydown', e => {
    if (e.code !== 'KeyA' || e.repeat || e.metaKey || e.ctrlKey || e.altKey || /^(INPUT|SELECT|TEXTAREA)$/.test(e.target.tagName) || S.mode === 'free') return;
    e.preventDefault(); toggleAuto();
  });
  // Space takes over. If this very strum was already played for you, it isn't sounded twice.
  const o = window.spaceStrum;
  window.spaceStrum = function (up) {
    if (!S.auto || !timed() || S.demo || !spaceOn()) return o(up);
    const near = Math.abs(performance.now() - AUTO.at) < 250;
    setAuto(false);
    if (!near) return o(up);
    const t = performance.now(), want = wantedChord(t);
    if (want) onStrum({ t, chord: want, dir: up ? 'up' : 'down', vel: 80, notes: voicing(want), key: 'space' });
    return true;
  };
  // the Studio keeps these strums if you record "What I play" with it on
  if (typeof stuWrapPlayer === 'function') { stuWrapPlayer('autoStrum'); stuWrapPlayer('autoBass'); }
})();
