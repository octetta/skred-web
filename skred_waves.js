const waveBrowserState = {
    category: 'All',
    search: '',
    selectedId: 0,
    liveApply: false,
    userWaves: [],
    auditioningVoice: null,
    auditionTimer: 0,
    monitoringVoice: null,
    selectedCueIdx: -1,
    cursorSample: -1,
    hoverText: ''
};

const waveRecState = {
    open: false,
    recording: false,
    timerId: 0,
    rafId: 0,
    startMs: 0,
    durationMs: 0,
    targetSlot: 300
};

const WAVE_BROWSER_CATS = [
    { key: 'All', label: 'All' },
    { key: 'Core', label: 'Core' },
    { key: 'DW8000', label: 'DW8000' },
    { key: 'ESQ-1', label: 'ESQ-1' },
    { key: 'Drum', label: 'Drums' },
    { key: 'User', label: 'User' }
];

function getBuiltInWaveCatalog() {
    if (typeof waves !== 'undefined' && Array.isArray(waves)) return waves;
    return [
        { id: 0, name: 'sine', type: 'Basic Synth', one_shot: false },
        { id: 1, name: 'square', type: 'Basic Synth', one_shot: false },
        { id: 2, name: 'saw-down', type: 'Basic Synth', one_shot: false },
        { id: 3, name: 'saw-up', type: 'Basic Synth', one_shot: false },
        { id: 4, name: 'triangle', type: 'Basic Synth', one_shot: false },
        { id: 5, name: 'noise', type: 'Basic Synth', one_shot: false },
        { id: 6, name: 'noise-alt', type: 'Basic Synth', one_shot: false }
    ];
}

function getAllWaveCatalog() {
    const base = getBuiltInWaveCatalog();
    if (!waveBrowserState.userWaves.length) return base;
    return base.concat(waveBrowserState.userWaves.map(u => {
        const srcBase = (u.source || '').split('/').pop();
        return {
            id: u.id,
            name: (u.name && u.name.trim()) ? u.name.trim() : (srcBase || `sample-${u.id}`),
            type: 'User',
            one_shot: !!u.oneShot,
            source: u.source || '',
            size: u.size || 0
        };
    }));
}

function getWaveCatalogEntry(id) {
    return getAllWaveCatalog().find(w => w.id === id) || null;
}

function getFilteredWaveCatalog() {
    const all = getAllWaveCatalog();
    const cat = waveBrowserState.category;
    let list;
    if (cat === 'All') list = all;
    else if (cat === 'Core') list = all.filter(w => w.type === 'Basic Synth' || w.type === 'Live Capture' || w.type === 'Utility');
    else list = all.filter(w => w.type === cat);
    const q = (waveBrowserState.search || '').trim().toLowerCase();
    if (!q) return list;
    return list.filter(w =>
        String(w.id).includes(q) ||
        (w.name && w.name.toLowerCase().includes(q)) ||
        (w.type && w.type.toLowerCase().includes(q))
    );
}

function makeFallbackWavePreview(id) {
    const n = 256;
    const samples = new Float32Array(n);
    if (id === 0) {
        for (let i = 0; i < n; i++) samples[i] = Math.sin((i / n) * Math.PI * 2);
    } else if (id === 1) {
        for (let i = 0; i < n; i++) samples[i] = i < n / 2 ? 0.85 : -0.85;
    } else if (id === 2) {
        for (let i = 0; i < n; i++) samples[i] = 1 - 2 * (i / n);
    } else if (id === 3) {
        for (let i = 0; i < n; i++) samples[i] = 2 * (i / n) - 1;
    } else if (id === 4) {
        for (let i = 0; i < n; i++) {
            const p = i / n;
            samples[i] = p < 0.25 ? p * 4 : (p < 0.75 ? 2 - p * 4 : p * 4 - 4);
        }
    } else if (id === 5 || id === 6) {
        let seed = id === 5 ? 0xACE1 : 0x517C;
        for (let i = 0; i < n; i++) {
            seed = (seed * 1664525 + 1013904223) >>> 0;
            samples[i] = ((seed >>> 16) / 32767.5) - 1;
        }
    } else if (id === 9) {
        samples.fill(0);
    } else if (id === 10) {
        samples.fill(0.85);
    } else if (id === 11) {
        samples[8] = 1;
    } else {
        return null;
    }
    return { id, size: n, mode: 'line', samples, fallback: true, oneShot: 0, loopEnabled: 0, loopStart: 0, loopEnd: 0 };
}

function readWavePreviewDirectFromModule(id, maxPts) {
    if (typeof Module === 'undefined' || !Module || typeof Module._skred_wave_size !== 'function' || typeof Module._skred_wave_data !== 'function') {
        return null;
    }
    const size = Module._skred_wave_size(id) | 0;
    const ptr = size > 0 ? Module._skred_wave_data(id) : 0;
    const namePtr = typeof Module._skred_wave_name === 'function' ? Module._skred_wave_name(id) : 0;
    const srcPtr = typeof Module._skred_wave_source === 'function' ? Module._skred_wave_source(id) : 0;
    const name = namePtr && Module.UTF8ToString ? Module.UTF8ToString(namePtr) : '';
    const source = srcPtr && Module.UTF8ToString ? Module.UTF8ToString(srcPtr) : '';
    const oneShot = typeof Module._skred_wave_one_shot === 'function' ? (Module._skred_wave_one_shot(id) | 0) : 0;
    const loopEnabled = typeof Module._skred_wave_loop_enabled === 'function' ? (Module._skred_wave_loop_enabled(id) | 0) : 0;
    const loopStart = typeof Module._skred_wave_loop_start === 'function' ? (Module._skred_wave_loop_start(id) | 0) : 0;
    const loopEnd = typeof Module._skred_wave_loop_end === 'function' ? (Module._skred_wave_loop_end(id) | 0) : 0;
    const readonly = typeof Module._skred_wave_readonly === 'function' ? (Module._skred_wave_readonly(id) | 0) : (id < 100 ? 1 : 0);
    const cues = [];
    if (typeof Module._skred_wave_cue_count === 'function') {
        const nCues = Module._skred_wave_cue_count(id) | 0;
        for (let c = 0; c < nCues; c++) {
            const start = typeof Module._skred_wave_cue_start === 'function' ? (Module._skred_wave_cue_start(id, c) >>> 0) : 0;
            const end = typeof Module._skred_wave_cue_end === 'function' ? (Module._skred_wave_cue_end(id, c) >>> 0) : start;
            const lp = typeof Module._skred_wave_cue_label === 'function' ? Module._skred_wave_cue_label(id, c) : 0;
            cues.push({ start, end, label: lp && Module.UTF8ToString ? Module.UTF8ToString(lp) : `cue${c}` });
        }
    }
    if (size <= 0 || !ptr) {
        return { id, size, mode: 'empty', name, source, oneShot, loopEnabled, loopStart, loopEnd, readonly, cues };
    }
    const base = ptr >>> 2;
    const heap = Module.HEAPF32;
    if (size <= maxPts) {
        const samples = new Float32Array(size);
        for (let i = 0; i < size; i++) samples[i] = heap[base + i];
        return { id, size, mode: 'line', samples, name, source, oneShot, loopEnabled, loopStart, loopEnd, readonly, cues };
    }
    const mins = new Float32Array(maxPts);
    const maxs = new Float32Array(maxPts);
    for (let b = 0; b < maxPts; b++) {
        const s0 = Math.floor((b * size) / maxPts);
        const s1 = Math.max(s0 + 1, Math.floor(((b + 1) * size) / maxPts));
        const stride = Math.max(1, Math.floor((s1 - s0) / 32));
        let lo = heap[base + s0];
        let hi = lo;
        for (let i = s0 + stride; i < s1; i += stride) {
            const v = heap[base + i];
            if (v < lo) lo = v;
            if (v > hi) hi = v;
        }
        mins[b] = lo;
        maxs[b] = hi;
    }
    return { id, size, mode: 'minmax', mins, maxs, name, source, oneShot, loopEnabled, loopStart, loopEnd, readonly, cues };
}

