const DEFAULT_SLIDER_ITEMS = [
    { label: 'Cutoff', cmd: 'v0 cut {}', min: 80, max: 8000, log: true, value: 1800 },
    { label: 'Res', cmd: 'v0 res {}', min: 0, max: 0.95, log: false, value: 0.25 },
    { label: 'Gain dB', cmd: 'v0 a {}', min: -36, max: 0, log: false, value: -6 },
    { label: 'Pan', cmd: 'v0 p {}', min: -1, max: 1, log: false, value: 0 }
];

const DEFAULT_PAD_ITEMS = Array.from({ length: 10 }, (_, i) => ({ slot: i, label: '', cmd: '' }));

const CTRL_ALL_TABS = ['sliders', 'pads', 'keys', 'fx', 'xy', 'auto', 'voice'];
const CTRL_TAB_LABELS = {
    sliders: 'Sliders',
    pads: 'Macro Pads',
    keys: 'Keys',
    fx: 'FX & Delays',
    xy: 'XY Expression Pad',
    auto: 'Automation Lanes',
    voice: 'Voice Inspector'
};

const CTRL_QUICK_SLIDER_PRESETS = [
    { id: 'cut',    name: 'Filter Cutoff',   perVoice: true,  label: 'v{V} Cut',    cmd: 'v{V} k {}',     min: 60,   max: 12000, log: true,  value: 1800 },
    { id: 'q',      name: 'Resonance (Q)',   perVoice: true,  label: 'v{V} Res',    cmd: 'v{V} q {}',     min: 0.5,  max: 10,    log: false, value: 2.0 },
    { id: 'jd',     name: 'Filter Drive',    perVoice: true,  label: 'v{V} Drive',  cmd: 'v{V} jd {}',    min: 0,    max: 4,     log: false, value: 1.0 },
    { id: 'pw',     name: 'Pulse Width',     perVoice: true,  label: 'v{V} PW',     cmd: 'v{V} pw {}',    min: 0.05, max: 0.95,  log: false, value: 0.5 },
    { id: 'a',      name: 'Voice Gain dB',   perVoice: true,  label: 'v{V} Gain',   cmd: 'v{V} a {}',     min: -36,  max: 0,     log: false, value: -6 },
    { id: 'p',      name: 'Pan',             perVoice: true,  label: 'v{V} Pan',    cmd: 'v{V} p {}',     min: -1,   max: 1,     log: false, value: 0 },
    { id: 'ds',     name: 'Delay Send',      perVoice: true,  label: 'v{V} Dly',    cmd: 'v{V} ds {}',    min: 0,    max: 1,     log: false, value: 0.3 },
    { id: 'rsend',  name: 'Reverb Send',     perVoice: true,  label: 'v{V} Rev',    cmd: 'v{V} rsend {}', min: 0,    max: 1,     log: false, value: 0.2 },
    { id: 'csend',  name: 'Chorus Send',     perVoice: true,  label: 'v{V} Cho',    cmd: 'v{V} csend {}', min: 0,    max: 1,     log: false, value: 0.25 },
    { id: 'master', name: 'Master Vol dB',   perVoice: false, label: 'Master dB',   cmd: 'V {}',          min: -36,  max: 0,     log: false, value: -3 },
    { id: 'bpm',    name: 'Tempo BPM',       perVoice: false, label: 'BPM',         cmd: 'M {}',          min: 60,   max: 200,   log: false, value: 128 }
];

const CTRL_XY_PRESETS = {
    acid:  { name: 'Filter Cutoff \u00D7 Reso',  perVoice: true,  x: { label: 'Cutoff', cmd: 'v{V} k {}',     min: 80,   max: 9000, log: true  }, y: { label: 'Reso',  cmd: 'v{V} q {}',     min: 0.6, max: 9.5,  log: false } },
    drive: { name: 'Filter Cutoff \u00D7 Drive', perVoice: true,  x: { label: 'Cutoff', cmd: 'v{V} k {}',     min: 80,   max: 9000, log: true  }, y: { label: 'Drive', cmd: 'v{V} jd {}',    min: 0,   max: 4.0,  log: false } },
    pwm:   { name: 'Pulse Width \u00D7 Cutoff',  perVoice: true,  x: { label: 'PW',     cmd: 'v{V} pw {}',    min: 0.06, max: 0.94, log: false }, y: { label: 'Cut',   cmd: 'v{V} k {}',     min: 120, max: 9000, log: true  } },
    space: { name: 'Delay Send \u00D7 Reverb',   perVoice: true,  x: { label: 'Delay',  cmd: 'v{V} ds {}',    min: 0,    max: 0.9,  log: false }, y: { label: 'Reverb',cmd: 'v{V} rsend {}', min: 0,   max: 0.85, log: false } },
    fx:    { name: 'Global Chorus \u00D7 Reverb',perVoice: false, x: { label: 'Chorus', cmd: 'chorus 0.45 1.3 {} 0.05', min: 0, max: 0.85, log: false }, y: { label: 'Reverb', cmd: 'reverb 2 {} 0.30 0.45', min: 0, max: 0.75, log: false } },
    custom:{ name: 'Custom X / Y',               perVoice: false }
};

const ctrlState = {
    tab: 'sliders',
    visibleTabs: ['sliders'],
    multiMode: false,
    poppedTabs: new Map(), // tabName -> floating DOM shell
    midiBarOpen: false,
    editing: false,
    learning: false,
    learnTarget: null, // { kind: 'slider', idx } | { kind: 'pad', slot }
    quickVoice: 0,
    quickPreset: 'cut',
    xy: {
        preset: 'acid',
        voice: 0,
        xNorm: 0.45,
        yNorm: 0.30,
        spring: false,
        gate: false,
        customX: { label: 'Cutoff', cmd: 'v0 k {}', min: 80, max: 9000, log: true },
        customY: { label: 'Reso', cmd: 'v0 q {}', min: 0.6, max: 9.5, log: false }
    },
    sliders: DEFAULT_SLIDER_ITEMS.map(x => ({ ...x })),
    pads: DEFAULT_PAD_ITEMS.map(x => ({ ...x })),
    syncedPads: new Set()
};

function saveCtrlXy() {
    try { localStorage.setItem('skred_controls_xy_v1', JSON.stringify(ctrlState.xy)); } catch (e) {}
}

function sanitizeSliderMidi(m) {
    if (!m || typeof m !== 'object') return null;
    const ch = Number.isInteger(m.ch) && m.ch >= 0 && m.ch <= 16 ? m.ch : 0;
    if (m.type === 'bend') return { type: 'bend', ch };
    if (m.type === 'cc' && Number.isInteger(m.cc) && m.cc >= 0 && m.cc <= 127) {
        return { type: 'cc', ch, cc: m.cc };
    }
    return null;
}

function sanitizePadMidi(m) {
    if (!m || typeof m !== 'object') return null;
    const ch = Number.isInteger(m.ch) && m.ch >= 0 && m.ch <= 16 ? m.ch : 0;
    if ((m.type === 'note' || m.type === 'cc') && Number.isInteger(m.num) && m.num >= 0 && m.num <= 127) {
        return { type: m.type, ch, num: m.num };
    }
    return null;
}

function loadCtrlState() {
    try {
        const rawS = localStorage.getItem('skred_controls_sliders_v2');
        if (rawS) {
            const arr = JSON.parse(rawS);
            if (Array.isArray(arr) && arr.length > 0) {
                ctrlState.sliders = arr.slice(0, 16).map((x, idx) => ({
                    label: typeof x.label === 'string' ? x.label : `Slider ${idx + 1}`,
                    cmd: typeof x.cmd === 'string' ? x.cmd : 'v0 cut {}',
                    min: Number.isFinite(Number(x.min)) ? Number(x.min) : 0,
                    max: Number.isFinite(Number(x.max)) ? Number(x.max) : 1,
                    log: !!x.log,
                    value: Number.isFinite(Number(x.value)) ? Number(x.value) : 0,
                    midi: sanitizeSliderMidi(x.midi)
                }));
            }
        }
    } catch (e) {}
    try {
        const rawP = localStorage.getItem('skred_controls_pads_v2');
        if (rawP) {
            const arr = JSON.parse(rawP);
            if (Array.isArray(arr)) {
                for (let i = 0; i < 10; i++) {
                    const item = arr[i];
                    if (item && typeof item === 'object') {
                        ctrlState.pads[i] = {
                            slot: i,
                            label: typeof item.label === 'string' ? item.label : '',
                            cmd: typeof item.cmd === 'string' ? item.cmd : '',
                            midi: sanitizePadMidi(item.midi)
                        };
                    }
                }
            }
        }
    } catch (e) {}
    try {
        const rawXY = localStorage.getItem('skred_controls_xy_v1');
        if (rawXY) {
            const o = JSON.parse(rawXY);
            if (o && typeof o === 'object') {
                if (typeof o.preset === 'string' && CTRL_XY_PRESETS[o.preset]) ctrlState.xy.preset = o.preset;
                if (Number.isInteger(o.voice) && o.voice >= 0 && o.voice < 128) ctrlState.xy.voice = o.voice;
                if (Number.isFinite(Number(o.xNorm))) ctrlState.xy.xNorm = Math.max(0, Math.min(1, Number(o.xNorm)));
                if (Number.isFinite(Number(o.yNorm))) ctrlState.xy.yNorm = Math.max(0, Math.min(1, Number(o.yNorm)));
                ctrlState.xy.spring = !!o.spring;
                if (o.customX && typeof o.customX.cmd === 'string') ctrlState.xy.customX = { ...ctrlState.xy.customX, ...o.customX };
                if (o.customY && typeof o.customY.cmd === 'string') ctrlState.xy.customY = { ...ctrlState.xy.customY, ...o.customY };
            }
        }
    } catch (e) {}
}

function saveCtrlSliders() {
    try { localStorage.setItem('skred_controls_sliders_v2', JSON.stringify(ctrlState.sliders)); } catch (e) {}
}

function saveCtrlPads() {
    try { localStorage.setItem('skred_controls_pads_v2', JSON.stringify(ctrlState.pads)); } catch (e) {}
}

function sliderNormToVal(item, norm) {
    const t = Math.max(0, Math.min(1, Number(norm) || 0));
    let lo = Number(item.min);
    let hi = Number(item.max);
    if (!Number.isFinite(lo)) lo = 0;
    if (!Number.isFinite(hi)) hi = 1;
    if (hi < lo) { const tmp = lo; lo = hi; hi = tmp; }
    if (item.log && lo > 0 && hi > lo) {
        return lo * Math.pow(hi / lo, t);
    }
    return lo + (hi - lo) * t;
}

function sliderValToNorm(item, val) {
    let lo = Number(item.min);
    let hi = Number(item.max);
    if (!Number.isFinite(lo)) lo = 0;
    if (!Number.isFinite(hi)) hi = 1;
    if (hi < lo) { const tmp = lo; lo = hi; hi = tmp; }
    if (hi === lo) return 0;
    const v = Math.max(lo, Math.min(hi, Number(val)));
    if (item.log && lo > 0 && hi > lo) {
        return Math.log(v / lo) / Math.log(hi / lo);
    }
    return (v - lo) / (hi - lo);
}

function formatCtrlValForCmd(val) {
    const n = Number(val);
    if (!Number.isFinite(n)) return '0';
    const abs = Math.abs(n);
    const places = abs >= 100 ? 1 : (abs >= 10 ? 2 : 3);
    const s = n.toFixed(places);
    return s.includes('.') ? s.replace(/\.?0+$/, '') : s;
}

function formatCtrlValDisplay(val) {
    const n = Number(val);
    if (!Number.isFinite(n)) return '0';
    const abs = Math.abs(n);
    if (abs >= 1000) return (n / 1000).toFixed(abs >= 10000 ? 1 : 2).replace(/\.?0+$/, '') + 'k';
    if (abs >= 100) return n.toFixed(0);
    if (abs >= 10) return n.toFixed(1).replace(/\.0$/, '');
    return n.toFixed(2).replace(/\.?0+$/, '');
}

const sliderPendingIdx = new Set();
function dispatchSliderItem(idx) {
    const item = ctrlState.sliders[idx];
    if (!item) return;
    const template = (item.cmd || '').trim();
    if (!template) return;
    const valStr = formatCtrlValForCmd(item.value);
    const cmd = template.includes('{}') ? template.replaceAll('{}', valStr) : `${template} ${valStr}`;
    if (sendSkredCommand(cmd)) centerSpan.innerText = cmd;
}

function queueSliderSend(idx) {
    unlockAudio();
    if (sliderPendingIdx.has(idx)) return;
    sliderPendingIdx.add(idx);
    requestAnimationFrame(() => {
        sliderPendingIdx.delete(idx);
        dispatchSliderItem(idx);
    });
}

function syncBoundPadsToEngine() {
    ctrlState.syncedPads.clear();
    if (!running && !workletReady) return;
    const lines = [];
    for (const p of ctrlState.pads) {
        const c = (p.cmd || '').trim();
        if (c) {
            lines.push(`[${c}] e>${p.slot}`);
            ctrlState.syncedPads.add(p.slot);
        }
    }
    if (lines.length > 0) {
        sendSkredCommand(lines.join('\n'));
    }
}

function fireMacroPad(slot, btnEl) {
    unlockAudio();
    const p = ctrlState.pads[slot];
    const c = p ? (p.cmd || '').trim() : '';
    if (c && !ctrlState.syncedPads.has(slot)) {
        if (sendSkredCommand(`[${c}] e>${slot}\ne!${slot}`)) {
            ctrlState.syncedPads.add(slot);
        }
    } else {
        sendSkredCommand(`e!${slot}`);
    }
    if (btnEl) {
        btnEl.classList.add('pad-fired');
        setTimeout(() => btnEl.classList.remove('pad-fired'), 120);
    }
    centerSpan.innerText = (p && p.label) ? `pad ${slot}: ${p.label}` : `e!${slot}`;
}

function updateSliderRowDomFromMidi(idx) {
    const item = ctrlState.sliders[idx];
    if (!item) return;
    const row = document.querySelector(`#ctrl-tab-sliders .slider-play-row[data-slider-idx="${idx}"]`);
    if (!row) return;
    const rng = row.querySelector('.cmd-slider');
    const valEl = row.querySelector('.slider-play-val');
    if (rng) rng.value = String(Math.round(sliderValToNorm(item, item.value) * 1000));
    if (valEl) valEl.textContent = formatCtrlValDisplay(item.value);
    row.classList.add('is-midi-hit');
    if (row._midiHitTimer) clearTimeout(row._midiHitTimer);
    row._midiHitTimer = setTimeout(() => row.classList.remove('is-midi-hit'), 140);
}

function updateCtrlLearnBanner() {
    const banner = document.getElementById('ctrl-learn-banner');
    const mon = document.getElementById('ctrl-midi-mon');
    if (sliderBar) sliderBar.classList.toggle('is-midi-learning', !!ctrlState.learning);
    const learnBtn = document.getElementById('ctrl-learn-btn');
    if (learnBtn) {
        learnBtn.classList.toggle('active', !!ctrlState.learning);
        learnBtn.textContent = ctrlState.learning ? 'Done Learn' : 'Learn';
    }
    if (!banner) return;
    if (!ctrlState.learning) {
        if (mon) mon.classList.remove('is-learning');
        return;
    }
    if (mon) mon.classList.add('is-learning');
    const t = ctrlState.learnTarget;
    if (!t) {
        banner.textContent = 'MIDI Learn: click a slider or pad, then move a knob/key (Esc to exit)';
    } else if (t.kind === 'slider') {
        const s = ctrlState.sliders[t.idx];
        banner.textContent = `Waiting for CC or Pitch Bend for [${(s && s.label) || ('Slider ' + (t.idx + 1))}]...`;
    } else if (t.kind === 'pad') {
        const p = ctrlState.pads[t.slot];
        banner.textContent = `Waiting for Note or CC button for [Pad ${t.slot}${(p && p.label) ? ' · ' + p.label : ''}]...`;
    }
}

function setCtrlMidiLearning(on) {
    ctrlState.learning = !!on;
    if (!ctrlState.learning) {
        ctrlState.learnTarget = null;
    } else {
        ctrlState.editing = false;
        unlockAudio();
        if (midiInputMode === 'off') {
            applyMidiInputSelection('all', true);
        }
    }
    updateCtrlLearnBanner();
    renderCtrlPanel();
}

function buildCtrlMidiBindingsSk() {
    const lines = ['# sk3 Controls MIDI bindings'];
    ctrlState.sliders.forEach((item, idx) => {
        if (!item.midi) return;
        const ch = item.midi.ch > 0 ? String(item.midi.ch - 1) : '.';
        const tpl = (item.cmd || '').trim();
        if (!tpl) return;
        const lo = Number(item.min);
        const hi = Number(item.max);
        let cmd;
        if (item.midi.type === 'bend') {
            cmd = tpl.includes('{}') ? tpl.replaceAll('{}', '{bend}') : `${tpl} {bend}`;
        } else if (/\b(?:cut|k)\s+\{\}$/i.test(tpl)) {
            cmd = tpl.replace(/\b(?:cut|k)\s+\{\}$/i, 'K {unit}');
        } else {
            cmd = tpl.includes('{}') ? tpl.replaceAll('{}', '{unit}') : `${tpl} {unit}`;
        }
        if (item.midi.type === 'cc') {
            lines.push(`[${cmd}] /mb 11 ${ch} ${item.midi.cc}  # ${item.label || ('Slider ' + (idx + 1))} (0..1; UI range ${lo}..${hi}${item.log ? ' log' : ''})`);
        } else if (item.midi.type === 'bend') {
            lines.push(`[${cmd}] /mb 14 ${ch} .  # ${item.label || ('Slider ' + (idx + 1))} (Pitch Bend)`);
        }
    });
    ctrlState.pads.forEach((p) => {
        if (!p.midi) return;
        const ch = p.midi.ch > 0 ? String(p.midi.ch - 1) : '.';
        const cmd = (p.cmd || '').trim() || `e!${p.slot}`;
        const mType = p.midi.type === 'note' ? 9 : 11;
        lines.push(`[${cmd}] /mb ${mType} ${ch} ${p.midi.num}  # Pad ${p.slot}${p.label ? ': ' + p.label : ''}`);
    });
    return lines.length > 1 ? lines.join('\n') : '';
}

function copyCtrlMidiBindingsSk() {
    const text = buildCtrlMidiBindingsSk();
    if (!text) {
        printToTerminal('No MIDI bindings learned yet. Click Learn, pick a slider/pad, and move a knob or key.', 'info');
        return;
    }
    const done = () => printToTerminal(`Copied ${text.split('\n').length - 1} MIDI binding(s) as .sk to clipboard:\n${text}`, 'system');
    if (navigator.clipboard && navigator.clipboard.writeText) {
        navigator.clipboard.writeText(text).then(done).catch(() => { fallbackCopyText(text); done(); });
    } else {
        fallbackCopyText(text);
        done();
    }
}

const ctrlKeysState = {
    octave: 4,      // base octave (C4 = 60)
    octaves: (typeof window !== 'undefined' && window.innerWidth <= 680) ? 1 : 2,
    velocity: 100,
    hold: false,
    pcKeys: false,
    routeReady: false,
    activeNotes: new Set(),
    latchedNotes: new Set()
};

const PC_KEY_SEMITONES = {
    a: 0, w: 1, s: 2, e: 3, d: 4, f: 5, t: 6, g: 7, y: 8, h: 9, u: 10, j: 11,
    k: 12, o: 13, l: 14, p: 15, ';': 16, "'": 17
};
const SEMITONE_PC_LABELS = {
    0: 'A', 1: 'W', 2: 'S', 3: 'E', 4: 'D', 5: 'F', 6: 'T', 7: 'G', 8: 'Y',
    9: 'H', 10: 'U', 11: 'J', 12: 'K', 13: 'O', 14: 'L', 15: 'P', 16: ';', 17: "'"
};

function setVirtualMidiKeyHighlight(note, isDown) {
    const el = document.querySelector(`#ctrl-tab-keys [data-midi-note="${note}"]`);
    if (el) el.classList.toggle('is-down', !!isDown);
}

function ensureVirtualKeysRouted() {
    unlockAudio();
    if (!ensureBooted()) return false;
    if (!ctrlKeysState.routeReady) {
        const sel = document.getElementById('ctrl-midi-keys');
        if (!sel || sel.value === 'custom') {
            sendSkredCommand('/mv . 0');
            if (sel) sel.value = 'v0';
            printToTerminal('MIDI Keys auto-routed to voice 0 (/mv . 0) — pick Setup 6v Poly for chords.', 'system');
        }
        ctrlKeysState.routeReady = true;
    }
    return true;
}

function triggerVirtualMidiNoteOn(note) {
    const n = Math.max(0, Math.min(127, note | 0));
    if (!ensureVirtualKeysRouted()) return;
    if (ctrlKeysState.hold && ctrlKeysState.latchedNotes.has(n)) {
        ctrlKeysState.latchedNotes.delete(n);
        ctrlKeysState.activeNotes.delete(n);
        handleIncomingMidiMessage([0x80, n, 0]);
        return;
    }
    if (ctrlKeysState.activeNotes.has(n)) return;
    ctrlKeysState.activeNotes.add(n);
    if (ctrlKeysState.hold) ctrlKeysState.latchedNotes.add(n);
    handleIncomingMidiMessage([0x90, n, ctrlKeysState.velocity]);
}

function triggerVirtualMidiNoteOff(note, force) {
    const n = Math.max(0, Math.min(127, note | 0));
    if (!force && ctrlKeysState.hold && ctrlKeysState.latchedNotes.has(n)) return;
    if (!ctrlKeysState.activeNotes.has(n) && !ctrlKeysState.latchedNotes.has(n)) return;
    ctrlKeysState.activeNotes.delete(n);
    ctrlKeysState.latchedNotes.delete(n);
    handleIncomingMidiMessage([0x80, n, 0]);
}

function releaseAllVirtualMidiNotes() {
    const notes = new Set([...ctrlKeysState.activeNotes, ...ctrlKeysState.latchedNotes]);
    ctrlKeysState.activeNotes.clear();
    ctrlKeysState.latchedNotes.clear();
    for (const n of notes) {
        handleIncomingMidiMessage([0x80, n, 0]);
    }
}

function clearAllCtrlMidiBindings() {
    ctrlState.sliders.forEach(s => { s.midi = null; });
    ctrlState.pads.forEach(p => { p.midi = null; });
    saveCtrlSliders();
    saveCtrlPads();
    renderCtrlPanel();
    printToTerminal('Cleared all learned Controls MIDI bindings.', 'system');
}

