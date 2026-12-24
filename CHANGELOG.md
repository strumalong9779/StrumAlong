# Changelog

Version numbers: MAJOR.MINOR.PATCH. Bump PATCH for fixes, MINOR for new features, MAJOR for big changes.
The app shows its version next to its name; update `APP_VERSION` in `app.js` and this file together.

## 1.32.1 — December 2026
- **▶ Start on the main page is now really the one way to play a song:** the window that shows your checked words no longer has a start button of its own, just **Done** and **↶ Undo**. Two buttons that do another job no longer look like Start: **⏺ Record my taps** (was ▶ Start and tap) and **🎚 Hear my mix** in the Studio (was ▶ / ■ Play mix).

## 1.32.0 — December 2026
- **▶ Start is the one way to start,** in every mode, always in the same place, and it turns into **■ Stop**. The new buttons next to it choose who plays: **🎸 I play**, **✨ Auto-strum** or **🎧 Just listen** (was ▶ Listen). Space does the same as Start. In Free play, Start plays the song in Fixed tempo.
- **Pasting words shows what came in:** how many words and lines, what was put right, added or removed, and your words with the new ones in green. Then it waits: **▶ Start, and sing**, **Done** or **↶ Undo**.
- **Fixed: 📋 Paste seemed to do nothing.** Chrome was waiting for its "see the clipboard" question to be answered, and StrumAlong didn't say so. Now it does, and there's a box to paste into with ⌘V (Ctrl + V), which needs no permission.
- **Fixed: 🔎 Check the words could lose a chorus** where most of its words had been misheard. It now puts in the lines your sheet repeats, in the rhythm they have elsewhere in the song.
- **Fixed: the app could come up blank right after an update,** when the browser still had the old page stored. It now refreshes itself.
- If the page you copied shows the words as a picture, StrumAlong says so, since a picture can't be copied as text. If you copy only a part of the song, only that part changes.
- 🔎 Find the words, on a song that already has karaoke words, now corrects those words too.

## 1.31.0 — December 2026
- **💾 Take your karaoke words with you.** In the 🎤 Karaoke words window, **💾 Save to a file** puts the timed words of all your songs in one file. **📂 Load from a file** brings them into another browser or computer, so a song never has to be listened to twice. Words you already have there are only replaced if you say so.

## 1.30.1 — December 2026
- **Fixed: the video froze and the song stopped.** YouTube's player sometimes gets stuck, with a black picture. StrumAlong now notices within a few seconds, loads the video again where it was, and carries on.
- If the video is black from the start, a **↻ Load it again** button appears under it.

## 1.30.0 — December 2026
- **🎤 Karaoke words, by themselves.** Click **🎤 Karaoke words**, then **👂 Listen for the words**, and let the record play once, out loud. StrumAlong hears the singing through the microphone and works out which word is sung when. From then on the words light up in time, with the chords above the words they really fall on and a countdown after long breaks.
- **Already have the words?** Load them with 🔎 Find the words, or paste them. StrumAlong keeps yours exactly and uses the listening only for the timing. That gives the best result.
- **🔎 Check the words.** Heard some wrong or made-up words? Copy a page with the song's lyrics, with or without chords, and come back. StrumAlong matches it with what it heard, puts wrong words right, drops the made-up ones and fills in repeated lines the page leaves out. The timing stays, and the song doesn't have to play again. **↶ Back to what it heard** undoes it.
- Or put a single word right yourself with **🎤 Fix the words**: the timing stays there too.
- The listening runs on your own computer, with the open-source Whisper speech model (about 210 MB, downloaded once, only if you use it). The sound is never saved or sent. It needs a browser with WebGPU, such as Chrome on a recent computer.
- **Or tap it yourself:** press Space as each line, or each word, starts. Lyrics that already carry times ([00:12.30] at the start of each line) load ready-timed.
- **◀ earlier / later ▶** move all the words a little while the song plays.
- Works for Rock Out songs, from YouTube or your own music app. Songs you added can be tapped.
- **🎄 Two Christmas songs:** Silent Night (three verses, a gentle waltz) and Jingle Bells, with words, chords and melody. Both are in the public domain.
- **📖 Guide 8, Karaoke words**, step by step, in the Guides button and in the new windows.
- **Fixed:** on a first visit, before picking a song from the menu, 🔎 Find the words did nothing.

