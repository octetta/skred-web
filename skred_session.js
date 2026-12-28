function ensureFsParentDirs(fs, path) {
    if (!fs || !fs.mkdir || !path || !path.includes('/')) return;
    const clean = path.replace(/^\/+/, '');
    const parts = clean.split('/');
    parts.pop();
    let cur = '';
    for (const part of parts) {
        if (!part) continue;
        cur += '/' + part;
        try { fs.mkdir(cur); } catch (e) {}
    }
}

function writeVirtualFile(name, bytes, followUpCmd) {
    if (typeof recordAttachedFile === "function") {
        const lower = String(name || '').toLowerCase();
        const type = /\.(wav|mp3|flac|ogg|aif|aiff)$/.test(lower) ? 'wav' : (lower.endsWith('.zip') ? 'zip' : 'file');
        recordAttachedFile(name, bytes ? bytes.length : 0, type);
    }
    const fs = window.FS || (typeof Module !== "undefined" ? Module.FS : null);
    if (fs && fs.writeFile) {
        try {
            ensureFsParentDirs(fs, name);
            fs.writeFile(name, bytes);
        } catch (e) {}
    }
    if ((useWorklet || workletReady || (!workletFailed && workletNode)) && workletNode) {
        const msg = { type: "file", path: name, data: bytes };
        if (followUpCmd) msg.cmd = followUpCmd;
        workletNode.port.postMessage(msg);
        return true;
    }
    return false;
}

async function pasteToVirtualFile(targetName = 'paste.sk') {
    if (!ensureBooted()) return;

    let text = null;
    if (navigator.clipboard && navigator.clipboard.readText) {
        try {
            text = await navigator.clipboard.readText();
        } catch (err) {
            console.warn("Clipboard readText failed, falling back to prompt:", err);
        }
    }

    if (text === null || text === undefined) {
        text = window.prompt(`Paste Skode code for ${targetName}:`);
    }

    if (text === null) {
        return;
    }

    if (!text || text.trim().length === 0) {
        printToTerminal("Clipboard / input is empty.", "error");
        return;
    }

    try {
        const bytes = new TextEncoder().encode(text);
        writeVirtualFile(targetName, bytes);
        const lineCount = text.split(/\r?\n/).length;
        printToTerminal(`Pasted ${bytes.length} bytes (${lineCount} lines) into [${targetName}] (run with [${targetName}] /ls)`, "system");
        if (typeof centerSpan !== "undefined" && centerSpan) {
            centerSpan.innerText = `[${targetName}]`;
        }
    } catch (err) {
        console.error(`Failed to write ${targetName}:`, err);
        printToTerminal(`Error writing ${targetName}: ${err.message || err}`, "error");
    }
}

function generateClipCode() {
    const chars = "abcdefghjkmnpqrstuvwxyz23456789";
    let code = "";
    for (let i = 0; i < 4; i++) {
        code += chars[Math.floor(Math.random() * chars.length)];
    }
    return code;
}

async function shareSnippetViaClipboard(codeText, requestedCode) {
    const text = (codeText || "").trim();
    if (!text) {
        printToTerminal("Error: nothing to share. Usage: [code] /share or /share <code>", "error");
        return null;
    }
    const code = (requestedCode ? String(requestedCode).trim() : "") || generateClipCode();
    try {
        const resp = await fetch(`https://ntfy.sh/sk-${encodeURIComponent(code)}`, {
            method: 'POST',
            body: text
        });
        if (!resp.ok) {
            printToTerminal(`Warning: clipboard server returned ${resp.status}`, "error");
        }
    } catch (e) {
        console.warn("Share to ntfy failed:", e);
    }

    try {
        if (typeof Module !== "undefined" && Module.ccall) {
            Module.ccall('skred_command', null, ['string'], [`[${text}] ${code} /share`]);
        }
    } catch (e) {}

    const shareUrl = `${window.location.origin}${window.location.pathname}?c=${code}`;
    printToTerminal("====================================================", "system");
    printToTerminal(`Published to public clipboard! Code: ${code}`, "system");
    printToTerminal(`Load in CLI/GUI with: [${code}] /load`, "system");
    printToTerminal(`Share URL: ${shareUrl}`, "system");
    printToTerminal("====================================================", "system");

    if (navigator.clipboard && navigator.clipboard.writeText) {
        navigator.clipboard.writeText(shareUrl).then(() => {
            printToTerminal(`(Copied share URL to system clipboard)`, "info");
        }).catch(() => {});
    }
    return code;
}

async function loadSnippetFromClipboard(code) {
    const c = (code || "").trim();
    if (!c) {
        printToTerminal("Error: code missing. Usage: /load <code> or [<code>] /load", "error");
        return null;
    }
    printToTerminal(`Fetching clipboard [${c}]...`, "system");
    try {
        const resp = await fetch(`https://ntfy.sh/sk-${encodeURIComponent(c)}/raw?poll=1`);
        if (!resp.ok) {
            printToTerminal(`Clipboard [${c}] not found or expired (${resp.status})`, "error");
            return null;
        }
        let text = await resp.text();
        text = text.replace(/[\r\n\s]+$/, '');
        if (!text || text.startsWith("{\"code\":") || text.startsWith("<!DOCTYPE") || text.startsWith("<html")) {
            printToTerminal(`Clipboard [${c}] is empty or unavailable.`, "error");
            return null;
        }
        printToTerminal(`Loaded from clipboard [${c}]: ${text}`, "info");
        ensureBooted();
        sendSkredCommand(text);
        return text;
    } catch (err) {
        printToTerminal(`Error loading clipboard [${c}]: ${err.message || err}`, "error");
        return null;
    }
}

function resolveSkredUrlSpec(spec) {
    if (!spec) return null;
    const raw = spec.trim();
    if (!raw) return null;

    // GitHub shorthand: gh:demos/foo.sk or gh:owner/repo@branch/path/to/file.zip
    if (raw.startsWith('gh:')) {
        const rest = raw.slice(3).replace(/^\/+/, '');
        const atMatch = rest.match(/^([^/@]+\/[^/@]+)@([^/]+)\/(.+)$/);
        if (atMatch) {
            return `https://raw.githubusercontent.com/${atMatch[1]}/${atMatch[2]}/${atMatch[3]}`;
        }
        return `https://raw.githubusercontent.com/octetta/sk3/main/${rest}`;
    }

    // Demo shorthand: demo:v6_recipes_showcase.sk or bare demos/...
    if (raw.startsWith('demo:')) {
        const file = raw.slice(5).replace(/^\/+/, '');
        if (/\.skb(\?|$)/i.test(file)) return `demos/${file}`;
        return `https://raw.githubusercontent.com/octetta/sk3/main/demos/${file}`;
    }
    if (raw.startsWith('demos/')) {
        return `https://raw.githubusercontent.com/octetta/sk3/main/${raw}`;
    }

    return raw;
}

let _pendingAudioUnlockFn = null;

function showAudioUnlockBanner(msg, onUnlock) {
    const banner = document.getElementById('audio-unlock-banner');
    const msgEl = document.getElementById('audio-unlock-msg');
    const poBanner = document.getElementById('play-only-unlock-banner');
    const poMsgEl = document.getElementById('play-only-unlock-msg');
    const playBtnEl = document.getElementById('seq-play-btn');
    const posPrimaryEl = document.getElementById('seq-pos-primary');
    const runUnlock = (e) => {
        if (e) e.stopPropagation();
        _pendingAudioUnlockFn = null;
        if (banner) banner.classList.remove('visible');
        if (poBanner) poBanner.classList.remove('visible');
        if (playBtnEl) playBtnEl.classList.remove('is-ready');
        if ('audioSession' in navigator) {
            try { navigator.audioSession.type = 'playback'; } catch (_) {}
        }
        if (workletAudioContext && (workletAudioContext.state === 'suspended' || workletAudioContext.state === 'interrupted')) {
            try { workletAudioContext.resume(); } catch (_) {}
        }
        if (typeof ensureBooted === 'function') ensureBooted();
        if (typeof unlockAudio === 'function') unlockAudio();
        if (typeof onUnlock === 'function') onUnlock();
    };
    _pendingAudioUnlockFn = runUnlock;
    if (banner && msgEl) {
        msgEl.textContent = msg || 'Tap to start browser audio';
        banner.classList.add('visible');
        banner.onclick = runUnlock;
    }
    if (poBanner && poMsgEl) {
        poMsgEl.textContent = msg || 'Tap to start audio & play';
        poBanner.classList.add('visible');
        poBanner.onclick = runUnlock;
    }
    if (playBtnEl) playBtnEl.classList.add('is-ready');
    if (typeof playOnlyMode !== 'undefined' && playOnlyMode && posPrimaryEl && posPrimaryEl.textContent === 'Stopped') {
        posPrimaryEl.textContent = 'Ready \u2014 tap \u25B6 to play';
    }
}

const pendingWorkletReads = new Map();
let nextWorkletReadId = 1;

function resolvePendingWorkletRead(msg) {
    const entry = pendingWorkletReads.get(msg.reqId);
    if (!entry) return;
    pendingWorkletReads.delete(msg.reqId);
    clearTimeout(entry.timer);
    if (msg.data) entry.resolve(new Uint8Array(msg.data));
    else entry.reject(new Error(msg.error || `Failed to read ${msg.path}`));
}

function readVirtualFileAsync(filePath) {
    if ((useWorklet || workletReady) && !workletFailed && workletNode && (!workletAudioContext || workletAudioContext.state !== "closed")) {
        return new Promise((resolve, reject) => {
            const reqId = nextWorkletReadId++;
            const timer = setTimeout(() => {
                pendingWorkletReads.delete(reqId);
                reject(new Error(`Timeout reading ${filePath} from audio worklet`));
            }, 12000);
            pendingWorkletReads.set(reqId, { resolve, reject, timer });
            workletNode.port.postMessage({ type: "read_file", reqId, path: filePath });
        });
    }
    const fs = window.FS || (typeof Module !== "undefined" ? Module.FS : null);
    if (!fs || !fs.readFile) return Promise.reject(new Error("Virtual FS unavailable"));
    const cleanPath = filePath.startsWith("/") ? filePath : "/" + filePath;
    return Promise.resolve(new Uint8Array(fs.readFile(cleanPath, { encoding: "binary" })));
}

function calcZipCrc32(bytes) {
    let crc = 0xFFFFFFFF;
    for (let i = 0; i < bytes.length; i++) {
        crc ^= bytes[i];
        for (let j = 0; j < 8; j++) {
            crc = (crc >>> 1) ^ (crc & 1 ? 0xEDB88320 : 0);
        }
    }
    return (crc ^ 0xFFFFFFFF) >>> 0;
}

function findZipEocd(bytes) {
    if (!bytes || bytes.length < 22) return -1;
    const minOff = Math.max(0, bytes.length - 65557);
    for (let i = bytes.length - 22; i >= minOff; i--) {
        if (bytes[i] === 0x50 && bytes[i + 1] === 0x4B && bytes[i + 2] === 0x05 && bytes[i + 3] === 0x06) {
            return i;
        }
    }
    return -1;
}

function appendStoredFileToZip(zipBytes, entryName, content) {
    const eocd = findZipEocd(zipBytes);
    if (eocd < 0) return zipBytes;
    const view = new DataView(zipBytes.buffer, zipBytes.byteOffset, zipBytes.byteLength);
    const totalEntries = view.getUint16(eocd + 10, true);
    const cdSize = view.getUint32(eocd + 12, true);
    const cdOffset = view.getUint32(eocd + 16, true);
    const commentLen = view.getUint16(eocd + 20, true);
    if (cdOffset + cdSize > eocd) return zipBytes;

    const enc = new TextEncoder();
    const nameBytes = enc.encode(entryName);
    const dataBytes = (content instanceof Uint8Array) ? content : enc.encode(String(content));
    const crc = calcZipCrc32(dataBytes);
    const size = dataBytes.length;

    const localHdr = new Uint8Array(30 + nameBytes.length);
    const lv = new DataView(localHdr.buffer);
    lv.setUint32(0, 0x04034b50, true);
    lv.setUint16(4, 20, true);
    lv.setUint32(14, crc, true);
    lv.setUint32(18, size, true);
    lv.setUint32(22, size, true);
    lv.setUint16(26, nameBytes.length, true);
    localHdr.set(nameBytes, 30);

    const cdEntry = new Uint8Array(46 + nameBytes.length);
    const cv = new DataView(cdEntry.buffer);
    cv.setUint32(0, 0x02014b50, true);
    cv.setUint16(4, 20, true);
    cv.setUint16(6, 20, true);
    cv.setUint32(16, crc, true);
    cv.setUint32(20, size, true);
    cv.setUint32(24, size, true);
    cv.setUint16(28, nameBytes.length, true);
    cv.setUint32(42, cdOffset, true);
    cdEntry.set(nameBytes, 46);

    const localBlockLen = localHdr.length + dataBytes.length;
    const newEocd = new Uint8Array(22 + commentLen);
    newEocd.set(zipBytes.subarray(eocd, eocd + 22 + commentLen), 0);
    const ev = new DataView(newEocd.buffer);
    ev.setUint16(8, totalEntries + 1, true);
    ev.setUint16(10, totalEntries + 1, true);
    ev.setUint32(12, cdSize + cdEntry.length, true);
    ev.setUint32(16, cdOffset + localBlockLen, true);

    const out = new Uint8Array(cdOffset + localBlockLen + cdSize + cdEntry.length + newEocd.length);
    let pos = 0;
    out.set(zipBytes.subarray(0, cdOffset), pos); pos += cdOffset;
    out.set(localHdr, pos); pos += localHdr.length;
    out.set(dataBytes, pos); pos += dataBytes.length;
    out.set(zipBytes.subarray(cdOffset, cdOffset + cdSize), pos); pos += cdSize;
    out.set(cdEntry, pos); pos += cdEntry.length;
    out.set(newEocd, pos);
    return out;
}

async function readZipEntryText(zipBytes, targetName) {
    const eocd = findZipEocd(zipBytes);
    if (eocd < 0) return null;
    const view = new DataView(zipBytes.buffer, zipBytes.byteOffset, zipBytes.byteLength);
    const totalEntries = view.getUint16(eocd + 10, true);
    const cdSize = view.getUint32(eocd + 12, true);
    const cdOffset = view.getUint32(eocd + 16, true);
    if (cdOffset + cdSize > eocd) return null;
    const dec = new TextDecoder();
    let p = cdOffset;
    for (let i = 0; i < totalEntries && p + 46 <= cdOffset + cdSize; i++) {
        if (view.getUint32(p, true) !== 0x02014b50) break;
        const method = view.getUint16(p + 10, true);
        const compSize = view.getUint32(p + 20, true);
        const nameLen = view.getUint16(p + 28, true);
        const extraLen = view.getUint16(p + 30, true);
        const cmtLen = view.getUint16(p + 32, true);
        const localOff = view.getUint32(p + 42, true);
        const name = dec.decode(zipBytes.subarray(p + 46, p + 46 + nameLen));
        p += 46 + nameLen + extraLen + cmtLen;
        if (name !== targetName) continue;
        if (localOff + 30 > zipBytes.length || view.getUint32(localOff, true) !== 0x04034b50) return null;
        const lNameLen = view.getUint16(localOff + 26, true);
        const lExtraLen = view.getUint16(localOff + 28, true);
        const dataStart = localOff + 30 + lNameLen + lExtraLen;
        const payload = zipBytes.subarray(dataStart, dataStart + compSize);
        if (method === 0) return dec.decode(payload);
        if (method === 8 && typeof DecompressionStream !== 'undefined') {
            const ds = new DecompressionStream('deflate-raw');
            const writer = ds.writable.getWriter();
            writer.write(payload);
            writer.close();
            const buf = await new Response(ds.readable).arrayBuffer();
            return dec.decode(new Uint8Array(buf));
        }
        return null;
    }
    return null;
}

const SKRED_UI_LAYOUT_PANEL_IDS = [
    'racks-panel', 'seq-panel', 'step-editor-panel', 'scene-editor-panel',
    'seq-export-panel', 'scope-panel', 'waves-panel', 'help-panel', 'log-panel',
    'slider-bar', 'attached-files-tray', 'repl-pane', 'editor-pane'
];

