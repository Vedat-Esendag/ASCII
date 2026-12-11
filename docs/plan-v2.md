# ASCII Studio v2 plan

Status: milestones M1 to M3 built and in PRs (#28, #29, #30); M4 in PR. Owner: Claude (planning and build). Vedat merges each PR.

## Where v1 stands

- Engine: WebGL2 renderer, fixed-step clock, element system, scene JSON.
- Elements: starfield, snow, aurora, moon, rain, fireflies, photo.
- Composer: editor, picture-to-layer, song reactivity, MP4/GIF/PNG export, share links.
- Presets: 5 (the plan promised 10+).
- Gaps Vedat has named or implied: the app only takes a still picture, the look is chunky and hard to read, and there are too few presets to show range.

## Goals for v2

1. Real inputs. Video files and the webcam become live ASCII sources, not just still pictures.
2. A design people want to look at. A clear visual direction, applied across the app and the scenes.
3. Range. Ten or more presets that each show a different kind of motion.
4. Finish the basics a tool needs: help, performance readout, export from any source, tests and docs.

Out of scope for v2: album-cover tools (Vedat said they are not part of this tool), accounts or cloud storage, AI-generated art, and a code panel in exports (rejected earlier).

## Decisions and reasons

| # | Decision | Reason |
|---|----------|--------|
| D1 | Inputs come first (M1). | Vedat's original idea and the biggest gap. Everything else looks better with real footage to test on. |
| D2 | Live sources feed the existing photo element. Each step, a source writes a fresh frame. The photo element resamples when the frame changes, and stays cached otherwise. | Reuses the photo logic and its tests. Keeps the element API the same for scenes. |
| D3 | Webcam uses getUserMedia and runs only on user action. Nothing is recorded or sent anywhere. | Privacy. The page must say when the camera is on. |
| D4 | Video export times frames from the video clock, not wall time. | Exports stay repeatable. Same rule as the existing export timing. |
| D5 | Design direction: "phosphor terminal". Black ground (#000 to #05080A), phosphor green #7CFFB2 as the main colour, amber #FFB454 for accents and controls, JetBrains Mono for text, Space Grotesk for headings. | Matches the paused draft in ascii-design/. Vedat finds looks hard to describe, so I pick one strong direction and show it in a demo. |
| D6 | Chunky ASCII goes away as the default. Finer cells (smaller default size), lighter glyph ramps, and blocks only where a shape needs them (the moon). | Vedat dislikes chunky ASCII. Calls are visible in the v2 demo, so he can judge them. |
| D7 | Ten presets total: the five from v1 plus five new ones. New ones use new motion, not new art. Each new preset needs at most one new element. | Shows range without a large element list. |
| D8 | Milestones are stacked PRs, same as phases 1 to 7. Each PR gets a demo (live page or recording). | Keeps Vedat's review small. Matches how he merges. |
| D9 | Routine code uses cheaper models. Design choices, planning and review use the capable model. | Vedat asked for it. Tokens cost money. |

## Milestones

### M1: Live inputs (video, webcam, image)
- Source abstraction: still image, video file (with play, pause, loop, mute), webcam (mirror toggle).
- Photo element: live mode that resamples when the source frame changes.
- Composer: source picker, transport controls for video, webcam start and stop.
- Export: video source exports follow the video clock (D4).
- Demo: a short recording of a video file turning into ASCII, and a webcam still.

### M2: Phosphor design direction
- Theme tokens (colours, fonts) for the app and the default render settings (D5, D6).
- Composer UI restyled: panels, sliders, buttons, focus rings, contrast checked.
- Default cell size and glyph ramps updated (D6). Scenes re-tuned to match.
- Demo: a screenshot of the composer and a recording of two scenes in the new look.

### M3: Ten presets
- Five new presets (D7): plasma waves, tunnel, matrix rain, ember sparks, ocean rows. Each uses at most one new element.
- Gallery page shows all ten.
- Demo: the gallery page, plus one recording per new preset.

### M4: Finish and document
- Help overlay (keys). FPS readout toggle. Export size and length presets.
- Tests for sources, theme and presets. `npm run check` stays green.
- README, element guide and this plan updated to the shipped state.
- Demo: final gallery recording and a README update.

## Risks

- Webcam and video need a real browser with a camera. The sandbox has no camera, so M1 is tested with a generated video file and a fake camera stream. Vedat should try the webcam once himself.
- 60 fps on a GPU is still unverified (sandbox uses software WebGL). Each milestone records the frame time it can measure.
- Design taste is subjective. M2 shows one direction, not several. Vedat can ask for changes after the demo.
