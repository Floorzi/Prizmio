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
- Each image needs one outline per wall before training:
  - SUN RGB-D and NYU come with real depth from a depth camera, so their walls
    split by flat plane reliably.
  - ADE20K: use the full release (`ADE20K_2021_17_01`, 25,574 training and
    2,000 validation images), not the 150-class Scene Parsing subset. The full
    release stores every object as its own instance (the blue channel of each
    `_seg.png`, plus a polygon per object in the image's `.json`), so separate
    walls should already be separate instances. Confirm that on a sample of indoor
    photos first; where one instance covers two walls, split it using corners and
    estimated depth (`models/depth-anything-v2-small`), checked by eye. Load with
    `utils/utils_ade20k.py` from https://github.com/CSAILVision/ADE20K (remove its
    unused `ipdb` import). Held-out test photos come from the 2,000 validation
    images.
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

- **ADE20K:** download from https://ade20k.csail.mit.edu/request_data/ after
  registering and being approved. The published terms
  (https://ade20k.csail.mit.edu/terms) limit the images to non-commercial research
  and education, and say MIT CSAIL does not own the images' copyright; the
  annotations and code are under a BSD-3 licence. The owner says MIT CSAIL agreed
  in writing to commercial use. Before training, save a copy of that email in
  `docs/licences/` and check it covers training a commercial model on the images,
  not only the annotations. If it does not, train the broad layer on SUN RGB-D,
  NYU and the commercial-licence library photos instead, and tell the owner.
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

- Register for ADE20K at https://ade20k.csail.mit.edu/request_data/ (approval is
  manual) and forward MIT's written permission so it can be filed (and ScanNet's
  access request, only if it is used).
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