## 1.29.0 — December 2026
- **✨ Auto-strum: hear it played perfectly.** Press **✨ Auto-strum** (or **A**) and StrumAlong strums for you, right on the beat, in the chord sound and strum style you picked, along with the record and the words. Works on every song. Turn **Video** down to hear just your chords.
- **Take over any time:** press **Space** and you're playing. Press **A** to hand it back.
- **Fixed:** in Fixed tempo, Stop and then Start kept the marks from the last try, so the new one wasn't scored properly.

## 1.28.0 — December 2026
- **🔎 Find the words, the easy way.** Under a Rock Out video, click **🔎 Find the words (and chords)**: a search opens in a new tab with the song and artist filled in. Copy the page you like (select all, copy; StrumAlong picks the sheet out of the menus and adverts), come back, and the words load by themselves, in time with the record.
- **Words only.** Keep StrumAlong's own chords and take just the words, or use the sheet's chords too. Switch any time with the button under the video.
- **🔎 Find a song's chords…** in the song menu does the same for any song and adds it to your songs.
- It checks what you copied: a page without chords, or one that looks like a different song, is turned down with a reason.
- StrumAlong doesn't fetch sheets from any website, and what you copy stays in your browser.

## 1.27.4 — December 2026
- **A real count-in for Rock Out.** Every Rock Out song now starts with a full bar of 1-2-3-4, with clicks and big numbers, and then the record joins on its own beat. Before, the lead-in was whatever the video had before its first chord, and some records (Let It Be) have none, so the song just started. The clicks don't depend on the Video slider, so you get them with the record turned down too.
- **Restart** now stops the video as well.
- A first strum that's a touch early counts, instead of being ignored as part of the count-in (Fixed tempo, all songs).

## 1.27.3 — December 2026
- **⌨️ Space strums on every song.** The folk songs, songs you add and songs you hum now work like the Rock Out songs: Space starts the song, then Space strums the chord that's due (Shift+Space = up) and **Esc stops**. No setting to turn on. (Before, Space only strummed on a folk song with One-finger wonder ticked; otherwise it stopped the song.) Works with Sound = Computer or Silent.
- **☝️ One-finger wonder** is now only about real instruments: with it off, a guitar still sounds the fret you hold, so learners hear their mistakes.
- **⚙ Settings: the 🎹 Keyboard button switches the chord sound to Piano, and 🎸 Guitar switches it back.** Before, they only changed which settings you saw. Chord sound can still be changed on its own.
- **🎹 The piano finds your keyboard by itself.** With the Piano sound, a USB keyboard with its own speaker (Casio, Yamaha, Kawai) plays it straight away. Before, that needed the key lights, 1-key chords or One-finger wonder turned on. ⚙ Settings → 🎹 Keyboard now says where the piano plays from.
- **Fixed: 🎹 1-key chords, and One-finger wonder on a keyboard,** did nothing unless Keyboard view or the key lights were also on, and one key press could start the chord twice.
- User Guide and Technical Guide (PDF) brought up to date.
- **Documentation refresh (after the release, no change to the app):** all four PDF guides rebuilt with new pictures, now covering Tap a beat, the 📖 Guides button and the Video slider; the first-time steps for the downloaded copy on a Mac corrected (System Settings → Privacy & Security → Open Anyway); new pictures in the step-by-step guides.

## 1.27.2 — December 2026
- **Fixed: the lane froze for up to a second in Rock Out.** In songs recorded without a click (Let It Be, Against the Wind, and Listener songs with a beat map), every small change in the record's tempo moved the lane to the wrong place, more so later in the song; it then stood still until the record caught up. The lane now stays with the record, and strums are graded against the right moment.
- **Lighter on slower computers:** with browser zoom or a scaled display, the lane was rebuilt from scratch on every frame. Now only when its size changes.

