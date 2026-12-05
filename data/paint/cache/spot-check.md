# Spot check: our hex/LRV vs independent third-party sources

Generated 2026-12-03. Brand sites were not readable (behr.com returned 403; Sherwin-Williams not attempted), so third-party encyclopedias were used.
Primary comparison source: matchthatpaint.com (hex + decimal LRV). Secondary: paintdb.com (hex + INTEGER LRV for SW; for Behr paintdb prints a number that is clearly L*, not LRV, so it is ignored for Behr LRV).
Note: matchthatpaint may itself derive Behr LRV from the same published L*, so Behr agreement is not fully independent.

| Brand | Colour | Our hex | Their hex | Our LRV | Their LRV | LRV diff | Source | Hex match | LRV within 1.0 |
|---|---|---|---|---|---|---|---|---|---|
| sw | Agreeable Gray (SW 7029) | #d1cbc1 | #d1cbc1 / pdb #d1cbc1 | 60.4 | 60.39 / pdb 60 | 0.01 | https://matchthatpaint.com/sherwin-williams/agreeable-gray/ | yes | yes |
| sw | Alabaster (SW 7008) | #edeae0 | #edeae0 | 82.2 | 82.22 | -0.02 | https://matchthatpaint.com/sherwin-williams/alabaster/ | yes | yes |
| sw | Accessible Beige (SW 7036) | #d1c7b8 | #d1c7b8 / pdb #d1c7b8 | 57.7 | 57.67 / pdb 58 | 0.03 | https://matchthatpaint.com/sherwin-williams/accessible-beige/ | yes | yes |
| sw | Repose Gray (SW 7015) | #ccc9c0 | #ccc9c0 / pdb #ccc9c0 | 58.2 | 58.22 / pdb 58 | -0.02 | https://matchthatpaint.com/sherwin-williams/repose-gray/ | yes | yes |
| sw | Sea Salt (SW 6204) | #cdd2ca | #cdd2ca / pdb #cdd2ca | 63.2 | 63.23 / pdb 63 | -0.03 | https://matchthatpaint.com/sherwin-williams/sea-salt/ | yes | yes |
| sw | Iron Ore (SW 7069) | #434341 | #434341 / pdb #434341 | 5.5 | 5.55 / pdb 6 | -0.05 | https://matchthatpaint.com/sherwin-williams/iron-ore/ | yes | yes |
| sw | Tricorn Black (SW 6258) | #2f2f30 | #2f2f30 / pdb #2f2f30 | 2.8 | 2.85 / pdb 3 | -0.05 | https://matchthatpaint.com/sherwin-williams/tricorn-black/ | yes | yes |
| sw | Naval (SW 6244) | #2f3d4c | #2f3d4c / pdb #2f3d4c | 4.5 | 4.46 / pdb 4 | 0.04 | https://matchthatpaint.com/sherwin-williams/naval/ | yes | yes |
| sw | Pure White (SW 7005) | #edece6 | #edece6 | 84 | 83.96 | 0.04 | https://matchthatpaint.com/sherwin-williams/pure-white/ | yes | yes |
| sw | Evergreen Fog (SW 9130) | #95978a | #95978a | 30.4 | 30.4 | 0 | https://matchthatpaint.com/sherwin-williams/evergreen-fog/ | yes | yes |
| sw | Urbane Bronze (SW 7048) | #54504a | #54504a / pdb #54504a | 8.1 | 8.12 / pdb 8 | -0.02 | https://matchthatpaint.com/sherwin-williams/urbane-bronze/ | yes | yes |
| sw | Greek Villa (SW 7551) | #f0ece2 | #f0ece2 | 84.2 | 84.22 | -0.02 | https://matchthatpaint.com/sherwin-williams/greek-villa/ | yes | yes |
| sw | Shoji White (SW 7042) | #e6dfd3 | #e6dfd3 | 74.3 | 74.35 | -0.05 | https://matchthatpaint.com/sherwin-williams/shoji-white/ | yes | yes |
| sw | Snowbound (SW 7004) | #edeae5 | #edeae5 | 82.8 | 82.77 | 0.03 | https://matchthatpaint.com/sherwin-williams/snowbound/ | yes | yes |
| sw | Extra White (SW 7006) | #eeefea | #eeefea / pdb #eeefea | 85.9 | 85.86 / pdb 86 | 0.04 | https://matchthatpaint.com/sherwin-williams/extra-white/ | yes | yes |
| behr | Swiss Coffee (12) | #f1ede0 | #f1ede0 / pdb #f1ede0 | 84.4 | 84.65 | -0.25 | https://matchthatpaint.com/behr/swiss-coffee-behr/ | yes | yes |
| behr | Cracked Pepper (PPU18-1) | #4f5152 | #4f5152 / pdb #4f5152 | 8.1 | 7 | 1.1 | https://matchthatpaint.com/behr/cracked-pepper/ | yes | NO |
| behr | Blank Canvas (DC-003) | #f1ede1 | #f1ede1 / pdb #f1ede1 | 84.4 | 84 | 0.4 | https://matchthatpaint.com/behr/blank-canvas/ | yes | yes |
| behr | Even Better Beige (DC-010) | #d4caba | #d4caba / pdb #d4caba | 60.1 | 60 | 0.1 | https://matchthatpaint.com/behr/even-better-beige/ | yes | yes |
| behr | Silver Drop (790C-2) | #dddacf | #dddacf / pdb #dddacf | 69.7 | 70.02 | -0.32 | https://matchthatpaint.com/behr/silver-drop/ | yes | yes |
| behr | Whisper White (HDC-MD-08) | #f4f3ea | #f4f3ea / pdb #f4f3ea | 89.2 | 89.27 | -0.07 | https://matchthatpaint.com/behr/whisper-white/ | yes | yes |
| behr | Polar Bear (75) | #f5f4ec | #f5f4ec / pdb #f5f4ec | 90 | 90.17 | -0.17 | https://matchthatpaint.com/behr/polar-bear/ | yes | yes |
| behr | Ultra Pure White (1850) | #f8f8f3 | #f8f8f2 / pdb #f8f8f3 | 93.8 | 93.5 | 0.3 | https://matchthatpaint.com/behr/ultra-pure-white/ | NO | yes |
| behr | Back To Nature | #bdb98f | n/a | 47.5 | n/a | n/a | not found | n/a | n/a |
| behr | Dark Everglade (HDC-CL-21A) | #3e554f | #3e554f / pdb #3e554f | 8 | 8.09 | -0.09 | https://matchthatpaint.com/behr/dark-everglade/ | yes | yes |
| behr | Rumors | #744245 | n/a | 8.1 | n/a | n/a | not found | n/a | n/a |
| behr | Cameo White (MQ3-32) | #ebe8e2 | #ebe8e2 / pdb #ebe8e2 | 80.7 | 80.87 | -0.17 | https://matchthatpaint.com/behr/cameo-white/ | yes | yes |
| behr | Smoky White (BWC-13) | #e9e4da | #e9e4da / pdb #e9e4da | 78.1 | 77.87 | 0.23 | https://matchthatpaint.com/behr/smoky-white/ | yes | yes |
| behr | Dolphin Fin (790C-3) | #cccac1 | #cccac1 / pdb #cccac1 | 58.7 | 58.93 | -0.23 | https://matchthatpaint.com/behr/dolphin-fin/ | yes | yes |
| behr | Graphic Charcoal (N500-6) | #5c5e5f | #5c5e5f / pdb #5c5e5f | 11.2 | 11.11 | 0.09 | https://matchthatpaint.com/behr/graphic-charcoal/ | yes | yes |

## Findings

- Sherwin-Williams: 15 of 15 found; all hex match; largest LRV difference 0.05 (rounding). SW hex/LRV agree with both third parties (which may themselves come from SW's feed).
- Behr: 13 of 15 found on matchthatpaint.com (Back To Nature and Rumors not found there; no second usable source). 12 of 13 hex exact; Ultra Pure White differs by 1 in one channel (#f8f8f3 vs #f8f8f2), negligible.
- Behr LRV: largest difference is Cracked Pepper, ours 8.1 vs theirs 7 (diff 1.1). That source prints an integer ("LRV of 7"), so the gap may be rounding; every other Behr colour is within 0.4 (Blank Canvas 0.4, Silver Drop -0.32, Ultra Pure White 0.3).
- paintdb.com shows Behr "LRV" values such as 94 for Swiss Coffee and 34 for Cracked Pepper. Those are lightness (L*)-like numbers, not LRV, so they were not used for comparison.
- Behr's own pages (behr.com) returned 403, so no brand-source confirmation exists for Behr LRV; matchthatpaint may derive its Behr LRV from the same L* data, so agreement is supportive but not fully independent.