function requestWaveUserList() {
    if (useWorklet && workletReady && workletNode) {
        workletNode.port.postMessage({ type: 'wave_list_user' });
        return;
    }
    if (typeof Module !== 'undefined' && Module && running && typeof Module._skred_wave_size === 'function') {
        const items = [];
        for (let id = 100; id <= 1299; id++) {
            const size = Module._skred_wave_size(id) | 0;
            if (size > 0) {
                const namePtr = typeof Module._skred_wave_name === 'function' ? Module._skred_wave_name(id) : 0;
                const srcPtr = typeof Module._skred_wave_source === 'function' ? Module._skred_wave_source(id) : 0;
                const oneShot = typeof Module._skred_wave_one_shot === 'function' ? (Module._skred_wave_one_shot(id) | 0) : 0;
                items.push({
                    id, size,
                    name: namePtr ? Module.UTF8ToString(namePtr) : '',
                    source: srcPtr ? Module.UTF8ToString(srcPtr) : '',
                    oneShot: oneShot !== 0
                });
            }
        }
        handleWaveListUserMsg({ items });
    }
}

let waveRefreshTimer = 0;
function invalidateUserWaveCache(clearAll) {
    if (clearAll) {
        wavePreviewCache.clear();
        return;
    }
    for (const key of Array.from(wavePreviewCache.keys())) {
        if (key >= 100) wavePreviewCache.delete(key);
    }
}

function scheduleWaveBrowserRefresh(delayMs, clearAll) {
    invalidateUserWaveCache(!!clearAll);
    if (waveRefreshTimer) clearTimeout(waveRefreshTimer);
    waveRefreshTimer = setTimeout(() => {
        waveRefreshTimer = 0;
        requestWaveUserList();
        if (wavesOpen) {
            requestWavePreview(waveBrowserState.selectedId, waveBrowserState.selectedId >= 100 || !!clearAll);
        }
    }, delayMs || 200);
}

function nextFreeUserWaveSlot(startAt) {
    const used = new Set(waveBrowserState.userWaves.map(u => u.id));
    let slot = Math.max(300, startAt || 300);
    while (used.has(slot) && slot <= 1299) slot++;
    return slot <= 1299 ? slot : 300;
}

function installAudioBytesIntoWaveSlot(fileName, bytes, slot) {
    const safeName = (fileName || `sample_${slot}.wav`).replace(/[\[\]\r\n]/g, '_');
    const cmd = `[${safeName}] wave/load ${slot}`;
    const postedToWorklet = writeVirtualFile(safeName, bytes, cmd);
    if (typeof recordAttachedFile === 'function') {
        recordAttachedFile(safeName, bytes.length, 'wav');
    }
    if (!postedToWorklet) {
        sendSkredCommand(cmd);
    }
    wavePreviewCache.delete(slot);
    if (!waveBrowserState.userWaves.some(u => u.id === slot)) {
        waveBrowserState.userWaves.push({ id: slot, size: bytes.length, name: safeName, source: safeName, oneShot: true });
    }
    printToTerminal(`Loaded ${safeName} -> wave ${slot} (${cmd})`, 'system');
    return safeName;
}

async function loadLocalAudioFilesIntoWaves(fileList) {
    const files = Array.from(fileList || []).filter(f => f && /\.(wav|mp3|flac|ogg|aif|aiff)$/i.test(f.name || ''));
    if (!files.length) return;
    unlockAudio();
    if (!ensureBooted()) return;
    let slot = nextFreeUserWaveSlot(300);
    let lastSlot = slot;
    for (const file of files) {
        const bytes = new Uint8Array(await file.arrayBuffer());
        installAudioBytesIntoWaveSlot(file.name || `sample_${slot}.wav`, bytes, slot);
        lastSlot = slot;
        slot = nextFreeUserWaveSlot(slot + 1);
    }
    waveBrowserState.category = 'User';
    waveBrowserState.selectedId = lastSlot;
    if (!wavesOpen) {
        setWavesOpen(true);
    } else {
        renderWaveBrowserCats();
        renderWaveBrowserGrid();
        updateWavesTitle();
    }
    scheduleWaveBrowserRefresh(260, false);
}

const WAVE_CLOUD_BASE = 'https://cdn.jsdelivr.net/gh/tidalcycles/Dirt-Samples@master/';
const WAVE_CLOUD_CATS = {
    curated: ['amencutup', 'breaks125', 'breaks152', '808', '909', 'linnhats', 'jungbass', 'moog', 'stab', 'industrial', 'space', 'bottle', 'tabla'],
    breaks:  ['amencutup', 'breaks125', 'breaks152', 'breaks157', 'breaks165', 'fools', 'led', 'mash', 'realclaps'],
    drums:   ['808', '808bd', '808sd', '808oh', '808cy', '909', 'bd', 'sd', 'hh', 'cp', 'cr', 'linnhats', 'gretsch', 'electro1', 'house', 'tabla'],
    synth:   ['arp', 'bass', 'bass3', 'fm', 'juno', 'jungbass', 'moog', 'pluck', 'rave', 'rhodes', 'stab', 'subroc3d', 'tech'],
    sfx:     ['birds', 'bottle', 'bubble', 'coins', 'future', 'glitch', 'industrial', 'metal', 'noise', 'space', 'toys', 'wind']
};
const waveCloudState = {
    open: false,
    manifest: null,
    loadingManifest: false,
    cat: 'curated',
    bank: 'amencutup'
};

async function fetchWaveCloudManifest() {
    if (waveCloudState.manifest) return waveCloudState.manifest;
    if (waveCloudState.loadingManifest) return null;
    waveCloudState.loadingManifest = true;
    const st = document.getElementById('wave-cloud-status');
    if (st) st.textContent = 'Fetching Dirt-Samples index...';
    try {
        const resp = await fetch(WAVE_CLOUD_BASE + 'strudel.json', { mode: 'cors' });
        if (!resp.ok) throw new Error(`HTTP ${resp.status}`);
        const json = await resp.json();
        const cleaned = {};
        for (const [k, v] of Object.entries(json || {})) {
            if (k.startsWith('_') || !Array.isArray(v) || !v.length) continue;
            cleaned[k] = v.filter(p => typeof p === 'string' && /\.(wav|mp3|ogg|flac)$/i.test(p));
        }
        waveCloudState.manifest = cleaned;
        if (st) st.textContent = `${Object.keys(cleaned).length} banks ready (CC0 Dirt-Samples)`;
        return cleaned;
    } catch (err) {
        if (st) st.textContent = `Cloud index error: ${err.message || err}`;
        return null;
    } finally {
        waveCloudState.loadingManifest = false;
    }
}

function renderWaveCloudSelectors() {
    const bankSel = document.getElementById('wave-cloud-bank');
    const fileSel = document.getElementById('wave-cloud-file');
    if (!bankSel || !fileSel || !waveCloudState.manifest) return;
    const allBanks = Object.keys(waveCloudState.manifest).sort();
    const list = (waveCloudState.cat === 'all')
        ? allBanks
        : (WAVE_CLOUD_CATS[waveCloudState.cat] || []).filter(b => waveCloudState.manifest[b]);
    const banks = list.length ? list : allBanks;
    if (!banks.includes(waveCloudState.bank)) waveCloudState.bank = banks[0] || '';

    bankSel.innerHTML = '';
    for (const b of banks) {
        const opt = document.createElement('option');
        opt.value = b;
        opt.textContent = `${b} (${waveCloudState.manifest[b].length})`;
        if (b === waveCloudState.bank) opt.selected = true;
        bankSel.appendChild(opt);
    }

    const files = waveCloudState.manifest[waveCloudState.bank] || [];
    fileSel.innerHTML = '';
    files.forEach((relPath, idx) => {
        const opt = document.createElement('option');
        opt.value = relPath;
        const shortName = relPath.split('/').pop();
        opt.textContent = `${idx}: ${shortName}`;
        fileSel.appendChild(opt);
    });
}

