# Paint My Photo accuracy review, December 11, 2026

The main improvement was keeping the user's tap on a single wall. In several rooms EfficientSAM3 already returned a good wall and a larger mask covering the room. Combining the two erased corners. The revised selector checks for an upright boundary inside the larger mask, keeps other walls from winning back the selected pixels, and uses nearby evidence on uncertain taps. A narrow dark rail can now separate two matching painted areas without being painted itself. Vertical line fitting stays closer to the original contour near frames.

## Original development set

Compared with the engine at 9f82f24 on identical full-precision model outputs. Both runs used the production refinement width of eight cells. Previously BAND changed both the scoring tolerance and the engine. PZ_BAND now controls the engine separately.

| Measure | Before | Revised |
| --- | ---: | ---: |
| Clean taps under the rough-outline rule | 16/148 | 24/148 |
| Walls clean on all four taps | 4/37 | 6/37 |
| Strict clean taps | 0/148 | 0/148 |
| Taps with a major mistake | 41/148 | 16/148 |
| Walls with a major mistake on any tap | 14/37 | 5/37 |
| Walls where taps changed the thresholded mask | 8/37 | 4/37 |
| Pooled intersection over union | 82.83% | 89.66% |
| Spill pixels in significant patches | 2,287,892 | 508,313 |
| Missed pixels in significant patches | 1,021,577 | 934,935 |
| Disagreement within the two-pixel edge band | 32.38% | 30.78% |
| Median and 95th percentile warm refinement | 313 / 393 ms | 269 / 334 ms |

A significant patch has over 150 connected pixels outside the four-pixel tolerance band. A major mistake has over 20,000 total significant error pixels on one tap. The strict check uses 25 pixels and a two-pixel band. Both rules now score the same final mask. Overlap counts all judged pixels, including edges. The timing covers the final selection after photo preparation on this Windows machine. It excludes upload, initial inference, preview and phone rendering. Other checks ran concurrently during some tests, so small timing differences are uncertain.

The six selected Chrome upload cases were c013, c014, c016, c029, c051 and c061. After canvas resizing and JPEG encoding at the app's quality setting, overlap went from 71.71% to 93.32%. Major mistakes fell from seven walls to zero, but both runs had 0 of 28 taps clean. These photos were chosen to exercise known failures.

## Additional checks

The expanded stress test uses nine taps per wall and deliberately samples hard positions. It improved from 39 to 60 clean taps out of 333. Major mistakes fell from 115 to 45 taps, and pooled overlap increased from 75.36% to 85.94%. Four walls passed every tap, up from one. Both engines scored zero strict passes. No previously clean tap failed on either set. The two sets share the same rooms and must be reported separately.

On 58 photos, 233 of 260 required paint points were covered, up from 231. Protected points kept clean increased from 420 to 423 of 429. Spill onto other walls fell from 7 to 3 of 89 points. Nine points improved and none regressed. The owner TV photo passed both the first and extra tap. The gallery still has a missed point, and the den has a point painted on the adjacent wall. The three previously set-aside rooms are included here as point checks only.

## What to retain

On the first tap of each wall the unrefined mask passed 1 of 37, refinement with straightening disabled passed 5, the original straightening after selection changes passed 4, and the narrower vertical search passed 6. The color and WebGL tests passed, including exact shader agreement for the tested color transitions. Color rendering and model weights remain unchanged.

The local model is [EfficientSAM3 EV-M](https://github.com/SimonZeng7108/efficientsam3). Its published 89.2 million parameters compare with [SAM 3](https://github.com/facebookresearch/sam3) at 848 million. That comparison does not establish speed or wall accuracy. [SAM 2](https://github.com/facebookresearch/sam2) remains an interactive baseline, while [semantic segmentation](https://huggingface.co/facebook/mask2former-swin-small-ade-semantic) would still need a way to separate adjoining planes. [Depth Anything V2 Small](https://github.com/DepthAnything/Depth-Anything-V2) is a candidate for corner evidence. None of those alternative weights were installed in this checkout or benchmarked here. Keep the current two model queries until an alternative wins on the same inputs and meets the speed budget.

## Reproduction

Use the repository root and the existing local EfficientSAM3 weights. Set distinct tags when comparing engines.

```powershell
npm test
$env:PATCH = '150'
$env:BAND = '4'
node scripts/yard-score.mjs test-photos/dev/set.json dev
node scripts/yard-stress.mjs
node scripts/yard-score.mjs tmp/yard/stress/set.json stress
$env:TAG = 'candidate'
node scripts/wall-suite.mjs
```

The point suite defaults to EfficientSAM3. S3ONLY=0 selects the older SAM 2 path. With two saved runs, use `node scripts/wall-compare.mjs baseline candidate` for changed points and paired images. Green circles mark wall, red marks protected content, blue marks another wall, and solid points indicate errors. Yellow crosses mark taps.

Run `node scripts/yard-browser.mjs test-photos/dev/set.json` to create a Chrome-encoded set, then score `tmp/yard/browser/set.json`. CHROME overrides the executable path. All derived files stay under tmp. FRESH=1 refreshes model detections and CACHE_ONLY=1 requires existing detections. Use one at a time. FIRST=1 restricts scoring to the first tap on each wall. QUIET=1 skips writing diagnostic photos.

## Remaining validation

All 40 room-test photos match existing photos after resampling. The generated color maps split some single walls into multiple strips. They were excluded from scores and training. The new stress manifest uses the same 37 walls, with hand-specified boundary corrections for c019, c025 and c068. It samples interiors, shadows, bright areas and edges. It leaves the historical labels untouched.

The original benchmark still counts an edge tap on the opposite side of the actual bedroom corner in c025. Its error grew with more precise plane separation. Other cases still need review, especially thin strips around curtains, furniture and bright windows. Inspect disagreements at original size before treating fine boundary errors as reliable. The independent 150-room release set, physical phone checks, alternative weight comparisons and any new training remain outstanding. The 97% target has not been demonstrated.