function renderCtrlKeysTab(keysEl) {
    if (!keysEl) return;
    keysEl.innerHTML = '';

    const bar = document.createElement('div');
    bar.className = 'ctrl-keys-bar';

    const octDown = document.createElement('button');
    octDown.type = 'button';
    octDown.className = 'editor-btn';
    octDown.textContent = 'Oct -';
    octDown.disabled = ctrlKeysState.octave <= 1;
    octDown.addEventListener('click', (e) => {
        e.stopPropagation();
        releaseAllVirtualMidiNotes();
        ctrlKeysState.octave = Math.max(1, ctrlKeysState.octave - 1);
        renderCtrlKeysTab(keysEl);
    });

    const octLbl = document.createElement('span');
    octLbl.className = 'ctrl-keys-oct';
    const numOcts = ctrlKeysState.octaves === 1 ? 1 : 2;
    octLbl.textContent = numOcts === 1
        ? `C${ctrlKeysState.octave}..B${ctrlKeysState.octave}`
        : `C${ctrlKeysState.octave}..B${ctrlKeysState.octave + 1}`;

    const octUp = document.createElement('button');
    octUp.type = 'button';
    octUp.className = 'editor-btn';
    octUp.textContent = 'Oct +';
    octUp.disabled = ctrlKeysState.octave >= (numOcts === 1 ? 7 : 6);
    octUp.addEventListener('click', (e) => {
        e.stopPropagation();
        releaseAllVirtualMidiNotes();
        const maxOct = ctrlKeysState.octaves === 1 ? 7 : 6;
        ctrlKeysState.octave = Math.min(maxOct, ctrlKeysState.octave + 1);
        renderCtrlKeysTab(keysEl);
    });

    const spanBtn = document.createElement('button');
    spanBtn.type = 'button';
    spanBtn.className = 'editor-btn' + (numOcts === 1 ? ' active' : '');
    spanBtn.textContent = numOcts === 1 ? '1 Oct' : '2 Oct';
    spanBtn.title = 'Toggle wide 1-octave (thumb-friendly) vs 2-octave keyboard';
    spanBtn.addEventListener('click', (e) => {
        e.stopPropagation();
        releaseAllVirtualMidiNotes();
        ctrlKeysState.octaves = (ctrlKeysState.octaves === 1) ? 2 : 1;
        if (ctrlKeysState.octaves === 2 && ctrlKeysState.octave > 6) ctrlKeysState.octave = 6;
        renderCtrlKeysTab(keysEl);
    });

    const velSel = document.createElement('select');
    velSel.className = 'ctrl-midi-select';
    velSel.setAttribute('aria-label', 'Virtual keyboard velocity');
    velSel.title = 'Note velocity';
    [64, 100, 127].forEach(v => {
        const opt = document.createElement('option');
        opt.value = String(v);
        opt.textContent = `Vel ${v}`;
        if (v === ctrlKeysState.velocity) opt.selected = true;
        velSel.appendChild(opt);
    });
    velSel.addEventListener('change', () => {
        ctrlKeysState.velocity = parseInt(velSel.value, 10) || 100;
    });

    const holdBtn = document.createElement('button');
    holdBtn.type = 'button';
    holdBtn.className = 'editor-btn' + (ctrlKeysState.hold ? ' active' : '');
    holdBtn.textContent = 'Hold';
    holdBtn.title = 'Latch/sustain notes until clicked again';
    holdBtn.addEventListener('click', (e) => {
        e.stopPropagation();
        ctrlKeysState.hold = !ctrlKeysState.hold;
        if (!ctrlKeysState.hold) releaseAllVirtualMidiNotes();
        renderCtrlKeysTab(keysEl);
    });

    const pcBtn = document.createElement('button');
    pcBtn.type = 'button';
    pcBtn.className = 'editor-btn' + (ctrlKeysState.pcKeys ? ' active' : '');
    pcBtn.textContent = 'PC Keys';
    pcBtn.title = 'Play notes with computer keyboard (A W S E D F T G Y H U J K) when terminal is unfocused';
    pcBtn.addEventListener('click', (e) => {
        e.stopPropagation();
        ctrlKeysState.pcKeys = !ctrlKeysState.pcKeys;
        if (!ctrlKeysState.pcKeys) releaseAllVirtualMidiNotes();
        renderCtrlKeysTab(keysEl);
    });

    const polyBtn = document.createElement('button');
    polyBtn.type = 'button';
    polyBtn.className = 'editor-btn';
    polyBtn.textContent = '6v Poly';
    polyBtn.title = 'Quick-setup 6-voice poly synth on v1..v6 and route MIDI keys';
    polyBtn.style.marginLeft = 'auto';
    polyBtn.addEventListener('click', (e) => {
        e.stopPropagation();
        const sel = document.getElementById('ctrl-midi-keys');
        if (sel) {
            sel.value = 'setup_poly';
            sel.dispatchEvent(new Event('change'));
        }
    });

    const stepRecBtn = document.createElement('button');
    stepRecBtn.type = 'button';
    stepRecBtn.className = 'editor-btn step-rec-arm-pill' + ((typeof stepRecState !== 'undefined' && stepRecState.armed) ? ' is-armed' : '');
    stepRecBtn.innerHTML = '<span class="rec-dot" aria-hidden="true"></span>Step Rec';
    stepRecBtn.title = 'Open MIDI / QWERTY Step Recorder (Pattern steps or /SS streams)';
    stepRecBtn.addEventListener('click', (e) => {
        e.stopPropagation();
        if (typeof openStepRecorder === 'function') openStepRecorder();
    });

    bar.appendChild(octDown);
    bar.appendChild(octLbl);
    bar.appendChild(octUp);
    bar.appendChild(spanBtn);
    bar.appendChild(velSel);
    bar.appendChild(holdBtn);
    bar.appendChild(pcBtn);
    bar.appendChild(stepRecBtn);
    bar.appendChild(polyBtn);
    keysEl.appendChild(bar);

    // 1- or 2-octave keyboard (C..B x numOcts)
    const wrap = document.createElement('div');
    wrap.className = 'ctrl-piano-wrap' + (numOcts === 1 ? ' is-1oct' : '');
    const whites = document.createElement('div');
    whites.className = 'ctrl-piano-whites';
    wrap.appendChild(whites);

    const baseNote = (ctrlKeysState.octave + 1) * 12;
    const WHITE_SEMITONES = [0, 2, 4, 5, 7, 9, 11];
    const BLACK_MAP = [
        { semi: 1, pos: 0.72 }, { semi: 3, pos: 1.78 },
        { semi: 6, pos: 3.70 }, { semi: 8, pos: 4.75 }, { semi: 10, pos: 5.80 }
    ];
    const totalWhites = numOcts * 7;

    for (let oct = 0; oct < numOcts; oct++) {
        WHITE_SEMITONES.forEach((semi) => {
            const rel = oct * 12 + semi;
            const note = baseNote + rel;
            const k = document.createElement('div');
            k.className = 'ctrl-key-white' + (ctrlKeysState.activeNotes.has(note) ? ' is-down' : '');
            k.dataset.midiNote = String(note);
            const kbd = ctrlKeysState.pcKeys && SEMITONE_PC_LABELS[rel]
                ? `<span class="ctrl-key-kbd">${SEMITONE_PC_LABELS[rel]}</span>`
                : '';
            const lbl = semi === 0 ? `C${ctrlKeysState.octave + oct}` : '';
            k.innerHTML = `${kbd}<span>${lbl}</span>`;
            whites.appendChild(k);
        });
    }
    for (let oct = 0; oct < numOcts; oct++) {
        BLACK_MAP.forEach(({ semi, pos }) => {
            const rel = oct * 12 + semi;
            const note = baseNote + rel;
            const k = document.createElement('div');
            k.className = 'ctrl-key-black' + (ctrlKeysState.activeNotes.has(note) ? ' is-down' : '');
            k.dataset.midiNote = String(note);
            const leftPct = (((oct * 7) + pos) / totalWhites) * 100;
            k.style.left = `${leftPct.toFixed(2)}%`;
            if (ctrlKeysState.pcKeys && SEMITONE_PC_LABELS[rel]) {
                k.textContent = SEMITONE_PC_LABELS[rel];
            }
            wrap.appendChild(k);
        });
    }

    const pointerNotes = new Map();
    const noteAtPoint = (x, y) => {
        const el = document.elementFromPoint(x, y);
        const keyEl = el ? el.closest('[data-midi-note]') : null;
        return keyEl && wrap.contains(keyEl) ? parseInt(keyEl.dataset.midiNote, 10) : -1;
    };

    wrap.addEventListener('pointerdown', (e) => {
        e.preventDefault();
        e.stopPropagation();
        const note = noteAtPoint(e.clientX, e.clientY);
        if (note >= 0) {
            wrap.setPointerCapture(e.pointerId);
            pointerNotes.set(e.pointerId, note);
            triggerVirtualMidiNoteOn(note);
        }
    });
    wrap.addEventListener('pointermove', (e) => {
        if (!pointerNotes.has(e.pointerId)) return;
        const prev = pointerNotes.get(e.pointerId);
        const next = noteAtPoint(e.clientX, e.clientY);
        if (next !== prev) {
            if (prev >= 0) triggerVirtualMidiNoteOff(prev, false);
            if (next >= 0) {
                pointerNotes.set(e.pointerId, next);
                triggerVirtualMidiNoteOn(next);
            } else {
                pointerNotes.set(e.pointerId, -1);
            }
        }
    });
    const endPointer = (e) => {
        if (!pointerNotes.has(e.pointerId)) return;
        const prev = pointerNotes.get(e.pointerId);
        pointerNotes.delete(e.pointerId);
        if (prev >= 0) triggerVirtualMidiNoteOff(prev, false);
        try { wrap.releasePointerCapture(e.pointerId); } catch (_) {}
    };
    wrap.addEventListener('pointerup', endPointer);
    wrap.addEventListener('pointercancel', endPointer);

    keysEl.appendChild(wrap);
}

const CTRL_FX_STORAGE_KEY = 'skred_ctrl_fx_v1';
function defaultCtrlFxBus() {
    return {
        ms: 280,
        fb: 10,
        level: 14,
        damp: 5,
        hp: 0,
        modFreq: 4,
        modDepth: 3,
        ping: true,
        freeze: false,
        bits: 0,
        native: false
    };
}
function loadCtrlFxState() {
    const base = {
        unit: 'delay',
        bus: 1,
        voice: 0,
        buses: [defaultCtrlFxBus(), defaultCtrlFxBus(), defaultCtrlFxBus(), defaultCtrlFxBus()],
        chorus: { rate: 0.65, depth: 3.5, level: 0.7, fb: 0.15 },
        reverb: { type: 1, level: 0.6, damp: 0.45, room: 0.78 },
        sends: { dsend: 12, csend: 0.35, rsend: 0.35 }
    };
    try {
        const raw = localStorage.getItem(CTRL_FX_STORAGE_KEY);
        if (!raw) return base;
        const parsed = JSON.parse(raw);
        if (parsed && typeof parsed === 'object') {
            if (['delay', 'chorus', 'reverb'].includes(parsed.unit)) base.unit = parsed.unit;
            if (parsed.bus >= 1 && parsed.bus <= 4) base.bus = parsed.bus | 0;
            if (parsed.voice >= 0 && parsed.voice <= 7) base.voice = parsed.voice | 0;
            if (Array.isArray(parsed.buses) && parsed.buses.length === 4) {
                base.buses = parsed.buses.map(b => Object.assign(defaultCtrlFxBus(), b || {}));
            }
            if (parsed.chorus) Object.assign(base.chorus, parsed.chorus);
            if (parsed.reverb) Object.assign(base.reverb, parsed.reverb);
            if (parsed.sends) Object.assign(base.sends, parsed.sends);
        }
    } catch (_) {}
    return base;
}
const ctrlFxState = loadCtrlFxState();
function saveCtrlFxState() {
    try { localStorage.setItem(CTRL_FX_STORAGE_KEY, JSON.stringify(ctrlFxState)); } catch (_) {}
}

const fxPendingQueue = new Map();
function queueCtrlFxSend(key, buildCmd) {
    unlockAudio();
    fxPendingQueue.set(key, buildCmd);
    if (fxPendingQueue.size === 1) {
        requestAnimationFrame(() => {
            const entries = Array.from(fxPendingQueue.entries());
            fxPendingQueue.clear();
            const cmds = [];
            for (const [, fn] of entries) {
                const c = fn();
                if (c) cmds.push(c);
            }
            if (cmds.length > 0) {
                const joined = cmds.join('\n');
                if (sendSkredCommand(joined)) {
                    centerSpan.innerText = cmds[cmds.length - 1].split('\n').pop();
                }
            }
        });
    }
}

function getLiveBpmForFx() {
    const el = document.getElementById('status-bpm') || document.getElementById('bpm-display');
    if (el) {
        const m = String(el.textContent || '').match(/(\d+(?:\.\d+)?)/);
        if (m) {
            const v = parseFloat(m[1]);
            if (Number.isFinite(v) && v >= 20 && v <= 400) return v;
        }
    }
    return 120;
}

function buildDelayBusCoreCmd(busNum) {
    const b = ctrlFxState.buses[busNum - 1];
    return `delay ${busNum} 0 0 ${b.fb | 0} ${b.modFreq | 0} ${b.modDepth | 0} ${b.level | 0}\ndelay/ms ${busNum} ${Math.round(b.ms)}`;
}

function buildDelayBusFullCmd(busNum) {
    const b = ctrlFxState.buses[busNum - 1];
    return [
        `delay ${busNum} 0 0 ${b.fb | 0} ${b.modFreq | 0} ${b.modDepth | 0} ${b.level | 0}`,
        `delay/ms ${busNum} ${Math.round(b.ms)}`,
        `delay/ping ${busNum} ${b.ping ? 1 : 0}`,
        `delay/damp ${busNum} ${b.damp | 0} ${b.hp | 0}`,
        `delay/grit ${busNum} ${b.bits | 0} ${b.native ? 1 : 0}`,
        `delay/freeze ${busNum} ${b.freeze ? 1 : 0}`
    ].join('\n');
}

function buildChorusCmd() {
    const c = ctrlFxState.chorus;
    return `chorus ${Number(c.rate).toFixed(2)} ${Number(c.depth).toFixed(1)} ${Number(c.level).toFixed(2)} ${Number(c.fb).toFixed(2)}`;
}

function buildReverbCmd() {
    const r = ctrlFxState.reverb;
    return `reverb ${r.type | 0} ${Number(r.level).toFixed(2)} ${Number(r.damp).toFixed(2)} ${Number(r.room).toFixed(2)}`;
}

function buildFxSnippetText() {
    const busNum = ctrlFxState.bus;
    const v = ctrlFxState.voice;
    const s = ctrlFxState.sends;
    if (ctrlFxState.unit === 'delay') {
        return [
            `# Delay Bus ${busNum}`,
            buildDelayBusFullCmd(busNum),
            `v${v} track ${busNum} dsend ${s.dsend | 0}`
        ].join('\n');
    }
    if (ctrlFxState.unit === 'chorus') {
        return [
            '# Shared Stereo Chorus',
            buildChorusCmd(),
            `v${v} csend ${Number(s.csend).toFixed(2)}`
        ].join('\n');
    }
    return [
        '# Shared Algorithmic Reverb',
        buildReverbCmd(),
        `v${v} rsend ${Number(s.rsend).toFixed(2)}`
    ].join('\n');
}

function createFxSlider({ label, min, max, step, value, format, onInput }) {
    const wrap = document.createElement('div');
    wrap.className = 'ctrl-fx-slider';
    const head = document.createElement('div');
    head.className = 'ctrl-fx-slider-head';
    const lbl = document.createElement('span');
    lbl.className = 'ctrl-fx-slider-lbl';
    lbl.textContent = label;
    const val = document.createElement('span');
    val.className = 'ctrl-fx-slider-val';
    val.textContent = format(value);
    head.appendChild(lbl);
    head.appendChild(val);

    const rng = document.createElement('input');
    rng.type = 'range';
    rng.className = 'cmd-slider';
    rng.min = String(min);
    rng.max = String(max);
    rng.step = String(step);
    rng.value = String(value);
    rng.setAttribute('aria-label', label);
    rng.addEventListener('input', () => {
        const n = Number(rng.value);
        val.textContent = format(n);
        onInput(n);
    });
    rng.addEventListener('change', saveCtrlFxState);

    wrap.appendChild(head);
    wrap.appendChild(rng);
    return wrap;
}

