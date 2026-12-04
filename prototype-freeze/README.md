# Reels prototype, frozen

> **Unfrozen 2026-12-02** for the clip revision: the script moved into an ordered list of clips (what we see, what's said), Voice runs on its own, tone is a client setting, Finish exports in the browser with optional start card, end card and music. The spec below is the 1 Dec freeze and is out of date until this is frozen again. The screenshots show the revision.
>
> **3 Dec:** the video model is a dropdown of every Leonardo model with sound (Wan 3.0 at 480p by default). People speak and objects don't: every person has a voice, objects have none, and the mascot is a person. Each clip line is a speaker plus the words, so a clip can hold two people taking turns. There is no Voice step: a take comes back already in its speakers' voices. The starting frame is generated or an image used as it is (a Profile photo or an upload). Clips name themselves and drag as folded rows. The Profile keeps exact facts only, and pronunciation is IPA only.
>
> **4 Dec:** the client's Tone setting is gone: no video model on Leonardo (Wan 3.0, Kling 4.0, Seedance 2.5) takes a tone, emotion or pace parameter, Eleven v4 has no style or speed setting (live `GET /v1/models`), and Voice Changer keeps the delivery it's given. Contact details look real (unregistered domains, 555-01xx behind a real area code), and the website and email are links. Voice Changer runs only on `eleven_english_sts_v2` and `eleven_multilingual_sts_v2`, so the client's voice model (v4, v4 Turbo, v3) and the IPA reach a reel only if its speech starts as text to speech, not on the Voice Changer path. Later on 4 Dec, pronunciation stopped being IPA: a person's name is played first, and only if the voice says it wrong does someone type it the way it sounds ("mar-ee-SOLE VAY-guh", capitals for the loud part) and play it again until it's right. That text replaces the name as plain text, so every voice model is offered again. Why: the spike on branch `prototype/name-pronunciation` (its `SPEC.md`).
>
> **4 Dec, later:** every reel is 720p (the team's Leonardo videos are 720×1280), with no size picker. A video model is offered only if it makes sound, takes a starting frame, has 720p, and takes reference photos together with the starting frame; Kling 4.0 is the default (132 of the team's 189 videos, 6 Nov to 3 Dec). Step 2 is the **Cover**: one image ("Use an image" first, or "Generate it"), shown on the profile grid with the hook on it by code. Each clip **starts from** the cover, where the clip before ends, or an image picked inside the clip (Profile photo or upload), and **ends** wherever the model ends it or on an image (Kling 4.0 has `end_frame`). The images a clip uses live on the clip. A clip's @mentions tick their Profile photos as **reference photos** (what someone looks like, not a frame), editable per clip up to the model's limit. Moving or remaking a clip marks the clips chained after it out of date, with a warning. Every video prompt ends with "One continuous shot, no cuts. No text, captions or logos on screen." Finish adds "cover first" (1 s), an "AI illustration" label, the call badge timed to when the number is said, and one safe zone (top 14%, bottom 20%). Deleting a clip asks first; "Discard" is now "Undo changes", with Redo. Dale's three-quarter, profile and on-roof photos were remade in ChatGPT to match his front photo.

> **5 Dec:** five steps: Words, Cover, Video, **Overlay**, Finish. Words says where each field goes: the title only names the reel in the app, the hook is written on the cover and the first 4 s, and the **post caption** isn't in the video (it's copied in Finish and pasted when posting). The cover can be dragged and zoomed inside the 9:16 frame, with the hook drawn on it and dashed lines for the part the profile grid shows (3:4). Photos are picked from one picker everywhere: search, a "whose" filter, and a grid that scrolls in a fixed height, so a thousand photos stay usable. Each clip shows **Start frame → Clip → End frame** as pictures of a fixed size; clicking a frame opens the picker (the cover, the end of the clip before, or an image; for the end, "wherever it ends" is the default). Reference photos are a separate, labelled strip of small squares grouped by whose they are; click one to send it or leave it out, or add any photo. The reel uses the whole width: on a very wide screen a clip spreads into three columns (frames, what we see, what's said), on a laptop two, below that one. **Overlay** holds everything laid on top (open on the cover, AI label, music, end card; hook, subtitles, logo and call badge are always on) with a preview that stripes where the app's buttons sit. **Finish** has no settings: the preview, Download MP4, and a table of where each part comes from, each linked to its step or Profile section, plus the post caption with Copy.

> **5 Dec, latest (step 2 is the Cover again, and the sidebar toggles):**
> - **Step 2 is called Cover.** It's two things now: the picture plus the hook on top, which is what people see on the profile and in the first seconds. "Start frame" is only a clip's setting (each clip has one, and clip 1's is always the cover's picture). One name for each thing: Cover for the step, "the cover's picture" for what the video model gets.
> - **Only the picture can put the video out of date.** Clip 1 is checked against the cover's picture itself (the image and its crop, or which generated picture), not against a version number of the step. So the hook (its words, look, position or on/off switch) can never mark a clip "Its picture changed", and nothing asks you to dismiss a warning about it. A real picture change still blocks Video until the marked clips are made again. Scrolling or clicking on the picture without moving it no longer counts as a change either.
> - **Top bar and sidebar:** the sidebar names the app "Campaign Forge" in plain text (no logo mark, no "v2"). The top bar with the client switcher stays at the top while the page scrolls, and the step list and previews stick just below it. The sidebar has one toggle in the top-left corner, as in T3 Code (Ctrl+B or ⌘B too). On a wide screen the sidebar slides away and stays as you left it. Below 768 px it opens over the page and closes once you pick a page.
>
> **4 Dec, latest (step 2 is the Starting frame):**
> - **Steps:** Words, Starting frame, Video, Overlay, Finish. "Cover" is gone as a name and as a thing: the starting frame *is* what people see on the profile.
> - **Starting frame = two layers.** The **picture** (an image or generated, no words on it) is what clip 1 always starts from; only the picture goes to the video model. The **hook** is its own layer on a see-through background, on top: the words come from Words; its look is generated by GPT Image 2.6 on Leonardo (`transparency: true`, the picture sent as a reference, an optional "describe the look") or uploaded as a see-through PNG/WebP; it's dragged into place; its on/off switch is here. Picture and Hook sit side by side on wide screens. The Picture column always shows the photo picker: search, whose photos and Upload as three equal parts of one row, then the grid. The step's one-line explanation sits under the preview.
> - **Clip 1's start frame is locked** to the starting frame's picture ("Always, for clip 1"). Clips 2+ start from the starting frame, the end of the clip before, or an image.
> - **Overlay:** no "Open on the cover"; the hook row has only a "Gone at N s" slider (default 4 s), and the logo and phone come in when the hook goes.
> - **History keeps only two kinds of thing: what was generated (always kept) and what was in use at each save ("Save" or "Looks good"). Clicking around photos without saving leaves no trace.** Each tile is tagged Generated, Saved, or Generated · saved. It's shown in its own column, in the picker's gallery format, under "History". Under Picture: every picture this reel generated and every picture saved. Under Hook: every hook look generated, each shown on today's picture, blurred, so the hook stands out and no tile shows a picture that's no longer in use (each look still records the picture it was designed on). Each clip keeps its own takes (with their first frame, under "Earlier takes"). Nothing is shared across reels or clips. One click puts an earlier one back in use.
> - **Not spec:** the four hook looks are stand-ins drawn by code; the three sample takes, and the voice differences between them, are borrowed from the 3 Dec test run.

Frozen at `e209462` on `prototype/v2-mock`, 2026-12-01. This folder only adds the notes and screenshots. Nothing in this branch merges: the real build reconstructs it.

Run it: `bun run prototype` in this worktree, then open `/v2/clients/riverside-roofing/reels/reel-hail` (finished reel) or `/reel-cricket` (stopped partway). Screenshots are in `screens/` (1440×900); `node prototype-freeze/shoot.mjs` retakes them.

## Spec: build this

**The reel editor**
- Five steps in a list on the left, styled like the Settings section list: Words, Starting frame, Video, Voice, Finish.
- A done step has a filled tick. A step not reached yet is greyed out and can't be clicked ("Opens after …"). An out-of-date step says "Out of date". You can click back to any step you've reached.
- "The reel so far" preview sits under the list.
- Very little helper text: no step intros, at most a few words under a field.
- No AI writing anywhere, no "Regenerate with a note", no sparkle styling. Each step has one plain Generate button, which becomes "Generate again" after the first take.
- Leaving a step with unsaved changes asks: Stay here, Discard and go, or Save and go.

**One way to make a reel.** The video model speaks the script, then Voice turns that speech into the person's voice. There is no Presenter/Mascot or Sound choice. Whoever is on screen is a person from the client's People.

1. **Words:** title, hook, script and caption, typed by hand.
2. **Starting frame:** a prompt with `@` chips that pull photos from People, a model picker that enforces the model's photo limit, and uploads for this reel only.
3. **Video:** only models that make sound and can make one 15–30 s clip: Kling 4.0, Wan 3.0, Seedance 2.5. The script is shown as the line being said. Length and resolution pickers. One clip, no stitching.
4. **Voice:** "In the voice of" with **Play demo** beside it, then Convert, then the take in a player with play/pause and a seek bar.
5. **Finish:** the parts grouped by when they show (Start, Throughout, End card), each with what it shows and an Edit link; clicking a group shows that moment in the preview. Ends with **Download MP4** and **Copy caption**.

**Takes.** Every generation is kept. Earlier takes fold away under "Earlier takes (n)" on Video and Voice: show one, go back to the latest, or make an old one current.

**Changes flow one way.** Changing the script or the frame marks the video out of date, which marks the voice out of date. Each blocks "Looks good" until it is generated again.

## Agreed, not prototyped: describe in the plan

- An upload gets a name and becomes an `@` chip with a delete button. An upload the prompt doesn't mention is an error. Uploads and chips share the model's photo limit (6 for Nano Banana Pro).
- Finish shows the client's real logo.

## Not spec

- All data: Riverside Roofing, Dale Whitaker, the reels, dates, prices, "Mock: no credits used".
- The voice demo and takes are the browser's built-in voice; the seek bar doesn't really seek.
- The placeholder "LOGO" and "Give Us a Call" end card.
- The bottom prototype bar (View as, Log, Reset) and the client Settings page's voice model card.
- Code quality: no tests, no error handling.

## Waiting on the lip-sync test

How Video and Voice work underneath is still open, so the plan should hold them back as one ticket:
- **(c)** convert the video's own speech with ElevenLabs Voice Changer (what the prototype shows),
- **(a)** record the script in the cloned voice, then re-sync the lips with Kling's lip-sync API,
- **(d)** give Wan or Seedance the owner's voice as reference audio.

Also open: whether narration over footage with nobody talking works through the video model, or needs a plain voice-over path back. Research: `docs/research/reel-lip-sync.md`, `reel-video-generation.md` on `main` (uncommitted).
