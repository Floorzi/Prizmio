# Wall painting: training plan and handoff

Written 2026-12-07 so the work can continue in a Claude Code session on another
computer (the owner's partner's PC, which has the NVIDIA graphics card). This
file is the source of truth for the plan; the owner approved it in chat and asked
for the plan that gives maximum accuracy.

## Scope and phases (owner, 2026-12-07)

- **Phase 1, now: basic interior wall painting, close to perfect.** Tap a wall,
  that wall is painted, nothing else is. This is the only goal until it reaches
  the bar below.
- **Phase 2: trim and the other interior surfaces** (trim, doors, ceilings,
  cabinets and so on as paintable surfaces of their own).
- **Phase 3: exteriors.**

Phase 1 still keeps trim, doors, windows and furniture clean (never painted); it
just does not paint them as surfaces of their own. Do not spend phase 1 time on
phase 2 or 3.

## The bar: 97% of generations have zero errors

A **generation** is one tap and the painted result. It **passes** only if a person
looking at it closely would see no mistake at all:

- every part of the tapped wall is painted, including around and between
  objects, shaded strips, and the edges next to trim, ceiling and corners;
- nothing else is painted: windows, trim, doors, art, furniture, outlets, curtains,
  ceiling, floor and the next wall.

**"The tapped wall"** is one flat wall plane, as the app works today: a wall that
turns a corner is the next wall, which the user adds with another tap. (The owner
can change this; if so, change the outlines to match.)

Phase 1 is done when **at least 97% of generations on the locked test set pass**,
with no room type below 90%, the owner's own photos also pass a look-through, and
the app is no larger or slower on the test phones than today.

## How the work runs

Measure first, let the failures choose the training data, and keep the yardstick
untouched. Every number reported is "X of N generations clean".

### Step 1. Build the yardstick before training anything

Two separate sets of real room photos, neither ever used for training:

- **Dev set** (about 300 taps): scored after every change and used to tune
  anything that needs tuning.
- **Locked test set** (at least 300 taps, ideally 500, on at least 150 rooms):
  scored only at milestones, so the final number is honest. Nothing is ever tuned
  on it.

What goes in them:

- The 58 photos in `test-photos/`, the owner's photos, new photo-library photos
  (`scripts/stock/`), and held-out ADE20K and SUN RGB-D photos.
- **Phone photos.** Users upload phone photos, which the datasets often do not
  look like (older cameras, smaller images). The owner's five Samsung phone photos
  (`den`, `gallery`, `gray-wall`, `navy`, `window`, 4000x3000) go in the locked
  test set with many taps each. The owner has no more for now, so find the rest
  in the photo libraries: Openverse/Flickr and Commons keep camera details, so
  keep photos taken on phones (Apple, Samsung, Google Pixel and so on) and fill
  the phone share of both test sets from them (`scripts/stock/` does not record
  the camera yet: read it from each downloaded file's details, and skip photos
  that carry none rather than guessing). More phone photos from the owner
  are welcome later but are not needed to start.
- **A quota of hard rooms**, because rare failures decide a zero-error score: dark
  and evening rooms, lamp glow, sun patches, white walls next to white ceilings and
  trim, walls the same color as furniture, gallery walls, open plans, wallpaper and
  textured walls, mirrors, slanted ceilings, wide-angle phone distortion.
- **Several taps per wall** (middle, near an edge, in shadow, next to an object),
  because a user can tap anywhere.

How each tapped wall is outlined:

1. Full SAM 3 drafts the outline.
2. Claude checks it at full size, zoomed in on every edge.
3. Anything wrong is fixed by hand.

Pixels no one could judge (seen through glass, reflected in a mirror) are marked
"don't care". Outlines live in the repo next to the photos, versioned.

No photo, room or near-copy may appear in both training and testing. Split
SUN RGB-D, NYU and ScanNet by room, never by frame (they contain many shots of the
same room), and run a near-duplicate image check between every training source and
both test sets.

### Step 2. Make the automatic check agree with the eye

The scorer compares each generation with its outline. A generation fails if any
wrongly painted or missed patch is visible: a connected patch larger than a few
pixels at full resolution. Only a band of about 2 px along the true edge is
ignored, where even a perfect outline blends.