function renderCtrlFxTab(fxEl) {
    if (!fxEl) return;
    fxEl.innerHTML = '';

    // Top bar: FX unit switcher + Copy .sk
    const topBar = document.createElement('div');
    topBar.className = 'ctrl-fx-bar';
    [
        { id: 'delay', label: 'Delay 1-4' },
        { id: 'chorus', label: 'Chorus' },
        { id: 'reverb', label: 'Reverb' }
    ].forEach(u => {
        const btn = document.createElement('button');
        btn.type = 'button';
        btn.className = 'editor-btn ctrl-fx-pill' + (ctrlFxState.unit === u.id ? ' active' : '');
        btn.textContent = u.label;
        btn.addEventListener('click', (e) => {
            e.stopPropagation();
            ctrlFxState.unit = u.id;
            saveCtrlFxState();
            renderCtrlFxTab(fxEl);
        });
        topBar.appendChild(btn);
    });

    const sep = document.createElement('span');
    sep.className = 'ctrl-fx-sep';
    topBar.appendChild(sep);

    const copyBtn = document.createElement('button');
    copyBtn.type = 'button';
    copyBtn.className = 'editor-btn ctrl-fx-pill';
    copyBtn.textContent = 'Copy .sk';
    copyBtn.title = 'Copy current FX settings as sk3 commands';
    copyBtn.addEventListener('click', async (e) => {
        e.stopPropagation();
        const txt = buildFxSnippetText();
        try {
            await navigator.clipboard.writeText(txt);
            copyBtn.textContent = 'Copied!';
            setTimeout(() => { copyBtn.textContent = 'Copy .sk'; }, 1200);
        } catch (_) {
            printToTerminalDirect(txt, 'system');
        }
    });
    topBar.appendChild(copyBtn);
    fxEl.appendChild(topBar);

    const card = document.createElement('div');
    card.className = 'ctrl-fx-section';

    if (ctrlFxState.unit === 'delay') {
        const busNum = ctrlFxState.bus;
        const b = ctrlFxState.buses[busNum - 1];

        // Bus selector + presets
        const busBar = document.createElement('div');
        busBar.className = 'ctrl-fx-bar';
        for (let i = 1; i <= 4; i++) {
            const btn = document.createElement('button');
            btn.type = 'button';
            btn.className = 'editor-btn ctrl-fx-pill' + (busNum === i ? ' active' : '');
            btn.textContent = `Bus ${i}`;
            btn.addEventListener('click', (e) => {
                e.stopPropagation();
                ctrlFxState.bus = i;
                saveCtrlFxState();
                renderCtrlFxTab(fxEl);
            });
            busBar.appendChild(btn);
        }

        const bSep = document.createElement('span');
        bSep.className = 'ctrl-fx-sep';
        busBar.appendChild(bSep);

        const applyPreset = (patch, label) => {
            Object.assign(b, patch);
            saveCtrlFxState();
            queueCtrlFxSend(`delay-full-${busNum}`, () => buildDelayBusFullCmd(busNum));
            renderCtrlFxTab(fxEl);
            centerSpan.innerText = `Delay Bus ${busNum}: ${label}`;
        };
        [
            { label: 'Slap', patch: { ms: 95, fb: 4, level: 13, damp: 3, hp: 2, modFreq: 2, modDepth: 1, ping: false, freeze: false, bits: 0, native: false } },
            { label: 'Dub', patch: { ms: 280, fb: 11, level: 15, damp: 6, hp: 2, modFreq: 4, modDepth: 4, ping: true, freeze: false, bits: 10, native: false } },
            { label: 'Off', patch: { fb: 0, level: 0, freeze: false } }
        ].forEach(p => {
            const pb = document.createElement('button');
            pb.type = 'button';
            pb.className = 'editor-btn ctrl-fx-pill';
            pb.textContent = p.label;
            pb.addEventListener('click', (e) => {
                e.stopPropagation();
                applyPreset(p.patch, p.label);
            });
            busBar.appendChild(pb);
        });
        card.appendChild(busBar);

        // Toggles + Tempo sync taps
        const optBar = document.createElement('div');
        optBar.className = 'ctrl-fx-bar';

        const pingBtn = document.createElement('button');
        pingBtn.type = 'button';
        pingBtn.className = 'editor-btn ctrl-fx-pill' + (b.ping ? ' active' : '');
        pingBtn.textContent = 'Ping-Pong';
        pingBtn.addEventListener('click', (e) => {
            e.stopPropagation();
            b.ping = !b.ping;
            saveCtrlFxState();
            queueCtrlFxSend(`delay-ping-${busNum}`, () => `delay/ping ${busNum} ${b.ping ? 1 : 0}`);
            renderCtrlFxTab(fxEl);
        });
        optBar.appendChild(pingBtn);

        const frzBtn = document.createElement('button');
        frzBtn.type = 'button';
        frzBtn.className = 'editor-btn ctrl-fx-pill' + (b.freeze ? ' active' : '');
        frzBtn.textContent = 'Freeze';
        frzBtn.addEventListener('click', (e) => {
            e.stopPropagation();
            b.freeze = !b.freeze;
            saveCtrlFxState();
            queueCtrlFxSend(`delay-frz-${busNum}`, () => `delay/freeze ${busNum} ${b.freeze ? 1 : 0}`);
            renderCtrlFxTab(fxEl);
        });
        optBar.appendChild(frzBtn);

        const natBtn = document.createElement('button');
        natBtn.type = 'button';
        natBtn.className = 'editor-btn ctrl-fx-pill' + (b.native ? ' active' : '');
        natBtn.textContent = 'Native SR';
        natBtn.title = 'Toggle native sample-rate mode (off = vintage 24 kHz DDL character)';
        natBtn.addEventListener('click', (e) => {
            e.stopPropagation();
            b.native = !b.native;
            saveCtrlFxState();
            queueCtrlFxSend(`delay-grit-${busNum}`, () => `delay/grit ${busNum} ${b.bits | 0} ${b.native ? 1 : 0}`);
            renderCtrlFxTab(fxEl);
        });
        optBar.appendChild(natBtn);

        const oSep = document.createElement('span');
        oSep.className = 'ctrl-fx-sep';
        optBar.appendChild(oSep);

        [
            { label: '1/8', div: 0.5 },
            { label: '3/16', div: 0.75 },
            { label: '1/4', div: 1.0 },
            { label: '3/8', div: 1.5 }
        ].forEach(d => {
            const tb = document.createElement('button');
            tb.type = 'button';
            tb.className = 'editor-btn ctrl-fx-pill';
            tb.textContent = d.label;
            tb.title = `Sync delay time to ${d.label} note at current BPM`;
            tb.addEventListener('click', (e) => {
                e.stopPropagation();
                const bpm = getLiveBpmForFx();
                const ms = Math.max(10, Math.min(1500, Math.round((60000 / bpm) * d.div)));
                b.ms = ms;
                saveCtrlFxState();
                queueCtrlFxSend(`delay-ms-${busNum}`, () => `delay/ms ${busNum} ${ms}`);
                renderCtrlFxTab(fxEl);
            });
            optBar.appendChild(tb);
        });
        card.appendChild(optBar);

        const grid = document.createElement('div');
        grid.className = 'ctrl-fx-grid';
        grid.appendChild(createFxSlider({
            label: 'Time', min: 10, max: 1500, step: 5, value: b.ms,
            format: v => `${Math.round(v)} ms`,
            onInput: v => {
                b.ms = Math.round(v);
                queueCtrlFxSend(`delay-ms-${busNum}`, () => `delay/ms ${busNum} ${b.ms}`);
            }
        }));
        grid.appendChild(createFxSlider({
            label: 'Feedback', min: 0, max: 15, step: 1, value: b.fb,
            format: v => `${v | 0}/15`,
            onInput: v => {
                b.fb = v | 0;
                queueCtrlFxSend(`delay-core-${busNum}`, () => buildDelayBusCoreCmd(busNum));
            }
        }));
        grid.appendChild(createFxSlider({
            label: 'Wet Level', min: 0, max: 15, step: 1, value: b.level,
            format: v => `${v | 0}/15`,
            onInput: v => {
                b.level = v | 0;
                queueCtrlFxSend(`delay-core-${busNum}`, () => buildDelayBusCoreCmd(busNum));
            }
        }));
        grid.appendChild(createFxSlider({
            label: 'Damp LP', min: 0, max: 15, step: 1, value: b.damp,
            format: v => `${v | 0}/15`,
            onInput: v => {
                b.damp = v | 0;
                queueCtrlFxSend(`delay-damp-${busNum}`, () => `delay/damp ${busNum} ${b.damp} ${b.hp | 0}`);
            }
        }));
        grid.appendChild(createFxSlider({
            label: 'HP Cut', min: 0, max: 15, step: 1, value: b.hp,
            format: v => `${v | 0}/15`,
            onInput: v => {
                b.hp = v | 0;
                queueCtrlFxSend(`delay-damp-${busNum}`, () => `delay/damp ${busNum} ${b.damp | 0} ${b.hp}`);
            }
        }));
        grid.appendChild(createFxSlider({
            label: 'Bits (Grit)', min: 0, max: 16, step: 1, value: b.bits,
            format: v => (v | 0) === 0 ? '12b def' : `${v | 0}-bit`,
            onInput: v => {
                b.bits = v | 0;
                queueCtrlFxSend(`delay-grit-${busNum}`, () => `delay/grit ${busNum} ${b.bits} ${b.native ? 1 : 0}`);
            }
        }));
        grid.appendChild(createFxSlider({
            label: 'Mod Rate', min: 0, max: 31, step: 1, value: b.modFreq,
            format: v => `${v | 0}/31`,
            onInput: v => {
                b.modFreq = v | 0;
                queueCtrlFxSend(`delay-core-${busNum}`, () => buildDelayBusCoreCmd(busNum));
            }
        }));
        grid.appendChild(createFxSlider({
            label: 'Mod Depth', min: 0, max: 31, step: 1, value: b.modDepth,
            format: v => `${v | 0}/31`,
            onInput: v => {
                b.modDepth = v | 0;
                queueCtrlFxSend(`delay-core-${busNum}`, () => buildDelayBusCoreCmd(busNum));
            }
        }));
        card.appendChild(grid);
    } else if (ctrlFxState.unit === 'chorus') {
        const c = ctrlFxState.chorus;
        const cBar = document.createElement('div');
        cBar.className = 'ctrl-fx-bar';
        const cTitle = document.createElement('span');
        cTitle.className = 'ctrl-fx-note';
        cTitle.textContent = 'Shared stereo chorus bus (any voice with csend > 0)';
        cBar.appendChild(cTitle);
        const cSep = document.createElement('span');
        cSep.className = 'ctrl-fx-sep';
        cBar.appendChild(cSep);
        const rst = document.createElement('button');
        rst.type = 'button';
        rst.className = 'editor-btn ctrl-fx-pill';
        rst.textContent = 'Default';
        rst.addEventListener('click', (e) => {
            e.stopPropagation();
            Object.assign(c, { rate: 0.65, depth: 3.5, level: 0.7, fb: 0.15 });
            saveCtrlFxState();
            queueCtrlFxSend('chorus', () => buildChorusCmd());
            renderCtrlFxTab(fxEl);
        });
        cBar.appendChild(rst);
        card.appendChild(cBar);

        const grid = document.createElement('div');
        grid.className = 'ctrl-fx-grid';
        grid.appendChild(createFxSlider({
            label: 'Rate', min: 0.05, max: 4.0, step: 0.05, value: c.rate,
            format: v => `${Number(v).toFixed(2)} Hz`,
            onInput: v => { c.rate = v; queueCtrlFxSend('chorus', () => buildChorusCmd()); }
        }));
        grid.appendChild(createFxSlider({
            label: 'Depth', min: 0, max: 15, step: 0.1, value: c.depth,
            format: v => `${Number(v).toFixed(1)} ms`,
            onInput: v => { c.depth = v; queueCtrlFxSend('chorus', () => buildChorusCmd()); }
        }));
        grid.appendChild(createFxSlider({
            label: 'Level', min: 0, max: 1, step: 0.02, value: c.level,
            format: v => Number(v).toFixed(2),
            onInput: v => { c.level = v; queueCtrlFxSend('chorus', () => buildChorusCmd()); }
        }));
        grid.appendChild(createFxSlider({
            label: 'Feedback', min: 0, max: 0.7, step: 0.02, value: c.fb,
            format: v => Number(v).toFixed(2),
            onInput: v => { c.fb = v; queueCtrlFxSend('chorus', () => buildChorusCmd()); }
        }));
        card.appendChild(grid);
    } else {
        const r = ctrlFxState.reverb;
        const rBar = document.createElement('div');
        rBar.className = 'ctrl-fx-bar';
        ['Room', 'Hall', 'Plate', 'Cavern'].forEach((name, idx) => {
            const btn = document.createElement('button');
            btn.type = 'button';
            btn.className = 'editor-btn ctrl-fx-pill' + ((r.type | 0) === idx ? ' active' : '');
            btn.textContent = name;
            btn.addEventListener('click', (e) => {
                e.stopPropagation();
                r.type = idx;
                saveCtrlFxState();
                queueCtrlFxSend('reverb', () => buildReverbCmd());
                renderCtrlFxTab(fxEl);
            });
            rBar.appendChild(btn);
        });
        const rSep = document.createElement('span');
        rSep.className = 'ctrl-fx-sep';
        rBar.appendChild(rSep);
        const rst = document.createElement('button');
        rst.type = 'button';
        rst.className = 'editor-btn ctrl-fx-pill';
        rst.textContent = 'Default';
        rst.addEventListener('click', (e) => {
            e.stopPropagation();
            Object.assign(r, { type: 1, level: 0.6, damp: 0.45, room: 0.78 });
            saveCtrlFxState();
            queueCtrlFxSend('reverb', () => buildReverbCmd());
            renderCtrlFxTab(fxEl);
        });
        rBar.appendChild(rst);
        card.appendChild(rBar);

        const grid = document.createElement('div');
        grid.className = 'ctrl-fx-grid';
        grid.appendChild(createFxSlider({
            label: 'Level', min: 0, max: 1, step: 0.02, value: r.level,
            format: v => Number(v).toFixed(2),
            onInput: v => { r.level = v; queueCtrlFxSend('reverb', () => buildReverbCmd()); }
        }));
        grid.appendChild(createFxSlider({
            label: 'Damping', min: 0, max: 1, step: 0.02, value: r.damp,
            format: v => Number(v).toFixed(2),
            onInput: v => { r.damp = v; queueCtrlFxSend('reverb', () => buildReverbCmd()); }
        }));
        grid.appendChild(createFxSlider({
            label: 'Room Size', min: 0, max: 0.98, step: 0.02, value: r.room,
            format: v => Number(v).toFixed(2),
            onInput: v => { r.room = v; queueCtrlFxSend('reverb', () => buildReverbCmd()); }
        }));
        card.appendChild(grid);
    }

    fxEl.appendChild(card);

    // Quick per-voice routing + send strip
    const sendsBox = document.createElement('div');
    sendsBox.className = 'ctrl-fx-sends';
    const sendTop = document.createElement('div');
    sendTop.className = 'ctrl-fx-bar';

    const vSel = document.createElement('select');
    vSel.className = 'ctrl-midi-select';
    vSel.setAttribute('aria-label', 'Voice for FX send');
    for (let i = 0; i < 8; i++) {
        const opt = document.createElement('option');
        opt.value = String(i);
        opt.textContent = `Voice v${i}`;
        if (i === ctrlFxState.voice) opt.selected = true;
        vSel.appendChild(opt);
    }
    vSel.addEventListener('change', () => {
        ctrlFxState.voice = parseInt(vSel.value, 10) || 0;
        saveCtrlFxState();
        renderCtrlFxTab(fxEl);
    });
    sendTop.appendChild(vSel);

    if (ctrlFxState.unit === 'delay') {
        const routeBtn = document.createElement('button');
        routeBtn.type = 'button';
        routeBtn.className = 'editor-btn ctrl-fx-pill';
        routeBtn.textContent = `Route v${ctrlFxState.voice} → Bus ${ctrlFxState.bus}`;
        routeBtn.title = `Assign voice v${ctrlFxState.voice} to track ${ctrlFxState.bus} so it feeds Delay Bus ${ctrlFxState.bus}`;
        routeBtn.addEventListener('click', (e) => {
            e.stopPropagation();
            const v = ctrlFxState.voice;
            const busNum = ctrlFxState.bus;
            const ds = ctrlFxState.sends.dsend | 0;
            queueCtrlFxSend(`route-v${v}`, () => `${buildDelayBusFullCmd(busNum)}\nv${v} track ${busNum} dsend ${ds}`);
        });
        sendTop.appendChild(routeBtn);

        const unrouteBtn = document.createElement('button');
        unrouteBtn.type = 'button';
        unrouteBtn.className = 'editor-btn ctrl-fx-pill';
        unrouteBtn.textContent = 'Dry (track 0)';
        unrouteBtn.title = `Remove v${ctrlFxState.voice} from delay bus (track 0 dsend 0)`;
        unrouteBtn.addEventListener('click', (e) => {
            e.stopPropagation();
            const v = ctrlFxState.voice;
            queueCtrlFxSend(`route-v${v}`, () => `v${v} track 0 dsend 0`);
        });
        sendTop.appendChild(unrouteBtn);
    }
    sendsBox.appendChild(sendTop);

    if (ctrlFxState.unit === 'delay') {
        sendsBox.appendChild(createFxSlider({
            label: `v${ctrlFxState.voice} Delay Send (track ${ctrlFxState.bus})`,
            min: 0, max: 15, step: 1, value: ctrlFxState.sends.dsend,
            format: v => `${v | 0}/15`,
            onInput: v => {
                ctrlFxState.sends.dsend = v | 0;
                const voice = ctrlFxState.voice;
                const busNum = ctrlFxState.bus;
                queueCtrlFxSend(`dsend-${voice}`, () => `v${voice} track ${busNum} dsend ${ctrlFxState.sends.dsend}`);
            }
        }));
        const hint = document.createElement('div');
        hint.className = 'ctrl-fx-note';
        hint.textContent = `Delay Bus 1..4 listens to voices on track 1..4. Moving Send auto-routes v${ctrlFxState.voice} to track ${ctrlFxState.bus}.`;
        sendsBox.appendChild(hint);
    } else if (ctrlFxState.unit === 'chorus') {
        sendsBox.appendChild(createFxSlider({
            label: `v${ctrlFxState.voice} Chorus Send`,
            min: 0, max: 1, step: 0.02, value: ctrlFxState.sends.csend,
            format: v => Number(v).toFixed(2),
            onInput: v => {
                ctrlFxState.sends.csend = v;
                const voice = ctrlFxState.voice;
                queueCtrlFxSend(`csend-${voice}`, () => `v${voice} csend ${Number(v).toFixed(2)}`);
            }
        }));
    } else {
        sendsBox.appendChild(createFxSlider({
            label: `v${ctrlFxState.voice} Reverb Send`,
            min: 0, max: 1, step: 0.02, value: ctrlFxState.sends.rsend,
            format: v => Number(v).toFixed(2),
            onInput: v => {
                ctrlFxState.sends.rsend = v;
                const voice = ctrlFxState.voice;
                queueCtrlFxSend(`rsend-${voice}`, () => `v${voice} rsend ${Number(v).toFixed(2)}`);
            }
        }));
    }

    fxEl.appendChild(sendsBox);
}

function getXyAxes() {
    const xy = ctrlState.xy;
    if (xy.preset === 'custom') {
        return { x: xy.customX, y: xy.customY };
    }
    const p = CTRL_XY_PRESETS[xy.preset] || CTRL_XY_PRESETS.acid;
    const v = String(xy.voice | 0);
    return {
        x: { ...p.x, cmd: p.x.cmd.replace(/\{V\}/g, v) },
        y: { ...p.y, cmd: p.y.cmd.replace(/\{V\}/g, v) }
    };
}

let _xySendTimer = null;
function dispatchXyValues(xNorm, yNorm, immediate) {
    const axes = getXyAxes();
    const xVal = sliderNormToVal(axes.x, xNorm);
    const yVal = sliderNormToVal(axes.y, yNorm);
    const sendNow = () => {
        if (!ensureBooted()) return;
        const fx = formatCtrlValForCmd(xVal);
        const fy = formatCtrlValForCmd(yVal);
        const c1 = axes.x.cmd.includes('{}') ? axes.x.cmd.replace(/\{\}/g, fx) : `${axes.x.cmd} ${fx}`;
        const c2 = axes.y.cmd.includes('{}') ? axes.y.cmd.replace(/\{\}/g, fy) : `${axes.y.cmd} ${fy}`;
        sendSkredCommand(`${c1}\n${c2}`);
    };
    if (immediate) {
        if (_xySendTimer) { clearTimeout(_xySendTimer); _xySendTimer = null; }
        sendNow();
    } else if (!_xySendTimer) {
        _xySendTimer = setTimeout(() => {
            _xySendTimer = null;
            sendNow();
        }, 28);
    }
    return { xVal, yVal, axes };
}

function renderCtrlXyTab(xyEl) {
    if (!xyEl) return;
    const xy = ctrlState.xy;
    const presetObj = CTRL_XY_PRESETS[xy.preset] || CTRL_XY_PRESETS.acid;
    xyEl.innerHTML = '';

    const tb = document.createElement('div');
    tb.className = 'xy-toolbar';

    const pSel = document.createElement('select');
    pSel.className = 'xy-select';
    pSel.title = 'XY Pad preset mapping';
    for (const [key, def] of Object.entries(CTRL_XY_PRESETS)) {
        const opt = document.createElement('option');
        opt.value = key;
        opt.textContent = def.name;
        if (key === xy.preset) opt.selected = true;
        pSel.appendChild(opt);
    }
    pSel.addEventListener('change', () => {
        xy.preset = pSel.value;
        saveCtrlXy();
        renderCtrlXyTab(xyEl);
    });
    tb.appendChild(pSel);

    if (presetObj.perVoice) {
        const vSel = document.createElement('select');
        vSel.className = 'xy-select';
        vSel.title = 'Target voice for XY Pad';
        for (let v = 0; v < 32; v++) {
            const opt = document.createElement('option');
            opt.value = String(v);
            opt.textContent = `v${v}`;
            if (v === (xy.voice | 0)) opt.selected = true;
            vSel.appendChild(opt);
        }
        vSel.addEventListener('change', () => {
            xy.voice = parseInt(vSel.value, 10) || 0;
            saveCtrlXy();
            renderCtrlXyTab(xyEl);
        });
        tb.appendChild(vSel);

        const gateBtn = document.createElement('button');
        gateBtn.type = 'button';
        gateBtn.className = 'editor-btn' + (xy.gate ? ' active' : '');
        gateBtn.textContent = xy.gate ? 'Gate: ON' : 'Gate';
        gateBtn.title = 'Kaoss mode: touching the XY pad triggers voice ON and releasing turns it OFF';
        gateBtn.addEventListener('click', (e) => {
            e.stopPropagation();
            xy.gate = !xy.gate;
            saveCtrlXy();
            renderCtrlXyTab(xyEl);
        });
        tb.appendChild(gateBtn);

        if (xy.preset === 'acid' || xy.preset === 'drive' || xy.preset === 'pwm') {
            const lpBtn = document.createElement('button');
            lpBtn.type = 'button';
            lpBtn.className = 'editor-btn';
            lpBtn.textContent = 'LP On';
            lpBtn.title = `Enable lowpass filter on v${xy.voice | 0} (v${xy.voice | 0} j1)`;
            lpBtn.addEventListener('click', (e) => {
                e.stopPropagation();
                if (ensureBooted()) sendSkredCommand(`v${xy.voice | 0} j1`);
            });
            tb.appendChild(lpBtn);
        }
    }

    const springBtn = document.createElement('button');
    springBtn.type = 'button';
    springBtn.className = 'editor-btn' + (xy.spring ? ' active' : '');
    springBtn.textContent = xy.spring ? 'Spring: ON' : 'Latch';
    springBtn.title = 'Toggle Latch (stays where released) vs Spring (returns to center on release)';
    springBtn.style.marginLeft = 'auto';
    springBtn.addEventListener('click', (e) => {
        e.stopPropagation();
        xy.spring = !xy.spring;
        saveCtrlXy();
        renderCtrlXyTab(xyEl);
    });
    tb.appendChild(springBtn);
    xyEl.appendChild(tb);

    const surface = document.createElement('div');
    surface.className = 'xy-surface';
    const crossX = document.createElement('div'); crossX.className = 'xy-cross-x';
    const crossY = document.createElement('div'); crossY.className = 'xy-cross-y';
    const puck = document.createElement('div'); puck.className = 'xy-puck';
    const lblX = document.createElement('span'); lblX.className = 'xy-axis-label is-x';
    const lblY = document.createElement('span'); lblY.className = 'xy-axis-label is-y';
    surface.appendChild(crossX);
    surface.appendChild(crossY);
    surface.appendChild(puck);
    surface.appendChild(lblX);
    surface.appendChild(lblY);

    function syncVisual(nx, ny) {
        const xPct = (nx * 100).toFixed(2) + '%';
        const yPct = ((1 - ny) * 100).toFixed(2) + '%';
        crossX.style.left = xPct;
        crossY.style.top = yPct;
        puck.style.left = xPct;
        puck.style.top = yPct;
        const curAxes = getXyAxes();
        const xv = formatCtrlValForCmd(sliderNormToVal(curAxes.x, nx));
        const yv = formatCtrlValForCmd(sliderNormToVal(curAxes.y, ny));
        lblX.textContent = `X ${curAxes.x.label}: ${xv}`;
        lblY.textContent = `Y ${curAxes.y.label}: ${yv}`;
    }
    syncVisual(xy.xNorm, xy.yNorm);

    let activePid = null;
    function updateFromPointer(e, immediate) {
        const rect = surface.getBoundingClientRect();
        if (rect.width <= 0 || rect.height <= 0) return;
        const nx = Math.max(0, Math.min(1, (e.clientX - rect.left) / rect.width));
        const ny = Math.max(0, Math.min(1, 1 - (e.clientY - rect.top) / rect.height));
        xy.xNorm = nx;
        xy.yNorm = ny;
        syncVisual(nx, ny);
        dispatchXyValues(nx, ny, immediate);
    }
    surface.addEventListener('pointerdown', (e) => {
        e.preventDefault();
        e.stopPropagation();
        if (typeof unlockAudio === 'function') unlockAudio();
        activePid = e.pointerId;
        surface.classList.add('is-dragging');
        try { surface.setPointerCapture(e.pointerId); } catch (_) {}
        updateFromPointer(e, true);
        if (xy.gate && presetObj.perVoice && ensureBooted()) {
            sendSkredCommand(`v${xy.voice | 0} on`);
        }
    });
    surface.addEventListener('pointermove', (e) => {
        if (activePid !== e.pointerId) return;
        e.preventDefault();
        updateFromPointer(e, false);
    });
    const endDrag = (e) => {
        if (activePid !== e.pointerId) return;
        activePid = null;
        surface.classList.remove('is-dragging');
        try { surface.releasePointerCapture(e.pointerId); } catch (_) {}
        if (xy.spring) {
            xy.xNorm = 0.5;
            xy.yNorm = 0.5;
            syncVisual(0.5, 0.5);
            dispatchXyValues(0.5, 0.5, true);
        } else {
            dispatchXyValues(xy.xNorm, xy.yNorm, true);
        }
        if (xy.gate && presetObj.perVoice && ensureBooted()) {
            sendSkredCommand(`v${xy.voice | 0} off`);
        }
        saveCtrlXy();
    };
    surface.addEventListener('pointerup', endDrag);
    surface.addEventListener('pointercancel', endDrag);
    xyEl.appendChild(surface);

    if (xy.preset === 'custom') {
        const makeAxisRow = (axisKey, obj) => {
            const row = document.createElement('div');
            row.className = 'xy-custom-grid';
            const tag = document.createElement('span');
            tag.textContent = axisKey;
            tag.style.cssText = 'font-weight:700;color:var(--color-system);';
            const cmdIn = document.createElement('input');
            cmdIn.type = 'text'; cmdIn.value = obj.cmd; cmdIn.placeholder = 'v0 k {}'; cmdIn.spellcheck = false;
            cmdIn.addEventListener('input', () => { obj.cmd = cmdIn.value; saveCtrlXy(); });
            const minIn = document.createElement('input');
            minIn.type = 'number'; minIn.step = 'any'; minIn.value = String(obj.min);
            minIn.addEventListener('change', () => { const n = Number(minIn.value); if (Number.isFinite(n)) { obj.min = n; saveCtrlXy(); syncVisual(xy.xNorm, xy.yNorm); } });
            const maxIn = document.createElement('input');
            maxIn.type = 'number'; maxIn.step = 'any'; maxIn.value = String(obj.max);
            maxIn.addEventListener('change', () => { const n = Number(maxIn.value); if (Number.isFinite(n)) { obj.max = n; saveCtrlXy(); syncVisual(xy.xNorm, xy.yNorm); } });
            const logBtn = document.createElement('button');
            logBtn.type = 'button'; logBtn.className = 'editor-btn';
            logBtn.textContent = obj.log ? 'LOG' : 'LIN';
            logBtn.addEventListener('click', (e) => {
                e.stopPropagation();
                obj.log = !obj.log;
                saveCtrlXy();
                renderCtrlXyTab(xyEl);
            });
            row.appendChild(tag); row.appendChild(cmdIn); row.appendChild(minIn); row.appendChild(maxIn); row.appendChild(logBtn);
            return row;
        };
        xyEl.appendChild(makeAxisRow('X', xy.customX));
        xyEl.appendChild(makeAxisRow('Y', xy.customY));
    }
}