async function loadSelectedCloudSample() {
    const fileSel = document.getElementById('wave-cloud-file');
    const loadBtn = document.getElementById('wave-cloud-load-btn');
    const st = document.getElementById('wave-cloud-status');
    const relPath = fileSel ? fileSel.value : '';
    if (!relPath) return;
    unlockAudio();
    if (!ensureBooted()) return;
    if (loadBtn) loadBtn.disabled = true;
    const shortName = relPath.split('/').pop() || `${waveCloudState.bank}.wav`;
    if (st) st.textContent = `Fetching ${shortName}...`;
    try {
        const resp = await fetch(WAVE_CLOUD_BASE + encodeURI(relPath), { mode: 'cors' });
        if (!resp.ok) throw new Error(`HTTP ${resp.status}`);
        const bytes = new Uint8Array(await resp.arrayBuffer());
        const slot = nextFreeUserWaveSlot(300);
        const safeName = installAudioBytesIntoWaveSlot(`${waveCloudState.bank}_${shortName}`, bytes, slot);
        waveBrowserState.category = 'User';
        waveBrowserState.selectedId = slot;
        renderWaveBrowserCats();
        renderWaveBrowserGrid();
        updateWavesTitle();
        if (st) st.textContent = `Loaded ${safeName} -> w${slot}`;
        setTimeout(() => {
            requestWaveUserList();
            requestWavePreview(slot, true);
            auditionWave(slot);
        }, 260);
    } catch (err) {
        if (st) st.textContent = `Load failed: ${err.message || err}`;
    } finally {
        if (loadBtn) loadBtn.disabled = false;
    }
}

function handleWaveListUserMsg(data) {
    waveBrowserState.userWaves = Array.isArray(data && data.items) ? data.items : [];
    if (wavesOpen) {
        renderWaveBrowserCats();
        renderWaveBrowserGrid();
    }
}

function requestWavePreview(id, forceRefresh) {
    if (!forceRefresh && wavePreviewCache.has(id)) {
        const cached = wavePreviewCache.get(id);
        if (!cached.fallback || (!workletReady && !running)) {
            drawWavePreviewCanvas(cached);
            return;
        }
    }
    if (useWorklet && workletReady && workletNode) {
        workletNode.port.postMessage({ type: 'wave_preview', id: id | 0, points: 320 });
        return;
    }
    if (running) {
        const direct = readWavePreviewDirectFromModule(id, 320);
        if (direct) {
            wavePreviewCache.set(id, direct);
            drawWavePreviewCanvas(direct);
            return;
        }
    }
    const fb = makeFallbackWavePreview(id);
    if (fb) {
        wavePreviewCache.set(id, fb);
        drawWavePreviewCanvas(fb);
    } else {
        drawWavePreviewCanvas({ id, size: 0, mode: 'empty', unbooted: true });
    }
}

function handleWavePreviewMsg(data) {
    if (!data || typeof data.id !== 'number') return;
    if (data.mode === 'empty') {
        const fb = makeFallbackWavePreview(data.id);
        if (fb) {
            data = Object.assign({}, data, { mode: fb.mode, samples: fb.samples, size: data.size || fb.size, procedural: true });
        }
    }
    wavePreviewCache.set(data.id, data);
    if (wavesOpen && data.id === waveBrowserState.selectedId) {
        drawWavePreviewCanvas(data);
    }
}

function onWaveEngineReady() {
    wavePreviewCache.clear();
    if (wavesOpen) {
        requestWaveUserList();
        requestWavePreview(waveBrowserState.selectedId, true);
    }
}

function sendWaveSetLoop(id, enabled, start, end) {
    wavePreviewCache.delete(id);
    if (useWorklet && workletReady && workletNode) {
        workletNode.port.postMessage({ type: 'wave_set_loop', id: id | 0, enabled: enabled ? 1 : 0, start: start | 0, end: end | 0, points: 320 });
        return;
    }
    if (typeof Module !== 'undefined' && Module && typeof Module._skred_wave_set_loop === 'function') {
        Module._skred_wave_set_loop(id | 0, enabled ? 1 : 0, start | 0, end | 0);
        requestWavePreview(id, true);
    }
}

function sendWaveSetOneShot(id, oneShot) {
    wavePreviewCache.delete(id);
    if (useWorklet && workletReady && workletNode) {
        workletNode.port.postMessage({ type: 'wave_set_one_shot', id: id | 0, oneShot: oneShot ? 1 : 0, points: 320 });
        return;
    }
    if (typeof Module !== 'undefined' && Module && typeof Module._skred_wave_set_one_shot === 'function') {
        Module._skred_wave_set_one_shot(id | 0, oneShot ? 1 : 0);
        requestWavePreview(id, true);
    }
}

function sendWaveCueSet(id, cueIdx, start, end, label) {
    wavePreviewCache.delete(id);
    if (useWorklet && workletReady && workletNode) {
        workletNode.port.postMessage({ type: 'wave_cue_set', id: id | 0, cueIdx: cueIdx | 0, start: start | 0, end: end | 0, label: label || '', points: 320 });
        return;
    }
    if (typeof Module !== 'undefined' && Module && typeof Module._skred_wave_cue_set === 'function') {
        const txt = label || '';
        const cap = Math.max(16, txt.length * 4 + 4);
        const ptr = Module._malloc(cap);
        if (ptr) {
            try {
                Module.stringToUTF8(txt, ptr, cap);
                Module._skred_wave_cue_set(id | 0, cueIdx | 0, start >>> 0, end >>> 0, ptr);
            } finally {
                Module._free(ptr);
            }
        }
        requestWavePreview(id, true);
    }
}

function sendWaveCueDelete(id, cueIdx) {
    wavePreviewCache.delete(id);
    if (useWorklet && workletReady && workletNode) {
        workletNode.port.postMessage({ type: 'wave_cue_delete', id: id | 0, cueIdx: cueIdx | 0, points: 320 });
        return;
    }
    if (typeof Module !== 'undefined' && Module && typeof Module._skred_wave_cue_delete === 'function') {
        Module._skred_wave_cue_delete(id | 0, cueIdx | 0);
        requestWavePreview(id, true);
    }
}

async function exportSelectedWaveWav(id) {
    unlockAudio();
    if (!ensureBooted()) return;
    const cached = wavePreviewCache.get(id);
    if (!cached || cached.size <= 0) {
        printToTerminal(`Wave ${id} has no sample data to export.`, 'error');
        return;
    }
    const baseName = ((cached.name || `wave_${id}`).replace(/[^a-zA-Z0-9._-]+/g, '_')).replace(/^_+|_+$/g, '') || `wave_${id}`;
    const fileName = baseName.toLowerCase().endsWith('.wav') ? baseName : `${baseName}.wav`;
    sendSkredCommand(`[${fileName}] w>w ${id}`);
    await new Promise(r => setTimeout(r, 240));
    try {
        const bytes = await readVirtualFileAsync(fileName);
        if (!bytes || !bytes.length) throw new Error('Empty WAV export');
        const blob = new Blob([bytes], { type: 'audio/wav' });
        const url = URL.createObjectURL(blob);
        const a = document.createElement('a');
        a.href = url;
        a.download = fileName;
        document.body.appendChild(a);
        a.click();
        a.remove();
        URL.revokeObjectURL(url);
        printToTerminal(`Exported wave ${id} -> [${fileName}] (${bytes.length} bytes).`, 'system');
    } catch (err) {
        printToTerminal(`WAV export failed for wave ${id}: ${err.message || err}`, 'error');
    }
}

