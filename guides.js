// StrumAlong · 📖 Guides (add-on)
// The 📖 Guides button in the top bar lists the step-by-step guides, which live on GitHub (guides/ folder).
// Each feature's panel also gets a small "📖 Guide" link to the guide for it. Links only: nothing else changes.

const GUIDE_BASE = 'https://github.com/strumalong9779/StrumAlong/blob/main/guides/';
const GUIDES = [
  { id: 'play', file: '1-play-in-2-minutes.md', i: '⌨️', t: 'Play in 2 minutes', d: 'No instrument needed: the Space bar plays along with the record' },
  { id: 'app', file: '2-your-own-music-app.md', i: '🔊', t: 'Play along with your music app', d: 'Spotify, Apple Music or a CD instead of the video' },
  { id: 'hum', file: '3-write-a-song-by-humming.md', i: '🎵', t: 'Write a song by humming', d: 'Hum a tune, get chords, play it and sing it' },
  { id: 'rec', file: '4-make-a-record.md', i: '🎚', t: 'Make a record', d: 'Record guitar, piano and voice, mix, save an MP3' },
  { id: 'keys', file: '5-keyboard-players.md', i: '🎹', t: 'Keyboard players', d: 'A USB keyboard: lit keys, 1-key chords, piano patterns' },
  { id: 'aero', file: '6-aeroband-guitar.md', i: '🎸', t: 'AeroBand guitar owners', d: 'Connect the guitar, play with lit frets, chord reset' },
  { id: 'beat', file: '7-tap-a-beat.md', i: '🥁', t: 'Tap a beat', d: 'A desk, a book, a glass: your homemade drum kit plays with the band' },
  { id: 'kar', file: '8-karaoke-words.md', i: '🎤', t: 'Karaoke words', d: 'Let the song play once, and its words light up as they’re sung' },
];
const guideUrl = id => GUIDE_BASE + (GUIDES.find(g => g.id === id) || {}).file;
const guideLink = (id, text = '📖 Guide') =>
  `<a class="guide-link" href="${guideUrl(id)}" target="_blank" rel="noopener" title="Step-by-step guide (opens on GitHub)">${text}</a>`;

(function guidesInit() {
  const b = $('guides-btn'), p = $('guides-panel'), grp = $('guides-grp');
  if (!b || !p || !grp) return;
  p.innerHTML = '<h2>📖 Step-by-step guides</h2>' +
    GUIDES.map((g, n) => `<a class="g" href="${GUIDE_BASE + g.file}" target="_blank" rel="noopener"><span class="i">${g.i}</span><b>${n + 1}. ${g.t}</b><span>${g.d}</span></a>`).join('') +
    `<div class="g-all">Open on GitHub, in a new tab. <a href="${GUIDE_BASE}README.md" target="_blank" rel="noopener">All guides</a> · <a href="https://github.com/strumalong9779/StrumAlong/tree/main/docs" target="_blank" rel="noopener">PDF guides</a></div>`;
  b.onclick = e => { e.stopPropagation(); p.classList.toggle('hidden'); if (typeof keepOnScreen === 'function') keepOnScreen(p); };
  p.addEventListener('click', e => { if (e.target.closest('a')) p.classList.add('hidden'); });
  document.addEventListener('click', e => { if (!grp.contains(e.target)) p.classList.add('hidden'); });
  document.addEventListener('keydown', e => { if (e.key === 'Escape') p.classList.add('hidden'); });
  window.addEventListener('resize', () => typeof keepOnScreen === 'function' && keepOnScreen(p));

  // The guide for each feature, right where you use it. Links must not start or stop anything.
  const add = (el, html) => { if (!el || el.querySelector('.guide-link')) return;
    const s = document.createElement('span'); s.innerHTML = html; s.addEventListener('click', e => e.stopPropagation()); el.appendChild(s); };
  add(document.querySelector('#studio-panel .stu-small'), ' ' + guideLink('rec'));
  add(document.querySelector('#ext-box .ext-small'), ' · ' + guideLink('app'));
  add(document.querySelector('#hum-panel .hum-card > .hum-small:last-child'), ' ' + guideLink('hum'));
  add(document.querySelector('#beat-panel .beat-card > .beat-small:last-child'), ' ' + guideLink('beat'));
  add($('yt-note'), ' · ' + guideLink('play', '📖 Guide: play in 2 minutes'));
  const gtools = document.querySelector('#set-guitar .tools');
  if (gtools && !document.getElementById('aero-guide')) {
    const d = document.createElement('div'); d.id = 'aero-guide'; d.style.cssText = 'font-size:12px';
    d.innerHTML = guideLink('aero', '📖 Guide for AeroBand guitar owners');
    d.addEventListener('click', e => e.stopPropagation());
    gtools.after(d);
  }
  const keys = $('kl-status');
  if (keys && !document.getElementById('keys-guide')) {
    const d = document.createElement('div'); d.id = 'keys-guide'; d.style.cssText = 'font-size:12px';
    d.innerHTML = guideLink('keys', '📖 Guide for keyboard players');
    d.addEventListener('click', e => e.stopPropagation());
    keys.after(d);
  }
})();