const CTRL_AUTO_PRESETS = [
    { id: 'lp_rise',  name: 'LP Rise',       defId: 10, dsl: 'param top 3400 200 12000, set filter 320, ramp filter top in 2.0 exp' },
    { id: 'lp_drop',  name: 'LP Drop',       defId: 11, dsl: 'param low 240 80 4000, set filter 4200, ramp filter low in 1.5 exp' },
    { id: 'p_dive',   name: 'Pitch Dive',    defId: 12, dsl: 'set bend 0.5, ramp bend 0 in 0.12 exp, ramp bend -0.6 in 0.35 quad' },
    { id: 'autopan',  name: 'Auto-Pan',      defId: 13, dsl: 'set pan -0.8, ramp pan 0.8 in 1.0 linear, ramp pan -0.8 in 1.0 linear, loop 1 0' },
    { id: 'wobble',   name: 'Filter Wobble', defId: 14, dsl: 'param rate 3.5 0.2 16, lfo filter rate 1400 900 sine' },
    { id: 'noise_sw', name: 'Noise Swell',   defId: 15, dsl: 'set nm 0, ramp nm 0.65 in 1.8 exp, ramp nm 0 in 0.4 linear' }
];

const ctrlAutoState = {
    voice: 0,
    lane: 0,
    defId: 10,
    dsl: CTRL_AUTO_PRESETS[0].dsl,
    lanes: new Map(), // "v:l" -> { voice, lane, defId, label, running, dsl }
    paramVals: new Map() // "defId:idx" -> number
};

function parseAutoDslPreview(dsl) {
    const clean = String(dsl || '').replace(/^\[|\]$/g, '').trim();
    const toks = clean ? clean.split(/[\s,;]+/).filter(Boolean) : [];
    const params = [];
    const segs = [];
    let curDest = '';
    let curVal = 0;
    let hasCur = false;
    let looping = false;
    const resolveNum = (tok, fallback) => {
        if (!tok) return fallback;
        const p = params.find(x => x.name.toLowerCase() === tok.toLowerCase());
        if (p) return p.val;
        const m = /^p([0-7])$/i.exec(tok);
        if (m && params[+m[1]]) return params[+m[1]].val;
        const num = parseFloat(tok);
        if (!Number.isFinite(num)) return fallback;
        if (/bar/i.test(tok)) return num * 2.0;
        if (/ms$/i.test(tok)) return num * 0.001;
        if (/b(eat)?s?$/i.test(tok)) return num * 0.5;
        return num;
    };
    const isNumLike = (t) => !!t && /^[+-]?\d/.test(t);
    let i = 0;
    while (i < toks.length) {
        const kw = toks[i++].toLowerCase();
        if (kw === 'param' && i + 1 < toks.length) {
            const name = toks[i++];
            const defVal = parseFloat(toks[i++]);
            let min = 0, max = Math.max(10, Math.abs(defVal) * 2 || 1);
            if (isNumLike(toks[i]) && isNumLike(toks[i + 1])) {
                min = parseFloat(toks[i++]);
                max = parseFloat(toks[i++]);
            }
            const idx = params.length;
            const key = `${ctrlAutoState.defId}:${idx}`;
            const val = ctrlAutoState.paramVals.has(key) ? ctrlAutoState.paramVals.get(key) : (Number.isFinite(defVal) ? defVal : 0);
            params.push({ idx, name, defVal: Number.isFinite(defVal) ? defVal : 0, min, max, val });
        } else if (kw === 'set' && i + 1 < toks.length) {
            curDest = toks[i++];
            curVal = resolveNum(toks[i++], 0);
            hasCur = true;
            segs.push({ kind: 'set', val: curVal, dur: 0 });
        } else if (kw === 'ramp' && i + 2 < toks.length) {
            curDest = toks[i++];
            const tgt = resolveNum(toks[i++], 1);
            if (toks[i] && toks[i].toLowerCase() === 'in') i++;
            const dur = Math.max(0.01, resolveNum(toks[i++], 0.5));
            let curve = 'linear';
            if (toks[i] && /^(linear|quad|quadratic|exp|exponential|rc|log)$/i.test(toks[i])) {
                curve = toks[i++].toLowerCase();
            }
            const from = hasCur ? curVal : 0;
            segs.push({ kind: 'ramp', from, to: tgt, dur, curve });
            curVal = tgt;
            hasCur = true;
        } else if (kw === 'wait' && i < toks.length) {
            const dur = Math.max(0.01, resolveNum(toks[i++], 0.25));
            segs.push({ kind: 'wait', val: hasCur ? curVal : 0, dur });
        } else if (kw === 'lfo' && i + 2 < toks.length) {
            curDest = toks[i++];
            const rate = Math.max(0.1, resolveNum(toks[i++], 2));
            const n1 = resolveNum(toks[i++], 0);
            let center = 0, depth = n1;
            if (toks[i] && (isNumLike(toks[i]) || params.some(x => x.name.toLowerCase() === toks[i].toLowerCase()))) {
                center = n1;
                depth = resolveNum(toks[i++], 1);
            }
            let shape = 'sine';
            if (toks[i] && /^(sin|sine|tri|triangle|saw|sawtooth|sqr|square)$/i.test(toks[i])) {
                shape = toks[i++].toLowerCase();
            }
            segs.push({ kind: 'lfo', rate, center, depth, shape, dur: 2.0 });
            looping = true;
        } else if (kw === 'loop') {
            looping = true;
            if (isNumLike(toks[i])) i++;
            if (isNumLike(toks[i])) i++;
        }
    }
    return { params, segs, dest: curDest || 'param', looping };
}

function buildAutoCurveSvg(parsed) {
    const W = 280, H = 58, padX = 6, padY = 6;
    const pts = [];
    let t = 0;
    let totalDur = parsed.segs.reduce((a, s) => a + (s.dur || 0), 0);
    if (totalDur <= 0) totalDur = 1;
    const sampleSeg = (s) => {
        if (s.kind === 'set') {
            pts.push([t, s.val]);
        } else if (s.kind === 'wait') {
            pts.push([t, s.val]);
            t += s.dur;
            pts.push([t, s.val]);
        } else if (s.kind === 'ramp') {
            const N = 24;
            for (let k = 0; k <= N; k++) {
                const u = k / N;
                let shaped = u;
                if (s.curve.startsWith('quad')) shaped = u * u;
                else if (s.curve.startsWith('exp')) shaped = (Math.exp(3.2 * u) - 1) / (Math.exp(3.2) - 1);
                else if (s.curve === 'rc' || s.curve === 'log') shaped = 1 - Math.exp(-4.0 * u);
                pts.push([t + u * s.dur, s.from + (s.to - s.from) * shaped]);
            }
            t += s.dur;
        } else if (s.kind === 'lfo') {
            const N = 64;
            const cycles = Math.min(8, Math.max(1.5, s.rate * 0.75));
            for (let k = 0; k <= N; k++) {
                const u = k / N;
                const ph = (u * cycles) % 1;
                let w = Math.sin(ph * Math.PI * 2);
                if (s.shape.startsWith('tri')) w = 1 - 4 * Math.abs(ph - 0.5);
                else if (s.shape.startsWith('saw')) w = 2 * ph - 1;
                else if (s.shape.startsWith('sq')) w = ph < 0.5 ? 1 : -1;
                pts.push([t + u * s.dur, s.center + s.depth * w]);
            }
            t += s.dur;
        }
    };
    parsed.segs.forEach(sampleSeg);
    if (pts.length < 2) {
        return {
            svg: `<svg viewBox="0 0 ${W} ${H}" preserveAspectRatio="none"><line x1="${padX}" y1="${H/2}" x2="${W-padX}" y2="${H/2}" stroke="var(--color-dim)" stroke-dasharray="3 3" stroke-width="1.2"/></svg>`,
            metaL: parsed.dest,
            metaR: 'Add set / ramp / lfo'
        };
    }
    let minV = Infinity, maxV = -Infinity;
    for (const [, v] of pts) { if (v < minV) minV = v; if (v > maxV) maxV = v; }
    if (Math.abs(maxV - minV) < 1e-6) { minV -= 1; maxV += 1; }
    const toX = (x) => padX + (x / totalDur) * (W - padX * 2);
    const toY = (v) => H - padY - ((v - minV) / (maxV - minV)) * (H - padY * 2);
    const d = pts.map(([x, v], idx) => `${idx ? 'L' : 'M'}${toX(x).toFixed(1)},${toY(v).toFixed(1)}`).join(' ');
    const area = `${d} L${toX(pts[pts.length - 1][0]).toFixed(1)},${H - padY} L${toX(pts[0][0]).toFixed(1)},${H - padY} Z`;
    return {
        svg: `<svg viewBox="0 0 ${W} ${H}" preserveAspectRatio="none">` +
             `<line x1="${padX}" y1="${H/2}" x2="${W-padX}" y2="${H/2}" stroke="var(--scope-canvas-border)" stroke-width="0.8"/>` +
             `<path d="${area}" fill="var(--accent-soft)" opacity="0.55"/>` +
             `<path d="${d}" fill="none" stroke="var(--color-system)" stroke-width="1.9" stroke-linejoin="round" stroke-linecap="round"/>` +
             `</svg>`,
        metaL: `${parsed.dest.toUpperCase()} (${minV.toFixed(1)} .. ${maxV.toFixed(1)})`,
        metaR: `${totalDur.toFixed(2)}s${parsed.looping ? ' · LOOP' : ''}`
    };
}


const voiceInspectorState = {
    voice: 0,
    envTarget: 0,
    lfoTarget: 1,
    syncTimer: 0,
    dragging: false,
    pendingRender: false,
    _dragBound: false,
    voices: Array.from({ length: 256 }, () => ({
        name: '', wave: 0, note: 60, amp: -6, pan: 0, pwm: 0.5, loop: 1, muted: 0,
        links: [],
        filtMode: 0, filtChar: 0, cut: 8000, res: 0.707, drive: 0,
        envs: [
            { active: false, a: 0.01, d: 0.2, s: 0.7, r: 0.2, depth: 0 },
            { active: false, a: 0.01, d: 0.2, s: 0.5, r: 0.2, depth: 1200 },
            { active: false, a: 0.01, d: 0.1, s: 0.0, r: 0.1, depth: 12 },
            { active: false, a: 0.01, d: 0.2, s: 0.5, r: 0.2, depth: 0.5 },
            { active: false, a: 0.01, d: 0.2, s: 0.5, r: 0.2, depth: 0.2 },
            { active: false, a: 0.01, d: 0.2, s: 0.5, r: 0.2, depth: 0 },
            { active: false, a: 0.01, d: 0.2, s: 0.5, r: 0.2, depth: 0 },
            { active: false, a: 0.01, d: 0.2, s: 0.5, r: 0.2, depth: 0 },
            { active: false, a: 0.01, d: 0.2, s: 0.5, r: 0.2, depth: 0 }
        ],
        lfos: [
            { active: false, shape: 0, rate: 2.0, depth: 0 },
            { active: false, shape: 0, rate: 1.0, depth: 0 },
            { active: false, shape: 0, rate: 5.0, depth: 0 },
            { active: false, shape: 0, rate: 1.5, depth: 0 },
            { active: false, shape: 0, rate: 1.5, depth: 0 },
            { active: false, shape: 0, rate: 0.5, depth: 0 },
            { active: false, shape: 0, rate: 1.0, depth: 0 },
            { active: false, shape: 0, rate: 1.0, depth: 0 },
            { active: false, shape: 0, rate: 1.0, depth: 0 }
        ],
        autoLanes: [],
        ds: 0, rsend: 0, csend: 0, nm: 0,
        grain: 0, gms: 25, gsemi: 0, gt: 1.0, gfz: 0, gjms: 0
    }))
};

const VOICE_ENV_NAMES = ['AMP', 'FILT', 'FREQ', 'CZ', 'PWM', 'PAN', 'RES', 'NOISE', 'DELAY'];
const VOICE_LFO_SHAPES = ['SIN', 'SQR', 'SAW', 'SAW_UP', 'TRI'];

function getVoiceInsp(v) {
    return voiceInspectorState.voices[Math.max(0, Math.min(255, v | 0))];
}

function requestVoiceStatusSilent(v) {
    const vid = Math.max(0, Math.min(255, v | 0));
    if (!ensureBooted()) return;
    if ((useWorklet || workletReady || (!workletFailed && workletNode)) && workletNode) {
        workletNode.port.postMessage({ type: 'voice_status', voice: vid });
        return;
    }
    if (typeof Module !== 'undefined' && typeof Module._skred_voice_status === 'function') {
        const ptr = Module._skred_voice_status(vid);
        const text = ptr ? Module.UTF8ToString(ptr) : '';
        if (text && typeof handleVoiceStatusLogLine === 'function') handleVoiceStatusLogLine(text);
        return;
    }
    sendSkredUiCommand(`v${vid} ?`);
}

function scheduleVoiceInspectorSync() {
    if (voiceInspectorState.dragging) return;
    if (typeof isCtrlTabActiveAnywhere !== 'function' || !isCtrlTabActiveAnywhere('voice')) return;
    if (voiceInspectorState.syncTimer) clearTimeout(voiceInspectorState.syncTimer);
    voiceInspectorState.syncTimer = setTimeout(() => {
        voiceInspectorState.syncTimer = 0;
        requestVoiceStatusSilent(voiceInspectorState.voice);
    }, 150);
}

function buildVoiceSkodeLine(v) {
    const st = getVoiceInsp(v);
    const parts = [
        `v${v}`,
    ];
    if (st.name) parts.push(`[${st.name}]`, 'vt');
    parts.push(
        `w${st.wave}`, `n${Math.round(st.note)}`,
        `a${Number(st.amp).toFixed(1)}`, `p${Number(st.pan).toFixed(2)}`
    );
    if (st.wave === 1 || st.wave === 11) parts.push(`pw ${Number(st.pwm).toFixed(2)}`);
    parts.push(`l${st.loop ? 1 : 0}`);
    if (st.muted) parts.push('m1');
    if (st.filtMode > 0) {
        parts.push(st.filtChar ? `j ${st.filtMode} ${st.filtChar} k${Math.round(st.cut)} q${Number(st.res).toFixed(2)}` : `j${st.filtMode} k${Math.round(st.cut)} q${Number(st.res).toFixed(2)}`);
    } else {
        parts.push('j0');
    }
    const ae = st.envs[0];
    parts.push(`env AMP ${ae.a} ${ae.d} ${ae.s} ${ae.r}`);
    if (st.ds > 0) parts.push(`ds ${Number(st.ds).toFixed(2)}`);
    if (st.rsend > 0) parts.push(`rsend ${Number(st.rsend).toFixed(2)}`);
    if (st.csend > 0) parts.push(`csend ${Number(st.csend).toFixed(2)}`);
    if (st.grain) {
        parts.push(`grain 1 gms ${Math.round(st.gms)} gsemi ${Number(st.gsemi).toFixed(1)} gt ${st.gfz ? 0 : Number(st.gt).toFixed(2)} gjms ${Math.round(st.gjms)}`);
    }
    return parts.join(' ');
}

function handleVoiceStatusLogLine(line) {
    const m = String(line || '').trim().match(/^v(\d+)\s+(.+)$/);
    if (!m) return;
    const v = parseInt(m[1], 10);
    if (isNaN(v) || v < 0 || v > 255) return;
    const st = getVoiceInsp(v);
    let rest = m[2];
    const vtMatch = rest.match(/\[([^\]]*)\]\s*vt\b/);
    if (vtMatch) {
        st.name = vtMatch[1].trim();
        rest = rest.replace(vtMatch[0], ' ');
    } else if (/\bw\d+\b/.test(rest)) {
        st.name = '';
    }
    const hasParams = /\bw\d+\b/.test(rest);
    if (hasParams) {
        st.muted = 0;
        st.filtMode = 0;
        st.filtChar = 0;
        st.links = [];
        st.autoLanes = [];
        st.envs.forEach(e => { e.active = false; });
        st.lfos.forEach(l => { l.active = false; });
    }
    const toks = rest.trim().split(/\s+/);
    for (let i = 0; i < toks.length; i++) {
        const t = toks[i];
        if (/^w(\d+)$/.test(t)) st.wave = parseInt(t.slice(1), 10);
        else if (/^n(-?\d+(?:\.\d+)?)$/.test(t)) st.note = parseFloat(t.slice(1));
        else if (/^a(-?\d+(?:\.\d+)?)$/.test(t)) st.amp = parseFloat(t.slice(1));
        else if (/^p(-?\d+(?:\.\d+)?)$/.test(t)) st.pan = parseFloat(t.slice(1));
        else if (/^pw(-?\d+(?:\.\d+)?)$/.test(t)) st.pwm = parseFloat(t.slice(2));
        else if (/^B([01])$/.test(t)) st.loop = parseInt(t.slice(1), 10);
        else if (/^m([01])$/.test(t)) st.muted = parseInt(t.slice(1), 10);
        else if (/^L(-?\d+(?:\.\d+)?)$/.test(t)) st.links.push(`Lag: ${t.slice(1)}s`);
        else if (/^F(\d+),/.test(t)) st.links.push(`FM←v${t.match(/^F(\d+)/)[1]}`);
        else if (/^A(\d+),/.test(t)) st.links.push(`AM←v${t.match(/^A(\d+)/)[1]}`);
        else if (/^C(\d+),/.test(t)) st.links.push(`CZ←v${t.match(/^C(\d+)/)[1]}`);
        else if (/^PW(\d+),/.test(t)) st.links.push(`PW←v${t.match(/^PW(\d+)/)[1]}`);
        else if (/^k(\d+(?:\.\d+)?)$/.test(t)) st.cut = parseFloat(t.slice(1));
        else if (/^q(\d+(?:\.\d+)?)$/.test(t)) st.res = parseFloat(t.slice(1));
        else if (/^c(\d+),(-?\d+(?:\.\d+)?)$/.test(t)) { const cm = t.match(/^c(\d+),(-?\d+(?:\.\d+)?)$/); st.czMode = parseInt(cm[1], 10); st.czDist = parseFloat(cm[2]); }
        else if (/^ds(\d+(?:\.\d+)?)$/.test(t)) st.ds = parseFloat(t.slice(2));
        else if (/^rsend(\d+(?:\.\d+)?)$/.test(t)) st.rsend = parseFloat(t.slice(5));
        else if (/^csend(\d+(?:\.\d+)?)$/.test(t)) st.csend = parseFloat(t.slice(5));
        else if (/^nm(\d+(?:\.\d+)?)$/.test(t)) st.nm = parseFloat(t.slice(2));
        else if (/^aa(\d+),(\d+)$/.test(t)) { const am = t.match(/^aa(\d+),(\d+)$/); st.autoLanes.push({ lane: parseInt(am[1], 10), defId: parseInt(am[2], 10) }); }
        else if (/^kd$/ === t && toks[i + 1] !== undefined) st.envs[1].depth = parseFloat(toks[++i]);
        else if (/^pd$/ === t && toks[i + 1] !== undefined) st.envs[2].depth = parseFloat(toks[++i]);
        else if (/^cd$/ === t && toks[i + 1] !== undefined) st.envs[3].depth = parseFloat(toks[++i]);
        else if (/^pwd$/ === t && toks[i + 1] !== undefined) st.envs[4].depth = parseFloat(toks[++i]);
        else if (/^j(\d+)(?:,(\d+))?$/.test(t)) {
            const jm = t.match(/^j(\d+)(?:,(\d+))?$/);
            st.filtMode = parseInt(jm[1], 10);
            if (jm[2] !== undefined) {
                st.filtChar = parseInt(jm[2], 10) || 0;
            } else if (toks[i + 1] === '0' || toks[i + 1] === '1' || toks[i + 1] === '2') {
                st.filtChar = parseInt(toks[++i], 10) || 0;
            }
        } else if (t === 'env' && toks[i + 1]) {
            const ep = toks[++i].split(',').map(Number);
            if (ep.length >= 5 && ep[0] >= 0 && ep[0] < 9) {
                st.envs[ep[0]].active = true;
                st.envs[ep[0]].a = ep[1]; st.envs[ep[0]].d = ep[2]; st.envs[ep[0]].s = ep[3]; st.envs[ep[0]].r = ep[4];
            }
        } else if (t === 'lfo' && toks[i + 1]) {
            const lp = toks[++i].split(',').map(Number);
            if (lp.length >= 3 && lp[0] >= 0 && lp[0] < 9) {
                st.lfos[lp[0]].active = true;
                st.lfos[lp[0]].rate = lp[1];
                st.lfos[lp[0]].depth = lp[2];
                st.lfos[lp[0]].shape = lp.length >= 4 ? (lp[3] | 0) : 0;
            }
        } else if (t === 'grain' && toks[i + 1] !== undefined) {
            st.grain = parseInt(toks[++i], 10) ? 1 : 0;
        } else if (t === 'gms' && toks[i + 1] !== undefined) {
            st.gms = parseFloat(toks[++i]);
        } else if (t === 'gp' && toks[i + 1] !== undefined) {
            const gp = parseFloat(toks[++i]);
            if (gp > 0) st.gsemi = Math.round(12 * Math.log2(gp) * 10) / 10;
        } else if (t === 'gt' && toks[i + 1] !== undefined) {
            st.gt = parseFloat(toks[++i]);
            st.gfz = Math.abs(st.gt) < 1e-4 ? 1 : 0;
        } else if (t === 'gjms' && toks[i + 1] !== undefined) {
            st.gjms = parseFloat(toks[++i]);
        }
    }
    if (v === voiceInspectorState.voice && isCtrlTabActiveAnywhere('voice')) {
        if (voiceInspectorState.dragging) {
            voiceInspectorState.pendingRender = true;
        } else {
            const el = document.getElementById('ctrl-tab-voice');
            if (el) renderCtrlVoiceTab(el);
        }
    }
}