function autoSliceWaveCues(preview, count) {
    if (!preview || preview.readonly || preview.size <= 0 || count < 2) return;
    const id = preview.id;
    const oldCount = Array.isArray(preview.cues) ? preview.cues.length : 0;
    for (let i = oldCount - 1; i >= 0; i--) {
        sendWaveCueDelete(id, i);
    }
    const useLoop = !!(preview.loopEnabled && preview.loopEnd > preview.loopStart);
    const startBase = useLoop ? (preview.loopStart | 0) : 0;
    const endBase = useLoop ? Math.min(preview.size, preview.loopEnd | 0) : preview.size;
    const span = Math.max(count, endBase - startBase);
    for (let i = 0; i < count; i++) {
        const s = startBase + Math.floor((i * span) / count);
        const e = startBase + Math.floor(((i + 1) * span) / count);
        sendWaveCueSet(id, -1, s, Math.max(s, e), `s${i}`);
    }
    waveBrowserState.selectedCueIdx = 0;
    printToTerminal(`Sliced wave ${id} into ${count} equal cues${useLoop ? ' (within loop region)' : ''}.`, 'system');
}

function clearAllWaveCues(preview) {
    if (!preview || preview.readonly || !Array.isArray(preview.cues) || !preview.cues.length) return;
    const id = preview.id;
    for (let i = preview.cues.length - 1; i >= 0; i--) {
        sendWaveCueDelete(id, i);
    }
    waveBrowserState.selectedCueIdx = -1;
}

function mapWaveCuesToPads(preview) {
    if (!preview || !Array.isArray(preview.cues) || !preview.cues.length || typeof ctrlState === 'undefined') return;
    const v = getWaveTargetVoice();
    const id = preview.id;
    const count = Math.min(ctrlState.pads.length, preview.cues.length);
    for (let i = 0; i < count; i++) {
        const c = preview.cues[i];
        ctrlState.pads[i].label = (c && c.label) ? `w${id}:${c.label}` : `w${id}:c${i}`;
        ctrlState.pads[i].cmd = `${v} w ${id} vc ${i} l1`;
        ctrlState.syncedPads.delete(i);
    }
    saveCtrlPads();
    syncBoundPadsToEngine();
    ctrlState.tab = 'pads';
    if (!ctrlState.poppedTabs.has('pads') && !ctrlState.visibleTabs.includes('pads')) {
        if (ctrlState.multiMode) ctrlState.visibleTabs.push('pads');
        else ctrlState.visibleTabs = ['pads'];
    }
    ctrlState.editing = false;
    if (sliderBar && sliderBar.classList.contains('slider-hidden')) {
        sliderBar.classList.remove('slider-hidden');
        if (sliderToggle) {
            sliderToggle.classList.add('active');
            sliderToggle.setAttribute('aria-expanded', 'true');
        }
    }
    renderCtrlPanel();
    printToTerminal(`Mapped ${count} cue(s) of wave ${id} to Controls Pads 0..${count - 1} (${v} w ${id} vc N l1).`, 'system');
}

