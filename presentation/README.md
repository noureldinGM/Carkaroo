# Carkaroo Interactive Web Presentation (3-Act Exhibition Build)

A fully offline, zero-dependency **Night Race** presentation for **Team 12328** (Alexandria STEM School, Grade 12 Capstone 2026/2027: Abdelrahman Adel, Arsany Nasser, Nour El-dein Mohamed). All fonts (`assets/fonts/*.woff2`), custom 3D Roo character assets (`assets/roo-*.png`), real hardware photos (`assets/parts/*.jpg`), native dark-mode SVG charts, and the factory chase finale (`assets/finale-chase.jpg`) are bundled locally so the deck works with **zero internet connection**.

Every slide is built around **System A (Poster Ground Truth)**, one clear headline sentence, strict semantic colors (`Yellow` = Carkaroo, `Grey` = old way, `Red` = line stop/failure, `Green` = passed), and **zero emojis**. Stock readings in the prototype simulation are explicitly labeled as simulated (no physical load cells on the prototype).

## Story Architecture (3 Acts, 13 Slides + Backup Modal)

Big Roo track-drive transitions run **only between Acts** (`Slide 4 -> 5` and `Slide 7 -> 8`, where Roo brakes and stops right at the destination Act stop), plus a **unique Checkered Finish-Line transition** into Slide 13 (`The End.`). Within each Act, transitions use the View Transition API with a clean fade fallback.