function renderCtrlVoiceTab(container) {
    if (!container) return;
    const v = voiceInspectorState.voice;
    const st = getVoiceInsp(v);
    const catalog = (typeof getAllWaveCatalog === 'function') ? getAllWaveCatalog() : [];
    const sendV = (cmd) => {
        if (typeof sendSkredUiCommand === 'function') sendSkredUiCommand(`v${v} ${cmd}`);
        const codeEl = container.querySelector('.ctrl-voice-skode code');
        if (codeEl) codeEl.textContent = buildVoiceSkodeLine(v);
    };
    const selectVoice = (nv) => {
        const clamped = Math.max(0, Math.min(255, nv | 0));
        voiceInspectorState.voice = clamped;
        requestVoiceStatusSilent(clamped);
        renderCtrlVoiceTab(container);
    };
    const endVoiceRangeDrag = () => {
        if (!voiceInspectorState.dragging) return;
        voiceInspectorState.dragging = false;
        if (voiceInspectorState.pendingRender) {
            voiceInspectorState.pendingRender = false;
            const el = document.getElementById('ctrl-tab-voice');
            if (el && isCtrlTabActiveAnywhere('voice')) renderCtrlVoiceTab(el);
        }
    };
    if (!voiceInspectorState._dragBound) {
        voiceInspectorState._dragBound = true;
        window.addEventListener('pointerup', endVoiceRangeDrag);
        window.addEventListener('pointercancel', endVoiceRangeDrag);
        window.addEventListener('mouseup', endVoiceRangeDrag);
    }
    const mkRange = (lbl, val, min, max, step, fmt, onChg, isLog = false) => {
        const row = document.createElement('div');
        row.className = 'ctrl-voice-row';
        const l = document.createElement('label');
        l.textContent = lbl;
        const inp = document.createElement('input');
        inp.type = 'range';
        const toVal = isLog
            ? (t => min * Math.pow(max / min, t))
            : (t => t);
        const toSlider = isLog
            ? (v => Math.log(Math.max(min, Math.min(max, v)) / min) / Math.log(max / min))
            : (v => v);
        inp.min = isLog ? '0' : String(min);
        inp.max = isLog ? '1' : String(max);
        inp.step = isLog ? '0.001' : String(step);
        inp.value = String(toSlider(val));
        const span = document.createElement('span');
        span.className = 'ctrl-voice-val';
        span.textContent = fmt(val);
        const startDrag = () => {
            voiceInspectorState.dragging = true;
            if (voiceInspectorState.syncTimer) {
                clearTimeout(voiceInspectorState.syncTimer);
                voiceInspectorState.syncTimer = 0;
            }
        };
        inp.addEventListener('pointerdown', startDrag);
        inp.addEventListener('mousedown', startDrag);
        inp.addEventListener('change', endVoiceRangeDrag);
        inp.addEventListener('blur', endVoiceRangeDrag);
        inp.addEventListener('input', () => {
            const nv = toVal(parseFloat(inp.value));
            span.textContent = fmt(nv);
            onChg(nv);
        });
        row.append(l, inp, span);
        return row;
    };
    const mkAct = (txt, title, fn) => {
        const b = document.createElement('button');
        b.type = 'button';
        b.className = 'editor-btn';
        b.textContent = txt;
        b.title = title;
        b.addEventListener('click', fn);
        return b;
    };

    container.innerHTML = '';
    const wrap = document.createElement('div');
    wrap.className = 'ctrl-voice-wrap';

    // Top row: quick v0..v7 pills + 0..255 stepper + actions
    const top = document.createElement('div');
    top.className = 'ctrl-voice-top';
    const pills = document.createElement('div');
    pills.className = 'ctrl-voice-pills';
    for (let i = 0; i < 8; i++) {
        const b = document.createElement('button');
        b.type = 'button';
        b.className = 'ctrl-voice-pill' + (i === v ? ' active' : '');
        b.textContent = `v${i}`;
        b.addEventListener('click', () => selectVoice(i));
        pills.appendChild(b);
    }
    const stepBox = document.createElement('div');
    stepBox.className = 'ctrl-voice-step';
    const vNum = document.createElement('input');
    vNum.type = 'number';
    vNum.className = 'ctrl-voice-num';
    vNum.min = '0'; vNum.max = '255'; vNum.value = String(v);
    vNum.title = 'Jump to any voice v0..v255';
    vNum.addEventListener('change', () => selectVoice(parseInt(vNum.value, 10) || 0));
    stepBox.append(
        mkAct('-', 'Previous voice', () => selectVoice(v - 1)),
        vNum,
        mkAct('+', 'Next voice', () => selectVoice(v + 1))
    );
    const muteBtn = mkAct(st.muted ? 'MUTED' : 'Mute', `Toggle master mute (v${v} m1 / m0)`, () => {
        st.muted = st.muted ? 0 : 1;
        sendV(`m${st.muted}`);
        renderCtrlVoiceTab(container);
    });
    if (st.muted) muteBtn.classList.add('active');
    top.append(
        pills, stepBox,
        mkAct('Trig', `Trigger v${v} (v${v} on)`, () => sendV('on')),
        mkAct('Off', `Gate off v${v} (v${v} off)`, () => sendV('off')),
        muteBtn,
        mkAct('Sync', `Query live engine state (v${v} ?)`, () => {
            requestVoiceStatusSilent(v);
        }),
        mkAct('Reset', `Reset v${v} (reset ${v})`, () => {
            if (typeof sendSkredUiCommand === 'function') sendSkredUiCommand(`reset ${v}`);
            setTimeout(() => {
                requestVoiceStatusSilent(v);
            }, 60);
        })
    );
    wrap.appendChild(top);

    // Status badges: name + mute + links
    const badges = document.createElement('div');
    badges.className = 'ctrl-voice-badges';
    const nameInp = document.createElement('input');
    nameInp.type = 'text';
    nameInp.className = 'ctrl-voice-badge';
    nameInp.style.minWidth = '110px';
    nameInp.style.maxWidth = '180px';
    nameInp.value = st.name || '';
    nameInp.placeholder = `v${v} name (vt)...`;
    nameInp.title = `Voice name (v${v} [name] vt)`;
    nameInp.addEventListener('change', () => {
        const clean = nameInp.value.replace(/[\[\]\r\n]/g, '').trim();
        st.name = clean;
        sendV(`[${clean}] vt`);
    });
    const mBadge = document.createElement('span');
    mBadge.className = 'ctrl-voice-badge';
    mBadge.textContent = st.muted ? 'Output: Muted (m1)' : 'Output: Active';
    const lBadge = document.createElement('span');
    lBadge.className = 'ctrl-voice-badge' + (st.links.length ? ' is-linked' : '');
    lBadge.textContent = st.links.length ? `Links: ${st.links.join(', ')}` : 'Links: none';
    badges.append(nameInp, mBadge, lBadge);
    if (st.autoLanes && st.autoLanes.length) {
        const aBadge = document.createElement('button');
        aBadge.type = 'button';
        aBadge.className = 'ctrl-voice-badge is-linked';
        aBadge.style.cursor = 'pointer';
        aBadge.title = 'Open Automation Lanes tab for this voice';
        aBadge.textContent = `Auto: ${st.autoLanes.map(a => `L${a.lane}#${a.defId}`).join(', ')} →`;
        aBadge.addEventListener('click', () => {
            if (typeof ctrlAutoState !== 'undefined') {
                ctrlAutoState.voice = v;
                ctrlAutoState.lane = st.autoLanes[0].lane;
            }
            const autoBtn = document.querySelector('.ctrl-tab-btn[data-ctrl-tab="auto"]');
            if (autoBtn) autoBtn.click();
        });
        badges.appendChild(aBadge);
    }
    wrap.appendChild(badges);

    const grid = document.createElement('div');
    grid.className = 'ctrl-voice-grid';

    // 1. Oscillator & Pitch
    const oscCard = document.createElement('div');
    oscCard.className = 'ctrl-voice-card';
    oscCard.innerHTML = '<div class="ctrl-voice-card-title">Oscillator &amp; Pitch</div>';
    const waveRow = document.createElement('div');
    waveRow.className = 'ctrl-voice-row';
    const waveLbl = document.createElement('label');
    waveLbl.textContent = 'Wave';
    const waveSel = document.createElement('select');
    waveSel.className = 'ctrl-auto-select';
    waveSel.style.flex = '1 1 auto';
    const seenIds = new Set();
    catalog.forEach(w => {
        if (seenIds.has(w.id)) return;
        seenIds.add(w.id);
        const opt = document.createElement('option');
        opt.value = String(w.id);
        opt.textContent = `w${w.id} ${w.name}`;
        waveSel.appendChild(opt);
    });
    if (!seenIds.has(st.wave)) {
        const opt = document.createElement('option');
        opt.value = String(st.wave);
        opt.textContent = `w${st.wave}`;
        waveSel.appendChild(opt);
    }
    waveSel.value = String(st.wave);
    waveSel.addEventListener('change', () => { st.wave = parseInt(waveSel.value, 10) || 0; sendV(`w${st.wave}`); });
    waveRow.append(waveLbl, waveSel);
    oscCard.appendChild(waveRow);
    oscCard.appendChild(mkRange('Note', st.note, 12, 108, 1, x => `n${Math.round(x)}`, x => { st.note = x; sendV(`n${Math.round(x)}`); }));
    oscCard.appendChild(mkRange('Amp dB', st.amp, -48, 6, 0.5, x => `${x.toFixed(1)}`, x => { st.amp = x; sendV(`a${x.toFixed(1)}`); }));
    oscCard.appendChild(mkRange('Pan', st.pan, -1, 1, 0.02, x => x.toFixed(2), x => { st.pan = x; sendV(`p${x.toFixed(2)}`); }));
    oscCard.appendChild(mkRange('PWM', st.pwm, 0.05, 0.95, 0.01, x => x.toFixed(2), x => { st.pwm = x; sendV(`pw ${x.toFixed(2)}`); }));
    grid.appendChild(oscCard);

    // 2. Filter & Sends
    const filtCard = document.createElement('div');
    filtCard.className = 'ctrl-voice-card';
    filtCard.innerHTML = '<div class="ctrl-voice-card-title">Filter &amp; Sends</div>';
    const fRow = document.createElement('div');
    fRow.className = 'ctrl-voice-row';
    const fLbl = document.createElement('label');
    fLbl.textContent = 'Filter';
    const fSel = document.createElement('select');
    fSel.className = 'ctrl-auto-select';
    [['0', 'Off'], ['1', 'LP'], ['2', 'HP'], ['3', 'BP'], ['4', 'Notch'], ['5', 'Allpass'], ['6', 'LP+BP']].forEach(([val, txt]) => {
        const o = document.createElement('option'); o.value = val; o.textContent = txt; fSel.appendChild(o);
    });
    fSel.value = String(st.filtMode);
    const cSel = document.createElement('select');
    cSel.className = 'ctrl-auto-select';
    [['0', 'Clean'], ['1', 'Driven'], ['2', 'Screamer']].forEach(([val, txt]) => {
        const o = document.createElement('option'); o.value = val; o.textContent = txt; cSel.appendChild(o);
    });
    cSel.value = String(st.filtChar || 0);
    const sendFiltMode = () => {
        sendV(st.filtMode === 0 ? 'j0' : `j ${st.filtMode} ${st.filtChar || 0} k${Math.round(st.cut)} q${st.res.toFixed(2)}`);
    };
    fSel.addEventListener('change', () => { st.filtMode = parseInt(fSel.value, 10) || 0; sendFiltMode(); });
    cSel.addEventListener('change', () => { st.filtChar = parseInt(cSel.value, 10) || 0; sendFiltMode(); });
    fRow.append(fLbl, fSel, cSel);
    filtCard.appendChild(fRow);
    filtCard.appendChild(mkRange('Cutoff', st.cut, 10, 22050, 5, x => `${Math.round(x)}Hz`, x => { st.cut = x; sendV(`k${Math.round(x)}`); }, true));
    filtCard.appendChild(mkRange('Res (Q)', st.res, 0.1, 20.0, 0.1, x => x.toFixed(2), x => { st.res = x; sendV(`q${x.toFixed(2)}`); }, true));
    filtCard.appendChild(mkRange('Delay', st.ds, 0, 1, 0.02, x => x.toFixed(2), x => { st.ds = x; sendV(`ds ${x.toFixed(2)}`); }));
    filtCard.appendChild(mkRange('Reverb', st.rsend, 0, 1, 0.02, x => x.toFixed(2), x => { st.rsend = x; sendV(`rsend ${x.toFixed(2)}`); }));
    filtCard.appendChild(mkRange('Chorus', st.csend, 0, 1, 0.02, x => x.toFixed(2), x => { st.csend = x; sendV(`csend ${x.toFixed(2)}`); }));
    grid.appendChild(filtCard);

    const targetBaseText = (tIdx) => {
        if (tIdx === 0) return `Base Amp: ${st.amp.toFixed(1)} dB`;
        if (tIdx === 1) return `Base Cutoff: ${Math.round(st.cut)} Hz (${['Off','LP','HP','BP','Notch','Allpass','LP+BP'][st.filtMode] || 'LP'})`;
        if (tIdx === 2) return `Base Note: n${Math.round(st.note)}`;
        if (tIdx === 3) return `CZ Mode ${st.czMode || 0}, Dist ${(st.czDist || 0).toFixed(2)}`;
        if (tIdx === 4) return `Base PWM: ${st.pwm.toFixed(2)}`;
        if (tIdx === 5) return `Base Pan: ${st.pan.toFixed(2)}`;
        if (tIdx === 6) return `Base Res: ${st.res.toFixed(1)}`;
        if (tIdx === 7) return `Base Noise: ${(st.nm || 0).toFixed(2)}`;
        return `Base Delay: ${st.ds.toFixed(2)}`;
    };
    const mkTargetPills = (activeArr, curIdx, onPick, onOff) => {
        const row = document.createElement('div');
        row.className = 'ctrl-voice-row';
        const pBox = document.createElement('div');
        pBox.className = 'ctrl-voice-pills';
        VOICE_ENV_NAMES.forEach((nm, idx) => {
            const b = document.createElement('button');
            b.type = 'button';
            b.className = 'ctrl-voice-pill' + (idx === curIdx ? ' active' : '');
            b.textContent = activeArr[idx].active ? `${nm}•` : nm;
            b.addEventListener('click', () => onPick(idx));
            pBox.appendChild(b);
        });
        row.append(pBox, mkAct('Off', `Disable ${VOICE_ENV_NAMES[curIdx]}`, onOff));
        return row;
    };

    // 3. Envelopes (AMP / FILT / FREQ / CZ / PWM)
    const envCard = document.createElement('div');
    envCard.className = 'ctrl-voice-card';
    const et = voiceInspectorState.envTarget;
    const ev = st.envs[et];
    envCard.innerHTML = `<div class="ctrl-voice-card-title">Envelopes (env) &middot; ${targetBaseText(et)}</div>`;
    envCard.appendChild(mkTargetPills(st.envs, et,
        idx => { voiceInspectorState.envTarget = idx; renderCtrlVoiceTab(container); },
        () => { ev.active = false; sendV(`env ${VOICE_ENV_NAMES[et]}`); renderCtrlVoiceTab(container); }
    ));
    const sendEnv = () => {
        ev.active = true;
        sendV(`env ${VOICE_ENV_NAMES[et]} ${ev.a.toFixed(3)} ${ev.d.toFixed(3)} ${ev.s.toFixed(2)} ${ev.r.toFixed(3)}`);
    };
    const fmtEnvSec = x => x < 0.1 ? `${Math.round(x * 1000)}ms` : `${x.toFixed(2)}s`;
    envCard.appendChild(mkRange('Attack', ev.a, 0.001, 2, 0.005, fmtEnvSec, x => { ev.a = x; sendEnv(); }, true));
    envCard.appendChild(mkRange('Decay', ev.d, 0.005, 3, 0.01, fmtEnvSec, x => { ev.d = x; sendEnv(); }, true));
    envCard.appendChild(mkRange('Sustain', ev.s, 0, 1, 0.02, x => x.toFixed(2), x => { ev.s = x; sendEnv(); }));
    envCard.appendChild(mkRange('Release', ev.r, 0.005, 4, 0.01, fmtEnvSec, x => { ev.r = x; sendEnv(); }, true));
    if (et >= 1 && et <= 4) {
        const dCmds = ['', 'kd', 'pd', 'cd', 'pwd'];
        const dMax = et === 1 ? 6000 : (et === 2 ? 24 : 1);
        const dStep = et === 1 ? 25 : (et === 2 ? 0.5 : 0.02);
        envCard.appendChild(mkRange('Depth', ev.depth, -dMax, dMax, dStep, x => et === 1 ? `${Math.round(x)}` : x.toFixed(2), x => { ev.depth = x; sendV(`${dCmds[et]} ${x}`); }));
    }
    if (et === 3) {
        envCard.appendChild(mkRange('CZ Dist', st.czDist || 0, 0, 1, 0.02, x => x.toFixed(2), x => { st.czDist = x; sendV(`c${st.czMode || 0} ${x.toFixed(2)}`); }));
    }
    grid.appendChild(envCard);

    // 4. LFOs (AMP / FILT / FREQ / CZ / PWM)
    const lfoCard = document.createElement('div');
    lfoCard.className = 'ctrl-voice-card';
    const lt = voiceInspectorState.lfoTarget;
    const lf = st.lfos[lt];
    lfoCard.innerHTML = `<div class="ctrl-voice-card-title">LFOs (lfo) &middot; ${targetBaseText(lt)}</div>`;
    lfoCard.appendChild(mkTargetPills(st.lfos, lt,
        idx => { voiceInspectorState.lfoTarget = idx; renderCtrlVoiceTab(container); },
        () => { lf.active = false; lf.depth = 0; sendV(`lfo ${VOICE_ENV_NAMES[lt]}`); renderCtrlVoiceTab(container); }
    ));
    const lRow = document.createElement('div');
    lRow.className = 'ctrl-voice-row';
    const sLbl = document.createElement('label'); sLbl.textContent = 'Shape';
    const sSel = document.createElement('select'); sSel.className = 'ctrl-auto-select';
    VOICE_LFO_SHAPES.forEach((nm, idx) => { const o = document.createElement('option'); o.value = String(idx); o.textContent = nm; sSel.appendChild(o); });
    sSel.value = String(lf.shape);
    const sendLfo = () => {
        lf.active = lf.depth > 0;
        sendV(`lfo ${VOICE_ENV_NAMES[lt]} ${lf.rate.toFixed(2)} ${lf.depth.toFixed(2)} ${VOICE_LFO_SHAPES[lf.shape] || 'SIN'}`);
    };
    sSel.addEventListener('change', () => { lf.shape = parseInt(sSel.value, 10) || 0; sendLfo(); });
    lRow.append(sLbl, sSel);
    lfoCard.appendChild(lRow);
    const ldMax = lt === 1 ? 4000 : (lt === 2 ? 12 : (lt === 6 ? 6 : 1));
    const ldStep = lt === 1 ? 20 : ((lt === 2 || lt === 6) ? 0.1 : 0.02);
    lfoCard.appendChild(mkRange('Rate Hz', lf.rate, 0.05, 20, 0.05, x => `${x.toFixed(2)}Hz`, x => { lf.rate = x; sendLfo(); }, true));
    lfoCard.appendChild(mkRange('Depth', lf.depth, 0, ldMax, ldStep, x => lt === 1 ? `${Math.round(x)}` : x.toFixed(2), x => { lf.depth = x; sendLfo(); }));
    grid.appendChild(lfoCard);

    // 5. Granular / Eltro
    const grCard = document.createElement('div');
    grCard.className = 'ctrl-voice-card';
    grCard.innerHTML = '<div class="ctrl-voice-card-title">Granular / Eltro</div>';
    const gRow = document.createElement('div');
    gRow.className = 'ctrl-voice-row';
    const gBtn = mkAct(st.grain ? 'Grain: ON' : 'Grain: OFF', 'Toggle grain 1/0', () => { st.grain = st.grain ? 0 : 1; sendV(`grain ${st.grain}`); renderCtrlVoiceTab(container); });
    if (st.grain) gBtn.classList.add('active');
    const fzBtn = mkAct(st.gfz ? 'Freeze: ON' : 'Freeze: OFF', 'Toggle grain/freeze 1/0', () => { st.gfz = st.gfz ? 0 : 1; sendV(`grain/freeze ${st.gfz}`); renderCtrlVoiceTab(container); });
    if (st.gfz) fzBtn.classList.add('active');
    gRow.append(gBtn, fzBtn);
    grCard.appendChild(gRow);
    grCard.appendChild(mkRange('Size ms', st.gms, 5, 250, 1, x => `${Math.round(x)}ms`, x => { st.gms = x; sendV(`grain/size ${Math.round(x)}`); }, true));
    grCard.appendChild(mkRange('Semi', st.gsemi, -24, 24, 0.5, x => `${x > 0 ? "+" : ""}${x.toFixed(1)}`, x => { st.gsemi = x; sendV(`grain/semi ${x.toFixed(1)}`); }));
    grCard.appendChild(mkRange('Tempo', st.gt, -2, 2, 0.05, x => `${x.toFixed(2)}x`, x => { st.gt = x; st.gfz = 0; sendV(`grain/tempo ${x.toFixed(2)}`); }));
    grCard.appendChild(mkRange('Jitter', st.gjms, 0, 150, 1, x => `${Math.round(x)}ms`, x => { st.gjms = x; sendV(`grain/jitter ${Math.round(x)}`); }));
    grid.appendChild(grCard);

    wrap.appendChild(grid);

    const skBar = document.createElement('div');
    skBar.className = 'ctrl-voice-skode';
    const code = document.createElement('code');
    code.textContent = buildVoiceSkodeLine(v);
    const cpBtn = mkAct('Copy', 'Copy Skode line for this voice', () => {
        const txt = buildVoiceSkodeLine(v);
        if (navigator.clipboard && navigator.clipboard.writeText) navigator.clipboard.writeText(txt).catch(() => {});
        cpBtn.textContent = 'Copied';
        setTimeout(() => { cpBtn.textContent = 'Copy'; }, 1000);
    });
    skBar.append(code, cpBtn);
    wrap.appendChild(skBar);

    container.appendChild(wrap);
}