function renderWaveLoopAndCueControls(preview) {
    const loopBtn = document.getElementById('wave-loop-toggle');
    const startIn = document.getElementById('wave-loop-start');
    const endIn = document.getElementById('wave-loop-end');
    const osBtn = document.getElementById('wave-oneshot-toggle');
    const exportBtn = document.getElementById('wave-export-btn');
    const roHint = document.getElementById('wave-ro-hint');
    const cuesBar = document.getElementById('scope-waves-cues-bar');
    const cueEdBar = document.getElementById('scope-waves-cue-editor');

    const id = preview ? preview.id : waveBrowserState.selectedId;
    const size = (preview && preview.size > 0) ? preview.size : 0;
    const ro = !preview || size <= 0 || !!preview.readonly;
    const loopOn = !!(preview && preview.loopEnabled);
    const loopStart = preview ? (preview.loopStart | 0) : 0;
    const loopEnd = preview ? ((preview.loopEnd > 0 ? preview.loopEnd : size) | 0) : 0;
    const oneShot = !!(preview && preview.oneShot);

    if (loopBtn) {
        loopBtn.textContent = loopOn ? 'Loop: On' : 'Loop: Off';
        loopBtn.classList.toggle('active', loopOn);
        loopBtn.disabled = ro;
    }
    if (startIn && document.activeElement !== startIn) {
        startIn.max = String(Math.max(0, size - 1));
        startIn.value = String(loopStart);
        startIn.disabled = ro;
    }
    if (endIn && document.activeElement !== endIn) {
        endIn.max = String(size);
        endIn.value = String(loopEnd);
        endIn.disabled = ro;
    }
    if (osBtn) {
        osBtn.classList.toggle('active', oneShot);
        osBtn.disabled = ro;
    }
    if (exportBtn) {
        exportBtn.disabled = size <= 0;
    }
    if (roHint) {
        roHint.textContent = size <= 0 ? '' : (ro ? 'Built-in (r/o)' : 'Drag handles · dbl-click cue');
    }

    const cues = (preview && Array.isArray(preview.cues)) ? preview.cues : [];
    if (waveBrowserState.selectedCueIdx >= cues.length) {
        waveBrowserState.selectedCueIdx = cues.length - 1;
    }

    if (cuesBar) {
        cuesBar.innerHTML = '';
        const lbl = document.createElement('span');
        lbl.className = 'wave-ed-lbl';
        lbl.textContent = `Cues (${cues.length})`;
        cuesBar.appendChild(lbl);

        if (!ro) {
            const addBtn = document.createElement('button');
            addBtn.type = 'button';
            addBtn.className = 'editor-btn';
            addBtn.textContent = '+ Cue';
            addBtn.title = 'Add cue at clicked waveform position (or double-click wave)';
            addBtn.addEventListener('click', (e) => {
                e.stopPropagation();
                if (size <= 0) return;
                const pos = (waveBrowserState.cursorSample >= 0 && waveBrowserState.cursorSample < size)
                    ? waveBrowserState.cursorSample
                    : Math.floor(size * ((cues.length + 1) / (cues.length + 2)));
                sendWaveCueSet(id, -1, pos, pos, `c${cues.length}`);
            });
            cuesBar.appendChild(addBtn);

            const sliceLbl = document.createElement('span');
            sliceLbl.className = 'wave-ed-lbl';
            sliceLbl.textContent = 'Slice';
            cuesBar.appendChild(sliceLbl);

            [4, 8, 16].forEach((n) => {
                const sBtn = document.createElement('button');
                sBtn.type = 'button';
                sBtn.className = 'editor-btn';
                sBtn.textContent = String(n);
                sBtn.title = `Auto-slice wave (or loop region) into ${n} equal cues`;
                sBtn.addEventListener('click', (e) => {
                    e.stopPropagation();
                    autoSliceWaveCues(preview, n);
                });
                cuesBar.appendChild(sBtn);
            });
        }

        if (cues.length > 0) {
            const toPadsBtn = document.createElement('button');
            toPadsBtn.type = 'button';
            toPadsBtn.className = 'editor-btn';
            toPadsBtn.textContent = '\u2192 Pads';
            toPadsBtn.title = 'Assign cues 0..9 to Controls Macro Pads (playable via click, touch, or MIDI Learn)';
            toPadsBtn.addEventListener('click', (e) => {
                e.stopPropagation();
                mapWaveCuesToPads(preview);
            });
            cuesBar.appendChild(toPadsBtn);

            if (!ro) {
                const clrBtn = document.createElement('button');
                clrBtn.type = 'button';
                clrBtn.className = 'editor-btn';
                clrBtn.textContent = 'Clear';
                clrBtn.title = 'Delete all cues on this wave';
                clrBtn.addEventListener('click', (e) => {
                    e.stopPropagation();
                    clearAllWaveCues(preview);
                });
                cuesBar.appendChild(clrBtn);
            }
        }

        if (cues.length === 0) {
            const none = document.createElement('span');
            none.className = 'wave-ed-lbl';
            none.style.opacity = '0.7';
            none.textContent = ro ? 'No cues' : 'Dbl-click wave or Slice 4/8/16';
            cuesBar.appendChild(none);
        } else {
            cues.forEach((c, cIdx) => {
                const chip = document.createElement('span');
                chip.className = 'wave-cue-chip' + (cIdx === waveBrowserState.selectedCueIdx ? ' is-selected' : '');
                chip.title = `Cue ${cIdx} (${c.label || 'c' + cIdx}) @ ${c.start}${c.end > c.start ? '..' + c.end : ''} — click to audition & edit`;
                const txt = document.createElement('span');
                txt.textContent = `${cIdx}:${c.label || ('c' + cIdx)} @${c.start}`;
                chip.appendChild(txt);
                chip.addEventListener('click', (e) => {
                    e.stopPropagation();
                    waveBrowserState.selectedCueIdx = cIdx;
                    auditionWaveCue(id, cIdx);
                    drawWavePreviewCanvas(preview);
                });
                if (!ro) {
                    const del = document.createElement('button');
                    del.type = 'button';
                    del.className = 'wave-cue-del';
                    del.textContent = '×';
                    del.title = `Delete cue ${cIdx}`;
                    del.addEventListener('click', (e) => {
                        e.stopPropagation();
                        if (waveBrowserState.selectedCueIdx === cIdx) waveBrowserState.selectedCueIdx = -1;
                        sendWaveCueDelete(id, cIdx);
                    });
                    chip.appendChild(del);
                }
                cuesBar.appendChild(chip);
            });
        }
    }

    if (cueEdBar) {
        const selIdx = waveBrowserState.selectedCueIdx;
        const selCue = (!ro && selIdx >= 0 && selIdx < cues.length) ? cues[selIdx] : null;
        if (!selCue) {
            cueEdBar.classList.remove('is-open');
            cueEdBar.innerHTML = '';
        } else {
            cueEdBar.classList.add('is-open');
            const activeId = document.activeElement ? document.activeElement.id : '';
            if (activeId !== 'wave-cue-ed-label' && activeId !== 'wave-cue-ed-start' && activeId !== 'wave-cue-ed-end') {
                cueEdBar.innerHTML = '';
                const tag = document.createElement('span');
                tag.className = 'wave-ed-lbl';
                tag.textContent = `Cue ${selIdx}`;

                const lblIn = document.createElement('input');
                lblIn.type = 'text';
                lblIn.id = 'wave-cue-ed-label';
                lblIn.value = selCue.label || `c${selIdx}`;
                lblIn.placeholder = 'Label';
                lblIn.setAttribute('aria-label', 'Cue label');

                const sLbl = document.createElement('span');
                sLbl.className = 'wave-ed-lbl';
                sLbl.textContent = 'Start';
                const sIn = document.createElement('input');
                sIn.type = 'number';
                sIn.id = 'wave-cue-ed-start';
                sIn.min = '0';
                sIn.max = String(Math.max(0, size - 1));
                sIn.value = String(selCue.start | 0);
                sIn.setAttribute('aria-label', 'Cue start sample');

                const eLbl = document.createElement('span');
                eLbl.className = 'wave-ed-lbl';
                eLbl.textContent = 'End';
                const eIn = document.createElement('input');
                eIn.type = 'number';
                eIn.id = 'wave-cue-ed-end';
                eIn.min = '0';
                eIn.max = String(size);
                eIn.value = String(selCue.end | 0);
                eIn.setAttribute('aria-label', 'Cue end sample');

                const commitCueEdit = () => {
                    const st = Math.max(0, Math.min(size - 1, parseInt(sIn.value, 10) || 0));
                    const en = Math.max(st, Math.min(size, parseInt(eIn.value, 10) || st));
                    const lb = (lblIn.value || `c${selIdx}`).trim().slice(0, 24);
                    sendWaveCueSet(id, selIdx, st, en, lb);
                };
                lblIn.addEventListener('change', commitCueEdit);
                sIn.addEventListener('change', commitCueEdit);
                eIn.addEventListener('change', commitCueEdit);

                const playCueBtn = document.createElement('button');
                playCueBtn.type = 'button';
                playCueBtn.className = 'editor-btn';
                playCueBtn.textContent = '\u25B6';
                playCueBtn.title = `Audition Cue ${selIdx}`;
                playCueBtn.addEventListener('click', (e) => {
                    e.stopPropagation();
                    auditionWaveCue(id, selIdx);
                });

                cueEdBar.appendChild(tag);
                cueEdBar.appendChild(lblIn);
                cueEdBar.appendChild(sLbl);
                cueEdBar.appendChild(sIn);
                cueEdBar.appendChild(eLbl);
                cueEdBar.appendChild(eIn);
                cueEdBar.appendChild(playCueBtn);
            }
        }
    }
}