function collectSkredWebUiState() {
    const panels = {};
    for (const id of SKRED_UI_LAYOUT_PANEL_IDS) {
        const el = document.getElementById(id);
        if (!el) continue;
        const hidden = id === 'repl-pane'
            ? el.classList.contains('repl-hidden')
            : (id === 'editor-pane' ? !el.classList.contains('editor-open') : el.classList.contains('hidden'));
        const rec = { hidden };
        for (const prop of ['left', 'top', 'right', 'bottom', 'width', 'height', 'zIndex']) {
            if (el.style[prop]) rec[prop] = el.style[prop];
        }
        panels[id] = rec;
    }
    const replPane = document.getElementById('repl-pane');
    const edPane = document.getElementById('editor-pane');
    const trayEl = document.getElementById('attached-files-tray');
    const logPanel = document.getElementById('log-panel');
    const ctrl = (typeof ctrlState !== 'undefined') ? {
        tab: ctrlState.tab,
        multiMode: !!ctrlState.multiMode,
        visibleTabs: Array.isArray(ctrlState.visibleTabs) ? [...ctrlState.visibleTabs] : [],
        popped: ctrlState.poppedTabs instanceof Map
            ? Array.from(ctrlState.poppedTabs.entries()).map(([tab, win]) => ({
                tab,
                left: win.style.left || '',
                top: win.style.top || '',
                width: win.style.width || '',
                height: win.style.height || '',
                zIndex: win.style.zIndex || ''
            }))
            : []
    } : null;
    return {
        version: 1,
        panels,
        replFloating: !!(replPane && replPane.classList.contains('repl-floating')),
        editorFloating: !!(edPane && edPane.classList.contains('editor-floating')),
        trayFloating: !!(trayEl && trayEl.classList.contains('tray-floating')),
        logHeight: logPanel ? Math.round(logPanel.getBoundingClientRect().height) : null,
        logEcho: (typeof logPanelState !== 'undefined') ? !!logPanelState.echoToRepl : false,
        ctrl,
        voiceInspector: (typeof voiceInspectorState !== 'undefined') ? {
            voice: voiceInspectorState.voice,
            envTarget: voiceInspectorState.envTarget,
            lfoTarget: voiceInspectorState.lfoTarget
        } : null,
        seqPopped: (typeof seqPoppedSections !== 'undefined' && seqPoppedSections instanceof Map)
            ? Array.from(seqPoppedSections.entries()).map(([which, win]) => ({
                which,
                left: win.style.left || '',
                top: win.style.top || '',
                width: win.style.width || '',
                height: win.style.height || '',
                zIndex: win.style.zIndex || ''
            }))
            : []
    };
}

function applySkredWebUiState(ui) {
    if (!ui || typeof ui !== 'object') return;
    if (typeof dockAllCtrlPopouts === 'function') dockAllCtrlPopouts();
    if (typeof dockAllSeqPopouts === 'function') dockAllSeqPopouts();

    const replPane = document.getElementById('repl-pane');
    const replFloatBtn = document.getElementById('repl-float-btn');
    if (replPane && typeof ui.replFloating === 'boolean') {
        replPane.classList.toggle('repl-floating', ui.replFloating);
        if (replFloatBtn) replFloatBtn.textContent = ui.replFloating ? 'DOCK' : 'FLOAT';
        try { localStorage.setItem('skred_repl_floating', ui.replFloating ? '1' : '0'); } catch (_) {}
    }
    const edPane = document.getElementById('editor-pane');
    const edFloatBtn = document.getElementById('editor-float-btn');
    if (edPane && typeof ui.editorFloating === 'boolean') {
        edPane.classList.toggle('editor-floating', ui.editorFloating);
        if (edFloatBtn) edFloatBtn.textContent = ui.editorFloating ? 'DOCK' : 'FLOAT';
    }
    const trayEl = document.getElementById('attached-files-tray');
    const trayFloatBtn = document.getElementById('tray-float-btn');
    if (trayEl && typeof ui.trayFloating === 'boolean') {
        trayEl.classList.toggle('tray-floating', ui.trayFloating);
        if (trayFloatBtn) trayFloatBtn.textContent = ui.trayFloating ? 'DOCK' : 'FLOAT';
    }

    if (ui.panels && typeof ui.panels === 'object') {
        for (const id of SKRED_UI_LAYOUT_PANEL_IDS) {
            const el = document.getElementById(id);
            const rec = ui.panels[id];
            if (!el || !rec) continue;
            if (id === 'repl-pane') {
                el.classList.toggle('repl-hidden', !!rec.hidden);
            } else if (id === 'editor-pane') {
                el.classList.toggle('editor-open', !rec.hidden);
                try { localStorage.setItem('skred_editor_open', rec.hidden ? '0' : '1'); } catch (_) {}
            } else {
                el.classList.toggle('hidden', !!rec.hidden);
            }
            for (const prop of ['left', 'top', 'right', 'bottom', 'width', 'height', 'zIndex']) {
                el.style[prop] = rec[prop] || '';
            }
        }
    }

    if (typeof ui.logHeight === 'number' && ui.logHeight > 40) {
        const logPanel = document.getElementById('log-panel');
        if (logPanel) logPanel.style.height = `${ui.logHeight}px`;
        try { localStorage.setItem('skred_log_height', String(Math.round(ui.logHeight))); } catch (_) {}
    }
    if (typeof ui.logEcho === 'boolean' && typeof logPanelState !== 'undefined') {
        logPanelState.echoToRepl = ui.logEcho;
        const echoChk = document.getElementById('log-echo-repl-chk');
        if (echoChk) echoChk.checked = ui.logEcho;
        try { localStorage.setItem('skred_log_echo', ui.logEcho ? '1' : '0'); } catch (_) {}
    }
    if (ui.voiceInspector && typeof voiceInspectorState !== 'undefined') {
        if (typeof ui.voiceInspector.voice === 'number') voiceInspectorState.voice = ui.voiceInspector.voice;
        if (typeof ui.voiceInspector.envTarget === 'number') voiceInspectorState.envTarget = ui.voiceInspector.envTarget;
        if (typeof ui.voiceInspector.lfoTarget === 'number') voiceInspectorState.lfoTarget = ui.voiceInspector.lfoTarget;
    }
    if (ui.ctrl && typeof ctrlState !== 'undefined') {
        if (typeof ui.ctrl.multiMode === 'boolean') ctrlState.multiMode = ui.ctrl.multiMode;
        if (Array.isArray(ui.ctrl.visibleTabs) && ui.ctrl.visibleTabs.length) {
            ctrlState.visibleTabs = ui.ctrl.visibleTabs.slice();
        }
        if (ui.ctrl.tab) ctrlState.tab = ui.ctrl.tab;
        if (typeof renderCtrlPanel === 'function') renderCtrlPanel();
        if (Array.isArray(ui.ctrl.popped) && typeof popoutCtrlTab === 'function') {
            for (const p of ui.ctrl.popped) {
                popoutCtrlTab(p.tab);
                const win = ctrlState.poppedTabs.get(p.tab);
                if (win) {
                    if (p.left) win.style.left = p.left;
                    if (p.top) win.style.top = p.top;
                    if (p.width) win.style.width = p.width;
                    if (p.height) win.style.height = p.height;
                    if (p.zIndex) win.style.zIndex = p.zIndex;
                }
            }
        }
    }
    if (Array.isArray(ui.seqPopped) && typeof popoutSeqSection === 'function') {
        for (const sp of ui.seqPopped) {
            popoutSeqSection(sp.which);
            const win = seqPoppedSections.get(sp.which);
            if (win) {
                if (sp.left) win.style.left = sp.left;
                if (sp.top) win.style.top = sp.top;
                if (sp.width) win.style.width = sp.width;
                if (sp.height) win.style.height = sp.height;
                if (sp.zIndex) win.style.zIndex = sp.zIndex;
            }
        }
    }
    if (typeof syncWorkspaceDockClasses === 'function') syncWorkspaceDockClasses();
}

async function tryRestoreUiLayoutFromZip(bytes) {
    try {
        const raw = await readZipEntryText(bytes, 'skred-web-ui.json');
        if (!raw) return false;
        const parsed = JSON.parse(raw);
        applySkredWebUiState(parsed);
        return true;
    } catch (_) {
        return false;
    }
}

function zipContainsMainSk(bytes) {
    // Check for ASCII 'main.sk' in ZIP local headers / central directory
    const needle = [109, 97, 105, 110, 46, 115, 107]; // "main.sk"
    outer: for (let i = 0; i <= bytes.length - needle.length; i++) {
        for (let j = 0; j < needle.length; j++) {
            if (bytes[i + j] !== needle[j]) continue outer;
        }
        return true;
    }
    return false;
}

async function saveSetupZipViaGS(customName) {
    if (!ensureBooted()) {
        printToTerminal("Start audio engine first before saving setup.", "error");
        return false;
    }
    let name = (customName || "").trim();
    if (!name) {
        const entered = prompt("Save setup archive filename (.zip):", "skred-setup.zip");
        if (!entered) return false;
        name = entered.trim();
    }
    if (!name.toLowerCase().endsWith(".zip")) name += ".zip";

    if (workletAudioContext && workletAudioContext.state === "suspended") {
        try { await workletAudioContext.resume(); } catch (_) {}
    }
    if (typeof syncBoundPadsToEngine === 'function') syncBoundPadsToEngine();
    sendSkredCommand(`[${name}] GS>`);
    // Wait briefly for worklet command queue to write the archive
    await new Promise(r => setTimeout(r, 260));
    try {
        let bytes = await readVirtualFileAsync(name);
        if (!bytes || bytes.length === 0) throw new Error("Empty session archive");
        try {
            const uiJson = JSON.stringify(collectSkredWebUiState(), null, 2);
            bytes = appendStoredFileToZip(bytes, 'skred-web-ui.json', uiJson);
        } catch (_) {}
        const blob = new Blob([bytes], { type: "application/zip" });
        const url = URL.createObjectURL(blob);
        const a = document.createElement("a");
        a.href = url;
        a.download = name;
        document.body.appendChild(a);
        a.click();
        a.remove();
        URL.revokeObjectURL(url);
        skredHasUnsavedState = false;
        printToTerminal(`Saved setup via GS> and downloaded [${name}] (${bytes.length} bytes).`, "system");
        if (typeof centerSpan !== "undefined" && centerSpan) centerSpan.innerText = `[${name}]`;
        return true;
    } catch (err) {
        printToTerminal(`Failed to export [${name}]: ${err.message || err}`, "error");
        return false;
    }
}

let playOnlyMode = false;
let playOnlySongTitle = '';
let playOnlyHasPlayMacro = false;

function extractSkInstruments(text) {
    const out = [];
    const seen = new Set();
    for (const raw of String(text || '').split(/\r?\n/)) {
        const line = raw.trim();
        if (!line || line.startsWith('#')) continue;
        const m = line.match(/^v(\d+)\b.*\[([^\]]+)\]\s*vt\b/);
        if (m) {
            const v = parseInt(m[1], 10);
            if (!seen.has(v)) {
                seen.add(v);
                out.push({ voice: v, name: m[2].trim() });
            }
        }
    }
    return out.sort((a, b) => a.voice - b.voice);
}

function renderPlayOnlyInstruments(items) {
    const wrap = document.getElementById('play-only-voices-wrap');
    const list = document.getElementById('play-only-voices-list');
    if (!wrap || !list) return;
    list.innerHTML = '';
    if (!Array.isArray(items) || items.length === 0) {
        const empty = document.createElement('span');
        empty.style.cssText = 'font-size:10.5px;color:var(--color-dim);';
        empty.textContent = 'No named instruments found.';
        list.appendChild(empty);
        wrap.classList.remove('has-voices');
        return;
    }
    for (const it of items) {
        const chip = document.createElement('span');
        chip.className = 'play-only-voice-chip';
        const b = document.createElement('b');
        b.textContent = `v${it.voice}`;
        const t = document.createTextNode(` ${it.name}`);
        chip.append(b, t);
        list.appendChild(chip);
    }
    wrap.classList.add('has-voices');
}

function togglePlayOnlyRepl(forceOpen) {
    const rp = document.getElementById('repl-pane');
    if (!rp) return;
    if (typeof playOnlyMode !== 'undefined' && playOnlyMode) {
        const isOpen = document.body.classList.contains('play-only-repl-open');
        const nextOpen = typeof forceOpen === 'boolean' ? forceOpen : !isOpen;
        document.body.classList.toggle('play-only-repl-open', nextOpen);
        if (nextOpen) {
            rp.classList.remove('repl-hidden');
            if (typeof bringPanelToFront === 'function') bringPanelToFront(rp);
            requestAnimationFrame(() => {
                if (typeof output !== 'undefined' && output) output.scrollTop = output.scrollHeight;
                if (typeof cmdInput !== 'undefined' && cmdInput) cmdInput.focus();
            });
        } else if (typeof cmdInput !== 'undefined' && cmdInput && document.activeElement === cmdInput) {
            cmdInput.blur();
        }
        return;
    }
    const nextOpen = typeof forceOpen === 'boolean' ? forceOpen : rp.classList.contains('repl-hidden') || (rp.classList.contains('repl-floating') && document.activeElement !== cmdInput);
    if (nextOpen) {
        rp.classList.remove('repl-hidden');
        if (typeof window._syncWorkspaceDockClasses === 'function') window._syncWorkspaceDockClasses();
        if (rp.classList.contains('repl-floating') && typeof bringPanelToFront === 'function') bringPanelToFront(rp);
        if (typeof cmdInput !== 'undefined' && cmdInput) cmdInput.focus();
    } else if (rp.classList.contains('repl-floating')) {
        rp.classList.add('repl-hidden');
        if (typeof window._syncWorkspaceDockClasses === 'function') window._syncWorkspaceDockClasses();
    }
}

function setPlayOnlyMode(enabled, songTitle) {
    playOnlyMode = !!enabled;
    if (songTitle) playOnlySongTitle = songTitle;
    document.body.classList.toggle('play-only-mode', playOnlyMode);
    if (!playOnlyMode) {
        document.body.classList.remove('play-only-repl-open');
        if (typeof liveSeqState !== 'undefined' && liveSeqState.view === 'voices' && typeof window._applySeqView === 'function') {
            window._applySeqView('scenes');
        }
        const rp = document.getElementById('repl-pane');
        if (rp && !rp.classList.contains('repl-floating')) {
            rp.style.left = '';
            rp.style.top = '';
            rp.style.right = '';
            rp.style.bottom = '';
        }
    }
    if (playOnlyMode) {
        const panel = document.getElementById('seq-panel');
        if (panel) panel.classList.add('seq-open');
        if (typeof liveSeqState !== 'undefined') {
            liveSeqState.open = true;
            liveSeqState.view = 'both';
        }
        if (typeof window._applySeqView === 'function') window._applySeqView('both');
        const ttl = document.getElementById('seq-panel-title');
        if (ttl && playOnlySongTitle) ttl.textContent = playOnlySongTitle;
    }
}

function extractSkSongTitle(text, fallbackName) {
    const cleanFallback = String(fallbackName || 'Shared Song').replace(/\.(sk|zip)$/i, '');
    if (!text) return cleanFallback;
    const putsMatch = text.match(/^\[([^\]]+)\]\s+puts\b/m);
    if (putsMatch && putsMatch[1]) return putsMatch[1].trim();
    const hdrLines = text.split(/\r?\n/).slice(0, 8);
    for (const ln of hdrLines) {
        const m = ln.match(/^#+\s*([A-Za-z0-9].{4,80})$/);
        if (m && !/^=+$/.test(m[1].trim())) return m[1].trim();
    }
    return cleanFallback;
}