For the first rounds, Claude looks at every generation in the dev set and notes
pass or fail by eye. The patch-size and edge-band thresholds are tuned until the
scorer agrees with the eye on all of them. The eye wins every disagreement. After
that, every generation the scorer passes is spot-checked by eye each round, and
every one it fails is looked at.

### Step 3. Score today's app and sort the failures

Run the current engine on the dev set. That pass rate is the starting point.
Every failure gets a kind:

- missed shaded strip
- spill onto the next wall
- spill onto the ceiling or trim
- painted art or window
- hole around an object
- wrong wall chosen
- blurred edge

The count of each kind decides the order of work and which training photos to add.

### Step 4. Training data, in two layers

**Broad layer: teaches what a wall is and what is not a wall.**

- ADE20K's indoor photos, plus SUN RGB-D and NYU Depth v2.
- Their wall labels cover all walls at once, so each image is split into separate
  walls first:
  - SUN RGB-D and NYU come with real depth from a depth camera, so their walls
    split by flat plane reliably.
  - ADE20K walls are split using corners and estimated depth
    (`models/depth-anything-v2-small`), checked by eye.
- Hand tracing in these sets is rough at the edges. The broad layer teaches
  understanding, never edges, and these outlines are never used to judge
  pass or fail.

**Precise layer: teaches clean edges.**

- About 1,000 taps on real photos outlined to the same standard as the test sets
  (full SAM 3 draft, Claude check, hand fix): photo-library photos with a
  commercial licence, phone-camera photos first. The owner's photos stay in
  the test set, never in training.

**Hard examples, every round.**

- After each round, the failure kinds from step 3 tell us what to add. Find more
  real photos of exactly those situations, outline them precisely and add them.
- Show the model those photos more often than easy ones.

No generated images, ever. The only computer-made part is full SAM 3 drafting
outlines on real photos, always checked by eye. The owner may ask to drop even
that.

### Step 5. Train only the last stage, in rounds

- **What is trained:** only SAM 3's last stage (the mask decoder of EfficientSAM3
  EV-M). The image and text encoders stay frozen, so the app keeps its size and
  speed.
- **The task it learns:** given a photo and a tap, return exactly the tapped wall.
  Random tap positions and photo changes a phone causes (brightness, white
  balance, blur, compression, slight tilt) are added during training.
- **Penalties:** mistakes near edges, and paint on things that must stay clean,
  are penalised more than mistakes in the middle of a wall, because they are what
  people notice.
- **Full SAM 3 as teacher:** on real photos without hand outlines, the small model
  can also learn from full SAM 3's checked outlines.
- **Each round:** train, export to the same three ONNX files the app uses, confirm
  the ONNX output matches the training output, score the dev set, then look at
  every failure. A change is kept only if the dev pass rate goes up without a new
  kind of failure. Keep every round's score and model in a log so any round can be
  restored.

### Step 6. Edges and rules

- **Edge pass:** a close-up pass at full photo resolution places the outline on
  the photo's real edges and handles thin strips (between a door frame and a
  corner, behind a lamp). It is scored the same way.
- **Rules:** the current hand-written rules in `engine/walls.mjs` and
  `engine/select.mjs` stay as a safety net. Each one is kept only if switching it
  off makes the dev score worse.

### Step 7. Release check

- Score the locked test set.
- Release when the bar above is met.
- If it is not met, the failures go back into step 4. The locked set stays
  locked; the photos that failed are not moved into training.

## Licences, before anything is trained

- **ADE20K:** the owner says MIT CSAIL agreed in writing to commercial use (the
  owner holds that email). Downloading needs a free account on the ADE20K site.
- **Openverse and Commons photos:** train only on CC0, CC BY and CC BY-SA. Leave
  CC BY-ND out of training (6 of the current test photos are BY-ND; testing with
  them is fine). Keep every credit in `test-photos/credits-*.json`.
- **SUN RGB-D, NYU Depth v2 and ScanNet:**
  - Read each dataset's terms when downloading.
  - ScanNet's terms of use have been limited to non-commercial research. Confirm
    commercial use before using it, and tell the owner if it is not allowed.
  - ScanNet is optional; it only adds more of the same kind of room.
- **Model weights:** they are under Meta's SAM License (`models/esam3/LICENSE`),
  and a fine-tuned decoder stays under it.