function drawWavePreviewCanvas(preview) {
    const canvas = document.getElementById('waves-canvas');
    const metaEl = document.getElementById('scope-waves-meta');
    const id = preview ? preview.id : waveBrowserState.selectedId;
    const entry = getWaveCatalogEntry(id);
    const waveName = (preview && preview.name) || (entry && entry.name) || `wave-${id}`;
    const waveType = (entry && entry.type) || (id >= 100 ? 'User' : 'Wave');

    if (metaEl) {
        const subBits = [waveType];
        if (preview && preview.size > 0) {
            if (preview.size >= 4000) {
                const sr = (workletAudioContext && workletAudioContext.sampleRate) || 48000;
                subBits.push(`${(preview.size / sr).toFixed(2)}s (${preview.size})`);
            } else {
                subBits.push(`${preview.size} smp`);
            }
        }
        if (preview && preview.loopEnabled && preview.loopEnd > preview.loopStart) {
            subBits.push(`loop ${preview.loopStart}..${preview.loopEnd}`);
        } else if ((preview && preview.oneShot) || (entry && entry.one_shot)) {
            subBits.push('one-shot');
        }
        if (preview && preview.source) {
            subBits.push(preview.source.split('/').pop());
        }
        metaEl.innerHTML = '';
        const primary = document.createElement('span');
        primary.textContent = `#${id} ${waveName}`;
        const sub = document.createElement('span');
        sub.className = 'scope-waves-meta-sub';
        sub.textContent = ' · ' + subBits.join(' · ');
        metaEl.appendChild(primary);
        metaEl.appendChild(sub);
        metaEl.title = `#${id} ${waveName} · ${subBits.join(' · ')}`;
    }
    renderWaveLoopAndCueControls(preview);
    updateWavesTitle();

    if (!canvas) return;
    const ctx2d = canvas.getContext('2d');
    if (!ctx2d) return;
    const w = canvas.width;
    const h = canvas.height;
    const midY = h * 0.5;
    const pal = getScopeThemeColors();
    drawScopeGraticule(ctx2d, w, h, 1);

    if (!preview || preview.mode === 'empty') {
        ctx2d.strokeStyle = pal.idle;
        ctx2d.lineWidth = 1.25;
        ctx2d.beginPath();
        ctx2d.moveTo(0, midY);
        ctx2d.lineTo(w, midY);
        ctx2d.stroke();
        ctx2d.fillStyle = pal.text;
        ctx2d.font = '11px ui-monospace, monospace';
        ctx2d.textAlign = 'center';
        ctx2d.fillText(preview && preview.unbooted ? 'Tap audio or ▶ to load wavetable' : 'No sample buffer (utility / empty)', w * 0.5, midY - 10);
        return;
    }

    // Loop region markers if present
    if (preview.loopEnabled && preview.size > 0 && preview.loopEnd > preview.loopStart) {
        const x0 = Math.max(0, Math.min(w, (preview.loopStart / preview.size) * w));
        const x1 = Math.max(0, Math.min(w, (preview.loopEnd / preview.size) * w));
        ctx2d.fillStyle = pal.loopFill;
        ctx2d.fillRect(x0, 0, Math.max(1, x1 - x0), h);
        ctx2d.save();
        ctx2d.strokeStyle = pal.loopLine;
        ctx2d.lineWidth = 1.25;
        ctx2d.setLineDash([3, 3]);
        ctx2d.beginPath();
        ctx2d.moveTo(x0 + 0.5, 0); ctx2d.lineTo(x0 + 0.5, h);
        ctx2d.moveTo(x1 + 0.5, 0); ctx2d.lineTo(x1 + 0.5, h);
        ctx2d.stroke();
        ctx2d.setLineDash([]);
        // Loop start/end handle tabs
        ctx2d.fillStyle = pal.loopLine;
        ctx2d.fillRect(Math.max(0, x0 - 1), 0, 12, 12);
        ctx2d.fillRect(Math.max(0, Math.min(w - 12, x1 - 11)), 0, 12, 12);
        ctx2d.fillStyle = pal.bg;
        ctx2d.font = 'bold 9px ui-monospace, monospace';
        ctx2d.textAlign = 'center';
        ctx2d.fillText('L', Math.max(6, x0 + 5), 9);
        ctx2d.fillText('R', Math.max(6, Math.min(w - 6, x1 - 5)), 9);
        ctx2d.restore();
    }

    // Normalize display amplitude so quieter wavetables are still legible
    let peak = 0;
    if (preview.mode === 'line' && preview.samples) {
        for (let i = 0; i < preview.samples.length; i++) {
            const a = Math.abs(preview.samples[i]);
            if (a > peak) peak = a;
        }
    } else if (preview.mode === 'minmax' && preview.mins && preview.maxs) {
        for (let i = 0; i < preview.mins.length; i++) {
            const a = Math.max(Math.abs(preview.mins[i]), Math.abs(preview.maxs[i]));
            if (a > peak) peak = a;
        }
    }
    const norm = peak > 0.01 ? (1 / Math.max(1, peak)) : 1;
    const yScale = h * 0.42 * norm;

    ctx2d.save();
    if (preview.mode === 'line' && preview.samples && preview.samples.length > 0) {
        const arr = preview.samples;
        ctx2d.strokeStyle = pal.trace;
        ctx2d.shadowColor = pal.glow;
        ctx2d.shadowBlur = pal.glowBlur;
        ctx2d.lineWidth = 1.75;
        ctx2d.lineJoin = 'round';
        ctx2d.beginPath();
        const denom = Math.max(1, arr.length - 1);
        for (let i = 0; i < arr.length; i++) {
            const x = (i / denom) * w;
            const y = midY - arr[i] * yScale;
            if (i === 0) ctx2d.moveTo(x, y);
            else ctx2d.lineTo(x, y);
        }
        ctx2d.stroke();
    } else if (preview.mode === 'minmax' && preview.mins && preview.maxs && preview.mins.length > 0) {
        const mins = preview.mins;
        const maxs = preview.maxs;
        const len = mins.length;
        const denom = Math.max(1, len - 1);
        ctx2d.fillStyle = pal.fill;
        ctx2d.beginPath();
        for (let i = 0; i < len; i++) {
            const x = (i / denom) * w;
            const y = midY - maxs[i] * yScale;
            if (i === 0) ctx2d.moveTo(x, y);
            else ctx2d.lineTo(x, y);
        }
        for (let i = len - 1; i >= 0; i--) {
            const x = (i / denom) * w;
            const y = midY - mins[i] * yScale;
            ctx2d.lineTo(x, y);
        }
        ctx2d.closePath();
        ctx2d.fill();

        ctx2d.strokeStyle = pal.trace;
        ctx2d.lineWidth = 1.25;
        ctx2d.beginPath();
        for (let i = 0; i < len; i++) {
            const x = (i / denom) * w;
            const yTop = midY - maxs[i] * yScale;
            const yBot = midY - mins[i] * yScale;
            ctx2d.moveTo(x, yTop);
            ctx2d.lineTo(x, Math.max(yTop + 1, yBot));
        }
        ctx2d.stroke();
    }
    ctx2d.restore();

    // Draw Cue markers & slice spans
    if (preview.size > 0 && Array.isArray(preview.cues) && preview.cues.length > 0) {
        ctx2d.save();
        ctx2d.font = 'bold 9px ui-monospace, monospace';
        preview.cues.forEach((c, cIdx) => {
            const cx = Math.max(0, Math.min(w - 1, (c.start / preview.size) * w));
            if (c.end > c.start) {
                const cx2 = Math.max(cx, Math.min(w, (c.end / preview.size) * w));
                ctx2d.fillStyle = pal.cueFill;
                ctx2d.fillRect(cx, 0, Math.max(1, cx2 - cx), h);
            }
            ctx2d.strokeStyle = pal.cueLine;
            ctx2d.lineWidth = (cIdx === waveBrowserState.selectedCueIdx) ? 2 : 1.25;
            ctx2d.beginPath();
            ctx2d.moveTo(cx + 0.5, 0);
            ctx2d.lineTo(cx + 0.5, h);
            ctx2d.stroke();

            const flagTxt = String(cIdx);
            const fw = Math.max(12, flagTxt.length * 6 + 6);
            const fx = Math.min(w - fw, cx);
            ctx2d.fillStyle = pal.cueLine;
            ctx2d.fillRect(fx, h - 13, fw, 13);
            ctx2d.fillStyle = pal.bg;
            ctx2d.textAlign = 'center';
            ctx2d.fillText(flagTxt, fx + fw * 0.5, h - 3);
        });
        ctx2d.restore();
    }

    // Clicked cursor marker (for dropping a new cue)
    if (preview.size > 0 && !preview.readonly && waveBrowserState.cursorSample >= 0 && waveBrowserState.cursorSample < preview.size) {
        const curX = Math.round((waveBrowserState.cursorSample / preview.size) * w) + 0.5;
        ctx2d.save();
        ctx2d.strokeStyle = pal.text;
        ctx2d.setLineDash([2, 3]);
        ctx2d.lineWidth = 1;
        ctx2d.beginPath();
        ctx2d.moveTo(curX, 0);
        ctx2d.lineTo(curX, h);
        ctx2d.stroke();
        ctx2d.restore();
    }

    // Live hover / drag sample readout badge
    if (waveBrowserState.hoverText) {
        ctx2d.save();
        ctx2d.font = 'bold 9.5px ui-monospace, monospace';
        const txt = waveBrowserState.hoverText;
        const tw = ctx2d.measureText(txt).width + 10;
        const bx = Math.max(4, w - tw - 4);
        ctx2d.fillStyle = pal.bg;
        ctx2d.globalAlpha = 0.85;
        ctx2d.fillRect(bx, 4, tw, 15);
        ctx2d.globalAlpha = 1;
        ctx2d.strokeStyle = pal.grid;
        ctx2d.strokeRect(bx + 0.5, 4.5, tw - 1, 14);
        ctx2d.fillStyle = pal.text;
        ctx2d.textAlign = 'left';
        ctx2d.fillText(txt, bx + 5, 14.5);
        ctx2d.restore();
    }
}