function renderCtrlAutoTab(autoEl) {
    if (!autoEl) return;
    autoEl.innerHTML = '';
    const wrap = document.createElement('div');
    wrap.className = 'ctrl-auto-wrap';

    // Row 1: Voice, Lane, Def ID, Quick actions
    const topRow = document.createElement('div');
    topRow.className = 'ctrl-auto-row';

    const vLbl = document.createElement('span'); vLbl.className = 'ctrl-auto-lbl'; vLbl.textContent = 'Voice';
    const vSel = document.createElement('select'); vSel.className = 'ctrl-auto-select';
    for (let v = 0; v < 16; v++) {
        const opt = document.createElement('option'); opt.value = String(v); opt.textContent = `v${v}`;
        if (v === ctrlAutoState.voice) opt.selected = true;
        vSel.appendChild(opt);
    }
    vSel.addEventListener('change', () => { ctrlAutoState.voice = parseInt(vSel.value, 10) || 0; renderCtrlAutoTab(autoEl); });

    const lLbl = document.createElement('span'); lLbl.className = 'ctrl-auto-lbl'; lLbl.textContent = 'Lane';
    const lSel = document.createElement('select'); lSel.className = 'ctrl-auto-select';
    for (let l = 0; l < 8; l++) {
        const opt = document.createElement('option'); opt.value = String(l); opt.textContent = `L${l}`;
        if (l === ctrlAutoState.lane) opt.selected = true;
        lSel.appendChild(opt);
    }
    lSel.addEventListener('change', () => { ctrlAutoState.lane = parseInt(lSel.value, 10) || 0; renderCtrlAutoTab(autoEl); });

    const dLbl = document.createElement('span'); dLbl.className = 'ctrl-auto-lbl'; dLbl.textContent = 'Def';
    const dIn = document.createElement('input'); dIn.type = 'number'; dIn.min = '1'; dIn.max = '255'; dIn.className = 'ctrl-auto-num';
    dIn.value = String(ctrlAutoState.defId);
    dIn.addEventListener('change', () => {
        ctrlAutoState.defId = Math.max(1, Math.min(255, parseInt(dIn.value, 10) || 1));
        renderCtrlAutoTab(autoEl);
    });

    const inspectBtn = document.createElement('button');
    inspectBtn.type = 'button'; inspectBtn.className = 'editor-btn'; inspectBtn.textContent = 'Inspect';
    inspectBtn.title = 'Print active voice lanes (al) & registered defs (defs?)';
    inspectBtn.addEventListener('click', (e) => {
        e.stopPropagation();
        if (ensureBooted()) sendSkredCommand(`v${ctrlAutoState.voice} ; al\ndefs?`);
    });

    const killQBtn = document.createElement('button');
    killQBtn.type = 'button'; killQBtn.className = 'editor-btn'; killQBtn.textContent = 'Kill Q (R!!)';
    killQBtn.title = 'Cancel all queued RR/R repeat bursts (R!!)';
    killQBtn.addEventListener('click', (e) => {
        e.stopPropagation();
        if (ensureBooted()) { sendSkredCommand('R!!'); printToTerminal('Cleared repeat/event queue (R!!).', 'system'); }
    });

    topRow.append(vLbl, vSel, lLbl, lSel, dLbl, dIn, inspectBtn, killQBtn);
    wrap.appendChild(topRow);

    // Row 2: One-click Curve Presets
    const preRow = document.createElement('div');
    preRow.className = 'ctrl-auto-row';
    for (const pre of CTRL_AUTO_PRESETS) {
        const b = document.createElement('button');
        b.type = 'button'; b.className = 'editor-btn';
        b.textContent = pre.name;
        b.title = `[${pre.dsl}] ${pre.defId} auto!`;
        b.addEventListener('click', (e) => {
            e.stopPropagation();
            ctrlAutoState.defId = pre.defId;
            ctrlAutoState.dsl = pre.dsl;
            renderCtrlAutoTab(autoEl);
        });
        preRow.appendChild(b);
    }
    wrap.appendChild(preRow);

    // Row 3: Live SVG Curve Sparkline
    const parsed = parseAutoDslPreview(ctrlAutoState.dsl);
    const svgData = buildAutoCurveSvg(parsed);
    const svgBox = document.createElement('div');
    svgBox.className = 'ctrl-auto-svg-box';
    svgBox.innerHTML = svgData.svg + `<div class="ctrl-auto-svg-meta"><span>${svgData.metaL}</span><span>${svgData.metaR}</span></div>`;
    wrap.appendChild(svgBox);

    // Row 4: DSL Editor
    const dslTa = document.createElement('textarea');
    dslTa.className = 'ctrl-auto-dsl';
    dslTa.spellcheck = false;
    dslTa.rows = 2;
    dslTa.value = ctrlAutoState.dsl;
    dslTa.placeholder = 'set filter 300, ramp filter 3200 in 2.0 exp';
    dslTa.addEventListener('input', () => {
        ctrlAutoState.dsl = dslTa.value;
        const p2 = parseAutoDslPreview(ctrlAutoState.dsl);
        const s2 = buildAutoCurveSvg(p2);
        svgBox.innerHTML = s2.svg + `<div class="ctrl-auto-svg-meta"><span>${s2.metaL}</span><span>${s2.metaR}</span></div>`;
    });
    dslTa.addEventListener('change', () => renderCtrlAutoTab(autoEl));
    wrap.appendChild(dslTa);

    // Row 5: Transport Buttons (Define & Run, Start, Pause, Stop, Detach)
    const txRow = document.createElement('div');
    txRow.className = 'ctrl-auto-row';
    const makeTx = (label, title, cls, fn) => {
        const b = document.createElement('button');
        b.type = 'button'; b.className = cls || 'editor-btn';
        b.textContent = label; b.title = title;
        b.addEventListener('click', (e) => { e.stopPropagation(); fn(); });
        return b;
    };
    txRow.append(
        makeTx('Define & Run', 'Compile auto!, attach aa, and start as on selected voice/lane', 'editor-btn active', () => {
            unlockAudio();
            if (!ensureBooted()) return;
            const dsl = ctrlAutoState.dsl.trim().replace(/^\[|\]$/g, '');
            if (!dsl) return;
            const v = ctrlAutoState.voice, l = ctrlAutoState.lane, id = ctrlAutoState.defId;
            const cmd = `[${dsl}] ${id} auto!\nv${v} ; ${l} ad\n${l} ${id} aa\n${l} as`;
            sendSkredCommand(cmd);
            ctrlAutoState.lanes.set(`${v}:${l}`, { voice: v, lane: l, defId: id, dest: parsed.dest, running: true, dsl });
            renderCtrlAutoTab(autoEl);
        }),
        makeTx('Start', 'Start/retrigger lane (as)', 'editor-btn', () => {
            if (!ensureBooted()) return;
            const v = ctrlAutoState.voice, l = ctrlAutoState.lane;
            sendSkredCommand(`v${v} ; ${l} as`);
            const cur = ctrlAutoState.lanes.get(`${v}:${l}`);
            if (cur) { cur.running = true; renderCtrlAutoTab(autoEl); }
        }),
        makeTx('Pause', 'Pause lane (au)', 'editor-btn', () => {
            if (!ensureBooted()) return;
            const v = ctrlAutoState.voice, l = ctrlAutoState.lane;
            sendSkredCommand(`v${v} ; ${l} au`);
            const cur = ctrlAutoState.lanes.get(`${v}:${l}`);
            if (cur) { cur.running = false; renderCtrlAutoTab(autoEl); }
        }),
        makeTx('Stop', 'Stop lane (ap)', 'editor-btn', () => {
            if (!ensureBooted()) return;
            const v = ctrlAutoState.voice, l = ctrlAutoState.lane;
            sendSkredCommand(`v${v} ; ${l} ap`);
            const cur = ctrlAutoState.lanes.get(`${v}:${l}`);
            if (cur) { cur.running = false; renderCtrlAutoTab(autoEl); }
        }),
        makeTx('Detach', 'Detach & free lane (ad)', 'editor-btn', () => {
            if (!ensureBooted()) return;
            const v = ctrlAutoState.voice, l = ctrlAutoState.lane;
            sendSkredCommand(`v${v} ; ${l} ad`);
            ctrlAutoState.lanes.delete(`${v}:${l}`);
            renderCtrlAutoTab(autoEl);
        })
    );
    wrap.appendChild(txRow);

    // Row 6: Auto-generated Live `param` Sliders (wired to `av <lane> <idx> <val>`)
    if (parsed.params.length > 0) {
        const pBox = document.createElement('div');
        pBox.className = 'ctrl-auto-params';
        for (const p of parsed.params) {
            const pRow = document.createElement('div');
            pRow.className = 'ctrl-auto-param-row';
            const lbl = document.createElement('span');
            lbl.className = 'ctrl-auto-lbl';
            lbl.textContent = `p${p.idx}: ${p.name}`;
            const rng = document.createElement('input');
            rng.type = 'range';
            rng.min = String(p.min);
            rng.max = String(p.max);
            rng.step = String((p.max - p.min) / 200 || 0.01);
            rng.value = String(p.val);
            const valOut = document.createElement('span');
            valOut.style.cssText = 'text-align:right;font-variant-numeric:tabular-nums;color:var(--color-system);';
            valOut.textContent = p.val >= 100 ? Math.round(p.val).toString() : p.val.toFixed(2);
            rng.addEventListener('input', () => {
                const nv = parseFloat(rng.value);
                ctrlAutoState.paramVals.set(`${ctrlAutoState.defId}:${p.idx}`, nv);
                valOut.textContent = nv >= 100 ? Math.round(nv).toString() : nv.toFixed(2);
                const p2 = parseAutoDslPreview(ctrlAutoState.dsl);
                const s2 = buildAutoCurveSvg(p2);
                svgBox.innerHTML = s2.svg + `<div class="ctrl-auto-svg-meta"><span>${s2.metaL}</span><span>${s2.metaR}</span></div>`;
                if (running || workletReady) {
                    sendSkredCommand(`v${ctrlAutoState.voice} ; ${ctrlAutoState.lane} ${p.idx} ${nv.toFixed(3)} av`);
                }
            });
            pRow.append(lbl, rng, valOut);
            pBox.appendChild(pRow);
        }
        wrap.appendChild(pBox);
    }

    // Row 7: Tracked Active Lanes Strip
    if (ctrlAutoState.lanes.size > 0) {
        const lanesRow = document.createElement('div');
        lanesRow.className = 'ctrl-auto-lanes';
        for (const item of ctrlAutoState.lanes.values()) {
            const chip = document.createElement('button');
            chip.type = 'button';
            chip.className = 'ctrl-auto-chip' + (item.running ? ' is-running' : '');
            chip.textContent = `${item.running ? '▶' : '⏸'} v${item.voice} L${item.lane} #${item.defId} (${item.dest})`;
            chip.title = `Select v${item.voice} lane ${item.lane} (${item.dsl})`;
            chip.addEventListener('click', (e) => {
                e.stopPropagation();
                ctrlAutoState.voice = item.voice;
                ctrlAutoState.lane = item.lane;
                ctrlAutoState.defId = item.defId;
                ctrlAutoState.dsl = item.dsl;
                renderCtrlAutoTab(autoEl);
            });
            lanesRow.appendChild(chip);
        }
        wrap.appendChild(lanesRow);
    }

    autoEl.appendChild(wrap);
}

function popoutCtrlTab(tabName) {
    if (!CTRL_ALL_TABS.includes(tabName)) return;
    if (window.innerWidth <= 680) return; // desktop pop-out only
    if (ctrlState.poppedTabs.has(tabName)) {
        const existing = ctrlState.poppedTabs.get(tabName);
        if (typeof bringPanelToFront === 'function') bringPanelToFront(existing);
        return;
    }
    const bodyEl = document.getElementById(`ctrl-tab-${tabName}`);
    if (!bodyEl) return;

    const win = document.createElement('div');
    win.className = 'ctrl-popout-win';
    win.id = `ctrl-popout-${tabName}`;
    win.dataset.popoutPane = tabName;
    const offset = ctrlState.poppedTabs.size * 28;
    win.style.left = Math.min(window.innerWidth - 360, 64 + offset) + 'px';
    win.style.top = Math.min(window.innerHeight - 260, 74 + offset) + 'px';

    const hdr = document.createElement('div');
    hdr.className = 'ctrl-popout-hdr';
    const title = document.createElement('span');
    title.textContent = (CTRL_TAB_LABELS[tabName] || tabName).toUpperCase();
    const acts = document.createElement('div');
    acts.className = 'scope-actions';
    const dockBtn = document.createElement('button');
    dockBtn.type = 'button';
    dockBtn.className = 'editor-btn';
    dockBtn.textContent = 'Dock';
    dockBtn.title = `Dock ${CTRL_TAB_LABELS[tabName]} back into Controls`;
    dockBtn.addEventListener('click', (e) => { e.stopPropagation(); dockCtrlTab(tabName); });
    const closeBtn = document.createElement('button');
    closeBtn.type = 'button';
    closeBtn.className = 'editor-btn';
    closeBtn.innerHTML = '&times;';
    closeBtn.title = `Close & dock ${CTRL_TAB_LABELS[tabName]}`;
    closeBtn.addEventListener('click', (e) => { e.stopPropagation(); dockCtrlTab(tabName); });
    acts.appendChild(dockBtn);
    acts.appendChild(closeBtn);
    hdr.appendChild(title);
    hdr.appendChild(acts);

    const slot = document.createElement('div');
    slot.className = 'ctrl-popout-body';
    bodyEl.classList.remove('ctrl-pane-hidden');
    slot.appendChild(bodyEl);
    win.appendChild(hdr);
    win.appendChild(slot);
    document.body.appendChild(win);

    // Draggable header
    let dragging = false, sx = 0, sy = 0, sl = 0, st = 0;
    hdr.addEventListener('pointerdown', (e) => {
        if (e.target && e.target.closest('button')) return;
        const r = win.getBoundingClientRect();
        dragging = true; sx = e.clientX; sy = e.clientY; sl = r.left; st = r.top;
        win.style.left = sl + 'px'; win.style.top = st + 'px'; win.style.right = 'auto';
        hdr.setPointerCapture(e.pointerId);
    });
    hdr.addEventListener('pointermove', (e) => {
        if (!dragging) return;
        win.style.left = Math.min(Math.max(0, window.innerWidth - win.offsetWidth), Math.max(0, sl + e.clientX - sx)) + 'px';
        win.style.top = Math.min(Math.max(0, window.innerHeight - win.offsetHeight), Math.max(0, st + e.clientY - sy)) + 'px';
    });
    const end = (e) => { if (!dragging) return; dragging = false; try { hdr.releasePointerCapture(e.pointerId); } catch (_) {} };
    hdr.addEventListener('pointerup', end);
    hdr.addEventListener('pointercancel', end);

    ctrlState.poppedTabs.set(tabName, win);
    ctrlState.visibleTabs = ctrlState.visibleTabs.filter(t => t !== tabName);
    if (ctrlState.visibleTabs.length === 0) {
        const fallback = CTRL_ALL_TABS.find(t => !ctrlState.poppedTabs.has(t));
        if (fallback) ctrlState.visibleTabs = [fallback];
    }
    if (ctrlState.visibleTabs.length > 0 && !ctrlState.visibleTabs.includes(ctrlState.tab)) {
        ctrlState.tab = ctrlState.visibleTabs[0];
    }
    if (typeof bringPanelToFront === 'function') bringPanelToFront(win);
    renderCtrlPanel();
}

function dockCtrlTab(tabName) {
    const win = ctrlState.poppedTabs.get(tabName);
    if (!win) return;
    const bodyEl = document.getElementById(`ctrl-tab-${tabName}`);
    const card = document.querySelector(`.ctrl-pane-card[data-ctrl-pane="${tabName}"]`);
    if (bodyEl && card) {
        card.appendChild(bodyEl);
    }
    win.remove();
    ctrlState.poppedTabs.delete(tabName);
    if (!ctrlState.visibleTabs.includes(tabName)) {
        if (ctrlState.multiMode) ctrlState.visibleTabs.push(tabName);
        else ctrlState.visibleTabs = [tabName];
    }
    ctrlState.tab = tabName;
    renderCtrlPanel();
}

function dockAllCtrlPopouts() {
    for (const tabName of Array.from(ctrlState.poppedTabs.keys())) {
        dockCtrlTab(tabName);
    }
}

const seqPoppedSections = new Map();

function popoutSeqSection(which) {
    if (which !== 'scenes' && which !== 'patterns') return;
    if (seqPoppedSections.has(which)) {
        const existing = seqPoppedSections.get(which);
        if (typeof bringPanelToFront === 'function') bringPanelToFront(existing);
        return;
    }
    const secEl = document.getElementById(which === 'scenes' ? 'seq-scenes-section' : 'seq-patterns-section');
    if (!secEl) return;

    const win = document.createElement('div');
    win.className = 'ctrl-popout-win';
    win.id = `seq-popout-${which}`;
    win.dataset.popoutSeq = which;
    const offset = seqPoppedSections.size * 28;
    win.style.left = Math.min(window.innerWidth - 380, 96 + offset) + 'px';
    win.style.top = Math.min(window.innerHeight - 280, 96 + offset) + 'px';

    const hdr = document.createElement('div');
    hdr.className = 'ctrl-popout-hdr';
    const title = document.createElement('span');
    title.textContent = which === 'scenes' ? 'SCENES & SONG CHAIN' : 'PATTERNS';
    const acts = document.createElement('div');
    acts.className = 'scope-actions';
    const dockBtn = document.createElement('button');
    dockBtn.type = 'button';
    dockBtn.className = 'editor-btn';
    dockBtn.textContent = 'Dock';
    dockBtn.title = `Dock ${which} back into Scenes & Patterns`;
    dockBtn.addEventListener('click', (e) => { e.stopPropagation(); dockSeqSection(which); });
    const closeBtn = document.createElement('button');
    closeBtn.type = 'button';
    closeBtn.className = 'editor-btn';
    closeBtn.innerHTML = '&times;';
    closeBtn.title = `Close & dock ${which}`;
    closeBtn.addEventListener('click', (e) => { e.stopPropagation(); dockSeqSection(which); });
    acts.appendChild(dockBtn);
    acts.appendChild(closeBtn);
    hdr.appendChild(title);
    hdr.appendChild(acts);

    const slot = document.createElement('div');
    slot.className = 'ctrl-popout-body';
    slot.appendChild(secEl);
    win.appendChild(hdr);
    win.appendChild(slot);
    document.body.appendChild(win);

    const popBtn = document.getElementById(which === 'scenes' ? 'seq-popout-scenes-btn' : 'seq-popout-patterns-btn');
    if (popBtn) popBtn.style.display = 'none';

    let dragging = false, sx = 0, sy = 0, sl = 0, st = 0;
    hdr.addEventListener('pointerdown', (e) => {
        if (e.target && e.target.closest('button')) return;
        const r = win.getBoundingClientRect();
        dragging = true; sx = e.clientX; sy = e.clientY; sl = r.left; st = r.top;
        win.style.left = sl + 'px'; win.style.top = st + 'px'; win.style.right = 'auto';
        hdr.setPointerCapture(e.pointerId);
    });
    hdr.addEventListener('pointermove', (e) => {
        if (!dragging) return;
        win.style.left = Math.min(Math.max(0, window.innerWidth - win.offsetWidth), Math.max(0, sl + e.clientX - sx)) + 'px';
        win.style.top = Math.min(Math.max(0, window.innerHeight - win.offsetHeight), Math.max(0, st + e.clientY - sy)) + 'px';
    });
    const end = (e) => { if (!dragging) return; dragging = false; try { hdr.releasePointerCapture(e.pointerId); } catch (_) {} };
    hdr.addEventListener('pointerup', end);
    hdr.addEventListener('pointercancel', end);

    seqPoppedSections.set(which, win);
    if (typeof bringPanelToFront === 'function') bringPanelToFront(win);
}

function dockSeqSection(which) {
    const win = seqPoppedSections.get(which);
    if (!win) return;
    const secEl = document.getElementById(which === 'scenes' ? 'seq-scenes-section' : 'seq-patterns-section');
    const seqBody = document.querySelector('#seq-panel .seq-body');
    if (secEl && seqBody) {
        if (which === 'scenes') {
            const patSec = document.getElementById('seq-patterns-section');
            if (patSec && patSec.parentNode === seqBody) seqBody.insertBefore(secEl, patSec);
            else seqBody.appendChild(secEl);
        } else {
            seqBody.appendChild(secEl);
        }
    }
    const popBtn = document.getElementById(which === 'scenes' ? 'seq-popout-scenes-btn' : 'seq-popout-patterns-btn');
    if (popBtn) popBtn.style.display = '';
    win.remove();
    seqPoppedSections.delete(which);
}

function dockAllSeqPopouts() {
    for (const which of Array.from(seqPoppedSections.keys())) {
        dockSeqSection(which);
    }
}

document.getElementById('seq-popout-scenes-btn')?.addEventListener('click', (e) => {
    e.stopPropagation();
    popoutSeqSection('scenes');
});
document.getElementById('seq-popout-patterns-btn')?.addEventListener('click', (e) => {
    e.stopPropagation();
    popoutSeqSection('patterns');
});

function isCtrlTabActiveAnywhere(tabName) {
    return ctrlState.visibleTabs.includes(tabName) || ctrlState.poppedTabs.has(tabName);
}