async function loadFromUrlSpec(spec, kindHint, opts) {
    const options = opts || {};
    const resolvedUrl = resolveSkredUrlSpec(spec);
    if (!resolvedUrl) return;
    const cleanPath = resolvedUrl.split('?')[0].split('#')[0];
    const fileName = decodeURIComponent(cleanPath.substring(cleanPath.lastIndexOf('/') + 1) || 'remote.sk');
    const isSkb = kindHint === 'skb' || fileName.toLowerCase().endsWith('.skb');
    const isZip = !isSkb && (kindHint === 'zip' || fileName.toLowerCase().endsWith('.zip'));

    if (options.playOnly) {
        setPlayOnlyMode(true, fileName.replace(/\.(sk|zip|skb)$/i, ''));
    }

    printToTerminal(`Fetching ${isSkb ? 'bundle' : (isZip ? 'archive' : 'script')} [${fileName}] from ${resolvedUrl}...`, 'system');
    try {
        const resp = await fetch(resolvedUrl);
        if (!resp.ok) throw new Error(`HTTP ${resp.status} ${resp.statusText}`);
        const bytes = new Uint8Array(await resp.arrayBuffer());

        if (isSkb) {
            const mod = await ensureSkbPlayerModule();
            skbPlayerState.active = true;
            ensureSkbPlayerAudio();
            const ptr = mod._malloc(bytes.length);
            mod.HEAPU8.set(bytes, ptr);
            const rc = mod._skred_player_load_skb(skbPlayerState.handle, ptr, bytes.length);
            mod._free(ptr);
            if (rc !== 0) throw new Error(`skred_player_load_skb failed (${rc})`);
            const songTitle = fileName.replace(/\.skb$/i, '');
            playOnlyHasPlayMacro = true;
            if (options.playOnly) setPlayOnlyMode(true, songTitle);
            if (typeof centerSpan !== 'undefined' && centerSpan) centerSpan.innerText = `[${fileName}]`;
            setSkredVersion('7.0-skb');
            running = 1;
            updateAudioStatus();
            publishSkbSnapshot();
            if (options.autoPlay && skbPlayerState.audioCtx && skbPlayerState.audioCtx.state === 'running') {
                handleSkbPlayerCommand('play');
            } else {
                showAudioUnlockBanner(`Ready: ${songTitle} — tap ▶ PLAY to listen`, () => {
                    ensureSkbPlayerAudio();
                    if (options.autoPlay) handleSkbPlayerCommand('play');
                });
            }
            return;
        }

        let hasPlayMacro = false;
        let songTitle = fileName.replace(/\.(sk|zip|skb)$/i, '');
        if (!isZip) {
            const text = new TextDecoder().decode(bytes);
            hasPlayMacro = /^\s*\[play\]\s*:/m.test(text);
            songTitle = extractSkSongTitle(text, fileName);
            renderPlayOnlyInstruments(extractSkInstruments(text));
            const ed = document.getElementById('editor-textarea');
            if (ed) {
                ed.value = text;
                localStorage.setItem('skred_editor_content', text);
            }
        }
        playOnlyHasPlayMacro = hasPlayMacro;
        if (options.playOnly) setPlayOnlyMode(true, songTitle);
        if (typeof centerSpan !== 'undefined' && centerSpan) centerSpan.innerText = `[${fileName}]`;

        let loadedInEngine = false;
        let startedPlayback = false;
        const startPlaybackNow = () => {
            if (startedPlayback) return;
            startedPlayback = true;
            _pendingAudioUnlockFn = null;
            const banner = document.getElementById('audio-unlock-banner');
            if (banner) banner.classList.remove('visible');
            const poBanner = document.getElementById('play-only-unlock-banner');
            if (poBanner) poBanner.classList.remove('visible');
            if (workletReady && workletNode) {
                useWorklet = true;
                running = 1;
                updateAudioStatus();
            }
            if (playOnlyHasPlayMacro) {
                sendSkredCommand('play');
            } else if (typeof liveSeqState !== 'undefined' && liveSeqState.scenes.size > 0) {
                const ids = Array.from(liveSeqState.scenes.keys()).sort((a, b) => a - b);
                sendSkredCommand(`yc1 Z! scene/now ${ids[0]}`);
            } else {
                sendSkredCommand('yc1 Z0 Z! Z1');
            }
            if (typeof requestSeqSnapshot === 'function') setTimeout(requestSeqSnapshot, 180);
        };

        const applyLoaded = () => {
            if (loadedInEngine) return;
            if (!workletReady && !workletFailed) {
                setTimeout(applyLoaded, 160);
                return;
            }
            if (workletFailed && !running) {
                if (!ensureBooted()) {
                    setTimeout(applyLoaded, 200);
                    return;
                }
            }
            loadedInEngine = true;
            if (workletReady && workletNode) {
                useWorklet = true;
                running = 1;
                updateAudioStatus();
            }
            if (isZip) tryRestoreUiLayoutFromZip(bytes);
            const runCmd = isZip
                ? `[${fileName}] ${zipContainsMainSk(bytes) ? 'GS<' : '%z'}`
                : `[${fileName}] /ls`;
            const postedToWorklet = writeVirtualFile(fileName, bytes, runCmd);
            if (!postedToWorklet) {
                sendSkredCommand(runCmd);
            }
            printToTerminal(`Loaded [${fileName}] (${bytes.length} bytes) -> ${runCmd}`, 'info');
            if (typeof centerSpan !== 'undefined' && centerSpan) centerSpan.innerText = `[${fileName}]`;
            setTimeout(() => {
                if (typeof requestSeqSnapshot === 'function') requestSeqSnapshot();
                if (options.autoPlay && workletAudioContext && workletAudioContext.state === 'running') {
                    setTimeout(startPlaybackNow, isZip ? 450 : 200);
                }
            }, 320);
        };

        if (!workletAudioContext || workletAudioContext.state !== 'running') {
            showAudioUnlockBanner(`Ready: ${songTitle} — tap ▶ PLAY to listen`, () => {
                if (!loadedInEngine) applyLoaded();
                if (options.autoPlay) {
                    setTimeout(startPlaybackNow, loadedInEngine ? 80 : 520);
                }
            });
        }
        applyLoaded();
    } catch (err) {
        console.error('URL load failed:', err);
        printToTerminal(`Failed to load ${resolvedUrl}: ${err.message || err}`, 'error');
    }
}

function getParamFromQueryOrHash(key) {
    const urlParams = new URLSearchParams(window.location.search);
    let val = urlParams.get(key);
    if (!val && window.location.hash && window.location.hash.length > 1) {
        const hParams = new URLSearchParams(window.location.hash.slice(1));
        val = hParams.get(key);
    }
    return val;
}

async function encodeSkodeLink(text) {
    const raw = new TextEncoder().encode(String(text || ''));
    let bytes = raw;
    if (typeof CompressionStream === 'function') {
        const cs = new CompressionStream('deflate-raw');
        const writer = cs.writable.getWriter();
        writer.write(raw);
        writer.close();
        const buf = await new Response(cs.readable).arrayBuffer();
        bytes = new Uint8Array(buf);
    }
    let bin = '';
    for (let i = 0; i < bytes.length; i++) bin += String.fromCharCode(bytes[i]);
    const b64 = btoa(bin).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
    const base = (window.location.origin && window.location.origin !== 'null')
        ? (window.location.origin + window.location.pathname)
        : 'https://octetta.github.io/skred-web/';
    return `${base}#code=${b64}`;
}