## First experiment: one training round on ADE20K (2026-12-08)

The owner asked for a short experiment before the full plan: build a small
yardstick, score today's app, train one round on ADE20K only, score again. The
owner then stopped the training work here. Result: **training on ADE20K alone
does not improve the app.**

### What was built

- **Dev outlines:** `test-photos/dev/` holds 37 full wall outlines on 34 suite
  photos (`set.json` lists them, 4 taps per wall, 148 taps).
  - Drafted by full SAM 3 (text "wall", no tap point; a tap point made it worse),
    then fixed by hand where grossly wrong. Seven were hand-fixed; the rest only
    had holes filled and specks dropped.
  - They are checked for gross mistakes only, **not** to the 2-pixel standard of
    step 1. They are not the locked test set.
  - Three hard walls sit in `test-photos/dev/aside/` (SAM 3 found no wall under
    the tap, or the wall is ambiguous), so the set leans easy.
  - The owner's own photos are not in it.
- **Scorer:** `node scripts/yard-score.mjs test-photos/dev/set.json TAG`.
  - `PATCH` and `BAND` set the pass rule; `MODEL` points at a folder with another
    encoder and decoder.
  - "Strict" is the plan's rule (25 px patch, 2 px band). "Gross" (150 px patch,
    4 px band) is the fair one for outlines this rough.
- **Training tools:** in `train/`.
  - `yard_draft.py`, `yard_fix.py`, `yard_view.py`, `yard_specs.py`,
    `yard_set.py` make and fix outlines.
  - `ade_index.py` and `ade_walls.py` turn ADE20K into training examples:
    9,622 indoor rooms, 25,659 walls, 34,087 never-paint things.
  - `esam3_model.py` loads EfficientSAM3 in PyTorch, `esam3_export.py` writes a
    trained decoder back to the ONNX file the app runs, `esam3_parity.py`
    compares the two.
  - `train_walls.py` trains the last stage only (encoders frozen).
- **Untested:** `scripts/stock/stock-phone.mjs` (phone-camera photo collector)
  was written but never run.

### The run

- 3 passes over the 9,622 rooms, batch 4, learning rate 1e-5, 43 minutes on the
  RTX 5080. The whole experiment took about 1.5 hours.
- On held-out ADE20K photos, overlap with the labels rose from 0.58 to 0.71 for
  walls and 0.61 to 0.67 for never-paint things.

### Scores on the dev set

| | Today's model | Trained model |
|---|---|---|
| Clean, gross rule | 16 of 148 | 12 of 148 |
| Clean, strict rule | 0 of 148 | 0 of 148 |
| Clean, gross rule, confidence cutoff 0.2 | 16 of 148 | 15 of 148 |
| Walls with a large mistake (over 20,000 px) | 14 of 37 | 7 of 37 |

- All four taps on a wall almost always give the same result, so 148 taps are
  really about 37 independent walls: 4 of 37 clean before, 3 of 37 after. That
  is too few to separate two models this close.
- The strict row says nothing yet: the outlines are not good enough for it.

### Why the trained model did not score better

Its raw wall shapes are cleaner: solid, crisp, a handful of confident answers
per photo instead of 50 to 100 faint overlapping ones. Three things cancel that
out:

- **The app's confidence cutoff.** `engine/walls.mjs` ignores walls scored below
  0.3 (`MIN_SCORE`). The trained model sometimes scores the whole wall below
  that and a part of it above (c023: whole wall 0.24, left half 0.46), so only
  the part is painted. Loosening the cutoff to 0.2 fixes c023 and c035
  completely but only brings the trained model level with today's.
- **Walls merged across a doorway.** On c075 the near wall around an opening and
  the far wall behind it become one wall. ADE20K's labels often do the same.
- **Walls missed outright.** On c031 white bathroom walls score too low to
  count.

### What this means for the plan

- Training the last stage does move the model, and in a useful direction (fewer
  big blunders), so the approach is not a dead end.
- ADE20K alone teaches the wrong idea of "one wall", which is what the app most
  needs right. More rounds on the same data would repeat that. Step 4's precise
  layer (each flat wall labelled on its own) is needed, not optional.
- The app's cutoffs and joining rules are tuned to today's model. Any new model
  needs them retuned alongside before its score means anything.