function renderCtrlPanel() {
    const slidersEl = document.getElementById('ctrl-tab-sliders');
    const padsEl = document.getElementById('ctrl-tab-pads');
    const keysEl = document.getElementById('ctrl-tab-keys');
    const fxEl = document.getElementById('ctrl-tab-fx');
    const xyEl = document.getElementById('ctrl-tab-xy');
    const panesGrid = document.getElementById('ctrl-panes-grid');
    const editBtn = document.getElementById('ctrl-edit-btn');
    const learnBtn = document.getElementById('ctrl-learn-btn');
    const multiBtn = document.getElementById('ctrl-multi-btn');
    const midiToggleBtn = document.getElementById('ctrl-midi-toggle-btn');
    const midiBar = document.getElementById('ctrl-midi-bar');
    if (!slidersEl || !padsEl) return;

    ctrlState.visibleTabs = ctrlState.visibleTabs.filter(t => CTRL_ALL_TABS.includes(t) && !ctrlState.poppedTabs.has(t));
    if (ctrlState.visibleTabs.length === 0) {
        const fallback = CTRL_ALL_TABS.find(t => !ctrlState.poppedTabs.has(t));
        if (fallback) ctrlState.visibleTabs = [fallback];
    }
    if (ctrlState.visibleTabs.length > 0 && !ctrlState.visibleTabs.includes(ctrlState.tab)) {
        ctrlState.tab = ctrlState.visibleTabs[0];
    }

    const isMultiVisible = ctrlState.visibleTabs.length >= 2;
    if (panesGrid) panesGrid.classList.toggle('is-multi', isMultiVisible);
    if (sliderBar) sliderBar.classList.toggle('is-multi', isMultiVisible);
    if (multiBtn) {
        multiBtn.classList.toggle('active', ctrlState.multiMode || isMultiVisible);
        multiBtn.textContent = (window.innerWidth <= 680) ? 'Split' : 'Multi';
    }
    if (midiToggleBtn) midiToggleBtn.classList.toggle('active', ctrlState.midiBarOpen);
    if (midiBar) midiBar.classList.toggle('ctrl-midi-collapsed', !ctrlState.midiBarOpen);

    document.querySelectorAll('.ctrl-tab-btn').forEach(b => {
        const t = b.dataset.ctrlTab;
        const isVis = ctrlState.visibleTabs.includes(t);
        const isPop = ctrlState.poppedTabs.has(t);
        b.classList.toggle('active', isVis);
        b.classList.toggle('is-popped', isPop);
        b.setAttribute('aria-selected', (isVis || isPop) ? 'true' : 'false');
        let mark = b.querySelector('.ctrl-pop-mark');
        if (isPop && !mark) {
            mark = document.createElement('span');
            mark.className = 'ctrl-pop-mark';
            mark.textContent = '\u2197';
            b.appendChild(mark);
        } else if (!isPop && mark) {
            mark.remove();
        }
    });

    for (const t of CTRL_ALL_TABS) {
        const card = document.querySelector(`.ctrl-pane-card[data-ctrl-pane="${t}"]`);
        const isDockedVis = ctrlState.visibleTabs.includes(t) && !ctrlState.poppedTabs.has(t);
        if (card) card.classList.toggle('ctrl-pane-hidden', !isDockedVis);
    }

    const canEdit = isCtrlTabActiveAnywhere('sliders') || isCtrlTabActiveAnywhere('pads');
    const canLearn = canEdit || isCtrlTabActiveAnywhere('keys');
    if (editBtn) {
        editBtn.classList.toggle('active', ctrlState.editing);
        editBtn.textContent = ctrlState.editing ? 'Done' : 'Edit';
        editBtn.style.display = canEdit ? '' : 'none';
    }
    if (learnBtn) {
        learnBtn.style.display = canLearn ? '' : 'none';
    }
    updateCtrlLearnBanner();
    if (keysEl && isCtrlTabActiveAnywhere('keys')) {
        renderCtrlKeysTab(keysEl);
    }
    if (fxEl && isCtrlTabActiveAnywhere('fx')) {
        renderCtrlFxTab(fxEl);
    }
    if (xyEl && isCtrlTabActiveAnywhere('xy')) {
        renderCtrlXyTab(xyEl);
    }
    const autoEl = document.getElementById('ctrl-tab-auto');
    if (autoEl && isCtrlTabActiveAnywhere('auto')) {
        renderCtrlAutoTab(autoEl);
    }
    const voiceEl = document.getElementById('ctrl-tab-voice');
    if (voiceEl && isCtrlTabActiveAnywhere('voice')) {
        renderCtrlVoiceTab(voiceEl);
    }

    // Render Sliders tab
    slidersEl.innerHTML = '';
    if (!ctrlState.editing) {
        ctrlState.sliders.forEach((item, idx) => {
            const isArmed = !!(ctrlState.learning && ctrlState.learnTarget && ctrlState.learnTarget.kind === 'slider' && ctrlState.learnTarget.idx === idx);
            const row = document.createElement('div');
            row.className = 'slider-play-row' + (isArmed ? ' is-learn-armed' : '');
            row.dataset.sliderIdx = String(idx);

            const head = document.createElement('div');
            head.className = 'slider-play-head';

            const lbl = document.createElement('span');
            lbl.className = 'slider-play-label';
            lbl.textContent = item.label || item.cmd || `Slider ${idx + 1}`;
            const midiDesc = item.midi ? ` · MIDI Ch${item.midi.ch || '*'} ${formatMidiBindingBadge(item.midi)}` : '';
            lbl.title = `${item.cmd} (${item.min}..${item.max}${item.log ? ' log' : ''})${midiDesc}`;
            head.appendChild(lbl);

            if (item.midi) {
                const tag = document.createElement('span');
                tag.className = 'ctrl-midi-tag';
                tag.textContent = formatMidiBindingBadge(item.midi);
                tag.title = `Bound to MIDI Ch${item.midi.ch || 'any'} ${formatMidiBindingBadge(item.midi)}`;
                if (ctrlState.learning) {
                    const clr = document.createElement('button');
                    clr.type = 'button';
                    clr.className = 'ctrl-midi-tag-clear';
                    clr.textContent = '×';
                    clr.title = 'Clear MIDI binding';
                    clr.addEventListener('click', (e) => {
                        e.stopPropagation();
                        item.midi = null;
                        saveCtrlSliders();
                        renderCtrlPanel();
                    });
                    tag.appendChild(clr);
                }
                head.appendChild(tag);
            }

            const rng = document.createElement('input');
            rng.type = 'range';
            rng.className = 'cmd-slider';
            rng.min = '0';
            rng.max = '1000';
            rng.step = '1';
            rng.value = String(Math.round(sliderValToNorm(item, item.value) * 1000));
            rng.setAttribute('aria-label', lbl.textContent);

            const valEl = document.createElement('span');
            valEl.className = 'slider-play-val';
            valEl.textContent = formatCtrlValDisplay(item.value);

            if (ctrlState.learning) {
                rng.disabled = true;
                row.addEventListener('click', (e) => {
                    e.stopPropagation();
                    ctrlState.learnTarget = isArmed ? null : { kind: 'slider', idx };
                    renderCtrlPanel();
                });
            } else {
                rng.addEventListener('input', () => {
                    item.value = sliderNormToVal(item, Number(rng.value) / 1000);
                    valEl.textContent = formatCtrlValDisplay(item.value);
                    queueSliderSend(idx);
                });
                rng.addEventListener('change', () => saveCtrlSliders());
            }

            row.appendChild(head);
            row.appendChild(rng);
            row.appendChild(valEl);
            slidersEl.appendChild(row);
        });
    } else {
        ctrlState.sliders.forEach((item, idx) => {
            const card = document.createElement('div');
            card.className = 'slider-edit-card';

            const line1 = document.createElement('div');
            line1.className = 'slider-edit-line';

            const lblIn = document.createElement('input');
            lblIn.type = 'text';
            lblIn.className = 'slider-edit-label';
            lblIn.value = item.label;
            lblIn.placeholder = 'Label';
            lblIn.addEventListener('input', () => { item.label = lblIn.value; saveCtrlSliders(); });

            const cmdIn = document.createElement('input');
            cmdIn.type = 'text';
            cmdIn.className = 'slider-edit-cmd';
            cmdIn.value = item.cmd;
            cmdIn.placeholder = 'e.g. v0 cut {}';
            cmdIn.spellcheck = false;
            cmdIn.addEventListener('input', () => { item.cmd = cmdIn.value; saveCtrlSliders(); });

            const delBtn = document.createElement('button');
            delBtn.type = 'button';
            delBtn.className = 'editor-btn';
            delBtn.textContent = '×';
            delBtn.title = 'Remove slider';
            delBtn.disabled = ctrlState.sliders.length <= 1;
            delBtn.addEventListener('click', (e) => {
                e.stopPropagation();
                if (ctrlState.sliders.length <= 1) return;
                ctrlState.sliders.splice(idx, 1);
                saveCtrlSliders();
                renderCtrlPanel();
            });

            line1.appendChild(lblIn);
            line1.appendChild(cmdIn);
            line1.appendChild(delBtn);

            const line2 = document.createElement('div');
            line2.className = 'slider-edit-line';

            const minLbl = document.createElement('span');
            minLbl.className = 'slider-edit-mini';
            minLbl.textContent = 'Min';
            const minIn = document.createElement('input');
            minIn.type = 'number';
            minIn.step = 'any';
            minIn.value = String(item.min);
            minIn.addEventListener('change', () => {
                const n = Number(minIn.value);
                if (Number.isFinite(n)) { item.min = n; saveCtrlSliders(); }
            });

            const maxLbl = document.createElement('span');
            maxLbl.className = 'slider-edit-mini';
            maxLbl.textContent = 'Max';
            const maxIn = document.createElement('input');
            maxIn.type = 'number';
            maxIn.step = 'any';
            maxIn.value = String(item.max);
            maxIn.addEventListener('change', () => {
                const n = Number(maxIn.value);
                if (Number.isFinite(n)) { item.max = n; saveCtrlSliders(); }
            });

            const logBtn = document.createElement('button');
            logBtn.type = 'button';
            logBtn.className = 'editor-btn';
            logBtn.textContent = item.log ? 'LOG' : 'LIN';
            logBtn.title = 'Toggle logarithmic / linear scaling (requires min > 0)';
            if (item.log) logBtn.style.borderColor = 'var(--color-system)';
            logBtn.addEventListener('click', (e) => {
                e.stopPropagation();
                item.log = !item.log;
                saveCtrlSliders();
                renderCtrlPanel();
            });

            const midiBtn = document.createElement('button');
            midiBtn.type = 'button';
            midiBtn.className = 'editor-btn';
            if (item.midi) {
                midiBtn.textContent = `${formatMidiBindingBadge(item.midi)} ×`;
                midiBtn.title = `Clear MIDI binding (Ch${item.midi.ch || 'any'} ${formatMidiBindingBadge(item.midi)})`;
                midiBtn.style.borderColor = 'var(--color-system)';
                midiBtn.addEventListener('click', (e) => {
                    e.stopPropagation();
                    item.midi = null;
                    saveCtrlSliders();
                    renderCtrlPanel();
                });
            } else {
                midiBtn.textContent = 'Learn';
                midiBtn.title = 'Learn hardware MIDI CC or Pitch Bend for this slider';
                midiBtn.addEventListener('click', (e) => {
                    e.stopPropagation();
                    ctrlState.learnTarget = { kind: 'slider', idx };
                    setCtrlMidiLearning(true);
                });
            }

            line2.appendChild(minLbl);
            line2.appendChild(minIn);
            line2.appendChild(maxLbl);
            line2.appendChild(maxIn);
            line2.appendChild(logBtn);
            line2.appendChild(midiBtn);

            card.appendChild(line1);
            card.appendChild(line2);
            slidersEl.appendChild(card);
        });

        const quickBar = document.createElement('div');
        quickBar.className = 'ctrl-quick-bar';
        const qLbl = document.createElement('span');
        qLbl.textContent = 'Quick Add:';
        qLbl.style.cssText = 'font-weight:700;color:var(--color-system);';
        const qVoiceSel = document.createElement('select');
        qVoiceSel.title = 'Target voice for quick slider preset';
        for (let v = 0; v < 32; v++) {
            const opt = document.createElement('option');
            opt.value = String(v);
            opt.textContent = `v${v}`;
            if (v === (ctrlState.quickVoice | 0)) opt.selected = true;
            qVoiceSel.appendChild(opt);
        }
        qVoiceSel.addEventListener('change', () => { ctrlState.quickVoice = parseInt(qVoiceSel.value, 10) || 0; });

        const qPresetSel = document.createElement('select');
        qPresetSel.title = 'Parameter preset';
        for (const p of CTRL_QUICK_SLIDER_PRESETS) {
            const opt = document.createElement('option');
            opt.value = p.id;
            opt.textContent = p.name;
            if (p.id === ctrlState.quickPreset) opt.selected = true;
            qPresetSel.appendChild(opt);
        }
        const syncQuickVoiceVis = () => {
            const p = CTRL_QUICK_SLIDER_PRESETS.find(x => x.id === qPresetSel.value);
            qVoiceSel.style.display = (p && !p.perVoice) ? 'none' : '';
        };
        qPresetSel.addEventListener('change', () => {
            ctrlState.quickPreset = qPresetSel.value;
            syncQuickVoiceVis();
        });
        syncQuickVoiceVis();

        const qAddBtn = document.createElement('button');
        qAddBtn.type = 'button';
        qAddBtn.className = 'editor-btn';
        qAddBtn.textContent = '+ Quick';
        qAddBtn.title = 'Add pre-scaled slider for selected voice & parameter';
        qAddBtn.addEventListener('click', (e) => {
            e.stopPropagation();
            if (ctrlState.sliders.length >= 16) return;
            const p = CTRL_QUICK_SLIDER_PRESETS.find(x => x.id === qPresetSel.value) || CTRL_QUICK_SLIDER_PRESETS[0];
            const v = String(ctrlState.quickVoice | 0);
            ctrlState.sliders.push({
                label: p.label.replace(/\{V\}/g, v),
                cmd: p.cmd.replace(/\{V\}/g, v),
                min: p.min,
                max: p.max,
                log: p.log,
                value: p.value,
                midi: null
            });
            saveCtrlSliders();
            renderCtrlPanel();
        });
        quickBar.appendChild(qLbl);
        quickBar.appendChild(qVoiceSel);
        quickBar.appendChild(qPresetSel);
        quickBar.appendChild(qAddBtn);
        slidersEl.appendChild(quickBar);

        const footer = document.createElement('div');
        footer.className = 'ctrl-footer-bar';
        const leftBtns = document.createElement('div');
        leftBtns.style.cssText = 'display:flex;gap:5px;flex-wrap:wrap;';
        const addBtn = document.createElement('button');
        addBtn.type = 'button';
        addBtn.className = 'editor-btn';
        addBtn.textContent = '+ Add Slider';
        addBtn.addEventListener('click', (e) => {
            e.stopPropagation();
            if (ctrlState.sliders.length >= 16) return;
            ctrlState.sliders.push({ label: `Param ${ctrlState.sliders.length + 1}`, cmd: 'v0 f {}', min: 55, max: 880, log: true, value: 220, midi: null });
            saveCtrlSliders();
            renderCtrlPanel();
        });
        const copyMidiBtn = document.createElement('button');
        copyMidiBtn.type = 'button';
        copyMidiBtn.className = 'editor-btn';
        copyMidiBtn.textContent = 'Copy MIDI .sk';
        copyMidiBtn.title = 'Copy learned slider & pad MIDI bindings as native sk3 /mb commands';
        copyMidiBtn.addEventListener('click', (e) => {
            e.stopPropagation();
            copyCtrlMidiBindingsSk();
        });
        leftBtns.appendChild(addBtn);
        leftBtns.appendChild(copyMidiBtn);
        const clearMidiBtn = document.createElement('button');
        clearMidiBtn.type = 'button';
        clearMidiBtn.className = 'editor-btn';
        clearMidiBtn.textContent = 'Clear MIDI';
        clearMidiBtn.title = 'Clear all learned MIDI bindings on sliders & pads';
        clearMidiBtn.addEventListener('click', (e) => {
            e.stopPropagation();
            clearAllCtrlMidiBindings();
        });
        leftBtns.appendChild(clearMidiBtn);

        const resetBtn = document.createElement('button');
        resetBtn.type = 'button';
        resetBtn.className = 'editor-btn';
        resetBtn.textContent = 'Reset Defaults';
        resetBtn.addEventListener('click', (e) => {
            e.stopPropagation();
            ctrlState.sliders = DEFAULT_SLIDER_ITEMS.map(x => ({ ...x, midi: null }));
            saveCtrlSliders();
            renderCtrlPanel();
        });
        footer.appendChild(leftBtns);
        footer.appendChild(resetBtn);
        slidersEl.appendChild(footer);
    }

    // Render Pads tab
    padsEl.innerHTML = '';
    if (!ctrlState.editing) {
        const grid = document.createElement('div');
        grid.className = 'pads-grid';
        ctrlState.pads.forEach((p) => {
            const isArmed = !!(ctrlState.learning && ctrlState.learnTarget && ctrlState.learnTarget.kind === 'pad' && ctrlState.learnTarget.slot === p.slot);
            const btn = document.createElement('button');
            btn.type = 'button';
            btn.dataset.padSlot = String(p.slot);
            const bound = !!(p.cmd && p.cmd.trim());
            btn.className = 'pad-btn' + (bound ? ' pad-bound' : '') + (isArmed ? ' is-learn-armed' : '');
            const midiTip = p.midi ? ` · MIDI Ch${p.midi.ch || '*'} ${formatMidiBindingBadge(p.midi)}` : '';
            btn.title = (bound ? `e!${p.slot}: ${p.cmd}` : `Trigger macro e!${p.slot} (use Edit or [cmd] e>${p.slot})`) + midiTip;
            btn.innerHTML = `<span class="pad-num">${p.slot}</span><span class="pad-lbl"></span>`;
            btn.querySelector('.pad-lbl').textContent = (p.label || '').trim() || (bound ? p.cmd.trim() : `e!${p.slot}`);
            if (p.midi) {
                const badge = document.createElement('span');
                badge.className = 'pad-midi-badge';
                badge.textContent = formatMidiBindingBadge(p.midi);
                btn.appendChild(badge);
            }
            btn.addEventListener('pointerdown', (e) => {
                e.preventDefault();
                e.stopPropagation();
                if (ctrlState.learning) {
                    ctrlState.learnTarget = isArmed ? null : { kind: 'pad', slot: p.slot };
                    renderCtrlPanel();
                } else {
                    fireMacroPad(p.slot, btn);
                }
            });
            grid.appendChild(btn);
        });
        padsEl.appendChild(grid);
    } else {
        const list = document.createElement('div');
        list.className = 'pads-edit-list';
        ctrlState.pads.forEach((p) => {
            const row = document.createElement('div');
            row.className = 'pad-edit-row';

            const num = document.createElement('span');
            num.className = 'pad-edit-slot';
            num.textContent = String(p.slot);

            const lblIn = document.createElement('input');
            lblIn.type = 'text';
            lblIn.className = 'pad-edit-label';
            lblIn.value = p.label;
            lblIn.placeholder = `Pad ${p.slot}`;
            lblIn.addEventListener('input', () => { p.label = lblIn.value; saveCtrlPads(); });

            const cmdIn = document.createElement('input');
            cmdIn.type = 'text';
            cmdIn.className = 'pad-edit-cmd';
            cmdIn.value = p.cmd;
            cmdIn.placeholder = `sk3 command for e!${p.slot}`;
            cmdIn.spellcheck = false;
            cmdIn.addEventListener('change', () => {
                p.cmd = cmdIn.value.trim();
                ctrlState.syncedPads.delete(p.slot);
                saveCtrlPads();
                if (p.cmd && (running || workletReady)) {
                    if (sendSkredCommand(`[${p.cmd}] e>${p.slot}`)) {
                        ctrlState.syncedPads.add(p.slot);
                    }
                }
            });

            const midiBtn = document.createElement('button');
            midiBtn.type = 'button';
            midiBtn.className = 'editor-btn';
            if (p.midi) {
                midiBtn.textContent = `${formatMidiBindingBadge(p.midi)} ×`;
                midiBtn.title = `Clear MIDI binding on Pad ${p.slot}`;
                midiBtn.style.borderColor = 'var(--color-system)';
                midiBtn.addEventListener('click', (e) => {
                    e.stopPropagation();
                    p.midi = null;
                    saveCtrlPads();
                    renderCtrlPanel();
                });
            } else {
                midiBtn.textContent = 'Learn';
                midiBtn.title = `Learn MIDI Note or CC button for Pad ${p.slot}`;
                midiBtn.addEventListener('click', (e) => {
                    e.stopPropagation();
                    ctrlState.learnTarget = { kind: 'pad', slot: p.slot };
                    setCtrlMidiLearning(true);
                });
            }

            const testBtn = document.createElement('button');
            testBtn.type = 'button';
            testBtn.className = 'editor-btn';
            testBtn.textContent = '▶';
            testBtn.title = `Test pad ${p.slot}`;
            testBtn.addEventListener('click', (e) => {
                e.stopPropagation();
                p.cmd = cmdIn.value.trim();
                ctrlState.syncedPads.delete(p.slot);
                saveCtrlPads();
                fireMacroPad(p.slot, null);
            });

            row.appendChild(num);
            row.appendChild(lblIn);
            row.appendChild(cmdIn);
            row.appendChild(midiBtn);
            row.appendChild(testBtn);
            list.appendChild(row);
        });
        padsEl.appendChild(list);

        const padFooter = document.createElement('div');
        padFooter.className = 'ctrl-footer-bar';
        const copyMidiBtn = document.createElement('button');
        copyMidiBtn.type = 'button';
        copyMidiBtn.className = 'editor-btn';
        copyMidiBtn.textContent = 'Copy MIDI .sk';
        copyMidiBtn.title = 'Copy learned slider & pad MIDI bindings as native sk3 /mb commands';
        copyMidiBtn.addEventListener('click', (e) => {
            e.stopPropagation();
            copyCtrlMidiBindingsSk();
        });
        padFooter.appendChild(copyMidiBtn);
        const clearPadMidiBtn = document.createElement('button');
        clearPadMidiBtn.type = 'button';
        clearPadMidiBtn.className = 'editor-btn';
        clearPadMidiBtn.textContent = 'Clear MIDI';
        clearPadMidiBtn.title = 'Clear all learned MIDI bindings on sliders & pads';
        clearPadMidiBtn.addEventListener('click', (e) => {
            e.stopPropagation();
            clearAllCtrlMidiBindings();
        });
        padFooter.appendChild(clearPadMidiBtn);
        padsEl.appendChild(padFooter);
    }
}

loadCtrlState();
renderCtrlPanel();
syncMidiUiControls();

const ctrlLearnBtn = document.getElementById('ctrl-learn-btn');
if (ctrlLearnBtn) ctrlLearnBtn.addEventListener('click', (e) => {
    e.stopPropagation();
    setCtrlMidiLearning(!ctrlState.learning);
});

const ctrlMidiPortSel = document.getElementById('ctrl-midi-port');
if (ctrlMidiPortSel) {
    ctrlMidiPortSel.addEventListener('pointerdown', () => {
        if (!midiAccessInstance && navigator.requestMIDIAccess) {
            initWebMidi(true);
        }
    });
    ctrlMidiPortSel.addEventListener('change', (e) => {
        e.stopPropagation();
        unlockAudio();
        const val = ctrlMidiPortSel.value;
        if (val !== 'off') ensureBooted();
        applyMidiInputSelection(val, false);
    });
}

const ctrlMidiKeysSel = document.getElementById('ctrl-midi-keys');
if (ctrlMidiKeysSel) {
    ctrlMidiKeysSel.addEventListener('change', (e) => {
        e.stopPropagation();
        const mode = ctrlMidiKeysSel.value;
        if (mode === 'custom') return;
        unlockAudio();
        if (!ensureBooted()) return;
        if (midiInputMode === 'off') applyMidiInputSelection('all', true);
        if (mode === 'v0') {
            sendSkredCommand('/mv . 0');
            ctrlKeysState.routeReady = true;
            printToTerminal('MIDI Keys routed to voice 0 (/mv . 0)', 'system');
        } else if (mode === 'v1') {
            sendSkredCommand('/mv . 1');
            ctrlKeysState.routeReady = true;
            printToTerminal('MIDI Keys routed to voice 1 (/mv . 1)', 'system');
        } else if (mode === 'poly0') {
            sendSkredCommand('/mp . 0');
            ctrlKeysState.routeReady = true;
            printToTerminal('MIDI Keys routed to poly pool 0 (/mp . 0)', 'system');
        } else if (mode === 'setup_poly') {
            sendSkredCommand('v0 w2 a-8 t.01,.2,.7,.3 j1 k2400 q.3\n/pg 0 0 1\n/pp 0 0 1 6\n/mp . 0');
            ctrlKeysState.routeReady = true;
            printToTerminal('Setup 6-voice poly synth on v1..v6 (cloned from v0) and routed MIDI keys (/mp . 0)', 'system');
            ctrlMidiKeysSel.value = 'poly0';
        } else if (mode === 'show_routes') {
            sendSkredCommand('/mR');
            ctrlMidiKeysSel.value = 'custom';
        } else if (mode === 'clear') {
            sendSkredCommand('/mC');
            ctrlKeysState.routeReady = false;
            printToTerminal('Cleared MIDI keyboard routes (/mC)', 'system');
            ctrlMidiKeysSel.value = 'custom';
        }
    });
}