## 1.27.1 — December 2026
- **🔉 Video volume in Rock Out.** A new **Video** slider next to Vol sets how loud the record is, while it plays: loud at first to learn the song, then down so you hear your own chords. **↑ and ↓** do the same from the keyboard. It's remembered, and it follows YouTube's own volume and mute buttons. (Not shown with 🔊 Another app: use that app's volume.)
- After you drag any slider in the top bar, Space strums again straight away (before, the slider kept the keyboard until you clicked somewhere else).

## 1.27.0 — December 2026
- **🥁 Tap a beat (experimental).** A homemade drum kit becomes the band's drums. In the song menu (or ⚙ Settings → Band, or the 🎚 Studio): **🥁 Tap a beat…**.
  - **Teach your sounds:** tap your kick, snare and hi-hat sounds 4 times each (a fist on the desk, a pen on a book, a fingernail on a glass…). StrumAlong learns what each one sounds like, and says so if two are too alike. Optional: untaught, it sorts your sounds itself (lowest = kick, brightest = hi-hat), and if they all sound the same it goes by where they fall (kick on 1 and 3, snare on 2 and 4).
  - **Tap your beat:** 1 or 2 bars, 4/4 or 3/4, 60–160 BPM, after a one-bar count-in (keep the click going if you wear headphones). Hits are timed to the sample by an onset detector running next to the audio, the delay of your speakers and microphone is measured from the count-in, and if you're always a little early or late that's taken out before your hits snap to sixteenth notes. Loud and soft hits are kept apart.
  - **Fix it on the grid** (click: hit → soft → off) and **▶ Hear it** on a real drum kit.
  - **✨ Make it cool:** your kick and snare become the heart of a full 4-bar groove: Drive (steady eighth hats, an open hat, a pickup kick), Funk (sixteenth hats, ghost notes, a syncopated kick), Big room (four on the floor, claps, open off-beat hats) or Shuffle (swung). A fill every 4 bars (snare or toms) and a crash on the 1, played with a human touch. 🎲 for another flavor.
  - **💾 Use as the band's beat:** ⚙ Settings → Band → 🥁 My beat. The band plays your beat under any song in Listen and Fixed tempo, and the bass follows your kick drum. (A 4/4 beat under a 3/4 song, or the other way round, lets the folk band play instead.)
  - **No microphone?** F, J and K are kick, snare and hi-hat.
  - New drum sounds for the cool version (open hi-hat, crash, clap, three toms), made in the browser like the band's own.
  - The microphone is analysed live and never recorded (see PRIVACY.md).
- **📖 Guide 7: Tap a beat**, in the Guides list.

## 1.26.1 — December 2026
- **📖 Guide 6: AeroBand guitar owners.** Connect the guitar, play your first song with the frets lighting the way, level up (strum styles, the band, One-finger wonder, Rock Out, the Studio) and do a chord reset when you're done. It's in the **📖 Guides** list, and ⚙ Settings → 🎸 Guitar links to it.

## 1.26.0 — December 2026
- **📖 Guides.** Five step-by-step guides in `guides/` on GitHub, each one job with numbered steps and screenshots: Play in 2 minutes (Space bar), Play along with your music app (Listen & lock), Write a song by humming, Make a record (Studio), Keyboard players.
- A **📖 Guides** button in the top bar lists them (they open on GitHub in a new tab), and the Studio, Listen & lock, Hum a song, Rock Out and ⚙ Settings → 🎹 Keyboard each have a **📖 Guide** link to theirs. Links only: nothing else changes.

## 1.25.0 — December 2026
- **🎵 Hum a song (experimental).** In the song menu, **🎵 Hum a song…**. Pick a tempo, 4, 8 or 16 bars and 4/4 or 3/4, press **⏺ Hum**, and hum any tune after a one-bar count-in. StrumAlong tracks your pitch, leaves out how sharp or flat you hum overall, splits repeated notes ("da-da"), snaps the notes to the beat and finds the key. Clearly sung notes stay exactly as sung; only notes between two pitches are nudged into the key.
- **Chords under your tune:** one per bar (or two), chosen to fit the melody and to move naturally, starting and ending at home. Folk-style borrowed chords (a C or a Dm in D major) are used when the tune asks for them. Click any chord to change it (best fits first), 🎲 **Other chords** for a fresh progression, or pick the **Key** yourself.
- **▶ Hear it**, then **💾 Save as a song**: it becomes a normal song with your melody, so you can play along, sing it with the 🎙 singing corrector, add words with 📋 Add a chord sheet, record it in the 🎚 Studio and save an MP3. Optionally your humming is kept as a 🎤 Studio track.
- Terms of use: a tune you make up is yours; someone else's tune stays theirs.

## 1.24.0 — December 2026
- **🎚 Studio: record your own tracks and mix them.** A **🎚 Studio** button next to Start. **＋ 🎸🎹 What I play** records the notes StrumAlong plays for you (guitar or 🎹 piano, with your strum style or piano pattern, from the Space bar, the AeroBand, the microphone or a USB keyboard) and the keys you press on a USB keyboard. **＋ 🎤 Voice / mic** records the microphone, in tune if the 🎙 singing corrector is on. Recording starts after the one-bar count-in, and your other tracks play along while you record the next one: everything lines up on the song's clock by itself.
- **Mixer:** a volume, mute and solo for each track, a name, ⏺ re-record (↶ brings the last take back), 🗑 delete, and a timing slider for voice tracks in case a microphone or Bluetooth headphones add a delay. **▶ / ■ Play mix** plays the song with your tracks.
- **Save the mix as MP3** (192 kbps) **or WAV.** The file starts on your first note and ends after your last: no count-in, no silence.
- Guitar and piano tracks are saved as notes on the beat, so they follow the Tempo slider. Tracks are kept per song in this browser only; nothing is uploaded, and the original record (YouTube or another app) is never recorded.
- Terms of use: a line on your recordings (yours; covers of other people's songs need their permission to share publicly).
- MP3 encoding by LAME (lamejs, LGPL-3.0), shipped unmodified as a separate file, loaded only when you save an MP3.

## 1.23.0 — December 2026
- **👂 Listen & lock (experimental): play a Rock Out song from any app.** Under the video, **Music from → 🔊 Another app**. Click **👂 Listen & lock**, then press play in Spotify, Apple Music, a CD player or a record player (out loud, so the computer's microphone hears it). StrumAlong locks on the first sound, fine-tunes within a few seconds, and keeps the lane in step for the whole song by matching what it hears against the song's chord map. Already playing? It finds the spot mid-song. Pause, and the lane waits; skip, and it finds the new spot. Songs repeat their chords, so if it can't tell verse 1 from verse 3 it offers the spots to click. **T** = tap on the first beat (no mic), **← →** = nudge 50 ms, **L** = lock again. Words, grading, band, piano and the singing corrector all work as with the video. No ads, no YouTube needed.
- **Only listens, never records.** StrumAlong never connects to the other app or its account and never touches its audio; the microphone sound is analysed live and thrown away.
- **Terms of use** added: use legitimate music sources only, within your music service's terms.

## 1.22.0 — December 2026
- **🎹 Piano sound.** ⚙ Settings → For every instrument → **Chord sound**: 🎸 Guitar (as before) or 🎹 Piano. Works however you play: Space bar, guitar, USB keyboard or microphone. Listen plays the song on the piano too.
- **🎹 Piano patterns** (the keyboard player's version of strum styles, known as comping): press once and the piano fills the block. **Block chords**, **Rock pulse** (chord on every eighth, bass on the beat), **Oom-pah** (bass, chord, bass, chord; a waltz in 3/4), **Ballad** (held bass, chord on the beat, its notes rolling in eighths), **Alberti** (low, high, middle, high) and **Arpeggio** (up and back). Press harder, play louder. **Shift+Space** (or an up-strum) ends the block with a fill: the bass walks into the next chord.
- **On a USB keyboard** (Casio LK-S250 tested): with the piano sound, your one-finger or 1-key chord key starts the pattern, and it plays from **the keyboard's own speaker** (MIDI channel 7, piano tone). ⚙ Settings → 🎹 Keyboard → **Piano plays from** → The computer, if you'd rather. The Space bar plays through the keyboard too when it's connected.
- Guitar sound and strum styles are unchanged.

## 1.21.1 — December 2026
- **🎸 Make music from the go.** A first-time visitor opens on **Let It Be** in Rock Out, with ☝️ One-finger wonder on: press **Space** to start, then **Space** to strum along with the record. No instrument, no setup.
- **Rock Out songs start in Fixed tempo** (the record sets the pace; Follow me can't make a record wait). Going back to an ordinary song puts back the mode you had. You can still pick another mode yourself.
- **Rock Out songs have their own ☝️ One-finger wonder switch, on by default.** Turning it off on a Rock Out song doesn't change it for the other songs, and the other way round.
- **The big chord card says what to press** when One-finger wonder is on.
- **Fixed: the lane could scroll backwards** in Rock Out on 120 Hz screens while the video was paused or buffering. The lane now never moves backwards: if the video falls behind, the lane waits for it (only dragging the video's time bar back moves it back).
- **Fixed: after clicking the video, Space paused the video** instead of strumming. StrumAlong now takes the keyboard back straight away; YouTube's own buttons still work.

## 1.21.0 — December 2026
- **⌨️ No guitar, no keyboard, no problem.** With ☝️ One-finger wonder on (Computer sound or Silent), press **Space** while a song plays and the computer strums the chord that's due; **Shift+Space** is an up strum. You're graded on timing (on time / early / late in Fixed tempo), and in Follow me each press moves the song on. **Esc** stops the song. Space still starts the song, and with One-finger wonder off it's Play/Stop exactly as before. A hint under the sound buttons reminds you.

## 1.20.0 — December 2026
- **☝️ One-finger wonder works on a USB keyboard too.** Any key makes the keyboard play the chord that's due (in the 1-key chords sound); it counts as right only if you pressed that chord's root, the lit key. With the guitar, whichever fret you hold, the computer plays the chord that's due and your fret is graded. Either way it always sounds right while you learn, and in Follow me the song keeps moving. The switch is now under ⚙ Settings → For every instrument.

## 1.19.0 — December 2026
- **Two rock strum styles** (⚙ Settings → Guitar → Strum style, Computer sound): **Rock 8ths**, a power chord (root, fifth, octave) chugging on every eighth note with the beat accented, and **Pop-rock**, the classic down, down-up, up-down-up strum. They fill out the bar on rock songs; an up-strum still walks the bass into the next chord.
- **Cleaner controls.** The top bar is now three tidy rows: playing (song, Start, mode, Tempo); 🔊 Sound (where the sound comes from and all the loudness sliders together) with ⚙ Settings; and Connect (guitar, Any instrument, Singing corrector, each with its status).
- **⚙ Settings has a 🎸 Guitar page and a 🎹 Keyboard page**, plus a "For every instrument" section. It remembers your page (and opens on Keyboard if you use one), and it scrolls instead of running off the screen.

## 1.18.1 — December 2026
- **☝️ One-finger wonder now teaches as it plays.** Every strum *sounds* like the right chord (from your chord sheet, if you added one), whichever fret you hold, but the frets light exactly as usual and each strum is still *graded* on the fret you held. So it always sounds good while you practise getting to the right fret. In Follow me the song keeps moving and a wrong fret counts as a miss. (Replaces the 1.18.0 "hold fret 1" version.)

## 1.18.0 — December 2026
- **☝️ One-finger wonder** (⚙ Settings, off by default). Party mode for the guitar: hold **fret 1** and strum, and the computer plays whatever chord the song needs at that moment (from your chord sheet, if you added one). Fret 1 lights in the colour of the chord that's due, and the chord card shows fret 1. Your timing is still scored. Works with Computer sound and Silent, in Follow me, Fixed tempo and Listen; other frets still play their own chords.

## 1.17.1 — November 2026
- **Key lights run ahead.** In Fixed tempo and Listen the keyboard's keys now light a moment *before* each block reaches the line (0.4 s by default; ⚙ Settings → **Light ahead**, 0–1 s), so your hand is already moving when it's time to play. Scoring is unchanged. Follow me still shows the current chord, since it waits for you.

## 1.17.0 — November 2026
- **🎹 1-key chords** (⚙ Settings, for a USB keyboard). The keyboard lights just the chord's root, in the left-hand octave below middle C; press it and the keyboard itself plays the whole chord, from middle C up, for as long as you hold the key (sound: rock organ, organ, piano, electric piano, strings or steel guitar). StrumAlong scores it as the full chord. Bm still means pressing B, so your hand learns the real positions. Sent on MIDI channel 6; full three-key chords are unchanged when it's off.

## 1.16.1 — November 2026
- Fix: the keyboard's key lights now come back for every block (a short blink marks each new one) and right after you play, instead of only when the chord changes. The Casio turns a key's light off once it has been played.

## 1.16.0 — November 2026
- **💡 Light the keyboard's keys.** With a lighted-key keyboard on USB (such as a Casio LK-S250), tick **💡 Light the keyboard's keys** in ⚙ Settings: the keys of the chord to play now light up on the keyboard itself (right hand: the chord from middle C up; left hand: its root, the octave below). Uses the keyboard's *MIDI IN Navigate* channels (Casio: right 4, left 3, changeable); on the Casio set FUNCTION → **MIDIInNavigate → BothHand Off** so the keys only light. Notes the keyboard echoes on those channels are ignored, so they can't count as your playing.

## 1.15.0 — November 2026
- **🎹 Keyboard view** (⚙ Settings → 🎹 Keyboard view, off by default). A two-octave keyboard next to the chord cards: the keys for the chord to play now are filled in the chord's colour (right hand: the chord's three notes; left hand: its root, or the bass note of a slash chord like Bb/D), and the next chord's keys are marked with dots. The note names are written above it. Works in every mode and in the Rock Out layout. Your choice is remembered.

## 1.14.1 — November 2026
- Fix: the ⚙ Settings and 🎙 Singing corrector panels no longer hang off the edge of the window when the top bar wraps onto two rows.

## 1.14.0 — November 2026
- **🎙 Singing corrector (experimental).** Sing into the microphone and hear yourself in your headphones, moved onto the notes of the key you set. Finds your pitch with YIN (de Cheveigné and Kawahara, 2002) and moves it with pitch-synchronous overlap-add (Moulines and Charpentier, 1990); about 30 ms of delay in StrumAlong plus your computer's own.
- **You set the key; it never changes by itself.** The card shows the key the song's chords suggest (**Use it**), and a heads-up before the song changes key (“Coming up: F major · ▲ 3”). Change key with ▲▼, `[` `]`, Page Up / Page Down, a USB foot pedal (**Learn my pedal**), or a 👍 / 👎 to the camera (MediaPipe Gesture Recognizer; off by default, the picture stays on your computer). Each song remembers the key you picked.
- **Strength** (gentle to hard) and **Voice volume** sliders. **Wired headphones only:** on the computer's speakers the voice stays off so it can't howl (there's a button to play it anyway); Bluetooth gets a warning about the delay.
- Rock Out's video now sizes itself to the space left on the screen, so the chord strip always stays in view.
- Nothing is recorded, saved or sent.

## 1.13.1 — November 2026
- **Rock Out fits on one screen.** For Rock Out songs only: a slim chord bar on top, the video and the words side by side (the line before, the current line big, and the next two), and the chord strip full width below. The fret list, guitar setup and your pace move into a drawer: **🎸 Frets & setup** at the top opens it. The other songs look exactly as before.
- Fix: a chord sheet's B♭, E♭ and A♭ no longer come out as A#, D# and G# ("Not on any fret: A#"). The frets also match a chord spelled either way.

## 1.13.0 — November 2026
- **📋 Words for Rock Out songs.** Under the video, **Add a chord sheet** and paste one you have (chords above the words, or ChordPro). StrumAlong lines the sheet's chords up, in order, with the chords the Listener heard in the record, so the words land in time and show under the chords. Where the sheet and the Listener disagree, the sheet's chords win; where the sheet has nothing (an intro, a solo), the record's chords stay. A sheet written in another key is moved to match the record automatically.
- Your version is a separate entry in the song menu, **“<title> (with my sheet)”**; the original song is never changed. Change the sheet and it is lined up again; remove it (or delete it in ✏️ Manage songs) and the original is still there. The timing never changes. The sheet stays in this browser (localStorage); it is never uploaded and never written into a song file.

## 1.12.1 — November 2026
- Docs only: the README credits and the Technical Guide's new **Published methods** section name the published research StrumAlong's audio analysis follows (Scheirer 1998, Ellis 2007, Klapuri 2003).

## 1.12.0 — November 2026
- **The Listener finds the beat by itself.** When it has heard a song, it works out the tempo from the recording (where the sound jumps, then the steady tick that fits those jumps best) and places every beat. Steady records get one tempo; records that speed up and slow down get a beat-by-beat timing map, so the chart follows the band. **×2** and **÷2** fix a tempo heard at half or double speed. Tapping is still there and, if you tap, your taps win.
- It analyses the artist's recording once, to build the song file; nothing listens to or scores the player.

## 1.11.0 — November 2026
- **Three more 🎸 Rock Out songs:** **Let It Be** (The Beatles), **Against the Wind** (Bob Seger & The Silver Bullet Band) and **You Belong With Me** (Taylor Swift). Each plays the artist's own YouTube upload; Against the Wind uses Bob Seger's official lyric video, so the words are on screen in the artist's own video. As always, StrumAlong ships only chord names and their timing.
- **Rock Out follows records that speed up and slow down.** A Rock Out song can now carry a beat-by-beat timing map, so the chords stay with bands that played without a click track (Let It Be drifts from about 72 to 68 BPM). Add-on only: songs without a map work exactly as before.
- **Code Monkey removed** from the built-in songs.
- README: new section, **Rock Out: rights and permissions, in plain English**.

## 1.10.1 — November 2026
- Words only: StrumAlong now introduces itself as a free play-along app for **anyone learning guitar or keyboard**, and for players who want to practise along with the music they love: made for the AeroBand guitar (all of its AeroBand features stay), now for any guitar, keyboard or ukulele. README, page title, and all four guides updated, plus why it exists: a project to help more people make music, for the good of all.

## 1.10.0 — November 2026
- **🎤 Any instrument (experimental): StrumAlong is now for everyone.** A new button next to 💡 Connect. Turn it on, play a regular guitar, keyboard, ukulele or piano near the computer, and StrumAlong hears the chord you play through the microphone. Each new strum or key press counts like a strum on the AeroBand, so Follow me, Fixed tempo and Free play all work. It finds the notes sounding (removing each note's overtones, so a guitar's open C isn't mistaken for Em) and judges the chord about a quarter-second after you play. A live level bar shows what it hears.
- While it's on, the computer's own strum is silent (your instrument makes the sound); your Sound choice comes back when you turn it off, and is never overwritten. Nothing else changes: with it off, StrumAlong works exactly as before.
- Nothing is recorded: the sound is analysed live and thrown away (see PRIVACY.md).

## 1.9.3 — November 2026
- **Privacy & Terms:** new `PRIVACY.md` (what StrumAlong keeps, what YouTube and other services see), linked from the README.
- Rock Out songs and the Listener now say that they use YouTube's player, with links to the YouTube Terms of Service and the privacy page, as YouTube's developer policies ask.

## 1.9.2 — November 2026
- The play-along-with-the-record feature is now simply called **🎸 Rock Out**. It works the same way: it plays the artist's official video on YouTube, through YouTube's standard player, and StrumAlong adds the chords. Song menu: 🎧 Make a Rock Out song….

## 1.9.1 — November 2026
- **Listener: fix any chord.** Clicking a chord in the chart now opens a picker: the song's chords first, then every major and minor chord, so you can put in a chord the Listener missed altogether.
- **Listener: better at telling twin chords apart.** A chord is no longer dropped as a "ghost" when its own root is clearly in the bass (e.g. C over a C bass is kept even though it shares two notes with Em).
- The tempo readout is rounded when a Rock Out song is slowed down (it could show 90.07499… BPM).

## 1.9.0 — November 2026
- **🎧 StrumAlong Listener:** make your own Rock Out songs. It plays the official video, listens through the microphone (nothing is recorded: it keeps a 12-number pitch summary every 0.1 s and only chord names and times end up in the song), you tap the beat for 15 seconds, and it works out the chart: the song's main chords (up to 7, near-twin "ghost" chords like Am-for-C are dropped), two per bar, lined up with the record. Click a chord to fix it; ➕ Add to StrumAlong puts it straight into your song list, 💾 Save song file makes a file to share. Open it from the song menu (🎧 Make a Rock Out song…) or at `listener/`.
- **New song: Sweet Home Alabama** (Lynyrd Skynyrd), with the official audio: D – C – G on frets 1–3.
- Rock Out songs always put the song's own chords on the frets (whatever the Fret layout setting), since the record decides the chords.
- Song files added with 📂 Add song… (.json, e.g. a shared Rock Out song) now stay in your song list.
- New guide: `docs/StrumAlong-Rock-Out-Guide.pdf`.

## 1.8.0 — November 2026
- **🎸 Rock Out:** songs can now play along with an official YouTube video. The video is the music; the song clock follows the video's own time, so the lit frets and chord chart stay in sync, and the Tempo slider sets the video's speed (YouTube's 0.75× / 0.5× steps).
- **New song: Summer of '69** (Bryan Adams), with the official video. Seven chords: D, A, Bm, G and the bridge's F, B♭, C.
- Song files can carry `"youtube": {"id", "start"}`; `start` is where beat 0 of the chord chart falls in the video.
- With a video song the computer doesn't strum or play the band over the record. Follow me isn't available yet for video songs (use ▶ Listen or Fixed tempo).

## 1.7.0 — November 2026
- **New song: Code Monkey** by Jonathan Coulton (Creative Commons BY-NC 3.0), with the Rock band. It's a song you sing yourself: words on screen, no AI singer. Four easy chords (C, F, G, Am).
- Built-in songs can now be plain chord sheets (`.txt`): list them in `songs/index.json` as `{"sheet": "file.txt", "title", "band", "credit", ...}`.
- A song's credit line now shows under the words.

## 1.6.0 — November 2026
- **Jam with the band:** drums and bass now play along behind the guitar, so the chords don't sound empty. Pick the style in ⚙ Settings → **Band**: Song style (each song picks its own), Folk (brushes), Country (train beat), Rock or Off. The new **Band** slider sets drums and bass against the guitar.
- The band plays in Listen and Fixed tempo and follows the Tempo slider; the bass follows the chords and walks into the next one. In Follow me (no clock) each good strum gets a bass note and a drum hit instead.
- Drums are made in the browser; the bass is the FluidR3 acoustic bass (same free sound set as the guitar).

## 1.5.0 — November 2026
- **Every built-in song is now sung:** Oh My Darling, Clementine; Oh! Susanna; Yankee Doodle and I've Been Working on the Railroad join Kumbaya (same free AI singer, TIGER DS, made with OpenUtau). Tick **Vocals** in Settings and press Listen or Fixed tempo.
- I've Been Working on the Railroad now has its melody (the traditional tune, all the way through Dinah, the kitchen and fee-fi), so Melody mode plays it too. Its Dinah and kitchen lines are regrouped so the words show when they are sung.

## 1.4.0 — November 2026
- **Hear it sung:** Kumbaya now has a sung vocal (TIGER DS, a free AI singer, made with OpenUtau). Tick **Vocals** in Settings: the singer sings along in Listen and Fixed tempo, follows the Tempo slider without changing pitch, and jumps to the verse you pick. It replaces the Melody tune while it sings; it stays off in Follow me.
- New **Voice** slider (next to Vol, on songs with a singer) to balance the singer against the guitar.
- The Tempo slider now goes up to 150% of a song's normal speed.
- Kumbaya's normal speed is now 120 BPM (it was 88, which felt slow).

## 1.3.1 — November 2026
- The hosted site now keeps an anonymous visit count with GoatCounter (no cookies, nothing personal), so we can tell whether anyone uses it. Copies run from your own computer are not counted.

## 1.3.0 — November 2026
- New **Strum style** (Settings, for Computer sound): you strum once per block and the computer plays a pattern: Plain strum, Boom-chuck, Fingerpick or Arpeggio. It keeps to the song's tempo in Fixed tempo and to your own pace in Follow me; strumming harder plays louder.
- Guides now say plainly: iPhone and iPad can't work (any browser); Android is untested.
- Up-strum trick: strum up instead of down and the pattern ends with a bass walk into the next chord (e.g. G, A, B into C).

## 1.2.3 — November 2026
- Chord chart arrows now match what you play: in Follow me each block shows the one strum it waits for, and Easy is one down-strum per block (it follows Strums per bar). Found in a first-time-user test.

## 1.2.2 — November 2026
- Sound now follows your computer's output choice (speakers, headphones, AirPods). Only if the computer switches its output to the guitar does StrumAlong send its sound to the built-in speakers instead. Previously headphones were ignored.

## 1.2.1 — November 2026
- Chord reset made reliable: sends the factory layout twice and waits 2 seconds before disconnecting, so the guitar saves it (verified on a real guitar through a power cycle)

## 1.2.0 — November 2026
- New **↺ Chord reset & disconnect** (Settings, or click **💡 Connected**): puts back the factory chords (C Dm Em F G Am Bdim), Easy Chord on and the guitar's own light colours, then disconnects. Needed because the song's chord layout stays on the guitar after it is switched off.

## 1.1.2 — November 2026
- Project moved to its permanent home: https://github.com/strumalong9779/StrumAlong (web app: https://strumalong9779.github.io/StrumAlong/)

## 1.1.1 — November 2026
- New users now hear the clean strum from the computer straight away (Sound starts on **Computer** instead of Guitar)
- README and guides now include the real web link

## 1.1.0 — November 2026
First public release.
- Follow me, Fixed tempo and Free play modes; Listen, Backing, Melody and Click
- Sound: Computer (perfect strum), Natural, Guitar and Silent
- Connects to the guitar over Bluetooth: Classic mode, fret lights, per-song Easy Chord layout (Song chords or Full key)
- Strum direction and scoring; strum patterns Easy / Medium / Full
- Add songs from chord sheets, ChordPro or lyrics; rename and delete songs
- Five built-in public-domain songs
- Quick Start, User Guide and Technical Guide (docs/)

## 1.0.0 — November 2026 (private)
The first working version, built for the author's own guitar: Follow me play-along for Kumbaya, chord recognition
from the guitar's MIDI, fret lights over Bluetooth, and an on-screen chord chart. Debugged and extended into 1.1.0.