function getWaveTargetVoice() {
    const el = document.getElementById('wave-target-voice');
    let v = el ? el.value.trim() : 'v0';
    if (!v) v = 'v0';
    if (/^\d+$/.test(v)) v = 'v' + v;
    return v;
}

function updateWaveAuditionButton() {
    const btn = document.getElementById('wave-audition-btn');
    if (!btn) return;
    const playing = !!waveBrowserState.auditioningVoice;
    btn.classList.toggle('is-playing', playing);
    btn.textContent = playing ? '\u25A0' : '\u25B6';
    btn.title = playing
        ? `Stop auditioning ${waveBrowserState.auditioningVoice} (${waveBrowserState.auditioningVoice} l0)`
        : 'Audition wave on target voice (click again to stop cyclic/looped waves)';
}

function stopWaveAudition() {
    if (waveBrowserState.auditionTimer) {
        clearTimeout(waveBrowserState.auditionTimer);
        waveBrowserState.auditionTimer = 0;
    }
    if (!waveBrowserState.auditioningVoice) return;
    const v = waveBrowserState.auditioningVoice;
    waveBrowserState.auditioningVoice = null;
    updateWaveAuditionButton();
    if (running || workletReady) {
        const cmd = `${v} l0`;
        if (sendSkredCommand(cmd)) centerSpan.innerText = cmd;
    }
}

function selectWaveInBrowser(id, options) {
    const opts = options || {};
    if (waveBrowserState.selectedId !== id) {
        waveBrowserState.selectedCueIdx = -1;
        waveBrowserState.cursorSample = -1;
    }
    waveBrowserState.selectedId = id;
    document.querySelectorAll('#scope-waves-grid .wave-chip').forEach(ch => {
        ch.classList.toggle('active', Number(ch.dataset.waveId) === id);
    });
    requestWavePreview(id, !!opts.forceRefresh);
    if (opts.apply && waveBrowserState.liveApply) {
        unlockAudio();
        const v = getWaveTargetVoice();
        const cmd = `${v} w ${id}`;
        if (sendSkredCommand(cmd)) centerSpan.innerText = cmd;
    }
    if (opts.audition) {
        auditionWave(id);
    }
}

function auditionWave(id) {
    unlockAudio();
    if (waveBrowserState.auditionTimer) {
        clearTimeout(waveBrowserState.auditionTimer);
        waveBrowserState.auditionTimer = 0;
    }
    const v = getWaveTargetVoice();
    const entry = getWaveCatalogEntry(id);
    const cached = wavePreviewCache.get(id);
    const isOneShot = !!((cached && cached.oneShot) || (entry && entry.one_shot)) && !(cached && cached.loopEnabled);
    const cmd = `${v} w ${id} l1`;
    if (sendSkredCommand(cmd)) centerSpan.innerText = cmd;
    waveBrowserState.auditioningVoice = v;
    updateWaveAuditionButton();
    if (isOneShot && cached && cached.size > 0) {
        const sr = (workletAudioContext && workletAudioContext.sampleRate) || 48000;
        const durMs = Math.max(180, Math.round((cached.size / sr) * 1000) + 120);
        waveBrowserState.auditionTimer = setTimeout(() => {
            waveBrowserState.auditionTimer = 0;
            if (waveBrowserState.auditioningVoice === v) {
                waveBrowserState.auditioningVoice = null;
                updateWaveAuditionButton();
            }
        }, durMs);
    }
}

function auditionWaveCue(id, cueIdx) {
    unlockAudio();
    if (waveBrowserState.auditionTimer) {
        clearTimeout(waveBrowserState.auditionTimer);
        waveBrowserState.auditionTimer = 0;
    }
    const v = getWaveTargetVoice();
    const cmd = `${v} w ${id} vc ${cueIdx} l1`;
    if (sendSkredCommand(cmd)) centerSpan.innerText = cmd;
    waveBrowserState.auditioningVoice = v;
    updateWaveAuditionButton();
    const cached = wavePreviewCache.get(id);
    const isLooped = !!(cached && cached.loopEnabled);
    if (!isLooped && cached && cached.size > 0 && Array.isArray(cached.cues) && cached.cues[cueIdx]) {
        const c = cached.cues[cueIdx];
        const sr = (workletAudioContext && workletAudioContext.sampleRate) || 48000;
        const span = (c.end > c.start) ? (c.end - c.start) : Math.max(1, cached.size - c.start);
        const durMs = Math.max(180, Math.round((span / sr) * 1000) + 120);
        waveBrowserState.auditionTimer = setTimeout(() => {
            waveBrowserState.auditionTimer = 0;
            if (waveBrowserState.auditioningVoice === v) {
                waveBrowserState.auditioningVoice = null;
                updateWaveAuditionButton();
            }
        }, durMs);
    }
}

function renderWaveBrowserCats() {
    const el = document.getElementById('scope-waves-cats');
    if (!el) return;
    el.innerHTML = '';
    WAVE_BROWSER_CATS.forEach(c => {
        const btn = document.createElement('button');
        btn.type = 'button';
        btn.className = 'wave-cat-btn' + (waveBrowserState.category === c.key ? ' active' : '');
        btn.textContent = c.key === 'User' && waveBrowserState.userWaves.length
            ? `User (${waveBrowserState.userWaves.length})`
            : c.label;
        btn.addEventListener('click', (e) => {
            e.stopPropagation();
            waveBrowserState.category = c.key;
            if (c.key === 'User') requestWaveUserList();
            renderWaveBrowserCats();
            renderWaveBrowserGrid();
        });
        el.appendChild(btn);
    });
}

function renderWaveBrowserGrid() {
    const grid = document.getElementById('scope-waves-grid');
    if (!grid) return;
    const list = getFilteredWaveCatalog();
    grid.innerHTML = '';
    if (!list.length) {
        const empty = document.createElement('div');
        empty.style.cssText = 'grid-column:1/-1;font-size:10px;color:var(--color-dim);padding:12px 6px;text-align:center;';
        empty.textContent = waveBrowserState.category === 'User'
            ? 'No user waves loaded yet (click + Load, drop .wav/.mp3/.flac here, or run [file.wav] wave/load 300).'
            : 'No waveforms in this category.';
        grid.appendChild(empty);
        return;
    }
    list.forEach(w => {
        const btn = document.createElement('button');
        btn.type = 'button';
        btn.className = 'wave-chip' + (w.id === waveBrowserState.selectedId ? ' active' : '');
        btn.dataset.waveId = String(w.id);
        btn.title = `#${w.id} ${w.name} (${w.type})`;
        btn.innerHTML = `<span class="wave-chip-id">${w.id}</span><span class="wave-chip-name"></span>`;
        btn.querySelector('.wave-chip-name').textContent = w.name;
        btn.addEventListener('click', (e) => {
            e.stopPropagation();
            selectWaveInBrowser(w.id, { apply: true, audition: e.shiftKey });
        });
        btn.addEventListener('dblclick', (e) => {
            e.stopPropagation();
            auditionWave(w.id);
        });
        grid.appendChild(btn);
    });
}

function stopWaveAudioInMonitor() {
    if (!waveBrowserState.monitoringVoice) return;
    const v = waveBrowserState.monitoringVoice;
    waveBrowserState.monitoringVoice = null;
    if (running || workletReady) {
        const cmd = `${v} l0`;
        if (sendSkredCommand(cmd)) centerSpan.innerText = cmd;
    }
    updateWaveAudioInUi();
}

