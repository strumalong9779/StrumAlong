# StrumAlong: Privacy & Terms

*Last updated: December 2026*

StrumAlong is a free, open-source play-along app that runs in your web browser. It has no accounts, no sign-in and no server of its own.

## YouTube

**Rock Out** songs and the **StrumAlong Listener** use **YouTube API Services** (YouTube's standard embedded video player). When you play a Rock Out song, the video comes straight from YouTube and YouTube handles it, including any ads, cookies and data it collects. StrumAlong never sees your YouTube account.

- By using Rock Out or the Listener you agree to be bound by the **[YouTube Terms of Service](https://www.youtube.com/t/terms)**.
- YouTube's handling of your data is covered by the **[Google Privacy Policy](https://policies.google.com/privacy)**.

## What StrumAlong itself keeps

- **Your settings and songs** (volume, tempo, the song you picked, songs you added or made with the Listener, chord sheets you paste into Rock Out) are saved in your own browser (local storage). They never leave your computer, and clearing your browser data deletes them.
- **🔎 Find a chord sheet:** the search opens in a new tab at Google, with the song's name, only when you click Search. Google handles that search like any other. Each time you come back while it's waiting, StrumAlong looks at the clipboard to pick up the sheet you copied: **only while that window is open and after you pressed Search or Paste**, and only if Chrome has your permission. Anything that isn't a chord sheet is ignored and not kept. The sheet, and the karaoke words and their timing, are saved in this browser only.
- **👂 Listen for the words:** the microphone is on only while the song plays for it. A speech model running **on your own computer** works out the words and when they're sung. The sound is held in memory until that's done and then thrown away: **no audio is saved or sent anywhere.** The words are saved in this browser only, unless you save them to a file yourself (💾 Save to a file), which goes to your Downloads folder.
- **The microphone (the Listener and 🎤 Any instrument):** the sound is analysed live to work out chords. **No audio is ever recorded, saved or sent anywhere.** The Listener keeps only a pitch summary in memory, and a finished song holds only chord names and times; Any instrument keeps only the last few seconds of pitch strengths, to judge the chord you just played. The microphone is used only while the Listener is listening or Any instrument is switched on, and stops when you stop it.
- **🎵 Hum a song:** the microphone is on only while you hum (the click is playing). Your pitch is worked out live; your humming is kept only if you tick "keep my humming as a Studio track", and then only in this browser, like any Studio track.
- **🥁 Tap a beat:** the microphone is on only while you teach it your sounds or tap a beat. Each tap is analysed live (when it happened and what it sounds like) and the sound is thrown away: **no audio is recorded, saved or sent.** Your beat (hits on a grid) and the sound summary of your kit are saved in this browser only.
- **🎚 Studio recordings:** the Studio records only while you press ⏺ on a track, and keeps what it recorded (your notes, and your voice from the microphone) **in this browser only** (IndexedDB), until you delete the track. Nothing is uploaded. A mix you save goes to your Downloads folder like any download.
- **👂 Listen & lock (music from another app):** while it's on, the microphone hears the music you're playing in another app and StrumAlong works out where you are in the song. **No audio is ever recorded, saved or sent anywhere**: it keeps only the last few seconds of note strengths in memory, and the microphone stops when you click Stop listening. StrumAlong never connects to your music app or its account. Your choice of 🔊 Another app is saved in your browser.
- **🎙 The singing corrector:** your voice goes in through the microphone and straight back out to your headphones, a few hundredths of a second later. **It is never recorded, saved or sent anywhere**, unless you record a 🎤 track in the 🎚 Studio (then it's kept in your browser, see above). The key you pick and your strength, volume and pedal settings are saved in your browser.
- **The camera (only if you turn on 👍 / 👎 in the singing corrector):** the picture is read on your own computer to spot a thumbs up or down, and is never recorded, saved or sent anywhere. It stops when you untick the box or turn the corrector off.
- **The guitar:** StrumAlong talks to your AeroBand guitar over Bluetooth on your own computer. Nothing about it is sent anywhere.

## What other services see

- **Visit counter:** the hosted site counts visits with [GoatCounter](https://www.goatcounter.com/help/privacy), which uses no cookies and keeps no personal data (page, referring site, browser type, screen size and country; IP addresses are not stored).
- **Guitar sounds** load from GitHub Pages and jsDelivr, which see an ordinary web request, like any website.
- **The 👍 / 👎 hand-sign reader** (only if you turn it on) downloads Google's MediaPipe software from jsDelivr and its hand model from Google's storage servers, an ordinary web request each; your camera picture is not sent.
- **👂 Listen for the words** (only if you use it) downloads its software from jsDelivr and its speech model from Hugging Face, once, an ordinary web request each; your browser keeps the model. No sound or words are sent.
- **YouTube**, as described above, when a Rock Out video plays.

StrumAlong does not sell, share or collect any personal information, and serves no ads of its own.

## Terms

StrumAlong is provided free and "as is", without warranty; use it at your own risk (see the Disclaimer in the README). It is not made by or affiliated with AeroBand, YouTube or Google.

Questions: open an Issue at https://github.com/strumalong9779/StrumAlong/issues
