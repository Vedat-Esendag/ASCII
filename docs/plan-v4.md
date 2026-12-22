# ASCII Studio v4: the plan

Written on 2026-12-22. It follows [the editor plan](plan-editor.md) (v3), and finishes its milestones E2 to E5 in one go.

Vedat asked for a look back at the tool, a swarm of agents to think about what it could become, and then the build. Six agents each took one angle: picture quality, other tools, motion, the interface, unusual ideas, and looking for faults.

## What they found

- **The pictures looked muddy.** Characters were picked by brightness alone, with colour only in the ink. Ink covers a small part of a cell, so everything came out dark and vague.
- **The page felt like a settings screen.** You had to know what you wanted before you saw anything good.
- **Exports didn't match the page.** They were always 9:16, about 43 characters wide, and ignored parts of the look. Videos had no sound, and camera exports were frozen.
- **Video flickered**, because every cell chose a new character in every frame.
- **Other tools** are good at converting (ASCII Magic, Grainrad), drawing frames by hand (ASCII Motion) or code (textmode.js). We found none that says it keeps characters steady in video, or that builds pictures from text you can read. This was a search, not a test of every tool.

## What was built

![The same painting, opened in the old version and in this one, without changing any setting](images/before-after.webp)

| Idea | Issue | What it does |
| --- | --- | --- |
| Sharper pictures | #42 | Picks characters by shape, evens out the light, keeps full colour behind the characters, and adds dots, blocks and drawn edges. |
| Exports that match | #43 | One grid and one renderer for the page and every file. Any shape and size, MP4 with sound, GIF, PNG, web page, text. |
| A real studio | #44 | Looks shown on your own picture, autosave, project files, links, comparing with the original, and a phone layout. |
| Pictures made of words | #45 | Your text fills the picture and can still be read. |
| Steady characters | #46 | A cell keeps its character until another one fits clearly better. |
| Areas, layers and undo | #35 | Colour wand, brush, rectangle and ellipse. An area follows the main picture until you change something in it. |
| Editing by hand | #36 | Draw characters, erase, and write big or small text. |
| Animation | #37 | Seven motions and four ways for a picture to arrive. All loops close without a cut. |
| Blank page and export | #38 | Start from nothing, with 12 effects. Export in six formats. |
| Effects and gallery | #47 | Every effect is redrawn the way pictures are, mountains are new, and the gallery is drawn live. |

## Decisions

| | Decision | Reason |
| --- | --- | --- |
| 1 | A cell is always 3 wide and 5 tall. | The page and every export share one grid, so they can't drift apart. |
| 2 | Ink is measured from the real font, in 15 zones and at 3 weights. | It works for any font and any characters, including your own. |
| 3 | A frame depends only on the scene and the time. | Exports repeat exactly, the timeline can jump anywhere, and links stay small. |
| 4 | An area is a picture layer with a mask, which inherits its settings. | No second system to learn or to maintain. |
| 5 | The studio is grey, and the picture is the only colour. | The tool has to suit any style. The green "phosphor" look of v2 is now just one of the 14 looks. |
| 6 | No interface framework, and no server. | The page stays small, and pictures never leave the computer. |
| 7 | Old scene files and links still open. | They are converted when they are read. |

## What could come next

In the order I would do them:

1. **Touchable pictures on any page.** The exported web page already reacts to the mouse. A one-line embed would let people put a living picture on their own site.
2. **A line that draws itself.** Export for GitHub profiles and terminals, where a picture types itself out.
3. **Follow something that moves.** Select a person in a video once, and the area stays on them.
4. **Edits that stick to a moving picture**, for characters drawn on top of a video.
5. **Files for pen plotters and posters**: SVG with single-line letters, and very large prints.
6. **Save your own looks**, and share them as a link.

Photos you can step inside (#41) are a separate piece of work.

## Not now

Accounts, cloud storage and generated art are still out. So are a code panel in exports and tools for album covers, which Vedat has turned down.
