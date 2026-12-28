# sk3 Web Studio (`skred-web`)

<p align="center">
  <img src="assets/osko.png" alt="Osko the mascot" width="64" height="64" />
</p>

[![Engine Release](https://img.shields.io/github/v/release/octetta/sk3?label=sk3%20WASM&color=blue)](https://github.com/octetta/sk3/releases)
[![Live Studio](https://img.shields.io/badge/demo-live%20studio-brightgreen)](https://octetta.github.io/skred-web/)
[![License: MIT](https://img.shields.io/badge/License-MIT-yellow.svg)](LICENSE)

Browser-based studio, interactive REPL, and learning playground for **[sk3](https://github.com/octetta/sk3)** — powered by the single-threaded WebAssembly **AudioWorklet** engine.

<p align="center">
  <img src="assets/social-preview.png" alt="sk3 — Deterministic C99 Synth · Skode Livecoding · WebAssembly AudioWorklet" width="760" />
</p>

## 1-Click Demos (No Install)

- 🎧 **[Hear `Midnight Signal` Now](https://octetta.github.io/skred-web/player-card.html?skb=demos/midnight_signal.skb)** *(Original sk3 v7.3 flagship)* · **[`kontrol_808`](https://octetta.github.io/skred-web/player-card.html?skb=demos/kontrol_808.skb)** · **[`holiday_club`](https://octetta.github.io/skred-web/player-card.html?skb=demos/holiday_club.skb)**

## Live App

- 👉 **[sk3 Web Studio](https://octetta.github.io/skred-web/)**: Full interactive REPL, live racks, sequencer, oscilloscope, waveform/cue slicer, live sampler, and WebMIDI studio.
- 👉 **[Interactive Tutorial Notebook](https://octetta.github.io/skred-web/learn.html)**: Hands-on runnable notebook to learn `sk3` and Skode step-by-step.
- 👉 **[SKB1 Cartridge Player](https://octetta.github.io/skred-web/player-card.html)**: Lightweight standalone player for precompiled `.skb` binary cartridges (`skred_player.wasm`).
- **[Minimal WASM Example](https://octetta.github.io/skred-web/help.html)**: Lightweight embedding boilerplate for web developers.
- **[Conference Talks &amp; Slides Archive](https://octetta.github.io/sk3-talks/)**: Moved to [`octetta/sk3-talks`](https://github.com/octetta/sk3-talks) with its own pinned WASM runtime.

## Studio Features

- **Modular Racks & Song Conductor (`Racks`)**: Create, load, mix, mute, and cue isolated `sk3` containers (`rack!`, `rack/load`) and quantized song parts (`song/step`).
- **Live Grid & Visual Step Editor (`Grid`)**: Trigger scenes and patterns with populated indicators, edit step commands visually, insert/delete/clear steps, and adjust pattern length up to 4096 steps.
- **Oscilloscope (`Scope` → `LIVE` / `XY`)**:
  - **Source Tap (`Src`)**: Isolate **Master**, any single **Voice `v0..vN`**, **Delay Bus `0..3`**, **Record Track `1..4`**, or **Audio In** via `sk3`'s lightweight `skred_scope_tap_*` API.
  - **Controls**: `1/16x..8x` timebase (170ms–1.3ms with peak-detect min/max rendering), Gain (`0.5x..4x`), Channel (`L`/`R`/`L+R`/`L-R`), Trigger (`Rise`/`Fall`/`Free` + threshold), and phosphor Trail persistence.
- **Zero-Glitch Waveform Browser, Slicer & Live Sampler (`Scope` → `WAVES`)**:
  - Browse & filter 130+ built-in synth/drum waves and loaded User slots (`300+`), drag `.wav`/`.mp3`/`.flac` files directly in, and export any wave as `.wav`.
  - Direct canvas dragging for **Loop `L`/`R`**, **Cue start**, and **Cue end** spans, double-click cue placement, one-click **`Slice 4 / 8 / 16`**, inline Cue editor, and **`→ Pads`** to finger-drum slices.
  - Built-in **Live Audio Input** device picker, peak meter, `In → v0` monitor toggle, and **Live RAM Sampler** (`● Rec` from Input, Voice, Master, or Dry with auto-trim).
- **Performance Controls & WebMIDI (`Controls` → `Sliders` / `Pads` / `Keys`)**:
  - Hardware WebMIDI input with hot-plug reconnect, live LED/monitor, quick keyboard routing (`v0`, `v1`, `Poly 0`, `Setup 6v Poly`, `Show Routes`, `Clear Routes`), one-click **MIDI Learn** for Sliders and Pads, and `Copy MIDI .sk`.
  - Built-in 2-octave playable **`Keys`** keyboard (mouse glissando, touch, `Hold`, and optional QWERTY `PC Keys`).
- **Session Save / Load, Split Editor & Hidden Log**:
  - Save full sessions via `Save Session (.zip)` (`GS>`) and reload `.zip`, `.sk`, or audio files via `Load Session / File...` (or drag-and-drop).
  - Searchable **`?` Help Panel** with **`RT`** (realtime pattern-safe), **`RT+`** (hybrid), and **`IMM`** (immediate) badges.
  - Hidden-but-showable **`Log`** window with status-bar unread badge, keeping the main REPL clean.

## Local Development

```bash
git clone https://github.com/octetta/skred-web.git
cd skred-web
./fetch-wasm.sh   # Fetch pinned WASM release from octetta/sk3 (WASM_VERSION.txt)
./serve-wasm.sh   # Serve on http://localhost:8080 with COOP/COEP headers
```

## Deployment

GitHub Actions (`.github/workflows/deploy.yml`) fetches the pinned WASM release from `octetta/sk3` using `WASM_VERSION.txt` and deploys to GitHub Pages.

## License

MIT License — see [LICENSE](LICENSE).