async function toggleWaveAudioInMonitor() {
    if (waveBrowserState.monitoringVoice) {
        stopWaveAudioInMonitor();
        return;
    }
    if (!activeAudioInStream) {
        const ok = await selectAudioInput(activeAudioInIdx >= 0 ? String(activeAudioInIdx) : '0');
        if (!ok || !activeAudioInStream) return;
    }
    unlockAudio();
    if (!ensureBooted()) return;
    if (workletAudioContext && workletAudioContext.state === 'suspended') {
        try { await workletAudioContext.resume(); } catch (_) {}
    }
    const v = getWaveTargetVoice();
    const cmd = `${v} w7 l1`;
    if (sendSkredCommand(cmd)) {
        waveBrowserState.monitoringVoice = v;
        centerSpan.innerText = cmd;
    }
    updateWaveAudioInUi();
}

function updateWaveRecTargetLabels() {
    const srcSel = document.getElementById('wave-rec-src');
    if (srcSel) {
        const voiceOpt = srcSel.querySelector('option[value="1"]');
        if (voiceOpt) voiceOpt.textContent = `Voice (${getWaveTargetVoice()})`;
    }
    if (!waveRecState.recording) {
        const st = document.getElementById('wave-rec-status');
        if (st && (!st.textContent || st.textContent.startsWith('\u2192 w'))) {
            st.textContent = `\u2192 w${nextFreeUserWaveSlot(300)}`;
        }
    }
    updateWaveAudioInUi();
}

function setWaveRecUiRecording(isRec, statusText) {
    const toggleBtn = document.getElementById('wave-rec-toggle-btn');
    const goBtn = document.getElementById('wave-rec-go-btn');
    const progWrap = document.getElementById('wave-rec-prog-wrap');
    const progBar = document.getElementById('wave-rec-prog-bar');
    const st = document.getElementById('wave-rec-status');
    if (toggleBtn) toggleBtn.classList.toggle('is-recording', isRec);
    if (goBtn) {
        goBtn.classList.toggle('is-recording', isRec);
        goBtn.textContent = isRec ? '\u25A0 Cancel' : '\u25CF Capture';
    }
    if (progWrap) progWrap.classList.toggle('is-active', isRec);
    if (progBar && !isRec) progBar.style.width = '0%';
    if (st && statusText !== undefined) st.textContent = statusText;
}

function cancelWaveLiveRecording(silent) {
    if (waveRecState.timerId) {
        clearTimeout(waveRecState.timerId);
        waveRecState.timerId = 0;
    }
    if (waveRecState.rafId) {
        cancelAnimationFrame(waveRecState.rafId);
        waveRecState.rafId = 0;
    }
    const wasRec = waveRecState.recording;
    waveRecState.recording = false;
    setWaveRecUiRecording(false, silent ? `\u2192 w${nextFreeUserWaveSlot(300)}` : (wasRec ? 'Cancelled' : `\u2192 w${nextFreeUserWaveSlot(300)}`));
}

async function startWaveLiveRecording() {
    if (waveRecState.recording) {
        cancelWaveLiveRecording(false);
        return;
    }
    const srcSel = document.getElementById('wave-rec-src');
    const durSel = document.getElementById('wave-rec-dur');
    const modeSel = document.getElementById('wave-rec-mode');
    const trimCb = document.getElementById('wave-rec-trim');
    const src = srcSel ? parseInt(srcSel.value, 10) : 3;
    const dur = durSel ? parseFloat(durSel.value) : 2;
    const mode = modeSel ? parseInt(modeSel.value, 10) : 1;
    const doTrim = !!(trimCb && trimCb.checked);

    if (src === 3 && !activeAudioInStream) {
        setWaveRecUiRecording(false, 'Enabling input...');
        const ok = await selectAudioInput(activeAudioInIdx >= 0 ? String(activeAudioInIdx) : '0');
        if (!ok || !activeAudioInStream) {
            setWaveRecUiRecording(false, 'Audio input required');
            return;
        }
    }

    unlockAudio();
    if (!ensureBooted()) {
        setWaveRecUiRecording(false, 'Audio engine not ready');
        return;
    }
    if (workletAudioContext && workletAudioContext.state === 'suspended') {
        try { await workletAudioContext.resume(); } catch (_) {}
    }

    const slot = nextFreeUserWaveSlot(300);
    let recCmd;
    if (src === 1) {
        const vNum = parseInt(getWaveTargetVoice().replace(/^v/i, ''), 10) || 0;
        recCmd = `<r ${dur},1,${vNum}`;
    } else {
        recCmd = `<r ${dur},${src}`;
    }

    if (!sendSkredCommand(recCmd)) {
        setWaveRecUiRecording(false, 'Capture failed');
        return;
    }
    centerSpan.innerText = recCmd;

    waveRecState.recording = true;
    waveRecState.startMs = performance.now();
    waveRecState.durationMs = dur * 1000;
    waveRecState.targetSlot = slot;
    setWaveRecUiRecording(true, `Rec 0.0s / ${dur}s \u2192 w${slot}`);

    const tickProgress = () => {
        if (!waveRecState.recording) return;
        const elapsed = performance.now() - waveRecState.startMs;
        const pct = Math.min(100, (elapsed / Math.max(1, waveRecState.durationMs)) * 100);
        const progBar = document.getElementById('wave-rec-prog-bar');
        const st = document.getElementById('wave-rec-status');
        if (progBar) progBar.style.width = `${pct.toFixed(1)}%`;
        if (st) {
            const sec = Math.min(dur, elapsed / 1000).toFixed(1);
            st.textContent = `Rec ${sec}s / ${dur}s \u2192 w${slot}`;
        }
        if (pct < 100) {
            waveRecState.rafId = requestAnimationFrame(tickProgress);
        }
    };
    waveRecState.rafId = requestAnimationFrame(tickProgress);

    // Wait recording duration + 180ms safety margin for AudioWorklet completion
    waveRecState.timerId = setTimeout(() => {
        waveRecState.timerId = 0;
        if (waveRecState.rafId) {
            cancelAnimationFrame(waveRecState.rafId);
            waveRecState.rafId = 0;
        }
        if (!waveRecState.recording) return;
        waveRecState.recording = false;

        const saveCmd = doTrim
            ? `w<>\nw!\n/r ${slot},${mode}`
            : `/r ${slot},${mode}`;
        sendSkredCommand(saveCmd);
        wavePreviewCache.delete(slot);

        const srcNames = ['dry', getWaveTargetVoice(), 'master', 'input'];
        const label = `rec-${srcNames[src] || 'live'}-${slot}`;
        if (!waveBrowserState.userWaves.some(u => u.id === slot)) {
            waveBrowserState.userWaves.push({ id: slot, size: 1, name: label, source: 'ram', oneShot: mode === 1 });
        }
        printToTerminal(`Captured ${dur}s (${srcNames[src] || src}) -> wave ${slot}${doTrim ? ' (auto-trimmed)' : ''}.`, 'system');
        centerSpan.innerText = `/r ${slot},${mode}`;

        setWaveRecUiRecording(false, `Saved w${slot}`);
        waveBrowserState.category = 'User';
        waveBrowserState.selectedId = slot;
        renderWaveBrowserCats();
        renderWaveBrowserGrid();
        setTimeout(() => {
            wavePreviewCache.delete(slot);
            requestWaveUserList();
            requestWavePreview(slot, true);
        }, 200);
    }, Math.round(dur * 1000) + 180);
}

function refreshWaveBrowserView(forceUserRefresh) {
    renderWaveBrowserCats();
    renderWaveBrowserGrid();
    if (forceUserRefresh || waveBrowserState.category === 'User') {
        requestWaveUserList();
    }
    if (audioDevices.inputs.length === 0 && navigator.mediaDevices && navigator.mediaDevices.enumerateDevices) {
        refreshAudioDevices(true);
    } else {
        updateWaveAudioInUi();
    }
    updateWaveRecTargetLabels();
    requestWavePreview(waveBrowserState.selectedId, false);
}