| # | Act | Headline | Visual & Interaction |
|---|---|---|---|
| `1` | **Act 1 · Problem** | **Carkaroo: fewer line stops.** | Living 3D Roo drives in under F1 start lights on a full-bleed perspective arena runway; press to launch |
| `2` | **Act 1 · Problem** | **One empty bin stops the line.** | Factory conveyor + living 3D Roo waiting; press empties the bin, freezes the line red, and turns Roo sad |
| `3` | **Act 1 · Problem** | **Productivity fell from 90% to 66% of the OECD average.** | Giant numbers counting down `90% -> 66%` (Egypt manufacturing labour productivity, OECD 2026) |
| `4` | **Act 1 · Problem** | **Existing tools react, they don't weigh cost.** | Kanban, FIFO, Siemens, and Research as grey cards beside an open yellow bay; Roo drives into the gap |
| `5` | **Act 2 · Machine** | **Meet Roo.** | Closed 3D Roo lifts its upper shell to expose the green-chassis cutaway; each press extracts one real hardware component out of Roo into the right pedestal while rolling the cost counter (`1,130 EGP` confirmed on-car; Ultrasonic & Batteries marked `TBD`; Poster Table 1 `1,145 EGP` noted) |
| `6` | **Act 2 · Machine** | **Roo goes where the loss would be biggest.** | Interactive System A dispatch simulation (simulated stock readings): judge picks a station (`1`–`3`), then the Planner (`TTE + Risk ML -> Cost Planner -> Wi-Fi`) picks Station 2 (`3x` bottleneck, `1,260/min`) and dispatches a matching 90-degree top-down 3D Roo along smooth curved tracks |
| `7` | **Act 2 · Machine** | **We tested four things.** | Offline IndexedDB-persistent test video frame (`assets/test-video.mp4` default + `U` upload, `V` play/pause) synced with 4 live-lighting test icons (no invented targets) |
| `8` | **Act 3 · Proof** | **What the tests showed.** | Four 3D-flipping cards (`Question -> Result`): `93.3% (14/15 trips)`, `23.76 ms` avg decision time, `4 / 4` line levels (straight, slight turn, sharp turn, long curve), `-87.5%` factory loss vs Classic (reorder + FIFO) |
| `9` | **Act 3 · Proof** | **87.5% less factory loss than Classic.** | Five-lane factory-loss race (`Classic 0%`, `Nearest 51.8%`, `Least TTE 69.6%`, `Planner+Naive 77.7%`, `Carkaroo 87.5%`, Poster Table 3); top-down 3D Roo pulls far ahead |
| `10` | **Act 3 · Proof** | **It forecasts better than the formula.** | Native dark SVG charts: TTE error (`44%` formula vs `25%` Carkaroo) + Shortage-Risk Classifier (Poster Table 4) with interactive `0.50` / `0.29` alarm threshold switch (`T` / `Space`) |
| `11` | **Act 3 · Proof** | **One failed trip showed our limit.** | Overhead `14/15` trip grid and animated Trip #15 replay (`R` replays): wrong IR reading sends top-down Roo off the tape and triggers `ALERT · RESTART REQUIRED` |
| `12` | **Act 3 · Proof** | **Next: Roo v2.0.** | Living 3D Roo turntable configurator with 6 toggleable upgrades (`1`–`6`, `C`, `A`); `Camera Vision` links directly back to Slide 11 (`FIXES SLIDE 11`) |
| `13` | **Act 3 · Proof** | **The End.** | Full-bleed factory chase finale with speech bubbles, Team 12328 credits, and offline `QR LINK · TBD` card (preceded by Roo's Checkered Finish-Line cutscene) |
| `B` | **Backup Modal** | **Backup Slides (anytime)** | Three tabs (`1`–`3`): native dark 20-run Decision Time chart (`23.76 ms` mean), STEM Learning Transfer (`ST3.02`, `PH.3.04`, `CH.3.01`, `ME.3.01`), and Literature Cited |

## Open Locally (Offline Ready + Multi-Phone Remote Control)

Run the zero-dependency local server (binds all Wi-Fi/hotspot interfaces so every team phone can control simultaneously):

```bash
node scripts/presentation_server.mjs
```

- **Presentation (Laptop / Projector):** `http://localhost:8077/`
- **Phone Remote Control (All Team Phones):** `http://localhost:8077/remote` (or replace `localhost` with your laptop's Wi-Fi IP, shown automatically in the terminal and when pressing `Q`)
- Press **`Q`** on the presentation anytime to display an offline scannable QR code + live connected phone count.
- Every connected phone gets a live **Touchpad & Laser Pointer** (moving your finger moves a per-phone virtual cursor on screen and makes Roo's eyes track it; tapping clicks elements underneath), **private Speaker Notes**, and **context-aware slide controls** that automatically update whenever the active slide or Backup modal changes.

The deck also still works statically (`presentation/index.html`) without the Node server if needed.

To set a default test video on Slide 7, place an MP4 file at `presentation/assets/test-video.mp4` — or press `U` / click **UPLOAD VIDEO** on Slide 7 (stored offline in IndexedDB across reloads).

## Complete Presenter & Clicker Controls (Zero Mouse Required)

### Universal Navigation
| Key / Clicker | Action |
|---|---|
| `PageDown` / `Space` / `Right` / `Enter` | Trigger next interactive beat on the current slide, then advance to the next slide (safely disabled while a modal, button, or video control has focus) |
| `PageUp` / `Left` / `Backspace` | Step back one beat, or go to the previous slide |
| `N` | Jump directly to the next slide (skip remaining beats) |
| `F` | Toggle **Clean Presenting View** + Fullscreen (hides bottom track, Act indicator, and helper buttons; enlarges the top-left Carkaroo logo) |
| `Q` | Open / close the **Multi-Phone Pairing QR** modal (`X` or `Q` closes) |
| `B` | Open / close the **Backup Deck** modal anytime (`1`–`3` switch tabs; `X` or `B` closes without depending on `Esc`) |
| `S` | Open / close the **Speaker Notes** drawer for the current slide |
| `K` | Boop Roo on any slide with a living 3D Roo actor |
| `Home` / `R` | Return to Slide 1 (`R` on Slide 11 replays Trip #15 failure instead) |
| `End` | Jump directly to Slide 13 |
| `1`–`9` | Jump directly to Slide `1`–`9` (when not on a slide with `1`–`6` item hotkeys) |
| Any key during Start intro or Act Drive | Skip the animation immediately |

### Slide-Specific Interactive Hotkeys
| Slide | Keys | Action |
|---|---|---|
| **Slide 5 (`Meet Roo.`)** | `1`–`6` / `A` | Extract part `1`–`6` out of Roo's cutaway (`A` counts all 6) |
| **Slide 6 (`Loss Planner`)** | `1`–`3` / `P` | Judge picks Station `1`–`3`; `P` runs System A Planner and dispatches Roo |
| **Slide 7 (`Four Tests`)** | `1`–`4` / `V` / `U` | Highlight test icon `1`–`4`, Play/Pause video (`V`), or Upload video (`U`) |
| **Slide 8 (`Results`)** | `1`–`4` | Flip result card `1`–`4` individually |
| **Slide 10 (`Forecasts`)** | `T` | Toggle Shortage-Risk threshold (`0.50 Default` vs `0.29 Alarm`) |
| **Slide 11 (`Failed Trip`)** | `R` | Replay Trip #15 IR failure and deviation alert |
| **Slide 12 (`Roo v2.0`)** | `1`–`6` / `C` / `A` | Toggle upgrade `1`–`6`, install next (`C`), or install/reset all 6 (`A`) |
