# Skred Web UI

This repository hosts the web-based user interface for [Skred](https://github.com/octetta/sk3), a powerful music programming and synthesis language.

## Live Demo

Try the interactive environment in your browser:  
👉 **[https://octetta.github.io/skred-web/](https://octetta.github.io/skred-web/)**

### Additional Tools & Pages

- **[Learn Skred](https://octetta.github.io/skred-web/learn.html)**: Interactive tutorial notebook to learn Skred.
- **[Tokyo ADC Stage](https://octetta.github.io/skred-web/tokyo-adc-stage.html)**: Presentation slides and live demos.
- **[Minimal WASM Example](https://octetta.github.io/skred-web/help.html)**: Boilerplate integration example for web developers.

### Code BEAM Presentation

- **[Slide Deck](https://octetta.github.io/skred-web/codebeam.html)**: Interactive Reveal.js presentation with live DSP audio coding.
- **[Mobile Speaker Cues](https://octetta.github.io/skred-web/cues.html)**: One-handed mobile teleprompter app with timer and thumb navigation dock.
- **[Printable Cue Sheet](https://octetta.github.io/skred-web/print-cues.html)**: Printable 12-card offline cheat sheet and speaker notes.

## Local Development

If you want to run the web interface locally, follow these steps:

1. **Clone the repository:**
   ```bash
   git clone https://github.com/octetta/skred-web.git
   cd skred-web
   ```

2. **Fetch the required WASM files:**
   The WebAssembly backend is pulled dynamically to keep this repository clean. Run the fetch script to download the pinned version from GitHub Releases:
   ```bash
   ./fetch-wasm.sh
   ```

3. **Start the local server:**
   Start a local Python HTTP server that correctly handles the Cross-Origin Isolation headers required for WASM multithreading:
   ```bash
   ./serve-wasm.sh
   ```

4. Open `http://localhost:8080` in your web browser.

### Real-Time Presentation Editing

If you are editing presentations (like `codebeam.html` or `tokyo-adc-stage.html`) and want a real-time hot-reloading preview as you type, you can use `live-server` via `npx` (which bypasses the need for the Python server for pure UI edits):

```bash
npx live-server .
```
This will automatically open your default browser. Any changes you save in your text editor will instantly refresh the browser page, making it much easier to tweak slide layouts and fix wording.

## AI Copilot (`[AI]` / `-ai`)

`skred-web` includes a built-in **AI Copilot** drawer (click **`[AI]`** in the bottom-right status bar or type **`-ai`**) that can run Skode commands (`run_skode`) and inspect engine output (`v0 ?`, `z??`, `scene_show`) live.

### Safety Rules for Browser AI Connections
- **Never commit API keys** or paste paid keys on shared/public machines (`Cfg` stores settings locally in browser `localStorage` under `skred_ai_cfg`).
- **Use zero-billing / free-tier projects** (no credit card attached or hard `$0` spend cap) for cloud APIs, or run **local Ollama** completely offline.
- Use the **Panic** button (`-panic`) in the AI drawer anytime to silence all voices immediately.

### Option 1: Local Free Models via Ollama (Safest, Offline, Zero Cost)
1. Start Ollama with CORS enabled for GitHub Pages and local dev:
   ```bash
   OLLAMA_ORIGINS="https://octetta.github.io,http://localhost:8080" ollama serve
   ```
2. Pull a tool-capable coding model:
   ```bash
   ollama pull qwen2.5-coder:7b
   ```
3. In `skred-web` → **`[AI]`** → **`Cfg`**:
   - **Provider:** `Ollama / OpenAI-compat`
   - **Endpoint:** `http://localhost:11434/v1/chat/completions`
   - **Model:** `qwen2.5-coder:7b`
   - **API Key:** *(leave blank)*

### Option 2: Free-Tier Cloud APIs (BYOK)
* **Google AI Studio (Gemini Free Tier — no billing required):**
  * **Provider:** `Gemini`
  * **Endpoint:** `https://generativelanguage.googleapis.com/v1beta/models`
  * **Model:** `gemini-3.5-flash-lite`
* **Groq (Free Tier, OpenAI-compatible):**
  * **Provider:** `Ollama / OpenAI-compat`
  * **Endpoint:** `https://api.groq.com/openai/v1/chat/completions`
  * **Model:** `llama-3.3-70b-versatile`
* **OpenRouter (`:free` models, set $0 limit):**
  * **Provider:** `Ollama / OpenAI-compat`
  * **Endpoint:** `https://openrouter.ai/api/v1/chat/completions`
  * **Model:** `meta-llama/llama-3.3-70b-instruct:free`

### Example Prompts to Try
- *"Make a 128 BPM 808 kick, snare, and closed hat groove using gen! drums and queue it."*
- *"Build a resonant acid bassline on v5 with an /SS stream and start it on y4."*
- *"Run z?? and v5 ? and open the filter cutoff a bit."*

## Deployment

This repository uses GitHub Actions to automatically fetch the pinned `skred_api.wasm` and deploy it along with the static HTML files to GitHub Pages. To update the version of the WASM backend used by the web UI, edit `WASM_VERSION.txt` and push to the `main` branch.

## License

This project is licensed under the MIT License - see the [LICENSE](LICENSE) file for details.