async function decodeSkodeLink(input) {
    let payload = String(input || '').trim();
    const m = payload.match(/(?:^|[#?&])code=([A-Za-z0-9_\-+=]+)/);
    if (m) payload = m[1];
    payload = payload.replace(/-/g, '+').replace(/_/g, '/');
    while (payload.length % 4) payload += '=';
    const bin = atob(payload);
    const bytes = new Uint8Array(bin.length);
    for (let i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i);
    if (typeof DecompressionStream !== 'function') {
        throw new Error('DecompressionStream unavailable in this browser');
    }
    const ds = new DecompressionStream('deflate-raw');
    const writer = ds.writable.getWriter();
    writer.write(bytes);
    writer.close();
    return await new Response(ds.readable).text();
}

async function shareSkodeLink(customText) {
    const ed = document.getElementById('editor-textarea');
    let src = (customText && customText.trim()) ? customText.trim()
        : ((ed && ed.value.trim()) ? ed.value.trim()
        : (commandHistory.length ? commandHistory[commandHistory.length - 1] : ''));
    if (!src) {
        printToTerminalDirect("Nothing to share — write Skode in the Scratchpad (Edit) or pass '-link <skode>'.", 'error');
        return null;
    }
    try {
        const url = await encodeSkodeLink(src);
        try {
            if (window.history && window.history.replaceState) {
                window.history.replaceState(null, '', '#code=' + url.split('#code=')[1]);
            }
        } catch (_) {}
        let copied = false;
        if (navigator.clipboard && navigator.clipboard.writeText) {
            try { await navigator.clipboard.writeText(url); copied = true; } catch (_) {}
        }
        printToTerminalDirect(
            `${copied ? 'Copied' : 'Generated'} serverless share link (${src.length} -> ${url.length} chars; works in skred-web & sk3 CLI):`,
            'dim'
        );
        printToTerminalDirect(url, 'info');
        const stageBtn = document.getElementById('stage-link-btn');
        if (stageBtn && copied) {
            const prev = stageBtn.textContent;
            stageBtn.textContent = 'Copied!';
            setTimeout(() => { stageBtn.textContent = prev; }, 1200);
        }
        return url;
    } catch (err) {
        printToTerminalDirect(`Link encode failed: ${err.message || err}`, 'error');
        return null;
    }
}

async function openSkodeLink(input, opts) {
    const options = opts || {};
    try {
        const script = await decodeSkodeLink(input);
        const ed = document.getElementById('editor-textarea');
        if (ed) {
            ed.value = script;
            try { localStorage.setItem('skred_editor_content', script); } catch (_) {}
        }
        if (typeof toggleEditorSplit === 'function') toggleEditorSplit(true);
        printToTerminalDirect(`Loaded shared #code= sketch (${script.length} bytes) into Scratchpad.`, 'dim');
        const runNow = () => {
            unlockAudio();
            ensureBooted();
            if (workletAudioContext && workletAudioContext.state === 'suspended') {
                workletAudioContext.resume().catch(() => {});
            }
            const lines = script.split(/\r?\n/).map(l => l.trim()).filter(l => l && !l.startsWith('#'));
            for (const line of lines) sendSkredCommand(line);
        };
        if (options.fromHashLoad && (!workletAudioContext || workletAudioContext.state !== 'running')) {
            if (typeof showAudioUnlockBanner === 'function') {
                showAudioUnlockBanner('Shared sketch loaded — tap to start browser audio & play', runNow);
            } else {
                const once = () => {
                    document.removeEventListener('pointerdown', once);
                    document.removeEventListener('keydown', once);
                    runNow();
                };
                document.addEventListener('pointerdown', once, { once: true });
                document.addEventListener('keydown', once, { once: true });
            }
        } else {
            runNow();
        }
    } catch (err) {
        printToTerminalDirect(`Failed to decode #code= link: ${err.message || err}`, 'error');
    }
}

let stageModeActive = false;
let stageScopeRafId = 0;
let stageScopeBuf = null;
let stageScopeLastDraw = 0;
let stageScopeWasSilent = false;
let stageScopeLastTheme = '';

function drawStageScopeFrame(now) {
    stageScopeRafId = 0;
    if (!stageModeActive) return;
    stageScopeRafId = requestAnimationFrame(drawStageScopeFrame);
    if (document.hidden) return;
    if (now && now - stageScopeLastDraw < 33) return; // ~30 fps cap
    stageScopeLastDraw = now || performance.now();

    const canvas = document.getElementById('stage-scope-canvas');
    if (!canvas) return;
    const cw = Math.max(1, Math.floor(window.innerWidth));
    const ch = Math.max(1, Math.floor(window.innerHeight));
    const theme = document.documentElement.dataset.theme || 'dark';
    const resized = canvas.width !== cw || canvas.height !== ch;
    if (resized) {
        canvas.width = cw;
        canvas.height = ch;
    }
    if (resized || theme !== stageScopeLastTheme) {
        stageScopeWasSilent = false;
        stageScopeLastTheme = theme;
    }

    let hasSignal = false;
    if (typeof scopeAnalyserL !== 'undefined' && scopeAnalyserL) {
        if (!stageScopeBuf || stageScopeBuf.length !== scopeAnalyserL.fftSize) {
            stageScopeBuf = new Float32Array(scopeAnalyserL.fftSize);
        }
        scopeAnalyserL.getFloatTimeDomainData(stageScopeBuf);
        for (let i = 0; i < stageScopeBuf.length; i += 8) {
            if (Math.abs(stageScopeBuf[i]) > 0.0005) { hasSignal = true; break; }
        }
    }
    if (!hasSignal && stageScopeWasSilent) return;

    const ctx = canvas.getContext('2d');
    if (!ctx) return;
    const isLight = theme === 'light';
    ctx.fillStyle = isLight ? '#f8fafc' : '#050811';
    ctx.fillRect(0, 0, cw, ch);

    const mid = ch * 0.5;
    ctx.strokeStyle = isLight ? 'rgba(13,122,111,0.14)' : 'rgba(52,211,153,0.12)';
    ctx.lineWidth = 1;
    ctx.beginPath();
    ctx.moveTo(0, mid);
    ctx.lineTo(cw, mid);
    ctx.stroke();

    if (hasSignal && stageScopeBuf) {
        stageScopeWasSilent = false;
        let trig = 0;
        const span = 1024;
        const lim = Math.min(stageScopeBuf.length - span, 2048);
        for (let i = 1; i < lim; i++) {
            if (stageScopeBuf[i - 1] <= 0 && stageScopeBuf[i] > 0) { trig = i; break; }
        }
        ctx.strokeStyle = isLight ? 'rgba(13,122,111,0.55)' : 'rgba(52,211,153,0.62)';
        ctx.lineWidth = 2;
        ctx.beginPath();
        const step = cw > 900 ? 2 : 1;
        for (let x = 0; x < cw; x += step) {
            const idx = trig + Math.floor((x / cw) * span);
            const s = stageScopeBuf[idx] || 0;
            const y = mid - Math.max(-1, Math.min(1, s * 1.1)) * (ch * 0.36);
            if (x === 0) ctx.moveTo(x, y);
            else ctx.lineTo(x, y);
        }
        ctx.stroke();
    } else {
        stageScopeWasSilent = true;
    }
}

function toggleStageMode(force) {
    const next = typeof force === 'boolean' ? force : !stageModeActive;
    stageModeActive = next;
    document.body.classList.toggle('stage-mode', stageModeActive);
    const menuBtn = document.getElementById('stage-mode-menu-btn');
    if (menuBtn) menuBtn.textContent = stageModeActive ? 'Stage Mode: On' : 'Stage Mode: Off';
    if (typeof connectScopeTap === 'function') {
        connectScopeTap(stageModeActive || scopeOpen);
    }
    if (stageModeActive) {
        stageScopeWasSilent = false;
        if (typeof toggleEditorSplit === 'function') toggleEditorSplit(true);
        const ed = document.getElementById('editor-textarea');
        if (ed) setTimeout(() => ed.focus(), 40);
        if (!stageScopeRafId) stageScopeRafId = requestAnimationFrame(drawStageScopeFrame);
    } else {
        if (stageScopeRafId) {
            cancelAnimationFrame(stageScopeRafId);
            stageScopeRafId = 0;
        }
    }
}

(function wireStageAndLinkControls() {
    const edLink = document.getElementById('editor-link-btn');
    if (edLink) edLink.addEventListener('click', () => shareSkodeLink(null));
    const edStage = document.getElementById('editor-stage-btn');
    if (edStage) edStage.addEventListener('click', () => toggleStageMode());
    const menuLink = document.getElementById('share-link-menu-btn');
    if (menuLink) menuLink.addEventListener('click', () => shareSkodeLink(null));
    const menuStage = document.getElementById('stage-mode-menu-btn');
    if (menuStage) menuStage.addEventListener('click', () => toggleStageMode());
    const sRun = document.getElementById('stage-run-btn');
    if (sRun) sRun.addEventListener('click', () => {
        const b = document.getElementById('editor-run-btn');
        if (b) b.click();
    });
    const sLink = document.getElementById('stage-link-btn');
    if (sLink) sLink.addEventListener('click', () => shareSkodeLink(null));
    const sPanic = document.getElementById('stage-panic-btn');
    if (sPanic) sPanic.addEventListener('click', () => processCommand('-panic'));
    const sExit = document.getElementById('stage-exit-btn');
    if (sExit) sExit.addEventListener('click', () => toggleStageMode(false));
    document.addEventListener('keydown', (e) => {
        if (e.altKey && (e.key === 's' || e.key === 'S')) {
            e.preventDefault();
            toggleStageMode();
        } else if (e.key === 'Escape' && stageModeActive) {
            toggleStageMode(false);
        }
    });
})();

function checkAutoLoadSnippet() {
    const modeParam = (getParamFromQueryOrHash('mode') || '').toLowerCase();
    const forcePlayOnly = modeParam === 'play' || modeParam === 'player' || getParamFromQueryOrHash('player') === '1';
    const playSpec = getParamFromQueryOrHash('play');
    const inlineCode = getParamFromQueryOrHash('code');
    if (forcePlayOnly) {
        setPlayOnlyMode(true);
    }
    if (playSpec) {
        const target = playSpec.includes('/') || playSpec.startsWith('http') || playSpec.startsWith('gh:') ? playSpec : `demo:${playSpec}`;
        const kind = target.toLowerCase().endsWith('.skb') ? 'skb' : (target.toLowerCase().endsWith('.zip') ? 'zip' : 'sk');
        setPlayOnlyMode(true, playSpec.replace(/\.(sk|zip|skb)$/i, ''));
        setTimeout(() => loadFromUrlSpec(target, kind, { playOnly: true, autoPlay: true }), 350);
        return;
    }
    if (inlineCode) {
        setTimeout(() => {
            openSkodeLink(inlineCode, { fromHashLoad: true });
        }, 320);
        return;
    }
    const code = getParamFromQueryOrHash('c');
    if (code) {
        setTimeout(() => {
            loadSnippetFromClipboard(code);
        }, 400);
        return;
    }
    const zipSpec = getParamFromQueryOrHash('zip');
    const skSpec = getParamFromQueryOrHash('sk');
    const demoSpec = getParamFromQueryOrHash('demo');
    const loadSpec = getParamFromQueryOrHash('load');
    const loadOpts = forcePlayOnly ? { playOnly: true, autoPlay: true } : {};
    if (zipSpec) {
        setTimeout(() => loadFromUrlSpec(zipSpec, 'zip', loadOpts), 350);
    } else if (skSpec) {
        setTimeout(() => loadFromUrlSpec(skSpec, 'sk', loadOpts), 350);
    } else if (demoSpec) {
        const target = demoSpec.includes('/') || demoSpec.startsWith('http') || demoSpec.startsWith('gh:') ? demoSpec : `demo:${demoSpec}`;
        const kind = target.toLowerCase().endsWith('.zip') ? 'zip' : 'sk';
        setTimeout(() => loadFromUrlSpec(target, kind, loadOpts), 350);
    } else if (loadSpec) {
        setTimeout(() => loadFromUrlSpec(loadSpec, '', loadOpts), 350);
    }
}
setTimeout(checkAutoLoadSnippet, 0);

function readFileBytesSafe(file) {
    if (file && typeof file.arrayBuffer === 'function') {
        return file.arrayBuffer().then(buf => new Uint8Array(buf)).catch(() => readFileBytesFallback(file));
    }
    return readFileBytesFallback(file);
}

function readFileBytesFallback(file) {
    return new Promise((resolve, reject) => {
        const fr = new FileReader();
        fr.onload = () => resolve(new Uint8Array(fr.result || new ArrayBuffer(0)));
        fr.onerror = () => reject(fr.error || new Error('FileReader failed'));
        fr.readAsArrayBuffer(file);
    });
}

function isZipMagic(bytes) {
    return bytes && bytes.length >= 4 &&
        bytes[0] === 0x50 && bytes[1] === 0x4B &&
        (bytes[2] === 0x03 || bytes[2] === 0x05 || bytes[2] === 0x07);
}

async function waitForEngineReady(timeoutMs = 6000) {
    unlockAudio();
    if (workletReady && workletNode) return true;
    if (!workletFailed && !workletInitAttempted && typeof initAudioWorklet === 'function') {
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
    }
    const deadline = Date.now() + timeoutMs;
    while (Date.now() < deadline) {
        if (workletReady && workletNode) return true;
        if (workletFailed && typeof Module !== 'undefined' && Module && typeof Module._skred_start === 'function') {
            ensureBooted();
            return true;
        }
        await new Promise(r => setTimeout(r, 50));
    }
    return !!(workletNode || running);
}

async function loadLocalFilesSmart(fileList, opts) {
    const options = opts || {};
    const files = Array.from(fileList || []).filter(Boolean);
    if (!files.length) return;
    const audioFiles = files.filter(f => /\.(wav|mp3|flac|ogg|aif|aiff)$/i.test(f.name || ''));
    const otherFiles = files.filter(f => !/\.(wav|mp3|flac|ogg|aif|aiff)$/i.test(f.name || ''));

    await waitForEngineReady(6000);

    if (audioFiles.length && options.loadAudioToWaves !== false && typeof loadLocalAudioFilesIntoWaves === 'function') {
        await loadLocalAudioFilesIntoWaves(audioFiles);
    }

    for (const file of otherFiles) {
        try {
            const bytes = await readFileBytesSafe(file);
            if (!bytes || bytes.length === 0) {
                printToTerminalDirect(`Skipping empty file [${file.name}] (if stored in iCloud/Drive, download locally first).`, 'error');
                continue;
            }
            const lower = (file.name || '').toLowerCase();
            const isZip = lower.endsWith('.zip') || isZipMagic(bytes);
            let safeName = (file.name || 'file').replace(/[\[\]\r\n]/g, '_');
            if (isZip && !safeName.toLowerCase().endsWith('.zip')) safeName += '.zip';

            if (isZip) {
                unlockAudio();
                ensureBooted();
                if (workletAudioContext && workletAudioContext.state === 'suspended') {
                    try { await workletAudioContext.resume(); } catch (_) {}
                }
                tryRestoreUiLayoutFromZip(bytes);
                const zipCmd = zipContainsMainSk(bytes) ? 'GS<' : '%z';
                const runCmd = `[${safeName}] ${zipCmd}`;
                const posted = writeVirtualFile(safeName, bytes, runCmd);
                if (!posted) sendSkredCommand(runCmd);
                printToTerminalDirect(`Loaded [${safeName}] (${bytes.length} bytes) -> ${runCmd}`, 'dim');
                if (typeof centerSpan !== 'undefined' && centerSpan) centerSpan.innerText = `[${safeName}] ${zipCmd}`;
                if (workletAudioContext && workletAudioContext.state !== 'running' && typeof showAudioUnlockBanner === 'function') {
                    showAudioUnlockBanner(`Session [${safeName}] loaded — tap to start browser audio`, () => {
                        unlockAudio();
                        if (workletAudioContext) workletAudioContext.resume().catch(() => {});
                    });
                }
                if (typeof scheduleSeqSnapshot === 'function') scheduleSeqSnapshot(400);
                if (typeof scheduleWaveBrowserRefresh === 'function') scheduleWaveBrowserRefresh(500, true);
            } else if (lower.endsWith('.sk') || lower.endsWith('.txt')) {
                const text = new TextDecoder().decode(bytes);
                const ed = document.getElementById('editor-textarea');
                if (ed) {
                    ed.value = text;
                    try { localStorage.setItem('skred_editor_content', text); } catch (_) {}
                }
                unlockAudio();
                ensureBooted();
                if (workletAudioContext && workletAudioContext.state === 'suspended') {
                    try { await workletAudioContext.resume(); } catch (_) {}
                }
                const runCmd = `[${safeName}] /ls`;
                const posted = writeVirtualFile(safeName, bytes, runCmd);
                if (!posted) sendSkredCommand(runCmd);
                printToTerminalDirect(`Loaded & ran [${safeName}] (${bytes.length} bytes) -> ${runCmd}`, 'dim');
                if (typeof centerSpan !== 'undefined' && centerSpan) centerSpan.innerText = `[${safeName}]`;
                if (workletAudioContext && workletAudioContext.state !== 'running' && typeof showAudioUnlockBanner === 'function') {
                    showAudioUnlockBanner(`Script [${safeName}] loaded — tap to start browser audio`, () => {
                        unlockAudio();
                        if (workletAudioContext) workletAudioContext.resume().catch(() => {});
                    });
                }
                if (typeof scheduleSeqSnapshot === 'function') scheduleSeqSnapshot(350);
                if (typeof scheduleWaveBrowserRefresh === 'function') scheduleWaveBrowserRefresh(450, false);
            } else {
                writeVirtualFile(safeName, bytes);
                printToTerminalDirect(`Attached [${safeName}] (${bytes.length} bytes)`, 'dim');
                if (typeof centerSpan !== 'undefined' && centerSpan) centerSpan.innerText = `[${safeName}]`;
            }
        } catch (err) {
            console.error(`Failed to load ${file.name}:`, err);
            printToTerminalDirect(`Error loading ${file.name}: ${err.message || err}`, 'error');
        }
    }
    if (options.showTray && typeof toggleFilesTray === 'function') {
        toggleFilesTray(true);
    }
}

(function wirePersistentSessionFileInput() {
    const inp = document.getElementById('session-file-input');
    if (!inp) return;
    inp.addEventListener('change', async (e) => {
        const files = e.target.files ? Array.from(e.target.files) : [];
        inp.value = '';
        if (files.length) {
            await loadLocalFilesSmart(files, { loadAudioToWaves: true, showTray: false });
        }
        const isTouch = ('ontouchstart' in window) || (navigator.maxTouchPoints > 0);
        if (!isTouch && cmdInput) cmdInput.focus();
    });
})();

function openLoadSessionDialog() {
    // Unlock audio synchronously while inside the user's tap gesture (critical on iOS/Android)
    unlockAudio();
    const inp = document.getElementById('session-file-input');
    if (inp) {
        inp.value = '';
        inp.click();
        return;
    }
    const fallback = document.createElement('input');
    fallback.type = 'file';
    fallback.multiple = true;
    fallback.onchange = async (e) => {
        if (e.target.files && e.target.files.length) {
            await loadLocalFilesSmart(e.target.files, { loadAudioToWaves: true, showTray: false });
        }
    };
    fallback.click();
}

async function runAttachedFileAction(file) {
    if (!file || !file.name) return;
    const name = file.name;
    const lower = name.toLowerCase();
    unlockAudio();
    if (!ensureBooted()) return;
    if (workletAudioContext && workletAudioContext.state === 'suspended') {
        try { await workletAudioContext.resume(); } catch (_) {}
    }
    if (lower.endsWith('.zip')) {
        let zipCmd = 'GS<';
        try {
            const bytes = await readVirtualFileAsync(name);
            if (bytes && bytes.length) {
                tryRestoreUiLayoutFromZip(bytes);
                zipCmd = zipContainsMainSk(bytes) ? 'GS<' : '%z';
            }
        } catch (_) {}
        const cmd = `[${name}] ${zipCmd}`;
        sendSkredCommand(cmd);
        printToTerminal(`Running ${cmd}`, 'system');
        if (typeof centerSpan !== 'undefined' && centerSpan) centerSpan.innerText = cmd;
        if (typeof scheduleSeqSnapshot === 'function') scheduleSeqSnapshot(350);
        if (typeof scheduleWaveBrowserRefresh === 'function') scheduleWaveBrowserRefresh(420, true);
    } else if (lower.endsWith('.sk')) {
        try {
            const bytes = await readVirtualFileAsync(name);
            if (bytes && bytes.length) {
                const text = new TextDecoder().decode(bytes);
                const ed = document.getElementById('editor-textarea');
                if (ed) {
                    ed.value = text;
                    try { localStorage.setItem('skred_editor_content', text); } catch (_) {}
                }
            }
        } catch (_) {}
        const cmd = `[${name}] /ls`;
        sendSkredCommand(cmd);
        printToTerminal(`Running ${cmd}`, 'system');
        if (typeof centerSpan !== 'undefined' && centerSpan) centerSpan.innerText = `[${name}]`;
        if (typeof scheduleSeqSnapshot === 'function') scheduleSeqSnapshot(300);
    } else if (/\.(wav|mp3|flac|ogg|aif|aiff)$/i.test(lower)) {
        const slot = typeof nextFreeUserWaveSlot === 'function' ? nextFreeUserWaveSlot(300) : 300;
        const cmd = `[${name}] wave/load ${slot}`;
        sendSkredCommand(cmd);
        printToTerminal(`Loading [${name}] into wave ${slot} (${cmd})`, 'system');
        if (typeof scheduleWaveBrowserRefresh === 'function') scheduleWaveBrowserRefresh(260, false);
    } else {
        copyFileNameToClipboard(name, null);
    }
}

async function downloadAttachedVirtualFile(name) {
    try {
        const bytes = await readVirtualFileAsync(name);
        if (!bytes || !bytes.length) throw new Error('File is empty or unavailable');
        const blob = new Blob([bytes], { type: 'application/octet-stream' });
        const url = URL.createObjectURL(blob);
        const a = document.createElement('a');
        a.href = url;
        a.download = name;
        document.body.appendChild(a);
        a.click();
        a.remove();
        URL.revokeObjectURL(url);
        printToTerminal(`Downloaded [${name}] (${bytes.length} bytes).`, 'system');
    } catch (err) {
        printToTerminal(`Download failed for [${name}]: ${err.message || err}`, 'error');
    }
}

async function addFileViaDialog() {
    const input = document.createElement('input');
    input.type = 'file';
    input.multiple = true;

    input.onchange = async (e) => {
        const files = e.target.files;
        if (!files || !files.length) return;
        await loadLocalFilesSmart(files, { loadAudioToWaves: true, showTray: true });
        cmdInput.focus();
    };
    input.click();
}

let waveFileCounter = 900;
const MIN_WAV = 900;
const MAX_WAV = 999;

async function addWavViaDialog() {
    const input = document.createElement('input');
    input.type = 'file';
    input.accept = '.mp3,.wav';
    input.multiple = false;

    input.onchange = async (e) => {
        const files = e.target.files;
        if (!files.length) return;
        const file = files[0];
        
        try {
            const buffer = await file.arrayBuffer();
            const fileName = `${waveFileCounter}.wav`;
            writeVirtualFile(fileName, new Uint8Array(buffer));
            
            // Re-applying the explicit display string
            // centerSpan.innerText = `{${file.name}} /ws ${waveFileCounter}`;
            printToTerminal(`{${file.name}} /ws ${waveFileCounter}`, 'info');

            
            if (sendSkredCommand(`/w${waveFileCounter},${waveFileCounter}`)) {
                waveFileCounter++;
                if (waveFileCounter > MAX_WAV) waveFileCounter = MIN_WAV;
            }
        } catch (err) {
            console.error(`Failed to load ${file.name}:`, err);
        }
    };
    input.click();
}

async function mountZipViaDialog() {
    const input = document.createElement('input');
    input.type = 'file';
    input.accept = '.zip,application/zip,application/x-zip-compressed';
    input.multiple = false;

    input.onchange = async (e) => {
        const files = e.target.files;
        if (!files.length) return;
        const file = files[0];

        try {
            const bytes = new Uint8Array(await file.arrayBuffer());
            writeVirtualFile(file.name, bytes);
            sendSkredCommand(`[${file.name}] %z`);
            centerSpan.innerText = `[${file.name}] %z`;
        } catch (err) {
            console.error(`Failed to mount ${file.name}:`, err);
            printToTerminal(`# zip mount failed: ${file.name}`, "error");
        }
    };
    input.click();
}

function unmountZipBundle() {
    if (typeof Module === "undefined" || !Module._skred_vfs_unmount) {
        printToTerminal("Error: zip mount support is not ready.", "error");
        return;
    }
    Module._skred_vfs_unmount();
    const statusPtr = Module._skred_vfs_status ? Module._skred_vfs_status() : 0;
    const status = statusPtr ? Module.UTF8ToString(statusPtr) : "disk";
    printToTerminal(`# vfs ${status}`, "system");
    centerSpan.innerText = "%zu";
}

// ==========================================
// Virtual Disk & Staging Crate Management
// ==========================================
let cachedDirFiles = [];
let lastFilter = null;

function matchFilter(name, filter) {
    if (!name) return false;
    if (!filter) return true;
    const dot = name.lastIndexOf('.');
    const ext = dot !== -1 ? name.slice(dot + 1).toLowerCase() : '';
    const f = filter.startsWith('.') ? filter.slice(1).toLowerCase() : filter.toLowerCase();

    if (f === 'audio' || f === 'wav' || f === 'wave' || f === 'sound' || f === 'sounds') {
        return ext === 'wav' || ext === 'mp3' || ext === 'flac';
    }
    if (f === 'sk' || f === 'skode') {
        return ext === 'sk' || ext === 'skode';
    }
    if (f === 'ks' || f === 'ksynth') {
        return ext === 'ks' || ext === 'ksynth';
    }
    if (f === 'zip') {
        return ext === 'zip';
    }
    if (ext === f) return true;
    return name.toLowerCase().includes(f);
}

function scanVirtualFiles() {
    const fs = window.FS || (typeof Module !== "undefined" ? Module.FS : null);
    const cwdPtr = (typeof Module !== "undefined" && Module._skred_getcwd) ? Module._skred_getcwd() : 0;
    const cwd = cwdPtr ? Module.UTF8ToString(cwdPtr) : "/";
    const results = [];
    if (fs && fs.readdir) {
        try {
            const entries = fs.readdir(cwd);
            for (const entry of entries) {
                if (entry === '.' || entry === '..') continue;
                try {
                    const fullPath = cwd.endsWith('/') ? cwd + entry : cwd + '/' + entry;
                    const stat = fs.stat(fullPath);
                    if (fs.isDir(stat.mode)) continue;
                    results.push({ name: entry, size: stat.size });
                } catch (e) {
                    results.push({ name: entry, size: 0 });
                }
            }
        } catch (e) {}
    }
    if (results.length === 0 && attachedFiles.length > 0) {
        for (const f of attachedFiles) {
            results.push({ name: f.name, size: f.size });
        }
    }
    results.sort((a, b) => a.name.localeCompare(b.name, undefined, { sensitivity: 'base' }));
    cachedDirFiles = results;
    return { cwd, results };
}

function getVirtualFileBytes(name) {
    const fs = window.FS || (typeof Module !== "undefined" ? Module.FS : null);
    if (fs && fs.readFile) {
        try {
            return fs.readFile(name);
        } catch (e) {
            try {
                return fs.readFile("/" + name);
            } catch (e2) {}
        }
    }
    return new Uint8Array(0);
}

function createZipBlob(fileList) {
    const crcTable = new Uint32Array(256);
    for (let i = 0; i < 256; i++) {
        let c = i;
        for (let k = 0; k < 8; k++) {
            c = (c & 1) ? (0xEDB88320 ^ (c >>> 1)) : (c >>> 1);
        }
        crcTable[i] = c;
    }
    function calcCrc32(bytes) {
        let crc = 0xFFFFFFFF;
        for (let i = 0; i < bytes.length; i++) {
            crc = (crc >>> 8) ^ crcTable[(crc ^ bytes[i]) & 0xFF];
        }
        return (crc ^ 0xFFFFFFFF) >>> 0;
    }

    const encoder = new TextEncoder();
    const parts = [];
    const centralEntries = [];
    let offset = 0;

    for (const file of fileList) {
        const nameBytes = encoder.encode(file.name);
        const dataBytes = file.data instanceof Uint8Array ? file.data : new Uint8Array(file.data || 0);
        const crc = calcCrc32(dataBytes);
        const size = dataBytes.length;

        const localHdr = new Uint8Array(30);
        const viewL = new DataView(localHdr.buffer);
        viewL.setUint32(0, 0x04034b50, true);
        viewL.setUint16(4, 20, true);
        viewL.setUint16(6, 0, true);
        viewL.setUint16(8, 0, true);
        viewL.setUint16(10, 0, true);
        viewL.setUint16(12, 0, true);
        viewL.setUint32(14, crc, true);
        viewL.setUint32(18, size, true);
        viewL.setUint32(22, size, true);
        viewL.setUint16(26, nameBytes.length, true);
        viewL.setUint16(28, 0, true);

        parts.push(localHdr, nameBytes, dataBytes);

        const cdEntry = new Uint8Array(46);
        const viewC = new DataView(cdEntry.buffer);
        viewC.setUint32(0, 0x02014b50, true);
        viewC.setUint16(4, 20, true);
        viewC.setUint16(6, 20, true);
        viewC.setUint16(8, 0, true);
        viewC.setUint16(10, 0, true);
        viewC.setUint16(12, 0, true);
        viewC.setUint16(14, 0, true);
        viewC.setUint32(16, crc, true);
        viewC.setUint32(20, size, true);
        viewC.setUint32(24, size, true);
        viewC.setUint16(28, nameBytes.length, true);
        viewC.setUint16(30, 0, true);
        viewC.setUint16(32, 0, true);
        viewC.setUint16(34, 0, true);
        viewC.setUint16(36, 0, true);
        viewC.setUint32(38, 0, true);
        viewC.setUint32(42, offset, true);

        centralEntries.push(cdEntry, nameBytes);
        offset += localHdr.length + nameBytes.length + dataBytes.length;
    }

    const cdOffset = offset;
    let cdSize = 0;
    for (const c of centralEntries) {
        cdSize += c.length;
        parts.push(c);
    }

    const eocd = new Uint8Array(22);
    const viewE = new DataView(eocd.buffer);
    viewE.setUint32(0, 0x06054b50, true);
    viewE.setUint16(4, 0, true);
    viewE.setUint16(6, 0, true);
    viewE.setUint16(8, fileList.length, true);
    viewE.setUint16(10, fileList.length, true);
    viewE.setUint32(12, cdSize, true);
    viewE.setUint32(16, cdOffset, true);
    viewE.setUint16(20, 0, true);
    parts.push(eocd);

    return new Blob(parts, { type: "application/zip" });
}

function downloadZipArchive(zipName, blob) {
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = zipName.endsWith('.zip') ? zipName : (zipName + '.zip');
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    setTimeout(() => URL.revokeObjectURL(url), 1000);
}

// ==========================================
// Attached Files Tray & Management
// ==========================================
const attachedFiles = [];

function formatFileSize(bytes) {
    if (!Number.isFinite(bytes) || bytes <= 0) return "0 B";
    if (bytes < 1024) return `${bytes} B`;
    if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
    return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
}

function escapeHtml(str) {
    return String(str).replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");
}

function fallbackCopyText(text) {
    const ta = document.createElement('textarea');
    ta.value = text;
    ta.style.position = 'fixed';
    ta.style.opacity = '0';
    document.body.appendChild(ta);
    ta.select();
    try { document.execCommand('copy'); } catch (e) {}
    document.body.removeChild(ta);
}

function copyFileNameToClipboard(name, elem) {
    const textToCopy = `[${name}]`;
    const finish = () => {
        if (elem) {
            elem.classList.add('copied');
            const origHtml = elem.innerHTML;
            elem.innerHTML = `✓ ${escapeHtml(textToCopy)} Copied!`;
            setTimeout(() => {
                elem.classList.remove('copied');
                elem.innerHTML = origHtml;
            }, 1200);
        }
        printToTerminal(`Copied ${textToCopy} to clipboard`, 'system');
    };

    if (navigator.clipboard && navigator.clipboard.writeText) {
        navigator.clipboard.writeText(textToCopy).then(finish).catch(() => {
            fallbackCopyText(textToCopy);
            finish();
        });
    } else {
        fallbackCopyText(textToCopy);
        finish();
    }
}

function recordAttachedFile(name, size, type = 'file') {
    if (!name) return;
    const existing = attachedFiles.find(f => f.name === name);
    if (existing) {
        existing.size = size;
        existing.type = type;
        existing.time = Date.now();
    } else {
        attachedFiles.push({ name, size, type, time: Date.now() });
    }
    updateAttachedFilesUI();
}

function removeVirtualFile(name) {
    if (!name) return;
    const fs = window.FS || (typeof Module !== "undefined" ? Module.FS : null);
    if (fs && fs.unlink) {
        try { fs.unlink(name); } catch (e) {}
        try { fs.unlink("/" + name); } catch (e) {}
    }
    if ((useWorklet || workletReady || (!workletFailed && workletNode)) && workletNode) {
        workletNode.port.postMessage({ type: "unlink", path: name });
    }
}

function removeAttachedFile(name) {
    if (!name) return;
    const cleanName = name.trim();
    const idx = attachedFiles.findIndex(f => f.name === cleanName);
    if (idx !== -1) {
        attachedFiles.splice(idx, 1);
        removeVirtualFile(cleanName);
        updateAttachedFilesUI();
        printToTerminal(`Removed [${cleanName}] from virtual filesystem`, 'system');
        if (typeof centerSpan !== "undefined" && centerSpan && centerSpan.innerText.includes(cleanName)) {
            centerSpan.innerText = "";
        }
    } else {
        printToTerminal(`File not found: [${cleanName}]`, 'error');
    }
}

function updateAttachedFilesUI() {
    const filesToggle = document.getElementById('files-toggle');
    const tray = document.getElementById('attached-files-tray');
    const list = document.getElementById('attached-files-list');
    if (!filesToggle || !tray || !list) return;

    filesToggle.style.display = 'inline-flex';
    filesToggle.textContent = `Files:${attachedFiles.length}`;
    filesToggle.title = `${attachedFiles.length} attached file(s) - click to show/hide`;

    list.innerHTML = '';
    if (attachedFiles.length === 0) {
        const emptyDiv = document.createElement('div');
        emptyDiv.className = 'attached-files-empty';
        emptyDiv.innerHTML = `
            <span>No attached files yet.</span>
            <button class="editor-btn tray-add-btn" id="empty-add-btn">+ CHOOSE FILE</button>
            <span class="drag-hint">or drag & drop files here</span>
        `;
        list.appendChild(emptyDiv);
        const emptyBtn = emptyDiv.querySelector('#empty-add-btn');
        if (emptyBtn) {
            emptyBtn.addEventListener('click', (e) => {
                e.stopPropagation();
                addFileViaDialog();
            });
        }
        return;
    }

    attachedFiles.forEach(file => {
        const item = document.createElement('div');
        item.className = 'attached-file-item';
        item.title = `Click filename to copy [${file.name}] to clipboard`;
        const icon = file.type === 'wav' ? '🔊' : (file.type === 'zip' ? '📦' : '📄');
        const lower = (file.name || '').toLowerCase();
        const canLoad = lower.endsWith('.zip') || lower.endsWith('.sk') || /\.(wav|mp3|flac|ogg|aif|aiff)$/i.test(lower);
        const loadLbl = lower.endsWith('.zip') ? 'Load' : (lower.endsWith('.sk') ? 'Run' : '→Wave');
        item.innerHTML = `
            <span class="file-chip-icon">${icon}</span>
            <span class="file-chip-name">[${escapeHtml(file.name)}]</span>
            <span class="file-chip-size">(${formatFileSize(file.size)})</span>
            ${canLoad ? `<button class="file-act-btn file-load-btn" title="Load / execute ${escapeHtml(file.name)}">${loadLbl}</button>` : ''}
            <button class="file-act-btn file-dl-btn" title="Download ${escapeHtml(file.name)}">&darr;</button>
            <button class="file-remove-btn" title="Remove ${escapeHtml(file.name)}">&times;</button>
        `;

        item.addEventListener('click', (e) => {
            if (e.target.closest('button')) return;
            e.stopPropagation();
            copyFileNameToClipboard(file.name, item);
        });

        const loadBtn = item.querySelector('.file-load-btn');
        if (loadBtn) {
            loadBtn.addEventListener('click', (e) => {
                e.stopPropagation();
                runAttachedFileAction(file);
            });
        }

        const dlBtn = item.querySelector('.file-dl-btn');
        if (dlBtn) {
            dlBtn.addEventListener('click', (e) => {
                e.stopPropagation();
                downloadAttachedVirtualFile(file.name);
            });
        }

        const removeBtn = item.querySelector('.file-remove-btn');
        if (removeBtn) {
            removeBtn.addEventListener('click', (e) => {
                e.stopPropagation();
                removeAttachedFile(file.name);
            });
        }

        list.appendChild(item);
    });

    const addChip = document.createElement('button');
    addChip.className = 'attached-file-add-chip';
    addChip.title = 'Add another file to virtual filesystem';
    addChip.textContent = '+ ADD FILE';
    addChip.addEventListener('click', (e) => {
        e.stopPropagation();
        addFileViaDialog();
    });
    list.appendChild(addChip);
}

function toggleFilesTray(forceState) {
    const tray = document.getElementById('attached-files-tray');
    const filesToggle = document.getElementById('files-toggle');
    if (!tray) return;
    const isOpen = typeof forceState === 'boolean' ? forceState : !tray.classList.contains('tray-open');
    if (isOpen) {
        tray.classList.add('tray-open');
        if (filesToggle) filesToggle.classList.add('active');
    } else {
        tray.classList.remove('tray-open');
        if (filesToggle) filesToggle.classList.remove('active');
    }
}

const filesToggle = document.getElementById('files-toggle');
if (filesToggle) {
    filesToggle.addEventListener('click', (e) => {
        e.stopPropagation();
        toggleFilesTray();
    });
}

const trayAddBtn = document.getElementById('tray-add-btn');
if (trayAddBtn) {
    trayAddBtn.addEventListener('click', (e) => {
        e.stopPropagation();
        addFileViaDialog();
    });
}

const trayCloseBtn = document.getElementById('tray-close-btn');
if (trayCloseBtn) {
    trayCloseBtn.addEventListener('click', (e) => {
        e.stopPropagation();
        toggleFilesTray(false);
    });
}

// Window Drag and Drop file handler
window.addEventListener('dragover', (e) => {
    e.preventDefault();
    e.dataTransfer.dropEffect = 'copy';
});

window.addEventListener('drop', async (e) => {
    e.preventDefault();
    if (!e.dataTransfer.files || !e.dataTransfer.files.length) return;
    await loadLocalFilesSmart(e.dataTransfer.files, { loadAudioToWaves: true, showTray: false });
    cmdInput.focus();
});

// ==========================================
// Editor Split Screen & Persistent Scratchpad
// ==========================================
const editorPane = document.getElementById('editor-pane');
const splitDivider = document.getElementById('split-divider');
const editorTextarea = document.getElementById('editor-textarea');
const splitToggle = document.getElementById('split-toggle');
const editorRunBtn = document.getElementById('editor-run-btn');
const editorCopyBtn = document.getElementById('editor-copy-btn');
const editorClearBtn = document.getElementById('editor-clear-btn');
const editorCloseBtn = document.getElementById('editor-close-btn');

function initEditorSplit() {
    // 1. Restore persistent content
    const savedContent = localStorage.getItem('skred_editor_content');
    if (savedContent !== null && editorTextarea) {
        editorTextarea.value = savedContent;
    }

    // 2. Restore persistent height
    const savedHeight = parseInt(localStorage.getItem('skred_editor_height'), 10);
    if (savedHeight && savedHeight >= 60 && editorPane) {
        editorPane.style.height = `${savedHeight}px`;
    }

    // 3. Restore open/close state
    // Default open on desktop unless user explicitly closed it
    const savedOpen = localStorage.getItem('skred_editor_open');
    const shouldOpen = savedOpen === '1' || (savedOpen === null && window.innerWidth >= 600);
    toggleEditorSplit(shouldOpen);

    // Save content on edit
    if (editorTextarea) {
        editorTextarea.addEventListener('input', () => {
            localStorage.setItem('skred_editor_content', editorTextarea.value);
        });

        // Tab key inserts 2 spaces; Ctrl/Cmd+Enter executes
        editorTextarea.addEventListener('keydown', (e) => {
            if ((e.ctrlKey || e.metaKey) && e.key === 'Enter') {
                e.preventDefault();
                executeEditorCode();
            } else if (e.key === 'Tab') {
                e.preventDefault();
                const start = editorTextarea.selectionStart;
                const end = editorTextarea.selectionEnd;
                const val = editorTextarea.value;
                editorTextarea.value = val.substring(0, start) + "  " + val.substring(end);
                editorTextarea.selectionStart = editorTextarea.selectionEnd = start + 2;
                localStorage.setItem('skred_editor_content', editorTextarea.value);
            }
        });
    }

    // Toolbar buttons
    if (editorRunBtn) {
        editorRunBtn.addEventListener('click', (e) => {
            e.stopPropagation();
            executeEditorCode();
        });
    }

    if (editorCopyBtn) {
        editorCopyBtn.addEventListener('click', (e) => {
            e.stopPropagation();
            const text = editorTextarea.value;
            if (!text) return;
            if (navigator.clipboard && navigator.clipboard.writeText) {
                navigator.clipboard.writeText(text);
            } else {
                fallbackCopyText(text);
            }
            editorCopyBtn.textContent = 'COPIED!';
            setTimeout(() => { editorCopyBtn.textContent = 'COPY'; }, 1000);
            printToTerminal("Copied scratchpad contents to clipboard", "system");
        });
    }

    if (editorClearBtn) {
        editorClearBtn.addEventListener('click', (e) => {
            e.stopPropagation();
            if (!editorTextarea.value.trim() || confirm("Clear editor scratchpad?")) {
                editorTextarea.value = "";
                localStorage.setItem('skred_editor_content', "");
                editorTextarea.focus();
            }
        });
    }

    if (editorCloseBtn) {
        editorCloseBtn.addEventListener('click', (e) => {
            e.stopPropagation();
            toggleEditorSplit(false);
        });
    }

    if (splitToggle) {
        splitToggle.addEventListener('click', (e) => {
            e.stopPropagation();
            toggleEditorSplit();
        });
    }

    // Movable Divider Dragging
    if (splitDivider) {
        let isDragging = false;
        let startY = 0;
        let startHeight = 0;

        splitDivider.addEventListener('pointerdown', (e) => {
            isDragging = true;
            startY = e.clientY;
            startHeight = editorPane.offsetHeight;
            splitDivider.setPointerCapture(e.pointerId);
            document.body.style.cursor = 'row-resize';
            document.body.style.userSelect = 'none';
        });

        splitDivider.addEventListener('pointermove', (e) => {
            if (!isDragging) return;
            const deltaY = e.clientY - startY;
            const minHeight = 60;
            const maxHeight = Math.max(100, window.innerHeight - 150);
            const targetHeight = Math.min(Math.max(startHeight + deltaY, minHeight), maxHeight);
            editorPane.style.height = `${targetHeight}px`;
        });

        const endDrag = (e) => {
            if (!isDragging) return;
            isDragging = false;
            try { splitDivider.releasePointerCapture(e.pointerId); } catch (err) {}
            document.body.style.cursor = '';
            document.body.style.userSelect = '';
            localStorage.setItem('skred_editor_height', editorPane.offsetHeight);
        };

        splitDivider.addEventListener('pointerup', endDrag);
        splitDivider.addEventListener('pointercancel', endDrag);

        splitDivider.addEventListener('dblclick', () => {
            editorPane.style.height = '220px';
            localStorage.setItem('skred_editor_height', '220');
        });
    }

    // Global keyboard shortcuts (Ctrl+~ / Ctrl+` to toggle REPL, Ctrl+E / Cmd+E to toggle editor, Escape to return/close)
    document.addEventListener('keydown', (e) => {
        if ((e.ctrlKey || e.metaKey) && !e.altKey && (e.code === 'Backquote' || e.key === '`' || e.key === '~')) {
            e.preventDefault();
            if (typeof togglePlayOnlyRepl === 'function') togglePlayOnlyRepl();
            return;
        }
        if (typeof playOnlyMode !== 'undefined' && playOnlyMode) {
            if (e.key === 'Escape' && document.body.classList.contains('play-only-repl-open')) {
                e.preventDefault();
                if (typeof togglePlayOnlyRepl === 'function') togglePlayOnlyRepl(false);
            }
            return;
        }
        if ((e.ctrlKey || e.metaKey) && (e.key === 'e' || e.key === 'E')) {
            e.preventDefault();
            if (document.activeElement === editorTextarea) {
                const rp = document.getElementById('repl-pane');
                if (rp && rp.classList.contains('repl-hidden')) {
                    rp.classList.remove('repl-hidden');
                    if (typeof window._syncWorkspaceDockClasses === 'function') window._syncWorkspaceDockClasses();
                }
                if (rp && rp.classList.contains('repl-floating') && typeof bringPanelToFront === 'function') {
                    bringPanelToFront(rp);
                }
                cmdInput.focus();
            } else {
                if (editorPane.classList.contains('editor-hidden')) {
                    toggleEditorSplit(true);
                }
                editorTextarea.focus();
            }
        } else if (e.key === 'Escape' && document.activeElement === editorTextarea) {
            e.preventDefault();
            cmdInput.focus();
        }
    });
}

function toggleEditorSplit(forceOpen) {
    if (!editorPane || !splitDivider) return;
    const isCurrentlyHidden = editorPane.classList.contains('editor-hidden');
    const open = typeof forceOpen === 'boolean' ? forceOpen : isCurrentlyHidden;

    if (open) {
        editorPane.classList.remove('editor-hidden');
        splitDivider.classList.remove('divider-hidden');
        if (splitToggle) splitToggle.classList.add('active');
        localStorage.setItem('skred_editor_open', '1');
    } else {
        editorPane.classList.add('editor-hidden');
        splitDivider.classList.add('divider-hidden');
        if (splitToggle) splitToggle.classList.remove('active');
        localStorage.setItem('skred_editor_open', '0');
        const rp = document.getElementById('repl-pane');
        if (!rp || !rp.classList.contains('repl-hidden')) cmdInput.focus();
    }
    if (typeof window._syncWorkspaceDockClasses === 'function') window._syncWorkspaceDockClasses();
}

function executeEditorCode() {
    if (!ensureBooted()) return;
    markUserReplAction();
    let text = "";
    if (editorTextarea.selectionStart !== editorTextarea.selectionEnd) {
        text = editorTextarea.value.substring(editorTextarea.selectionStart, editorTextarea.selectionEnd);
    } else {
        // Run current line if cursor on non-empty line, else entire text
        const cursor = editorTextarea.selectionStart;
        const val = editorTextarea.value;
        const lineStart = val.lastIndexOf('\n', cursor - 1) + 1;
        let lineEnd = val.indexOf('\n', cursor);
        if (lineEnd === -1) lineEnd = val.length;
        const currentLine = val.substring(lineStart, lineEnd).trim();
        if (currentLine && !currentLine.startsWith('#') && !currentLine.startsWith('//')) {
            text = currentLine;
        } else {
            text = val;
        }
    }

    text = text.trim();
    if (!text) return;

    if (!text.includes('\n') && (text.startsWith('-') || text.startsWith('.') || text.includes('/share') || text.includes('/load') || text === 'reset')) {
        printToTerminal(text, 'dim');
        processCommand(text);
        return;
    }

    printToTerminal(text, 'dim');
    sendSkredCommand(text);
}

const GIT_DEMO_FALLBACK = [
    "v7_granular_eltro.sk",
    "v7_tts_eltro.sk",
    "i_feel_love.sk",
    "run_to_the_sun.sk",
    "kontrol_808.sk",
    "v6_recipes_showcase.sk",
    "v6_fm_ratios.sk",
    "v6_showcase.sk",
    "algorave-live.sk",
    "electric_sun.sk",
    "gen-drum-demo.sk",
    "gen-synth-demo.sk",
    "good_life.sk",
    "hammer_the_signal.sk",
    "monster_groove.sk",
    "moroder_groove.sk",
    "rad-disco.sk"
];

function ensureGitDemoModal() {
    let modal = document.getElementById('git-demo-modal');
    if (modal) return modal;
    modal = document.createElement('div');
    modal.id = 'git-demo-modal';
    modal.style.cssText = 'position:fixed;inset:0;z-index:9999;background:rgba(0,0,0,0.72);display:none;align-items:center;justify-content:center;padding:16px;';
    modal.innerHTML = `
      <div style="background:#161b22;color:#e6edf3;border:1px solid #30363d;border-radius:10px;max-width:460px;width:100%;padding:18px;font-family:var(--main-font);box-shadow:0 12px 36px rgba(0,0,0,0.6);">
        <div style="font-size:15px;font-weight:bold;margin-bottom:8px;color:#58a6ff;">Load Demo from octetta/sk3 (demos/)</div>
        <div style="background:#2d1619;border:1px solid #f85149;color:#ffb4ae;padding:10px;border-radius:6px;font-size:12px;line-height:1.45;margin-bottom:12px;">
          Warning: Loading a GitHub demo will <strong>totally reset</strong> your current sk3 session (clearing all voices, patterns, macros, and wavetables).
        </div>
        <label for="git-demo-select" style="display:block;font-size:12px;color:#8b949e;margin-bottom:6px;">Select demo (.sk):</label>
        <select id="git-demo-select" style="width:100%;padding:8px;background:#0d1117;color:#e6edf3;border:1px solid #30363d;border-radius:6px;font-family:var(--main-font);font-size:13px;margin-bottom:12px;"></select>
        <div id="git-demo-status" style="font-size:12px;color:#8b949e;min-height:16px;margin-bottom:12px;"></div>
        <div style="display:flex;justify-content:flex-end;gap:10px;">
          <button id="git-demo-cancel" type="button" style="padding:7px 14px;background:#21262d;color:#e6edf3;border:1px solid #30363d;border-radius:6px;cursor:pointer;font-family:var(--main-font);">No (Cancel)</button>
          <button id="git-demo-confirm" type="button" style="padding:7px 14px;background:#da3633;color:#fff;border:1px solid #f85149;border-radius:6px;cursor:pointer;font-family:var(--main-font);font-weight:bold;">Yes, Reset &amp; Load</button>
        </div>
      </div>
    `;
    document.body.appendChild(modal);

    const close = () => { modal.style.display = 'none'; cmdInput.focus(); };
    modal.querySelector('#git-demo-cancel').addEventListener('click', close);
    modal.addEventListener('click', (e) => { if (e.target === modal) close(); });
    modal.addEventListener('keydown', (e) => { if (e.key === 'Escape') close(); });

    modal.querySelector('#git-demo-confirm').addEventListener('click', async () => {
        const sel = modal.querySelector('#git-demo-select');
        const statusEl = modal.querySelector('#git-demo-status');
        const confirmBtn = modal.querySelector('#git-demo-confirm');
        const name = sel.value;
        if (!name) return;
        confirmBtn.disabled = true;
        statusEl.textContent = `Fetching ${name} from GitHub...`;
        try {
            const rawUrl = `https://raw.githubusercontent.com/octetta/sk3/main/demos/${encodeURIComponent(name)}`;
            const resp = await fetch(rawUrl);
            if (!resp.ok) throw new Error(`HTTP ${resp.status}`);
            const text = await resp.text();
            sessionStorage.setItem('skred_git_pending', JSON.stringify({ name, text }));
            window.location.reload();
        } catch (err) {
            statusEl.textContent = `Fetch failed: ${err.message || err}`;
            confirmBtn.disabled = false;
        }
    });
    return modal;
}

async function openGitDemoDialog(preselect) {
    const modal = ensureGitDemoModal();
    const sel = modal.querySelector('#git-demo-select');
    const statusEl = modal.querySelector('#git-demo-status');
    const confirmBtn = modal.querySelector('#git-demo-confirm');
    confirmBtn.disabled = false;
    sel.innerHTML = '<option value="">Loading demos list...</option>';
    statusEl.textContent = 'Querying GitHub octetta/sk3/demos...';
    modal.style.display = 'flex';

    let files = [];
    try {
        const resp = await fetch('https://api.github.com/repos/octetta/sk3/contents/demos?ref=main');
        if (resp.ok) {
            const items = await resp.json();
            if (Array.isArray(items)) {
                files = items.filter(it => it && it.type === 'file' && it.name && it.name.endsWith('.sk'))
                             .map(it => it.name)
                             .sort();
            }
        }
    } catch (_) {}

    if (files.length === 0) {
        files = GIT_DEMO_FALLBACK.slice();
        statusEl.textContent = 'Using built-in demo list (GitHub API unavailable/rate-limited).';
    } else {
        statusEl.textContent = `${files.length} demos available from octetta/sk3/demos.`;
    }

    sel.innerHTML = '';
    for (const f of files) {
        const opt = document.createElement('option');
        opt.value = f;
        opt.textContent = f;
        if (preselect && f.toLowerCase() === preselect.toLowerCase()) opt.selected = true;
        sel.appendChild(opt);
    }
    sel.focus();
}

function checkPendingGitDemo() {
    const raw = sessionStorage.getItem('skred_git_pending');
    if (!raw) return;
    sessionStorage.removeItem('skred_git_pending');
    let payload = null;
    try { payload = JSON.parse(raw); } catch (_) {}
    if (!payload || !payload.name || typeof payload.text !== 'string') return;

    const runPayload = () => {
        if (!ensureBooted()) {
            setTimeout(runPayload, 200);
            return;
        }
        const bytes = new TextEncoder().encode(payload.text);
        const runCmd = `[${payload.name}] /ls`;
        const postedToWorklet = writeVirtualFile(payload.name, bytes, runCmd);
        if (!postedToWorklet) {
            sendSkredCommand(runCmd);
        }
        printToTerminal(`Loaded [${payload.name}] from octetta/sk3/demos (${bytes.length} bytes).`, 'info');
        if (typeof scheduleSeqSnapshot === 'function') scheduleSeqSnapshot(350);
        if (workletAudioContext && workletAudioContext.state === 'suspended') {
            printToTerminal('Click or focus the terminal to unlock browser audio.', 'system');
        }
    };
    setTimeout(runPayload, 350);
}

// --- AI COPILOT DRAWER (hidden/disabled for now) ---
const AI_COPILOT_ENABLED = false;
let aiLogBuffer = [];
let aiLogCapturing = false;
function aiCaptureLog(text) {
    if (aiLogCapturing && text) aiLogBuffer.push(text);
}

const AI_SYSTEM_PROMPT = `You are an expert sk3 (Skode) sound designer and livecoding assistant controlling a live WebAssembly sk3 v5.3.2 engine via the run_skode(cmd) tool.
Prefer 'atom num1 num2 ...' order (e.g. 'gen! 100 [drum:kick]', 'V -3', 'scene_cue 0', 'scene_now 0').
Key sk3 reference:
- Global: M <bpm> <steps_per_bar>, V <db>, -panic (silence all)
- Voices: v<n>, w0(sine)/w1(pulse)/w2(saw-)/w3(saw+)/w4(tri)/w5(noise) or gen! <slot>=100+ [drum:kick|snare|hat|clap|tom|cowbell|rim|clave], f<hz>/n<midi>, a<db>, p<pan>, t<a>,<d>,<s>,<r>, j1,1 k<hz> q<res> jd<drive>, pw<0..1>, c <line> <depth>, ds <amt>, l1 (gate on) / l0 (off)
- Streams: [ C2 Eb2 G2 Bb2 ] n>d /SS <id>, or /SG <id> <min> <max> [step]
- Patterns: y<n> %1 yl <len> [v<n> i&0] X: 0 15 | ( 0 4 8 12 ) [v0 l1] X> | [label] yt | y<n> zq 1/0 | y<n> z1/z0
- Scenes: ( 0 1 2 -1 -1 -1 -1 -1 ) scene_define <id>, [label] st <id>, scene_cue <id>, scene_now <id>
- Inspect: v<n> ?, y<n> ys, Z?, z?? (running patterns), scene_show
Keep explanations brief and run commands directly with run_skode. Always ensure audio is audible and not clipping.`;

const AI_DEFAULT_CFG = {
    provider: 'ollama',
    endpoint: 'http://localhost:11434/v1/chat/completions',
    model: 'qwen2.5-coder:7b',
    apiKey: ''
};

function loadAiCfg() {
    try {
        return Object.assign({}, AI_DEFAULT_CFG, JSON.parse(localStorage.getItem('skred_ai_cfg') || '{}'));
    } catch (_) { return Object.assign({}, AI_DEFAULT_CFG); }
}

function saveAiCfg(cfg) {
    try { localStorage.setItem('skred_ai_cfg', JSON.stringify(cfg)); } catch (_) {}
}

let aiChatHistory = [];

function ensureAiDrawer() {
    let drawer = document.getElementById('ai-copilot-drawer');
    if (drawer) return drawer;
    drawer = document.createElement('div');
    drawer.id = 'ai-copilot-drawer';
    drawer.style.cssText = 'position:fixed;right:12px;bottom:42px;width:410px;max-width:calc(100vw - 24px);height:520px;max-height:calc(100vh - 80px);background:#161b22;color:#e6edf3;border:1px solid #30363d;border-radius:10px;display:none;flex-direction:column;z-index:1220;font-family:var(--main-font);box-shadow:0 12px 32px rgba(0,0,0,0.65);overflow:hidden;';
    drawer.innerHTML = `
      <div style="display:flex;align-items:center;justify-content:space-between;padding:8px 10px;background:#0d1117;border-bottom:1px solid #30363d;">
        <strong style="font-size:12px;color:#58a6ff;">sk3 AI Copilot</strong>
        <div style="display:flex;gap:6px;">
          <button id="ai-panic-btn" type="button" title="Silence all voices" style="padding:2px 7px;background:#5a1e1e;color:#ffb4ae;border:1px solid #f85149;border-radius:4px;cursor:pointer;font-size:11px;font-family:var(--main-font);">Panic</button>
          <button id="ai-cfg-toggle" type="button" style="padding:2px 7px;background:#21262d;color:#e6edf3;border:1px solid #30363d;border-radius:4px;cursor:pointer;font-size:11px;font-family:var(--main-font);">Cfg</button>
          <button id="ai-clear-btn" type="button" style="padding:2px 7px;background:#21262d;color:#e6edf3;border:1px solid #30363d;border-radius:4px;cursor:pointer;font-size:11px;font-family:var(--main-font);">Clear</button>
          <button id="ai-close-btn" type="button" style="padding:2px 7px;background:#21262d;color:#e6edf3;border:1px solid #30363d;border-radius:4px;cursor:pointer;font-size:11px;font-family:var(--main-font);">&times;</button>
        </div>
      </div>
      <div id="ai-cfg-panel" style="display:none;padding:8px 10px;background:#0d1117;border-bottom:1px solid #30363d;font-size:11px;">
        <div style="display:grid;grid-template-columns:86px 1fr;gap:6px;align-items:center;">
          <label>Provider</label>
          <select id="ai-provider" style="background:#161b22;color:#e6edf3;border:1px solid #30363d;border-radius:4px;padding:3px;font-family:var(--main-font);">
            <option value="ollama">Ollama / OpenAI-compat</option>
            <option value="openai">OpenAI</option>
            <option value="anthropic">Anthropic</option>
            <option value="gemini">Gemini</option>
          </select>
          <label>Endpoint</label>
          <input id="ai-endpoint" type="text" style="background:#161b22;color:#e6edf3;border:1px solid #30363d;border-radius:4px;padding:3px 5px;font-family:var(--main-font);" />
          <label>Model</label>
          <input id="ai-model" type="text" style="background:#161b22;color:#e6edf3;border:1px solid #30363d;border-radius:4px;padding:3px 5px;font-family:var(--main-font);" />
          <label>API Key</label>
          <input id="ai-key" type="password" placeholder="optional for local Ollama" style="background:#161b22;color:#e6edf3;border:1px solid #30363d;border-radius:4px;padding:3px 5px;font-family:var(--main-font);" />
        </div>
      </div>
      <div id="ai-messages" style="flex:1;overflow-y:auto;padding:10px;font-size:12px;line-height:1.45;display:flex;flex-direction:column;gap:8px;">
        <div style="color:#8b949e;">Ask me to build a synth, drum groove, or tweak the running sk3 engine (e.g. "build a 128 BPM acid bassline on v5 and queue it"). Configure Ollama/API key in <b>Cfg</b>.</div>
      </div>
      <form id="ai-form" style="display:flex;gap:6px;padding:8px;border-top:1px solid #30363d;background:#0d1117;">
        <input id="ai-input" type="text" placeholder="Ask AI to control sk3..." autocomplete="off" style="flex:1;background:#161b22;color:#e6edf3;border:1px solid #30363d;border-radius:6px;padding:7px 9px;font-family:var(--main-font);font-size:12px;" />
        <button id="ai-send-btn" type="submit" style="padding:7px 12px;background:#238636;color:#fff;border:1px solid #2ea043;border-radius:6px;cursor:pointer;font-family:var(--main-font);font-weight:bold;font-size:12px;">Send</button>
      </form>
    `;
    document.body.appendChild(drawer);

    const cfg = loadAiCfg();
    const provEl = drawer.querySelector('#ai-provider');
    const epEl = drawer.querySelector('#ai-endpoint');
    const modEl = drawer.querySelector('#ai-model');
    const keyEl = drawer.querySelector('#ai-key');
    provEl.value = cfg.provider;
    epEl.value = cfg.endpoint;
    modEl.value = cfg.model;
    keyEl.value = cfg.apiKey;

    const persist = () => saveAiCfg({ provider: provEl.value, endpoint: epEl.value.trim(), model: modEl.value.trim(), apiKey: keyEl.value.trim() });
    provEl.addEventListener('change', () => {
        if (provEl.value === 'ollama') { epEl.value = 'http://localhost:11434/v1/chat/completions'; modEl.value = 'qwen2.5-coder:7b'; }
        else if (provEl.value === 'openai') { epEl.value = 'https://api.openai.com/v1/chat/completions'; modEl.value = 'gpt-4o-mini'; }
        else if (provEl.value === 'anthropic') { epEl.value = 'https://api.anthropic.com/v1/messages'; modEl.value = 'claude-3-5-sonnet-latest'; }
        else if (provEl.value === 'gemini') { epEl.value = 'https://generativelanguage.googleapis.com/v1beta/models'; modEl.value = 'gemini-3.5-flash-lite'; }
        persist();
    });
    epEl.addEventListener('input', persist);
    modEl.addEventListener('input', persist);
    keyEl.addEventListener('input', persist);
    epEl.addEventListener('change', persist);
    modEl.addEventListener('change', persist);
    keyEl.addEventListener('change', persist);

    drawer.querySelector('#ai-close-btn').addEventListener('click', () => toggleAiDrawer(false));
    drawer.querySelector('#ai-cfg-toggle').addEventListener('click', () => {
        const p = drawer.querySelector('#ai-cfg-panel');
        p.style.display = p.style.display === 'none' ? 'block' : 'none';
    });
    drawer.querySelector('#ai-clear-btn').addEventListener('click', () => {
        aiChatHistory = [];
        drawer.querySelector('#ai-messages').innerHTML = '';
    });
    drawer.querySelector('#ai-panic-btn').addEventListener('click', () => processCommand('-panic'));
    drawer.querySelector('#ai-form').addEventListener('submit', (e) => {
        e.preventDefault();
        const inp = drawer.querySelector('#ai-input');
        const txt = inp.value.trim();
        if (!txt) return;
        inp.value = '';
        runAiTurn(txt);
    });
    return drawer;
}

function toggleAiDrawer(force) {
    if (!AI_COPILOT_ENABLED) return;
    const drawer = ensureAiDrawer();
    const btn = document.getElementById('ai-toggle');
    const show = typeof force === 'boolean' ? force : (drawer.style.display === 'none');
    drawer.style.display = show ? 'flex' : 'none';
    if (btn) btn.classList.toggle('active', show);
    if (show) drawer.querySelector('#ai-input').focus();
}

function appendAiMsg(role, text) {
    const box = ensureAiDrawer().querySelector('#ai-messages');
    const div = document.createElement('div');
    const bg = role === 'user' ? '#1f2937' : (role === 'tool' ? '#0d1117' : '#1b2330');
    const fg = role === 'tool' ? '#7ee787' : '#e6edf3';
    div.style.cssText = `background:${bg};color:${fg};padding:6px 8px;border-radius:6px;border:1px solid #30363d;white-space:pre-wrap;word-break:break-word;`;
    div.textContent = text;
    box.appendChild(div);
    box.scrollTop = box.scrollHeight;
}

async function execSkodeForAi(cmd) {
    if (!ensureBooted()) return "Engine not booted yet (click terminal to unlock audio).";
    aiLogBuffer = [];
    aiLogCapturing = true;
    printToTerminal(`[AI] ${cmd}`, 'dim');
    const lines = String(cmd).split('\n').map(s => s.trim()).filter(Boolean);
    for (const ln of lines) sendSkredCommand(ln);
    await new Promise(r => setTimeout(r, 120));
    aiLogCapturing = false;
    return aiLogBuffer.length ? aiLogBuffer.join('\n') : '(ok, no log output)';
}

async function callAiModel(cfg, messages) {
    const toolDef = {
        name: 'run_skode',
        description: 'Execute Skode commands on the live sk3 engine and return any output/query logs.',
        parameters: {
            type: 'object',
            properties: { cmd: { type: 'string', description: 'Skode commands to execute (newline or semicolon separated)' } },
            required: ['cmd']
        }
    };
    if (cfg.provider === 'anthropic') {
        const resp = await fetch(cfg.endpoint, {
            method: 'POST',
            headers: { 'content-type': 'application/json', 'x-api-key': cfg.apiKey, 'anthropic-version': '2023-06-01', 'anthropic-dangerous-direct-browser-access': 'true' },
            body: JSON.stringify({ model: cfg.model, max_tokens: 1024, system: AI_SYSTEM_PROMPT, tools: [{ name: toolDef.name, description: toolDef.description, input_schema: toolDef.parameters }], messages })
        });
        if (!resp.ok) throw new Error(`HTTP ${resp.status}: ${await resp.text()}`);
        const d = await resp.json();
        const textParts = (d.content || []).filter(c => c.type === 'text').map(c => c.text).join('\n');
        const calls = (d.content || []).filter(c => c.type === 'tool_use').map(c => ({ id: c.id, name: c.name, args: c.input || {} }));
        return { text: textParts, calls, rawAssistant: { role: 'assistant', content: d.content }, format: 'anthropic' };
    }
    if (cfg.provider === 'gemini') {
        if (!cfg.apiKey) throw new Error('Gemini API key is empty — open Cfg and paste your key.');
        let baseEp = cfg.endpoint.replace(/\/+$/, '');
        if (baseEp.endsWith(':generateContent')) baseEp = baseEp.replace(/\/[^/]+:generateContent$/, '');
        const modelsIdx = baseEp.indexOf('/models');
        if (modelsIdx !== -1) baseEp = baseEp.slice(0, modelsIdx + '/models'.length);
        const cleanModel = cfg.model.replace(/^models\//, '').replace(/:generateContent$/, '');
        const url = `${baseEp}/${encodeURIComponent(cleanModel)}:generateContent?key=${encodeURIComponent(cfg.apiKey)}`;
        const contents = messages.map(m => ({ role: m.role === 'assistant' ? 'model' : 'user', parts: typeof m.content === 'string' ? [{ text: m.content }] : m.content }));
        const resp = await fetch(url, {
            method: 'POST',
            mode: 'cors',
            credentials: 'omit',
            headers: { 'content-type': 'application/json' },
            body: JSON.stringify({ systemInstruction: { parts: [{ text: AI_SYSTEM_PROMPT }] }, contents, tools: [{ functionDeclarations: [toolDef] }] })
        });
        if (!resp.ok) throw new Error(`HTTP ${resp.status}: ${await resp.text()}`);
        const d = await resp.json();
        const parts = (d.candidates && d.candidates[0] && d.candidates[0].content && d.candidates[0].content.parts) || [];
        const textParts = parts.filter(p => p.text).map(p => p.text).join('\n');
        const calls = parts.filter(p => p.functionCall).map((p, idx) => ({ id: `g_${idx}`, name: p.functionCall.name, args: p.functionCall.args || {} }));
        return { text: textParts, calls, rawAssistant: { role: 'assistant', content: parts }, format: 'gemini' };
    }
    const headers = { 'content-type': 'application/json' };
    if (cfg.apiKey) headers['authorization'] = `Bearer ${cfg.apiKey}`;
    const resp = await fetch(cfg.endpoint, {
        method: 'POST',
        headers,
        body: JSON.stringify({ model: cfg.model, messages: [{ role: 'system', content: AI_SYSTEM_PROMPT }, ...messages], tools: [{ type: 'function', function: toolDef }] })
    });
    if (!resp.ok) throw new Error(`HTTP ${resp.status}: ${await resp.text()}`);
    const d = await resp.json();
    const msg = (d.choices && d.choices[0] && d.choices[0].message) || {};
    const calls = (msg.tool_calls || []).map(tc => ({ id: tc.id, name: tc.function.name, args: JSON.parse(tc.function.arguments || '{}') }));
    return { text: msg.content || '', calls, rawAssistant: msg, format: 'openai' };
}

async function runAiTurn(userText) {
    const drawer = ensureAiDrawer();
    const sendBtn = drawer.querySelector('#ai-send-btn');
    const cfg = loadAiCfg();
    appendAiMsg('user', userText);
    aiChatHistory.push({ role: 'user', content: userText });
    sendBtn.disabled = true;
    try {
        for (let step = 0; step < 8; step++) {
            const res = await callAiModel(cfg, aiChatHistory);
            aiChatHistory.push(res.rawAssistant);
            if (res.text) appendAiMsg('assistant', res.text);
            if (!res.calls || res.calls.length === 0) break;
            if (res.format === 'anthropic') {
                const results = [];
                for (const c of res.calls) {
                    const cmd = (c.args && c.args.cmd) || '';
                    appendAiMsg('tool', `> ${cmd}`);
                    const out = await execSkodeForAi(cmd);
                    results.push({ type: 'tool_result', tool_use_id: c.id, content: out });
                }
                aiChatHistory.push({ role: 'user', content: results });
            } else if (res.format === 'gemini') {
                const results = [];
                for (const c of res.calls) {
                    const cmd = (c.args && c.args.cmd) || '';
                    appendAiMsg('tool', `> ${cmd}`);
                    const out = await execSkodeForAi(cmd);
                    results.push({ functionResponse: { name: c.name, response: { output: out } } });
                }
                aiChatHistory.push({ role: 'user', content: results });
            } else {
                for (const c of res.calls) {
                    const cmd = (c.args && c.args.cmd) || '';
                    appendAiMsg('tool', `> ${cmd}`);
                    const out = await execSkodeForAi(cmd);
                    aiChatHistory.push({ role: 'tool', tool_call_id: c.id, content: out });
                }
            }
        }
    } catch (err) {
        appendAiMsg('assistant', `Error: ${err.message || err}`);
    } finally {
        sendBtn.disabled = false;
    }
}

const aiToggleBtn = document.getElementById('ai-toggle');
if (aiToggleBtn) aiToggleBtn.addEventListener('click', () => toggleAiDrawer());

// --- Lightweight Oscilloscope / Stereo XY Scope (zero worklet overhead) ---

function formatScopeZoomLabel(z) {
    if (z === 0.0625) return '1/16x';
    if (z === 0.125) return '1/8x';
    if (z === 0.25) return '1/4x';
    return `${z}x`;
}

function getScopeTapLabel() {
    if (scopeTapSource === 1) return `v${scopeTapIndex}`;
    if (scopeTapSource === 2) return `dly${scopeTapIndex}`;
    if (scopeTapSource === 3) return `trk${scopeTapIndex}`;
    if (scopeTapSource === 4) return 'in';
    return '';
}

function applyScopeTapSource() {
    if (useWorklet && workletReady && workletNode) {
        workletNode.port.postMessage({ type: 'scope_tap', source: scopeTapSource | 0, index: scopeTapIndex | 0 });
    } else if (typeof Module !== 'undefined' && Module && typeof Module._skred_scope_tap_set === 'function') {
        Module._skred_scope_tap_set(scopeTapSource | 0, scopeTapIndex | 0);
    }
    scopeWasSilent = false;
    updateScopeTitle();
}

function updateScopeTitle() {
    const title = document.getElementById('scope-title');
    const timeSel = document.getElementById('scope-time-select');
    if (timeSel && String(scopeZoom) !== timeSel.value) {
        timeSel.value = String(scopeZoom);
    }
    if (!title) return;
    const tapLbl = getScopeTapLabel();
    const tapPrefix = tapLbl ? `${tapLbl} · ` : '';
    if (scopeModeXY) {
        title.textContent = `SCOPE [XY ${tapPrefix}${formatScopeZoomLabel(scopeZoom)}]`;
    } else {
        const sr = (workletAudioContext && workletAudioContext.sampleRate) || 48000;
        const span = Math.max(64, Math.min(SCOPE_FFT_SIZE - 2, Math.floor(512 / scopeZoom)));
        const ms = (span / sr) * 1000;
        const msTxt = ms >= 100 ? `${Math.round(ms)}ms` : `${ms.toFixed(1)}ms`;
        title.textContent = `SCOPE [LIVE ${tapPrefix}${formatScopeZoomLabel(scopeZoom)} · ${msTxt}]`;
    }
}

function updateWavesTitle() {
    const title = document.getElementById('waves-title');
    if (!title) return;
    const meta = getWaveCatalogEntry(waveBrowserState.selectedId);
    const label = meta ? meta.name : `w${waveBrowserState.selectedId}`;
    title.textContent = `WAVES [#${waveBrowserState.selectedId} ${label}]`;
}

function getScopeThemeColors() {
    if (document.documentElement.dataset.theme === 'light') {
        return {
            bg: '#f8fafd',
            bgRgb: '248, 250, 253',
            grid: 'rgba(13, 122, 111, 0.11)',
            axis: 'rgba(13, 122, 111, 0.28)',
            idle: 'rgba(13, 122, 111, 0.48)',
            trace: '#0d7a6f',
            traceR: '#0284c7',
            glow: 'rgba(13, 122, 111, 0.18)',
            glowBlur: 2,
            fill: 'rgba(13, 122, 111, 0.20)',
            text: '#54657d',
            trigLine: 'rgba(180, 83, 9, 0.45)',
            loopFill: 'rgba(180, 83, 9, 0.12)',
            loopLine: 'rgba(180, 83, 9, 0.88)',
            cueLine: 'rgba(2, 132, 199, 0.90)',
            cueFill: 'rgba(2, 132, 199, 0.12)'
        };
    }
    return {
        bg: '#091018',
        bgRgb: '9, 16, 24',
        grid: 'rgba(52, 211, 153, 0.10)',
        axis: 'rgba(52, 211, 153, 0.24)',
        idle: 'rgba(52, 211, 153, 0.45)',
        trace: '#34d399',
        traceR: '#38bdf8',
        glow: 'rgba(52, 211, 153, 0.50)',
        glowBlur: 4,
        fill: 'rgba(52, 211, 153, 0.22)',
        text: '#8a9bb5',
        trigLine: 'rgba(245, 158, 11, 0.50)',
        loopFill: 'rgba(245, 158, 11, 0.13)',
        loopLine: 'rgba(245, 158, 11, 0.90)',
        cueLine: 'rgba(56, 189, 248, 0.90)',
        cueFill: 'rgba(56, 189, 248, 0.13)'
    };
}

function drawScopeGraticule(ctx2d, w, h, fadeAlpha) {
    const pal = getScopeThemeColors();
    if (fadeAlpha && fadeAlpha < 1) {
        ctx2d.fillStyle = `rgba(${pal.bgRgb}, ${fadeAlpha})`;
        ctx2d.fillRect(0, 0, w, h);
    } else {
        ctx2d.fillStyle = pal.bg;
        ctx2d.fillRect(0, 0, w, h);
    }

    // 8x6 graticule grid
    ctx2d.lineWidth = 1;
    ctx2d.strokeStyle = pal.grid;
    ctx2d.beginPath();
    for (let gx = 1; gx < 8; gx++) {
        const x = Math.round((w * gx) / 8) + 0.5;
        ctx2d.moveTo(x, 0);
        ctx2d.lineTo(x, h);
    }
    for (let gy = 1; gy < 6; gy++) {
        const y = Math.round((h * gy) / 6) + 0.5;
        ctx2d.moveTo(0, y);
        ctx2d.lineTo(w, y);
    }
    ctx2d.stroke();

    // Brighter center crosshairs with ticks
    const midX = Math.round(w * 0.5) + 0.5;
    const midY = Math.round(h * 0.5) + 0.5;
    ctx2d.strokeStyle = pal.axis;
    ctx2d.beginPath();
    ctx2d.moveTo(0, midY);
    ctx2d.lineTo(w, midY);
    ctx2d.moveTo(midX, 0);
    ctx2d.lineTo(midX, h);
    for (let tx = 1; tx < 32; tx++) {
        const x = Math.round((w * tx) / 32) + 0.5;
        ctx2d.moveTo(x, midY - 2);
        ctx2d.lineTo(x, midY + 2);
    }
    for (let ty = 1; ty < 24; ty++) {
        const y = Math.round((h * ty) / 24) + 0.5;
        ctx2d.moveTo(midX - 2, y);
        ctx2d.lineTo(midX + 2, y);
    }
    ctx2d.stroke();
}

function repaintScopeNow() {
    const canvas = document.getElementById('scope-canvas');
    if (!canvas) return;
    const ctx2d = canvas.getContext('2d');
    if (!ctx2d) return;
    const w = canvas.width;
    const h = canvas.height;
    const pal = getScopeThemeColors();
    drawScopeGraticule(ctx2d, w, h, 1);
    ctx2d.strokeStyle = pal.idle;
    ctx2d.lineWidth = 1.25;
    ctx2d.beginPath();
    if (scopeModeXY) {
        ctx2d.arc(w * 0.5, h * 0.5, 2.5, 0, Math.PI * 2);
    } else {
        ctx2d.moveTo(0, h * 0.5);
        ctx2d.lineTo(w, h * 0.5);
    }
    ctx2d.stroke();
}


function initScopeNodes() {
    if (!workletAudioContext || !workletNode || scopeAnalyserL) return;
    scopeSplitter = workletAudioContext.createChannelSplitter(2);
    scopeAnalyserL = workletAudioContext.createAnalyser();
    scopeAnalyserR = workletAudioContext.createAnalyser();
    scopeAnalyserL.fftSize = SCOPE_FFT_SIZE;
    scopeAnalyserR.fftSize = SCOPE_FFT_SIZE;
    scopeSplitter.connect(scopeAnalyserL, 0);
    scopeSplitter.connect(scopeAnalyserR, 1);
    if (scopeOpen || stageModeActive) connectScopeTap(true);
}

function connectScopeTap(enable) {
    if (!workletNode || !scopeSplitter) return;
    if (enable && !scopeConnected) {
        try {
            workletNode.connect(scopeSplitter, 1, 0);
            scopeConnected = true;
        } catch (e) {
            try {
                workletNode.connect(scopeSplitter);
                scopeConnected = true;
            } catch (_) {}
        }
    } else if (!enable && scopeConnected) {
        try {
            workletNode.disconnect(scopeSplitter, 1, 0);
        } catch (e) {
            try { workletNode.disconnect(scopeSplitter); } catch (_) {}
        }
        scopeConnected = false;
    }
}

function drawScopeFrame(now) {
    scopeRafId = 0;
    if (!scopeOpen) return;
    scopeRafId = requestAnimationFrame(drawScopeFrame);
    if (scopeFrozen || document.hidden) return;
    if (now - scopeLastDraw < 33) return; // ~30 fps cap
    scopeLastDraw = now;

    const canvas = document.getElementById('scope-canvas');
    if (!canvas) return;
    const ctx2d = canvas.getContext('2d');
    if (!ctx2d) return;

    const w = canvas.width;
    const h = canvas.height;
    const midY = h * 0.5;
    const midX = w * 0.5;

    const pal = getScopeThemeColors();
    if (!scopeAnalyserL || !scopeAnalyserR) {
        if (!scopeWasSilent) {
            drawScopeGraticule(ctx2d, w, h, 1);
            ctx2d.strokeStyle = pal.idle;
            ctx2d.lineWidth = 1.25;
            ctx2d.beginPath();
            ctx2d.moveTo(0, midY);
            ctx2d.lineTo(w, midY);
            ctx2d.stroke();
            scopeWasSilent = true;
        }
        return;
    }

    scopeAnalyserL.getFloatTimeDomainData(scopeBufL);
    scopeAnalyserR.getFloatTimeDomainData(scopeBufR);

    let maxAbs = 0.0;
    for (let i = 0; i < SCOPE_FFT_SIZE; i += 4) {
        const a = Math.abs(scopeBufL[i]);
        const b = Math.abs(scopeBufR[i]);
        if (a > maxAbs) maxAbs = a;
        if (b > maxAbs) maxAbs = b;
    }

    if (maxAbs < 1e-4) {
        if (scopeWasSilent) return;
        scopeWasSilent = true;
        drawScopeGraticule(ctx2d, w, h, 1);
        ctx2d.strokeStyle = pal.idle;
        ctx2d.lineWidth = 1.5;
        ctx2d.beginPath();
        if (scopeModeXY) {
            ctx2d.arc(midX, midY, 2.5, 0, Math.PI * 2);
        } else {
            ctx2d.moveTo(0, midY);
            ctx2d.lineTo(w, midY);
        }
        ctx2d.stroke();
        return;
    }
    scopeWasSilent = false;

    const fadeAlpha = scopePersist > 0 ? (1 - scopePersist) : 1;
    drawScopeGraticule(ctx2d, w, h, fadeAlpha);

    if (scopeModeXY) {
        ctx2d.save();
        ctx2d.strokeStyle = pal.trace;
        ctx2d.shadowColor = pal.glow;
        ctx2d.shadowBlur = pal.glowBlur;
        ctx2d.lineWidth = 1.65;
        ctx2d.lineJoin = 'round';
        ctx2d.beginPath();
        const scale = Math.min(w, h) * 0.44 * scopeGain * (1 + (scopeZoom - 1) * 0.25);
        const count = 512;
        for (let i = 0; i < count; i++) {
            const x = midX + scopeBufL[i] * scale;
            const y = midY - scopeBufR[i] * scale;
            if (i === 0) ctx2d.moveTo(x, y);
            else ctx2d.lineTo(x, y);
        }
        ctx2d.stroke();
        ctx2d.restore();
    } else {
        const spanSamples = Math.max(64, Math.min(SCOPE_FFT_SIZE - 2, Math.floor(512 / scopeZoom)));
        const trigSrc = (scopeChannel === 'R') ? scopeBufR : scopeBufL;
        let trig = 0;
        if (scopeTrigMode !== 'free') {
            const lvl = scopeTrigLevel;
            const searchEnd = SCOPE_FFT_SIZE - spanSamples - 1;
            for (let i = 1; i < searchEnd; i++) {
                if (scopeTrigMode === 'rise') {
                    if (trigSrc[i - 1] <= lvl && trigSrc[i] > lvl) { trig = i; break; }
                } else {
                    if (trigSrc[i - 1] >= lvl && trigSrc[i] < lvl) { trig = i; break; }
                }
            }
        }
        const yScale = h * 0.44 * scopeGain;

        if (scopeTrigMode !== 'free' && Math.abs(scopeTrigLevel) > 0.005) {
            const ty = Math.round(midY - scopeTrigLevel * yScale) + 0.5;
            if (ty >= 2 && ty <= h - 2) {
                ctx2d.save();
                ctx2d.strokeStyle = pal.trigLine;
                ctx2d.setLineDash([4, 4]);
                ctx2d.lineWidth = 1;
                ctx2d.beginPath();
                ctx2d.moveTo(0, ty);
                ctx2d.lineTo(w, ty);
                ctx2d.stroke();
                ctx2d.restore();
            }
        }

        const drawTrace = (buf, color, lineW, useDiff) => {
            ctx2d.save();
            ctx2d.strokeStyle = color;
            ctx2d.shadowColor = pal.glow;
            ctx2d.shadowBlur = pal.glowBlur;
            ctx2d.lineWidth = lineW;
            ctx2d.lineJoin = 'round';
            ctx2d.beginPath();
            if (spanSamples > w * 2) {
                // Peak-detect min/max envelope per pixel column so wide timebases (< 0.5x) never alias
                for (let px = 0; px < w; px++) {
                    const s0 = trig + Math.floor((px / Math.max(1, w)) * spanSamples);
                    const s1 = Math.min(SCOPE_FFT_SIZE - 1, Math.max(s0 + 1, trig + Math.floor(((px + 1) / Math.max(1, w)) * spanSamples)));
                    let lo = 1e9, hi = -1e9;
                    for (let i = s0; i < s1; i++) {
                        const v = useDiff ? (scopeBufL[i] - scopeBufR[i]) * 0.5 : buf[i];
                        if (v < lo) lo = v;
                        if (v > hi) hi = v;
                    }
                    const yTop = midY - hi * yScale;
                    const yBot = midY - lo * yScale;
                    ctx2d.moveTo(px + 0.5, yTop);
                    ctx2d.lineTo(px + 0.5, Math.max(yTop + 1, yBot));
                }
            } else {
                for (let px = 0; px < w; px++) {
                    const fIdx = trig + (px / Math.max(1, w - 1)) * (spanSamples - 1);
                    const i0 = Math.floor(fIdx);
                    const frac = fIdx - i0;
                    let s;
                    if (useDiff) {
                        const sL = scopeBufL[i0] * (1 - frac) + scopeBufL[i0 + 1] * frac;
                        const sR = scopeBufR[i0] * (1 - frac) + scopeBufR[i0 + 1] * frac;
                        s = (sL - sR) * 0.5;
                    } else {
                        s = buf[i0] * (1 - frac) + buf[i0 + 1] * frac;
                    }
                    const y = midY - s * yScale;
                    if (px === 0) ctx2d.moveTo(px, y);
                    else ctx2d.lineTo(px, y);
                }
            }
            ctx2d.stroke();
            ctx2d.restore();
        };

        if (scopeChannel === 'LR') {
            drawTrace(scopeBufR, pal.traceR, 1.35, false);
            drawTrace(scopeBufL, pal.trace, 1.75, false);
        } else if (scopeChannel === 'R') {
            drawTrace(scopeBufR, pal.traceR, 1.75, false);
        } else if (scopeChannel === 'DIFF') {
            drawTrace(scopeBufL, pal.trace, 1.75, true);
        } else {
            drawTrace(scopeBufL, pal.trace, 1.75, false);
        }
    }
}

function setScopeOpen(open) {
    scopeOpen = !!open;
    const panel = document.getElementById('scope-panel');
    if (panel) panel.classList.toggle('scope-open', scopeOpen);
    const toggleBtn = document.getElementById('scope-toggle');
    if (toggleBtn) toggleBtn.classList.toggle('active', scopeOpen);
    connectScopeTap(stageModeActive || scopeOpen);
    scopeWasSilent = false;
    if (scopeOpen) {
        repaintScopeNow();
        if (!scopeRafId) scopeRafId = requestAnimationFrame(drawScopeFrame);
    } else if (scopeRafId) {
        cancelAnimationFrame(scopeRafId);
        scopeRafId = 0;
    }
}

function setWavesOpen(open) {
    wavesOpen = !!open;
    const panel = document.getElementById('waves-panel');
    if (panel) panel.classList.toggle('waves-open', wavesOpen);
    const toggleBtn = document.getElementById('waves-toggle');
    if (toggleBtn) toggleBtn.classList.toggle('active', wavesOpen);
    if (wavesOpen) {
        updateWavesTitle();
        requestAnimationFrame(() => refreshWaveBrowserView(true));
        startAudioInMeterLoop();
    } else {
        stopAudioInMeterLoop();
        if (typeof stopWaveAudition === 'function') stopWaveAudition();
    }
}

// --- Zero-glitch Waveform Browser & Sample Workbench (dedicated #waves-panel) ---
const wavePreviewCache = new Map();