document.addEventListener('keydown', (e) => {
    if (e.key === 'Escape' && ctrlState.learning) {
        e.preventDefault();
        setCtrlMidiLearning(false);
        return;
    }
    if (typeof handleStepRecKeyDown === 'function' && handleStepRecKeyDown(e)) {
        return;
    }
    if (!ctrlKeysState.pcKeys || e.repeat || e.ctrlKey || e.metaKey || e.altKey) return;
    const tag = document.activeElement ? document.activeElement.tagName : '';
    if (tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT') return;
    const semi = PC_KEY_SEMITONES[(e.key || '').toLowerCase()];
    if (semi !== undefined) {
        e.preventDefault();
        const note = (ctrlKeysState.octave + 1) * 12 + semi;
        triggerVirtualMidiNoteOn(note);
    }
});

document.addEventListener('keyup', (e) => {
    if (typeof handleStepRecKeyUp === 'function' && handleStepRecKeyUp(e)) {
        return;
    }
    if (!ctrlKeysState.pcKeys) return;
    const semi = PC_KEY_SEMITONES[(e.key || '').toLowerCase()];
    if (semi !== undefined) {
        const note = (ctrlKeysState.octave + 1) * 12 + semi;
        triggerVirtualMidiNoteOff(note, false);
    }
});

// Silently restore previously chosen MIDI input port (no unsolicited prompt for new users)
if (midiDesiredPort && midiDesiredPort !== 'off' && navigator.requestMIDIAccess) {
    applyMidiInputSelection(midiDesiredPort, true);
}

function handleCtrlTabClick(tabName, toggleMulti) {
    if (!CTRL_ALL_TABS.includes(tabName)) return;
    if (ctrlState.poppedTabs.has(tabName)) {
        if (toggleMulti) {
            dockCtrlTab(tabName);
            return;
        }
        const win = ctrlState.poppedTabs.get(tabName);
        if (typeof bringPanelToFront === 'function') bringPanelToFront(win);
        return;
    }
    const isMobile = window.innerWidth <= 680;
    if (toggleMulti) {
        const idx = ctrlState.visibleTabs.indexOf(tabName);
        if (idx >= 0) {
            if (ctrlState.visibleTabs.length > 1) {
                ctrlState.visibleTabs.splice(idx, 1);
            }
        } else {
            ctrlState.visibleTabs.push(tabName);
            if (isMobile && ctrlState.visibleTabs.length > 2) {
                const dropIdx = ctrlState.visibleTabs.findIndex(t => t !== tabName && t !== 'keys');
                ctrlState.visibleTabs.splice(dropIdx >= 0 ? dropIdx : 0, 1);
            }
        }
        ctrlState.tab = ctrlState.visibleTabs[ctrlState.visibleTabs.length - 1] || tabName;
    } else {
        ctrlState.tab = tabName;
        ctrlState.visibleTabs = [tabName];
    }
    renderCtrlPanel();
}

document.querySelectorAll('.ctrl-tab-btn').forEach(btn => {
    btn.addEventListener('click', (e) => {
        e.stopPropagation();
        const tabName = btn.dataset.ctrlTab || 'sliders';
        handleCtrlTabClick(tabName, !!(e.shiftKey || ctrlState.multiMode));
    });
});

const ctrlMultiBtn = document.getElementById('ctrl-multi-btn');
if (ctrlMultiBtn) ctrlMultiBtn.addEventListener('click', (e) => {
    e.stopPropagation();
    const isMobile = window.innerWidth <= 680;
    if (ctrlState.multiMode || ctrlState.visibleTabs.length >= 2) {
        ctrlState.multiMode = false;
        ctrlState.visibleTabs = [ctrlState.tab || 'sliders'];
    } else {
        ctrlState.multiMode = true;
        const cur = ctrlState.visibleTabs[0] || 'sliders';
        const partner = (cur === 'keys') ? 'sliders'
            : (cur === 'pads') ? 'fx'
            : 'keys';
        if (!ctrlState.poppedTabs.has(partner) && !ctrlState.visibleTabs.includes(partner)) {
            ctrlState.visibleTabs.push(partner);
        }
        if (isMobile && ctrlState.visibleTabs.length > 2) {
            ctrlState.visibleTabs = ctrlState.visibleTabs.slice(-2);
        }
    }
    renderCtrlPanel();
});

const ctrlPopoutBtn = document.getElementById('ctrl-popout-btn');
if (ctrlPopoutBtn) ctrlPopoutBtn.addEventListener('click', (e) => {
    e.stopPropagation();
    popoutCtrlTab(ctrlState.tab || ctrlState.visibleTabs[0] || 'sliders');
});

const ctrlMidiToggleBtn = document.getElementById('ctrl-midi-toggle-btn');
if (ctrlMidiToggleBtn) ctrlMidiToggleBtn.addEventListener('click', (e) => {
    e.stopPropagation();
    ctrlState.midiBarOpen = !ctrlState.midiBarOpen;
    renderCtrlPanel();
});

document.querySelectorAll('.ctrl-pane-popout-btn').forEach(btn => {
    btn.addEventListener('click', (e) => {
        e.stopPropagation();
        popoutCtrlTab(btn.dataset.popoutTab);
    });
});

document.querySelectorAll('.ctrl-pane-hide-btn').forEach(btn => {
    btn.addEventListener('click', (e) => {
        e.stopPropagation();
        const t = btn.dataset.hideTab;
        if (ctrlState.visibleTabs.length > 1) {
            ctrlState.visibleTabs = ctrlState.visibleTabs.filter(x => x !== t);
            if (ctrlState.visibleTabs.length === 1) ctrlState.multiMode = false;
            renderCtrlPanel();
        }
    });
});

window.addEventListener('resize', () => {
    const isMob = window.innerWidth <= 680;
    const mb = document.getElementById('ctrl-multi-btn');
    if (mb) mb.textContent = isMob ? 'Split' : 'Multi';
    if (isMob && ctrlState.visibleTabs.length > 2) {
        const keep = ctrlState.visibleTabs.includes('keys')
            ? [ctrlState.visibleTabs.find(t => t !== 'keys') || 'sliders', 'keys']
            : ctrlState.visibleTabs.slice(-2);
        ctrlState.visibleTabs = keep;
        renderCtrlPanel();
    }
});

const ctrlEditBtn = document.getElementById('ctrl-edit-btn');
if (ctrlEditBtn) ctrlEditBtn.addEventListener('click', (e) => {
    e.stopPropagation();
    if (!ctrlState.editing && ctrlState.learning) {
        ctrlState.learning = false;
        ctrlState.learnTarget = null;
    }
    ctrlState.editing = !ctrlState.editing;
    renderCtrlPanel();
});

sliderToggle.addEventListener('click', (e) => {
    e.stopPropagation();
    const shouldFollow = outputNearBottom();
    const hidden = sliderBar.classList.toggle('slider-hidden');
    sliderToggle.classList.toggle('active', !hidden);
    sliderToggle.title = hidden ? 'Performance Sliders & Macro Pads' : 'Hide Controls';
    sliderToggle.setAttribute('aria-label', sliderToggle.title);
    sliderToggle.setAttribute('aria-expanded', hidden ? 'false' : 'true');
    if (shouldFollow) {
        requestAnimationFrame(() => {
            output.scrollTop = output.scrollHeight;
        });
    }
});

const sliderCloseBtn = document.getElementById('slider-close-btn');
if (sliderCloseBtn) sliderCloseBtn.addEventListener('click', (e) => {
    e.stopPropagation();
    sliderBar.classList.add('slider-hidden');
    sliderToggle.classList.remove('active');
    sliderToggle.setAttribute('aria-expanded', 'false');
});

const sliderDockBtn = document.getElementById('slider-dock-btn');
if (sliderDockBtn) sliderDockBtn.addEventListener('click', (e) => {
    e.stopPropagation();
    const isFloating = sliderBar.classList.toggle('slider-floating');
    sliderDockBtn.textContent = isFloating ? 'DOCK' : 'FLOAT';
    if (!isFloating) {
        sliderBar.style.left = '';
        sliderBar.style.top = '';
        sliderBar.style.bottom = '';
    }
});

(function initSliderDrag() {
    const hdr = sliderBar ? sliderBar.querySelector('.slider-rack-header') : null;
    if (!sliderBar || !hdr) return;
    let dragging = false, sx = 0, sy = 0, sl = 0, st = 0;
    hdr.addEventListener('pointerdown', (e) => {
        if (e.target && e.target.closest('button')) return;
        if (!sliderBar.classList.contains('slider-floating')) return;
        const r = sliderBar.getBoundingClientRect();
        dragging = true;
        sx = e.clientX; sy = e.clientY;
        sl = r.left; st = r.top;
        sliderBar.style.left = sl + 'px';
        sliderBar.style.top = st + 'px';
        sliderBar.style.bottom = 'auto';
        hdr.setPointerCapture(e.pointerId);
    });
    hdr.addEventListener('pointermove', (e) => {
        if (!dragging) return;
        const maxL = Math.max(0, window.innerWidth - sliderBar.offsetWidth);
        const maxT = Math.max(0, window.innerHeight - sliderBar.offsetHeight);
        sliderBar.style.left = Math.min(maxL, Math.max(0, sl + e.clientX - sx)) + 'px';
        sliderBar.style.top = Math.min(maxT, Math.max(0, st + e.clientY - sy)) + 'px';
    });
    const end = (e) => {
        if (!dragging) return;
        dragging = false;
        try { hdr.releasePointerCapture(e.pointerId); } catch (_) {}
    };
    hdr.addEventListener('pointerup', end);
    hdr.addEventListener('pointercancel', end);
})();

(function initFloatingTrayAndEditor() {
    function makeDraggable(panel, handle, checkActive) {
        if (!panel || !handle) return;
        let dragging = false, sx = 0, sy = 0, sl = 0, st = 0;
        handle.addEventListener('pointerdown', (e) => {
            if (e.target && e.target.closest('button')) return;
            if (!checkActive()) return;
            const r = panel.getBoundingClientRect();
            dragging = true;
            sx = e.clientX; sy = e.clientY;
            sl = r.left; st = r.top;
            panel.style.left = sl + 'px';
            panel.style.top = st + 'px';
            panel.style.right = 'auto';
            panel.style.bottom = 'auto';
            handle.setPointerCapture(e.pointerId);
        });
        handle.addEventListener('pointermove', (e) => {
            if (!dragging) return;
            const maxL = Math.max(0, window.innerWidth - panel.offsetWidth);
            const maxT = Math.max(0, window.innerHeight - panel.offsetHeight);
            panel.style.left = Math.min(maxL, Math.max(0, sl + e.clientX - sx)) + 'px';
            panel.style.top = Math.min(maxT, Math.max(0, st + e.clientY - sy)) + 'px';
        });
        const end = (e) => {
            if (!dragging) return;
            dragging = false;
            try { handle.releasePointerCapture(e.pointerId); } catch (_) {}
        };
        handle.addEventListener('pointerup', end);
        handle.addEventListener('pointercancel', end);
    }

    const trayEl = document.getElementById('attached-files-tray');
    const trayHdr = trayEl ? trayEl.querySelector('.tray-header') : null;
    const trayFloatBtn = document.getElementById('tray-float-btn');
    if (trayEl && trayFloatBtn) {
        trayFloatBtn.addEventListener('click', (e) => {
            e.stopPropagation();
            const isFloating = trayEl.classList.toggle('tray-floating');
            trayFloatBtn.textContent = isFloating ? 'DOCK' : 'FLOAT';
            if (!isFloating) {
                trayEl.style.left = '';
                trayEl.style.top = '';
                trayEl.style.bottom = '';
                trayEl.style.width = '';
                trayEl.style.height = '';
            }
        });
        makeDraggable(trayEl, trayHdr, () => trayEl.classList.contains('tray-floating'));
    }

    const edFloatBtn = document.getElementById('editor-float-btn');
    const edToolbar = document.getElementById('editor-toolbar');
    const edPane = document.getElementById('editor-pane');
    const edDiv = document.getElementById('split-divider');
    const appSplit = document.getElementById('app-split-container');
    const replPane = document.getElementById('repl-pane');
    const replToolbar = document.getElementById('repl-toolbar');
    const replFloatBtn = document.getElementById('repl-float-btn');
    const replClearBtn = document.getElementById('repl-clear-btn');
    const replHideBtn = document.getElementById('repl-hide-btn');
    const replToggleBtn = document.getElementById('repl-toggle');

    function syncWorkspaceDockClasses() {
        if (!appSplit) return;
        const replFloating = !!(replPane && replPane.classList.contains('repl-floating'));
        const replHidden = !!(replPane && replPane.classList.contains('repl-hidden'));
        const edFloating = !!(edPane && edPane.classList.contains('editor-floating'));
        const edHidden = !!(edPane && edPane.classList.contains('editor-hidden'));
        appSplit.classList.toggle('repl-is-floating', replFloating);
        appSplit.classList.toggle('editor-is-floating', edFloating);
        appSplit.classList.toggle('editor-is-hidden', edHidden);
        if (edDiv) {
            edDiv.style.display = (edFloating || replFloating) ? 'none' : '';
        }
        if (replToggleBtn) {
            replToggleBtn.classList.toggle('repl-toggle-visible', replFloating || replHidden);
            replToggleBtn.classList.toggle('active', replFloating && !replHidden);
        }
    }
    window._syncWorkspaceDockClasses = syncWorkspaceDockClasses;

    if (edFloatBtn && edPane) {
        edFloatBtn.addEventListener('click', (e) => {
            e.stopPropagation();
            const isFloating = edPane.classList.toggle('editor-floating');
            edFloatBtn.textContent = isFloating ? 'DOCK' : 'FLOAT';
            if (!isFloating) {
                edPane.style.left = '';
                edPane.style.top = '';
                edPane.style.right = '';
                edPane.style.width = '';
                edPane.style.height = (localStorage.getItem('skred_editor_height') || '220') + 'px';
            }
            syncWorkspaceDockClasses();
        });
        makeDraggable(edPane, edToolbar, () => edPane.classList.contains('editor-floating'));
    }

    function setReplFloating(floating, savePref) {
        if (!replPane) return;
        const isFloating = !!floating;
        replPane.classList.toggle('repl-floating', isFloating);
        if (!isFloating) {
            replPane.classList.remove('repl-hidden');
            replPane.style.left = '';
            replPane.style.top = '';
            replPane.style.right = '';
            replPane.style.bottom = '';
            replPane.style.width = '';
            replPane.style.height = '';
            replPane.style.zIndex = '';
        } else if (typeof bringPanelToFront === 'function') {
            bringPanelToFront(replPane);
        }
        if (replFloatBtn) replFloatBtn.textContent = isFloating ? 'DOCK' : 'FLOAT';
        if (savePref) {
            try { localStorage.setItem('skred_repl_floating', isFloating ? '1' : '0'); } catch (_) {}
        }
        syncWorkspaceDockClasses();
    }

    if (replPane && replFloatBtn) {
        replFloatBtn.addEventListener('click', (e) => {
            e.stopPropagation();
            setReplFloating(!replPane.classList.contains('repl-floating'), true);
        });
        makeDraggable(replPane, replToolbar, () => replPane.classList.contains('repl-floating') || (typeof playOnlyMode !== 'undefined' && playOnlyMode && document.body.classList.contains('play-only-repl-open')));
        if (replClearBtn) {
            replClearBtn.addEventListener('click', (e) => {
                e.stopPropagation();
                if (typeof output !== 'undefined' && output) output.innerHTML = '';
                if (typeof cmdInput !== 'undefined' && cmdInput) cmdInput.focus();
            });
        }
        if (replHideBtn) {
            replHideBtn.addEventListener('click', (e) => {
                e.stopPropagation();
                if (typeof playOnlyMode !== 'undefined' && playOnlyMode) {
                    if (typeof togglePlayOnlyRepl === 'function') togglePlayOnlyRepl(false);
                    return;
                }
                replPane.classList.add('repl-hidden');
                syncWorkspaceDockClasses();
            });
        }
        if (replToggleBtn) {
            replToggleBtn.addEventListener('click', (e) => {
                e.stopPropagation();
                const isHidden = replPane.classList.contains('repl-hidden');
                if (isHidden) {
                    replPane.classList.remove('repl-hidden');
                    if (typeof bringPanelToFront === 'function') bringPanelToFront(replPane);
                    if (typeof cmdInput !== 'undefined' && cmdInput) cmdInput.focus();
                } else {
                    replPane.classList.add('repl-hidden');
                }
                syncWorkspaceDockClasses();
            });
        }
        try {
            if (localStorage.getItem('skred_repl_floating') === '1') {
                setReplFloating(true, false);
            } else {
                syncWorkspaceDockClasses();
            }
        } catch (_) {
            syncWorkspaceDockClasses();
        }
    }

    const resetWindowsBtn = document.getElementById('reset-windows-btn');
    if (resetWindowsBtn) {
        resetWindowsBtn.addEventListener('click', (e) => {
            e.stopPropagation();
            if (replPane) setReplFloating(false, true);
            if (edPane) {
                edPane.classList.remove('editor-floating');
                if (edFloatBtn) edFloatBtn.textContent = 'FLOAT';
                edPane.style.left = '';
                edPane.style.top = '';
                edPane.style.right = '';
                edPane.style.width = '';
                edPane.style.height = (localStorage.getItem('skred_editor_height') || '220') + 'px';
            }
            if (trayEl) {
                trayEl.classList.remove('tray-floating');
                if (trayFloatBtn) trayFloatBtn.textContent = 'FLOAT';
            }
            const panelIds = [
                'racks-panel', 'seq-panel', 'step-editor-panel', 'scene-editor-panel',
                'seq-export-panel', 'scope-panel', 'waves-panel', 'help-panel', 'log-panel', 'slider-bar',
                'attached-files-tray', 'repl-pane'
            ];
            for (const id of panelIds) {
                const el = document.getElementById(id);
                if (!el) continue;
                el.style.left = '';
                el.style.top = '';
                el.style.right = '';
                el.style.bottom = '';
                el.style.width = '';
                el.style.height = '';
                el.style.zIndex = '';
            }
            if (typeof dockAllCtrlPopouts === 'function') dockAllCtrlPopouts();
            if (typeof dockAllSeqPopouts === 'function') dockAllSeqPopouts();
            if (edPane) edPane.style.zIndex = '';
            syncWorkspaceDockClasses();
            const mm = document.getElementById('more-menu');
            if (mm) mm.classList.remove('more-open');
            const mt = document.getElementById('more-toggle');
            if (mt) mt.setAttribute('aria-expanded', 'false');
            printToTerminal('System: Reset all window positions, sizes, and docked layout.', 'system');
        });
    }
})();

const panicToggleBtn = document.getElementById('panic-toggle');
if (panicToggleBtn) panicToggleBtn.addEventListener('click', (e) => {
    e.stopPropagation();
    if (typeof processCommand === 'function') processCommand('-panic');
});

const loadSetupBtn = document.getElementById('load-setup-btn');
if (loadSetupBtn) loadSetupBtn.addEventListener('click', (e) => {
    e.stopPropagation();
    openLoadSessionDialog();
});

const saveSetupBtn = document.getElementById('save-setup-btn');
if (saveSetupBtn) saveSetupBtn.addEventListener('click', (e) => {
    e.stopPropagation();
    saveSetupZipViaGS();
});

const editorLoadBtn = document.getElementById('editor-load-btn');
if (editorLoadBtn) editorLoadBtn.addEventListener('click', (e) => {
    e.stopPropagation();
    openLoadSessionDialog();
});

const editorSaveBtn = document.getElementById('editor-save-btn');
if (editorSaveBtn) editorSaveBtn.addEventListener('click', (e) => {
    e.stopPropagation();
    const ed = document.getElementById('editor-textarea');
    const text = ed ? ed.value : '';
    if (!text.trim()) {
        printToTerminal("Editor is empty — nothing to save.", "error");
        return;
    }
    const entered = prompt("Save script filename (.sk):", "scratchpad.sk");
    if (!entered) return;
    let name = entered.trim();
    if (!name.toLowerCase().endsWith('.sk')) name += '.sk';
    const blob = new Blob([text], { type: 'text/plain;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = name;
    document.body.appendChild(a);
    a.click();
    a.remove();
    URL.revokeObjectURL(url);
    printToTerminal(`Saved editor script as [${name}] (${text.length} chars).`, "system");
});

const themeToggleBtn = document.getElementById('theme-toggle');
if (themeToggleBtn) {
    const syncThemeLabel = () => {
        const isLight = document.documentElement.dataset.theme === 'light';
        themeToggleBtn.textContent = isLight ? 'Theme: Dark' : 'Theme: Light';
    };
    syncThemeLabel();
    themeToggleBtn.addEventListener('click', (e) => {
        e.stopPropagation();
        const next = document.documentElement.dataset.theme === 'light' ? 'dark' : 'light';
        applyTheme(next);
        syncThemeLabel();
    });
    window.addEventListener('storage', (e) => {
        if (e.key === 'skred_theme' && (e.newValue === 'light' || e.newValue === 'dark')) {
            document.documentElement.dataset.theme = e.newValue;
            syncThemeLabel();
            if (typeof syncScopeTheme === 'function') syncScopeTheme();
        }
    });
}

const clipToggle = document.getElementById('clip-toggle');
if (clipToggle) {
    clipToggle.addEventListener('click', (e) => {
        e.stopPropagation();
        const curCode = cmdInput.value.trim() || (commandHistory.length > 0 ? commandHistory[commandHistory.length - 1] : "");
        const action = prompt("Skode Public Clipboard:\n- Enter 4-character code (e.g. 7k2m) to LOAD\n- Or leave empty to SHARE current command line:", "");
        if (action === null) return;
        const val = action.trim();
        if (!val) {
            if (curCode) shareSnippetViaClipboard(curCode);
            else printToTerminal("Nothing to share. Type some skode first!", "error");
        } else if (val.length <= 8 && !val.includes(' ') && !val.includes('[') && !val.includes('=')) {
            loadSnippetFromClipboard(val);
        } else {
            shareSnippetViaClipboard(val);
        }
    });
}

function handleFuncBtn(action) {
    unlockAudio();
    let pos = cmdInput.selectionStart;
    switch(action) {
        case 'left':
            if (pos > 0) cmdInput.setSelectionRange(pos - 1, pos - 1);
            break;
        case 'right':
            if (pos < cmdInput.value.length) cmdInput.setSelectionRange(pos + 1, pos + 1);
            break;
        case 'up':
            cmdInput.dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowUp' }));
            break;
        case 'down':
            cmdInput.dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowDown' }));
            break;
        case '0': case '1': case '2': case '3': case '4': 
        case '5': case '6': case '7': case '8': case '9':
            // send e!# which does whatever
            // [v0l1]e>0 for example...
            sendSkredCommand(`e!${action}`);
            break;
    }
    cmdInput.focus();
}

document.getElementById('btnLeft').addEventListener('pointerdown', (e) => { e.preventDefault(); handleFuncBtn('left'); });
document.getElementById('btnRight').addEventListener('pointerdown', (e) => { e.preventDefault(); handleFuncBtn('right'); });
document.getElementById('histUp').addEventListener('pointerdown', (e) => { e.preventDefault(); handleFuncBtn('up'); });
document.getElementById('histDown').addEventListener('pointerdown', (e) => { e.preventDefault(); handleFuncBtn('down'); });

document.addEventListener('click', (e) => {
    if (e.target.closest('#slider-bar')) return;
    if (e.target.closest('.ctrl-popout-win')) return;
    if (e.target.closest('#function-bar')) return;
    if (e.target.closest('#output')) return;
    if (e.target.closest('#editor-pane')) return;
    if (e.target.closest('#split-divider')) return;
    if (e.target.closest('#attached-files-tray')) return;
    if (e.target.closest('#racks-panel')) return;
    if (e.target.closest('#seq-panel')) return;
    if (e.target.closest('#step-editor-panel')) return;
    if (e.target.closest('#scene-editor-panel')) return;
    if (e.target.closest('#seq-export-panel')) return;
    if (e.target.closest('#help-panel')) return;
    if (e.target.closest('#log-panel')) return;
    if (e.target.closest('#scope-panel')) return;
    if (e.target.closest('#waves-panel')) return;
    if (e.target.closest('#more-menu')) return;
    if (e.target.closest('#git-demo-modal')) return;
    if (e.target.closest('#ai-copilot-drawer')) return;
    if (e.target.closest('#repl-toolbar')) return;
    if (e.target.closest('#repl-desktop-backdrop')) return;
    if (e.target.closest('button, input, textarea, select, option, label, a')) return;
    const rp = document.getElementById('repl-pane');
    if (rp && rp.classList.contains('repl-hidden')) return;
    if (typeof playOnlyMode !== 'undefined' && playOnlyMode && !e.target.closest('#repl-pane')) return;
    if (rp && rp.classList.contains('repl-floating') && !e.target.closest('#repl-pane')) return;
    cmdInput.focus();
});

