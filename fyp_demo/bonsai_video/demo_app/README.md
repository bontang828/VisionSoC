# BONSAI conference player

Double-click **Start BONSAI.vbs** to open a maximized app window in Microsoft Edge. If Windows has disabled VBScript, double-click **Start BONSAI.cmd**, or open **index.html** directly in Edge/Chrome. No installation, server, internet connection, Python or video rendering is needed to use the player.

## Your conference loop

1. Click **Clear**, then tick the sections you want, for example **01, 05, 08, 09**.
2. Click **Play selected sections**. It continues at the current position if the current section is checked. Otherwise it jumps to the next checked section in list order, wrapping to the first when none follow. For example, from section 6 with **01, 05, 08, 09** checked, it starts at **08 → 09 → 01 → 05…**. Repeat is on by default.
3. Use **Hide sections** for more space, or **Stage mode / F** for full-screen video. The sequence keeps playing. Move the pointer over the video to reveal stage controls; **Esc** exits full screen.

Checkbox changes update that sequence at its next section boundary. If you uncheck the currently playing section, it finishes before switching to the next checked section. Clearing the active sequence pauses playback. Unchecking **Repeat** stops at the end of the list. Clicking a section title plays that section on its own; **Play selected sections** returns to your checked sequence. **Replay** restarts the current section and retains the active sequence.

The narrow sidebar scrolls independently, and the selected-play button stays visible on a small laptop display. Quick selections include **Demo + summary**, **Architecture walkthrough**, and **Scaling**. Thumbnails come from the original video. All 20 original scenes are named and timed from the existing edit sequence.

## Saved selections and quick picks

**Every list remembers its own ticks automatically.** Edit **Demo + summary**, switch to **Architecture walkthrough**, then switch back: your edited Demo ticks return. This applies to built-in lists, named lists and **Custom selection**, including when you clear all ticks. The active list and each list's edits survive closing the app or restarting the computer. Main loop and Quick pick keep independent versions, so editing a list in Quick pick does not overwrite that list in Main loop. Existing installations' current ticks are preserved under Custom selection on first update.

**Save…** gives the current set of ticks a name, such as “Short architecture talk”. Load it later under **My saved selections**. Each tab remembers edits to that named list automatically too. Saving with the same name updates the starting selection for a tab that has not used it yet. To delete a named list, load it, click **Save…**, then **Delete saved selection**; tabs using that list return to their previous Custom selection. Section speeds remain individually saved and shared across lists.

For a quick demonstration, switch to **Quick pick**, tick a couple of sections (or load a built-in/saved set), then click **Play quick pick**. Main-loop ticks remain intact. Switching tabs alone does not interrupt playback. **Return to main loop** restores the main loop, continuing the current section if checked or jumping to its next checked section. Quick-pick ticks are also remembered after reopening, while the sidebar initially shows Main loop. Both sequences use the Repeat setting and saved section speeds.

## Section speeds

Each section also has its own **speed dropdown** in the sidebar (0.5×–2×). Set these before starting your loop, or adjust **Section speed** below the video to change the current section immediately. Speeds are saved individually, including for custom clips, and are applied automatically on every section change and loop. Untouched sections use 1×. The selected sequence duration accounts for these speeds.

## Custom ranges

Expand **Make a custom clip** below the controls. Enter a name, start and end (seconds or `m:ss`, optionally with milliseconds), or use **Set start here / Set end here**. Click **Save clip**. Your range is added to **My clips** at the end of the list and checked for playback. Custom clips play after the original checked sections, in the displayed order. The × beside a custom clip removes that saved range only.

Selections, repeat, volume and custom clips are saved in this browser's local storage. Reopen from the same location and browser to retain them. Private browsing, clearing browser data, moving the folder or changing browsers can reset these choices. The app requests a screen wake lock during playback when supported by the browser.

## Keyboard shortcuts

| Key | Action |
| --- | --- |
| Space / K | Play / pause |
| R | Replay current section |
| P / N | Previous / next section in the active sequence |
| Left / Right | Seek 5 seconds within the current section |
| F / Esc | Enter / exit stage mode |
| M | Mute / unmute |
| I / O | Mark custom clip start / end |

Text inputs keep normal editing keys. Space activates a focused button or checkbox, as usual in Windows.

## Original video and implementation

The app plays `../bonsai_demo.mp4` directly and only seeks within it. It never writes to, trims, replaces or deletes that file. Keep `demo_app` in `fyp_demo/bonsai_video/`, alongside the original movie. The only generated media are 20 small JPEG thumbnails (about 285 KiB combined).

Original SHA-256: `2303142678c1e786c8ea75b00bab8305ad38a7cb642bdacd28afe7273ef8d912`

Duration: **364.199 seconds**. `chapters.js` records cumulative scene durations from the 20 existing clips in `concat_list.txt`; their total matches the original video's video stream. `prepare_assets.py` is an optional development utility using PyAV and Pillow to regenerate chapter metadata and stills from existing files. It never invokes Manim or renders a new movie. Browser seeking can introduce a brief jump between nonadjacent sections; this is not a newly edited seamless export.

`tests/test-player.cjs` uses Node and Playwright for development verification, including actual local MP4 playback in Edge, the 1–5–8–9 loop, sequence completion, custom ranges, persistence, keyboard replay, stage mode and small-screen layout. These dependencies are not needed to launch the app.
