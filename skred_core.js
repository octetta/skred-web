var bufsize = 256;
var nvoices = 256;
var running = 0;

function showMidiHowto() {
  printToTerminal("HOW-TO: VMPK & MIDI KEYBOARD SETUP", 'info');
  printToTerminal("1. Configure VMPK (Virtual MIDI Piano Keyboard):", 'system');
  printToTerminal("   - Open VMPK -> Edit -> MIDI Connections (Ctrl+C)", 'system');
  printToTerminal("   - Linux: Set MIDI OUT Driver to 'ALSA'", 'system');
  printToTerminal("     Set Output MIDI Connection to 'Midi Through Port-0' or 'Virtual Keyboard'", 'dim');
  printToTerminal("   - macOS/Windows: Set MIDI OUT to IAC Driver / loopMIDI / virtual port", 'dim');
  printToTerminal("   - Web browser: Chrome/Brave/Edge support Web MIDI out of the box", 'dim');
  printToTerminal("     (In Firefox: set dom.webmidi.enabled=true in about:config)", 'dim');
  printToTerminal("2. Connect in sk3:", 'system');
  printToTerminal("   - Type '-mls' to list detected MIDI input ports", 'system');
  printToTerminal("   - Type '-min <idx>' to connect (e.g. -min 0 for Midi Through)", 'system');
  printToTerminal("   - Type '-mstatus' to verify active connection", 'system');
  printToTerminal("3. Patch an ADSR Voice & Route MIDI:", 'system');
  printToTerminal("   - Configure voice 0 with saw wave and ADSR envelope (Attack, Decay, Sustain, Release):", 'system');
  printToTerminal("       v0 w1 a-6 t 0.02 0.2 0.7 0.3", 'dim');
  printToTerminal("   - Route incoming MIDI (. = any channel) to voice 0:", 'system');
  printToTerminal("       midi/voice . 0   (short: /mv . 0)", 'dim');
  printToTerminal("4. Play:", 'system');
  printToTerminal("   - Play keys in VMPK: Note-on triggers attack/decay/sustain at note velocity", 'system');
  printToTerminal("   - Note-off sets velocity to 0 and enters release (0.3s)", 'system');
  printToTerminal("   - Use 'midi/routes?' (/mR) to view routes, 'midi/routes/clear' (/mC) to clear, '-panic' to silence all", 'dim');
}

function usage(topic) {
  if (topic) {
    const t = topic.toLowerCase().trim();
    if (t === 'midi' || t === 'vmpk' || t === 'keyboard') {
      showMidiHowto();
      return;
    }
    printToTerminal(`Unknown host help topic: "${topic}". Try: -help, -help midi, or 'help ${topic}' for sk3 commands.`, 'error');
    return;
  }
  printToTerminal("HOST / SHELL COMMANDS", 'info');
  printToTerminal("-restart [voices] [frames] # restart engine");
  printToTerminal("-git [file.sk]             # reset session & load demo from octetta/sk3/demos");
  printToTerminal("-stop / -start             # halt or resume audio output");
  printToTerminal("-panic                     # silence all voices");
  printToTerminal("-status                    # engine & audio telemetry");
  printToTerminal("-als / -aout <i> / -ain <i># list or select audio devices");
  printToTerminal("-mls / -min <i> / -mout <i># list or open Web MIDI ports (-mstatus to check)");
  printToTerminal("-ls [filter]               # browse virtual disk (-ls audio, -ls wav, -ls ks)");
  printToTerminal("-tray / -add / -del / -zip # stage files into tray or pack/mount .zip");
  printToTerminal("-cd [dir] / -pwd           # change or print virtual filesystem directory");
  printToTerminal("-clear / -reset            # clear terminal or reset engine");
  printToTerminal("-size [normal|large] / -dark / -light # display text size & theme");
  printToTerminal("-edit / -files / -graph    # toggle scratchpad, files tray, or voice graph");
  printToTerminal("-link / -open <url> / -stage # share/open #code= URL or toggle Stage projection mode");
  printToTerminal("-help [midi] / -howto midi # host commands or VMPK MIDI setup guide");
  printToTerminal("SKODE LANGUAGE HELP", 'info');
  printToTerminal("help          # show all Skode command categories (same as /h)");
  printToTerminal("help 0        # Starter 20 everyday commands (voices, patterns, racks, scenes)");
  printToTerminal("help <word>   # search sk3 commands (e.g. help rack, help cut, help poly)");
  printToTerminal("const?        # list built-in & user constants (AMP, SAW, LP, EVT_*, POLY...)");
  printToTerminal("QUICK SYNTH REF", 'info');
  printToTerminal(`voice 0..${nvoices - 1} (vN)  # select voice | wave SAW (w2) | note 60 (n60) | freq 440 (f440)`);
  printToTerminal("amp -6 (a-6)    # set amplitude (dB) | pan 0 (p0) | env .01 .2 .7 .3 (e...)");
  printToTerminal("vel 1 (l1)      # trigger gate/velocity | cut 900 | res 3 | filt LP");
  printToTerminal("Click 'Racks' in the bottom bar for the 6.1 Multi-Rack & Song Conductor UI.", 'dim');
}

const B = '\u2588';
const logo = `\x1b[38;2;255;85;135m ${B}${B}${B}${B}\x1b[0m  \x1b[38;2;255;140;25m${B}   ${B}\x1b[0m  \x1b[38;2;245;175;10m${B}${B}${B}${B} \x1b[0m  \x1b[38;2;35;215;120m${B}${B}${B}${B}${B}\x1b[0m  \x1b[38;2;35;195;240m${B}${B}${B}${B} \x1b[0m
\x1b[38;2;255;85;135m${B}    \x1b[0m  \x1b[38;2;255;140;25m${B}  ${B} \x1b[0m  \x1b[38;2;245;175;10m${B}   ${B}\x1b[0m  \x1b[38;2;35;215;120m${B}    \x1b[0m  \x1b[38;2;35;195;240m${B}   ${B}\x1b[0m
\x1b[38;2;255;45;115m${B}${B}${B}${B}${B}\x1b[0m  \x1b[38;2;255;110;0m${B}${B}${B}  \x1b[0m  \x1b[38;2;230;150;0m${B}${B}${B}${B} \x1b[0m  \x1b[38;2;0;190;95m${B}${B}${B}${B} \x1b[0m  \x1b[38;2;0;175;225m${B}   ${B}\x1b[0m
\x1b[38;2;230;30;95m    ${B}\x1b[0m  \x1b[38;2;230;85;0m${B}  ${B} \x1b[0m  \x1b[38;2;210;125;0m${B}  ${B} \x1b[0m  \x1b[38;2;0;165;80m${B}    \x1b[0m  \x1b[38;2;0;145;200m${B}   ${B}\x1b[0m
\x1b[38;2;230;30;95m${B}${B}${B}${B} \x1b[0m  \x1b[38;2;230;85;0m${B}   ${B}\x1b[0m  \x1b[38;2;210;125;0m${B}   ${B}\x1b[0m  \x1b[38;2;0;165;80m${B}${B}${B}${B}${B}\x1b[0m  \x1b[38;2;0;145;200m${B}${B}${B}${B} \x1b[0m`;


const output = document.getElementById('output');
const cmdInput = document.getElementById('cmdInput');
const statusSpan = document.getElementById('engine-status');
const centerSpan = document.getElementById('engine-center');
const sliderBar = document.getElementById('slider-bar');
const sliderToggle = document.getElementById('slider-toggle');


let skredHasUnsavedState = false;
window.addEventListener('beforeunload', (e) => {
    if (skredHasUnsavedState || (typeof waveBrowserState !== 'undefined' && waveBrowserState.userWaves && waveBrowserState.userWaves.length > 0)) {
        e.preventDefault();
        e.returnValue = '';
    }
});
window.addEventListener('pagehide', () => {
    try { if (workletAudioContext && workletAudioContext.state === 'running') workletAudioContext.suspend(); } catch (_) {}
    try { if (typeof skbPlayerState !== 'undefined' && skbPlayerState.audioCtx && skbPlayerState.audioCtx.state === 'running') skbPlayerState.audioCtx.suspend(); } catch (_) {}
});

let commandHistory = (() => {
    try {
        const raw = localStorage.getItem('skred_cmd_history_v1');
        const arr = raw ? JSON.parse(raw) : [];
        return Array.isArray(arr) ? arr.slice(-80) : [];
    } catch (_) { return []; }
})();
let historyIndex = -1;

function applyTextSize(sizeKey) {
    const next = (sizeKey === 'large') ? 'large' : 'normal';
    document.documentElement.dataset.textSize = next;
    try { localStorage.setItem('skred_text_size', next); } catch (e) {}
    return next;
}

function applyTheme(themeKey) {
    if (themeKey === 'light') {
        document.documentElement.dataset.theme = 'light';
        try { localStorage.setItem('skred_theme', 'light'); } catch (e) {}
    } else {
        document.documentElement.dataset.theme = 'dark';
        try { localStorage.setItem('skred_theme', 'dark'); } catch (e) {}
    }
    if (typeof scopeWasSilent !== 'undefined') scopeWasSilent = false;
    if (typeof scopeOpen !== 'undefined' && scopeOpen && typeof repaintScopeNow === 'function') {
        repaintScopeNow();
    }
    if (typeof wavesOpen !== 'undefined' && wavesOpen && typeof drawWavePreviewCanvas === 'function') {
        drawWavePreviewCanvas(wavePreviewCache.get(waveBrowserState.selectedId) || null);
    }
    return document.documentElement.dataset.theme;
}

let skredVersion = "3.1.0";

function setSkredVersion(version) {
    if (!version) return;
    skredVersion = version;
    window.skredVersion = version;
    document.querySelectorAll('.skred-version').forEach(el => {
        el.textContent = version;
    });
}

function setSkredVersionFromWasm() {
    if (typeof Module === "undefined" || !Module._skred_version ||
        !Module.UTF8ToString) return false;
    try {
        const ptr = Module._skred_version();
        if (!ptr) return false;
        setSkredVersion(Module.UTF8ToString(ptr));
        return true;
    } catch (e) {
        return false;
    }
}

async function setSkredVersionFallback() {
    try {
        const response = await fetch('WASM_VERSION.txt?v=' + Date.now());
        if (response.ok) setSkredVersion((await response.text()).trim());
    } catch {}
}

if (typeof Module !== "undefined") {
    const previousRuntimeInitialized = Module.onRuntimeInitialized;
    Module.onRuntimeInitialized = function() {
        if (typeof previousRuntimeInitialized === "function")
            previousRuntimeInitialized();
        setSkredVersionFromWasm();
    };
    if (Module.ready && typeof Module.ready.then === "function") {
        Module.ready.then(setSkredVersionFromWasm);
    }
    setSkredVersionFromWasm();
}
setSkredVersionFallback();

function outputNearBottom() {
    return output.scrollHeight - output.scrollTop - output.clientHeight < 24;
}

function ansi256ToRGB(code) {
    if (code < 16) {
        const colors = [
            '#000000', '#cd0000', '#00cd00', '#cdcd00', '#0000ee', '#cd00cd', '#00cdcd', '#e5e5e5',
            '#7f7f7f', '#ff0000', '#00ff00', '#ffff00', '#5c5cff', '#ff00ff', '#00ffff', '#ffffff'
        ];
        return colors[code];
    } else if (code >= 16 && code <= 231) {
        const c = code - 16;
        const b = (c % 6) * 51;
        const g = (Math.floor(c / 6) % 6) * 51;
        const r = (Math.floor(c / 36) % 6) * 51;
        return `rgb(${r},${g},${b})`;
    } else if (code >= 232 && code <= 255) {
        const g = (code - 232) * 10 + 8;
        return `rgb(${g},${g},${g})`;
    }
    return '';
}

const logPanelState = {
    open: false,
    filter: 'all',
    echoToRepl: (() => { try { return localStorage.getItem('skred_log_echo') === '1'; } catch (_) { return false; } })(),
    unread: 0,
    unreadError: false,
    entries: []
};
let lastUserReplActionAt = 0;

function markUserReplAction() {
    lastUserReplActionAt = performance.now();
}

function isRecentReplAction() {
    return (performance.now() - lastUserReplActionAt) < 1200;
}

function formatLogClock() {
    const d = new Date();
    const p = (n) => String(n).padStart(2, '0');
    return `${p(d.getHours())}:${p(d.getMinutes())}:${p(d.getSeconds())}`;
}