- Before any further round, the yardstick needs more walls and outlines checked
  to the 2-pixel standard.

### Lessons for whoever runs this next

- Only one job on the graphics card at a time, and never fill the 16 GB. Two
  jobs at once froze the PC; an overfilled card also runs about 30 times slower.
- Give the owner a time estimate before any long run.
- ONNX Runtime on the GPU needs `arena_extend_strategy=kSameAsRequested`,
  `cudnn_conv_algo_search=HEURISTIC` and a memory limit (9 GB works for SAM 3),
  or drafting crawls at 90 seconds per photo instead of about 4.
- `onnxruntime-gpu` 1.32 needs CUDA 13: install torch from the cu130 index and
  import torch first.
- PyTorch and the app's ONNX files agree on 99.99% of mask pixels, but the
  largest differences are above EfficientSAM3's published tolerances. Whether
  GPU against CPU explains that was not checked.
- The trained model (`tmp/train/r1/`) is not in git and is not worth keeping.
  The app's model files were never changed.

## Where things are now

- **Engine:** wall painting runs on EfficientSAM3 alone (commit `0700791`
  onward).
  - `engine/walls.mjs` finds walls and the things never to paint.
  - `engine/select.mjs` places the outline for a tap.
  - `engine/recolor.mjs` and `engine/recolor-gl.mjs` repaint with the photo's own
    light kept.
- **Scorer:** `node scripts/wall-suite.mjs [c013,c020]` scores the 58 marked
  photos and writes results and marked images to `tmp/suite/`.
  - Their labels (`test-photos/suite/labels.json`) are points per tap: must paint,
    must stay clean, other wall.
  - Points cannot prove zero errors, so step 1 replaces them with full outlines,
    and the scorer gets the pass/fail check from step 2.
- **Phone test build:** `node web/serve.mjs` serves the tap-to-paint page on the
  home Wi-Fi.
- **Tests:** `npm test` runs the color and recolor tests.

## Not in git: set up on the new computer

- **`models/`** (about 800 MB, ignored) must be downloaded there:
  - `models/esam3`: EfficientSAM3 EV-M ONNX, the model the app runs. Public
    download, no account: https://huggingface.co/xuckless/pixl-efficientsam3-onnx
    (the three `efficientsam3_ev_m_*.onnx` files, LICENSE files and README; check
    the SHA-256 values listed in the README). Training needs the PyTorch checkpoint
    from the original project (https://github.com/SimonZeng7108/efficientsam3,
    base model `Simon7108528/EfficientSAM3` on Hugging Face), then a re-export to
    the same three ONNX files. Rebuild `models/esam3/words.bin` with
    `node scripts/esam3-words.mjs "$(cat scripts/esam3-words.txt)"`.
  - `models/sam3`: the full SAM 3 (Meta SAM License), used only for drafting
    outlines. Neither the training PC nor this laptop has the weights now, but it
    is a public download with no account or access request: download
    `sam3_vit_h.zip` (about 3.4 GB), `MANIFEST.json` and `LICENSE` from
    https://huggingface.co/vietanhdev/segment-anything-3-onnx-models into
    `models/dl-sam3/`, then run `bash scripts/sam3/extract-sam3.sh`, which checks
    the zip against `scripts/sam3/MANIFEST.json` (the copy used before) and
    unpacks it into `models/sam3`. Download into an empty folder and do not run
    anything from it.
  - `models/sam2.1-hiera-small`, `models/clip`, `models/depth-anything-v2-small`.
- **`tmp/`** is scratch and ignored.
- **Training datasets** are downloaded on the partner's PC, not committed. The
  test sets and their outlines are committed.

## What the owner is asked to do (nothing else)

- Create the ADE20K account (and ScanNet's access request, only if it is used).
- Nothing else for now. More phone photos of real rooms help whenever the owner
  has them, but nothing waits on them.

## Standing rules for the session that picks this up

- The owner is not a developer: never ask them to run commands or edit files.
- No Anthropic API and no API keys for model judgement; checking outlines and
  results by eye is done inside the Claude Code session.
- Real photos only; no generated or AI images for training or testing.
- Never push without the owner's explicit "push".
- Report in plain English: "X of N generations clean" on the dev set (and on the
  locked set at milestones), the main failure kinds, and what is next.
