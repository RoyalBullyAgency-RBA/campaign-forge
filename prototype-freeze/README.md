# Campaign Forge v2 prototype, frozen

Frozen at **`f52c851`** on `prototype/v2-mock`, 2026-12-07. This replaces the 1 Dec freeze (`e209462`) and every dated note added after it. The app gets built as **Campaign Companion**, in a new repo. Nothing in this branch merges: the real build reconstructs it.

Run it: `bun run prototype` in this worktree, then open `/v2/dashboard`. Riverside Roofing is the client to use: `/v2/clients/riverside-roofing/reels/reel-hail` is a finished reel, `/reel-cricket` stopped at Cover. Screens are in `screens/`, 1440 wide, each as tall as its page. `node prototype-freeze/shoot.mjs` retakes them while the dev server runs.

The screens are the spec for layout and wording. This note covers what a still picture can't show: behaviour, rules, and which parts aren't spec.

| Screen | File |
|---|---|
| Agency dashboard | `01-dashboard.png` |
| Clients | `02-clients.png` |
| Settings: Account, Team | `03-settings-account.png`, `04-settings-team.png` |
| Client Profile (Business, Brand, People, Reference objects) | `05-profile.png` |
| Client Settings | `06-client-settings.png` |
| Reels list | `07-reels.png` |
| Reel editor: Words, Cover, Video, Overlay, Finish | `08`–`12` |
| A reel stopped partway | `13-reel-in-progress.png` |

## Spec: build this

**App frame**
- A sidebar with the app name in plain text, with no logo mark. One toggle in the top-left corner, also Ctrl+B or ⌘B. On a wide screen the sidebar slides away and stays as you left it. Below 768 px it opens over the page and closes once you pick a page.
- The top bar holds the switcher between Agency and each client, plus New client. It stays at the top while the page scrolls.
- Dark only.

**People and roles**
- Owner, Admin and Member. Owners and Admins manage the team and a client's Settings. Only an Owner can make or change an Owner.
- The team joins by invite link: an Owner or Admin makes one with a role, and can revoke it.
- An account that isn't on the team sees only "This account isn't on the team" and Sign out.

**Clients**
- A client is **ready** once it has its name as written in content and a phone number. Dashboard lists the clients that aren't ready and what each is missing.
- Any Profile fact can be marked **Not sure**, with a note and a source. Dashboard lists them under Facts to check.
- The Profile is one page with four sections:
  - **Business** holds exact facts only: name, phone, email, website and address, one of each. Services, offers and areas served belong in each reel's own words.
  - **Brand** holds a light and a dark logo and colours, each with a role.
  - **People** is everyone who speaks, a mascot included. Each person has photos, a voice and a pronunciation.
  - **Reference objects** are things that appear but never speak. They have photos and no voice.
- **Voice:** pick one from the ElevenLabs library (search, filter by kind, Preview), or clone one from a recording. A clone requires the person's consent on file.
- **Pronunciation:** Hear it plays the name in the client's voice model first. Only if it's said wrong does someone type it the way it sounds ("mar-ee-SOLE VAY-guh", capitals for the loud part) and play it again. That respelling replaces the name as plain text in whatever the voice reads. Any voice model can be used.
- **Client Settings:** the internal name, the voice model (Eleven v4, v4 Turbo or v3), and Delete client, which asks first. Only Owners and Admins can change them.

**Reels: the list**
- Each reel shows where it is ("Step 2 of 5: Cover, to review", or Finished) and when it was last edited. Nothing is posted from the app: you download the reel and post it yourself.

**Reels: the editor**
- Five steps run down the left: Words, Cover, Video, Overlay, Finish. A done step has a filled tick. A step you haven't reached is greyed out ("Opens after …"). A step that's out of date says so. You can go back to any step you've reached.
- Under the steps is **"The reel so far"**, a small player for everything made so far.
- Each step ends with **Looks good → Next**. Generate becomes "Generate again" after the first take. There's no AI writing and no sparkle styling. Help text is kept to a few words under a field.
- Leaving a step with unsaved changes asks: Stay here, Undo changes and go, or Save and go. **Undo changes** has a Redo.
- **History keeps two kinds of thing.** Everything generated is always kept. Whatever was in use at each Save or Looks good is kept too. Clicking around without saving leaves no trace. A tile is tagged Generated, Saved, or Generated · saved, and one click puts an earlier one back in use. History belongs to one reel and is never shared.