function stripAnsiCodes(str) {
    return String(str || '').replace(/\x1b\[[0-9;]*m/g, '');
}

function updateLogToggleBadge() {
    const btn = document.getElementById('log-toggle');
    const lbl = document.getElementById('log-toggle-label');
    const title = document.getElementById('log-panel-title');
    if (title) title.textContent = `LOG (${logPanelState.entries.length})`;
    if (btn) {
        btn.classList.toggle('active', logPanelState.open);
        btn.classList.toggle('has-unread', !logPanelState.open && logPanelState.unread > 0);
        btn.classList.toggle('has-error', !logPanelState.open && logPanelState.unreadError);
        btn.setAttribute('aria-expanded', logPanelState.open ? 'true' : 'false');
        btn.title = logPanelState.unread > 0
            ? `${logPanelState.unread} new log message(s) — click to view`
            : 'Open engine & system log window';
    }
    if (lbl) {
        lbl.textContent = (!logPanelState.open && logPanelState.unread > 0)
            ? `Log ${logPanelState.unread > 99 ? '99+' : logPanelState.unread}`
            : 'Log';
    }
}

function renderLogPanel() {
    const body = document.getElementById('log-body');
    const echoBtn = document.getElementById('log-echo-btn');
    if (echoBtn) {
        echoBtn.textContent = logPanelState.echoToRepl ? 'REPL: Echo' : 'REPL: Quiet';
        echoBtn.classList.toggle('active', logPanelState.echoToRepl);
    }
    updateLogToggleBadge();
    if (!body || !logPanelState.open) return;

    const nearBot = (body.scrollHeight - body.scrollTop - body.clientHeight) < 32;
    body.innerHTML = '';
    const filtered = logPanelState.entries.filter(e => logPanelState.filter === 'all' || e.kind === logPanelState.filter);
    if (!filtered.length) {
        const empty = document.createElement('div');
        empty.style.cssText = 'color:var(--color-dim);font-size:10px;padding:12px 4px;text-align:center;';
        empty.textContent = 'No log entries yet.';
        body.appendChild(empty);
        return;
    }
    const frag = document.createDocumentFragment();
    for (const e of filtered) {
        const row = document.createElement('div');
        row.className = `log-entry kind-${e.kind}`;
        const ts = document.createElement('span');
        ts.className = 'log-entry-ts';
        ts.textContent = e.ts;
        const msg = document.createElement('span');
        msg.className = 'log-entry-msg';
        msg.textContent = e.text;
        row.appendChild(ts);
        row.appendChild(msg);
        frag.appendChild(row);
    }
    body.appendChild(frag);
    if (nearBot) body.scrollTop = body.scrollHeight;
}

function setLogPanelOpen(open) {
    logPanelState.open = !!open;
    const panel = document.getElementById('log-panel');
    if (panel) panel.classList.toggle('log-open', logPanelState.open);
    const toggle = document.getElementById('log-toggle');
    if (toggle) {
        toggle.setAttribute('aria-expanded', String(logPanelState.open));
        toggle.classList.toggle('active', logPanelState.open);
    }
    if (logPanelState.open) {
        logPanelState.unread = 0;
        logPanelState.unreadError = false;
        renderLogPanel();
        const body = document.getElementById('log-body');
        if (body) body.scrollTop = body.scrollHeight;
    } else {
        updateLogToggleBadge();
    }
}

function recordLogEntry(text, className, shownInRepl) {
    const clean = stripAnsiCodes(text).replace(/\r\n/g, '\n').trimEnd();
    if (!clean) return;
    let kind = 'system';
    if (className === 'error') kind = 'error';
    else if (className === 'warn') kind = 'warn';
    else if (className === 'debug') kind = 'debug';
    else if (className === 'info') kind = 'engine';
    logPanelState.entries.push({ ts: formatLogClock(), kind, text: clean });
    if (logPanelState.entries.length > 500) {
        logPanelState.entries.splice(0, logPanelState.entries.length - 500);
    }
    if (!logPanelState.open && !shownInRepl) {
        logPanelState.unread++;
        if (kind === 'error') logPanelState.unreadError = true;
    }
    if (logPanelState.open) {
        renderLogPanel();
    } else {
        updateLogToggleBadge();
    }
}

// Route structured sk3 output lines (SKRED_OUT_RESULT/INFO/WARN/ERROR/DEBUG)
function handleEngineLogLines(lines) {
    if (!Array.isArray(lines)) return;
    for (const item of lines) {
        if (!item || typeof item.text !== 'string') continue;
        const text = item.text;
        const cls = item.cls | 0;
        if (typeof aiCaptureLog === "function") aiCaptureLog(text);
        if (typeof handleVoiceStatusLogLine === 'function') handleVoiceStatusLogLine(text);
        if (cls === 0) {
            // SKRED_OUT_RESULT: explicit user-requested query/help/print -> straight to REPL
            printToTerminalDirect(text, 'info');
        } else if (cls === 1) {
            // SKRED_OUT_INFO: lifecycle/status -> Log window (and REPL if Echo is enabled)
            const echo = !!logPanelState.echoToRepl;
            recordLogEntry(text, 'info', echo);
            if (echo) printToTerminalDirect(text, 'info');
        } else if (cls === 2) {
            // SKRED_OUT_WARN: warning -> both REPL and Log window
            recordLogEntry(text, 'warn', true);
            printToTerminalDirect(text, 'warn');
        } else if (cls === 3) {
            // SKRED_OUT_ERROR: error -> both REPL and Log window
            recordLogEntry(text, 'error', true);
            printToTerminalDirect(text, 'error');
        } else if (cls === 4) {
            // SKRED_OUT_DEBUG: trace/verbose -> Log window only
            recordLogEntry(text, 'debug', false);
        } else {
            printToTerminalDirect(text, 'info');
        }
    }
}

function printToTerminalDirect(text, className = '') {
    const shouldFollow = outputNearBottom();
    const line = document.createElement('div');
    if (className) line.className = className;

    const parts = text.split(/\x1b\[([0-9;]+)m/);
    if (parts.length === 1) {
        line.textContent = text;
    } else {
        let fgColor = '';
        let bgColor = '';

        for (let i = 0; i < parts.length; i++) {
            if (i % 2 === 0) {
                if (parts[i]) {
                    const span = document.createElement('span');
                    if (fgColor) span.style.color = fgColor;
                    if (bgColor) span.style.backgroundColor = bgColor;
                    span.appendChild(document.createTextNode(parts[i]));
                    line.appendChild(span);
                }
            } else {
                const codes = parts[i].split(';');
                if (codes[0] === '38' && codes[1] === '2' && codes.length === 5) {
                    fgColor = `rgb(${codes[2]},${codes[3]},${codes[4]})`;
                } else if (codes[0] === '48' && codes[1] === '2' && codes.length === 5) {
                    bgColor = `rgb(${codes[2]},${codes[3]},${codes[4]})`;
                } else if (codes[0] === '38' && codes[1] === '5' && codes.length === 3) {
                    fgColor = ansi256ToRGB(Number(codes[2]));
                } else if (codes[0] === '48' && codes[1] === '5' && codes.length === 3) {
                    bgColor = ansi256ToRGB(Number(codes[2]));
                } else if (codes[0] === '0') {
                    fgColor = '';
                    bgColor = '';
                } else if (codes.length === 1 && codes[0] >= 30 && codes[0] <= 37) {
                    fgColor = ansi256ToRGB(codes[0] - 30);
                } else if (codes.length === 1 && codes[0] >= 40 && codes[0] <= 47) {
                    bgColor = ansi256ToRGB(codes[0] - 40);
                } else if (codes.length === 1 && codes[0] >= 90 && codes[0] <= 97) {
                    fgColor = ansi256ToRGB(codes[0] - 90 + 8);
                } else if (codes.length === 1 && codes[0] >= 100 && codes[0] <= 107) {
                    bgColor = ansi256ToRGB(codes[0] - 100 + 8);
                }
            }
        }
    }

    output.appendChild(line);
    if (shouldFollow) output.scrollTop = output.scrollHeight;
}

function printToTerminal(text, className = '') {
    const isLoggable = (className === 'info' || className === 'system' || className === 'error');
    if (isLoggable) {
        const showInRepl = logPanelState.echoToRepl || isRecentReplAction();
        recordLogEntry(text, className, showInRepl);
        if (!showInRepl) return;
    }
    printToTerminalDirect(text, className);
}

function printLogoToTerminal() {
    const shouldFollow = outputNearBottom();
    const container = document.createElement('div');
    container.className = 'logo-banner';
    const img = document.createElement('img');
    img.src = 'assets/osko.png';
    img.alt = 'Osko Mascot';
    img.className = 'osko-mascot';
    container.appendChild(img);
    output.appendChild(container);
    if (shouldFollow) output.scrollTop = output.scrollHeight;
}

function skredLogString() {
    const ptr = Module._skred_log();
    return ptr ? Module.UTF8ToString(ptr) : "";
}

function parseVoiceGraph(text) {
    const graph = { version: 0, root: -1, nodes: [], edges: [] };
    const nodes = new Set();
    for (const line of text.trim().split(/\r?\n/)) {
        const field = line.trim().split(/\s+/);
        switch (field[0]) {
            case 'skred-voice-graph':
                graph.version = Number(field[1]);
                break;
            case 'root':
                graph.root = Number(field[1]);
                nodes.add(graph.root);
                break;
            case 'node':
                nodes.add(Number(field[1]));
                break;
            case 'edge': {
                const edge = {
                    from: Number(field[1]),
                    to: Number(field[2]),
                    type: Number(field[3]),
                    label: field[4]
                };
                graph.edges.push(edge);
                nodes.add(edge.from);
                nodes.add(edge.to);
                break;
            }
        }
    }
    if (graph.version !== 1 || graph.root < 0)
        throw new Error('unsupported voice graph response');
    graph.nodes = Array.from(nodes).sort((a, b) => a - b);
    return graph;
}

function voiceGraphLayout(graph) {
    const level = new Map([[graph.root, 0]]);
    for (let pass = 0; pass < graph.nodes.length; pass++) {
        let changed = false;
        for (const edge of graph.edges) {
            if (!level.has(edge.from) || level.has(edge.to)) continue;
            level.set(edge.to, level.get(edge.from) + 1);
            changed = true;
        }
        if (!changed) break;
    }
    const knownMax = Math.max(0, ...level.values());
    for (const voice of graph.nodes)
        if (!level.has(voice)) level.set(voice, knownMax + 1);

    const columns = new Map();
    for (const voice of graph.nodes) {
        const column = level.get(voice);
        if (!columns.has(column)) columns.set(column, []);
        columns.get(column).push(voice);
    }
    const maxLevel = Math.max(0, ...columns.keys());
    const maxRows = Math.max(1, ...Array.from(columns.values(), x => x.length));
    const width = Math.max(150, 80 + maxLevel * 110);
    const height = Math.max(90, 36 + maxRows * 56);
    const position = new Map();
    for (const [column, voices] of columns) {
        voices.forEach((voice, row) => position.set(voice, {
            x: maxLevel ? 40 + column * (width - 80) / maxLevel : width / 2,
            y: (row + 1) * height / (voices.length + 1)
        }));
    }
    return { width, height, position };
}

function svgElement(name, attributes = {}) {
    const element = document.createElementNS('http://www.w3.org/2000/svg', name);
    for (const [key, value] of Object.entries(attributes))
        element.setAttribute(key, value);
    return element;
}

let voiceGraphSequence = 0;

function appendVoiceGraph(graph) {
    const shouldFollow = outputNearBottom();
    const layout = voiceGraphLayout(graph);
    const container = document.createElement('div');
    container.className = 'voice-graph-output';
    const title = document.createElement('div');
    title.className = 'voice-graph-title';
    title.textContent = `voice graph v${graph.root} · ${graph.nodes.length} nodes · ${graph.edges.length} links`;
    container.appendChild(title);

    const svg = svgElement('svg', {
        viewBox: `0 0 ${layout.width} ${layout.height}`,
        width: layout.width,
        height: layout.height,
        role: 'img',
        'aria-label': `Dependency graph for voice ${graph.root}`
    });
    const markerId = `voice-graph-arrow-${++voiceGraphSequence}`;
    const defs = svgElement('defs');
    const marker = svgElement('marker', {
        id: markerId, markerWidth: 6, markerHeight: 6,
        refX: 5, refY: 3, orient: 'auto', markerUnits: 'strokeWidth'
    });
    marker.appendChild(svgElement('path', {
        d: 'M0,0 L6,3 L0,6 Z',
        class: 'voice-graph-arrow',
        fill: 'var(--graph-edge, #90b0ff)'
    }));
    defs.appendChild(marker);
    svg.appendChild(defs);

    const parallel = new Map();
    for (const edge of graph.edges) {
        const key = `${edge.from}:${edge.to}`;
        if (!parallel.has(key)) parallel.set(key, []);
        parallel.get(key).push(edge);
    }
    const edgeLabels = [];
    for (const edge of graph.edges) {
        const from = layout.position.get(edge.from);
        const to = layout.position.get(edge.to);
        if (!from || !to) continue;
        const siblings = parallel.get(`${edge.from}:${edge.to}`);
        const offset = (siblings.indexOf(edge) - (siblings.length - 1) / 2) * 14;
        const shortLabel = {
            'pitch': 'pitch', 'gate': 'gate', 'amp-mod': 'amp',
            'freq-mod': 'freq', 'pan-mod': 'pan',
            'phase-mod': 'phase', 'ring-mod': 'ring'
        };
        if (edge.from === edge.to) {
            const spread = 25 + siblings.indexOf(edge) * 8;
            const path = svgElement('path', {
                d: `M ${from.x - 10} ${from.y - 15} C ${from.x - spread} ${from.y - spread - 8}, ${from.x + spread} ${from.y - spread - 8}, ${from.x + 10} ${from.y - 15}`,
                class: 'voice-graph-edge',
                'marker-end': `url(#${markerId})`
            });
            const pathTitle = svgElement('title');
            pathTitle.textContent = `${edge.label}: v${edge.from} to itself`;
            path.appendChild(pathTitle);
            svg.appendChild(path);
            const label = svgElement('text', {
                x: from.x, y: from.y - spread - 10,
                class: 'voice-graph-edge-label'
            });
            label.textContent = shortLabel[edge.label] || edge.label;
            edgeLabels.push(label);
            continue;
        }
        const dx = to.x - from.x;
        const dy = to.y - from.y;
        const length = Math.hypot(dx, dy) || 1;
        const nx = -dy / length;
        const ny = dx / length;
        const startX = from.x + dx / length * 20;
        const startY = from.y + dy / length * 20;
        const endX = to.x - dx / length * 23;
        const endY = to.y - dy / length * 23;
        const controlX = (from.x + to.x) / 2 + nx * offset;
        const controlY = (from.y + to.y) / 2 + ny * offset;
        const path = svgElement('path', {
            d: `M ${startX} ${startY} Q ${controlX} ${controlY} ${endX} ${endY}`,
            class: 'voice-graph-edge',
            'marker-end': `url(#${markerId})`
        });
        const pathTitle = svgElement('title');
        pathTitle.textContent = `${edge.label}: v${edge.from} to v${edge.to}`;
        path.appendChild(pathTitle);
        svg.appendChild(path);
        const label = svgElement('text', {
            x: controlX, y: controlY - 3, class: 'voice-graph-edge-label'
        });
        label.textContent = shortLabel[edge.label] || edge.label;
        edgeLabels.push(label);
    }

    for (const voice of graph.nodes) {
        const point = layout.position.get(voice);
        const node = svgElement('g', {
            class: `voice-graph-node${voice === graph.root ? ' root' : ''}`,
            transform: `translate(${point.x} ${point.y})`
        });
        node.appendChild(svgElement('circle', { r: 18 }));
        const label = svgElement('text');
        label.textContent = `v${voice}`;
        node.appendChild(label);
        svg.appendChild(node);
    }
    for (const label of edgeLabels) svg.appendChild(label);
    container.appendChild(svg);
    output.appendChild(container);
    if (shouldFollow) output.scrollTop = output.scrollHeight;
}

function handleVoiceGraphText(text) {
    if (!text) {
        printToTerminal('Error: voice graph unavailable', 'error');
        return;
    }
    if (text.startsWith('#')) {
        printToTerminal(text, 'error');
        return;
    }
    appendVoiceGraph(parseVoiceGraph(text));
}

function showVoiceGraph(voice = 0, depth = 0) {
    if (!ensureBooted()) return;
    if (!Number.isInteger(voice) || voice < 0 || voice >= nvoices ||
        !Number.isInteger(depth) || depth < 0) {
        printToTerminal('Usage: -graph [voice [depth]]', 'error');
        return;
    }
    if ((useWorklet || workletReady || (!workletFailed && workletNode)) && workletNode) {
        workletNode.port.postMessage({ type: 'graph', voice, depth });
        return;
    }
    if (typeof Module === 'undefined' || typeof Module._skred_voice_graph !== 'function') {
        printToTerminal('Error: voice graph is not supported by this engine build', 'error');
        return;
    }
    try {
        const ptr = Module._skred_voice_graph(voice, 1, depth);
        if (!ptr) throw new Error('voice graph unavailable');
        const text = Module.UTF8ToString(ptr).trim();
        handleVoiceGraphText(text);
    } catch (error) {
        printToTerminal(`Error: ${error.message}`, 'error');
    }
}

function wasmHeapU8() {
    return typeof Module !== "undefined" ?
        (Module.HEAPU8 || globalThis.HEAPU8) : null;
}

let workletNode = null;
let workletAudioContext = null;
let useWorklet = false;
let workletReady = false;
let workletFailed = false;
let workletInitAttempted = false;
let engineFeatures = "";

let scopeSplitter = null;
let scopeAnalyserL = null;
let scopeAnalyserR = null;
let scopeConnected = false;
let scopeOpen = false;
let wavesOpen = false;
let scopeViewMode = 'wave'; // 'wave' | 'xy'
let scopeModeXY = false;
let scopeFrozen = false;
let scopeZoom = 1;
const SCOPE_ZOOM_LEVELS = [0.0625, 0.125, 0.25, 0.5, 1, 2, 4, 8];
let scopeGain = 1;
let scopeChannel = 'LR';     // 'L' | 'R' | 'LR' | 'DIFF'
let scopeTapSource = 0;      // 0=Master, 1=Voice, 2=Delay, 3=Track, 4=Input
let scopeTapIndex = 0;
let scopeTrigMode = 'rise';  // 'rise' | 'fall' | 'free'
let scopeTrigLevel = 0;      // -0.8 .. 0.8
let scopePersist = 0;        // 0 | 0.65 | 0.86
let scopeRafId = 0;
let scopeLastDraw = 0;
let scopeWasSilent = false;
const SCOPE_FFT_SIZE = 16384;
const scopeBufL = new Float32Array(SCOPE_FFT_SIZE);
const scopeBufR = new Float32Array(SCOPE_FFT_SIZE);

let legacyApiLoading = false;
let legacyApiReady = false;
function loadLegacySkredApi() {
    if (legacyApiReady || legacyApiLoading) return;
    legacyApiLoading = true;
    window.Module = window.Module || {};
    if (!window.Module.locateFile) {
        window.Module.locateFile = function(p) {
            return (typeof p === "string" && p.endsWith(".wasm")) ? `${p}?v=7.0.0` : p;
        };
    }
    const prevInit = window.Module.onRuntimeInitialized;
    window.Module.onRuntimeInitialized = function() {
        legacyApiReady = true;
        if (typeof prevInit === "function") prevInit();
        if (typeof setSkredVersionFromWasm === "function") setSkredVersionFromWasm();
        if (workletFailed && !running) ensureBooted();
    };
    const s = document.createElement("script");
    s.src = "skred_api.js?v=7.0.0";
    s.async = true;
    document.head.appendChild(s);
}

async function initAudioWorklet() {
    if (workletInitAttempted) return;
    workletInitAttempted = true;
    if (typeof window === "undefined" || !window.AudioContext || !window.AudioWorkletNode) {
        workletFailed = true;
        loadLegacySkredApi();
        return;
    }
    if ('audioSession' in navigator) {
        try { navigator.audioSession.type = 'playback'; } catch (e) {}
    }
    try {
        const AudioCtx = window.AudioContext || window.webkitAudioContext;
        workletAudioContext = new AudioCtx({ latencyHint: "interactive" });
        workletAudioContext.addEventListener("statechange", () => {
            updateAudioStatus();
        });

        await workletAudioContext.audioWorklet.addModule("skred_worklet_processor.js?v=7.0.0");
        const resp = await fetch("skred_worklet_engine.wasm?v=7.0.0");
        if (!resp.ok) throw new Error(`HTTP ${resp.status}`);
        const wasmBinary = await resp.arrayBuffer();

        workletNode = new AudioWorkletNode(workletAudioContext, "skred-worklet-processor", {
            numberOfInputs: 1,
            numberOfOutputs: 2,
            outputChannelCount: [2, 2],
            processorOptions: {
                wasmBinary: wasmBinary.slice ? wasmBinary.slice(0) : wasmBinary,
                sampleRate: workletAudioContext.sampleRate
            }
        });

        // Always also post the binary via message port as a robust fallback for browsers that
        // drop or do not clone ArrayBuffers in processorOptions (e.g. Firefox, iOS Safari)
        workletNode.port.postMessage({
            type: "init",
            wasmBinary: wasmBinary.slice ? wasmBinary.slice(0) : wasmBinary,
            sampleRate: workletAudioContext.sampleRate
        });

        workletNode.port.onmessage = (event) => {
            const data = event.data;
            if (!data) return;
            if (data.type === "ready") {
                workletReady = true;
                useWorklet = true;
                running = 1;
                updateAudioStatus();
                setSkredVersion(data.version || "7.0.0");
                workletNode.port.postMessage({ type: "cmd", text: "limit 1 -1" });
                workletNode.port.postMessage({ type: "features" });
                if (typeof scheduleSeqSnapshot === "function") scheduleSeqSnapshot(250);
                if (typeof syncBoundPadsToEngine === "function") syncBoundPadsToEngine();
                if (typeof onWaveEngineReady === "function") onWaveEngineReady();
                if (typeof applyScopeTapSource === "function") applyScopeTapSource();
            } else if (data.type === "seq_snapshot") {
                if (typeof handleSeqSnapshot === "function") handleSeqSnapshot(data);
            } else if (data.type === "wave_preview") {
                if (typeof handleWavePreviewMsg === "function") handleWavePreviewMsg(data);
            } else if (data.type === "wave_list_user") {
                if (typeof handleWaveListUserMsg === "function") handleWaveListUserMsg(data);
            } else if (data.type === "pattern_steps") {
                if (typeof handlePatternStepsMsg === "function") handlePatternStepsMsg(data);
            } else if (data.type === "pattern_edit_result") {
                if (typeof handlePatternEditResultMsg === "function") handlePatternEditResultMsg(data);
            } else if (data.type === "events" && Array.isArray(data.events)) {
                if (typeof handleControlEvents === "function") handleControlEvents(data.events);
            } else if (data.type === "file_data") {
                if (typeof resolvePendingWorkletRead === "function") {
                    resolvePendingWorkletRead(data);
                }
            } else if (data.type === "log_lines" && Array.isArray(data.lines)) {
                handleEngineLogLines(data.lines);
            } else if (data.type === "log") {
                if (data.text) {
                    printToTerminal(data.text, 'info');
                    if (typeof aiCaptureLog === "function") aiCaptureLog(data.text);
                    if (typeof handleVoiceStatusLogLine === 'function') {
                        String(data.text).split(/\r?\n/).forEach(handleVoiceStatusLogLine);
                    }
                }
            } else if (data.type === "features") {
                engineFeatures = (data.text || "").trim();
            } else if (data.type === "graph") {
                handleVoiceGraphText(data.text);
            } else if (data.type === "voice_status") {
                if (data.text && typeof handleVoiceStatusLogLine === 'function') {
                    handleVoiceStatusLogLine(data.text);
                }
            } else if (data.type === "voice_status_unsupported") {
                if (typeof sendSkredUiCommand === 'function') {
                    sendSkredUiCommand(`v${data.voice | 0} ?`);
                }
            } else if (data.type === "error") {
                console.warn("[SkredWorklet] Runtime error, falling back to main-thread engine:", data.error);
                useWorklet = false;
                workletReady = false;
                workletFailed = true;
                workletNode = null;
                running = 0;
                loadLegacySkredApi();
                ensureBooted();
            }
        };

        workletNode.connect(workletAudioContext.destination, 0, 0);
        initScopeNodes();
        if (typeof connectActiveAudioInputToWorklet === 'function') connectActiveAudioInputToWorklet();
        updateAudioStatus();
    } catch (err) {
        console.warn("[SkredWorklet] Init failed, falling back to main-thread engine:", err);
        useWorklet = false;
        workletReady = false;
        workletFailed = true;
        workletNode = null;
        loadLegacySkredApi();
    }
}
const skbPlayerState = {
    active: false,
    mod: null,
    handle: 0,
    audioCtx: null,
    procNode: null,
    outPtr: 0,
    evtI6Ptr: 0,
    evtD3Ptr: 0,
    evtTimer: 0,
    block: 1024,
    playing: false,
    initPromise: null,
};

function _isSkbBootUrl() {
    try {
        const sp = new URLSearchParams(location.search);
        const specs = [sp.get('play'), sp.get('sk'), sp.get('demo'), sp.get('load'), location.hash];
        return specs.some(s => typeof s === 'string' && /\.skb(\b|\?|#|$)/i.test(s));
    } catch (e) { return false; }
}

async function ensureSkbPlayerModule() {
    if (skbPlayerState.mod) return skbPlayerState.mod;
    if (!skbPlayerState.initPromise) {
        skbPlayerState.initPromise = import('./skred_player.js').then(m => m.default());
    }
    skbPlayerState.mod = await skbPlayerState.initPromise;
    return skbPlayerState.mod;
}

function ensureSkbPlayerAudio() {
    if (!skbPlayerState.audioCtx) {
        const AudioCtx = window.AudioContext || window.webkitAudioContext;
        skbPlayerState.audioCtx = new AudioCtx({ latencyHint: "interactive" });
        workletAudioContext = skbPlayerState.audioCtx;
    }
    if (!skbPlayerState.handle && skbPlayerState.mod) {
        const mod = skbPlayerState.mod;
        skbPlayerState.handle = mod._skred_player_open(skbPlayerState.audioCtx.sampleRate);
        skbPlayerState.outPtr = mod._malloc(skbPlayerState.block * 2 * 4);
        skbPlayerState.evtI6Ptr = mod._malloc(6 * 4);
        skbPlayerState.evtD3Ptr = mod._malloc(3 * 8);
        if (!skbPlayerState.evtTimer) {
            skbPlayerState.evtTimer = setInterval(() => {
                if (!skbPlayerState.active || !skbPlayerState.mod || !skbPlayerState.handle || !skbPlayerState.evtI6Ptr) return;
                const m = skbPlayerState.mod;
                const base = skbPlayerState.evtI6Ptr >> 2;
                let refresh = false;
                while (m._skred_player_poll_event(skbPlayerState.handle, skbPlayerState.evtI6Ptr, skbPlayerState.evtD3Ptr)) {
                    const type = m.HEAP32[base];
                    if (type === 17 || type === 18) refresh = true;
                }
                if (refresh) publishSkbSnapshot();
            }, 80);
        }
        skbPlayerState.procNode = skbPlayerState.audioCtx.createScriptProcessor(skbPlayerState.block, 0, 2);
        skbPlayerState.procNode.onaudioprocess = (ev) => {
            const L = ev.outputBuffer.getChannelData(0);
            const R = ev.outputBuffer.getChannelData(1);
            if (!skbPlayerState.handle) { L.fill(0); R.fill(0); return; }
            mod._skred_player_render(skbPlayerState.handle, skbPlayerState.outPtr, skbPlayerState.block);
            const base = skbPlayerState.outPtr >> 2;
            const heap = mod.HEAPF32;
            for (let i = 0; i < skbPlayerState.block; i++) {
                L[i] = heap[base + i * 2];
                R[i] = heap[base + i * 2 + 1];
            }
        };
        skbPlayerState.procNode.connect(skbPlayerState.audioCtx.destination);
    }
    if (skbPlayerState.audioCtx.state === 'suspended') {
        try { skbPlayerState.audioCtx.resume(); } catch (e) {}
    }
}

function publishSkbSnapshot() {
    if (!skbPlayerState.mod || !skbPlayerState.handle || typeof handleSeqSnapshot !== 'function') return;
    const mod = skbPlayerState.mod;
    const h = skbPlayerState.handle;
    const active = mod._skred_player_active_scene(h);
    const scenes = [];
    for (let s = 0; s < 32; s++) {
        const tp = mod._skred_player_scene_title(h, s);
        const title = tp ? mod.UTF8ToString(tp) : '';
        if (!title && s !== active) continue;
        scenes.push({ id: s, name: title || `Scene ${s}`, loops: 0, next: -1 });
    }
    handleSeqSnapshot({
        activeScene: active,
        queuedScene: -1,
        songActive: skbPlayerState.playing ? 1 : 0,
        scenes,
        patterns: [],
        racks: [],
    });
}

function handleSkbPlayerCommand(cmd) {
    const mod = skbPlayerState.mod;
    const h = skbPlayerState.handle;
    if (!mod || !h) return false;
    const c = (cmd || '').trim();
    if (/^(play|Z!)$/i.test(c) || /\bZ!\b/.test(c)) {
        ensureSkbPlayerAudio();
        const mScene = c.match(/scene\/now\s+(\d+)/i);
        if (mScene) mod._skred_player_scene_now(h, parseInt(mScene[1], 10));
        mod._skred_player_set_playing(h, 1);
        skbPlayerState.playing = true;
        publishSkbSnapshot();
        return true;
    }
    if (/^(stop|Z0)$/i.test(c)) {
        mod._skred_player_stop(h);
        skbPlayerState.playing = false;
        publishSkbSnapshot();
        return true;
    }
    if (/^(pause|Z2)$/i.test(c)) {
        mod._skred_player_set_playing(h, 0);
        skbPlayerState.playing = false;
        publishSkbSnapshot();
        return true;
    }
    const mSc = c.match(/scene\/now\s+(\d+)/i);
    if (mSc) {
        ensureSkbPlayerAudio();
        mod._skred_player_scene_now(h, parseInt(mSc[1], 10));
        mod._skred_player_set_playing(h, 1);
        skbPlayerState.playing = true;
        publishSkbSnapshot();
        return true;
    }
    const mVol = c.match(/\bV\s+(-?\d+(?:\.\d+)?)/);
    if (mVol) {
        mod._skred_player_set_volume(h, parseFloat(mVol[1]));
        return true;
    }
    return true;
}

if (!_isSkbBootUrl()) {
    initAudioWorklet();
} else {
    ensureSkbPlayerModule().catch(err => console.error('[SKB Player] init failed:', err));
}

let audioEverStarted = false;
let _audioResumeBannerTimer = null;

function handlePotentialIosAudioInterrupt() {
    if (!audioEverStarted || !workletAudioContext) return;
    const st = workletAudioContext.state;
    if (st === 'running') {
        if (_audioResumeBannerTimer) { clearTimeout(_audioResumeBannerTimer); _audioResumeBannerTimer = null; }
        const banner = document.getElementById('audio-unlock-banner');
        if (banner && banner.dataset.iosResume === '1') {
            banner.classList.remove('visible');
            delete banner.dataset.iosResume;
        }
        return;
    }
    if (st === 'suspended' || st === 'interrupted') {
        if ('audioSession' in navigator) {
            try { navigator.audioSession.type = 'playback'; } catch (e) {}
        }
        workletAudioContext.resume().then(() => updateAudioStatus()).catch(() => {});
        if (_audioResumeBannerTimer) clearTimeout(_audioResumeBannerTimer);
        _audioResumeBannerTimer = setTimeout(() => {
            _audioResumeBannerTimer = null;
            if (!workletAudioContext) return;
            const cur = workletAudioContext.state;
            if (cur === 'suspended' || cur === 'interrupted') {
                const banner = document.getElementById('audio-unlock-banner');
                if (banner) banner.dataset.iosResume = '1';
                if (typeof showAudioUnlockBanner === 'function') {
                    showAudioUnlockBanner('Audio paused by iOS — tap to resume', () => {
                        updateAudioStatus();
                    });
                }
            }
        }, 200);
    }
}

document.addEventListener('visibilitychange', () => {
    if (!document.hidden) handlePotentialIosAudioInterrupt();
});

function updateAudioStatus() {
    if (!statusSpan) return;
    statusSpan.classList.remove('audio-on', 'audio-paused');
    if (useWorklet && workletAudioContext) {
        const state = workletAudioContext.state;
        if (state === "running") {
            audioEverStarted = true;
            statusSpan.innerText = "ON";
            statusSpan.title = `Audio ON — AudioWorklet (${workletAudioContext.sampleRate} Hz)`;
            statusSpan.style.cursor = "default";
            statusSpan.classList.add('audio-on');
            const banner = document.getElementById('audio-unlock-banner');
            if (banner && banner.dataset.iosResume === '1') {
                banner.classList.remove('visible');
                delete banner.dataset.iosResume;
            }
        } else if (state === "suspended" || state === "interrupted") {
            statusSpan.innerText = "TAP";
            statusSpan.title = "Audio paused — tap here to start audio";
            statusSpan.style.cursor = "pointer";
            statusSpan.classList.add('audio-paused');
            if (audioEverStarted && !document.hidden) handlePotentialIosAudioInterrupt();
        } else {
            statusSpan.innerText = "OFF";
            statusSpan.title = "Audio off — click to start";
            statusSpan.style.cursor = "pointer";
        }
    } else if (running) {
        audioEverStarted = true;
        statusSpan.innerText = "ON";
        statusSpan.title = `Audio ON (${nvoices} voices, ${bufsize} frames)`;
        statusSpan.style.cursor = "default";
        statusSpan.classList.add('audio-on');
    } else {
        statusSpan.innerText = "OFF";
        statusSpan.title = "Audio off — click to start";
        statusSpan.style.cursor = "pointer";
    }
}

function unlockAudio() {
    if ('audioSession' in navigator) {
        try { navigator.audioSession.type = 'playback'; } catch (e) {}
    }
    if (workletAudioContext) {
        if (workletAudioContext.state === "suspended" || workletAudioContext.state === "interrupted") {
            workletAudioContext.resume().then(() => {
                updateAudioStatus();
            }).catch(() => {});
            try {
                const buf = workletAudioContext.createBuffer(1, 1, workletAudioContext.sampleRate);
                const src = workletAudioContext.createBufferSource();
                src.buffer = buf;
                src.connect(workletAudioContext.destination);
                src.start(0);
            } catch (e) {}
        }
    }
}
window.addEventListener("pointerdown", unlockAudio, { passive: true });
window.addEventListener("pointerup", unlockAudio, { passive: true });
window.addEventListener("touchstart", unlockAudio, { passive: true });
window.addEventListener("touchend", unlockAudio, { passive: true });
window.addEventListener("click", unlockAudio, { passive: true });
window.addEventListener("keydown", unlockAudio, { passive: true });
document.addEventListener("visibilitychange", () => {
    if (document.visibilityState === "visible") {
        unlockAudio();
        updateAudioStatus();
    }
});
statusSpan.addEventListener("click", (e) => {
    e.stopPropagation();
    unlockAudio();
});
statusSpan.addEventListener("touchend", (e) => {
    e.stopPropagation();
    unlockAudio();
});

cmdInput.addEventListener('keydown', (e) => {
    if (e.key === 'Enter') {
        const rawCmd = cmdInput.value.trim();
        if (!rawCmd) return;
        markUserReplAction();
        if (commandHistory[commandHistory.length - 1] !== rawCmd) {
            commandHistory.push(rawCmd);
            if (commandHistory.length > 80) commandHistory = commandHistory.slice(-80);
            try { localStorage.setItem('skred_cmd_history_v1', JSON.stringify(commandHistory)); } catch (_) {}
        }
        historyIndex = -1;
        printToTerminal(rawCmd, 'dim');
        processCommand(rawCmd);
        cmdInput.value = '';
    } 
    else if (e.key === 'ArrowUp') {
        if (commandHistory.length > 0) {
            if (historyIndex === -1) historyIndex = commandHistory.length - 1;
            else if (historyIndex > 0) historyIndex--;
            cmdInput.value = commandHistory[historyIndex];
            setTimeout(() => cmdInput.setSelectionRange(cmdInput.value.length, cmdInput.value.length), 0);
        }
        e.preventDefault();
    } 
    else if (e.key === 'ArrowDown') {
        if (historyIndex !== -1) {
            if (historyIndex < commandHistory.length - 1) {
                historyIndex++;
                cmdInput.value = commandHistory[historyIndex];
            } else {
                historyIndex = -1;
                cmdInput.value = '';
            }
        }
        e.preventDefault();
    }
    else if (e.key === 'Tab') {
        e.preventDefault();
        const cursor = cmdInput.selectionStart;
        const text = cmdInput.value;
        const textBefore = text.slice(0, cursor);
        const textAfter = text.slice(cursor);

        const match = textBefore.match(/([^\s\[\]\(\);,]+)$/);
        if (!match) {
            printToTerminalDirect("Type a command prefix (e.g. rack, cut, delay, v, -restart) and press Tab", "dim");
            return;
        }

        const prefix = match[1];
        const tokenStart = match.index;

        let rawMatches = typeof skodeComplete === "function" ? skodeComplete(prefix) : [];
        if (rawMatches.length === 0) {
            return;
        }

        // Deduplicate alias pairs sharing the same canonical opcode (e.g. song/cue vs song_cue)
        // unless the user explicitly typed an underscore prefix.
        let matches = rawMatches;
        if (!prefix.includes('_') && typeof skodeGetInfo === "function") {
            const rankCand = (cmd) => {
                let s = 0;
                if (cmd === prefix) s += 1000;
                if (cmd.includes('/')) s += 40;
                if (!cmd.includes('_')) s += 30;
                if (cmd.endsWith('_alt')) s -= 25;
                s -= cmd.length;
                return s;
            };
            const byCanon = new Map();
            const order = [];
            for (const cmd of rawMatches) {
                const info = skodeGetInfo(cmd);
                const key = (info && info.canon) ? `c:${info.canon}` : `n:${cmd}`;
                if (!byCanon.has(key)) {
                    byCanon.set(key, cmd);
                    order.push(key);
                } else if (rankCand(cmd) > rankCand(byCanon.get(key))) {
                    byCanon.set(key, cmd);
                }
            }
            matches = order.map(k => byCanon.get(k));
        }

        if (matches.length === 1) {
            const completed = matches[0] + " ";
            cmdInput.value = textBefore.slice(0, tokenStart) + completed + textAfter;
            const newCursor = tokenStart + completed.length;
            cmdInput.setSelectionRange(newCursor, newCursor);
            return;
        }

        const common = typeof skodeCommonPrefix === "function" ? skodeCommonPrefix(matches) : prefix;
        if (common.length > prefix.length) {
            cmdInput.value = textBefore.slice(0, tokenStart) + common + textAfter;
            const newCursor = tokenStart + common.length;
            cmdInput.setSelectionRange(newCursor, newCursor);
        } else {
            printToTerminalDirect(`Matching commands (${matches.length}):`, 'dim');
            if (matches.length <= 16) {
                const colW = Math.min(24, Math.max(10, ...matches.map(m => m.length))) + 2;
                for (let i = 0; i < matches.length; i++) {
                    const info = typeof skodeGetInfo === "function" ? skodeGetInfo(matches[i]) : null;
                    const execTag = (info && info.exec) ? `[${info.exec === 'rt' ? 'RT' : (info.exec === 'hyb' ? 'RT+' : 'IMM')}] ` : "";
                    const descStr = (info && info.summary) ? ` - ${execTag}${info.summary}` : "";
                    printToTerminalDirect(`  ${matches[i].padEnd(colW, ' ')}${descStr}`, 'system');
                }
            } else {
                const colW = Math.min(22, Math.max(12, ...matches.map(m => m.length))) + 2;
                const perRow = Math.max(2, Math.floor(72 / colW));
                let line = "  ";
                for (let i = 0; i < matches.length; i++) {
                    line += matches[i].padEnd(colW, ' ');
                    if ((i + 1) % perRow === 0 || i === matches.length - 1) {
                        printToTerminalDirect(line.trimEnd(), 'system');
                        line = "  ";
                    }
                }
            }
        }
    }
});
cmdInput.addEventListener('focus', unlockAudio);

function ensureBooted() {
    unlockAudio();
    if (running) {
        return true;
    }
    if (!workletFailed && (workletReady || workletNode) && workletAudioContext) {
        useWorklet = true;
        running = 1;
        updateAudioStatus();
        return true;
    }
    if (!workletFailed) {
        return false;
    }
    if (typeof Module === "undefined" || typeof Module._skred_start !== "function") {
        loadLegacySkredApi();
        return false;
    }
    try {
        const result = Module._skred_start(bufsize, nvoices, 0); 
        statusSpan.innerText = `AUDIO ON ${nvoices} ${bufsize}`;
        const ptr = Module._skred_features();
        engineFeatures = ptr ? Module.UTF8ToString(ptr).trim() : "";
        Module.ccall('skred_command', null, ['string'], ["limit 1 -1"]);
        Module.ccall('skred_command', null, ['string'], ["log 1"]);
        centerSpan.innerText = "log 1";
        running = 1;
        return true;
    } catch(e) {
        printToTerminal(`Error: Could not boot.`, 'error');
        return false;
    }
}

let lastRecordedFile = null;

function saveRecordedFile(requestedName) {
    const fs = window.FS || (typeof Module !== 'undefined' ? Module.FS : null);
    if (!fs) {
        const err = "Error: FS object not found on window or Module.";
        console.error(err);
        printToTerminal(err, "error");
        return false;
    }

    let targetName = requestedName ? requestedName.trim() : null;
    if (targetName && targetName.startsWith('[') && targetName.endsWith(']')) {
        targetName = targetName.slice(1, -1).trim();
    }
    if (!targetName) {
        targetName = lastRecordedFile;
    }

    function findFileInFS(name) {
        if (!name) return null;
        const candidates = [
            name,
            '/' + name,
            name.startsWith('/') ? name.slice(1) : '/' + name
        ];
        for (const p of candidates) {
            try {
                const stat = fs.stat(p);
                if (stat && !fs.isDir(stat.mode)) {
                    return p;
                }
            } catch (e) {}
        }
        return null;
    }

    let virtualPath = findFileInFS(targetName);

    // If not found by specific name, scan '/' for any .wav files
    if (!virtualPath) {
        try {
            const files = fs.readdir('/');
            const wavFiles = [];
            for (const f of files) {
                if (f === '.' || f === '..') continue;
                try {
                    const p = '/' + f;
                    const stat = fs.stat(p);
                    if (stat && !fs.isDir(stat.mode) && f.toLowerCase().endsWith('.wav')) {
                        wavFiles.push({ path: p, name: f, mtime: stat.mtime });
                    }
                } catch (e) {}
            }
            if (wavFiles.length > 0) {
                wavFiles.sort((a, b) => b.mtime - a.mtime);
                virtualPath = wavFiles[0].path;
                targetName = wavFiles[0].name;
            }
        } catch (e) {}
    }

    if (!virtualPath) {
        const msg = "No recorded file found in virtual filesystem. Record first using [filename.wav] /rg then /rs";
        console.warn(msg);
        printToTerminal(msg, "error");
        return false;
    }

    let saveAsName = targetName ? targetName.split('/').pop() : virtualPath.split('/').pop();
    if (!saveAsName.toLowerCase().endsWith('.wav')) {
        saveAsName += '.wav';
    }

    try {
        const fileData = fs.readFile(virtualPath, { encoding: 'binary' });
        if (!fileData || fileData.length === 0) {
            printToTerminal(`Warning: ${virtualPath} is empty (0 bytes). Did you run /rs to finish recording?`, "error");
        }
        const blob = new Blob([fileData], { type: 'audio/wav' });
        const url = URL.createObjectURL(blob);
        const a = document.createElement('a');
        a.href = url;
        a.download = saveAsName;
        document.body.appendChild(a);
        a.click();
        a.remove();
        URL.revokeObjectURL(url);

        const successMsg = `Downloaded ${virtualPath} as ${saveAsName} (${fileData.length} bytes)`;
        console.log(successMsg);
        printToTerminal(successMsg, "system");
        return true;
    } catch (err) {
        const errMsg = `Failed to read ${virtualPath} from virtual filesystem: ${err.message || err}`;
        console.error(errMsg, err);
        printToTerminal(errMsg, "error");
        return false;
    }
}

// ==========================================
// Host Audio & MIDI Device Management
// ==========================================
let audioDevices = { outputs: [], inputs: [] };
let activeAudioOutIdx = -1;
let activeAudioInIdx = -1;
let activeAudioInStream = null;
let activeAudioInSource = null;
let activeAudioInChannels = 0;
let audioInAnalyser = null;
let audioInMeterData = null;
let audioInMeterRafId = 0;

function stopAudioInMeterLoop() {
    if (audioInMeterRafId) {
        cancelAnimationFrame(audioInMeterRafId);
        audioInMeterRafId = 0;
    }
    const fill = document.getElementById('wave-ain-meter-fill');
    const wrap = document.getElementById('wave-ain-meter-wrap');
    if (fill) fill.style.width = '0%';
    if (wrap) wrap.classList.remove('is-clipping');
}

function drawAudioInMeterFrame() {
    audioInMeterRafId = 0;
    if (!wavesOpen || !activeAudioInStream || !audioInAnalyser || !audioInMeterData) {
        stopAudioInMeterLoop();
        return;
    }
    try {
        audioInAnalyser.getFloatTimeDomainData(audioInMeterData);
        let peak = 0;
        for (let i = 0; i < audioInMeterData.length; i++) {
            const a = Math.abs(audioInMeterData[i]);
            if (a > peak) peak = a;
        }
        // Smooth perceptual scale (approx -48dB..0dB mapped to 0..100%)
        const pct = peak > 0.002 ? Math.min(100, Math.max(2, Math.pow(peak, 0.55) * 100)) : 0;
        const fill = document.getElementById('wave-ain-meter-fill');
        const wrap = document.getElementById('wave-ain-meter-wrap');
        if (fill) fill.style.width = `${pct.toFixed(1)}%`;
        if (wrap) wrap.classList.toggle('is-clipping', peak >= 0.96);
    } catch (_) {}
    audioInMeterRafId = requestAnimationFrame(drawAudioInMeterFrame);
}

function startAudioInMeterLoop() {
    if (!wavesOpen || !activeAudioInStream || !audioInAnalyser) {
        stopAudioInMeterLoop();
        return;
    }
    if (!audioInMeterRafId) {
        audioInMeterRafId = requestAnimationFrame(drawAudioInMeterFrame);
    }
}

function disconnectAudioInputSource() {
    stopAudioInMeterLoop();
    if (activeAudioInSource) {
        try { activeAudioInSource.disconnect(); } catch (_) {}
        activeAudioInSource = null;
    }
    if (audioInAnalyser) {
        try { audioInAnalyser.disconnect(); } catch (_) {}
        audioInAnalyser = null;
    }
    audioInMeterData = null;
}

function connectActiveAudioInputToWorklet() {
    disconnectAudioInputSource();
    if (!activeAudioInStream || !workletAudioContext || !workletNode) return false;
    try {
        activeAudioInSource = workletAudioContext.createMediaStreamSource(activeAudioInStream);
        activeAudioInSource.connect(workletNode);
        audioInAnalyser = workletAudioContext.createAnalyser();
        audioInAnalyser.fftSize = 256;
        audioInAnalyser.smoothingTimeConstant = 0.4;
        audioInMeterData = new Float32Array(audioInAnalyser.fftSize);
        activeAudioInSource.connect(audioInAnalyser);
        startAudioInMeterLoop();
        return true;
    } catch (err) {
        console.warn("Failed to connect audio input stream to worklet:", err);
        return false;
    }
}

function updateWaveAudioInUi() {
    const sel = document.getElementById('wave-ain-select');
    const monBtn = document.getElementById('wave-ain-mon-btn');
    const chHint = document.getElementById('wave-ain-ch-hint');
    if (sel) {
        const curVal = activeAudioInStream && activeAudioInIdx >= 0 ? String(activeAudioInIdx) : 'off';
        sel.innerHTML = '';
        const offOpt = document.createElement('option');
        offOpt.value = 'off';
        offOpt.textContent = 'Off';
        sel.appendChild(offOpt);
        if (audioDevices.inputs.length === 0) {
            const defOpt = document.createElement('option');
            defOpt.value = '0';
            defOpt.textContent = 'Default Input (Enable...)';
            sel.appendChild(defOpt);
        } else {
            audioDevices.inputs.forEach((dev, idx) => {
                const opt = document.createElement('option');
                opt.value = String(idx);
                opt.textContent = dev.label || (idx === 0 ? 'Default Input (Enable...)' : `Audio Input ${idx}`);
                sel.appendChild(opt);
            });
        }
        if (activeAudioInStream && activeAudioInIdx >= 0) {
            sel.value = curVal;
        } else {
            sel.value = 'off';
        }
    }
    if (monBtn && typeof getWaveTargetVoice === 'function') {
        const v = getWaveTargetVoice();
        const isMon = !!(typeof waveBrowserState !== 'undefined' && waveBrowserState.monitoringVoice);
        monBtn.textContent = isMon ? `In \u2192 ${waveBrowserState.monitoringVoice}` : `In \u2192 ${v}`;
        monBtn.classList.toggle('active', isMon);
        monBtn.title = isMon
            ? `Stop live audio input monitor on ${waveBrowserState.monitoringVoice} (${waveBrowserState.monitoringVoice} l0)`
            : `Monitor live audio input (w7) through ${v} (${v} w7 l1)`;
    }
    if (chHint) {
        if (activeAudioInStream) {
            chHint.textContent = activeAudioInChannels >= 2 ? '2ch w7/w8' : '1ch w7';
        } else {
            chHint.textContent = 'w7/w8';
        }
    }
    if (activeAudioInStream && audioInAnalyser) {
        startAudioInMeterLoop();
    } else {
        stopAudioInMeterLoop();
    }
}

if (navigator.mediaDevices && typeof navigator.mediaDevices.addEventListener === 'function') {
    navigator.mediaDevices.addEventListener('devicechange', () => {
        refreshAudioDevices(true);
    });
}

async function refreshAudioDevices(quiet = false) {
    if (!navigator.mediaDevices || !navigator.mediaDevices.enumerateDevices) {
        if (!quiet) printToTerminal("Error: Audio device enumeration is not supported in this browser.", "error");
        return;
    }
    try {
        const devices = await navigator.mediaDevices.enumerateDevices();
        audioDevices.outputs = devices.filter(d => d.kind === "audiooutput");
        audioDevices.inputs = devices.filter(d => d.kind === "audioinput");
        if (activeAudioInStream) {
            const tracks = activeAudioInStream.getAudioTracks();
            const devId = tracks[0] && tracks[0].getSettings ? tracks[0].getSettings().deviceId : '';
            if (devId) {
                const foundIdx = audioDevices.inputs.findIndex(d => d.deviceId === devId);
                if (foundIdx >= 0) activeAudioInIdx = foundIdx;
            }
        }
        updateWaveAudioInUi();

        if (!quiet) {
            printToTerminal("# output devices", "info");
            if (audioDevices.outputs.length === 0) {
                printToTerminal("  (default system output)", "system");
            } else {
                audioDevices.outputs.forEach((dev, idx) => {
                    const label = dev.label || `Audio Output ${idx}`;
                    const mark = idx === activeAudioOutIdx ? " [*]" : "";
                    printToTerminal(`  ${idx} = ${label}${mark}`, "system");
                });
            }

            printToTerminal("# input devices", "info");
            if (audioDevices.inputs.length === 0) {
                printToTerminal("  (none found or permission needed)", "system");
            } else {
                audioDevices.inputs.forEach((dev, idx) => {
                    const label = dev.label || `Audio Input ${idx}`;
                    const mark = idx === activeAudioInIdx ? " [*]" : "";
                    printToTerminal(`  ${idx} = ${label}${mark}`, "system");
                });
            }
        }
    } catch (err) {
        if (!quiet) printToTerminal(`Error refreshing audio devices: ${err.message || err}`, "error");
    }
}

async function selectAudioOutput(idx) {
    if (audioDevices.outputs.length === 0) {
        await refreshAudioDevices(true);
    }
    const dev = audioDevices.outputs[idx];
    if (!dev) {
        printToTerminal(`Error: Audio output device index ${idx} not found. Run -als to view devices.`, "error");
        return;
    }
    if (workletAudioContext && typeof workletAudioContext.setSinkId === "function") {
        try {
            await workletAudioContext.setSinkId(dev.deviceId);
            activeAudioOutIdx = idx;
            printToTerminal(`Audio output set to device ${idx} (${dev.label || dev.deviceId}).`, "system");
        } catch (err) {
            printToTerminal(`Error setting audio output device: ${err.message || err}`, "error");
        }
    } else {
        printToTerminal(`Notice: Output device selection (setSinkId) is not supported by this browser.`, "system");
    }
}

async function selectAudioInput(target) {
    if (target === "off" || target === "-1") {
        disconnectAudioInputSource();
        if (activeAudioInStream) {
            activeAudioInStream.getTracks().forEach(t => t.stop());
            activeAudioInStream = null;
        }
        activeAudioInIdx = -1;
        activeAudioInChannels = 0;
        if (typeof stopWaveAudioInMonitor === 'function') stopWaveAudioInMonitor();
        updateWaveAudioInUi();
        printToTerminal("Audio input disabled.", "system");
        return true;
    }
    const idx = Number(target);
    if (!Number.isInteger(idx) || idx < 0) {
        printToTerminal("Usage: -ain <index|off> (or /ain <index|off>)", "error");
        return false;
    }
    if (audioDevices.inputs.length === 0) {
        await refreshAudioDevices(true);
    }
    const dev = audioDevices.inputs[idx];
    try {
        disconnectAudioInputSource();
        if (activeAudioInStream) {
            activeAudioInStream.getTracks().forEach(t => t.stop());
            activeAudioInStream = null;
        }
        const audioOpts = {
            echoCancellation: false,
            noiseSuppression: false,
            autoGainControl: false,
            channelCount: { ideal: 2 }
        };
        if (dev && dev.deviceId) audioOpts.deviceId = { exact: dev.deviceId };
        activeAudioInStream = await navigator.mediaDevices.getUserMedia({ audio: audioOpts });
        const tracks = activeAudioInStream.getAudioTracks();
        const settings = (tracks[0] && tracks[0].getSettings) ? tracks[0].getSettings() : {};
        activeAudioInChannels = settings.channelCount || 1;
        activeAudioInIdx = idx;
        await refreshAudioDevices(true);
        ensureBooted();
        const connected = connectActiveAudioInputToWorklet();
        updateWaveAudioInUi();
        const updatedLabel = audioDevices.inputs[activeAudioInIdx]
            ? (audioDevices.inputs[activeAudioInIdx].label || `Device ${activeAudioInIdx}`)
            : (dev && dev.label ? dev.label : `Device ${idx}`);
        printToTerminal(`Audio input set to device ${activeAudioInIdx} (${updatedLabel}, ${activeAudioInChannels}ch)${connected ? " -> routed to capture waves (w7/w8)" : " (will connect when audio starts)"}.`, "system");
        return true;
    } catch (err) {
        activeAudioInIdx = -1;
        activeAudioInChannels = 0;
        updateWaveAudioInUi();
        printToTerminal(`Error opening audio input device: ${err.message || err}`, "error");
        return false;
    }
}

let midiAccessInstance = null;
let midiDevices = { inputs: [], outputs: [] };
let activeMidiInput = null;
let activeMidiInputs = [];
let activeMidiOutput = null;
let activeMidiInIdx = -1;
let activeMidiOutIdx = -1;
let midiInputMode = 'off'; // 'off' | 'all' | 'single'
let midiDesiredPort = '';  // saved device name or 'all' or 'off'
let _midiLedTimer = null;
let _midiSaveTimer = null;

try {
    midiDesiredPort = localStorage.getItem('skred_midi_port') || 'off';
} catch (e) { midiDesiredPort = 'off'; }

const MIDI_NOTE_NAMES = ['C', 'C#', 'D', 'D#', 'E', 'F', 'F#', 'G', 'G#', 'A', 'A#', 'B'];
function formatMidiNoteName(num) {
    const n = Math.max(0, Math.min(127, num | 0));
    return MIDI_NOTE_NAMES[n % 12] + (Math.floor(n / 12) - 1);
}

function formatMidiBindingBadge(midi) {
    if (!midi || !midi.type) return '';
    if (midi.type === 'cc') return `CC${midi.cc !== undefined ? midi.cc : midi.num}`;
    if (midi.type === 'bend') return 'BEND';
    if (midi.type === 'note') return formatMidiNoteName(midi.num);
    return '';
}

function formatMidiMsgSummary(bytes) {
    if (!bytes || !bytes.length) return '';
    const st = bytes[0];
    if (st < 0x80) return '';
    const ch = (st & 0x0F) + 1;
    const hi = st & 0xF0;
    const d1 = bytes.length > 1 ? (bytes[1] & 0x7F) : 0;
    const d2 = bytes.length > 2 ? (bytes[2] & 0x7F) : 0;
    if (hi === 0x90 && d2 > 0) return `Ch${ch} ${formatMidiNoteName(d1)} v${d2}`;
    if (hi === 0x80 || (hi === 0x90 && d2 === 0)) return `Ch${ch} ${formatMidiNoteName(d1)} off`;
    if (hi === 0xB0) return `Ch${ch} CC${d1}=${d2}`;
    if (hi === 0xE0) {
        const val = ((d2 << 7) | d1) - 8192;
        const pct = Math.round((val / 8192) * 100);
        return `Ch${ch} Bend ${pct >= 0 ? '+' : ''}${pct}%`;
    }
    if (hi === 0xC0) return `Ch${ch} Prog ${d1}`;
    if (hi === 0xD0) return `Ch${ch} AT ${d1}`;
    if (st === 0xF8) return ''; // don't flood monitor with clock
    return `0x${st.toString(16).toUpperCase()}`;
}

function pulseMidiLed(summary) {
    const led = document.getElementById('ctrl-midi-led');
    const hdrLed = document.getElementById('ctrl-midi-hdr-led');
    if (led) led.classList.add('is-pulse');
    if (hdrLed) hdrLed.classList.add('is-pulse');
    if (led || hdrLed) {
        if (_midiLedTimer) clearTimeout(_midiLedTimer);
        _midiLedTimer = setTimeout(() => {
            if (led) led.classList.remove('is-pulse');
            if (hdrLed) hdrLed.classList.remove('is-pulse');
        }, 130);
    }
    if (summary) {
        const mon = document.getElementById('ctrl-midi-mon');
        if (mon && !(typeof ctrlState !== 'undefined' && ctrlState.learning && ctrlState.learnTarget)) {
            mon.textContent = summary;
        }
    }
}

function detachAllMidiInputs() {
    for (const dev of activeMidiInputs) {
        try { dev.onmidimessage = null; } catch (_) {}
    }
    activeMidiInputs = [];
    if (activeMidiInput) {
        try { activeMidiInput.onmidimessage = null; } catch (_) {}
        activeMidiInput = null;
    }
    activeMidiInIdx = -1;
}

function syncMidiUiControls() {
    const sel = document.getElementById('ctrl-midi-port');
    const led = document.getElementById('ctrl-midi-led');
    const hdrLed = document.getElementById('ctrl-midi-hdr-led');
    const mon = document.getElementById('ctrl-midi-mon');
    const connectedCount = activeMidiInputs.length;
    const ledTitle = connectedCount > 0
        ? `MIDI connected (${midiInputMode === 'all' ? connectedCount + ' input(s)' : (activeMidiInput ? activeMidiInput.name : 'active')})`
        : 'MIDI input disconnected';
    if (led) {
        led.classList.toggle('is-connected', connectedCount > 0);
        led.title = ledTitle;
    }
    if (hdrLed) {
        hdrLed.classList.toggle('is-connected', connectedCount > 0);
        hdrLed.title = ledTitle;
    }
    if (sel) {
        const inputs = midiDevices.inputs || [];
        sel.innerHTML = '';
        const optOff = document.createElement('option');
        optOff.value = 'off';
        optOff.textContent = 'MIDI: Off';
        sel.appendChild(optOff);

        const optAll = document.createElement('option');
        optAll.value = 'all';
        optAll.textContent = inputs.length ? `All Inputs (${inputs.length})` : 'All Inputs (0)';
        sel.appendChild(optAll);

        inputs.forEach((dev, idx) => {
            const opt = document.createElement('option');
            opt.value = `idx:${idx}`;
            opt.textContent = dev.name || `MIDI Input ${idx}`;
            sel.appendChild(opt);
        });

        if (midiInputMode === 'all') {
            sel.value = 'all';
        } else if (midiInputMode === 'single' && activeMidiInIdx >= 0 && activeMidiInIdx < inputs.length) {
            sel.value = `idx:${activeMidiInIdx}`;
        } else {
            sel.value = 'off';
        }
    }
    if (mon && !(typeof ctrlState !== 'undefined' && ctrlState.learning)) {
        if (connectedCount > 0) {
            if (mon.textContent === 'No MIDI' || mon.textContent === 'WebMIDI unsupported') {
                mon.textContent = 'Listening...';
            }
        } else if (!navigator.requestMIDIAccess) {
            mon.textContent = 'WebMIDI unsupported';
        } else {
            mon.textContent = 'No MIDI';
        }
    }
}

function sendRawMidiToEngine(data) {
    if (!data || !data.length) return;
    const bytes = Array.from(data);
    if ((useWorklet || workletReady || (!workletFailed && workletNode)) && workletNode) {
        workletNode.port.postMessage({ type: "midi", bytes: bytes });
    } else if (typeof Module !== "undefined" && typeof Module._skred_midi_inject_raw === "function") {
        const ptr = Module._malloc(bytes.length);
        if (ptr) {
            Module.HEAPU8.set(bytes, ptr);
            Module._skred_midi_inject_raw(ptr, bytes.length);
            Module._free(ptr);
        }
    }
}

function handleIncomingMidiMessage(data) {
    if (!data || !data.length) return;
    const status = data[0];
    if (status < 0x80) return;

    // Ignore Active Sensing / Clock noise in UI LED & Learn
    const isRealtime = (status >= 0xF8);
    if (!isRealtime) {
        pulseMidiLed(formatMidiMsgSummary(data));
    }

    const hi = status & 0xF0;
    const ch = (status & 0x0F) + 1; // 1..16
    const d1 = data.length > 1 ? (data[1] & 0x7F) : 0;
    const d2 = data.length > 2 ? (data[2] & 0x7F) : 0;

    // 0. Wake audio engine on first real MIDI interaction & mirror note LEDs on virtual Keys
    if (!isRealtime) {
        if (!running && !workletReady && typeof ensureBooted === 'function') {
            unlockAudio();
            ensureBooted();
        }
        if ((hi === 0x90 || hi === 0x80) && typeof setVirtualMidiKeyHighlight === 'function') {
            setVirtualMidiKeyHighlight(d1, hi === 0x90 && d2 > 0);
        }
    }

    // 1. Capture for MIDI Learn if armed
    if (typeof ctrlState !== 'undefined' && ctrlState.learning && ctrlState.learnTarget && !isRealtime) {
        const tgt = ctrlState.learnTarget;
        if (tgt.kind === 'slider') {
            const item = ctrlState.sliders[tgt.idx];
            if (item && (hi === 0xB0 || hi === 0xE0)) {
                item.midi = (hi === 0xE0)
                    ? { type: 'bend', ch }
                    : { type: 'cc', ch, cc: d1 };
                ctrlState.learnTarget = null;
                saveCtrlSliders();
                renderCtrlPanel();
                const mon = document.getElementById('ctrl-midi-mon');
                const badge = formatMidiBindingBadge(item.midi);
                if (mon) mon.textContent = `Bound ${item.label || 'Slider'} \u2190 Ch${ch} ${badge}`;
                updateCtrlLearnBanner();
                return;
            }
        } else if (tgt.kind === 'pad') {
            const pad = ctrlState.pads[tgt.slot];
            if (pad && ((hi === 0x90 && d2 > 0) || (hi === 0xB0 && d2 >= 64))) {
                pad.midi = (hi === 0x90)
                    ? { type: 'note', ch, num: d1 }
                    : { type: 'cc', ch, num: d1 };
                ctrlState.learnTarget = null;
                saveCtrlPads();
                renderCtrlPanel();
                const mon = document.getElementById('ctrl-midi-mon');
                const badge = formatMidiBindingBadge(pad.midi);
                if (mon) mon.textContent = `Bound Pad ${pad.slot} \u2190 Ch${ch} ${badge}`;
                updateCtrlLearnBanner();
                return;
            }
        }
    }

    // 1b. Capture for MIDI / QWERTY Step Recorder if armed
    if (typeof stepRecState !== 'undefined' && stepRecState.armed && (hi === 0x90 || hi === 0x80)) {
        const isOn = (hi === 0x90 && d2 > 0);
        if (typeof handleStepRecMidiNote === 'function') {
            handleStepRecMidiNote(d1, isOn ? d2 : 0, isOn);
        }
        return;
    }

    // 2. Apply learned Controls Sliders & Pads
    let consumed = false;
    if (typeof ctrlState !== 'undefined') {
        if (hi === 0xB0 || hi === 0xE0) {
            for (let idx = 0; idx < ctrlState.sliders.length; idx++) {
                const item = ctrlState.sliders[idx];
                const m = item && item.midi;
                if (!m) continue;
                const chOk = (!m.ch || m.ch === ch);
                const matchCC = (hi === 0xB0 && m.type === 'cc' && m.cc === d1);
                const matchBend = (hi === 0xE0 && m.type === 'bend');
                if (chOk && (matchCC || matchBend)) {
                    const norm = matchBend ? (((d2 << 7) | d1) / 16383) : (d2 / 127);
                    item.value = sliderNormToVal(item, norm);
                    updateSliderRowDomFromMidi(idx);
                    queueSliderSend(idx);
                    consumed = true;
                }
            }
            if (consumed) {
                if (_midiSaveTimer) clearTimeout(_midiSaveTimer);
                _midiSaveTimer = setTimeout(() => { saveCtrlSliders(); }, 600);
            }
        }
        if ((hi === 0x90 && d2 > 0) || (hi === 0xB0 && d2 >= 64)) {
            for (const pad of ctrlState.pads) {
                const m = pad && pad.midi;
                if (!m) continue;
                const chOk = (!m.ch || m.ch === ch);
                const matchNote = (hi === 0x90 && d2 > 0 && m.type === 'note' && m.num === d1);
                const matchBtn = (hi === 0xB0 && d2 >= 64 && m.type === 'cc' && m.num === d1);
                if (chOk && (matchNote || matchBtn)) {
                    const btnEl = document.querySelector(`#ctrl-tab-pads .pad-btn[data-pad-slot="${pad.slot}"]`);
                    fireMacroPad(pad.slot, btnEl);
                    consumed = true;
                }
            }
        } else if (hi === 0x80 || (hi === 0x90 && d2 === 0)) {
            // Suppress Note Off for notes bound to Controls Pads so they don't leak to sk3
            for (const pad of ctrlState.pads) {
                const m = pad && pad.midi;
                if (m && m.type === 'note' && m.num === d1 && (!m.ch || m.ch === ch)) {
                    consumed = true;
                    break;
                }
            }
        }
    }

    // 3. Pass everything not consumed by a UI control straight into sk3 engine
    if (!consumed) {
        sendRawMidiToEngine(data);
    }
}

async function applyMidiInputSelection(modeOrTarget, quiet = false) {
    if (modeOrTarget === 'off' || modeOrTarget === '-1') {
        detachAllMidiInputs();
        midiInputMode = 'off';
        midiDesiredPort = 'off';
        try { localStorage.setItem('skred_midi_port', 'off'); } catch (_) {}
        syncMidiUiControls();
        if (!quiet) printToTerminal("MIDI input closed.", "system");
        return true;
    }

    const access = await initWebMidi(quiet);
    if (!access) {
        syncMidiUiControls();
        return false;
    }

    if (modeOrTarget === 'all') {
        detachAllMidiInputs();
        midiInputMode = 'all';
        midiDesiredPort = 'all';
        try { localStorage.setItem('skred_midi_port', 'all'); } catch (_) {}
        for (const dev of midiDevices.inputs) {
            dev.onmidimessage = (msg) => handleIncomingMidiMessage(msg.data);
            activeMidiInputs.push(dev);
        }
        activeMidiInput = activeMidiInputs[0] || null;
        activeMidiInIdx = activeMidiInputs.length > 0 ? 0 : -1;
        syncMidiUiControls();
        if (!quiet) {
            printToTerminal(`MIDI input listening on all ports (${activeMidiInputs.length} device${activeMidiInputs.length === 1 ? '' : 's'}).`, "system");
        }
        return true;
    }

    let idx = -1;
    if (typeof modeOrTarget === 'string' && modeOrTarget.startsWith('idx:')) {
        idx = Number(modeOrTarget.slice(4));
    } else if (typeof modeOrTarget === 'number' || /^\d+$/.test(String(modeOrTarget))) {
        idx = Number(modeOrTarget);
    } else if (typeof modeOrTarget === 'string') {
        idx = midiDevices.inputs.findIndex(d => d.name === modeOrTarget);
    }

    const dev = (Number.isInteger(idx) && idx >= 0) ? midiDevices.inputs[idx] : null;
    if (!dev) {
        syncMidiUiControls();
        if (!quiet) printToTerminal(`Error: MIDI input port "${modeOrTarget}" not found. Run -mls to list ports.`, "error");
        return false;
    }
    detachAllMidiInputs();
    midiInputMode = 'single';
    midiDesiredPort = dev.name || `idx:${idx}`;
    try { localStorage.setItem('skred_midi_port', midiDesiredPort); } catch (_) {}
    activeMidiInput = dev;
    activeMidiInIdx = idx;
    activeMidiInputs = [dev];
    dev.onmidimessage = (msg) => handleIncomingMidiMessage(msg.data);
    syncMidiUiControls();
    if (!quiet) printToTerminal(`MIDI input connected to port ${idx} (${dev.name}).`, "system");
    return true;
}

async function initWebMidi(quiet = false) {
    if (!navigator.requestMIDIAccess) {
        if (!quiet) printToTerminal("Notice: Web MIDI is not supported in this browser.", "error");
        syncMidiUiControls();
        return null;
    }
    if (!midiAccessInstance) {
        try {
            midiAccessInstance = await navigator.requestMIDIAccess({ sysex: true }).catch(() => navigator.requestMIDIAccess());
            midiAccessInstance.onstatechange = () => {
                midiDevices.inputs = Array.from(midiAccessInstance.inputs.values());
                midiDevices.outputs = Array.from(midiAccessInstance.outputs.values());
                if (midiInputMode === 'all') {
                    applyMidiInputSelection('all', true);
                } else if (midiInputMode === 'single' && midiDesiredPort && midiDesiredPort !== 'off') {
                    applyMidiInputSelection(midiDesiredPort, true);
                } else {
                    syncMidiUiControls();
                }
            };
        } catch (err) {
            if (!quiet) printToTerminal(`MIDI Access denied or unavailable: ${err.message || err}`, "error");
            syncMidiUiControls();
            return null;
        }
    }
    midiDevices.inputs = Array.from(midiAccessInstance.inputs.values());
    midiDevices.outputs = Array.from(midiAccessInstance.outputs.values());
    syncMidiUiControls();
    return midiAccessInstance;
}

async function refreshMidiDevices(quiet = false) {
    const access = await initWebMidi(quiet);
    if (!access) return;

    if (!quiet) {
        printToTerminal("# midi inputs", "info");
        if (midiDevices.inputs.length === 0) {
            printToTerminal("  (no MIDI inputs found)", "system");
        } else {
            midiDevices.inputs.forEach((dev, idx) => {
                const isActive = (midiInputMode === 'all') || (idx === activeMidiInIdx);
                const mark = isActive ? " [*]" : "";
                printToTerminal(`  ${idx} = ${dev.name || "MIDI Input " + idx}${mark}`, "system");
            });
        }

        printToTerminal("# midi outputs", "info");
        if (midiDevices.outputs.length === 0) {
            printToTerminal("  (no MIDI outputs found)", "system");
        } else {
            midiDevices.outputs.forEach((dev, idx) => {
                const mark = idx === activeMidiOutIdx ? " [*]" : "";
                printToTerminal(`  ${idx} = ${dev.name || "MIDI Output " + idx}${mark}`, "system");
            });
        }
    }
}

async function selectMidiInput(target) {
    if (target === "off" || target === "-1" || target === "all") {
        await applyMidiInputSelection(target, false);
        return;
    }
    const idx = Number(target);
    if (!Number.isInteger(idx) || idx < 0) {
        printToTerminal("Usage: -min <port-index|all|off>", "error");
        return;
    }
    await applyMidiInputSelection(idx, false);
}

async function selectMidiOutput(target) {
    if (target === "off" || target === "-1") {
        activeMidiOutput = null;
        activeMidiOutIdx = -1;
        printToTerminal("MIDI output closed.", "system");
        return;
    }
    const idx = Number(target);
    if (!Number.isInteger(idx) || idx < 0) {
        printToTerminal("Usage: -mout <port-index|off>", "error");
        return;
    }
    await initWebMidi(true);
    const dev = midiDevices.outputs[idx];
    if (!dev) {
        printToTerminal(`Error: MIDI output port ${idx} not found. Run -mls to list ports.`, "error");
        return;
    }
    activeMidiOutput = dev;
    activeMidiOutIdx = idx;
    printToTerminal(`MIDI output connected to port ${idx} (${dev.name}).`, "system");
}

function showMidiStatus() {
    const inName = midiInputMode === 'all'
        ? `all (${activeMidiInputs.length})`
        : (activeMidiInput ? activeMidiInput.name : "none");
    const outName = activeMidiOutput ? activeMidiOutput.name : "none";
    printToTerminal(`MIDI: In=${inName} [idx=${activeMidiInIdx}], Out=${outName} [idx=${activeMidiOutIdx}]`, "system");
}

function processCommand(cmd) {
    const trimmed = cmd.trim();
    if (!trimmed) return;
    const arg = trimmed.split(/\s+/);
    const action = arg[0].toLowerCase();

    const shareMatch = trimmed.match(/\[([^\]]+)\](?:\s*([a-zA-Z0-9]+))?\s*\/share/);
    if (shareMatch) {
        shareSnippetViaClipboard(shareMatch[1].trim(), shareMatch[2]);
        return;
    }
    const loadMatch = trimmed.match(/\[([^\]]+)\]\s*\/load/);
    if (loadMatch) {
        loadSnippetFromClipboard(loadMatch[1].trim());
        return;
    }
    const numLoadMatch = trimmed.match(/^([a-zA-Z0-9]{3,8})\s*\/load/);
    if (numLoadMatch) {
        loadSnippetFromClipboard(numLoadMatch[1].trim());
        return;
    }

    const rgMatch = cmd.match(/\[([^\]]+)\]\s*\/rg/);
    if (rgMatch) {
        lastRecordedFile = rgMatch[1].trim();
    }

    switch(action) {
        case '-save':
        case '.save':
            saveSetupZipViaGS(arg.slice(1).join(' '));
            break;

        case '-load':
        case '.load':
            openLoadSessionDialog();
            break;

        case '-restart':
        case '.restart':
            if (running) {
                Module._skred_stop();
                running = 0;
            }
            if (arg.length > 1) {
                var n = Number(arg[1]);
                if (n > 0 && n <= 256) nvoices = n;
                if (arg.length > 2) {
                    n = Number(arg[2]);
                    if (n >= 128) bufsize = n;
                }
            }
            ensureBooted();
            break;

        case '-start':
        case '.start':
            if (workletAudioContext && (workletAudioContext.state === "suspended" || workletAudioContext.state === "interrupted")) {
                workletAudioContext.resume().then(() => {
                    updateAudioStatus();
                });
            } else {
                ensureBooted();
            }
            printToTerminal("System: Audio started.", "system");
            break;

        case '-panic':
        case '.panic':
            if (typeof releaseAllVirtualMidiNotes === 'function') releaseAllVirtualMidiNotes();
            if (typeof waveBrowserState !== 'undefined') {
                waveBrowserState.auditioningVoice = null;
                waveBrowserState.monitoringVoice = null;
                if (typeof updateWaveAuditionButton === 'function') updateWaveAuditionButton();
                if (typeof updateWaveAudioInUi === 'function') updateWaveAudioInUi();
            }
            if (ensureBooted()) {
                sendSkredCommand("Z0; all_voices_gate_off");
                if (typeof requestSeqSnapshot === 'function') {
                    setTimeout(requestSeqSnapshot, 80);
                }
            }
            printToTerminal("System: Stopped all patterns and silenced all voices.", "system");
            break;

        case '-status':
        case '.status':
        case '-astatus':
        case '.astatus':
        case '/a?': {
            const sr = (workletAudioContext ? workletAudioContext.sampleRate : 48000);
            const mode = useWorklet ? "worklet" : "main-thread";
            printToTerminal(`System: skred v${skredVersion || "3.1.0"} (${mode}, ${sr}Hz, voices=${nvoices}, buf=${bufsize})`, "system");
            break;
        }

        case '-als':
        case '.als':
        case '/als':
            refreshAudioDevices();
            break;

        case '-aout':
        case '.aout':
        case '/aout':
            if (arg.length > 1) {
                selectAudioOutput(Number(arg[1]));
            } else {
                printToTerminal("Usage: -aout <device-index>", "error");
            }
            break;

        case '-ain':
        case '.ain':
        case '/ain':
            if (arg.length > 1) {
                selectAudioInput(arg[1].toLowerCase());
            } else {
                printToTerminal("Usage: -ain <device-index|off>", "error");
            }
            break;

        case '-mls':
        case '.mls':
        case '/mls':
        case '/m?':
            refreshMidiDevices();
            break;

        case '-min':
        case '.min':
        case '/min':
            if (arg.length > 1) {
                selectMidiInput(arg[1].toLowerCase());
            } else {
                printToTerminal("Usage: -min <port-index|off>", "error");
            }
            break;

        case '-mout':
        case '.mout':
        case '/mout':
            if (arg.length > 1) {
                selectMidiOutput(arg[1].toLowerCase());
            } else {
                printToTerminal("Usage: -mout <port-index|off>", "error");
            }
            break;

        case '-mstatus':
        case '.mstatus':
        case '/mstatus':
            showMidiStatus();
            break;

        case '-stop':
        case '.stop':
            if (!ensureBooted()) return;
            if (useWorklet && workletAudioContext) {
                workletAudioContext.suspend();
            } else {
                Module._skred_stop();
            }
            printToTerminal("System: Engine stopped.", "system");
            statusSpan.innerText = "AUDIO OFF";
            running = 0;
            break;
        case '-':
        case '.':
        case '-size':
        case '.size':
        case '-font':
        case '.font':
            let targetSize = (document.documentElement.dataset.textSize === 'large') ? 'normal' : 'large';
            if (arg.length > 1) {
                const requested = arg[1].toLowerCase();
                if (requested === 'normal' || requested === 'small' || requested === 'default') targetSize = 'normal';
                else if (requested === 'large' || requested === 'big') targetSize = 'large';
            }
            applyTextSize(targetSize);
            printToTerminal("Text size: " + targetSize, 'system');
            break;
        case '-link':
        case '.link': {
            const inline = trimmed.replace(/^[.\-]link\s*/i, '').trim();
            shareSkodeLink(inline || null);
            break;
        }
        case '-open':
        case '.open': {
            const target = trimmed.replace(/^[.\-]open\s*/i, '').trim();
            if (!target) printToTerminalDirect("Usage: -open <https://...#code=... | #code=...>", 'error');
            else openSkodeLink(target);
            break;
        }
        case '-stage':
        case '.stage': {
            const a1 = (arg[1] || '').toLowerCase();
            if (a1 === 'on' || a1 === '1') toggleStageMode(true);
            else if (a1 === 'off' || a1 === '0') toggleStageMode(false);
            else toggleStageMode();
            break;
        }
        case '-dark':
        case '.dark':
        case 'dark':
            applyTheme('dark');
            printToTerminal("Theme: dark (Atari)", 'system');
            break;
        case '-light':
        case '.light':
        case 'light':
        case '-erasmus':
        case '.erasmus':
        case 'erasmus':
            applyTheme('light');
            printToTerminal("Theme: light (Erasmus)", 'system');
            break;
        case '-theme':
        case '.theme':
        case 'theme':
            if (arg.length > 1 && (arg[1].toLowerCase() === 'light' || arg[1].toLowerCase() === 'erasmus')) {
                applyTheme('light');
                printToTerminal("Theme: light (Erasmus)", 'system');
            } else if (arg.length > 1 && (arg[1].toLowerCase() === 'dark' || arg[1].toLowerCase() === 'atari')) {
                applyTheme('dark');
                printToTerminal("Theme: dark (Atari)", 'system');
            } else {
                const cur = document.documentElement.dataset.theme === 'light' ? 'light' : 'dark';
                const nxt = cur === 'light' ? 'dark' : 'light';
                applyTheme(nxt);
                printToTerminal("Theme: " + (nxt === 'light' ? "light (Erasmus)" : "dark (Atari)"), 'system');
            }
            break;
        case 'help':
        case '/help': {
            const topic = arg[1];
            if (!topic) {
                if (ensureBooted()) sendSkredCommand('/h');
            } else if (/^(?:host|shell)$/i.test(topic)) {
                usage();
            } else if (/^-?\d+$/.test(topic)) {
                const rest = arg.slice(1).join(' ');
                if (ensureBooted()) sendSkredCommand(`/h ${rest}`);
            } else if (topic.startsWith('[')) {
                if (ensureBooted()) sendSkredCommand(`${topic} /h`);
            } else {
                if (ensureBooted()) sendSkredCommand(`[${topic}] /h`);
            }
            break;
        }
        case '-help':
        case '.help':
        case '--help':
        case '-h':
        case '.h':
        case '-?':
        case '.?':
        case '/?':
        case '-howto':
        case '.howto':
        case 'howto':
        case '-how-to':
        case '.how-to':
        case 'how-to':
            usage(arg[1]); break;
        case '-git':
        case '.git':
            openGitDemoDialog(arg[1] || "");
            break;
        case '-ai':
        case '.ai':
            if (typeof AI_COPILOT_ENABLED !== "undefined" && AI_COPILOT_ENABLED && typeof toggleAiDrawer === "function") {
                toggleAiDrawer();
            } else {
                printToTerminal(`Unknown host command: ${cmd}. Type -help for host commands.`, 'error');
            }
            break;
        case '-add':
        case '.add': {
            if (arg.length > 1) {
                const rest = trimmed.replace(/^[.\-]add\s*/i, '').trim();
                if (rest.toLowerCase() === 'all') {
                    if (cachedDirFiles.length === 0) scanVirtualFiles();
                    let count = 0;
                    for (const f of cachedDirFiles) {
                        if (matchFilter(f.name, lastFilter)) {
                            recordAttachedFile(f.name, f.size, f.name.endsWith('.wav') || f.name.endsWith('.mp3') || f.name.endsWith('.flac') ? 'wav' : 'file');
                            count++;
                        }
                    }
                    if (lastFilter) {
                        printToTerminal(`Added ${count} matching file(s) (filter: ${lastFilter}) to staging tray.`, 'system');
                    } else {
                        printToTerminal(`Added ${count} file(s) to staging tray.`, 'system');
                    }
                } else if (/^[\d\s.\-]+$/.test(rest)) {
                    if (cachedDirFiles.length === 0) scanVirtualFiles();
                    const tokens = rest.split(/\s+/);
                    let count = 0;
                    for (const tok of tokens) {
                        if (!tok) continue;
                        let start = 0, end = 0;
                        if (tok.includes('..')) {
                            const p = tok.split('..');
                            start = parseInt(p[0], 10);
                            end = parseInt(p[1], 10);
                        } else if (tok.includes('-')) {
                            const p = tok.split('-');
                            start = parseInt(p[0], 10);
                            end = parseInt(p[1], 10);
                        } else {
                            start = end = parseInt(tok, 10);
                        }
                        if (start > end) { const tmp = start; start = end; end = tmp; }
                        for (let i = start; i <= end; i++) {
                            if (i >= 0 && i < cachedDirFiles.length) {
                                const f = cachedDirFiles[i];
                                recordAttachedFile(f.name, f.size, f.name.endsWith('.wav') || f.name.endsWith('.mp3') || f.name.endsWith('.flac') ? 'wav' : 'file');
                                printToTerminal(`Attached [${f.name}] to staging tray`, 'system');
                                count++;
                            } else {
                                printToTerminal(`Error: Index ${i} out of range (0..${cachedDirFiles.length - 1}).`, 'error');
                            }
                        }
                    }
                } else {
                    const cleanName = rest.replace(/^['"\[{]/, '').replace(/['"\]}]$/, '').trim();
                    recordAttachedFile(cleanName, 0, cleanName.endsWith('.wav') || cleanName.endsWith('.mp3') || cleanName.endsWith('.flac') ? 'wav' : 'file');
                    printToTerminal(`Attached [${cleanName}] to staging area (available for /ws, /ls, /ks, etc.)`, 'system');
                }
            } else {
                if (!ensureBooted()) return;
                addFileViaDialog();
            }
            break;
        }
        case '-rm':
        case '.rm':
        case '-remove':
        case '.remove':
        case '-del':
        case '.del': {
            const rest = trimmed.replace(/^[.\-](?:rm|del|remove)\s*/i, '').trim();
            if (rest.length > 0) {
                if (rest.toLowerCase() === 'all') {
                    while (attachedFiles.length > 0) {
                        removeAttachedFile(attachedFiles[0].name);
                    }
                    printToTerminal("Cleared all files from staging tray.", "system");
                    break;
                }
                const target = rest.replace(/^['"\[{]/, '').replace(/['"\]}]$/, '').trim();
                if (/^\d+$/.test(target)) {
                    const idx = Number(target);
                    if (idx >= 0 && idx < attachedFiles.length) {
                        removeAttachedFile(attachedFiles[idx].name);
                    } else {
                        printToTerminal(`Error: Index ${idx} out of range (0..${attachedFiles.length > 0 ? attachedFiles.length - 1 : 0}). Run -tray to view files.`, "error");
                    }
                } else {
                    removeAttachedFile(target);
                }
            } else {
                printToTerminal("Usage: -del <filename|index|all>", "error");
            }
            break;
        }
        case '-pick':
        case '.pick':
        case '-get':
        case '.get':
        case '-use':
        case '.use':
        case '-file':
        case '.file': {
            const isRand = (arg.length > 1 && (arg[1] === '?' || arg[1].toLowerCase() === 'rand' || arg[1].toLowerCase() === 'random'));
            if (isRand) {
                let filter = null;
                let tail = '';
                const afterRand = trimmed.replace(/^[.\-](?:pick|get|use|file)\s+(?:\?|rand|random)\s*/i, '').trim();
                if (afterRand.length > 0) {
                    if (afterRand.startsWith('/') || afterRand.startsWith('-') || afterRand.startsWith('.')) {
                        tail = afterRand;
                    } else {
                        const parts = afterRand.split(/\s+/);
                        filter = parts[0];
                        tail = parts.slice(1).join(' ').trim();
                    }
                }
                let candidates = attachedFiles.filter(f => matchFilter(f.name, filter));
                if (candidates.length === 0) {
                    const { results } = scanVirtualFiles();
                    candidates = results.filter(f => matchFilter(f.name, filter));
                }
                if (candidates.length === 0) {
                    printToTerminal(`Error: No files found matching filter '${filter || '*'}'`, "error");
                    break;
                }
                const chosen = candidates[Math.floor(Math.random() * candidates.length)];
                centerSpan.innerText = `[${chosen.name}]`;
                if (tail.length > 0) {
                    printToTerminal(`String buffer: [${chosen.name}] -> executing '${tail}'`, "system");
                    sendSkredCommand(`[${chosen.name}] ${tail}`);
                } else {
                    sendSkredCommand(`[${chosen.name}]`);
                    printToTerminal(`String buffer: [${chosen.name}] (ready for /ws, /ls, /ks, etc.)`, "system");
                }
                break;
            }

            if (arg.length < 2 || !/^\d+$/.test(arg[1])) {
                printToTerminal("Usage: -pick <index|?|rand> [filter] [command] (e.g. -pick 0 /ws 0 or -pick ? audio /ws 0)", "error");
                break;
            }
            const idx = Number(arg[1]);
            let chosen = null;
            if (idx >= 0 && idx < attachedFiles.length) {
                chosen = attachedFiles[idx];
            } else if (idx >= 0 && idx < cachedDirFiles.length) {
                chosen = cachedDirFiles[idx];
            } else {
                printToTerminal(`Error: Index ${idx} out of range (0..${Math.max(attachedFiles.length, cachedDirFiles.length) - 1}). Run -tray or -ls to view files.`, "error");
                break;
            }
            centerSpan.innerText = `[${chosen.name}]`;
            
            const tail = trimmed.replace(/^[.\-](?:pick|get|use|file)\s+\d+\s*/i, '').trim();
            if (tail.length > 0) {
                printToTerminal(`String buffer: [${chosen.name}] -> executing '${tail}'`, "system");
                sendSkredCommand(`[${chosen.name}] ${tail}`);
            } else {
                sendSkredCommand(`[${chosen.name}]`);
                printToTerminal(`String buffer: [${chosen.name}] (ready for /ws, /ls, /ks, etc.)`, "system");
            }
            break;
        }
        case '-tray':
        case '.tray':
        case '-crate':
        case '.crate':
        case '-staged':
        case '.staged':
        case '-files':
        case '.files': {
            printToTerminal(`# [tray: virtual memory] (${attachedFiles.length} files)`, "info");
            if (attachedFiles.length === 0) {
                printToTerminal("  (staging tray is empty; use -add to stage files)", "system");
            } else {
                attachedFiles.forEach((file, idx) => {
                    printToTerminal(`  ${idx}. [${file.name}] (${formatFileSize(file.size)})`, "system");
                });
            }
            const vfsStatus = (typeof Module !== "undefined" && Module._skred_vfs_status) ? Module.UTF8ToString(Module._skred_vfs_status()) : "disk::/";
            printToTerminal(`# vfs status: ${vfsStatus}`, "system");
            break;
        }
        case '-ls':
        case '.ls': {
            if (arg.length > 1 && /^\d+$/.test(arg[1]) && cachedDirFiles.length > 0 && Number(arg[1]) < cachedDirFiles.length) {
                const idx = Number(arg[1]);
                const file = cachedDirFiles[idx];
                centerSpan.innerText = `[${file.name}]`;
                const tail = trimmed.replace(/^[.\-]ls\s+\d+\s*/i, '').trim();
                if (tail.length > 0) {
                    printToTerminal(`String buffer: [${file.name}] -> executing '${tail}'`, "system");
                    sendSkredCommand(`[${file.name}] ${tail}`);
                } else {
                    sendSkredCommand(`[${file.name}]`);
                    printToTerminal(`String buffer: [${file.name}] (ready for /ws, /ls, /ks, etc.)`, "system");
                }
                break;
            }
            const filter = arg.length > 1 ? arg[1] : null;
            const { cwd, results } = scanVirtualFiles();
            if (filter) {
                lastFilter = filter;
                const matchCount = results.filter(f => matchFilter(f.name, filter)).length;
                printToTerminal(`# [disk: ${cwd}] (filter: ${filter}, ${matchCount} of ${results.length} files)`, "info");
                if (matchCount === 0) {
                    printToTerminal("  (no matching files in working directory)", "system");
                } else {
                    results.forEach((file, idx) => {
                        if (matchFilter(file.name, filter)) {
                            printToTerminal(`  ${idx}. [${file.name}] (${formatFileSize(file.size)})`, "system");
                        }
                    });
                }
            } else {
                lastFilter = null;
                printToTerminal(`# [disk: ${cwd}] (${results.length} files)`, "info");
                if (results.length === 0) {
                    printToTerminal("  (no files in working directory)", "system");
                } else {
                    results.forEach((file, idx) => {
                        printToTerminal(`  ${idx}. [${file.name}] (${formatFileSize(file.size)})`, "system");
                    });
                }
            }
            break;
        }
        case '-cd':
        case '.cd': {
            const rest = trimmed.replace(/^[.\-]cd\s*/i, '').trim();
            const target = rest.replace(/^['"]/, '').replace(/['"]$/, '').trim();
            const targetDir = (!target || target === "~") ? "/" : target;
            cachedDirFiles = [];
            lastFilter = null;
            if (typeof Module !== "undefined" && typeof Module._skred_chdir === "function") {
                const ptr = Module.allocateUTF8(targetDir);
                const ok = Module._skred_chdir(ptr);
                Module._free(ptr);
                if (ok) {
                    const cwdPtr = Module._skred_getcwd ? Module._skred_getcwd() : 0;
                    const cwd = cwdPtr ? Module.UTF8ToString(cwdPtr) : targetDir;
                    printToTerminal(`Current VFS directory: ${cwd}`, "system");
                } else {
                    printToTerminal(`Error: Directory '${targetDir}' not found in virtual filesystem.`, "error");
                }
            } else {
                printToTerminal(`Current VFS directory: /`, "system");
            }
            break;
        }
        case '-pwd':
        case '.pwd': {
            const cwdPtr = (typeof Module !== "undefined" && Module._skred_getcwd) ? Module._skred_getcwd() : 0;
            const cwd = cwdPtr ? Module.UTF8ToString(cwdPtr) : "/";
            printToTerminal(`Working directory: ${cwd}`, "system");
            break;
        }
        case 'paste':
        case '-paste':
        case '.paste':
            pasteToVirtualFile(arg.length > 1 ? arg[1] : 'paste.sk');
            break;
        case 'share':
        case '/share':
            if (arg.length > 1) {
                if (arg.length === 2 && /^[a-z0-9]{3,8}$/i.test(arg[1])) {
                    shareSnippetViaClipboard(commandHistory[commandHistory.length - 1] || "", arg[1]);
                } else {
                    shareSnippetViaClipboard(arg.slice(1).join(' '));
                }
            } else {
                shareSnippetViaClipboard(commandHistory[commandHistory.length - 1] || "");
            }
            break;
        case 'load':
        case '/load':
            if (arg.length > 1) {
                loadSnippetFromClipboard(arg[1]);
            } else {
                printToTerminal("Usage: /load <code>", "info");
            }
            break;
        case '-load':
        case '.load':
            if (!ensureBooted()) return;
            addWavViaDialog();
            break;
        case '-save':
        case '.save':
            saveRecordedFile(arg.length > 1 ? arg.slice(1).join(' ') : null);
            break;
        case '-zip':
        case '.zip':
        case '-pack':
        case '.pack':
            if (arg.length > 1) {
                const zipTarget = arg.slice(1).join(' ').trim();
                if (attachedFiles.length === 0) {
                    printToTerminal("Error: Staging tray is empty. Use -add or file dialog to attach files before zipping.", "error");
                } else {
                    const items = attachedFiles.map(f => ({ name: f.name, data: getVirtualFileBytes(f.name) }));
                    const blob = createZipBlob(items);
                    const outName = zipTarget.endsWith('.zip') ? zipTarget : (zipTarget + '.zip');
                    downloadZipArchive(outName, blob);
                    printToTerminal(`Packed ${items.length} file(s) from staging tray into [${outName}].`, "system");
                }
            } else {
                mountZipViaDialog();
            }
            break;
        case '-unzip':
        case '.unzip':
            unmountZipBundle();
            break;
        case 'clear':
        case '-clear':
        case '.clear':
            output.innerHTML = '<div class="terminal-spacer"></div>';
            output.scrollTop = output.scrollHeight;
            break;
        case 'graph':
        case '-graph':
        case '.graph': {
            let voice = 0;
            let depth = 0;
            if (arg.length > 1) {
                const vStr = arg[1].replace(/^[vV]/, '');
                voice = Number(vStr);
            }
            if (arg.length > 2) {
                depth = Number(arg[2]);
            }
            showVoiceGraph(voice, depth);
            break;
        }
        case '-logo':
        case '.logo':
            printLogoToTerminal();
            break;
        case '-edit':
        case '.edit':
        case '-split':
        case '.split':
            toggleEditorSplit();
            break;
        case '-files':
        case '.files':
            toggleFilesTray();
            break;
        case '-reset':
        case '.reset':
        case 'reset':
            if (ensureBooted()) {
                sendSkredCommand('reset');
            }
            printToTerminal("System: Reset complete (editor preserved).", "system");
            break;
        case '-learn':
        case '.learn':
          window.open('https://octetta.github.io/skred-web/learn.html', "_blank");
          break;
        case '-player':
        case '.player':
          window.open('https://octetta.github.io/skred-web/player-card.html', "_blank");
          break;
        case '-ksynth':
        case '.ksynth':
          window.open('https://octetta.github.io/k-synth', "_blank");
          break;

        default:
            if (/^[.-](?:[a-zA-Z?-]|-)/.test(action) && !/^-j\d*$/i.test(action)) {
                printToTerminal(`Unknown host command: ${action}. Type -help for shell commands, or help for sk3 commands.`, "error");
                return;
            }
            if (ensureBooted()) {
                sendSkredCommand(cmd);
            }
            break;
    }
}

function _dispatchSkredCommand(cmd, isUi) {
    if (skbPlayerState.active) return handleSkbPlayerCommand(cmd);
    if (!ensureBooted()) return false;
    const rgMatch = cmd.match(/\[([^\]]+)\]\s*\/rg/);
    if (rgMatch) {
        lastRecordedFile = rgMatch[1].trim();
    }
    const shouldRefreshSeq = (
        cmd.includes('\n') ||
        /\/ls|GS<|%z|\breset\b|\bscene_|\byt\b|\byl\b|\bZ[01!]|\bz[01q]|\brack\b|rack\/|\bctr\b|ctr\/|\bsong\/|\bload\b/i.test(cmd)
    );
    const shouldRefreshWaves = (
        cmd.includes('\n') ||
        /wave\/|\bwl\b|W<|W>|\btts\b|sample\/|data\/to-wave|rec\/|\breset\b|\/lw|\/rw|\/el|\/lp|\/r\b|<r\b|w!|w<>/i.test(cmd)
    );
    if (/wave\/|cue\/|rec\/|\btts!|\bgen!|\bstep\b|\bpat\b|\bscene_|\/(r|rg|rw|ws)\b|<r\b|w!/i.test(cmd)) {
        skredHasUnsavedState = true;
    }
    if ((useWorklet || workletReady || (!workletFailed && workletNode)) && workletNode) {
        workletNode.port.postMessage({ type: isUi ? 'ui_cmd' : 'cmd', text: cmd });
        if (shouldRefreshSeq && typeof scheduleSeqSnapshot === 'function') {
            scheduleSeqSnapshot(200);
        }
        if (shouldRefreshWaves && typeof scheduleWaveBrowserRefresh === 'function') {
            scheduleWaveBrowserRefresh(220, /\breset\b/i.test(cmd));
        }
        if (!isUi && typeof scheduleVoiceInspectorSync === 'function' && !/\?$/.test(cmd.trim())) {
            scheduleVoiceInspectorSync();
        }
        return true;
    }
    const fn = (isUi && typeof Module._skred_ui_command === 'function') ? 'skred_ui_command' : 'skred_command';
    Module.ccall(fn, null, ['string'], [cmd]);
    if (!isUi && typeof scheduleVoiceInspectorSync === 'function' && !/\?$/.test(cmd.trim())) {
        scheduleVoiceInspectorSync();
    }
    const log = skredLogString();
    if (log !== "") {
        printToTerminal(log, 'info');
        if (typeof aiCaptureLog === "function") aiCaptureLog(log);
    }
    if (shouldRefreshSeq && typeof scheduleSeqSnapshot === 'function') {
        scheduleSeqSnapshot(120);
    }
    if (shouldRefreshWaves && typeof scheduleWaveBrowserRefresh === 'function') {
        scheduleWaveBrowserRefresh(140, /\breset\b/i.test(cmd));
    }
    return true;
}

function sendSkredCommand(cmd) {
    return _dispatchSkredCommand(cmd, false);
}

function sendSkredUiCommand(cmd) {
    return _dispatchSkredCommand(cmd, true);
}