1. **Words:** title (it only names the reel in the app), hook (written on the cover and shown for the first seconds) and post caption (not in the video: it's copied in Finish and pasted when posting). All typed by hand.
2. **Cover:** a **picture** with the **hook** on top. The picture is what the profile grid shows, and what clip 1 starts from.
   - The picture is either "Use an image" from the one photo picker (search, whose photos, Upload, and a fixed-height grid that scrolls, so a thousand photos stay usable) or "Generate it" from a prompt with `@` mentions.
   - The picture can be dragged and zoomed inside the 9:16 frame, generated pictures too. The preview shows the reel inside Facebook, Instagram, TikTok and YouTube, either on the profile grid or playing.
   - The hook is its own see-through layer, generated with an optional "describe the look" or uploaded as a PNG or WebP. It's trimmed to its lettering, dragged into place, and resized from its corner or with a Size slider. Its on/off switch is here.
   - Only the picture goes to the video model. Changing the picture (the image, its crop, or which generated picture) marks clip 1 out of date. The hook never does.
3. **Video:** a reel is an ordered list of **clips**. The video model is a dropdown, Kling 4.0 by default. Every reel is 720×1280.
   - **What's offered:** a model is listed only if it makes sound, takes a start frame, does 720p, and takes reference photos alongside the start frame.
   - **Names and order:** clips name themselves from what they show. They can be dragged (the list folds while you drag), moved up or down, or deleted (which asks first).
   - **Start frame:** clip 1 always starts from the cover's picture. Later clips start from the cover, the end of the clip before, or an image.
   - **End frame:** where the clip ends on its own by default, or an image if the model takes an end frame.
   - **What we see:** typed text, with `@` mentions of people and objects. Mentioning someone ticks their Profile photos as **reference photos** (what they look like, not a frame), up to the model's limit. Each photo can be switched on or off, and any other photo can be added.
   - **Every video prompt ends with** "One continuous shot, no cuts. No text, captions or logos on screen."
   - **What's said:** lines, each with a speaker and the words, so two people can take turns in one clip. Hear the lines plays them. People speak and objects don't.
   - **Length and takes:** a Length slider per clip. Each clip is generated on its own, and its takes fold under "Earlier takes (n)".
   - **Out of date:** see rule 1 under "Rules agreed on 11 Dec": a clip is out of date when the frame it starts on isn't the one its take was made from, and Video stays blocked until it's made again.
4. **Overlay:** everything drawn on top of the clips by code, the same way every time.
   - **Start:** the hook, gone at N s (4 s by default).
   - **Throughout:** subtitles taken from the lines (no typing), the logo top right and "Give Us a Call" with the phone number bottom right. The logo and phone come in when the hook goes.
   - **Music:** optional. Upload any length, and it's cut or faded to fit and plays quieter under the voices.
   - **End card:** the last 2 s, showing logo, phone, email and website on the brand colour.
   - **Preview:** Start, Throughout and End card jump the preview to that moment, and an app picker shows each app's own buttons and caption on top.
5. **Finish:** there are no settings here.
   - **The preview plays the whole reel once:** each clip in order, the overlay at its times, then the end card. Below it is a strip of the reel's parts to click or drag through.
   - **Download MP4** saves `<client>-<title>.mp4`.
   - **Where each part comes from:** a table grouped by Start, Throughout and End card, each row linked to its step or Profile section.
   - **Post caption:** with Copy caption.

## Settled by real runs: the plan's architecture starts here

All of these calls ran from this branch's dev server (`prototype-live.ts`). The plan writes them up as what was tried and what it showed.

- **A clip is made in five steps:**
  1. Leonardo `kling-4.0` makes the clip with sound at 720×1280, 3–30 s. It takes `start_frame`, an optional `end_frame`, up to 10 `image_reference` photos, and `motion_has_audio: true`, so the model speaks the lines itself.
  2. ElevenLabs `scribe_v1` transcribes the speech with timestamps for each word.
  3. The speech is cut where one line ends and the next begins. Lines in a row by the same speaker count as one stretch.
  4. Voice Changer (`eleven_multilingual_sts_v2`) turns each stretch into its speaker's voice.
  5. The voices are joined and laid back on the video.

  This settles the 1 Dec "waiting on the lip-sync test" question: speech stays in the clip and Voice Changer converts it. There is no separate Voice step. It ran end to end on 5 Dec on Riverside's `reel-test-both`: two people in one picture, a clip carrying on from the last frame of the one before, and two speakers in one clip. Real spend for that run is in `.scratch/live/ledger.json`.
- **Cover picture:** Leonardo Nano Banana Pro (`gemini-image-2`, up to 6 reference photos, each with a strength) or GPT Image 2.6 (up to 16), at 768×1376. It's the 4 Dec feasibility run in `feasibility-2026-12-04/`.
- **Hook layer:** GPT Image 2.6 on Leonardo with `transparency: true`, with the cover's picture sent as a reference so the colours fit.
- **Voice settings:** no Leonardo video model and no ElevenLabs model takes a tone, emotion or pace setting, so there is no Tone setting. Voice Changer only runs on the `*_sts_v2` models, which is why speech has to start as the clip's own audio.
- **Pronunciation:** the respelling approach is from the spike on branch `prototype/name-pronunciation` (its `SPEC.md`).
- **Export:** the prototype records the reel in the browser in real time (MediaRecorder on a canvas). The real build encodes with WebCodecs, drawing the same parts at the same times. It stays a browser export, not a server render.

## Rules agreed on 11 Dec: these win where the prototype differs

Agreed with the owner after the 35 Reels flows were walked. Each rule answers a whole class of edge cases, and each is built into how a reel is kept (worked out from what's saved, never a flag someone has to remember to set). The owner's words for it: eliminate the class, correct by construction. Commit `34ec719` draws on the prototype the parts that change what a person sees. Where a rule and the prototype's older behaviour disagree, the rule is the spec.

1. **Is it out of date?** A clip has three parts: the frame it starts on, the clip itself (what we see, what's said, its length, the model) and the frame it ends on. It is made again only when one of its own three parts changed. Clips are separate. The only place two of them meet is a frame: a clip that starts where the clip before ends starts on the frame that clip ends on.
   - **One comparison, no cases.** Every frame has a name: the cover's picture at its version, an image, or the last frame of one take of one clip. A take remembers the frame it started on. Out of date is that frame compared with the frame the clip starts on now. It is the same comparison for two clips or twenty, and nothing in the code knows what remaking, moving, deleting, undoing or putting a take back is: each only changes which frame a clip starts on. The owner's words: reconcile the end frame of the clip above with the start frame of the clip below, don't hardcode it.
   - **The clip above ends on a picked image:** it ends on that image however often it is made again, so the clip below is never touched by it. The clip below starts on the image itself, so it can even be made first.
   - **The clip above ends "wherever it ends":** its last frame is only known once a take exists, and every new take ends on a new frame. So once the clip above has a new take, the clip right below is out of date. Only that one: the clip after it still starts on the same frame until its own clip above is made again. Editing the clip above marks nothing below until it is made again.
   - Swapping the end image, or switching between an image and "wherever it ends", changes the frame, so the clip below is out of date; switching back makes it fine again. Redoing the voices or a failed try makes no new take, so nothing below changes. A take is never thrown away: put the old take or the old order back and it's fine again.
   - Walked on the prototype for 23 cases with three and four clips. The walk is `frame-cases.cjs` in the owner's scratch folder `reels-drawn`; it isn't part of the repo.
   - The hook is a picture laid on top. Nothing is made from it, so it marks nothing. New hook words put the hook's own lettering out of date, because the old words are painted into it, and nothing else.
   - Overlay and Finish are drawn fresh by code. They are not part of this and are never out of date.
   - A take's voices remember the take and each speaker's voice. A voice changed in the Profile shows on the clip as "Voice changed since this take" with Redo the voices (drawn). It is a notice and does not block Looks good: that is the builder's call, not yet confirmed by the owner.
2. **Is it saved?** A step is saved or a draft. A draft is seen only inside its own step (not in the reels list, "Last edited" or the player), ends by Save or Undo, and you're asked wherever you leave from: the next step, another step, the sidebar, a link. Draft is worked out by comparing with what was saved, so changed and changed back is not a draft. Redo puts one step's values back. Hook edits are Cover drafts like any other. Closing the tab can only show the browser's own box.
3. **Who wins?** A save or a Generate is accepted only on top of what you opened. If someone saved that step in between, theirs stands, yours is refused, and you're told who saved and when (drawn, with the way on: open theirs, then your changes can go back on top). The database refuses the late save itself. Not yet checked against how Clients saves.
4. **What if it stops halfway?** A take goes through saved stages: asked for, clip arrived, voices on. Work carries on from the last saved stage and nothing already paid for is asked for again. The clip card shows the stage or what went wrong, with the one button that carries on (drawn: making with the time so far, changing the voices, a failed try with Try again, voices that couldn't be put on, and the voices finishing after the tab was closed). Redo the voices steps a take back to "clip arrived" and makes only the voices again: the video and lips stay (drawn). Voices go on only while the reel is open in a tab, which the owner accepted.
5. **Is it finished typing?** Nothing half-typed is acted on. A name is a mention once it's picked from the list, kept as a link to the person, and until then it's plain text.

**Also agreed**
- Drag and drop stays, with Move up and Move down. Redo stays.
- Finish stays a step. Cost is stored and never shown. There's no spending limit in the app.
- Linux browsers are covered: they lack AAC encoding, so the export loads Mediabunny's `@mediabunny/aac-encoder` add-on only when the browser needs it.
- Only video models with sound are offered, as listed by Leonardo. They aren't each tested. Uploading the MP4 to the four apps is out of scope: you download the reel and post it yourself. Storage is whatever Lovable gives.
- Subtitles follow each word's real time from the transcription. The prototype spreads them evenly, which made-up clips can't do better.
- The prototype's plain bugs are fixed in the build without being listed. "Use this take" and putting an earlier generated cover back in use only write to the Log here: the build makes them work, under rule 1.

**Not possible, whatever the build does:** voices finishing with the tab closed; fixing lips without a new clip; a tone, emotion or pace setting; the exact price before the click; our own buttons when the tab is closed.

**Not proven yet:** holding the camera's distance along a chain by wording; Leonardo called from the live site (the test ran from a PC); how long Leonardo keeps a finished clip for collection, which rule 4 leans on when a tab is closed mid-wait; Redo the voices as a second pass on a finished take.

**Settled by the 10 Dec paid run and the browser check:** a real reel cost $5.37 (cover $0.21 in 23 s, a 7 s clip $1.57, a 9 s clip $2.02, Kling 4.0 at $0.224 a second, clips back in 1m44 to 2m06, voices about 20 s a clip, all 56 words heard as written, 8 lines of 8 in the right voice, lips confirmed by the owner). Mediabunny 1.66.7 cut the speech, took first and last frames, laid voices back on and exported a 25 s reel in about 3 s in Chrome and Edge. The live site is a Cloudflare Worker with no ffmpeg, so this media work runs in the browser.

## Not spec

- **The name "Campaign Forge":** the app is called Campaign Companion.
- **All data:** Riverside Roofing, Summit Pest Control, Lakeview Plumbing, Dale, Marisol, Rivet, the reels, dates, contact details, and "Mock: no credits used".
- **Stand-ins:** the mocked hook looks drawn by code, and the borrowed sample takes in `public/v2-seed/`.
- **Prototype-only controls:** the bottom prototype bar (Real calls and the money spent, View as, Cases, Log, Reset). Cases switches on what made-up data never runs into: a failed clip, lines heard wrong, a tab closed halfway, a teammate saving first, a voice changed.
- **Names and times in the drawn cases:** "Priya Nair" and the time in a refused save, "about 2 minutes" and "about 20 seconds" as fixed text. The build shows the real teammate, time and Leonardo's own error message.
- **Prototype plumbing:** the dev-server job API, its `.scratch/live` storage, and the polling.
- **Code quality:** there are no tests and no error handling.
