function setScopeMode(mode) {
    if (mode === 'waves') {
        setWavesOpen(true);
        return;
    }
    const next = (mode === 'xy') ? 'xy' : 'wave';
    scopeViewMode = next;
    scopeModeXY = (next === 'xy');
    document.querySelectorAll('.scope-mode-pill').forEach(b => {
        b.classList.toggle('active', b.dataset.scopeMode === next);
    });
    scopeWasSilent = false;
    updateScopeTitle();
    if (scopeOpen) {
        connectScopeTap(true);
        repaintScopeNow();
        if (!scopeRafId) scopeRafId = requestAnimationFrame(drawScopeFrame);
    }
}

const liveSeqState = {
    activeScene: -1,
    queuedScene: -1,
    inferredScene: -1,
    step: -1,
    clockPat: -1,
    clockStep: -1,
    lastClockStep: -1,
    sceneLoopIdx: 0,
    patSteps: new Map(),
    soloSet: new Set(),
    preSoloMutes: new Map(),
    chainNodes: [],
    scenes: new Map(),
    patterns: new Map(),
    view: 'scenes',
    userPickedTab: false,
    open: false
};

function getEffectiveActiveSceneId() {
    if (liveSeqState.activeScene >= 0 && liveSeqState.scenes.has(liveSeqState.activeScene)) {
        return liveSeqState.activeScene;
    }
    if (liveSeqState.inferredScene >= 0 && liveSeqState.scenes.has(liveSeqState.inferredScene)) {
        return liveSeqState.inferredScene;
    }
    return -1;
}

function getActiveClockInfo() {
    const scId = getEffectiveActiveSceneId();
    const sc = scId >= 0 ? liveSeqState.scenes.get(scId) : null;
    let clockPat = -1;
    if (sc && Array.isArray(sc.patterns) && sc.patterns.length > 0) {
        clockPat = sc.patterns[0];
    } else if (liveSeqState.clockPat >= 0) {
        const cp = liveSeqState.patterns.get(liveSeqState.clockPat);
        if (cp && (cp.running === 1 || cp.running === 2)) clockPat = liveSeqState.clockPat;
    }
    if (clockPat < 0) {
        for (const p of liveSeqState.patterns.values()) {
            if (p.running === 1 || p.running === 2) { clockPat = p.id; break; }
        }
    }
    const pat = clockPat >= 0 ? liveSeqState.patterns.get(clockPat) : null;
    const len = pat && pat.steps > 0 ? (pat.steps | 0) : 16;
    const step = (clockPat >= 0 && liveSeqState.patSteps.has(clockPat))
        ? (liveSeqState.patSteps.get(clockPat) | 0)
        : (liveSeqState.clockStep >= 0 ? liveSeqState.clockStep : -1);
    const loopsTotal = (sc && typeof sc.loops === 'number' && sc.loops > 0) ? (sc.loops | 0) : 0;
    const loopIdx = loopsTotal > 0 ? Math.min(liveSeqState.sceneLoopIdx, loopsTotal - 1) : liveSeqState.sceneLoopIdx;
    return { scId, sc, clockPat, pat, len, step, loopsTotal, loopIdx };
}

function buildSceneChainOrder() {
    const chainedIds = [];
    const incoming = new Set();
    for (const [id, sc] of liveSeqState.scenes.entries()) {
        if (sc && typeof sc.loops === 'number' && sc.loops > 0) {
            chainedIds.push(id);
            if (typeof sc.nextScene === 'number' && sc.nextScene >= 0 && liveSeqState.scenes.has(sc.nextScene)) {
                incoming.add(sc.nextScene);
            }
        }
    }
    if (chainedIds.length === 0) return [];
    chainedIds.sort((a, b) => a - b);
    // Prefer a root with no incoming edge (preferring Sc 0 if it is a root)
    const roots = chainedIds.filter(id => !incoming.has(id));
    const startId = roots.length > 0 ? roots[0] : chainedIds[0];

    const visited = new Set();
    const nodes = [];
    let cur = startId;
    let barCursor = 0;
    while (cur >= 0 && !visited.has(cur) && liveSeqState.scenes.has(cur) && nodes.length < 64) {
        visited.add(cur);
        const sc = liveSeqState.scenes.get(cur);
        const loops = (typeof sc.loops === 'number' && sc.loops > 0) ? (sc.loops | 0) : 0;
        const nextSc = (typeof sc.nextScene === 'number') ? (sc.nextScene | 0) : -1;
        const lane0 = (Array.isArray(sc.patterns) && sc.patterns.length > 0) ? sc.patterns[0] : -1;
        const pat0 = lane0 >= 0 ? liveSeqState.patterns.get(lane0) : null;
        const steps0 = (pat0 && pat0.steps > 0) ? (pat0.steps | 0) : 16;
        const barsPerLoop = Math.max(0.25, steps0 / 16);
        const effLoops = loops > 0 ? loops : 1;
        const totalBars = barsPerLoop * effLoops;
        nodes.push({
            id: cur,
            title: sc.title || `Scene ${cur}`,
            loops,
            nextScene: nextSc,
            steps0,
            barsPerLoop,
            totalBars,
            startBar: barCursor
        });
        barCursor += totalBars;
        if (loops <= 0 || nextSc < 0) break;
        cur = nextSc;
    }
    return nodes;
}

function reorderSceneChain(fromIdx, toIdx) {
    const nodes = liveSeqState.chainNodes;
    if (!Array.isArray(nodes) || nodes.length < 2) return;
    if (fromIdx < 0 || fromIdx >= nodes.length || toIdx < 0 || toIdx >= nodes.length || fromIdx === toIdx) return;
    const oldTailNext = nodes[nodes.length - 1].nextScene;
    const oldHeadId = nodes[0].id;
    const loopedBack = (oldTailNext === oldHeadId);

    const moved = nodes.slice();
    const [item] = moved.splice(fromIdx, 1);
    moved.splice(toIdx, 0, item);

    const cmds = [];
    for (let i = 0; i < moved.length; i++) {
        const cur = moved[i];
        const loops = Math.max(1, cur.loops | 0);
        let nextId;
        if (i < moved.length - 1) {
            nextId = moved[i + 1].id;
        } else {
            nextId = loopedBack ? moved[0].id : -1;
        }
        const sc = liveSeqState.scenes.get(cur.id);
        if (sc) {
            sc.loops = loops;
            sc.nextScene = nextId;
        }
        cmds.push(`${cur.id} ${loops} ${nextId} scene/chain`);
    }
    if (cmds.length > 0 && ensureBooted()) {
        sendSkredCommand(cmds.join('\n'));
        _lastSeqSnapSig = '';
        renderSeqPanel();
        setTimeout(requestSeqSnapshot, 100);
    }
}

let _seqChainDragIdx = -1;

function renderSceneChainRibbon() {
    const wrap = document.getElementById('seq-chain-wrap');
    const strip = document.getElementById('seq-chain-strip');
    const summaryEl = document.getElementById('seq-chain-summary');
    if (!wrap || !strip) return;

    const nodes = buildSceneChainOrder();
    liveSeqState.chainNodes = nodes;
    if (nodes.length < 2 && !(nodes.length === 1 && nodes[0].loops > 0)) {
        wrap.classList.remove('has-chain');
        return;
    }
    wrap.classList.add('has-chain');

    const activeScId = getEffectiveActiveSceneId();
    const activeIdx = nodes.findIndex(n => n.id === activeScId);
    const totalSongBars = nodes.reduce((acc, n) => acc + n.totalBars, 0);
    const fmtBars = (b) => Number.isInteger(b) ? String(b) : b.toFixed(1);

    const key = nodes.map(n => `${n.id}:${n.title}:${n.loops}:${n.nextScene}:${n.steps0}`).join('|');
    if (strip.dataset.chainKey !== key) {
        strip.innerHTML = '';
        strip.dataset.chainKey = key;
        nodes.forEach((node, idx) => {
            if (idx > 0) {
                const arrow = document.createElement('span');
                arrow.className = 'seq-chain-arrow';
                arrow.textContent = '\u2192';
                strip.appendChild(arrow);
            }
            const el = document.createElement('button');
            el.type = 'button';
            el.className = 'seq-chain-node';
            el.draggable = true;
            el.dataset.chainIdx = String(idx);
            el.dataset.sceneId = String(node.id);
            const widthPx = Math.max(74, Math.min(148, Math.round(62 + Math.sqrt(node.totalBars) * 16)));
            el.style.minWidth = `${widthPx}px`;
            el.title = `Sc ${node.id}: ${node.title} (${fmtBars(node.totalBars)} bars, ${node.loops > 0 ? '\u00D7' + node.loops : '\u221E'})\nClick = cue \u00B7 Shift+click = jump now \u00B7 Dbl-click = edit \u00B7 Drag = reorder`;

            const fill = document.createElement('span');
            fill.className = 'seq-chain-fill';
            const top = document.createElement('span');
            top.className = 'seq-chain-node-top';
            const title = document.createElement('span');
            title.className = 'seq-chain-node-title';
            title.textContent = `${node.id} ${node.title}`;
            const rep = document.createElement('span');
            rep.className = 'seq-chain-node-rep';
            rep.textContent = node.loops > 0 ? `\u00D7${node.loops}` : '\u221E';
            top.appendChild(title);
            top.appendChild(rep);

            const bot = document.createElement('span');
            bot.className = 'seq-chain-node-bot';
            const barsSpan = document.createElement('span');
            barsSpan.textContent = `${fmtBars(node.totalBars)}b`;
            const endTag = document.createElement('span');
            endTag.textContent = (idx === nodes.length - 1)
                ? (node.nextScene < 0 ? 'END' : (node.nextScene === nodes[0].id ? '\u21BA' : `\u2192${node.nextScene}`))
                : `b${Math.floor(node.startBar) + 1}`;
            bot.appendChild(barsSpan);
            bot.appendChild(endTag);

            el.appendChild(fill);
            el.appendChild(top);
            el.appendChild(bot);

            el.addEventListener('click', (e) => {
                e.stopPropagation();
                if (!ensureBooted()) return;
                sendSkredCommand(e.shiftKey ? `scene/now ${node.id}` : `scene/cue ${node.id}`);
                setTimeout(requestSeqSnapshot, 80);
            });
            el.addEventListener('dblclick', (e) => {
                e.stopPropagation();
                openSceneEditor(node.id);
            });
            el.addEventListener('dragstart', (e) => {
                _seqChainDragIdx = idx;
                el.classList.add('is-dragging');
                if (e.dataTransfer) {
                    e.dataTransfer.effectAllowed = 'move';
                    e.dataTransfer.setData('text/plain', String(idx));
                }
            });
            el.addEventListener('dragend', () => {
                _seqChainDragIdx = -1;
                strip.querySelectorAll('.seq-chain-node').forEach(n => {
                    n.classList.remove('is-dragging', 'is-drag-over');
                });
            });
            el.addEventListener('dragover', (e) => {
                if (_seqChainDragIdx < 0 || _seqChainDragIdx === idx) return;
                e.preventDefault();
                if (e.dataTransfer) e.dataTransfer.dropEffect = 'move';
                el.classList.add('is-drag-over');
            });
            el.addEventListener('dragleave', () => {
                el.classList.remove('is-drag-over');
            });
            el.addEventListener('drop', (e) => {
                e.preventDefault();
                el.classList.remove('is-drag-over');
                const from = _seqChainDragIdx;
                _seqChainDragIdx = -1;
                if (from >= 0 && from !== idx) {
                    reorderSceneChain(from, idx);
                }
            });
            strip.appendChild(el);
        });
    }

    // Update active/past/queued classes
    let activeChainNode = null;
    strip.querySelectorAll('.seq-chain-node').forEach(el => {
        const idx = Number(el.dataset.chainIdx);
        const sid = Number(el.dataset.sceneId);
        const isAct = (sid === activeScId);
        const isPast = (activeIdx >= 0 && idx < activeIdx);
        const isQueued = (!isAct && sid === liveSeqState.queuedScene);
        el.classList.toggle('is-active', isAct);
        el.classList.toggle('is-past', isPast);
        el.classList.toggle('is-queued', isQueued);
        if (isAct) activeChainNode = el;
        const fill = el.querySelector('.seq-chain-fill');
        if (fill && !isAct) {
            fill.style.width = isPast ? '100%' : '0%';
        }
    });
    if (activeChainNode && activeScId >= 0) {
        if (strip.dataset.lastScrolledScId !== String(activeScId)) {
            strip.dataset.lastScrolledScId = String(activeScId);
            if (strip.offsetParent !== null) {
                activeChainNode.scrollIntoView({ behavior: 'smooth', block: 'nearest', inline: 'nearest' });
            }
        }
    } else {
        delete strip.dataset.lastScrolledScId;
    }

    if (summaryEl) {
        summaryEl.textContent = `${nodes.length} scenes \u00B7 ${fmtBars(totalSongBars)} bars`;
    }
}

function updateSeqPositionUi(pulseStep) {
    const primaryEl = document.getElementById('seq-pos-primary');
    const barPill = document.getElementById('seq-pos-bar-pill');
    const loopPill = document.getElementById('seq-pos-loop-pill');
    const nextPill = document.getElementById('seq-pos-next-pill');
    const fillEl = document.getElementById('seq-pos-fill');
    const dotEl = document.getElementById('seq-beat-dot');
    const { anyRunning, anyPaused } = getSeqTransportState();
    const clk = getActiveClockInfo();

    // Beat pulse LED
    if (dotEl && typeof pulseStep === 'number' && pulseStep >= 0 && anyRunning && !anyPaused) {
        if (pulseStep % 16 === 0) {
            dotEl.classList.remove('is-beat');
            dotEl.classList.add('is-downbeat');
            clearTimeout(dotEl._bt);
            dotEl._bt = setTimeout(() => dotEl.classList.remove('is-downbeat'), 130);
        } else if (pulseStep % 4 === 0) {
            dotEl.classList.remove('is-downbeat');
            dotEl.classList.add('is-beat');
            clearTimeout(dotEl._bt);
            dotEl._bt = setTimeout(() => dotEl.classList.remove('is-beat'), 100);
        }
    }

    let pct = 0;
    const hasStep = clk.step >= 0 && clk.len > 0;
    const totalBarsInLoop = Math.max(1, Math.ceil(clk.len / 16));
    const curBarInLoop = hasStep ? Math.min(totalBarsInLoop, Math.floor(clk.step / 16) + 1) : 1;
    const curBeat = hasStep ? (Math.floor((clk.step % 16) / 4) + 1) : 1;

    if (anyRunning || anyPaused) {
        if (hasStep) {
            if (clk.loopsTotal > 0) {
                pct = Math.max(0, Math.min(100, ((clk.loopIdx * clk.len + (clk.step + 1)) / (clk.loopsTotal * clk.len)) * 100));
            } else {
                pct = Math.max(0, Math.min(100, ((clk.step + 1) / clk.len) * 100));
            }
        }
        if (primaryEl) {
            const prefix = anyPaused ? 'PAUSED \u00B7 ' : '';
            if (clk.sc) {
                primaryEl.textContent = `${prefix}Sc ${clk.scId} \u00B7 ${clk.sc.title || 'Scene ' + clk.scId}`;
            } else if (clk.clockPat >= 0) {
                const pTitle = clk.pat && clk.pat.title ? ` \u00B7 ${clk.pat.title}` : '';
                primaryEl.textContent = `${prefix}y${clk.clockPat}${pTitle}`;
            } else {
                primaryEl.textContent = anyPaused ? 'Paused' : 'Playing';
            }
        }
        if (barPill) {
            barPill.textContent = hasStep
                ? `Bar ${curBarInLoop}/${totalBarsInLoop} \u00B7 B${curBeat}`
                : `Bar 1/${totalBarsInLoop}`;
        }
        if (loopPill) {
            if (clk.sc) {
                loopPill.textContent = clk.loopsTotal > 0
                    ? `Loop ${clk.loopIdx + 1}/${clk.loopsTotal}`
                    : `Loop ${clk.loopIdx + 1}/\u221E`;
            } else {
                loopPill.textContent = hasStep
                    ? `St ${String(clk.step + 1).padStart(2, '0')}/${clk.len}`
                    : 'Loop --';
            }
        }
        if (nextPill) {
            if (liveSeqState.queuedScene >= 0) {
                nextPill.style.display = '';
                nextPill.textContent = `CUE Sc ${liveSeqState.queuedScene}`;
            } else if (clk.sc && clk.loopsTotal > 0) {
                nextPill.style.display = '';
                nextPill.textContent = (typeof clk.sc.nextScene === 'number' && clk.sc.nextScene >= 0)
                    ? `\u2192 Sc ${clk.sc.nextScene}`
                    : '\u2192 STOP';
            } else {
                nextPill.style.display = 'none';
            }
        }
    } else {
        if (primaryEl) primaryEl.textContent = 'Stopped';
        if (barPill) barPill.textContent = 'Bar --';
        if (loopPill) loopPill.textContent = 'Loop --';
        if (nextPill) nextPill.style.display = 'none';
        if (dotEl) dotEl.classList.remove('is-beat', 'is-downbeat');
    }

    if (fillEl) fillEl.style.width = `${pct.toFixed(1)}%`;

    // Update active Scene card's bottom progress bar directly (no full re-render)
    const sGrid = document.getElementById('seq-scenes-grid');
    if (sGrid) {
        sGrid.querySelectorAll('.seq-pad-progress-fill').forEach(f => {
            const btn = f.closest('button[data-scene-id]');
            const sid = btn ? Number(btn.dataset.sceneId) : -1;
            f.style.width = (sid >= 0 && sid === clk.scId && (anyRunning || anyPaused))
                ? `${pct.toFixed(1)}%`
                : '0%';
        });
    }

    // Update active Song Chain ribbon node fill & song-level bar counter
    const nodes = liveSeqState.chainNodes;
    if (Array.isArray(nodes) && nodes.length > 0) {
        const totalSongBars = nodes.reduce((acc, n) => acc + n.totalBars, 0);
        const activeNode = nodes.find(n => n.id === clk.scId);
        const strip = document.getElementById('seq-chain-strip');
        if (strip && activeNode) {
            const nodeEl = strip.querySelector(`.seq-chain-node[data-scene-id="${clk.scId}"]`);
            if (nodeEl) {
                const nf = nodeEl.querySelector('.seq-chain-fill');
                if (nf) nf.style.width = `${pct.toFixed(1)}%`;
                if ((anyRunning || anyPaused) && strip.dataset.lastScrolledScId !== String(clk.scId) && strip.offsetParent !== null) {
                    strip.dataset.lastScrolledScId = String(clk.scId);
                    nodeEl.scrollIntoView({ behavior: 'smooth', block: 'nearest', inline: 'nearest' });
                }
            }
        }
        const summaryEl = document.getElementById('seq-chain-summary');
        if (summaryEl && totalSongBars > 0) {
            const fmtB = (b) => Number.isInteger(b) ? String(b) : b.toFixed(1);
            if (activeNode && (anyRunning || anyPaused)) {
                const elapsedInScene = (pct / 100) * activeNode.totalBars;
                const songBar = Math.min(totalSongBars, Math.floor(activeNode.startBar + elapsedInScene) + 1);
                const songPct = Math.min(100, Math.round(((activeNode.startBar + elapsedInScene) / totalSongBars) * 100));
                summaryEl.textContent = `Bar ${songBar}/${fmtB(totalSongBars)} \u00B7 ${songPct}%`;
            } else {
                summaryEl.textContent = `${nodes.length} scenes \u00B7 ${fmtB(totalSongBars)} bars`;
            }
        }
    }
}

function togglePatternSolo(id) {
    const patIds = Array.from(liveSeqState.patterns.keys());
    if (patIds.length === 0) return;
    const cmds = [];
    if (liveSeqState.soloSet.has(id)) {
        liveSeqState.soloSet.delete(id);
        if (liveSeqState.soloSet.size === 0) {
            // Restore pre-solo mute states
            for (const pid of patIds) {
                const pat = liveSeqState.patterns.get(pid);
                if (!pat) continue;
                const prev = liveSeqState.preSoloMutes.has(pid) ? liveSeqState.preSoloMutes.get(pid) : 0;
                if ((pat.muted ? 1 : 0) !== prev) {
                    pat.muted = prev;
                    cmds.push(`y${pid} ym${prev}`);
                }
            }
            liveSeqState.preSoloMutes.clear();
        } else {
            const pat = liveSeqState.patterns.get(id);
            if (pat) {
                pat.muted = 1;
                cmds.push(`y${id} ym1`);
            }
        }
    } else {
        if (liveSeqState.soloSet.size === 0) {
            liveSeqState.preSoloMutes.clear();
            for (const pid of patIds) {
                const pat = liveSeqState.patterns.get(pid);
                if (pat) liveSeqState.preSoloMutes.set(pid, pat.muted ? 1 : 0);
            }
        }
        liveSeqState.soloSet.add(id);
        for (const pid of patIds) {
            const pat = liveSeqState.patterns.get(pid);
            if (!pat) continue;
            const targetMute = liveSeqState.soloSet.has(pid) ? 0 : 1;
            if ((pat.muted ? 1 : 0) !== targetMute) {
                pat.muted = targetMute;
                cmds.push(`y${pid} ym${targetMute}`);
            }
        }
    }
    renderSeqPanel();
    if (cmds.length > 0 && ensureBooted()) {
        sendSkredCommand(cmds.join(' '));
        setTimeout(requestSeqSnapshot, 80);
    }
}

function updateSeqCenterBadge() {
    if (typeof centerSpan === "undefined" || !centerSpan) return;
    const clk = getActiveClockInfo();
    if (clk.sc) {
        const name = clk.sc.title ? ` (${clk.sc.title})` : "";
        const loopTag = clk.loopsTotal > 0 ? ` \u00B7 L${clk.loopIdx + 1}/${clk.loopsTotal}` : "";
        const barTag = (clk.step >= 0 && clk.len > 0)
            ? ` \u00B7 B${Math.floor(clk.step / 16) + 1}/${Math.max(1, Math.ceil(clk.len / 16))}`
            : (liveSeqState.step >= 0 ? ` \u00B7 ${String(liveSeqState.step).padStart(2, '0')}` : "");
        centerSpan.innerText = `Sc ${clk.scId}${name}${loopTag}${barTag}`;
    } else if (liveSeqState.step >= 0) {
        centerSpan.innerText = `Step ${String(liveSeqState.step).padStart(2, '0')}`;
    }
}

function updateSeqBadges() {
    const scCount = liveSeqState.scenes.size;
    const patCount = liveSeqState.patterns.size;
    const toggleBtn = document.getElementById('seq-toggle');
    if (toggleBtn) {
        const total = scCount + patCount;
        toggleBtn.textContent = total > 0 ? `Grid:${total}` : 'Grid';
        toggleBtn.title = `Live Scenes (${scCount}) & Patterns (${patCount})`;
    }
    const scTab = document.querySelector('.seq-tab-btn[data-view="scenes"]');
    if (scTab) {
        scTab.classList.toggle('has-items', scCount > 0);
        const t = scTab.querySelector('.seq-tab-text');
        if (t) t.textContent = scCount > 0 ? `Scenes (${scCount})` : 'Scenes';
    }
    const patTab = document.querySelector('.seq-tab-btn[data-view="patterns"]');
    if (patTab) {
        patTab.classList.toggle('has-items', patCount > 0);
        const t = patTab.querySelector('.seq-tab-text');
        if (t) t.textContent = patCount > 0 ? `Patterns (${patCount})` : 'Patterns';
    }
    const titleEl = document.getElementById('seq-panel-title');
    if (titleEl) {
        if (playOnlyMode && playOnlySongTitle) {
            titleEl.textContent = playOnlySongTitle;
        } else {
            titleEl.textContent = `SCENES (${scCount}) \u00B7 PATS (${patCount})`;
        }
    }
    updateSeqTransportButtons();
}

function getSeqTransportState() {
    let anyRunning = false;
    let anyPaused = false;
    for (const pat of liveSeqState.patterns.values()) {
        if (pat.running === 1) anyRunning = true;
        if (pat.running === 2) anyPaused = true;
    }
    if (liveSeqState.activeScene >= 0 && !anyPaused) anyRunning = true;
    return { anyRunning, anyPaused };
}

function updateSeqTransportButtons() {
    const playBtn = document.getElementById('seq-play-btn');
    const pauseBtn = document.getElementById('seq-pause-btn');
    if (!playBtn && !pauseBtn) return;
    const { anyRunning, anyPaused } = getSeqTransportState();
    if (playBtn) {
        playBtn.classList.toggle('is-playing', anyRunning && !anyPaused);
        playBtn.title = anyPaused
            ? 'Resume paused playback (scene/resume)'
            : 'Start / Play active scene (or Sc 0 / patterns)';
    }
    if (pauseBtn) {
        pauseBtn.classList.toggle('is-paused', anyPaused);
        pauseBtn.title = anyPaused
            ? 'Resume paused playback (scene/resume)'
            : 'Pause playback in place (scene/pause)';
    }
}

function getPatternUiState(pat) {
    if (pat.queued === 1) return { cls: 'is-queued', badge: 'CUE' };
    if (pat.queued === 2) return { cls: 'is-stopping', badge: 'STOP' };
    if (pat.running === 1) return { cls: 'is-active', badge: 'PLAY' };
    if (pat.running === 2) return { cls: 'is-paused', badge: 'PAUSE' };
    return { cls: '', badge: 'OFF' };
}

function formatPatternStepsMeta(pat) {
    const steps = pat.steps | 0;
    const act = (typeof pat.activeSteps === 'number') ? pat.activeSteps : -1;
    if (steps <= 0) return { text: 'empty', hasContent: false };
    if (act >= 0) return { text: `${act}/${steps}`, hasContent: act > 0 };
    return { text: `${steps}st`, hasContent: steps > 0 };
}

function updatePadButton(btn, opts) {
    const { idText, labelText, metaText, hasContent, cls, badgeText, muted, titleText, isScene } = opts;
    btn.className = 'seq-pad'
        + (cls ? ' ' + cls : '')
        + (muted ? ' is-muted' : '')
        + (!hasContent ? ' is-empty' : '');
    btn.title = titleText;
    let dot = btn.querySelector('.seq-pad-dot');
    let idEl = btn.querySelector('.seq-pad-id');
    let lbl = btn.querySelector('.seq-pad-label');
    let meta = btn.querySelector('.seq-pad-meta');
    let badge = btn.querySelector('.seq-pad-badge');
    if (!dot || !idEl || !lbl || !meta || !badge) {
        btn.innerHTML = '';
        dot = document.createElement('span');
        dot.className = 'seq-pad-dot';
        idEl = document.createElement('span');
        idEl.className = 'seq-pad-id';
        lbl = document.createElement('span');
        lbl.className = 'seq-pad-label';
        meta = document.createElement('span');
        meta.className = 'seq-pad-meta';
        badge = document.createElement('span');
        badge.className = 'seq-pad-badge';
        btn.appendChild(dot);
        btn.appendChild(idEl);
        btn.appendChild(lbl);
        btn.appendChild(meta);
        btn.appendChild(badge);
        if (isScene) {
            const prog = document.createElement('span');
            prog.className = 'seq-pad-progress';
            const fill = document.createElement('span');
            fill.className = 'seq-pad-progress-fill';
            prog.appendChild(fill);
            btn.appendChild(prog);
        }
    }
    dot.className = 'seq-pad-dot' + (hasContent ? ' filled' : '');
    idEl.textContent = idText;
    lbl.textContent = labelText;
    meta.textContent = metaText;
    meta.style.display = metaText ? '' : 'none';
    badge.textContent = badgeText;
}

function renderSeqPanel() {
    updateSeqBadges();
    const sGrid = document.getElementById('seq-scenes-grid');
    const pGrid = document.getElementById('seq-patterns-grid');
    if (!sGrid || !pGrid) return;

    const sceneIds = Array.from(liveSeqState.scenes.keys()).sort((a, b) => a - b);
    if (sceneIds.length === 0) {
        sGrid.innerHTML = '<span style="font-size:10px;color:var(--color-dim);">No scenes defined yet</span>';
        delete sGrid.dataset.ids;
    } else {
        const existingKey = sGrid.dataset.ids || '';
        const nextKey = sceneIds.join(',');
        if (existingKey !== nextKey) {
            sGrid.innerHTML = '';
            sGrid.dataset.ids = nextKey;
            for (const id of sceneIds) {
                const wrap = document.createElement('div');
                wrap.className = 'seq-pat-wrap';
                const btn = document.createElement('button');
                btn.type = 'button';
                btn.dataset.sceneId = String(id);
                btn.addEventListener('click', (e) => {
                    e.stopPropagation();
                    if (workletAudioContext && (workletAudioContext.state === 'suspended' || workletAudioContext.state === 'interrupted')) {
                        if ('audioSession' in navigator) { try { navigator.audioSession.type = 'playback'; } catch (_) {} }
                        workletAudioContext.resume().catch(() => {});
                        _pendingAudioUnlockFn = null;
                        const banner = document.getElementById('audio-unlock-banner');
                        if (banner) banner.classList.remove('visible');
                        const poBanner = document.getElementById('play-only-unlock-banner');
                        if (poBanner) poBanner.classList.remove('visible');
                    }
                    sendSkredCommand(e.shiftKey ? `scene/now ${id}` : `scene/cue ${id}`);
                    setTimeout(requestSeqSnapshot, 80);
                });
                btn.addEventListener('contextmenu', (e) => {
                    e.preventDefault();
                    e.stopPropagation();
                    openSceneEditor(id);
                });
                const editBtn = document.createElement('button');
                editBtn.type = 'button';
                editBtn.className = 'pat-edit-chip';
                editBtn.textContent = 'Edit';
                editBtn.title = `Edit Scene ${id} lanes, title, and chain`;
                editBtn.addEventListener('click', (e) => {
                    e.stopPropagation();
                    openSceneEditor(id);
                });
                wrap.appendChild(btn);
                wrap.appendChild(editBtn);
                sGrid.appendChild(wrap);
            }
        }
        // When no explicit scene_now is active (e.g. a conductor pattern y0 drives sections),
        // infer the currently sounding scene if >=75% (and >=2) of its patterns are running.
        let inferredScene = -1;
        if (liveSeqState.activeScene < 0) {
            let bestMatched = 0;
            let bestRatio = 0;
            for (const id of sceneIds) {
                const sc = liveSeqState.scenes.get(id);
                const pats = sc && Array.isArray(sc.patterns) ? sc.patterns : [];
                if (pats.length < 2) continue;
                let matched = 0;
                for (const pid of pats) {
                    const p = liveSeqState.patterns.get(pid);
                    if (p && p.running === 1) matched++;
                }
                const ratio = matched / pats.length;
                if (matched >= 2 && ratio >= 0.75 &&
                    (matched > bestMatched || (matched === bestMatched && ratio > bestRatio))) {
                    bestMatched = matched;
                    bestRatio = ratio;
                    inferredScene = id;
                }
            }
        }
        liveSeqState.inferredScene = inferredScene;
        for (const id of sceneIds) {
            const sc = liveSeqState.scenes.get(id);
            const btn = sGrid.querySelector(`button[data-scene-id="${id}"]`);
            if (!btn) continue;
            const isExplicitActive = (id === liveSeqState.activeScene);
            const isInferredActive = (!isExplicitActive && id === inferredScene);
            const isActive = isExplicitActive || isInferredActive;
            const isQueued = (!isActive && id === liveSeqState.queuedScene);
            const cls = isActive ? 'is-active' : (isQueued ? 'is-queued' : '');
            const badge = isExplicitActive ? 'PLAY' : (isInferredActive ? 'LIVE' : (isQueued ? 'CUE' : 'OFF'));
            const pats = Array.isArray(sc.patterns) ? sc.patterns : [];
            const loops = (typeof sc.loops === 'number' && sc.loops > 0) ? (sc.loops | 0) : 0;
            const nextSc = (typeof sc.nextScene === 'number') ? (sc.nextScene | 0) : -1;
            const hasContent = pats.length > 0 || !!sc.title || loops > 0;
            const label = sc.title || `Scene ${id}`;
            const chainShort = loops > 0
                ? (nextSc >= 0 ? `\u2192 Sc ${nextSc} \u00D7${loops}` : `\u2192 STOP \u00D7${loops}`)
                : '';
            let metaText = pats.length > 0
                ? (chainShort
                    ? `${pats.length}p \u00B7 ${chainShort}`
                    : (pats.length <= 3 ? pats.map(p => `y${p}`).join(' ') : `${pats.length} pats`))
                : (chainShort || 'empty');
            const tipPats = pats.length > 0 ? ` \u2014 patterns: ${pats.map(p => 'y' + p).join(', ')}` : ' (no patterns assigned)';
            const tipChain = loops > 0
                ? (nextSc >= 0 ? ` \u2014 chain: after ${loops} loop${loops === 1 ? '' : 's'} \u2192 Sc ${nextSc}` : ` \u2014 chain: stop after ${loops} loop${loops === 1 ? '' : 's'}`)
                : '';
            updatePadButton(btn, {
                idText: String(id),
                labelText: label,
                metaText,
                hasContent,
                cls,
                badgeText: badge,
                muted: false,
                isScene: true,
                titleText: `Scene ${id}${sc.title ? ': ' + sc.title : ''}${tipPats}${tipChain} [${badge}] (Click = cue, Shift+click = now, Right-click = edit)`
            });
        }
    }
    renderSceneChainRibbon();

    const patIds = Array.from(liveSeqState.patterns.keys()).sort((a, b) => a - b);
    if (patIds.length === 0) {
        pGrid.innerHTML = '<span style="font-size:10px;color:var(--color-dim);">No patterns defined yet</span>';
        delete pGrid.dataset.ids;
    } else {
        const existingKey = pGrid.dataset.ids || '';
        const nextKey = patIds.join(',');
        if (existingKey !== nextKey) {
            pGrid.innerHTML = '';
            pGrid.dataset.ids = nextKey;
            for (const id of patIds) {
                const wrap = document.createElement('div');
                wrap.className = 'seq-pat-wrap';
                const btn = document.createElement('button');
                btn.type = 'button';
                btn.dataset.patId = String(id);
                btn.addEventListener('click', (e) => {
                    e.stopPropagation();
                    const pat = liveSeqState.patterns.get(id);
                    if (!pat) return;
                    let cmdArg;
                    if (pat.running === 1) {
                        if (pat.queued === 2) {
                            cmdArg = -1; // cancel pending stop
                            pat.queued = 0;
                        } else {
                            cmdArg = 0;  // queue stop at downbeat
                            pat.queued = 2;
                        }
                    } else {
                        if (pat.queued === 1) {
                            cmdArg = -1; // cancel pending cue
                            pat.queued = 0;
                        } else {
                            cmdArg = 1;  // queue start at downbeat
                            pat.queued = 1;
                        }
                    }
                    renderSeqPanel();
                    sendSkredCommand(`y${id} yc1 zq${cmdArg}`);
                    setTimeout(requestSeqSnapshot, 120);
                });
                btn.addEventListener('contextmenu', (e) => {
                    e.preventDefault();
                    e.stopPropagation();
                    const pat = liveSeqState.patterns.get(id);
                    const lbl = pat && pat.title ? `y${id} · ${pat.title}` : `global y${id}`;
                    openStepEditor(-1, id, lbl, id);
                });
                const muteBtn = document.createElement('button');
                muteBtn.type = 'button';
                muteBtn.className = 'pat-mute-chip';
                muteBtn.dataset.patMuteId = String(id);
                muteBtn.textContent = 'M';
                muteBtn.title = `Mute / Unmute pattern y${id}`;
                muteBtn.addEventListener('click', (e) => {
                    e.stopPropagation();
                    const pat = liveSeqState.patterns.get(id);
                    if (!pat) return;
                    const nextMuted = pat.muted ? 0 : 1;
                    if (nextMuted === 1 && liveSeqState.soloSet.has(id)) {
                        liveSeqState.soloSet.delete(id);
                    }
                    pat.muted = nextMuted;
                    renderSeqPanel();
                    sendSkredCommand(`y${id} ym${nextMuted}`);
                    setTimeout(requestSeqSnapshot, 80);
                });
                const soloBtn = document.createElement('button');
                soloBtn.type = 'button';
                soloBtn.className = 'pat-solo-chip';
                soloBtn.dataset.patSoloId = String(id);
                soloBtn.textContent = 'S';
                soloBtn.title = `Solo pattern y${id} (mute all others; click again to restore)`;
                soloBtn.addEventListener('click', (e) => {
                    e.stopPropagation();
                    togglePatternSolo(id);
                });
                const editBtn = document.createElement('button');
                editBtn.type = 'button';
                editBtn.className = 'pat-edit-chip';
                editBtn.textContent = 'Edit';
                editBtn.title = `Edit steps of global pattern y${id}`;
                editBtn.addEventListener('click', (e) => {
                    e.stopPropagation();
                    const pat = liveSeqState.patterns.get(id);
                    const lbl = pat && pat.title ? `y${id} · ${pat.title}` : `global y${id}`;
                    openStepEditor(-1, id, lbl, id);
                });
                wrap.appendChild(btn);
                wrap.appendChild(muteBtn);
                wrap.appendChild(soloBtn);
                wrap.appendChild(editBtn);
                pGrid.appendChild(wrap);
            }
        }
        for (const id of patIds) {
            const pat = liveSeqState.patterns.get(id);
            const btn = pGrid.querySelector(`button[data-pat-id="${id}"]`);
            if (!btn) continue;
            const muteBtn = pGrid.querySelector(`button[data-pat-mute-id="${id}"]`);
            if (muteBtn) {
                muteBtn.classList.toggle('is-muted-active', !!pat.muted);
                muteBtn.title = pat.muted
                    ? `Unmute pattern y${id} (ym0)`
                    : `Mute pattern y${id} silently (ym1)`;
            }
            const soloBtn = pGrid.querySelector(`button[data-pat-solo-id="${id}"]`);
            if (soloBtn) {
                const isSolo = liveSeqState.soloSet.has(id);
                soloBtn.classList.toggle('is-solo-active', isSolo);
                soloBtn.title = isSolo
                    ? `Unsolo pattern y${id} (restore mix)`
                    : `Solo pattern y${id} (click multiple S chips to solo a group)`;
            }
            const ui = getPatternUiState(pat);
            const meta = formatPatternStepsMeta(pat);
            const label = pat.title || `Pattern ${id}`;
            const tipSteps = (typeof pat.activeSteps === 'number' && pat.activeSteps >= 0)
                ? `${pat.activeSteps}/${pat.steps} active steps`
                : `${pat.steps} steps`;
            updatePadButton(btn, {
                idText: String(id),
                labelText: label,
                metaText: meta.text,
                hasContent: meta.hasContent,
                cls: ui.cls,
                badgeText: ui.badge,
                muted: !!pat.muted,
                titleText: `y${id}${pat.title ? ': ' + pat.title : ''} (${tipSteps}) [${ui.badge}]`
            });
        }
    }
    updateSeqPositionUi();
}

var _seqSnapshotTimer = null;
var _seqLivePollTimer = null;
var _lastSeqSnapSig = '';

function scheduleSeqSnapshot(delayMs = 180) {
    if (_seqSnapshotTimer) clearTimeout(_seqSnapshotTimer);
    _seqSnapshotTimer = setTimeout(() => {
        _seqSnapshotTimer = null;
        requestSeqSnapshot();
    }, delayMs);
}

function syncLiveSeqPollTimer() {
    const needPoll = (liveSeqState.open || liveRacksState.open) && !document.hidden;
    if (needPoll && !_seqLivePollTimer) {
        _seqLivePollTimer = setInterval(() => {
            if (!document.hidden && (liveSeqState.open || liveRacksState.open) && (workletReady || running)) {
                requestSeqSnapshot();
            }
        }, 250);
    } else if (!needPoll && _seqLivePollTimer) {
        clearInterval(_seqLivePollTimer);
        _seqLivePollTimer = null;
    }
}
document.addEventListener('visibilitychange', syncLiveSeqPollTimer);

const liveRacksState = {
    open: false,
    racks: [],
    songActive: -1,
    songPending: -1,
    songDefined: new Set(),
    activeSliderRackId: null,
    loading: false,
    demosOpen: null,
    fallbackEventTimer: null,
    fallbackEventBufPtr: 0
};

function buildMainThreadSeqSnapshot() {
    if (typeof Module === "undefined" || !Module) return null;
    const m = Module;
    const activeScene = (typeof m._skred_scene_active === "function") ? m._skred_scene_active() : -1;
    const queuedScene = (typeof m._skred_scene_queued === "function") ? m._skred_scene_queued() : -1;
    const scenes = [];
    const patterns = [];
    for (let s = 0; s < 64; s++) {
        let title = "";
        if (typeof m._skred_scene_title === "function") {
            const ptr = m._skred_scene_title(s);
            title = ptr && typeof m.UTF8ToString === "function" ? m.UTF8ToString(ptr) : "";
        }
        const scenePats = [];
        if (typeof m._skred_scene_pattern === "function") {
            for (let lane = 0; lane < 8; lane++) {
                const p = m._skred_scene_pattern(-1, s, lane);
                if (p >= 0) scenePats.push(p);
            }
        }
        const nextScene = (typeof m._skred_scene_next === "function") ? m._skred_scene_next(-1, s) : -1;
        const loops = (typeof m._skred_scene_loops === "function") ? m._skred_scene_loops(-1, s) : 0;
        if (title || scenePats.length > 0 || loops > 0 || s === activeScene || s === queuedScene) {
            scenes.push({ id: s, title, patterns: scenePats, nextScene, loops });
        }
    }
    for (let p = 0; p < 64; p++) {
        const steps = (typeof m._skred_pattern_step_count === "function") ? m._skred_pattern_step_count(p) : 0;
        const state = (typeof m._skred_pattern_state === "function") ? m._skred_pattern_state(p) : 0;
        const queued = (typeof m._skred_pattern_queued === "function") ? m._skred_pattern_queued(p) : 0;
        const muted = (typeof m._skred_pattern_muted === "function") ? m._skred_pattern_muted(p) : 0;
        const activeSteps = (steps > 0 && typeof m._skred_pattern_active_steps === "function")
            ? Math.max(0, m._skred_pattern_active_steps(-1, p) | 0) : -1;
        let title = "";
        if (typeof m._skred_pattern_title === "function") {
            const ptr = m._skred_pattern_title(p);
            title = ptr && typeof m.UTF8ToString === "function" ? m.UTF8ToString(ptr) : "";
        }
        if (steps > 0 || state > 0 || queued > 0 || title) {
            patterns.push({ id: p, steps, activeSteps, state, queued, muted, title });
        }
    }
    const racks = [];
    let songActive = -1;
    if (typeof m._skred_song_active === "function") {
        songActive = m._skred_song_active();
    }
    const songDefined = [];
    if (typeof m._skred_song_step_defined === "function") {
        for (let st = 0; st < 16; st++) {
            if (m._skred_song_step_defined(st) > 0) songDefined.push(st);
        }
    }
    if (typeof m._skred_container_list === "function" &&
        typeof m._skred_container_snapshot_by_id === "function" &&
        typeof m._malloc === "function" && m.HEAPU8) {
        const idsPtr = m._malloc(32 * 4);
        const infoPtr = m._malloc(128);
        const pInfoPtr = m._malloc(128);
        if (idsPtr && infoPtr && pInfoPtr) {
            const nRacks = m._skred_container_list(idsPtr, 32);
            for (let i = 0; i < nRacks; i++) {
                const dvIds = new DataView(m.HEAPU8.buffer, idsPtr, 32 * 4);
                const cid = dvIds.getInt32(i * 4, true);
                if (m._skred_container_snapshot_by_id(cid, infoPtr) === 0) {
                    const dv = new DataView(m.HEAPU8.buffer, infoPtr, 72);
                    const rack = {
                        id: dv.getInt16(0, true),
                        generation: dv.getUint32(4, true),
                        state: dv.getInt32(8, true),
                        name: m.UTF8ToString(infoPtr + 12, 32),
                        voiceLimit: dv.getUint16(44, true),
                        patternLimit: dv.getUint16(46, true),
                        gainDb: dv.getFloat32(48, true),
                        muted: dv.getInt32(52, true) !== 0,
                        rateScale: dv.getFloat32(56, true),
                        trackId: dv.getInt32(60, true),
                        activeScene: dv.getInt32(64, true),
                        pendingScene: dv.getInt32(68, true),
                        patterns: [],
                        scenes: []
                    };
                    if (typeof m._skred_container_pattern_snapshot === "function") {
                        const pLim = Math.min(rack.patternLimit || 0, 32);
                        for (let vp = 0; vp < pLim; vp++) {
                            if (m._skred_container_pattern_snapshot(cid, vp, pInfoPtr) === 0) {
                                const pdv = new DataView(m.HEAPU8.buffer, pInfoPtr, 100);
                                const pState = pdv.getInt32(4, true);
                                const pQueued = pdv.getInt32(8, true);
                                const pMuted = pdv.getInt32(12, true) !== 0;
                                const pSteps = pdv.getInt32(16, true);
                                const pTitle = m.UTF8ToString(pInfoPtr + 36, 64);
                                const pActiveSteps = (pSteps > 0 && typeof m._skred_pattern_active_steps === "function")
                                    ? Math.max(0, m._skred_pattern_active_steps(cid, vp) | 0) : -1;
                                if (pSteps > 0 || pState > 0 || pQueued > 0 || pTitle) {
                                    rack.patterns.push({
                                        id: vp,
                                        physId: pdv.getInt16(2, true),
                                        state: pState,
                                        queued: pQueued,
                                        muted: pMuted,
                                        steps: pSteps,
                                        activeSteps: pActiveSteps,
                                        pointer: pdv.getInt32(20, true),
                                        title: pTitle
                                    });
                                }
                            }
                        }
                    }
                    if (typeof m._skred_scene_pattern === "function" || typeof m._skred_container_scene_title === "function") {
                        for (let vs = 0; vs < 16; vs++) {
                            let sTitle = "";
                            if (typeof m._skred_container_scene_title === "function") {
                                const tp = m._skred_container_scene_title(cid, vs);
                                sTitle = tp && typeof m.UTF8ToString === "function" ? m.UTF8ToString(tp) : "";
                            }
                            const sPats = [];
                            if (typeof m._skred_scene_pattern === "function") {
                                for (let lane = 0; lane < 8; lane++) {
                                    const vp = m._skred_scene_pattern(cid, vs, lane);
                                    if (vp >= 0) sPats.push(vp);
                                }
                            }
                            const sNext = (typeof m._skred_scene_next === "function") ? m._skred_scene_next(cid, vs) : -1;
                            const sLoops = (typeof m._skred_scene_loops === "function") ? m._skred_scene_loops(cid, vs) : 0;
                            if (sTitle || sPats.length > 0 || sLoops > 0) {
                                rack.scenes.push({ id: vs, title: sTitle, patterns: sPats, nextScene: sNext, loops: sLoops });
                            }
                        }
                    }
                    racks.push(rack);
                }
            }
        }
        if (idsPtr) m._free(idsPtr);
        if (infoPtr) m._free(infoPtr);
        if (pInfoPtr) m._free(pInfoPtr);
    }
    return { activeScene, queuedScene, scenes, patterns, racks, songActive, songDefined };
}

function requestSeqSnapshot() {
    if (workletNode) {
        workletNode.port.postMessage({ type: "seq_snapshot" });
        return;
    }
    if (running) {
        const snap = buildMainThreadSeqSnapshot();
        if (snap) handleSeqSnapshot(snap);
    }
}

function handleSeqSnapshot(snap) {
    const patSig = (snap.patterns || [])
        .map(p => `${p.id}:${p.state | 0}:${p.queued | 0}:${p.muted ? 1 : 0}:${p.steps | 0}:${p.activeSteps | 0}:${p.title || ''}`)
        .join('|');
    const scSig = (snap.scenes || [])
        .map(s => `${s.id}:${s.title || ''}:${(s.patterns || []).join(',')}:${typeof s.nextScene === 'number' ? s.nextScene : -1}:${s.loops | 0}`)
        .join('|');
    const rkSig = Array.isArray(snap.racks)
        ? snap.racks.map(r => `${r.id}:${r.state}:${r.activeScene}:${r.pendingScene}:${r.muted ? 1 : 0}:${(r.gainDb || 0).toFixed(1)}:${(r.patterns || []).map(p => `${p.id}=${p.state}/${p.queued}`).join(',')}`).join('|')
        : '';
    const sig = `${snap.activeScene}|${snap.queuedScene}|${snap.songActive}|${scSig}||${patSig}||${rkSig}`;
    if (sig === _lastSeqSnapSig) return;
    _lastSeqSnapSig = sig;

    const prevActiveScene = liveSeqState.activeScene;
    liveSeqState.activeScene = snap.activeScene;
    liveSeqState.queuedScene = snap.queuedScene;
    if (snap.activeScene !== prevActiveScene) {
        liveSeqState.sceneLoopIdx = 0;
        liveSeqState.lastClockStep = -1;
        liveSeqState.clockStep = -1;
    }
    liveSeqState.scenes.clear();
    for (const sc of (snap.scenes || [])) liveSeqState.scenes.set(sc.id, sc);
    liveSeqState.patterns.clear();
    for (const pat of (snap.patterns || [])) {
        liveSeqState.patterns.set(pat.id, {
            id: pat.id,
            steps: pat.steps || 0,
            activeSteps: (typeof pat.activeSteps === 'number') ? pat.activeSteps : -1,
            running: pat.state || 0,
            queued: pat.queued || 0,
            muted: pat.muted ? 1 : 0,
            title: pat.title || ''
        });
    }
    // Prune stale solo IDs if patterns were cleared/reloaded
    for (const sid of Array.from(liveSeqState.soloSet)) {
        if (!liveSeqState.patterns.has(sid)) liveSeqState.soloSet.delete(sid);
    }
    const { anyRunning: snapRun, anyPaused: snapPause } = getSeqTransportState();
    if (!snapRun && !snapPause) {
        liveSeqState.sceneLoopIdx = 0;
        liveSeqState.lastClockStep = -1;
        liveSeqState.clockStep = -1;
        liveSeqState.patSteps.clear();
    }
    if (Array.isArray(snap.racks)) {
        liveRacksState.racks = snap.racks;
    }
    if (typeof snap.songActive === "number") {
        liveRacksState.songActive = snap.songActive;
    }
    if (Array.isArray(snap.songDefined)) {
        liveRacksState.songDefined = new Set(snap.songDefined);
    }
    if (!liveSeqState.userPickedTab && liveSeqState.scenes.size === 0 && liveSeqState.patterns.size > 0 && liveSeqState.view === 'scenes') {
        if (typeof window._applySeqView === 'function') window._applySeqView('patterns');
    }
    updateSeqCenterBadge();
    updateSeqBadges();
    if (typeof updateRacksBadge === "function") updateRacksBadge();
    if (liveSeqState.open) renderSeqPanel();
    if (typeof refreshSceneEditorDropdowns === "function") refreshSceneEditorDropdowns();
    if (liveRacksState.open && typeof renderRacksPanel === "function") renderRacksPanel();
}

function handleControlEvents(events) {
    let seqDirty = false;
    let stepOnly = false;
    let racksDirty = false;
    let needSnapshot = false;

    for (const ev of events) {
        const evType = (ev.t !== undefined) ? ev.t : ev.type;
        const evPat = (ev.p !== undefined) ? ev.p : ev.pattern;
        const evStep = (ev.s !== undefined) ? ev.s : ev.step;
        const evId = ev.id;
        const evTag = ev.tag;
        const evVals = Array.isArray(ev.vals) ? ev.vals : [];

        if (evType === 9 && stageModeActive) { // PATTERN_STEP pulse in Stage HUD
            const pill = document.getElementById('stage-step-pill');
            if (pill) {
                pill.textContent = `y${evPat}:${evStep}`;
                pill.classList.add('pulse');
                clearTimeout(pill._pt);
                pill._pt = setTimeout(() => pill.classList.remove('pulse'), 110);
            }
        }
        if (evType === 17) { // SCENE_CHANGE
            if (liveSeqState.activeScene !== evPat) {
                liveSeqState.sceneLoopIdx = 0;
                liveSeqState.lastClockStep = -1;
                liveSeqState.clockStep = -1;
            }
            liveSeqState.activeScene = evPat;
            liveSeqState.queuedScene = -1;
            seqDirty = true;
            needSnapshot = true;
        } else if (evType === 18) { // SCENE_CUE
            liveSeqState.queuedScene = evPat;
            seqDirty = true;
        } else if (evType === 5 || evType === 12 || evType === 15) {
            // PATTERN_START(5), PATTERN_QUEUE(12), PATTERN_DOWNBEAT_SWITCH(15)
            const pat = liveSeqState.patterns.get(evPat) || { id: evPat, steps: 16, running: 0, queued: 0, muted: 0, title: '' };
            if (evType === 5) {
                pat.running = 1;
                if (pat.queued === 1) pat.queued = 0;
            } else if (evType === 12) {
                pat.queued = (evStep === 1) ? 1 : (evStep === 0 ? 2 : 0);
            } else if (evType === 15) {
                pat.running = evStep ? 1 : 0;
                pat.queued = 0;
                needSnapshot = true;
            }
            liveSeqState.patterns.set(evPat, pat);
            seqDirty = true;
            // Mirror pattern state changes into any owning rack card
            for (const r of (liveRacksState.racks || [])) {
                const rp = (r.patterns || []).find(x => x.physId === evPat);
                if (rp) {
                    if (evType === 5) { rp.state = 1; if (rp.queued === 1) rp.queued = 0; }
                    else if (evType === 12) { rp.queued = (evStep === 1) ? 1 : (evStep === 0 ? 2 : 0); }
                    else if (evType === 15) { rp.state = evStep ? 1 : 0; rp.queued = 0; }
                    racksDirty = true;
                }
            }
        } else if (evType === 13) { // MUTE_CHANGE
            const pat = liveSeqState.patterns.get(evPat);
            if (pat) { pat.muted = evStep ? 1 : 0; seqDirty = true; }
        } else if (evType === 9) { // PATTERN_STEP
            liveSeqState.step = evStep;
            liveSeqState.patSteps.set(evPat, evStep);
            const clkInfo = getActiveClockInfo();
            if (clkInfo.clockPat === evPat) {
                if (liveSeqState.clockPat !== evPat) {
                    liveSeqState.clockPat = evPat;
                    liveSeqState.lastClockStep = evStep;
                } else if (liveSeqState.lastClockStep >= 0 && evStep < liveSeqState.lastClockStep) {
                    liveSeqState.sceneLoopIdx++;
                    if (clkInfo.loopsTotal > 0 && liveSeqState.sceneLoopIdx >= clkInfo.loopsTotal) {
                        liveSeqState.sceneLoopIdx = clkInfo.loopsTotal - 1;
                    }
                }
                liveSeqState.lastClockStep = evStep;
                liveSeqState.clockStep = evStep;
                if (liveSeqState.open) updateSeqPositionUi(evStep);
            }
            stepOnly = true;
            if (typeof updateStepEditorPlayhead === 'function') {
                updateStepEditorPlayhead(evPat, evStep);
            }
        } else if (evType === 19) { // RACK_CHANGE (tag: 0=unload, 1=load, 2=gain, 3=mute, 4=rate, 5=track)
            if (evTag === 0 || evTag === 1) {
                needSnapshot = true;
                racksDirty = true;
            } else {
                const rack = (liveRacksState.racks || []).find(r => r.id === evId);
                if (rack) {
                    if (evTag === 2 && liveRacksState.activeSliderRackId !== evId) {
                        rack.gainDb = evVals[0] || 0;
                        racksDirty = true;
                    } else if (evTag === 3) {
                        rack.muted = !!evVals[0];
                        racksDirty = true;
                    } else if (evTag === 4) {
                        rack.rateScale = evVals[0] || 1;
                        racksDirty = true;
                    } else if (evTag === 5) {
                        rack.trackId = evVals[0] | 0;
                        racksDirty = true;
                    }
                } else {
                    needSnapshot = true;
                }
            }
        } else if (evType === 20) { // RACK_SCENE_CHANGE
            const rack = (liveRacksState.racks || []).find(r => r.id === evId);
            if (rack) {
                rack.activeScene = evStep;
                rack.pendingScene = -1;
                racksDirty = true;
            }
            needSnapshot = true;
        } else if (evType === 21) { // RACK_SCENE_CUE
            const rack = (liveRacksState.racks || []).find(r => r.id === evId);
            if (rack) {
                rack.pendingScene = evStep;
                racksDirty = true;
            } else {
                needSnapshot = true;
            }
        } else if (evType === 22) { // SONG_CHANGE
            liveRacksState.songActive = evId;
            liveRacksState.songPending = -1;
            racksDirty = true;
            needSnapshot = true;
        } else if (evType === 23) { // SONG_CUE
            liveRacksState.songPending = evId;
            racksDirty = true;
        } else if (evType === 4) { // USER (event id [a b c])
            if (liveRacksState.open && typeof setRacksStatusHint === 'function') {
                const argsTxt = (ev.value_count > 0)
                    ? ' (' + evVals.slice(0, ev.value_count).map(v => Number(v).toFixed(2).replace(/\.?0+$/, '')).join(', ') + ')'
                    : '';
                setRacksStatusHint(`event #${evId}${argsTxt}`);
            }
        }
    }

    if (seqDirty || stepOnly) {
        updateSeqCenterBadge();
    }
    if (seqDirty && liveSeqState.open) {
        renderSeqPanel();
    }
    if (racksDirty) {
        if (typeof updateRacksBadge === 'function') updateRacksBadge();
        if (liveRacksState.open && typeof renderRacksPanel === 'function') renderRacksPanel();
    }
    if (needSnapshot) {
        scheduleSeqSnapshot(40);
    }
}

function pollMainThreadControlEvents() {
    if (workletNode || !running || typeof Module === 'undefined' || !Module) return;
    if (typeof Module._skred_control_event_poll !== 'function' || !Module.HEAPU8) return;
    const EVENT_SIZE = 72;
    const MAX_BATCH = 64;
    if (!liveRacksState.fallbackEventBufPtr && typeof Module._malloc === 'function') {
        liveRacksState.fallbackEventBufPtr = Module._malloc(MAX_BATCH * EVENT_SIZE);
    }
    const ptr = liveRacksState.fallbackEventBufPtr;
    if (!ptr) return;
    const count = Module._skred_control_event_poll(ptr, MAX_BATCH);
    if (count <= 0) return;
    const view = new DataView(Module.HEAPU8.buffer, ptr, MAX_BATCH * EVENT_SIZE);
    const events = [];
    for (let i = 0; i < count; i++) {
        const base = i * EVENT_SIZE;
        events.push({
            t: view.getUint32(base + 0, true),
            opcode: view.getUint32(base + 4, true),
            sample: Number(view.getBigUint64(base + 8, true)),
            seq: Number(view.getBigUint64(base + 16, true)),
            v: view.getInt32(base + 24, true),
            p: view.getInt32(base + 28, true),
            s: view.getInt32(base + 32, true),
            tag: view.getInt32(base + 36, true),
            id: view.getInt32(base + 40, true),
            value_count: view.getUint32(base + 44, true),
            vals: [
                view.getFloat64(base + 48, true),
                view.getFloat64(base + 56, true),
                view.getFloat64(base + 64, true)
            ]
        });
    }
    handleControlEvents(events);
}

(function initSeqPanel() {
    const panel = document.getElementById('seq-panel');
    const toggleBtn = document.getElementById('seq-toggle');
    const closeBtn = document.getElementById('seq-close-btn');
    const refreshBtn = document.getElementById('seq-refresh-btn');
    const hdr = panel ? panel.querySelector('.seq-header') : null;

    function setOpen(open) {
        liveSeqState.open = !!open;
        if (panel) panel.classList.toggle('seq-open', liveSeqState.open);
        if (toggleBtn) toggleBtn.classList.toggle('active', liveSeqState.open);
        if (liveSeqState.open) {
            if (ensureBooted()) sendSkredCommand('yc1');
            _lastSeqSnapSig = '';
            requestSeqSnapshot();
            renderSeqPanel();
        }
        syncLiveSeqPollTimer();
    }

    function applySeqView(view) {
        liveSeqState.view = view;
        const scSec = document.getElementById('seq-scenes-section');
        const patSec = document.getElementById('seq-patterns-section');
        const voiceSec = document.getElementById('play-only-voices-wrap');
        if (scSec) scSec.style.display = (view === 'scenes' || view === 'both') ? '' : 'none';
        if (patSec) patSec.style.display = (view === 'patterns' || view === 'both') ? '' : 'none';
        if (voiceSec) voiceSec.style.display = (view === 'voices') ? '' : 'none';
        document.querySelectorAll('.seq-tab-btn').forEach(b => {
            b.classList.toggle('active', b.dataset.view === view);
        });
    }
    window._applySeqView = applySeqView;
    applySeqView(liveSeqState.view);
    document.querySelectorAll('.seq-tab-btn').forEach(btn => {
        btn.addEventListener('click', (e) => {
            e.stopPropagation();
            liveSeqState.userPickedTab = true;
            applySeqView(btn.dataset.view || 'scenes');
        });
    });

    const playBtn = document.getElementById('seq-play-btn');
    const pauseBtn = document.getElementById('seq-pause-btn');
    const stopBtn = document.getElementById('seq-stop-btn');
    const seqRecBtn = document.getElementById('seq-rec-btn');
    const seqExportBtn = document.getElementById('seq-export-btn');
    const playOnlyShareBtn = document.getElementById('play-only-share-btn');
    const playOnlyStudioBtn = document.getElementById('play-only-studio-btn');
    const playOnlyVol = document.getElementById('play-only-vol');
    if (playOnlyVol) {
        let volTimer = null;
        playOnlyVol.addEventListener('input', (e) => {
            e.stopPropagation();
            const v = Number(playOnlyVol.value);
            if (!Number.isFinite(v)) return;
            if (volTimer) return;
            volTimer = setTimeout(() => {
                volTimer = null;
                if (workletReady || running) sendSkredCommand(`V ${Number(playOnlyVol.value).toFixed(1)}`);
            }, 35);
        });
    }
    if (playOnlyShareBtn) playOnlyShareBtn.addEventListener('click', async (e) => {
        e.stopPropagation();
        const url = window.location.href;
        let copied = false;
        try {
            if (navigator.clipboard && navigator.clipboard.writeText) {
                await navigator.clipboard.writeText(url);
                copied = true;
            }
        } catch (_) {}
        if (!copied) fallbackCopyText(url);
        const prev = playOnlyShareBtn.textContent;
        playOnlyShareBtn.textContent = 'Copied!';
        setTimeout(() => { playOnlyShareBtn.textContent = prev; }, 1400);
    });
    if (playOnlyStudioBtn) playOnlyStudioBtn.addEventListener('click', (e) => {
        e.stopPropagation();
        setPlayOnlyMode(false);
    });
    const newSceneBtn = document.getElementById('seq-new-scene-btn');
    const newPatternBtn = document.getElementById('seq-new-pattern-btn');

    if (toggleBtn) toggleBtn.addEventListener('click', (e) => { e.stopPropagation(); setOpen(!liveSeqState.open); });
    if (closeBtn) closeBtn.addEventListener('click', (e) => { e.stopPropagation(); setOpen(false); });
    if (refreshBtn) refreshBtn.addEventListener('click', (e) => { e.stopPropagation(); requestSeqSnapshot(); });
    if (seqRecBtn) seqRecBtn.addEventListener('click', (e) => {
        e.stopPropagation();
        if (typeof openStepRecorder === 'function') openStepRecorder();
    });
    if (seqExportBtn) seqExportBtn.addEventListener('click', (e) => {
        e.stopPropagation();
        if (typeof openSeqExportPanel === 'function') openSeqExportPanel();
    });
    if (newSceneBtn) newSceneBtn.addEventListener('click', (e) => {
        e.stopPropagation();
        let nextFree = 0;
        while (nextFree < 64 && liveSeqState.scenes.has(nextFree)) nextFree++;
        openSceneEditor(nextFree < 64 ? nextFree : 0);
    });
    if (newPatternBtn) newPatternBtn.addEventListener('click', (e) => {
        e.stopPropagation();
        if (typeof unlockAudio === 'function') unlockAudio();
        if (workletAudioContext && workletAudioContext.state === 'suspended') {
            workletAudioContext.resume().catch(() => {});
        }
        if (!ensureBooted()) return;
        let nextFree = 0;
        while (nextFree < 64 && liveSeqState.patterns.has(nextFree)) nextFree++;
        const pid = nextFree < 64 ? nextFree : 0;
        if (!liveSeqState.patterns.has(pid)) {
            sendPatternSetLength(-1, pid, 16);
        }
        const pat = liveSeqState.patterns.get(pid);
        const lbl = pat && pat.title ? `y${pid} \u00B7 ${pat.title}` : `global y${pid}`;
        openStepEditor(-1, pid, lbl, pid);
        _lastSeqSnapSig = '';
        setTimeout(requestSeqSnapshot, 80);
    });
    if (playBtn) playBtn.addEventListener('click', (e) => {
        e.stopPropagation();
        if (typeof _pendingAudioUnlockFn === 'function') {
            _pendingAudioUnlockFn(e);
            return;
        }
        if ('audioSession' in navigator) {
            try { navigator.audioSession.type = 'playback'; } catch (_) {}
        }
        if (typeof unlockAudio === 'function') unlockAudio();
        if (workletAudioContext && (workletAudioContext.state === 'suspended' || workletAudioContext.state === 'interrupted')) {
            workletAudioContext.resume().catch(() => {});
        }
        if (!ensureBooted()) return;
        const { anyPaused } = getSeqTransportState();
        if (anyPaused) {
            sendSkredCommand('scene/resume');
        } else if (playOnlyHasPlayMacro) {
            sendSkredCommand('play');
        } else if (liveSeqState.scenes.size > 0) {
            const ids = Array.from(liveSeqState.scenes.keys()).sort((a, b) => a - b);
            const target = (liveSeqState.activeScene >= 0 && liveSeqState.scenes.has(liveSeqState.activeScene))
                ? liveSeqState.activeScene
                : ids[0];
            sendSkredCommand(`yc1 Z! scene/now ${target}`);
        } else if (liveSeqState.patterns.size > 0) {
            sendSkredCommand('yc1 Z0 Z! Z1');
        } else {
            sendSkredCommand('yc1 Z1');
        }
        liveSeqState.sceneLoopIdx = 0;
        liveSeqState.lastClockStep = -1;
        setTimeout(requestSeqSnapshot, 80);
    });
    if (pauseBtn) pauseBtn.addEventListener('click', (e) => {
        e.stopPropagation();
        if (!ensureBooted()) return;
        const { anyRunning, anyPaused } = getSeqTransportState();
        if (anyPaused) {
            sendSkredCommand('scene/resume');
        } else if (anyRunning) {
            sendSkredCommand('scene/pause');
        }
        setTimeout(requestSeqSnapshot, 80);
    });
    if (stopBtn) stopBtn.addEventListener('click', (e) => {
        e.stopPropagation();
        if (!ensureBooted()) return;
        liveSeqState.sceneLoopIdx = 0;
        liveSeqState.lastClockStep = -1;
        liveSeqState.clockStep = -1;
        liveSeqState.patSteps.clear();
        sendSkredCommand('Z0 O DQ');
        updateSeqPositionUi();
        setTimeout(requestSeqSnapshot, 80);
    });

    if (panel && hdr) {
        let dragging = false, sx = 0, sy = 0, sl = 0, st = 0;
        hdr.addEventListener('pointerdown', (e) => {
            if (e.target && e.target.closest('button, input, label, select, a')) return;
            const r = panel.getBoundingClientRect();
            dragging = true; sx = e.clientX; sy = e.clientY; sl = r.left; st = r.top;
            panel.style.left = sl + 'px'; panel.style.top = st + 'px'; panel.style.right = 'auto';
            hdr.setPointerCapture(e.pointerId);
        });
        hdr.addEventListener('pointermove', (e) => {
            if (!dragging) return;
            panel.style.left = Math.min(Math.max(0, window.innerWidth - panel.offsetWidth), Math.max(0, sl + e.clientX - sx)) + 'px';
            panel.style.top = Math.min(Math.max(0, window.innerHeight - panel.offsetHeight), Math.max(0, st + e.clientY - sy)) + 'px';
        });
        const end = (e) => { if (!dragging) return; dragging = false; try { hdr.releasePointerCapture(e.pointerId); } catch (_) {} };
        hdr.addEventListener('pointerup', end);
        hdr.addEventListener('pointercancel', end);
    }
})();

const DEMO_RACKS_BASE = 'https://raw.githubusercontent.com/octetta/sk3/main/demos/racks/';
const RACK_RATE_PRESETS = [0.5, 1, 1.5, 2];

function formatRackDb(val) {
    const n = Number(val);
    if (!Number.isFinite(n)) return '0.0 dB';
    return (n >= 0 ? '+' : '') + n.toFixed(1) + ' dB';
}

function setRacksStatusHint(msg) {
    const el = document.getElementById('racks-status-hint');
    if (el) el.textContent = msg || 'Drop .sk rack files here';
}

function updateRacksBadge() {
    const n = liveRacksState.racks ? liveRacksState.racks.length : 0;
    const toggleBtn = document.getElementById('racks-toggle');
    if (toggleBtn) toggleBtn.textContent = n > 0 ? `Racks:${n}` : 'Racks';
    const titleEl = document.getElementById('racks-panel-title');
    if (titleEl) {
        const songTxt = liveRacksState.songActive >= 0 ? ` · SONG ${liveRacksState.songActive}` : '';
        titleEl.textContent = `RACKS (${n})${songTxt}`;
    }
}

function sendRackAction(payload) {
    if (typeof unlockAudio === 'function') unlockAudio();
    if (workletAudioContext && workletAudioContext.state === 'suspended') {
        workletAudioContext.resume().catch(() => {});
    }
    if (!ensureBooted()) return false;
    if ((useWorklet || workletReady || (!workletFailed && workletNode)) && workletNode) {
        workletNode.port.postMessage(Object.assign({ type: 'rack_action' }, payload));
        return true;
    }
    const m = typeof Module !== 'undefined' ? Module : null;
    if (!m) return false;
    const a = payload.action;
    try {
        if (a === 'gain' && typeof m._skred_container_set_gain === 'function') {
            m._skred_container_set_gain(payload.id | 0, Number(payload.value) || 0);
        } else if (a === 'mute' && typeof m._skred_container_set_mute === 'function') {
            m._skred_container_set_mute(payload.id | 0, payload.value ? 1 : 0);
        } else if (a === 'rate' && typeof m._skred_container_set_rate === 'function') {
            m._skred_container_set_rate(payload.id | 0, Number(payload.value) || 1);
        } else if (a === 'track' && typeof m._skred_container_set_track === 'function') {
            m._skred_container_set_track(payload.id | 0, payload.value | 0);
        } else if (a === 'scene' && typeof m._skred_container_cue_scene === 'function') {
            m._skred_container_cue_scene(payload.id | 0, payload.scene | 0, payload.immediate ? 1 : 0);
        } else if (a === 'pattern' && typeof m._skred_container_cue_pattern === 'function') {
            m._skred_container_cue_pattern(payload.id | 0, payload.pattern | 0, payload.state | 0);
        } else if (a === 'unload' && typeof m._skred_container_unload === 'function') {
            m._skred_container_unload(payload.id | 0);
        } else if (a === 'song_cue' && typeof m._skred_song_cue === 'function') {
            m._skred_song_cue(payload.step | 0, payload.immediate ? 1 : 0);
        } else if (a === 'song_stop' && typeof m._skred_song_stop === 'function') {
            m._skred_song_stop();
        }
    } catch (err) {
        console.warn('[Racks] main-thread action error:', err);
    }
    if (payload.refresh !== false) requestSeqSnapshot();
    return true;
}

function nextFreeRackSlot() {
    const used = new Set((liveRacksState.racks || []).map(r => r.id));
    for (let i = 0; i < 16; i++) {
        if (!used.has(i)) return i;
    }
    return 0;
}

function renderRacksPanel() {
    updateRacksBadge();
    document.querySelectorAll('.rack-song-btn').forEach(btn => {
        const step = Number(btn.dataset.songStep);
        const isAct = (step === liveRacksState.songActive);
        const isPend = (!isAct && step === liveRacksState.songPending);
        const hasDef = liveRacksState.songDefined && liveRacksState.songDefined.size > 0;
        const defined = hasDef ? liveRacksState.songDefined.has(step) : false;
        btn.classList.toggle('is-active', isAct);
        btn.classList.toggle('is-queued', isPend);
        btn.classList.toggle('has-content', defined);
        btn.classList.toggle('is-empty-slot', hasDef && !defined && !isAct && !isPend);
    });
    const stopBtn = document.getElementById('racks-song-stop-btn');
    if (stopBtn) stopBtn.classList.toggle('is-danger', liveRacksState.songActive >= 0);

    const demoBar = document.getElementById('racks-demo-bar');
    const demoToggleBtn = document.getElementById('racks-demos-toggle-btn');
    const racksCount = (liveRacksState.racks || []).length;
    const showDemos = (liveRacksState.demosOpen !== null) ? liveRacksState.demosOpen : (racksCount === 0);
    if (demoBar) demoBar.style.display = showDemos ? '' : 'none';
    if (demoToggleBtn) demoToggleBtn.classList.toggle('active', showDemos);

    if (liveRacksState.activeSliderRackId !== null) return;

    const body = document.getElementById('racks-body');
    if (!body) return;
    body.innerHTML = '';

    const racks = (liveRacksState.racks || []).slice().sort((a, b) => a.id - b.id);
    if (racks.length === 0) {
        const empty = document.createElement('div');
        empty.className = 'racks-empty';
        empty.innerHTML = 'No instrument racks loaded yet.<br>Click <strong>4-Rack Jam</strong> above, drop a <code>.sk</code> file here, or run <code>[my_rack.sk] rack/load 0</code>.';
        body.appendChild(empty);
        return;
    }

    for (const rack of racks) {
        const card = document.createElement('div');
        card.className = 'rack-card' + (rack.muted ? ' is-muted' : '');

        // Header
        const hdr = document.createElement('div');
        hdr.className = 'rack-card-header';

        const titleWrap = document.createElement('div');
        titleWrap.className = 'rack-card-title';
        const idBadge = document.createElement('span');
        idBadge.className = 'rack-id-badge';
        idBadge.textContent = '#' + rack.id;
        const nameEl = document.createElement('span');
        nameEl.className = 'rack-name-text';
        nameEl.textContent = rack.name || ('rack_' + rack.id);
        nameEl.title = nameEl.textContent;
        const metaEl = document.createElement('span');
        metaEl.className = 'rack-meta-pill';
        metaEl.textContent = `${rack.voiceLimit}v · ${rack.patternLimit}p`;
        titleWrap.appendChild(idBadge);
        titleWrap.appendChild(nameEl);
        titleWrap.appendChild(metaEl);

        const actions = document.createElement('div');
        actions.className = 'rack-card-actions';

        const enterBtn = document.createElement('button');
        enterBtn.type = 'button';
        enterBtn.className = 'racks-pill-btn';
        enterBtn.textContent = 'Enter';
        enterBtn.title = `Switch terminal context into rack ${rack.id} (rack ${rack.id})`;
        enterBtn.addEventListener('click', (e) => {
            e.stopPropagation();
            sendSkredCommand(`rack ${rack.id}`);
            printToTerminal(`Entered rack ${rack.id} [${rack.name || rack.id}] — type "rack -" to return to global`, 'system');
        });

        const unloadBtn = document.createElement('button');
        unloadBtn.type = 'button';
        unloadBtn.className = 'racks-pill-btn';
        unloadBtn.textContent = '×';
        unloadBtn.title = `Unload rack ${rack.id}`;
        unloadBtn.addEventListener('click', (e) => {
            e.stopPropagation();
            sendRackAction({ action: 'unload', id: rack.id });
        });

        actions.appendChild(enterBtn);
        actions.appendChild(unloadBtn);
        hdr.appendChild(titleWrap);
        hdr.appendChild(actions);
        card.appendChild(hdr);

        // Gain + Mute row
        const gainRow = document.createElement('div');
        gainRow.className = 'rack-row';
        const gainLbl = document.createElement('span');
        gainLbl.className = 'rack-row-label';
        gainLbl.textContent = 'Gain';

        const slider = document.createElement('input');
        slider.type = 'range';
        slider.className = 'rack-gain-slider';
        slider.min = '-24';
        slider.max = '6';
        slider.step = '0.5';
        const clampedGain = Math.max(-24, Math.min(6, Number(rack.gainDb) || 0));
        slider.value = String(clampedGain);
        slider.setAttribute('aria-label', `Rack ${rack.id} gain dB`);

        const dbReadout = document.createElement('span');
        dbReadout.className = 'rack-gain-readout';
        dbReadout.textContent = formatRackDb(clampedGain);

        let rafPending = false;
        slider.addEventListener('pointerdown', () => {
            liveRacksState.activeSliderRackId = rack.id;
        });
        const finishSlide = () => {
            if (liveRacksState.activeSliderRackId === rack.id) {
                liveRacksState.activeSliderRackId = null;
            }
            sendRackAction({ action: 'gain', id: rack.id, value: Number(slider.value), refresh: true });
        };
        slider.addEventListener('pointerup', finishSlide);
        slider.addEventListener('pointercancel', finishSlide);
        slider.addEventListener('change', finishSlide);
        slider.addEventListener('input', () => {
            const val = Number(slider.value);
            dbReadout.textContent = formatRackDb(val);
            if (rafPending) return;
            rafPending = true;
            requestAnimationFrame(() => {
                rafPending = false;
                sendRackAction({ action: 'gain', id: rack.id, value: Number(slider.value), refresh: false });
            });
        });

        const muteBtn = document.createElement('button');
        muteBtn.type = 'button';
        muteBtn.className = 'racks-pill-btn' + (rack.muted ? ' is-danger' : '');
        muteBtn.textContent = rack.muted ? 'MUTED' : 'MUTE';
        muteBtn.title = rack.muted ? `Unmute rack ${rack.id}` : `Mute rack ${rack.id}`;
        muteBtn.addEventListener('click', (e) => {
            e.stopPropagation();
            sendRackAction({ action: 'mute', id: rack.id, value: rack.muted ? 0 : 1 });
        });

        gainRow.appendChild(gainLbl);
        gainRow.appendChild(slider);
        gainRow.appendChild(dbReadout);
        gainRow.appendChild(muteBtn);
        card.appendChild(gainRow);

        // Rate row
        const rateRow = document.createElement('div');
        rateRow.className = 'rack-row';
        const rateLbl = document.createElement('span');
        rateLbl.className = 'rack-row-label';
        rateLbl.textContent = 'Rate';
        const rateWrap = document.createElement('div');
        rateWrap.className = 'rack-pads-wrap';
        const curRate = Number(rack.rateScale) || 1;
        for (const preset of RACK_RATE_PRESETS) {
            const rBtn = document.createElement('button');
            rBtn.type = 'button';
            rBtn.className = 'racks-pill-btn' + (Math.abs(curRate - preset) < 0.05 ? ' is-active' : '');
            rBtn.textContent = preset + '×';
            rBtn.title = `Set rack ${rack.id} polymetric tempo multiplier to ${preset}x`;
            rBtn.addEventListener('click', (e) => {
                e.stopPropagation();
                sendRackAction({ action: 'rate', id: rack.id, value: preset });
            });
            rateWrap.appendChild(rBtn);
        }
        rateRow.appendChild(rateLbl);
        rateRow.appendChild(rateWrap);
        card.appendChild(rateRow);

        // Scenes row
        const sceneRow = document.createElement('div');
        sceneRow.className = 'rack-row';
        const sceneLbl = document.createElement('span');
        sceneLbl.className = 'rack-row-label';
        sceneLbl.textContent = 'Scene';
        const sceneWrap = document.createElement('div');
        sceneWrap.className = 'rack-pads-wrap';
        const sceneMap = new Map();
        if (Array.isArray(rack.scenes)) {
            for (const sc of rack.scenes) sceneMap.set(sc.id, sc);
        }
        const highestPopScene = Array.isArray(rack.scenes) && rack.scenes.length
            ? Math.max(...rack.scenes.map(sc => sc.id)) : 0;
        const maxScene = Math.min(15, Math.max(3, highestPopScene, rack.activeScene >= 0 ? rack.activeScene : 0, rack.pendingScene >= 0 ? rack.pendingScene : 0));
        const hasSceneInfo = Array.isArray(rack.scenes) && rack.scenes.length > 0;
        for (let s = 0; s <= maxScene; s++) {
            const isAct = (s === rack.activeScene);
            const isPend = (!isAct && s === rack.pendingScene);
            const scInfo = sceneMap.get(s);
            const populated = !!(scInfo && ((scInfo.patterns && scInfo.patterns.length > 0) || scInfo.title));
            const sBtn = document.createElement('button');
            sBtn.type = 'button';
            sBtn.className = 'racks-pill-btn'
                + (isAct ? ' is-active' : (isPend ? ' is-queued' : ''))
                + (populated ? ' has-content' : (hasSceneInfo && !isAct && !isPend ? ' is-empty-slot' : ''));
            sBtn.textContent = (scInfo && scInfo.title) ? `${s} ${scInfo.title}` : String(s);
            const tipDetail = populated
                ? `${scInfo.title ? ': ' + scInfo.title : ''}${scInfo.patterns && scInfo.patterns.length ? ' (' + scInfo.patterns.map(p => 'p' + p).join(', ') + ')' : ''}`
                : (hasSceneInfo ? ' (empty)' : '');
            sBtn.title = `Rack ${rack.id} Scene ${s}${tipDetail} — click = downbeat cue, Shift+click = immediate`;
            sBtn.addEventListener('click', (e) => {
                e.stopPropagation();
                sendRackAction({ action: 'scene', id: rack.id, scene: s, immediate: e.shiftKey ? 1 : 0 });
            });
            sceneWrap.appendChild(sBtn);
        }
        sceneRow.appendChild(sceneLbl);
        sceneRow.appendChild(sceneWrap);
        card.appendChild(sceneRow);

        // Patterns row (only if rack has patterns)
        if (Array.isArray(rack.patterns) && rack.patterns.length > 0) {
            const patRow = document.createElement('div');
            patRow.className = 'rack-row';
            const patLbl = document.createElement('span');
            patLbl.className = 'rack-row-label';
            patLbl.textContent = 'Pats';
            const patWrap = document.createElement('div');
            patWrap.className = 'rack-pads-wrap';
            for (const pat of rack.patterns) {
                const ui = getPatternUiState({ running: pat.state, queued: pat.queued });
                const meta = formatPatternStepsMeta(pat);
                const grp = document.createElement('span');
                grp.className = 'rack-pat-group';
                const pBtn = document.createElement('button');
                pBtn.type = 'button';
                pBtn.className = 'rack-pat-pad'
                    + (ui.cls ? ' ' + ui.cls : '')
                    + (!meta.hasContent ? ' is-empty-pat' : '');
                const dotSpan = document.createElement('span');
                dotSpan.className = 'seq-pad-dot' + (meta.hasContent ? ' filled' : '');
                const labelText = pat.title ? `p${pat.id} ${pat.title}` : `p${pat.id}`;
                const lblSpan = document.createElement('span');
                lblSpan.className = 'rack-pat-label';
                lblSpan.textContent = labelText;
                const metaSpan = document.createElement('span');
                metaSpan.className = 'rack-pat-meta';
                metaSpan.textContent = meta.text;
                const stSpan = document.createElement('span');
                stSpan.className = 'rack-pat-state';
                stSpan.textContent = ui.badge;
                pBtn.appendChild(dotSpan);
                pBtn.appendChild(lblSpan);
                pBtn.appendChild(metaSpan);
                pBtn.appendChild(stSpan);
                const tipSteps = (typeof pat.activeSteps === 'number' && pat.activeSteps >= 0)
                    ? `${pat.activeSteps}/${pat.steps} active steps`
                    : `${pat.steps} steps`;
                pBtn.title = `Rack ${rack.id} pattern ${pat.id}${pat.title ? ': ' + pat.title : ''} (${tipSteps}) [${ui.badge}] — click to toggle, right-click or Edit to inspect steps`;
                pBtn.addEventListener('click', (e) => {
                    e.stopPropagation();
                    let nextState;
                    if (pat.state === 1) {
                        nextState = (pat.queued === 2) ? -1 : 0;
                    } else {
                        nextState = (pat.queued === 1) ? -1 : 1;
                    }
                    sendRackAction({ action: 'pattern', id: rack.id, pattern: pat.id, state: nextState });
                });
                const patLabel = `rack ${rack.id} (${rack.name || 'rack'}) · p${pat.id}${pat.title ? ' ' + pat.title : ''}`;
                pBtn.addEventListener('contextmenu', (e) => {
                    e.preventDefault();
                    e.stopPropagation();
                    openStepEditor(rack.id, pat.id, patLabel, pat.physId);
                });
                const editBtn = document.createElement('button');
                editBtn.type = 'button';
                editBtn.className = 'pat-edit-chip';
                editBtn.textContent = 'Edit';
                editBtn.title = `Edit steps of ${patLabel}`;
                editBtn.addEventListener('click', (e) => {
                    e.stopPropagation();
                    openStepEditor(rack.id, pat.id, patLabel, pat.physId);
                });
                grp.appendChild(pBtn);
                grp.appendChild(editBtn);
                patWrap.appendChild(grp);
            }
            patRow.appendChild(patLbl);
            patRow.appendChild(patWrap);
            card.appendChild(patRow);
        }

        body.appendChild(card);
    }
}

async function fetchDemoRackBytes(filename) {
    const resp = await fetch(DEMO_RACKS_BASE + filename);
    if (!resp.ok) throw new Error(`HTTP ${resp.status} fetching ${filename}`);
    return new Uint8Array(await resp.arrayBuffer());
}

async function loadDemoJamSession() {
    if (liveRacksState.loading) return;
    if (typeof unlockAudio === 'function') unlockAudio();
    if (workletAudioContext && workletAudioContext.state === 'suspended') {
        workletAudioContext.resume().catch(() => {});
    }
    if (!ensureBooted()) return;
    liveRacksState.loading = true;
    setRacksStatusHint('Fetching 4-Rack Jam demo...');
    try {
        const files = ['909_kit.sk', 'acid_bass.sk', 'poly_pad.sk', 'polymetric_arp.sk', 'jam_session.sk'];
        const buffers = await Promise.all(files.map(f => fetchDemoRackBytes(f)));
        for (let i = 0; i < files.length - 1; i++) {
            writeVirtualFile('demos/racks/' + files[i], buffers[i]);
        }
        const runCmd = '[demos/racks/jam_session.sk] load';
        const posted = writeVirtualFile('demos/racks/jam_session.sk', buffers[files.length - 1], runCmd);
        if (!posted) sendSkredCommand(runCmd);
        printToTerminal('Loaded 6.1 4-Rack Jam (909 Kit + Acid Bass + Poly Pad + Polymetric Arp)', 'system');
        setRacksStatusHint('4-Rack Jam running');
        scheduleSeqSnapshot(300);
        setTimeout(requestSeqSnapshot, 900);
    } catch (err) {
        console.error('[Racks] demo jam load failed:', err);
        printToTerminal('Failed to fetch 4-Rack Jam demo: ' + err.message, 'error');
        setRacksStatusHint('Demo fetch failed');
    } finally {
        liveRacksState.loading = false;
    }
}

async function loadDemoSingleRack(filename) {
    if (liveRacksState.loading) return;
    if (typeof unlockAudio === 'function') unlockAudio();
    if (workletAudioContext && workletAudioContext.state === 'suspended') {
        workletAudioContext.resume().catch(() => {});
    }
    if (!ensureBooted()) return;
    liveRacksState.loading = true;
    setRacksStatusHint('Loading ' + filename + '...');
    try {
        const bytes = await fetchDemoRackBytes(filename);
        const slot = nextFreeRackSlot();
        const vfsPath = 'demos/racks/' + filename;
        const runCmd = `[${vfsPath}] rack/load ${slot}`;
        const posted = writeVirtualFile(vfsPath, bytes, runCmd);
        if (!posted) sendSkredCommand(runCmd);
        printToTerminal(`Loaded [${vfsPath}] into rack ${slot}`, 'system');
        setRacksStatusHint(`Loaded ${filename} -> rack ${slot}`);
        scheduleSeqSnapshot(250);
        setTimeout(requestSeqSnapshot, 750);
    } catch (err) {
        console.error('[Racks] single rack load failed:', err);
        printToTerminal(`Failed to fetch ${filename}: ${err.message}`, 'error');
        setRacksStatusHint('Rack fetch failed');
    } finally {
        liveRacksState.loading = false;
    }
}

async function loadLocalRackFile(file) {
    if (!file) return;
    if (typeof unlockAudio === 'function') unlockAudio();
    if (workletAudioContext && workletAudioContext.state === 'suspended') {
        workletAudioContext.resume().catch(() => {});
    }
    if (!ensureBooted()) return;
    try {
        const bytes = new Uint8Array(await file.arrayBuffer());
        const name = file.name;
        if (name.toLowerCase().endsWith('.zip')) {
            const runCmd = `[${name}] GS<`;
            const posted = writeVirtualFile(name, bytes, runCmd);
            if (!posted) sendSkredCommand(runCmd);
            printToTerminal(`Loaded session archive [${name}]`, 'system');
        } else {
            const slot = nextFreeRackSlot();
            const runCmd = `[${name}] rack/load ${slot}`;
            const posted = writeVirtualFile(name, bytes, runCmd);
            if (!posted) sendSkredCommand(runCmd);
            printToTerminal(`Loaded [${name}] into rack ${slot}`, 'system');
            setRacksStatusHint(`Loaded ${name} -> rack ${slot}`);
        }
        scheduleSeqSnapshot(250);
        setTimeout(requestSeqSnapshot, 750);
    } catch (err) {
        console.error('[Racks] local file load failed:', err);
        printToTerminal(`Failed to load ${file.name}: ${err.message}`, 'error');
    }
}

(function initRacksPanel() {
    const panel = document.getElementById('racks-panel');
    const toggleBtn = document.getElementById('racks-toggle');
    const closeBtn = document.getElementById('racks-close-btn');
    const refreshBtn = document.getElementById('racks-refresh-btn');
    const newBtn = document.getElementById('racks-new-btn');
    const demosToggleBtn = document.getElementById('racks-demos-toggle-btn');
    const loadBtn = document.getElementById('racks-load-btn');
    const fileInput = document.getElementById('racks-file-input');
    const jamBtn = document.getElementById('racks-demo-jam-btn');
    const songStopBtn = document.getElementById('racks-song-stop-btn');
    const hdr = panel ? panel.querySelector('.racks-header') : null;

    function startFallbackEventPump() {
        // AudioWorklet pushes control events every 128-sample block with zero polling.
        // Only drain _skred_control_event_poll on a timer when running in main-thread fallback mode.
        if (workletNode || liveRacksState.fallbackEventTimer) return;
        liveRacksState.fallbackEventTimer = setInterval(pollMainThreadControlEvents, 80);
    }

    function stopFallbackEventPump() {
        if (liveRacksState.fallbackEventTimer) {
            clearInterval(liveRacksState.fallbackEventTimer);
            liveRacksState.fallbackEventTimer = null;
        }
    }

    function setOpen(open) {
        liveRacksState.open = !!open;
        if (panel) panel.classList.toggle('racks-open', liveRacksState.open);
        if (toggleBtn) toggleBtn.classList.toggle('active', liveRacksState.open);
        if (liveRacksState.open) {
            _lastSeqSnapSig = '';
            requestSeqSnapshot();
            renderRacksPanel();
            startFallbackEventPump();
        } else {
            stopFallbackEventPump();
        }
        syncLiveSeqPollTimer();
    }

    if (toggleBtn) toggleBtn.addEventListener('click', (e) => { e.stopPropagation(); setOpen(!liveRacksState.open); });
    if (closeBtn) closeBtn.addEventListener('click', (e) => { e.stopPropagation(); setOpen(false); });
    if (refreshBtn) refreshBtn.addEventListener('click', (e) => { e.stopPropagation(); requestSeqSnapshot(); });
    if (newBtn) newBtn.addEventListener('click', (e) => {
        e.stopPropagation();
        if (typeof unlockAudio === 'function') unlockAudio();
        if (!ensureBooted()) return;
        const slot = nextFreeRackSlot();
        sendSkredCommand(`[rack${slot}] rack! ${slot} 6 4; rack ${slot}`);
        printToTerminal(`Created rack ${slot} [rack${slot}] (6v · 4p) and entered context — type "rack -1" for global`, 'system');
        setRacksStatusHint(`Created rack #${slot}`);
        liveRacksState.demosOpen = false;
        scheduleSeqSnapshot(180);
    });
    if (demosToggleBtn) demosToggleBtn.addEventListener('click', (e) => {
        e.stopPropagation();
        const racksCount = (liveRacksState.racks || []).length;
        const cur = (liveRacksState.demosOpen !== null) ? liveRacksState.demosOpen : (racksCount === 0);
        liveRacksState.demosOpen = !cur;
        renderRacksPanel();
    });
    if (loadBtn && fileInput) {
        loadBtn.addEventListener('click', (e) => { e.stopPropagation(); fileInput.click(); });
        fileInput.addEventListener('change', () => {
            if (fileInput.files && fileInput.files.length > 0) {
                for (const f of fileInput.files) loadLocalRackFile(f);
                fileInput.value = '';
            }
        });
    }
    if (jamBtn) jamBtn.addEventListener('click', (e) => { e.stopPropagation(); loadDemoJamSession(); });
    if (songStopBtn) songStopBtn.addEventListener('click', (e) => {
        e.stopPropagation();
        sendRackAction({ action: 'song_stop' });
    });
    document.querySelectorAll('.rack-song-btn').forEach(btn => {
        btn.addEventListener('click', (e) => {
            e.stopPropagation();
            const step = Number(btn.dataset.songStep) || 0;
            sendRackAction({ action: 'song_cue', step, immediate: e.shiftKey ? 1 : 0 });
        });
    });
    document.querySelectorAll('.rack-demo-single-btn').forEach(btn => {
        btn.addEventListener('click', (e) => {
            e.stopPropagation();
            const f = btn.dataset.rackFile;
            if (f) loadDemoSingleRack(f);
        });
    });

    // Drag-and-drop .sk / .zip rack files onto the panel
    if (panel) {
        panel.addEventListener('dragover', (e) => {
            e.preventDefault();
            e.stopPropagation();
            panel.classList.add('racks-drop-over');
        });
        panel.addEventListener('dragleave', (e) => {
            if (e.target === panel) panel.classList.remove('racks-drop-over');
        });
        panel.addEventListener('drop', (e) => {
            e.preventDefault();
            e.stopPropagation();
            panel.classList.remove('racks-drop-over');
            const files = e.dataTransfer ? e.dataTransfer.files : null;
            if (files && files.length > 0) {
                for (const f of files) loadLocalRackFile(f);
            }
        });
    }

    // Draggable header
    if (panel && hdr) {
        let dragging = false, sx = 0, sy = 0, sl = 0, st = 0;
        hdr.addEventListener('pointerdown', (e) => {
            if (e.target && e.target.closest('button, input, label, select, a')) return;
            const r = panel.getBoundingClientRect();
            dragging = true; sx = e.clientX; sy = e.clientY; sl = r.left; st = r.top;
            panel.style.left = sl + 'px'; panel.style.top = st + 'px'; panel.style.right = 'auto';
            hdr.setPointerCapture(e.pointerId);
        });
        hdr.addEventListener('pointermove', (e) => {
            if (!dragging) return;
            panel.style.left = Math.min(Math.max(0, window.innerWidth - panel.offsetWidth), Math.max(0, sl + e.clientX - sx)) + 'px';
            panel.style.top = Math.min(Math.max(0, window.innerHeight - panel.offsetHeight), Math.max(0, st + e.clientY - sy)) + 'px';
        });
        const end = (e) => { if (!dragging) return; dragging = false; try { hdr.releasePointerCapture(e.pointerId); } catch (_) {} };
        hdr.addEventListener('pointerup', end);
        hdr.addEventListener('pointercancel', end);
    }
})();

// --- Visual Pattern / Step Editor (supports both Modular Racks and global patterns) ---
const stepEditorState = {
    open: false,
    ctrId: -1,
    pattern: -1,
    physId: -1,
    label: '',
    steps: [],
    selectedStep: 0,
    playhead: -1,
    brush: 'v0 l1',
    savedStepText: new Map(),
    undoStack: [],
    redoStack: []
};

function updateStepEditorUndoButtons() {
    const uBtn = document.getElementById('step-ed-undo-btn');
    if (uBtn) {
        uBtn.disabled = stepEditorState.undoStack.length === 0;
        uBtn.title = stepEditorState.undoStack.length > 0
            ? `Undo last step edit (${stepEditorState.undoStack.length} available, Ctrl+Z)`
            : 'Nothing to undo (Ctrl+Z)';
    }
}

function pushStepEditorUndo() {
    if (stepEditorState.pattern < 0 || !Array.isArray(stepEditorState.steps)) return;
    stepEditorState.undoStack.push({
        steps: stepEditorState.steps.slice(),
        selectedStep: stepEditorState.selectedStep
    });
    if (stepEditorState.undoStack.length > 40) stepEditorState.undoStack.shift();
    stepEditorState.redoStack = [];
    updateStepEditorUndoButtons();
}

function applyStepEditorUndoSnapshot(target, statusLabel) {
    if (!target || stepEditorState.pattern < 0) return;
    const prevSteps = stepEditorState.steps.slice();
    const nextSteps = target.steps.slice();
    const lenChanged = nextSteps.length !== prevSteps.length;
    if (lenChanged) {
        sendPatternSetLength(stepEditorState.ctrId, stepEditorState.pattern, nextSteps.length, { skipUndo: true });
    }
    const edits = [];
    for (let i = 0; i < nextSteps.length; i++) {
        const prevTxt = (i < prevSteps.length ? prevSteps[i] : '') || '';
        const nextTxt = nextSteps[i] || '';
        if (lenChanged || prevTxt !== nextTxt) {
            edits.push({ step: i, text: nextTxt });
        }
    }
    stepEditorState.steps = nextSteps;
    stepEditorState.selectedStep = Math.max(0, Math.min(Math.max(0, nextSteps.length - 1), target.selectedStep | 0));
    if (edits.length > 0) {
        sendPatternEdits(stepEditorState.ctrId, stepEditorState.pattern, edits, { skipUndo: true });
    }
    renderStepEditorGrid();
    updateStepEditorUndoButtons();
    setStepEditorStatus(statusLabel, false);
}

function undoStepEditor() {
    if (stepEditorState.undoStack.length === 0 || stepEditorState.pattern < 0) return false;
    stepEditorState.redoStack.push({
        steps: stepEditorState.steps.slice(),
        selectedStep: stepEditorState.selectedStep
    });
    if (stepEditorState.redoStack.length > 40) stepEditorState.redoStack.shift();
    const snap = stepEditorState.undoStack.pop();
    applyStepEditorUndoSnapshot(snap, `Undid step edit (${stepEditorState.undoStack.length} left)`);
    return true;
}

function redoStepEditor() {
    if (stepEditorState.redoStack.length === 0 || stepEditorState.pattern < 0) return false;
    stepEditorState.undoStack.push({
        steps: stepEditorState.steps.slice(),
        selectedStep: stepEditorState.selectedStep
    });
    const snap = stepEditorState.redoStack.pop();
    applyStepEditorUndoSnapshot(snap, 'Redid step edit');
    return true;
}

function setStepEditorStatus(msg, isError) {
    const el = document.getElementById('step-ed-status');
    if (!el) return;
    el.textContent = msg || 'Arrows: select \u00B7 Space/dbl-click: toggle \u00B7 Enter: edit';
    el.classList.toggle('is-error', !!isError);
}

function updateStepEditorBrushLabel() {
    const el = document.getElementById('step-ed-brush');
    if (el) el.textContent = `Brush: ${stepEditorState.brush || '-'}`;
}

function isStepRest(txt) {
    return !(txt || '').trim();
}

function isStepCtrl(txt) {
    const s = (txt || '').trim();
    return s.startsWith('-');
}

function readPatternStepsDirectFromModule(ctrId, pattern) {
    if (typeof Module === 'undefined' || !Module || typeof Module._skred_container_pattern_step !== 'function') {
        return null;
    }
    const m = Module;
    let count = 0, pointer = -1, physId = pattern, title = '';
    const bufSize = 512;
    const bufPtr = m._malloc ? m._malloc(bufSize) : 0;
    const pInfoPtr = (ctrId >= 0 && m._malloc) ? m._malloc(128) : 0;
    const steps = [];
    try {
        if (ctrId >= 0 && pInfoPtr && typeof m._skred_container_pattern_snapshot === 'function') {
            if (m._skred_container_pattern_snapshot(ctrId, pattern, pInfoPtr) === 0) {
                const pdv = new DataView(m.HEAPU8.buffer, pInfoPtr, 100);
                physId = pdv.getInt16(2, true);
                count = pdv.getInt32(16, true);
                pointer = pdv.getInt32(20, true);
                title = m.UTF8ToString(pInfoPtr + 36, 64);
            }
        } else if (ctrId < 0) {
            if (typeof m._skred_pattern_step_count === 'function') count = m._skred_pattern_step_count(pattern) | 0;
            if (typeof m._skred_pattern_title === 'function') {
                const tp = m._skred_pattern_title(pattern);
                title = tp ? m.UTF8ToString(tp) : '';
            }
        }
        const clamped = Math.max(0, Math.min(4096, count));
        if (bufPtr) {
            for (let s = 0; s < clamped; s++) {
                const rc = m._skred_container_pattern_step(ctrId, pattern, s, bufPtr, bufSize);
                steps.push(rc === 0 ? m.UTF8ToString(bufPtr) : '');
            }
        }
    } finally {
        if (bufPtr) m._free(bufPtr);
        if (pInfoPtr) m._free(pInfoPtr);
    }
    return { ctrId, pattern, physId, count: steps.length, pointer, title, steps };
}

function requestPatternSteps(ctrId, pattern) {
    if (useWorklet && workletReady && workletNode) {
        workletNode.port.postMessage({ type: 'pattern_steps', ctrId: ctrId | 0, pattern: pattern | 0 });
        return;
    }
    if (running) {
        const res = readPatternStepsDirectFromModule(ctrId, pattern);
        if (res) handlePatternStepsMsg(res);
    }
}

function sendPatternEdits(ctrId, pattern, edits, opts) {
    if (!Array.isArray(edits) || edits.length === 0) return;
    if (typeof unlockAudio === 'function') unlockAudio();
    if (!ensureBooted()) return;
    if (!(opts && opts.skipUndo) && ctrId === stepEditorState.ctrId && pattern === stepEditorState.pattern) {
        pushStepEditorUndo();
    }
    if (useWorklet && workletReady && workletNode) {
        workletNode.port.postMessage({ type: 'pattern_edit', ctrId: ctrId | 0, pattern: pattern | 0, edits });
        return;
    }
    if (typeof Module !== 'undefined' && Module &&
        typeof Module._skred_pattern_edit_begin === 'function' &&
        typeof Module._skred_pattern_edit_step === 'function' &&
        typeof Module._skred_pattern_edit_commit === 'function') {
        const m = Module;
        const phys = m._skred_pattern_edit_begin(ctrId | 0, pattern | 0);
        if (phys < 0) {
            handlePatternEditResultMsg({ ok: false, ctrId, pattern, error: 'Pattern not found' });
            return;
        }
        let failedStep = -1;
        for (const ed of edits) {
            const s = ed.step | 0;
            const text = typeof ed.text === 'string' ? ed.text : '';
            const cap = Math.max(16, text.length * 4 + 4);
            const ptr = m._malloc(cap);
            if (!ptr) { failedStep = s; break; }
            let rc = -1;
            try {
                m.stringToUTF8(text, ptr, cap);
                rc = m._skred_pattern_edit_step(ctrId | 0, pattern | 0, s, ptr);
            } finally {
                m._free(ptr);
            }
            if (rc !== 0) { failedStep = s; break; }
        }
        if (failedStep >= 0) {
            if (typeof m._skred_pattern_edit_abort === 'function') m._skred_pattern_edit_abort(ctrId | 0, pattern | 0);
            handlePatternEditResultMsg({ ok: false, ctrId, pattern, step: failedStep, error: `Skode compile error on step ${failedStep}` });
            return;
        }
        m._skred_pattern_edit_commit(ctrId | 0, pattern | 0);
        handlePatternEditResultMsg({ ok: true, ctrId, pattern });
        requestPatternSteps(ctrId, pattern);
        scheduleSeqSnapshot(80);
    }
}

function sendPatternSetLength(ctrId, pattern, length, opts) {
    const len = Math.max(1, Math.min(4096, Number(length) | 0));
    if (typeof unlockAudio === 'function') unlockAudio();
    if (!ensureBooted()) return;
    if (!(opts && opts.skipUndo) && ctrId === stepEditorState.ctrId && pattern === stepEditorState.pattern) {
        pushStepEditorUndo();
    }
    if (useWorklet && workletReady && workletNode) {
        workletNode.port.postMessage({ type: 'pattern_set_length', ctrId: ctrId | 0, pattern: pattern | 0, length: len });
        return;
    }
    if (typeof Module !== 'undefined' && Module && typeof Module._skred_pattern_set_length === 'function') {
        const rc = Module._skred_pattern_set_length(ctrId | 0, pattern | 0, len);
        handlePatternEditResultMsg({ ok: rc === 0, ctrId, pattern, error: rc === 0 ? '' : 'Failed to set length' });
        requestPatternSteps(ctrId, pattern);
        scheduleSeqSnapshot(80);
    }
}

function sendPatternDeleteStep(ctrId, pattern, step, opts) {
    if (step < 0 || step >= stepEditorState.steps.length) return;
    if (typeof unlockAudio === 'function') unlockAudio();
    if (!ensureBooted()) return;
    if (!(opts && opts.skipUndo) && ctrId === stepEditorState.ctrId && pattern === stepEditorState.pattern) {
        pushStepEditorUndo();
    }
    if (useWorklet && workletReady && workletNode) {
        workletNode.port.postMessage({ type: 'pattern_delete_step', ctrId: ctrId | 0, pattern: pattern | 0, step: step | 0 });
        return;
    }
    if (typeof Module !== 'undefined' && Module && typeof Module._skred_pattern_delete_step === 'function') {
        const rc = Module._skred_pattern_delete_step(ctrId | 0, pattern | 0, step | 0);
        handlePatternEditResultMsg({ ok: rc === 0, ctrId, pattern, error: rc === 0 ? '' : `Failed to delete step ${step}` });
        requestPatternSteps(ctrId, pattern);
        scheduleSeqSnapshot(80);
    }
}

function sendPatternInsertStep(ctrId, pattern, step, text, opts) {
    const txt = (typeof text === 'string') ? text.trim() : '';
    if (typeof unlockAudio === 'function') unlockAudio();
    if (!ensureBooted()) return;
    if (!(opts && opts.skipUndo) && ctrId === stepEditorState.ctrId && pattern === stepEditorState.pattern) {
        pushStepEditorUndo();
    }
    if (useWorklet && workletReady && workletNode) {
        workletNode.port.postMessage({ type: 'pattern_insert_step', ctrId: ctrId | 0, pattern: pattern | 0, step: step | 0, text: txt });
        return;
    }
    if (typeof Module !== 'undefined' && Module && typeof Module._skred_pattern_insert_step === 'function') {
        const cap = Math.max(16, txt.length * 4 + 4);
        const ptr = Module._malloc(cap);
        let rc = -1;
        if (ptr) {
            try {
                Module.stringToUTF8(txt, ptr, cap);
                rc = Module._skred_pattern_insert_step(ctrId | 0, pattern | 0, step | 0, ptr);
            } finally {
                Module._free(ptr);
            }
        }
        handlePatternEditResultMsg({ ok: rc === 0, ctrId, pattern, error: rc === 0 ? '' : `Failed to insert at step ${step}` });
        requestPatternSteps(ctrId, pattern);
        scheduleSeqSnapshot(80);
    }
}

function getStepGridCols() {
    const grid = document.getElementById('step-ed-grid');
    if (!grid) return 8;
    const style = window.getComputedStyle(grid);
    const cols = style.gridTemplateColumns ? style.gridTemplateColumns.split(' ').filter(Boolean).length : 0;
    return cols > 0 ? cols : 8;
}

function selectStepInEditor(stepIdx) {
    const count = Math.max(1, stepEditorState.steps.length);
    const idx = Math.max(0, Math.min(count - 1, stepIdx | 0));
    stepEditorState.selectedStep = idx;
    const badge = document.getElementById('step-ed-badge');
    const inp = document.getElementById('step-ed-input');
    if (badge) badge.textContent = `Step ${idx}`;
    if (inp) inp.value = stepEditorState.steps[idx] || '';
    document.querySelectorAll('#step-ed-grid .step-cell').forEach(cell => {
        cell.classList.toggle('is-selected', Number(cell.dataset.step) === idx);
    });
}

function toggleStepHitRest(stepIdx) {
    const cur = (stepEditorState.steps[stepIdx] || '').trim();
    let nextText;
    if (!isStepRest(cur)) {
        stepEditorState.savedStepText.set(stepIdx, cur);
        if (!isStepCtrl(cur)) {
            stepEditorState.brush = cur;
            updateStepEditorBrushLabel();
        }
        nextText = '';
    } else {
        nextText = stepEditorState.savedStepText.get(stepIdx) || stepEditorState.brush || 'v0 l1';
    }
    stepEditorState.selectedStep = stepIdx;
    sendPatternEdits(stepEditorState.ctrId, stepEditorState.pattern, [{ step: stepIdx, text: nextText }]);
}

function renderStepEditorGrid() {
    const grid = document.getElementById('step-ed-grid');
    const titleEl = document.getElementById('step-ed-title');
    const lenIn = document.getElementById('step-ed-len-input');
    if (!grid) return;
    const count = stepEditorState.steps.length;
    if (titleEl) {
        titleEl.textContent = `STEPS \u00B7 ${stepEditorState.label || 'pattern'} (${count})`;
    }
    if (lenIn && document.activeElement !== lenIn) {
        lenIn.value = String(count);
    }
    updateStepEditorBrushLabel();
    grid.innerHTML = '';
    const steps = stepEditorState.steps;
    if (!steps.length) {
        const empty = document.createElement('div');
        empty.style.cssText = 'grid-column:1/-1;font-size:10px;color:var(--color-dim);padding:12px 6px;text-align:center;';
        empty.textContent = 'Empty pattern — click +1 or +4 to add steps.';
        grid.appendChild(empty);
        return;
    }
    for (let i = 0; i < steps.length; i++) {
        const txt = (steps[i] || '').trim();
        const isRest = isStepRest(txt);
        const isCtrl = isStepCtrl(txt);
        const active = !isRest && !isCtrl;
        const cell = document.createElement('button');
        cell.type = 'button';
        cell.dataset.step = String(i);
        cell.className = 'step-cell' +
            (i % 4 === 0 ? ' is-beat' : '') +
            (active ? ' is-active' : '') +
            (isCtrl ? ' is-ctrl' : '') +
            (i === stepEditorState.selectedStep ? ' is-selected' : '') +
            (i === stepEditorState.playhead ? ' is-playhead' : '');
        const tipDesc = isRest ? '(empty rest)' : (txt === '-' ? '- (stop pattern)' : txt);
        cell.title = `Step ${i}: ${tipDesc} (click to select, arrows to move, Shift+click or dbl-click to toggle)`;
        cell.innerHTML = `<span class="step-cell-num">${i}</span><span class="step-cell-txt"></span>`;
        cell.querySelector('.step-cell-txt').textContent = isRest ? '\u00B7' : (txt === '-' ? 'STOP (-)' : txt);
        cell.addEventListener('click', (e) => {
            e.stopPropagation();
            if (e.shiftKey) {
                toggleStepHitRest(i);
            } else {
                selectStepInEditor(i);
                grid.focus({ preventScroll: true });
            }
        });
        cell.addEventListener('dblclick', (e) => {
            e.stopPropagation();
            toggleStepHitRest(i);
        });
        grid.appendChild(cell);
    }
    selectStepInEditor(stepEditorState.selectedStep);
}

const _patternStepWaiters = new Map();

function fetchPatternStepsAsync(ctrId, pattern, timeoutMs = 2000) {
    return new Promise((resolve) => {
        const key = `${ctrId | 0}:${pattern | 0}`;
        let list = _patternStepWaiters.get(key);
        if (!list) {
            list = [];
            _patternStepWaiters.set(key, list);
        }
        const timer = setTimeout(() => {
            const arr = _patternStepWaiters.get(key);
            if (arr) {
                const idx = arr.indexOf(entry);
                if (idx >= 0) arr.splice(idx, 1);
                if (arr.length === 0) _patternStepWaiters.delete(key);
            }
            resolve(null);
        }, timeoutMs);
        const entry = {
            resolve: (data) => {
                clearTimeout(timer);
                resolve(data);
            }
        };
        list.push(entry);
        requestPatternSteps(ctrId, pattern);
    });
}

function handlePatternStepsMsg(data) {
    if (!data) return;
    const wKey = `${data.ctrId | 0}:${data.pattern | 0}`;
    const waiters = _patternStepWaiters.get(wKey);
    if (waiters && waiters.length > 0) {
        _patternStepWaiters.delete(wKey);
        for (const w of waiters) {
            try { w.resolve(data); } catch (_) {}
        }
    }
    if (data.ctrId !== stepEditorState.ctrId || data.pattern !== stepEditorState.pattern) return;
    stepEditorState.steps = Array.isArray(data.steps) ? data.steps.slice() : [];
    if (typeof data.physId === 'number' && data.physId >= 0) stepEditorState.physId = data.physId;
    if (typeof data.pointer === 'number') stepEditorState.playhead = data.pointer;
    // Seed brush & step-recorder voice from first active step
    const firstActive = stepEditorState.steps.find(s => !isStepRest(s));
    if (firstActive && (stepEditorState.brush === 'v0 l1' || !stepEditorState.brush)) {
        stepEditorState.brush = firstActive.trim();
    }
    if (firstActive && typeof stepRecState !== 'undefined' && !stepRecState.userPickedVoice) {
        const vm = firstActive.match(/\bv(\d+)\b/i);
        if (vm) {
            const vNum = Math.max(0, Math.min(127, parseInt(vm[1], 10) || 0));
            stepRecState.voice = vNum;
            const vIn = document.getElementById('step-rec-voice');
            if (vIn) vIn.value = String(vNum);
        }
    }
    if (stepEditorState.selectedStep >= stepEditorState.steps.length) {
        stepEditorState.selectedStep = Math.max(0, stepEditorState.steps.length - 1);
    }
    renderStepEditorGrid();
}

function handlePatternEditResultMsg(data) {
    if (!data) return;
    if (data.ok) {
        setStepEditorStatus('Committed atomically', false);
    } else {
        setStepEditorStatus(data.error || 'Step edit failed', true);
    }
}

function updateStepEditorPlayhead(physPat, step) {
    if (!stepEditorState.open || stepEditorState.physId < 0 || physPat !== stepEditorState.physId) return;
    if (stepEditorState.playhead === step) return;
    const prev = stepEditorState.playhead;
    stepEditorState.playhead = step;
    const grid = document.getElementById('step-ed-grid');
    if (!grid) return;
    if (prev >= 0) {
        const prevCell = grid.querySelector(`.step-cell[data-step="${prev}"]`);
        if (prevCell) prevCell.classList.remove('is-playhead');
    }
    const nextCell = grid.querySelector(`.step-cell[data-step="${step}"]`);
    if (nextCell) nextCell.classList.add('is-playhead');
}

function openStepEditor(ctrId, pattern, label, physId) {
    stepEditorState.open = true;
    stepEditorState.ctrId = ctrId | 0;
    stepEditorState.pattern = pattern | 0;
    stepEditorState.physId = (typeof physId === 'number' && physId >= 0) ? physId : (ctrId < 0 ? pattern : -1);
    stepEditorState.label = label || (ctrId >= 0 ? `rack ${ctrId} \u00B7 p${pattern}` : `global y${pattern}`);
    stepEditorState.selectedStep = 0;
    stepEditorState.playhead = -1;
    stepEditorState.savedStepText.clear();
    stepEditorState.undoStack = [];
    stepEditorState.redoStack = [];
    stepEditorState.brush = 'v0 l1';
    updateStepEditorUndoButtons();
    setStepEditorStatus('', false);
    const panel = document.getElementById('step-editor-panel');
    if (panel) {
        panel.classList.remove('step-ed-stream-only');
        panel.classList.add('step-ed-open');
        if (typeof bringPanelToFront === 'function') bringPanelToFront(panel);
    }
    if (typeof stepRecState !== 'undefined') {
        stepRecState.userPickedVoice = false;
        if (stepRecState.mode !== 'pattern' && !stepRecState.drawerOpen) {
            stepRecState.mode = 'pattern';
        }
        if (typeof renderStepRecUi === 'function') renderStepRecUi();
    }
    if (stepEditorState.physId >= 0 && (running || workletReady)) {
        sendSkredCommand(`y${stepEditorState.physId} yc1`);
    }
    requestPatternSteps(stepEditorState.ctrId, stepEditorState.pattern);
    const grid = document.getElementById('step-ed-grid');
    if (grid) requestAnimationFrame(() => grid.focus({ preventScroll: true }));
}

(function initStepEditorPanel() {
    const panel = document.getElementById('step-editor-panel');
    const hdr = panel ? panel.querySelector('.step-ed-header') : null;
    const grid = document.getElementById('step-ed-grid');
    const closeBtn = document.getElementById('step-ed-close-btn');
    const syncBtn = document.getElementById('step-ed-sync-btn');
    const lenIn = document.getElementById('step-ed-len-input');
    const add1Btn = document.getElementById('step-ed-add1-btn');
    const add4Btn = document.getElementById('step-ed-add4-btn');
    const grooveSel = document.getElementById('step-ed-groove-select');
    const grooveVoiceIn = document.getElementById('step-ed-groove-voice');
    const grooveStampBtn = document.getElementById('step-ed-groove-stamp');
    const grooveKitBtn = document.getElementById('step-ed-groove-kit');

    const STEP_GROOVE_PRESETS = [
        { id: 'disco',   name: 'Four-on-Floor Disco', k: [0,4,8,12],        s: [4,12],        ch: [0,1,3,4,5,7,8,9,11,12,13,15], oh: [2,6,10,14], cp: [4,12] },
        { id: 'electro', name: 'TR-808 Electro',      k: [0,3,6,10,12],     s: [4,12],        ch: [0,2,4,6,8,10,12,14],          oh: [14],        cp: [4,12,15] },
        { id: 'break',   name: 'Amen Breakbeat',      k: [0,2,10,11],       s: [4,12],        gs: [7,9,15],                      ch: [0,2,4,6,8,10,12,14], oh: [6] },
        { id: 'acid',    name: 'Acid House 909',      k: [0,4,8,12],        s: [4,12],        ch: [0,1,4,5,8,9,12,13],           oh: [2,6,10,14], cp: [11,14] },
        { id: 'bossa',   name: 'Bossa / Tresillo',    k: [0,3,6,8,11,14],   s: [2,6,10,13],   ch: [0,2,4,6,8,10,12,14],          oh: [],          cp: [4,12] },
        { id: 'halftime',name: 'Half-Time Dub/Trap',  k: [0,6,10],          s: [8],           ch: [0,2,4,5,6,8,10,12,14,15],     oh: [12],        ratchet: [14] },
        { id: 'funk',    name: 'Funky 16th Pocket',   k: [0,2,7,10],        s: [4,12],        gs: [9,11,15],                     ch: [0,2,4,6,8,10,12,14], oh: [14] },
        { id: 'ebm',     name: 'Industrial EBM',      k: [0,4,8,12],        s: [4,12,14],     ch: [0,1,2,3,4,5,6,7,8,9,10,11,12,13,14,15], oh: [2,10], cp: [4,12] }
    ];
    if (grooveSel && grooveSel.options.length === 0) {
        for (const g of STEP_GROOVE_PRESETS) {
            const opt = document.createElement('option');
            opt.value = g.id;
            opt.textContent = g.name;
            grooveSel.appendChild(opt);
        }
    }
    if (grooveStampBtn && grooveSel) {
        grooveStampBtn.addEventListener('click', (e) => {
            e.stopPropagation();
            if (stepEditorState.pattern < 0) return;
            const g = STEP_GROOVE_PRESETS.find(x => x.id === grooveSel.value) || STEP_GROOVE_PRESETS[0];
            const bv = Math.max(0, Math.min(120, parseInt(grooveVoiceIn ? grooveVoiceIn.value : '0', 10) || 0));
            const len = Math.max(1, stepEditorState.steps.length || 16);
            const edits = [];
            for (let s = 0; s < len; s++) {
                const st = s % 16;
                const parts = [];
                if (g.k && g.k.includes(st)) parts.push(`v${bv} l1`);
                if (g.s && g.s.includes(st)) parts.push(`v${bv + 1} l.95`);
                else if (g.gs && g.gs.includes(st)) parts.push(`v${bv + 1} l.45`);
                if (g.ch && g.ch.includes(st)) parts.push(`v${bv + 2} l.72`);
                if (g.oh && g.oh.includes(st)) parts.push(`v${bv + 3} l.85`);
                if (g.cp && g.cp.includes(st)) parts.push(`v${bv + 4} l.88`);
                if (g.ratchet && g.ratchet.includes(st)) parts.push(`v${bv + 2} l.65 z*3`);
                edits.push({ step: s, text: parts.join(' ') });
            }
            sendPatternEdits(stepEditorState.ctrId, stepEditorState.pattern, edits);
            setStepEditorStatus(`Stamped "${g.name}" on v${bv}..v${bv + 4} (${len} steps)`, false);
        });
    }
    if (grooveKitBtn) {
        grooveKitBtn.addEventListener('click', (e) => {
            e.stopPropagation();
            if (!ensureBooted()) return;
            const bv = Math.max(0, Math.min(120, parseInt(grooveVoiceIn ? grooveVoiceIn.value : '0', 10) || 0));
            const cmd = [
                `gen! 100 [drum:kick f:185 end:48 d:0.22 pdecay:0.025 c:0.55 drive:1.55]`,
                `gen! 101 [drum:snare f1:195 f2:260 snap:0.92 d:0.07 tail:0.18 f:3800]`,
                `gen! 102 [drum:hat open:0 d:0.042]`,
                `gen! 103 [drum:hat open:1 d:0.22]`,
                `gen! 104 [drum:clap bursts:4 spread:9 tail:0.18 f:1650]`,
                `v${bv} w100 f440 a-1 p0`,
                `v${bv + 1} w101 f440 a-1.5 p-.05`,
                `v${bv + 2} w102 f440 a-4.5 p.22`,
                `v${bv + 3} w103 f440 a-3.0 p-.22`,
                `v${bv + 4} w104 f440 a-2.0 p.08`
            ].join('\n');
            sendSkredCommand(cmd);
            setStepEditorStatus(`Loaded gen! 5-piece kit on v${bv}..v${bv + 4}`, false);
        });
    }
    const applyBtn = document.getElementById('step-ed-apply-btn');
    const restBtn = document.getElementById('step-ed-rest-btn');
    const copyBtn = document.getElementById('step-ed-copy-btn');
    const pasteBtn = document.getElementById('step-ed-paste-btn');
    const dupBtn = document.getElementById('step-ed-dup-btn');
    const delBtn = document.getElementById('step-ed-del-btn');
    const undoBtn = document.getElementById('step-ed-undo-btn');
    const inp = document.getElementById('step-ed-input');

    function applyCurrentInput() {
        if (!inp) return;
        const text = inp.value.trim();
        if (!isStepRest(text) && !isStepCtrl(text)) {
            stepEditorState.brush = text;
            updateStepEditorBrushLabel();
        }
        sendPatternEdits(stepEditorState.ctrId, stepEditorState.pattern, [{ step: stepEditorState.selectedStep, text }]);
    }

    function applyLengthInput() {
        if (!lenIn) return;
        const n = parseInt(lenIn.value, 10);
        if (!Number.isFinite(n) || n < 1 || n > 4096) {
            lenIn.value = String(stepEditorState.steps.length);
            return;
        }
        if (n !== stepEditorState.steps.length) {
            sendPatternSetLength(stepEditorState.ctrId, stepEditorState.pattern, n);
        }
    }

    function copySelectedToBrush() {
        const val = (inp ? inp.value.trim() : '') || (stepEditorState.steps[stepEditorState.selectedStep] || '').trim();
        if (val) {
            stepEditorState.brush = val;
            updateStepEditorBrushLabel();
            setStepEditorStatus(`Copied "${val}" to brush`, false);
        }
    }

    function duplicateSelectedStep() {
        const cur = (stepEditorState.steps[stepEditorState.selectedStep] || '').trim();
        const insertAt = Math.min(stepEditorState.steps.length, stepEditorState.selectedStep + 1);
        stepEditorState.selectedStep = insertAt;
        sendPatternInsertStep(stepEditorState.ctrId, stepEditorState.pattern, insertAt, cur);
    }

    function deleteSelectedStep() {
        if (stepEditorState.steps.length <= 1) {
            sendPatternEdits(stepEditorState.ctrId, stepEditorState.pattern, [{ step: 0, text: '' }]);
            return;
        }
        const s = stepEditorState.selectedStep;
        if (s >= stepEditorState.steps.length - 1) stepEditorState.selectedStep = Math.max(0, s - 1);
        sendPatternDeleteStep(stepEditorState.ctrId, stepEditorState.pattern, s);
    }

    function moveStepSelection(delta) {
        const len = stepEditorState.steps.length;
        if (!len) return;
        const next = Math.max(0, Math.min(len - 1, stepEditorState.selectedStep + delta));
        selectStepInEditor(next);
        if (grid) {
            const cell = grid.querySelector(`.step-cell[data-step="${next}"]`);
            if (cell) cell.scrollIntoView({ block: 'nearest' });
        }
    }

    if (closeBtn) closeBtn.addEventListener('click', (e) => {
        e.stopPropagation();
        stepEditorState.open = false;
        if (typeof setStepRecArmed === 'function') setStepRecArmed(false);
        if (panel) panel.classList.remove('step-ed-open');
    });
    if (syncBtn) syncBtn.addEventListener('click', (e) => {
        e.stopPropagation();
        requestPatternSteps(stepEditorState.ctrId, stepEditorState.pattern);
    });
    if (lenIn) {
        lenIn.addEventListener('change', applyLengthInput);
        lenIn.addEventListener('keydown', (e) => {
            if (e.key === 'Enter') { e.preventDefault(); applyLengthInput(); if (grid) grid.focus(); }
        });
    }
    if (add1Btn) add1Btn.addEventListener('click', (e) => {
        e.stopPropagation();
        const nextIdx = stepEditorState.steps.length;
        stepEditorState.selectedStep = nextIdx;
        sendPatternSetLength(stepEditorState.ctrId, stepEditorState.pattern, nextIdx + 1);
    });
    if (add4Btn) add4Btn.addEventListener('click', (e) => {
        e.stopPropagation();
        const nextLen = stepEditorState.steps.length + 4;
        sendPatternSetLength(stepEditorState.ctrId, stepEditorState.pattern, nextLen);
    });
    if (applyBtn) applyBtn.addEventListener('click', (e) => { e.stopPropagation(); applyCurrentInput(); });
    if (inp) inp.addEventListener('keydown', (e) => {
        if (e.key === 'Enter') {
            e.preventDefault();
            applyCurrentInput();
        } else if (e.key === 'Escape') {
            e.preventDefault();
            if (grid) grid.focus();
        } else if (e.key === 'ArrowUp') {
            e.preventDefault();
            moveStepSelection(-getStepGridCols());
        } else if (e.key === 'ArrowDown') {
            e.preventDefault();
            moveStepSelection(getStepGridCols());
        } else if (e.altKey && e.key === 'ArrowLeft') {
            e.preventDefault();
            moveStepSelection(-1);
        } else if (e.altKey && e.key === 'ArrowRight') {
            e.preventDefault();
            moveStepSelection(1);
        }
    });
    if (panel) panel.addEventListener('keydown', (e) => {
        const tag = e.target && e.target.tagName;
        if (tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT') return;
        if ((e.ctrlKey || e.metaKey) && !e.altKey) {
            const lk = (e.key || '').toLowerCase();
            if (lk === 'z' && !e.shiftKey) {
                if (undoStepEditor()) { e.preventDefault(); return; }
            } else if (lk === 'y' || (lk === 'z' && e.shiftKey)) {
                if (redoStepEditor()) { e.preventDefault(); return; }
            }
        }
        const recCapturing = (typeof stepRecState !== 'undefined' && stepRecState.armed && stepRecState.qwerty);
        if (e.key === 'ArrowLeft') { e.preventDefault(); moveStepSelection(-1); }
        else if (e.key === 'ArrowRight') { e.preventDefault(); moveStepSelection(1); }
        else if (e.key === 'ArrowUp') { e.preventDefault(); moveStepSelection(-getStepGridCols()); }
        else if (e.key === 'ArrowDown') { e.preventDefault(); moveStepSelection(getStepGridCols()); }
        else if (recCapturing) return;
        else if (e.key === ' ') { e.preventDefault(); toggleStepHitRest(stepEditorState.selectedStep); }
        else if (e.key === 'Enter') { e.preventDefault(); if (inp) { inp.focus(); inp.select(); } }
        else if (e.key === 'Delete' || e.key === 'Backspace') { e.preventDefault(); deleteSelectedStep(); }
        else if ((e.key === 'c' || e.key === 'C') && !e.ctrlKey && !e.metaKey) { e.preventDefault(); copySelectedToBrush(); }
        else if ((e.key === 'v' || e.key === 'V') && !e.ctrlKey && !e.metaKey) {
            e.preventDefault();
            sendPatternEdits(stepEditorState.ctrId, stepEditorState.pattern, [{ step: stepEditorState.selectedStep, text: stepEditorState.brush || '' }]);
        } else if ((e.key === 'd' || e.key === 'D') && !e.ctrlKey && !e.metaKey) {
            e.preventDefault();
            duplicateSelectedStep();
        }
    });
    if (restBtn) restBtn.addEventListener('click', (e) => {
        e.stopPropagation();
        const cur = (stepEditorState.steps[stepEditorState.selectedStep] || '').trim();
        if (!isStepRest(cur)) stepEditorState.savedStepText.set(stepEditorState.selectedStep, cur);
        sendPatternEdits(stepEditorState.ctrId, stepEditorState.pattern, [{ step: stepEditorState.selectedStep, text: '' }]);
    });
    if (copyBtn) copyBtn.addEventListener('click', (e) => { e.stopPropagation(); copySelectedToBrush(); });
    if (pasteBtn) pasteBtn.addEventListener('click', (e) => {
        e.stopPropagation();
        sendPatternEdits(stepEditorState.ctrId, stepEditorState.pattern, [{ step: stepEditorState.selectedStep, text: stepEditorState.brush || '' }]);
    });
    if (dupBtn) dupBtn.addEventListener('click', (e) => { e.stopPropagation(); duplicateSelectedStep(); });
    if (delBtn) delBtn.addEventListener('click', (e) => { e.stopPropagation(); deleteSelectedStep(); });
    if (undoBtn) undoBtn.addEventListener('click', (e) => { e.stopPropagation(); undoStepEditor(); });

    if (panel && hdr) {
        let dragging = false, sx = 0, sy = 0, sl = 0, st = 0;
        hdr.addEventListener('pointerdown', (e) => {
            if (e.target && (e.target.closest('button') || e.target.closest('input') || e.target.closest('label'))) return;
            const r = panel.getBoundingClientRect();
            dragging = true; sx = e.clientX; sy = e.clientY; sl = r.left; st = r.top;
            panel.style.left = sl + 'px'; panel.style.top = st + 'px'; panel.style.right = 'auto';
            hdr.setPointerCapture(e.pointerId);
        });
        hdr.addEventListener('pointermove', (e) => {
            if (!dragging) return;
            panel.style.left = Math.min(Math.max(0, window.innerWidth - panel.offsetWidth), Math.max(0, sl + e.clientX - sx)) + 'px';
            panel.style.top = Math.min(Math.max(0, window.innerHeight - panel.offsetHeight), Math.max(0, st + e.clientY - sy)) + 'px';
        });
        const end = (e) => { if (!dragging) return; dragging = false; try { hdr.releasePointerCapture(e.pointerId); } catch (_) {} };
        hdr.addEventListener('pointerup', end);
        hdr.addEventListener('pointercancel', end);
    }
})();

// --- MIDI & QWERTY Step Recorder (Pattern Steps + /SS Streams / Arrays / Strings) ---
const STEP_REC_NOTE_FLATS  = ['C', 'Db', 'D', 'Eb', 'E', 'F', 'Gb', 'G', 'Ab', 'A', 'Bb', 'B'];
const STEP_REC_NOTE_SHARPS = ['C', 'C#', 'D', 'D#', 'E', 'F', 'F#', 'G', 'G#', 'A', 'A#', 'B'];

const stepRecState = {
    drawerOpen: false,
    armed: false,
    mode: 'pattern',      // 'pattern' | 'ss_notes' | 'ss_midi' | 'ss_hz' | 'str_notes' | 'arr_midi'
    voice: 0,
    userPickedVoice: false,
    octave: 4,            // C4 = 60
    velMode: 'midi',      // 'midi' | '1' | '.88' | '.75'
    qwerty: true,
    showMiniKeys: (typeof window !== 'undefined' && (window.matchMedia && window.matchMedia('(pointer: coarse)').matches || window.innerWidth <= 680)),
    audition: true,
    advance: 1,
    autoGrow: true,
    streamSlot: 0,
    useFlats: true,
    items: [],            // { kind: 'note'|'rest'|'tie', midi?: number, vel?: number }
    heldNotes: new Set(),
    heldKeys: new Map()   // lowerKey -> midi
};

function midiToNoteName(midi, useFlats) {
    const n = Math.max(0, Math.min(127, midi | 0));
    const names = useFlats ? STEP_REC_NOTE_FLATS : STEP_REC_NOTE_SHARPS;
    const oct = Math.floor(n / 12) - 1;
    return `${names[n % 12]}${oct}`;
}

function midiToHzStr(midi) {
    const hz = 440 * Math.pow(2, ((midi | 0) - 69) / 12);
    return hz.toFixed(2).replace(/\.00$/, '');
}

function formatStepRecVelocity(vel7) {
    if (stepRecState.velMode !== 'midi') return stepRecState.velMode;
    const v = Math.max(1, Math.min(127, vel7 | 0));
    if (v >= 124) return '1';
    return (v / 127).toFixed(2).replace(/^0/, '');
}

function insertTextIntoCodeEditor(snippet) {
    const ed = document.getElementById('editor-textarea');
    if (!ed || !snippet) return false;
    if (typeof editorPane !== 'undefined' && editorPane && editorPane.classList.contains('editor-hidden')) {
        if (typeof toggleEditorSplit === 'function') toggleEditorSplit(true);
    }
    const start = (typeof ed.selectionStart === 'number') ? ed.selectionStart : ed.value.length;
    const end = (typeof ed.selectionEnd === 'number') ? ed.selectionEnd : ed.value.length;
    const before = ed.value.slice(0, start);
    const after = ed.value.slice(end);
    const needLeadNl = before.length > 0 && !before.endsWith('\n');
    const needTrailNl = after.length > 0 && !after.startsWith('\n');
    const block = (needLeadNl ? '\n' : '') + snippet + (needTrailNl ? '\n' : '\n');
    ed.value = before + block + after;
    const nextPos = before.length + block.length;
    ed.selectionStart = ed.selectionEnd = nextPos;
    ed.dispatchEvent(new Event('input', { bubbles: true }));
    return true;
}

function buildStepRecStreamOutput() {
    const items = stepRecState.items;
    const mode = stepRecState.mode;
    const slot = Math.max(0, Math.min(127, stepRecState.streamSlot | 0));
    if (mode === 'ss_notes' || mode === 'str_notes') {
        const toks = items.map(it => {
            if (it.kind === 'rest') return '-';
            if (it.kind === 'tie') return '.';
            return midiToNoteName(it.midi, stepRecState.useFlats);
        });
        const str = `[ ${toks.join(' ')} ]`;
        return mode === 'ss_notes' ? `${str} n>d /SS ${slot}` : str;
    }
    if (mode === 'ss_midi' || mode === 'arr_midi') {
        const toks = items.map(it => {
            if (it.kind === 'rest') return '-';
            if (it.kind === 'tie') return '.';
            return String(it.midi | 0);
        });
        const arr = `( ${toks.join(' ')} )`;
        return mode === 'ss_midi' ? `${arr} /SS ${slot}` : arr;
    }
    if (mode === 'ss_hz') {
        const toks = items.map(it => {
            if (it.kind === 'rest') return '-';
            if (it.kind === 'tie') return '.';
            return midiToHzStr(it.midi);
        });
        return `( ${toks.join(' ')} ) /SS ${slot}`;
    }
    return '';
}

function buildStepEditorPatternSkode() {
    const pid = stepEditorState.pattern >= 0 ? stepEditorState.pattern : 0;
    const steps = stepEditorState.steps || [];
    const lines = [`y${pid} yl ${steps.length}`];
    const pat = liveSeqState.patterns.get(pid);
    if (pat && pat.title) {
        lines.push(`[${pat.title.replace(/[\[\]\r\n]/g, ' ').trim()}] yt`);
    }
    // Group identical step texts into concise Skode x0,4,8 lines
    const byText = new Map();
    for (let i = 0; i < steps.length; i++) {
        const t = (steps[i] || '').trim();
        if (!t || t === '.') continue;
        if (!byText.has(t)) byText.set(t, []);
        byText.get(t).push(i);
    }
    for (const [txt, idxs] of byText.entries()) {
        lines.push(`[${txt}] x${idxs.join(',')}`);
    }
    return lines.join('\n');
}

function renderStepRecChips() {
    const box = document.getElementById('step-rec-chips');
    const out = document.getElementById('step-rec-output');
    const cnt = document.getElementById('step-rec-ss-count');
    if (cnt) cnt.textContent = `${stepRecState.items.length} item${stepRecState.items.length === 1 ? '' : 's'}`;
    if (out) out.value = stepRecState.items.length > 0 ? buildStepRecStreamOutput() : '';
    if (!box) return;
    box.innerHTML = '';
    if (stepRecState.items.length === 0) {
        const hint = document.createElement('span');
        hint.className = 'step-rec-empty-hint';
        hint.textContent = 'Play MIDI keyboard, Controls \u2192 Keys, or QWERTY (A W S E D F T G Y H U J K) \u00B7 [ / ] shifts octave';
        box.appendChild(hint);
        return;
    }
    stepRecState.items.forEach((it, idx) => {
        const chip = document.createElement('button');
        chip.type = 'button';
        chip.className = 'step-rec-chip' + (it.kind === 'rest' ? ' is-rest' : (it.kind === 'tie' ? ' is-tie' : ''));
        if (it.kind === 'rest') {
            chip.textContent = '-';
            chip.title = `#${idx}: Rest (-) — click to remove`;
        } else if (it.kind === 'tie') {
            chip.textContent = '.';
            chip.title = `#${idx}: Tie (.) — click to remove`;
        } else {
            const nm = midiToNoteName(it.midi, stepRecState.useFlats);
            chip.textContent = (stepRecState.mode === 'ss_midi' || stepRecState.mode === 'arr_midi')
                ? `${nm} (${it.midi})`
                : (stepRecState.mode === 'ss_hz' ? `${nm} (${midiToHzStr(it.midi)})` : nm);
            chip.title = `#${idx}: ${nm} (MIDI ${it.midi}, ${midiToHzStr(it.midi)} Hz) — click to remove`;
        }
        chip.addEventListener('click', (e) => {
            e.stopPropagation();
            stepRecState.items.splice(idx, 1);
            renderStepRecChips();
        });
        box.appendChild(chip);
    });
    box.scrollTop = box.scrollHeight;
}

function renderStepRecUi() {
    const panel = document.getElementById('step-editor-panel');
    const drawer = document.getElementById('step-rec-drawer');
    const hdrBtn = document.getElementById('step-ed-rec-btn');
    const armBtn = document.getElementById('step-rec-arm-btn');
    const armLbl = document.getElementById('step-rec-arm-lbl');
    const seqBtn = document.getElementById('seq-rec-btn');
    const modeSel = document.getElementById('step-rec-mode');
    const voiceIn = document.getElementById('step-rec-voice');
    const octLbl = document.getElementById('step-rec-oct-lbl');
    const velWrap = document.getElementById('step-rec-vel-wrap');
    const velSel = document.getElementById('step-rec-vel');
    const qwChk = document.getElementById('step-rec-qwerty');
    const audChk = document.getElementById('step-rec-audition');
    const advSel = document.getElementById('step-rec-adv');
    const growChk = document.getElementById('step-rec-grow');
    const patRow = document.getElementById('step-rec-pat-row');
    const ssBox = document.getElementById('step-rec-stream-box');
    const ssWrap = document.getElementById('step-rec-ss-wrap');
    const ssIn = document.getElementById('step-rec-stream-id');
    const accBtn = document.getElementById('step-rec-acc-btn');
    const sendBtn = document.getElementById('step-rec-send-btn');
    const titleEl = document.getElementById('step-ed-title');
    const keysBtn = document.getElementById('step-rec-keys-btn');
    if (keysBtn) keysBtn.classList.toggle('active', !!stepRecState.showMiniKeys);
    if (typeof renderStepRecMiniKeys === 'function') renderStepRecMiniKeys();

    const isPat = (stepRecState.mode === 'pattern');
    const isStreamSendable = (stepRecState.mode === 'ss_notes' || stepRecState.mode === 'ss_midi' || stepRecState.mode === 'ss_hz');
    const isNoteNames = (stepRecState.mode === 'ss_notes' || stepRecState.mode === 'str_notes');

    if (panel) {
        panel.classList.toggle('rec-armed', stepRecState.armed);
        panel.classList.toggle('step-ed-stream-only', !isPat);
    }
    if (drawer) drawer.classList.toggle('is-open', stepRecState.drawerOpen);
    if (hdrBtn) hdrBtn.classList.toggle('is-armed', stepRecState.armed);
    if (armBtn) armBtn.classList.toggle('is-armed', stepRecState.armed);
    if (armLbl) armLbl.textContent = stepRecState.armed ? 'ARMED' : 'REC';
    if (seqBtn) seqBtn.classList.toggle('is-armed', stepRecState.armed);

    if (modeSel) modeSel.value = stepRecState.mode;
    if (voiceIn) voiceIn.value = String(stepRecState.voice);
    if (octLbl) octLbl.textContent = `C${stepRecState.octave}`;
    if (velWrap) velWrap.style.display = isPat ? '' : 'none';
    if (velSel) velSel.value = stepRecState.velMode;
    if (qwChk) qwChk.checked = stepRecState.qwerty;
    if (audChk) audChk.checked = stepRecState.audition;
    if (advSel) advSel.value = String(stepRecState.advance);
    if (growChk) growChk.checked = stepRecState.autoGrow;

    if (patRow) patRow.style.display = isPat ? '' : 'none';
    if (ssBox) ssBox.style.display = isPat ? 'none' : 'flex';
    if (ssWrap) ssWrap.style.display = isStreamSendable ? '' : 'none';
    if (ssIn) ssIn.value = String(stepRecState.streamSlot);
    if (accBtn) {
        accBtn.style.display = isNoteNames ? '' : 'none';
        accBtn.textContent = stepRecState.useFlats ? 'Flats (Bb)' : 'Sharps (A#)';
    }
    if (sendBtn) sendBtn.style.display = isStreamSendable ? '' : 'none';

    if (titleEl) {
        if (!isPat) {
            titleEl.textContent = 'STEP RECORDER \u00B7 /SS & ARRAYS';
        } else if (stepEditorState.pattern >= 0) {
            titleEl.textContent = `STEP EDITOR \u00B7 ${stepEditorState.label || ('y' + stepEditorState.pattern)}`;
        }
    }
    if (!isPat) renderStepRecChips();
}

function releaseStepRecAudition() {
    if (stepRecState.heldNotes.size === 0) return;
    stepRecState.heldNotes.clear();
    stepRecState.heldKeys.clear();
    if (stepRecState.audition && (running || workletReady)) {
        sendSkredCommand(`v${stepRecState.voice} l0`);
    }
}

function setStepRecArmed(armed) {
    stepRecState.armed = !!armed;
    if (stepRecState.armed) {
        stepRecState.drawerOpen = true;
        if (typeof unlockAudio === 'function') unlockAudio();
        if (workletAudioContext && workletAudioContext.state === 'suspended') {
            workletAudioContext.resume().catch(() => {});
        }
        ensureBooted();
        const ae = document.activeElement;
        if (ae && (ae.tagName === 'INPUT' || ae.tagName === 'TEXTAREA' || ae.tagName === 'SELECT')) {
            try { ae.blur(); } catch (_) {}
        }
        const gridEl = document.getElementById('step-ed-grid');
        const panelEl = document.getElementById('step-editor-panel');
        requestAnimationFrame(() => {
            if (stepRecState.mode === 'pattern' && gridEl && gridEl.offsetParent !== null) {
                gridEl.focus({ preventScroll: true });
            } else if (panelEl) {
                panelEl.focus({ preventScroll: true });
            }
        });
        setStepEditorStatus(
            stepRecState.mode === 'pattern'
                ? `REC ARMED on v${stepRecState.voice} \u2014 play MIDI or QWERTY (A..K, Space=Rest, .=Tie, 0=Off, Esc=Stop)`
                : `REC ARMED (${stepRecState.mode}) \u2014 play MIDI or QWERTY (A..K, Space=Rest, .=Tie, Esc=Stop)`,
            false
        );
    } else {
        releaseStepRecAudition();
        setStepEditorStatus('Step recording disarmed', false);
    }
    renderStepRecUi();
}

function setStepRecMode(nextMode) {
    stepRecState.mode = nextMode || 'pattern';
    if (stepRecState.mode === 'pattern' && stepEditorState.pattern < 0) {
        // Attach to first existing pattern or create y0
        const ids = Array.from(liveSeqState.patterns.keys()).sort((a, b) => a - b);
        const pid = ids.length > 0 ? ids[0] : 0;
        if (ids.length === 0 && ensureBooted()) {
            sendPatternSetLength(-1, pid, 16);
        }
        const pat = liveSeqState.patterns.get(pid);
        const lbl = pat && pat.title ? `y${pid} \u00B7 ${pat.title}` : `global y${pid}`;
        openStepEditor(-1, pid, lbl, pid);
    }
    renderStepRecUi();
}

function openStepRecorder(preferredMode) {
    const panel = document.getElementById('step-editor-panel');
    stepRecState.drawerOpen = true;
    if (preferredMode) {
        stepRecState.mode = preferredMode;
    } else if (!stepEditorState.open || stepEditorState.pattern < 0) {
        // If no pattern is currently open, default to Stream /SS capture mode
        stepRecState.mode = (stepRecState.mode === 'pattern') ? 'ss_notes' : stepRecState.mode;
    }
    if (stepRecState.mode === 'pattern' && stepEditorState.pattern >= 0) {
        if (panel) panel.classList.remove('step-ed-stream-only');
    } else if (stepEditorState.pattern < 0 && panel) {
        panel.classList.add('step-ed-stream-only');
    }
    stepEditorState.open = true;
    if (panel) {
        panel.classList.add('step-ed-open');
        if (typeof bringPanelToFront === 'function') bringPanelToFront(panel);
    }
    setStepRecArmed(true);
}

function stepRecAdvanceCursor(delta) {
    const len = stepEditorState.steps.length;
    if (!len) return;
    const cur = stepEditorState.selectedStep;
    let next = cur + delta;
    if (delta > 0 && next >= len) {
        if (stepRecState.autoGrow && len < 4096) {
            const targetLen = Math.min(4096, next + 1);
            stepEditorState.selectedStep = next;
            sendPatternSetLength(stepEditorState.ctrId, stepEditorState.pattern, targetLen);
            return;
        }
        next = next % len;
    } else if (next < 0) {
        next = Math.max(0, next);
    }
    selectStepInEditor(next);
    const grid = document.getElementById('step-ed-grid');
    if (grid) {
        const cell = grid.querySelector(`.step-cell[data-step="${next}"]`);
        if (cell) cell.scrollIntoView({ block: 'nearest' });
    }
}

function stepRecCommitPatternStep(stepText, statusMsg) {
    if (stepEditorState.pattern < 0) return;
    const s = stepEditorState.selectedStep;
    if (stepText && !isStepRest(stepText) && !isStepCtrl(stepText)) {
        stepEditorState.brush = stepText;
        updateStepEditorBrushLabel();
    }
    // Capture undo snapshot BEFORE optimistic local update
    pushStepEditorUndo();
    if (s >= 0 && s < stepEditorState.steps.length) {
        stepEditorState.steps[s] = stepText;
    }
    sendPatternEdits(stepEditorState.ctrId, stepEditorState.pattern, [{ step: s, text: stepText }], { skipUndo: true });
    if (stepRecState.advance > 0) {
        stepRecAdvanceCursor(stepRecState.advance);
    }
    if (statusMsg) setStepEditorStatus(statusMsg, false);
}

function handleStepRecMidiNote(midi, vel7, isNoteOn) {
    if (!stepRecState.armed) return;
    const n = Math.max(0, Math.min(127, midi | 0));
    const v = stepRecState.voice | 0;
    if (isNoteOn) {
        stepRecState.heldNotes.add(n);
        if (stepRecState.audition && ensureBooted()) {
            const lv = formatStepRecVelocity(vel7 || 100);
            sendSkredCommand(`v${v} n${n} l${lv}`);
        }
        const nm = midiToNoteName(n, stepRecState.useFlats);
        if (stepRecState.mode === 'pattern') {
            const lv = formatStepRecVelocity(vel7 || 100);
            const cmd = `v${v} n${n} l${lv}`;
            stepRecCommitPatternStep(cmd, `Rec step ${stepEditorState.selectedStep}: ${nm} (${cmd})`);
        } else {
            stepRecState.items.push({ kind: 'note', midi: n, vel: vel7 || 100 });
            renderStepRecChips();
            setStepEditorStatus(`Captured ${nm} (MIDI ${n}) \u2014 ${stepRecState.items.length} items`, false);
        }
    } else {
        stepRecState.heldNotes.delete(n);
        if (stepRecState.audition && stepRecState.heldNotes.size === 0 && (running || workletReady)) {
            sendSkredCommand(`v${v} l0`);
        }
    }
}

function handleStepRecKeyDown(e) {
    if (!stepRecState.armed) return false;
    if (e.key === 'Escape') {
        e.preventDefault();
        setStepRecArmed(false);
        return true;
    }
    if (!stepRecState.qwerty || e.ctrlKey || e.metaKey || e.altKey) return false;
    const tag = document.activeElement ? document.activeElement.tagName : '';
    if (tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT') return false;

    const k = (e.key || '').toLowerCase();
    if (k === '[') {
        e.preventDefault();
        stepRecState.octave = Math.max(1, stepRecState.octave - 1);
        renderStepRecUi();
        return true;
    }
    if (k === ']') {
        e.preventDefault();
        stepRecState.octave = Math.min(7, stepRecState.octave + 1);
        renderStepRecUi();
        return true;
    }
    if (e.key === ' ') {
        e.preventDefault();
        if (stepRecState.mode === 'pattern') {
            stepRecCommitPatternStep('', `Rest at step ${stepEditorState.selectedStep}`);
        } else {
            stepRecState.items.push({ kind: 'rest' });
            renderStepRecChips();
            setStepEditorStatus(`Added rest (-) \u2014 ${stepRecState.items.length} items`, false);
        }
        return true;
    }
    if (e.key === '.') {
        e.preventDefault();
        if (stepRecState.mode === 'pattern') {
            stepRecAdvanceCursor(Math.max(1, stepRecState.advance));
            setStepEditorStatus(`Tie / skipped to step ${stepEditorState.selectedStep}`, false);
        } else {
            stepRecState.items.push({ kind: 'tie' });
            renderStepRecChips();
            setStepEditorStatus(`Added tie (.) \u2014 ${stepRecState.items.length} items`, false);
        }
        return true;
    }
    if (e.key === '0' && stepRecState.mode === 'pattern') {
        e.preventDefault();
        const cmd = `v${stepRecState.voice} l0`;
        stepRecCommitPatternStep(cmd, `Gate off (${cmd}) at step ${stepEditorState.selectedStep}`);
        return true;
    }
    if (e.key === 'Backspace') {
        e.preventDefault();
        if (stepRecState.mode === 'pattern') {
            const prev = Math.max(0, stepEditorState.selectedStep - Math.max(1, stepRecState.advance));
            selectStepInEditor(prev);
            sendPatternEdits(stepEditorState.ctrId, stepEditorState.pattern, [{ step: prev, text: '' }]);
            setStepEditorStatus(`Cleared step ${prev}`, false);
        } else if (stepRecState.items.length > 0) {
            stepRecState.items.pop();
            renderStepRecChips();
            setStepEditorStatus(`Removed last item (${stepRecState.items.length} left)`, false);
        }
        return true;
    }

    const semi = PC_KEY_SEMITONES[k];
    if (semi !== undefined) {
        e.preventDefault();
        if (e.repeat || stepRecState.heldKeys.has(k)) return true;
        const note = Math.max(0, Math.min(127, (stepRecState.octave + 1) * 12 + semi));
        stepRecState.heldKeys.set(k, note);
        handleStepRecMidiNote(note, 112, true);
        return true;
    }
    return false;
}

function handleStepRecKeyUp(e) {
    if (!stepRecState.heldKeys.size) return false;
    const k = (e.key || '').toLowerCase();
    if (!stepRecState.heldKeys.has(k)) return false;
    const note = stepRecState.heldKeys.get(k);
    stepRecState.heldKeys.delete(k);
    handleStepRecMidiNote(note, 0, false);
    return true;
}

function renderStepRecMiniKeys() {
    const wrap = document.getElementById('step-rec-mini-keys');
    if (!wrap) return;
    wrap.classList.toggle('is-visible', !!stepRecState.showMiniKeys);
    if (!stepRecState.showMiniKeys) return;
    const baseOct = stepRecState.octave | 0;
    if (wrap.dataset.oct === String(baseOct) && wrap.children.length > 0) return;
    wrap.dataset.oct = String(baseOct);
    wrap.innerHTML = '';

    const whites = document.createElement('div');
    whites.className = 'ctrl-piano-whites';
    wrap.appendChild(whites);

    const baseNote = (baseOct + 1) * 12;
    const WHITE_SEMITONES = [0, 2, 4, 5, 7, 9, 11, 12];
    const WHITE_NAMES = ['C', 'D', 'E', 'F', 'G', 'A', 'B', 'C'];
    const BLACK_MAP = [
        { semi: 1, pos: 0.68 }, { semi: 3, pos: 1.72 },
        { semi: 6, pos: 3.66 }, { semi: 8, pos: 4.70 }, { semi: 10, pos: 5.74 }
    ];

    WHITE_SEMITONES.forEach((semi, idx) => {
        const note = Math.min(127, baseNote + semi);
        const k = document.createElement('div');
        k.className = 'ctrl-key-white';
        k.dataset.recMidi = String(note);
        const octNum = semi === 12 ? baseOct + 1 : baseOct;
        k.textContent = (semi === 0 || semi === 12) ? `C${octNum}` : WHITE_NAMES[idx];
        whites.appendChild(k);
    });
    BLACK_MAP.forEach(({ semi, pos }) => {
        const note = Math.min(127, baseNote + semi);
        const k = document.createElement('div');
        k.className = 'ctrl-key-black';
        k.dataset.recMidi = String(note);
        k.style.left = `${((pos / 8) * 100).toFixed(2)}%`;
        wrap.appendChild(k);
    });
}

(function initStepRecDrawer() {
    const hdrBtn = document.getElementById('step-ed-rec-btn');
    const armBtn = document.getElementById('step-rec-arm-btn');
    const keysBtn = document.getElementById('step-rec-keys-btn');
    const miniKeysWrap = document.getElementById('step-rec-mini-keys');
    const modeSel = document.getElementById('step-rec-mode');
    const voiceIn = document.getElementById('step-rec-voice');
    const octDn = document.getElementById('step-rec-oct-dn');
    const octUp = document.getElementById('step-rec-oct-up');
    const velSel = document.getElementById('step-rec-vel');
    const qwChk = document.getElementById('step-rec-qwerty');
    const audChk = document.getElementById('step-rec-audition');
    const advSel = document.getElementById('step-rec-adv');
    const growChk = document.getElementById('step-rec-grow');

    const patRest = document.getElementById('step-rec-pat-rest');
    const patTie = document.getElementById('step-rec-pat-tie');
    const patOff = document.getElementById('step-rec-pat-off');
    const patBack = document.getElementById('step-rec-pat-back');
    const patCopy = document.getElementById('step-rec-pat-copy');
    const patIns = document.getElementById('step-rec-pat-insert');

    const ssIn = document.getElementById('step-rec-stream-id');
    const accBtn = document.getElementById('step-rec-acc-btn');
    const ssRest = document.getElementById('step-rec-ss-rest');
    const ssTie = document.getElementById('step-rec-ss-tie');
    const ssUndo = document.getElementById('step-rec-ss-undo');
    const ssClear = document.getElementById('step-rec-ss-clear');
    const sendBtn = document.getElementById('step-rec-send-btn');
    const insBtn = document.getElementById('step-rec-insert-btn');
    const copyBtn = document.getElementById('step-rec-copy-btn');

    if (hdrBtn) hdrBtn.addEventListener('click', (e) => {
        e.stopPropagation();
        if (!stepRecState.drawerOpen) {
            stepRecState.drawerOpen = true;
            setStepRecArmed(true);
        } else if (stepRecState.armed) {
            setStepRecArmed(false);
        } else {
            stepRecState.drawerOpen = false;
            renderStepRecUi();
        }
    });
    if (armBtn) armBtn.addEventListener('click', (e) => {
        e.stopPropagation();
        setStepRecArmed(!stepRecState.armed);
    });
    if (keysBtn) keysBtn.addEventListener('click', (e) => {
        e.stopPropagation();
        stepRecState.showMiniKeys = !stepRecState.showMiniKeys;
        renderStepRecUi();
    });
    if (miniKeysWrap) {
        const activePtrs = new Map();
        const keyAt = (x, y) => {
            const el = document.elementFromPoint(x, y);
            const k = el ? el.closest('[data-rec-midi]') : null;
            return k && miniKeysWrap.contains(k) ? k : null;
        };
        miniKeysWrap.addEventListener('pointerdown', (e) => {
            e.preventDefault();
            e.stopPropagation();
            const k = keyAt(e.clientX, e.clientY);
            if (!k) return;
            if (!stepRecState.armed) setStepRecArmed(true);
            const note = parseInt(k.dataset.recMidi, 10);
            if (!Number.isFinite(note)) return;
            k.classList.add('is-down');
            activePtrs.set(e.pointerId, { note, el: k });
            try { miniKeysWrap.setPointerCapture(e.pointerId); } catch (_) {}
            handleStepRecMidiNote(note, 112, true);
        });
        const releasePtr = (e) => {
            const info = activePtrs.get(e.pointerId);
            if (!info) return;
            activePtrs.delete(e.pointerId);
            if (info.el) info.el.classList.remove('is-down');
            handleStepRecMidiNote(info.note, 0, false);
        };
        miniKeysWrap.addEventListener('pointerup', releasePtr);
        miniKeysWrap.addEventListener('pointercancel', releasePtr);
    }
    if (modeSel) modeSel.addEventListener('change', () => setStepRecMode(modeSel.value));
    if (voiceIn) voiceIn.addEventListener('change', () => {
        stepRecState.voice = Math.max(0, Math.min(127, parseInt(voiceIn.value, 10) || 0));
        stepRecState.userPickedVoice = true;
        voiceIn.value = String(stepRecState.voice);
    });
    if (octDn) octDn.addEventListener('click', (e) => {
        e.stopPropagation();
        stepRecState.octave = Math.max(1, stepRecState.octave - 1);
        renderStepRecUi();
    });
    if (octUp) octUp.addEventListener('click', (e) => {
        e.stopPropagation();
        stepRecState.octave = Math.min(7, stepRecState.octave + 1);
        renderStepRecUi();
    });
    if (velSel) velSel.addEventListener('change', () => { stepRecState.velMode = velSel.value; });
    if (qwChk) qwChk.addEventListener('change', () => { stepRecState.qwerty = !!qwChk.checked; });
    if (audChk) audChk.addEventListener('change', () => {
        stepRecState.audition = !!audChk.checked;
        if (!stepRecState.audition) releaseStepRecAudition();
    });
    if (advSel) advSel.addEventListener('change', () => { stepRecState.advance = Math.max(0, parseInt(advSel.value, 10) || 0); });
    if (growChk) growChk.addEventListener('change', () => { stepRecState.autoGrow = !!growChk.checked; });

    if (patRest) patRest.addEventListener('click', (e) => {
        e.stopPropagation();
        stepRecCommitPatternStep('', `Rest at step ${stepEditorState.selectedStep}`);
    });
    if (patTie) patTie.addEventListener('click', (e) => {
        e.stopPropagation();
        stepRecAdvanceCursor(Math.max(1, stepRecState.advance));
        setStepEditorStatus(`Skipped to step ${stepEditorState.selectedStep}`, false);
    });
    if (patOff) patOff.addEventListener('click', (e) => {
        e.stopPropagation();
        const cmd = `v${stepRecState.voice} l0`;
        stepRecCommitPatternStep(cmd, `Gate off (${cmd}) at step ${stepEditorState.selectedStep}`);
    });
    if (patBack) patBack.addEventListener('click', (e) => {
        e.stopPropagation();
        const prev = Math.max(0, stepEditorState.selectedStep - Math.max(1, stepRecState.advance));
        selectStepInEditor(prev);
        sendPatternEdits(stepEditorState.ctrId, stepEditorState.pattern, [{ step: prev, text: '' }]);
        setStepEditorStatus(`Cleared step ${prev}`, false);
    });
    if (patCopy) patCopy.addEventListener('click', (e) => {
        e.stopPropagation();
        const sk = buildStepEditorPatternSkode();
        if (navigator.clipboard && navigator.clipboard.writeText) {
            navigator.clipboard.writeText(sk).then(() => setStepEditorStatus(`Copied y${stepEditorState.pattern} .sk snippet`, false)).catch(() => {});
        }
    });
    if (patIns) patIns.addEventListener('click', (e) => {
        e.stopPropagation();
        if (insertTextIntoCodeEditor(buildStepEditorPatternSkode())) {
            setStepEditorStatus(`Inserted y${stepEditorState.pattern} into Editor`, false);
        }
    });

    if (ssIn) ssIn.addEventListener('change', () => {
        stepRecState.streamSlot = Math.max(0, Math.min(127, parseInt(ssIn.value, 10) || 0));
        ssIn.value = String(stepRecState.streamSlot);
        renderStepRecChips();
    });
    if (accBtn) accBtn.addEventListener('click', (e) => {
        e.stopPropagation();
        stepRecState.useFlats = !stepRecState.useFlats;
        renderStepRecUi();
    });
    if (ssRest) ssRest.addEventListener('click', (e) => {
        e.stopPropagation();
        stepRecState.items.push({ kind: 'rest' });
        renderStepRecChips();
    });
    if (ssTie) ssTie.addEventListener('click', (e) => {
        e.stopPropagation();
        stepRecState.items.push({ kind: 'tie' });
        renderStepRecChips();
    });
    if (ssUndo) ssUndo.addEventListener('click', (e) => {
        e.stopPropagation();
        stepRecState.items.pop();
        renderStepRecChips();
    });
    if (ssClear) ssClear.addEventListener('click', (e) => {
        e.stopPropagation();
        stepRecState.items = [];
        renderStepRecChips();
        setStepEditorStatus('Cleared captured stream', false);
    });
    if (sendBtn) sendBtn.addEventListener('click', (e) => {
        e.stopPropagation();
        if (stepRecState.items.length === 0) {
            setStepEditorStatus('Record some notes first before sending /SS', true);
            return;
        }
        if (!ensureBooted()) return;
        const cmd = buildStepRecStreamOutput();
        const slot = stepRecState.streamSlot | 0;
        sendSkredCommand(`${cmd}\n/SP ${slot},0`);
        setStepEditorStatus(`Sent to stream &${slot} (${stepRecState.items.length} items) & reset /SP ${slot},0`, false);
    });
    if (insBtn) insBtn.addEventListener('click', (e) => {
        e.stopPropagation();
        const cmd = buildStepRecStreamOutput();
        if (!cmd || stepRecState.items.length === 0) {
            setStepEditorStatus('Record some notes first', true);
            return;
        }
        if (insertTextIntoCodeEditor(cmd)) {
            setStepEditorStatus('Inserted into Code Editor', false);
        }
    });
    if (copyBtn) copyBtn.addEventListener('click', (e) => {
        e.stopPropagation();
        const cmd = buildStepRecStreamOutput();
        if (!cmd || stepRecState.items.length === 0) {
            setStepEditorStatus('Record some notes first', true);
            return;
        }
        if (navigator.clipboard && navigator.clipboard.writeText) {
            navigator.clipboard.writeText(cmd).then(() => setStepEditorStatus('Copied to clipboard', false)).catch(() => {});
        }
    });
    window.addEventListener('blur', releaseStepRecAudition);
    renderStepRecUi();
})();

// --- Visual Scene Editor ---
const sceneEditorState = {
    open: false,
    sceneId: 0,
    dirty: false
};

function sanitizeSceneTitle(raw) {
    return String(raw || '').replace(/[\[\]\r\n]/g, ' ').trim().slice(0, 63);
}

function setSceneEditorStatus(msg, isErr) {
    const el = document.getElementById('scene-ed-status');
    if (!el) return;
    el.textContent = msg || 'Edit lanes & chain, then click Apply';
    el.style.color = isErr ? 'var(--color-error)' : '';
}

function populateSceneEditorSelects(curScene) {
    const idSel = document.getElementById('scene-ed-id-select');
    const nextSel = document.getElementById('scene-ed-next-select');
    const laneEls = document.querySelectorAll('#scene-ed-lanes .scene-ed-lane-select');
    const scObj = curScene || liveSeqState.scenes.get(sceneEditorState.sceneId) || null;
    const definedScenes = Array.from(liveSeqState.scenes.keys()).sort((a, b) => a - b);

    if (idSel) {
        const curId = sceneEditorState.sceneId | 0;
        let nextFree = 0;
        while (nextFree < 64 && (liveSeqState.scenes.has(nextFree) || nextFree === curId)) nextFree++;
        const idSet = new Set(definedScenes);
        idSet.add(curId);
        const sortedIds = Array.from(idSet).sort((a, b) => a - b);
        idSel.innerHTML = '';
        for (const s of sortedIds) {
            const sc = liveSeqState.scenes.get(s);
            const opt = document.createElement('option');
            opt.value = String(s);
            const title = sc && sc.title ? ` \u00B7 ${sc.title}` : '';
            const count = sc && Array.isArray(sc.patterns) && sc.patterns.length > 0 ? ` (${sc.patterns.length}p)` : '';
            opt.textContent = `Sc ${s}${title}${count}${sc ? '' : ' (new)'}`;
            idSel.appendChild(opt);
        }
        if (nextFree < 64) {
            const optNew = document.createElement('option');
            optNew.value = String(nextFree);
            optNew.textContent = `+ New scene (Sc ${nextFree})`;
            idSel.appendChild(optNew);
        }
        idSel.value = String(curId);
    }

    if (nextSel) {
        const prevVal = nextSel.value || 'loop';
        const curNext = (scObj && typeof scObj.nextScene === 'number' && scObj.nextScene >= 0) ? (scObj.nextScene | 0) : -1;
        nextSel.innerHTML = '';
        const optLoop = document.createElement('option');
        optLoop.value = 'loop';
        optLoop.textContent = 'Loop forever';
        nextSel.appendChild(optLoop);

        const optStop = document.createElement('option');
        optStop.value = '-1';
        optStop.textContent = 'Stop / Outro (-1)';
        nextSel.appendChild(optStop);

        const nextIds = new Set(definedScenes);
        if (curNext >= 0 && curNext < 64) nextIds.add(curNext);
        const prevNum = parseInt(prevVal, 10);
        if (Number.isFinite(prevNum) && prevNum >= 0 && prevNum < 64) nextIds.add(prevNum);

        for (const s of Array.from(nextIds).sort((a, b) => a - b)) {
            const sc = liveSeqState.scenes.get(s);
            const opt = document.createElement('option');
            opt.value = String(s);
            opt.textContent = sc && sc.title ? `Sc ${s} \u00B7 ${sc.title}` : `Sc ${s}`;
            nextSel.appendChild(opt);
        }
        nextSel.value = prevVal;
    }

    const definedPats = Array.from(liveSeqState.patterns.keys()).sort((a, b) => a - b);
    const curPats = (scObj && Array.isArray(scObj.patterns)) ? scObj.patterns : [];
    laneEls.forEach((sel, idx) => {
        const prevVal = sel.value !== '' ? sel.value : '-1';
        const laneSet = new Set(definedPats);
        const prevNum = parseInt(prevVal, 10);
        if (Number.isFinite(prevNum) && prevNum >= 0 && prevNum < 64) laneSet.add(prevNum);
        const assigned = idx < curPats.length ? curPats[idx] : -1;
        if (typeof assigned === 'number' && assigned >= 0 && assigned < 64) laneSet.add(assigned);

        sel.innerHTML = '';
        const optNone = document.createElement('option');
        optNone.value = '-1';
        optNone.textContent = '\u2014 empty \u2014';
        sel.appendChild(optNone);

        for (const p of Array.from(laneSet).sort((a, b) => a - b)) {
            const pat = liveSeqState.patterns.get(p);
            const opt = document.createElement('option');
            opt.value = String(p);
            const title = pat && pat.title ? ` \u00B7 ${pat.title}` : '';
            const st = pat && pat.steps > 0 ? ` (${pat.steps}st)` : '';
            opt.textContent = `y${p}${title}${st}`;
            sel.appendChild(opt);
        }
        sel.value = prevVal;
    });
    updateSceneEditorLaneButtons();
}

function updateSceneEditorLaneButtons() {
    document.querySelectorAll('#scene-ed-lanes .scene-ed-lane').forEach((row) => {
        const sel = row.querySelector('.scene-ed-lane-select');
        const btn = row.querySelector('.scene-ed-lane-edit');
        if (!sel || !btn) return;
        const pid = parseInt(sel.value, 10);
        btn.disabled = !(Number.isFinite(pid) && pid >= 0);
    });
}

function refreshSceneEditorDropdowns() {
    if (!sceneEditorState.open) return;
    populateSceneEditorSelects();
}

function loadSceneIntoEditor(sceneId) {
    const sid = Math.max(0, Math.min(63, sceneId | 0));
    sceneEditorState.sceneId = sid;
    sceneEditorState.dirty = false;
    populateSceneEditorSelects();

    const sc = liveSeqState.scenes.get(sid);
    const heading = document.getElementById('scene-ed-heading');
    if (heading) heading.textContent = `SCENE EDITOR \u00B7 Sc ${sid}`;
    const idSel = document.getElementById('scene-ed-id-select');
    if (idSel) idSel.value = String(sid);
    const titleIn = document.getElementById('scene-ed-title-input');
    if (titleIn) titleIn.value = (sc && sc.title) ? sc.title : '';

    const pats = (sc && Array.isArray(sc.patterns)) ? sc.patterns : [];
    const laneEls = document.querySelectorAll('#scene-ed-lanes .scene-ed-lane-select');
    laneEls.forEach((sel, idx) => {
        const p = idx < pats.length ? pats[idx] : -1;
        sel.value = (typeof p === 'number' && p >= 0 && p < 64) ? String(p) : '-1';
    });
    updateSceneEditorLaneButtons();

    const loops = (sc && typeof sc.loops === 'number' && sc.loops > 0) ? (sc.loops | 0) : 0;
    const nextSc = (sc && typeof sc.nextScene === 'number') ? (sc.nextScene | 0) : -1;
    const loopsIn = document.getElementById('scene-ed-loops-input');
    const nextSel = document.getElementById('scene-ed-next-select');
    if (loopsIn) loopsIn.value = String(loops);
    if (nextSel) {
        if (loops <= 0) nextSel.value = 'loop';
        else if (nextSc < 0) nextSel.value = '-1';
        else nextSel.value = String(Math.max(0, Math.min(63, nextSc)));
    }
    setSceneEditorStatus(sc ? `Loaded Sc ${sid}${sc.title ? ' (' + sc.title + ')' : ''}` : `New scene slot Sc ${sid}`, false);
}

function readSceneEditorValues() {
    const titleIn = document.getElementById('scene-ed-title-input');
    const loopsIn = document.getElementById('scene-ed-loops-input');
    const nextSel = document.getElementById('scene-ed-next-select');
    const title = sanitizeSceneTitle(titleIn ? titleIn.value : '');
    const patterns = [];
    document.querySelectorAll('#scene-ed-lanes .scene-ed-lane-select').forEach((sel) => {
        const pid = parseInt(sel.value, 10);
        if (Number.isFinite(pid) && pid >= 0 && pid < 64) patterns.push(pid);
    });
    let loops = parseInt(loopsIn ? loopsIn.value : '0', 10);
    if (!Number.isFinite(loops) || loops < 0) loops = 0;
    if (loops > 64) loops = 64;
    let nextVal = nextSel ? nextSel.value : 'loop';
    let nextScene = -1;
    if (nextVal === 'loop' || loops === 0) {
        loops = 0;
        nextScene = -1;
    } else {
        const parsed = parseInt(nextVal, 10);
        nextScene = Number.isFinite(parsed) ? parsed : -1;
    }
    return { sceneId: sceneEditorState.sceneId, title, patterns, loops, nextScene };
}

function buildSceneSkodeLines(vals) {
    const defLine = vals.patterns.length > 0
        ? `( ${vals.patterns.join(' ')} ) scene/def ${vals.sceneId}`
        : `( -1 ) scene/def ${vals.sceneId}`;
    const textLine = `[${vals.title}] scene/text ${vals.sceneId}`;
    const chainLine = vals.loops > 0
        ? `${vals.sceneId} ${vals.loops} ${vals.nextScene} scene/chain`
        : `${vals.sceneId} 0 -1 scene/chain`;
    return [defLine, textLine, chainLine];
}

function applySceneEditorValues(vals, opts) {
    if (!ensureBooted()) return false;
    const lines = buildSceneSkodeLines(vals);
    for (const line of lines) sendSkredCommand(line);
    if (opts && opts.playNow) {
        sendSkredCommand(`scene/now ${vals.sceneId}`);
    }
    sceneEditorState.dirty = false;
    _lastSeqSnapSig = '';
    setTimeout(requestSeqSnapshot, 80);
    return true;
}

function openSceneEditor(sceneId) {
    sceneEditorState.open = true;
    const panel = document.getElementById('scene-editor-panel');
    if (panel) {
        panel.classList.add('scene-ed-open');
        if (typeof bringPanelToFront === 'function') bringPanelToFront(panel);
    }
    loadSceneIntoEditor(sceneId);
}

(function initSceneEditorPanel() {
    const panel = document.getElementById('scene-editor-panel');
    const hdr = panel ? panel.querySelector('.scene-ed-header') : null;
    const lanesContainer = document.getElementById('scene-ed-lanes');
    const idSel = document.getElementById('scene-ed-id-select');
    const titleIn = document.getElementById('scene-ed-title-input');
    const loopsIn = document.getElementById('scene-ed-loops-input');
    const nextSel = document.getElementById('scene-ed-next-select');
    const closeBtn = document.getElementById('scene-ed-close-btn');
    const applyBtn = document.getElementById('scene-ed-apply-btn');
    const playBtn = document.getElementById('scene-ed-play-btn');
    const dupBtn = document.getElementById('scene-ed-dup-btn');
    const clearBtn = document.getElementById('scene-ed-clear-btn');
    const copyBtn = document.getElementById('scene-ed-copy-btn');

    if (lanesContainer && lanesContainer.children.length === 0) {
        for (let l = 0; l < 8; l++) {
            const row = document.createElement('div');
            row.className = 'scene-ed-lane';
            const idx = document.createElement('span');
            idx.className = 'scene-ed-lane-idx';
            idx.textContent = `L${l}`;
            row.appendChild(idx);
            if (l === 0) {
                const tag = document.createElement('span');
                tag.className = 'scene-ed-clock-tag';
                tag.textContent = 'Clock';
                tag.title = 'Lane 0 completion drives scene/chain loop counting';
                row.appendChild(tag);
            }
            const sel = document.createElement('select');
            sel.className = 'scene-ed-lane-select';
            sel.dataset.lane = String(l);
            sel.setAttribute('aria-label', `Scene lane ${l}`);
            sel.addEventListener('change', () => {
                sceneEditorState.dirty = true;
                updateSceneEditorLaneButtons();
            });
            row.appendChild(sel);

            const edBtn = document.createElement('button');
            edBtn.type = 'button';
            edBtn.className = 'scene-ed-lane-edit';
            edBtn.textContent = 'Steps';
            edBtn.title = 'Open pattern in Step Editor';
            edBtn.disabled = true;
            edBtn.addEventListener('click', (e) => {
                e.stopPropagation();
                const pid = parseInt(sel.value, 10);
                if (!Number.isFinite(pid) || pid < 0) return;
                const pat = liveSeqState.patterns.get(pid);
                const lbl = pat && pat.title ? `y${pid} \u00B7 ${pat.title}` : `global y${pid}`;
                openStepEditor(-1, pid, lbl, pid);
            });
            row.appendChild(edBtn);
            lanesContainer.appendChild(row);
        }
    }

    if (idSel) idSel.addEventListener('change', () => {
        const nextId = parseInt(idSel.value, 10);
        if (Number.isFinite(nextId)) loadSceneIntoEditor(nextId);
    });
    if (titleIn) titleIn.addEventListener('input', () => { sceneEditorState.dirty = true; });
    if (loopsIn) loopsIn.addEventListener('change', () => {
        sceneEditorState.dirty = true;
        const n = Math.max(0, Math.min(64, parseInt(loopsIn.value, 10) || 0));
        loopsIn.value = String(n);
        if (nextSel) {
            if (n === 0) nextSel.value = 'loop';
            else if (nextSel.value === 'loop') {
                const definedIds = Array.from(liveSeqState.scenes.keys()).sort((a, b) => a - b);
                const nextDefined = definedIds.find(id => id > sceneEditorState.sceneId);
                nextSel.value = (nextDefined !== undefined) ? String(nextDefined) : '-1';
            }
        }
    });
    if (nextSel) nextSel.addEventListener('change', () => {
        sceneEditorState.dirty = true;
        if (!loopsIn) return;
        if (nextSel.value === 'loop') {
            loopsIn.value = '0';
        } else if ((parseInt(loopsIn.value, 10) || 0) <= 0) {
            loopsIn.value = '1';
        }
    });

    if (closeBtn) closeBtn.addEventListener('click', (e) => {
        e.stopPropagation();
        sceneEditorState.open = false;
        if (panel) panel.classList.remove('scene-ed-open');
    });
    if (applyBtn) applyBtn.addEventListener('click', (e) => {
        e.stopPropagation();
        const vals = readSceneEditorValues();
        if (applySceneEditorValues(vals, { playNow: false })) {
            setSceneEditorStatus(`Applied Sc ${vals.sceneId} (${vals.patterns.length} lane${vals.patterns.length === 1 ? '' : 's'})`, false);
        }
    });
    if (playBtn) playBtn.addEventListener('click', (e) => {
        e.stopPropagation();
        if (typeof unlockAudio === 'function') unlockAudio();
        if (workletAudioContext && workletAudioContext.state === 'suspended') {
            workletAudioContext.resume().catch(() => {});
        }
        const vals = readSceneEditorValues();
        if (applySceneEditorValues(vals, { playNow: true })) {
            setSceneEditorStatus(`Applied & launched Sc ${vals.sceneId}`, false);
        }
    });
    if (dupBtn) dupBtn.addEventListener('click', (e) => {
        e.stopPropagation();
        let dst = 0;
        while (dst < 64 && liveSeqState.scenes.has(dst)) dst++;
        if (dst >= 64) {
            setSceneEditorStatus('All 64 scene slots are in use', true);
            return;
        }
        const vals = readSceneEditorValues();
        const copyVals = Object.assign({}, vals, {
            sceneId: dst,
            title: vals.title ? `${vals.title} Copy`.slice(0, 63) : ''
        });
        if (applySceneEditorValues(copyVals, { playNow: false })) {
            liveSeqState.scenes.set(dst, {
                id: dst,
                title: copyVals.title,
                patterns: copyVals.patterns.slice(),
                nextScene: copyVals.nextScene,
                loops: copyVals.loops
            });
            loadSceneIntoEditor(dst);
            setSceneEditorStatus(`Duplicated into Sc ${dst}`, false);
        }
    });
    if (clearBtn) clearBtn.addEventListener('click', (e) => {
        e.stopPropagation();
        const sid = sceneEditorState.sceneId;
        const cleared = { sceneId: sid, title: '', patterns: [], loops: 0, nextScene: -1 };
        if (applySceneEditorValues(cleared, { playNow: false })) {
            liveSeqState.scenes.delete(sid);
            loadSceneIntoEditor(sid);
            setSceneEditorStatus(`Cleared Sc ${sid}`, false);
        }
    });
    if (copyBtn) copyBtn.addEventListener('click', (e) => {
        e.stopPropagation();
        const vals = readSceneEditorValues();
        const snippet = buildSceneSkodeLines(vals).join('\n');
        if (navigator.clipboard && navigator.clipboard.writeText) {
            navigator.clipboard.writeText(snippet).then(() => {
                setSceneEditorStatus(`Copied Sc ${vals.sceneId} .sk snippet`, false);
            }).catch(() => {
                setSceneEditorStatus(snippet, false);
            });
        } else {
            setSceneEditorStatus(snippet, false);
        }
    });
    if (panel) panel.addEventListener('keydown', (e) => {
        if (e.key === 'Escape') {
            e.preventDefault();
            sceneEditorState.open = false;
            panel.classList.remove('scene-ed-open');
        }
    });

    if (panel && hdr) {
        let dragging = false, sx = 0, sy = 0, sl = 0, st = 0;
        hdr.addEventListener('pointerdown', (e) => {
            if (e.target && (e.target.closest('button') || e.target.closest('select') || e.target.closest('input'))) return;
            const r = panel.getBoundingClientRect();
            dragging = true; sx = e.clientX; sy = e.clientY; sl = r.left; st = r.top;
            panel.style.left = sl + 'px'; panel.style.top = st + 'px'; panel.style.right = 'auto';
            hdr.setPointerCapture(e.pointerId);
        });
        hdr.addEventListener('pointermove', (e) => {
            if (!dragging) return;
            panel.style.left = Math.min(Math.max(0, window.innerWidth - panel.offsetWidth), Math.max(0, sl + e.clientX - sx)) + 'px';
            panel.style.top = Math.min(Math.max(0, window.innerHeight - panel.offsetHeight), Math.max(0, st + e.clientY - sy)) + 'px';
        });
        const end = (e) => { if (!dragging) return; dragging = false; try { hdr.releasePointerCapture(e.pointerId); } catch (_) {} };
        hdr.addEventListener('pointerup', end);
        hdr.addEventListener('pointercancel', end);
    }
})();

// --- Full UI -> .sk Export (Patterns, Steps, Scenes, and Chains) ---
function formatExportStepsForPattern(steps) {
    if (!Array.isArray(steps) || steps.length === 0) return [];
    // Group identical non-empty step texts into compact x0,4,8,12 lines while preserving first-seen order
    const order = [];
    const byText = new Map();
    for (let i = 0; i < steps.length; i++) {
        const raw = (typeof steps[i] === 'string') ? steps[i].trim() : '';
        if (!raw) continue;
        if (!byText.has(raw)) {
            byText.set(raw, []);
            order.push(raw);
        }
        byText.get(raw).push(i);
    }
    const out = [];
    for (const txt of order) {
        const idxs = byText.get(txt);
        const safe = txt.replace(/[\r\n]+/g, ' ');
        for (let k = 0; k < idxs.length; k += 16) {
            const slice = idxs.slice(k, k + 16);
            out.push(`[${safe}] x${slice.join(',')}`);
        }
    }
    return out;
}

async function buildFullArrangementSkode() {
    const patIds = Array.from(liveSeqState.patterns.keys()).sort((a, b) => a - b);
    const sceneIds = Array.from(liveSeqState.scenes.keys()).sort((a, b) => a - b);
    const lines = [];
    const stamp = new Date().toISOString().replace('T', ' ').slice(0, 19);
    lines.push(`# skred-web Arrangement Export (${stamp} UTC)`);
    lines.push(`# Patterns: ${patIds.length} | Scenes: ${sceneIds.length}`);
    lines.push('');

    if (patIds.length > 0) {
        lines.push('# --- PATTERNS ---');
        const stepResults = await Promise.all(patIds.map(pid => fetchPatternStepsAsync(-1, pid, 2000)));
        for (let i = 0; i < patIds.length; i++) {
            const pid = patIds[i];
            const meta = liveSeqState.patterns.get(pid);
            const res = stepResults[i];
            const steps = (res && Array.isArray(res.steps)) ? res.steps : [];
            const len = steps.length > 0 ? steps.length : (meta && meta.steps > 0 ? meta.steps : 16);
            const title = ((res && res.title) || (meta && meta.title) || '').replace(/[\[\]\r\n]/g, '').trim();
            lines.push(`y${pid} yl ${len}`);
            if (title) lines.push(`[${title}] yt`);
            const stepLines = formatExportStepsForPattern(steps);
            for (const sl of stepLines) lines.push(sl);
            if (meta && meta.muted) lines.push(`y${pid} ym1`);
            lines.push('');
        }
    }

    if (sceneIds.length > 0) {
        lines.push('# --- SCENES & CHAINS ---');
        for (const sid of sceneIds) {
            const sc = liveSeqState.scenes.get(sid);
            if (!sc) continue;
            const pats = Array.isArray(sc.patterns) ? sc.patterns.filter(p => p >= 0) : [];
            const title = (sc.title || '').replace(/[\[\]\r\n]/g, '').trim();
            const loops = (typeof sc.loops === 'number' && sc.loops > 0) ? (sc.loops | 0) : 0;
            const nextSc = (typeof sc.nextScene === 'number') ? (sc.nextScene | 0) : -1;
            lines.push(`( ${pats.join(' ')} ) scene/def ${sid}`);
            if (title) lines.push(`[${title}] scene/text ${sid}`);
            if (loops > 0) lines.push(`${sid} ${loops} ${nextSc} scene/chain`);
            lines.push('');
        }
    }

    if (patIds.length === 0 && sceneIds.length === 0) {
        lines.push('# No patterns or scenes are currently defined in the engine.');
    }
    return {
        code: lines.join('\n').trimEnd() + '\n',
        patCount: patIds.length,
        sceneCount: sceneIds.length
    };
}

async function refreshSeqExportPanel() {
    const ta = document.getElementById('seq-export-textarea');
    const st = document.getElementById('seq-export-status');
    if (!ta) return;
    if (st) st.textContent = 'Reading patterns & scenes from engine...';
    ta.value = '# Exporting live patterns & scenes...';
    if (!ensureBooted()) {
        if (st) st.textContent = 'Engine not started yet';
        ta.value = '# Start audio or load a patch first.';
        return;
    }
    try {
        const res = await buildFullArrangementSkode();
        ta.value = res.code;
        if (st) st.textContent = `Exported ${res.patCount} pattern${res.patCount === 1 ? '' : 's'}, ${res.sceneCount} scene${res.sceneCount === 1 ? '' : 's'} (${res.code.split('\n').length} lines)`;
    } catch (err) {
        if (st) st.textContent = 'Export failed: ' + (err && err.message ? err.message : String(err));
    }
}

function openSeqExportPanel() {
    const panel = document.getElementById('seq-export-panel');
    if (!panel) return;
    panel.classList.add('seq-export-open');
    if (typeof bringPanelToFront === 'function') bringPanelToFront(panel);
    refreshSeqExportPanel();
}

(function initSeqExportPanel() {
    const panel = document.getElementById('seq-export-panel');
    const hdr = panel ? panel.querySelector('.scene-ed-header') : null;
    const ta = document.getElementById('seq-export-textarea');
    const st = document.getElementById('seq-export-status');
    const closeBtn = document.getElementById('seq-export-close-btn');
    const refreshBtn = document.getElementById('seq-export-refresh-btn');
    const copyBtn = document.getElementById('seq-export-copy-btn');
    const dlBtn = document.getElementById('seq-export-dl-btn');
    const editorBtn = document.getElementById('seq-export-editor-btn');

    if (closeBtn) closeBtn.addEventListener('click', (e) => {
        e.stopPropagation();
        if (panel) panel.classList.remove('seq-export-open');
    });
    if (refreshBtn) refreshBtn.addEventListener('click', (e) => {
        e.stopPropagation();
        refreshSeqExportPanel();
    });
    if (copyBtn) copyBtn.addEventListener('click', (e) => {
        e.stopPropagation();
        if (!ta || !ta.value) return;
        if (navigator.clipboard && navigator.clipboard.writeText) {
            navigator.clipboard.writeText(ta.value).then(() => {
                if (st) st.textContent = 'Copied .sk arrangement to clipboard';
            }).catch(() => {
                ta.select();
                document.execCommand('copy');
                if (st) st.textContent = 'Copied .sk arrangement';
            });
        } else {
            ta.select();
            document.execCommand('copy');
            if (st) st.textContent = 'Copied .sk arrangement';
        }
    });
    if (dlBtn) dlBtn.addEventListener('click', (e) => {
        e.stopPropagation();
        if (!ta || !ta.value) return;
        const blob = new Blob([ta.value], { type: 'text/plain;charset=utf-8' });
        const url = URL.createObjectURL(blob);
        const a = document.createElement('a');
        a.href = url;
        a.download = 'skred-arrangement.sk';
        document.body.appendChild(a);
        a.click();
        document.body.removeChild(a);
        setTimeout(() => URL.revokeObjectURL(url), 1000);
        if (st) st.textContent = 'Downloaded skred-arrangement.sk';
    });
    if (editorBtn) editorBtn.addEventListener('click', (e) => {
        e.stopPropagation();
        if (!ta || !ta.value) return;
        const edTa = document.getElementById('editor-textarea');
        const edPane = document.getElementById('editor-pane');
        const edBtn = document.getElementById('editor-toggle');
        if (edTa) {
            const cur = edTa.value.trimEnd();
            edTa.value = cur ? (cur + '\n\n' + ta.value) : ta.value;
            edTa.dispatchEvent(new Event('input', { bubbles: true }));
        }
        if (edPane && edPane.classList.contains('editor-hidden')) {
            if (edBtn) edBtn.click();
            else edPane.classList.remove('editor-hidden');
        }
        if (st) st.textContent = 'Inserted into Code Editor';
    });
    if (panel) panel.addEventListener('keydown', (e) => {
        if (e.key === 'Escape') {
            e.preventDefault();
            panel.classList.remove('seq-export-open');
        }
    });
    if (panel && hdr) {
        let dragging = false, sx = 0, sy = 0, sl = 0, stY = 0;
        hdr.addEventListener('pointerdown', (e) => {
            if (e.target && e.target.closest('button, input, label, select, a')) return;
            const r = panel.getBoundingClientRect();
            dragging = true; sx = e.clientX; sy = e.clientY; sl = r.left; stY = r.top;
            panel.style.left = sl + 'px'; panel.style.top = stY + 'px'; panel.style.right = 'auto';
            hdr.setPointerCapture(e.pointerId);
        });
        hdr.addEventListener('pointermove', (e) => {
            if (!dragging) return;
            panel.style.left = Math.min(Math.max(0, window.innerWidth - panel.offsetWidth), Math.max(0, sl + e.clientX - sx)) + 'px';
            panel.style.top = Math.min(Math.max(0, window.innerHeight - panel.offsetHeight), Math.max(0, stY + e.clientY - sy)) + 'px';
        });
        const end = (e) => { if (!dragging) return; dragging = false; try { hdr.releasePointerCapture(e.pointerId); } catch (_) {} };
        hdr.addEventListener('pointerup', end);
        hdr.addEventListener('pointercancel', end);
    }
})();

// --- Global Click-to-Front Z-Order Manager for All Floating Panels ---
let topPanelZ = 1230;
const FLOATING_PANEL_SELECTOR = '#racks-panel, #seq-panel, #step-editor-panel, #scene-editor-panel, #seq-export-panel, #scope-panel, #waves-panel, #help-panel, #log-panel, #slider-bar.slider-floating, .ctrl-popout-win, #attached-files-tray.tray-floating, #editor-pane.editor-floating, #repl-pane.repl-floating, body.play-only-repl-open #repl-pane, #ai-copilot-drawer';

function bringPanelToFront(el) {
    if (!el || !el.style) return;
    if (topPanelZ >= 9700) {
        topPanelZ = 1230;
        document.querySelectorAll(FLOATING_PANEL_SELECTOR).forEach(p => { p.style.zIndex = ''; });
    }
    el.style.zIndex = String(++topPanelZ);
}

document.addEventListener('pointerdown', (e) => {
    const panel = e.target && e.target.closest ? e.target.closest(FLOATING_PANEL_SELECTOR) : null;
    if (panel) bringPanelToFront(panel);
}, true);

// Mobile single-sheet guard: on narrow phones (<= 680px), opening a top-level sheet
// cleanly dismisses sibling top-level sheets so windows don't pile invisibly.
function closeMobileSiblingSheets(keepId) {
    if (typeof window === 'undefined' || window.innerWidth > 680) return;
    const topSheets = ['racks-panel', 'seq-panel', 'scope-panel', 'waves-panel', 'slider-bar', 'help-panel', 'log-panel'];
    if (!topSheets.includes(keepId)) return;
    for (const sid of topSheets) {
        if (sid === keepId) continue;
        if (sid === 'seq-panel' && typeof liveSeqState !== 'undefined' && liveSeqState.open) {
            liveSeqState.open = false;
            const p = document.getElementById('seq-panel');
            const b = document.getElementById('seq-toggle');
            if (p) p.classList.remove('seq-open');
            if (b) b.classList.remove('active');
            if (typeof syncLiveSeqPollTimer === 'function') syncLiveSeqPollTimer();
        } else if (sid === 'racks-panel' && typeof liveRacksState !== 'undefined' && liveRacksState.open) {
            liveRacksState.open = false;
            const p = document.getElementById('racks-panel');
            const b = document.getElementById('racks-toggle');
            if (p) p.classList.remove('racks-open');
            if (b) b.classList.remove('active');
            if (typeof syncLiveSeqPollTimer === 'function') syncLiveSeqPollTimer();
        } else if (sid === 'scope-panel' && typeof scopeOpen !== 'undefined' && scopeOpen) {
            if (typeof setScopeOpen === 'function') setScopeOpen(false);
        } else if (sid === 'waves-panel' && typeof wavesOpen !== 'undefined' && wavesOpen) {
            if (typeof setWavesOpen === 'function') setWavesOpen(false);
        } else if (sid === 'slider-bar') {
            const p = document.getElementById('slider-bar');
            const b = document.getElementById('slider-toggle');
            if (p && !p.classList.contains('slider-hidden')) {
                p.classList.add('slider-hidden');
                if (b) { b.classList.remove('active'); b.setAttribute('aria-expanded', 'false'); }
            }
        } else if (sid === 'help-panel' && typeof helpState !== 'undefined' && helpState.open) {
            if (typeof setHelpOpen === 'function') setHelpOpen(false);
        } else if (sid === 'log-panel' && typeof logPanelState !== 'undefined' && logPanelState.open) {
            if (typeof setLogPanelOpen === 'function') setLogPanelOpen(false);
        }
    }
}

// Keep --vvh synced to window.visualViewport on iOS Safari so software keyboard never buries the UI
(function initIosVisualViewportSync() {
    if (typeof window === 'undefined' || !window.visualViewport) return;
    const vv = window.visualViewport;
    let raf = 0;
    const sync = () => {
        raf = 0;
        const h = Math.round(vv.height);
        if (h > 180) {
            document.documentElement.style.setProperty('--vvh', `${h}px`);
        }
    };
    const schedule = () => { if (!raf) raf = requestAnimationFrame(sync); };
    vv.addEventListener('resize', schedule);
    window.addEventListener('orientationchange', schedule);
    sync();
})();

// Also bring any floating panel to front whenever it opens via class/style toggle
(function initPanelOpenBringToFront() {
    const ids = ['racks-panel', 'seq-panel', 'step-editor-panel', 'scene-editor-panel', 'seq-export-panel', 'scope-panel', 'waves-panel', 'help-panel', 'log-panel', 'slider-bar', 'attached-files-tray', 'editor-pane', 'repl-pane'];
    const obs = new MutationObserver((muts) => {
        for (const m of muts) {
            const el = m.target;
            if (!el || !el.classList) continue;
            const visible = (
                el.classList.contains('racks-open') ||
                el.classList.contains('seq-open') ||
                el.classList.contains('step-ed-open') ||
                el.classList.contains('scene-ed-open') ||
                el.classList.contains('seq-export-open') ||
                el.classList.contains('scope-open') ||
                el.classList.contains('waves-open') ||
                el.classList.contains('help-open') ||
                el.classList.contains('log-open') ||
                (el.id === 'slider-bar' && el.classList.contains('slider-floating') && !el.classList.contains('slider-hidden')) ||
                (el.id === 'attached-files-tray' && el.classList.contains('tray-floating') && el.classList.contains('tray-visible')) ||
                (el.id === 'editor-pane' && el.classList.contains('editor-floating') && !el.classList.contains('editor-hidden')) ||
                (el.id === 'repl-pane' && el.classList.contains('repl-floating') && !el.classList.contains('repl-hidden'))
            );
            if (visible) {
                closeMobileSiblingSheets(el.id);
                bringPanelToFront(el);
            }
        }
    });
    for (const id of ids) {
        const el = document.getElementById(id);
        if (el) obs.observe(el, { attributes: true, attributeFilter: ['class'] });
    }
})();

(function initScopeResize() {
    if (typeof ResizeObserver === 'undefined') return;
    const scopeCanvas = document.getElementById('scope-canvas');
    if (scopeCanvas) {
        const ro = new ResizeObserver(() => {
            const cw = Math.max(120, Math.floor(scopeCanvas.clientWidth));
            const ch = Math.max(80, Math.floor(scopeCanvas.clientHeight));
            if (cw > 0 && ch > 0 && (scopeCanvas.width !== cw || scopeCanvas.height !== ch)) {
                scopeCanvas.width = cw;
                scopeCanvas.height = ch;
                scopeWasSilent = false;
                repaintScopeNow();
            }
        });
        ro.observe(scopeCanvas);
    }
    const wavesCanvas = document.getElementById('waves-canvas');
    if (wavesCanvas) {
        const roW = new ResizeObserver(() => {
            const cw = Math.max(120, Math.floor(wavesCanvas.clientWidth));
            const ch = Math.max(80, Math.floor(wavesCanvas.clientHeight));
            if (cw > 0 && ch > 0 && (wavesCanvas.width !== cw || wavesCanvas.height !== ch)) {
                wavesCanvas.width = cw;
                wavesCanvas.height = ch;
                if (wavesOpen) {
                    drawWavePreviewCanvas(wavePreviewCache.get(waveBrowserState.selectedId) || null);
                }
            }
        });
        roW.observe(wavesCanvas);
    }
})();

(function initScopeKnobsAndWaveEditors() {
    const chSel = document.getElementById('scope-ch-select');
    const gainSel = document.getElementById('scope-gain-select');
    const trigSel = document.getElementById('scope-trig-select');
    const trigLvl = document.getElementById('scope-trig-level');
    const trigVal = document.getElementById('scope-trig-val');
    const persistSel = document.getElementById('scope-persist-select');

    if (chSel) chSel.addEventListener('change', () => { scopeChannel = chSel.value || 'LR'; scopeWasSilent = false; });
    if (gainSel) gainSel.addEventListener('change', () => { scopeGain = Number(gainSel.value) || 1; scopeWasSilent = false; });
    if (trigSel) trigSel.addEventListener('change', () => { scopeTrigMode = trigSel.value || 'rise'; scopeWasSilent = false; });
    if (trigLvl) trigLvl.addEventListener('input', () => {
        scopeTrigLevel = Number(trigLvl.value) || 0;
        if (trigVal) trigVal.textContent = scopeTrigLevel.toFixed(2);
        scopeWasSilent = false;
    });
    if (persistSel) persistSel.addEventListener('change', () => { scopePersist = Number(persistSel.value) || 0; scopeWasSilent = false; });

    // Wave loop/one-shot inputs
    const loopBtn = document.getElementById('wave-loop-toggle');
    const startIn = document.getElementById('wave-loop-start');
    const endIn = document.getElementById('wave-loop-end');
    const osBtn = document.getElementById('wave-oneshot-toggle');
    const exportBtn = document.getElementById('wave-export-btn');
    if (exportBtn) exportBtn.addEventListener('click', (e) => {
        e.stopPropagation();
        exportSelectedWaveWav(waveBrowserState.selectedId);
    });
    const waveSearchInput = document.getElementById('wave-search-input');
    if (waveSearchInput) {
        waveSearchInput.addEventListener('input', () => {
            waveBrowserState.search = waveSearchInput.value || '';
            renderWaveBrowserGrid();
        });
    }
    if (loopBtn) loopBtn.addEventListener('click', (e) => {
        e.stopPropagation();
        const cached = wavePreviewCache.get(waveBrowserState.selectedId);
        if (!cached || cached.readonly || cached.size <= 0) return;
        const nextEn = cached.loopEnabled ? 0 : 1;
        const s = cached.loopStart | 0;
        const en = (cached.loopEnd > s) ? cached.loopEnd : cached.size;
        sendWaveSetLoop(cached.id, nextEn, s, en);
    });
    const commitLoopInputs = () => {
        const cached = wavePreviewCache.get(waveBrowserState.selectedId);
        if (!cached || cached.readonly || cached.size <= 0) return;
        const s = Math.max(0, Math.min(cached.size - 1, parseInt(startIn ? startIn.value : '0', 10) || 0));
        const en = Math.max(s + 1, Math.min(cached.size, parseInt(endIn ? endIn.value : String(cached.size), 10) || cached.size));
        sendWaveSetLoop(cached.id, 1, s, en);
    };
    if (startIn) startIn.addEventListener('change', commitLoopInputs);
    if (endIn) endIn.addEventListener('change', commitLoopInputs);
    if (osBtn) osBtn.addEventListener('click', (e) => {
        e.stopPropagation();
        const cached = wavePreviewCache.get(waveBrowserState.selectedId);
        if (!cached || cached.readonly || cached.size <= 0) return;
        sendWaveSetOneShot(cached.id, cached.oneShot ? 0 : 1);
    });

    // Direct drag editing of Loop Start / Loop End / Cue Start / Cue End markers on #waves-canvas
    const canvas = document.getElementById('waves-canvas');
    if (canvas) {
        let dragKind = null; // 'loopStart' | 'loopEnd' | 'cue' | 'cueEnd'
        let dragCueIdx = -1;
        const fmtSmp = (smp) => {
            const sr = (workletAudioContext && workletAudioContext.sampleRate) || 48000;
            return `${smp} (${(smp / sr).toFixed(2)}s)`;
        };
        const pxToSample = (clientX, size) => {
            const rect = canvas.getBoundingClientRect();
            const frac = Math.max(0, Math.min(1, (clientX - rect.left) / Math.max(1, rect.width)));
            return Math.round(frac * Math.max(0, size - 1));
        };
        const hitTestWaveMarker = (cached, px, py, w, h) => {
            if (!cached || cached.readonly || cached.size <= 0) return null;
            // Priority 1: top Loop L/R tabs
            if (cached.loopEnabled && cached.loopEnd > cached.loopStart) {
                const lx0 = (cached.loopStart / cached.size) * w;
                const lx1 = (cached.loopEnd / cached.size) * w;
                if (py <= 18) {
                    if (Math.abs(px - lx0) <= 12) return { kind: 'loopStart', cueIdx: -1 };
                    if (Math.abs(px - lx1) <= 12) return { kind: 'loopEnd', cueIdx: -1 };
                }
            }
            // Priority 2: Cue markers (start & end handles)
            if (Array.isArray(cached.cues) && cached.cues.length) {
                for (let c = 0; c < cached.cues.length; c++) {
                    const cx = (cached.cues[c].start / cached.size) * w;
                    if (Math.abs(px - cx) <= 9) return { kind: 'cue', cueIdx: c };
                    if (cached.cues[c].end > cached.cues[c].start) {
                        const cx2 = (cached.cues[c].end / cached.size) * w;
                        if (Math.abs(px - cx2) <= 7) return { kind: 'cueEnd', cueIdx: c };
                    }
                }
            }
            // Priority 3: full-height Loop L/R vertical lines
            if (cached.loopEnabled && cached.loopEnd > cached.loopStart) {
                const lx0 = (cached.loopStart / cached.size) * w;
                const lx1 = (cached.loopEnd / cached.size) * w;
                if (Math.abs(px - lx0) <= 10) return { kind: 'loopStart', cueIdx: -1 };
                if (Math.abs(px - lx1) <= 10) return { kind: 'loopEnd', cueIdx: -1 };
            }
            return null;
        };
        canvas.addEventListener('pointerdown', (e) => {
            const cached = wavePreviewCache.get(waveBrowserState.selectedId);
            if (!cached || cached.size <= 0) return;
            const rect = canvas.getBoundingClientRect();
            const px = e.clientX - rect.left;
            const py = e.clientY - rect.top;
            const w = Math.max(1, rect.width);
            const h = Math.max(1, rect.height);

            const hit = hitTestWaveMarker(cached, px, py, w, h);
            if (hit) {
                dragKind = hit.kind;
                dragCueIdx = hit.cueIdx;
                if (hit.cueIdx >= 0) waveBrowserState.selectedCueIdx = hit.cueIdx;
                canvas.setPointerCapture(e.pointerId);
                e.preventDefault();
                drawWavePreviewCanvas(cached);
            } else if (!cached.readonly) {
                waveBrowserState.cursorSample = pxToSample(e.clientX, cached.size);
                waveBrowserState.hoverText = `Cursor: ${fmtSmp(waveBrowserState.cursorSample)}`;
                drawWavePreviewCanvas(cached);
            }
        });
        canvas.addEventListener('dblclick', (e) => {
            const cached = wavePreviewCache.get(waveBrowserState.selectedId);
            if (!cached || cached.readonly || cached.size <= 0) return;
            const smp = pxToSample(e.clientX, cached.size);
            const count = Array.isArray(cached.cues) ? cached.cues.length : 0;
            sendWaveCueSet(cached.id, -1, smp, smp, `c${count}`);
        });
        canvas.addEventListener('pointermove', (e) => {
            const cached = wavePreviewCache.get(waveBrowserState.selectedId);
            if (!cached || cached.size <= 0) return;
            const rect = canvas.getBoundingClientRect();
            const px = e.clientX - rect.left;
            const py = e.clientY - rect.top;
            const w = Math.max(1, rect.width);
            const h = Math.max(1, rect.height);

            if (!dragKind) {
                const hit = hitTestWaveMarker(cached, px, py, w, h);
                canvas.style.cursor = hit ? 'ew-resize' : (cached.readonly ? 'default' : 'crosshair');
                const smp = pxToSample(e.clientX, cached.size);
                if (hit) {
                    if (hit.kind === 'loopStart') waveBrowserState.hoverText = `Loop L: ${fmtSmp(cached.loopStart)}`;
                    else if (hit.kind === 'loopEnd') waveBrowserState.hoverText = `Loop R: ${fmtSmp(cached.loopEnd)}`;
                    else if (hit.kind === 'cue') waveBrowserState.hoverText = `Cue ${hit.cueIdx}: ${fmtSmp(cached.cues[hit.cueIdx].start)}`;
                    else if (hit.kind === 'cueEnd') waveBrowserState.hoverText = `Cue ${hit.cueIdx} end: ${fmtSmp(cached.cues[hit.cueIdx].end)}`;
                } else {
                    waveBrowserState.hoverText = `@ ${fmtSmp(smp)}`;
                }
                drawWavePreviewCanvas(cached);
                return;
            }

            const smp = pxToSample(e.clientX, cached.size);
            if (dragKind === 'loopStart') {
                cached.loopStart = Math.max(0, Math.min((cached.loopEnd || cached.size) - 1, smp));
                waveBrowserState.hoverText = `Loop L: ${fmtSmp(cached.loopStart)}`;
            } else if (dragKind === 'loopEnd') {
                cached.loopEnd = Math.max(cached.loopStart + 1, Math.min(cached.size, smp));
                waveBrowserState.hoverText = `Loop R: ${fmtSmp(cached.loopEnd)}`;
            } else if (dragKind === 'cue' && dragCueIdx >= 0 && cached.cues[dragCueIdx]) {
                const c = cached.cues[dragCueIdx];
                const span = Math.max(0, c.end - c.start);
                c.start = smp;
                c.end = Math.min(cached.size, smp + span);
                waveBrowserState.hoverText = `Cue ${dragCueIdx}: ${fmtSmp(c.start)}`;
            } else if (dragKind === 'cueEnd' && dragCueIdx >= 0 && cached.cues[dragCueIdx]) {
                const c = cached.cues[dragCueIdx];
                c.end = Math.max(c.start, Math.min(cached.size, smp));
                waveBrowserState.hoverText = `Cue ${dragCueIdx} end: ${fmtSmp(c.end)}`;
            }
            drawWavePreviewCanvas(cached);
        });
        canvas.addEventListener('pointerleave', () => {
            if (!dragKind && waveBrowserState.hoverText) {
                waveBrowserState.hoverText = '';
                canvas.style.cursor = '';
                const cached = wavePreviewCache.get(waveBrowserState.selectedId);
                if (cached) drawWavePreviewCanvas(cached);
            }
        });
        const finishDrag = (e) => {
            if (!dragKind) return;
            const kind = dragKind;
            const cIdx = dragCueIdx;
            dragKind = null;
            dragCueIdx = -1;
            try { canvas.releasePointerCapture(e.pointerId); } catch (_) {}
            const cached = wavePreviewCache.get(waveBrowserState.selectedId);
            if (!cached || cached.readonly || cached.size <= 0) return;
            if (kind === 'loopStart' || kind === 'loopEnd') {
                sendWaveSetLoop(cached.id, 1, cached.loopStart, cached.loopEnd);
            } else if ((kind === 'cue' || kind === 'cueEnd') && cIdx >= 0 && cached.cues[cIdx]) {
                const c = cached.cues[cIdx];
                sendWaveCueSet(cached.id, cIdx, c.start, c.end, c.label);
            }
        };
        canvas.addEventListener('pointerup', finishDrag);
        canvas.addEventListener('pointercancel', finishDrag);
    }
})();

const scopeToggleBtn = document.getElementById('scope-toggle');
if (scopeToggleBtn) scopeToggleBtn.addEventListener('click', () => {
    setScopeOpen(!scopeOpen);
});
const scopeCloseBtn = document.getElementById('scope-close-btn');
if (scopeCloseBtn) scopeCloseBtn.addEventListener('click', () => {
    setScopeOpen(false);
});
const wavesToggleBtn = document.getElementById('waves-toggle');
if (wavesToggleBtn) wavesToggleBtn.addEventListener('click', () => {
    setWavesOpen(!wavesOpen);
});
const wavesCloseBtn = document.getElementById('waves-close-btn');
if (wavesCloseBtn) wavesCloseBtn.addEventListener('click', () => {
    setWavesOpen(false);
});
const wavesOpenScopeBtn = document.getElementById('waves-open-scope-btn');
if (wavesOpenScopeBtn) wavesOpenScopeBtn.addEventListener('click', (e) => {
    e.stopPropagation();
    setScopeOpen(true);
});
const scopeTimeSel = document.getElementById('scope-time-select');
if (scopeTimeSel) scopeTimeSel.addEventListener('change', () => {
    const z = Number(scopeTimeSel.value);
    if (Number.isFinite(z) && z > 0) {
        scopeZoom = z;
        scopeWasSilent = false;
        updateScopeTitle();
    }
});
const scopeSrcSel = document.getElementById('scope-src-select');
const scopeSrcVoiceIn = document.getElementById('scope-src-voice');
if (scopeSrcSel) {
    const syncScopeTapFromUi = () => {
        const val = scopeSrcSel.value || 'master';
        if (scopeSrcVoiceIn) scopeSrcVoiceIn.classList.toggle('is-visible', val === 'voice');
        if (val === 'voice') {
            scopeTapSource = 1;
            scopeTapIndex = Math.max(0, Math.min(127, parseInt(scopeSrcVoiceIn ? scopeSrcVoiceIn.value : '0', 10) || 0));
        } else if (val.startsWith('delay:')) {
            scopeTapSource = 2;
            scopeTapIndex = parseInt(val.slice(6), 10) || 0;
        } else if (val.startsWith('track:')) {
            scopeTapSource = 3;
            scopeTapIndex = parseInt(val.slice(6), 10) || 1;
        } else if (val === 'input') {
            scopeTapSource = 4;
            scopeTapIndex = 0;
        } else {
            scopeTapSource = 0;
            scopeTapIndex = 0;
        }
        applyScopeTapSource();
    };
    scopeSrcSel.addEventListener('change', syncScopeTapFromUi);
    if (scopeSrcVoiceIn) {
        scopeSrcVoiceIn.addEventListener('input', syncScopeTapFromUi);
        scopeSrcVoiceIn.addEventListener('change', syncScopeTapFromUi);
    }
}
const scopeZinBtn = document.getElementById('scope-zin-btn');
if (scopeZinBtn) scopeZinBtn.addEventListener('click', () => {
    const idx = SCOPE_ZOOM_LEVELS.indexOf(scopeZoom);
    if (idx < SCOPE_ZOOM_LEVELS.length - 1) scopeZoom = SCOPE_ZOOM_LEVELS[idx + 1];
    scopeWasSilent = false;
    updateScopeTitle();
});
const scopeZoutBtn = document.getElementById('scope-zout-btn');
if (scopeZoutBtn) scopeZoutBtn.addEventListener('click', () => {
    const idx = SCOPE_ZOOM_LEVELS.indexOf(scopeZoom);
    if (idx > 0) scopeZoom = SCOPE_ZOOM_LEVELS[idx - 1];
    scopeWasSilent = false;
    updateScopeTitle();
});

(function initLogPanelUi() {
    const logToggle = document.getElementById('log-toggle');
    const logClose = document.getElementById('log-close-btn');
    const logClear = document.getElementById('log-clear-btn');
    const logCopy = document.getElementById('log-copy-btn');
    const logEcho = document.getElementById('log-echo-btn');
    const logPanel = document.getElementById('log-panel');
    const logHdr = logPanel ? logPanel.querySelector('.log-header') : null;

    if (logToggle) logToggle.addEventListener('click', (e) => {
        e.stopPropagation();
        setLogPanelOpen(!logPanelState.open);
    });
    if (logClose) logClose.addEventListener('click', (e) => {
        e.stopPropagation();
        setLogPanelOpen(false);
    });
    if (logClear) logClear.addEventListener('click', (e) => {
        e.stopPropagation();
        logPanelState.entries = [];
        logPanelState.unread = 0;
        logPanelState.unreadError = false;
        renderLogPanel();
    });
    if (logEcho) logEcho.addEventListener('click', (e) => {
        e.stopPropagation();
        logPanelState.echoToRepl = !logPanelState.echoToRepl;
        try { localStorage.setItem('skred_log_echo', logPanelState.echoToRepl ? '1' : '0'); } catch (_) {}
        renderLogPanel();
    });
    if (logCopy) logCopy.addEventListener('click', (e) => {
        e.stopPropagation();
        const txt = logPanelState.entries
            .filter(en => logPanelState.filter === 'all' || en.kind === logPanelState.filter)
            .map(en => `[${en.ts}] ${en.text}`)
            .join('\n');
        if (!txt) return;
        if (navigator.clipboard && navigator.clipboard.writeText) {
            navigator.clipboard.writeText(txt).catch(() => fallbackCopyText(txt));
        } else {
            fallbackCopyText(txt);
        }
    });
    document.querySelectorAll('#log-filters [data-log-filter]').forEach(btn => {
        btn.addEventListener('click', (e) => {
            e.stopPropagation();
            logPanelState.filter = btn.dataset.logFilter || 'all';
            document.querySelectorAll('#log-filters [data-log-filter]').forEach(b => {
                b.classList.toggle('active', b === btn);
            });
            renderLogPanel();
        });
    });
    document.addEventListener('keydown', (e) => {
        if (e.defaultPrevented) return;
        if (e.key === 'Escape' && logPanelState.open) {
            e.preventDefault();
            setLogPanelOpen(false);
        }
    });
    const logResize = document.getElementById('log-resize-handle');
    if (logPanel) {
        try {
            const lh = parseInt(localStorage.getItem('skred_log_height'), 10);
            if (lh >= 110 && lh <= 900) logPanel.style.height = lh + 'px';
        } catch (_) {}
    }
    if (logPanel && logResize) {
        let resizing = false, startY = 0, startH = 0;
        logResize.addEventListener('pointerdown', (e) => {
            resizing = true;
            startY = e.clientY;
            startH = logPanel.getBoundingClientRect().height;
            logResize.classList.add('is-resizing');
            logResize.setPointerCapture(e.pointerId);
            e.preventDefault();
        });
        logResize.addEventListener('pointermove', (e) => {
            if (!resizing) return;
            const maxH = Math.max(160, Math.round(window.innerHeight * 0.65));
            const nextH = Math.min(maxH, Math.max(110, Math.round(startH + (startY - e.clientY))));
            logPanel.style.height = nextH + 'px';
        });
        const endResize = (e) => {
            if (!resizing) return;
            resizing = false;
            logResize.classList.remove('is-resizing');
            try { localStorage.setItem('skred_log_height', String(Math.round(logPanel.getBoundingClientRect().height))); } catch (_) {}
            try { logResize.releasePointerCapture(e.pointerId); } catch (_) {}
        };
        logResize.addEventListener('pointerup', endResize);
        logResize.addEventListener('pointercancel', endResize);
    }
})();
document.querySelectorAll('.scope-mode-pill').forEach(btn => {
    btn.addEventListener('click', (e) => {
        e.stopPropagation();
        setScopeMode(btn.dataset.scopeMode || 'wave');
    });
});
const waveLoadBtn = document.getElementById('wave-load-btn');
const waveFileInput = document.getElementById('wave-file-input');
if (waveLoadBtn && waveFileInput) {
    waveLoadBtn.addEventListener('click', (e) => {
        e.stopPropagation();
        waveFileInput.value = '';
        waveFileInput.click();
    });
    waveFileInput.addEventListener('change', () => {
        if (waveFileInput.files && waveFileInput.files.length) {
            loadLocalAudioFilesIntoWaves(waveFileInput.files);
        }
    });
}
const waveRecToggleBtn = document.getElementById('wave-rec-toggle-btn');
const waveRecBar = document.getElementById('scope-waves-rec-bar');
if (waveRecToggleBtn && waveRecBar) {
    waveRecToggleBtn.addEventListener('click', (e) => {
        e.stopPropagation();
        waveRecState.open = !waveRecState.open;
        waveRecBar.classList.toggle('is-open', waveRecState.open);
        waveRecToggleBtn.classList.toggle('active', waveRecState.open);
        if (waveRecState.open) updateWaveRecTargetLabels();
    });
}
const waveCloudBtn = document.getElementById('wave-cloud-btn');
const waveCloudBar = document.getElementById('scope-waves-cloud-bar');
const waveCloudCatSel = document.getElementById('wave-cloud-cat');
const waveCloudBankSel = document.getElementById('wave-cloud-bank');
const waveCloudLoadBtn = document.getElementById('wave-cloud-load-btn');
if (waveCloudBtn && waveCloudBar) {
    waveCloudBtn.addEventListener('click', async (e) => {
        e.stopPropagation();
        waveCloudState.open = !waveCloudState.open;
        waveCloudBar.classList.toggle('is-open', waveCloudState.open);
        waveCloudBtn.classList.toggle('active', waveCloudState.open);
        if (waveCloudState.open && !waveCloudState.manifest) {
            await fetchWaveCloudManifest();
            renderWaveCloudSelectors();
        }
    });
}
if (waveCloudCatSel) {
    waveCloudCatSel.addEventListener('change', () => {
        waveCloudState.cat = waveCloudCatSel.value || 'curated';
        renderWaveCloudSelectors();
    });
}
if (waveCloudBankSel) {
    waveCloudBankSel.addEventListener('change', () => {
        waveCloudState.bank = waveCloudBankSel.value || '';
        renderWaveCloudSelectors();
    });
}
if (waveCloudLoadBtn) {
    waveCloudLoadBtn.addEventListener('click', (e) => {
        e.stopPropagation();
        loadSelectedCloudSample();
    });
}
const waveRecGoBtn = document.getElementById('wave-rec-go-btn');
if (waveRecGoBtn) {
    waveRecGoBtn.addEventListener('click', (e) => {
        e.stopPropagation();
        startWaveLiveRecording();
    });
}
const waveAinSelect = document.getElementById('wave-ain-select');
if (waveAinSelect) {
    waveAinSelect.addEventListener('change', (e) => {
        e.stopPropagation();
        selectAudioInput(waveAinSelect.value);
    });
}
const waveAinMonBtn = document.getElementById('wave-ain-mon-btn');
if (waveAinMonBtn) {
    waveAinMonBtn.addEventListener('click', (e) => {
        e.stopPropagation();
        toggleWaveAudioInMonitor();
    });
}
const waveTargetVoiceInput = document.getElementById('wave-target-voice');
if (waveTargetVoiceInput) {
    waveTargetVoiceInput.addEventListener('input', () => {
        updateWaveRecTargetLabels();
    });
}
['waves-panel', 'scope-panel'].forEach(panelId => {
    const dropEl = document.getElementById(panelId);
    if (!dropEl) return;
    dropEl.addEventListener('dragover', (e) => {
        e.preventDefault();
        dropEl.classList.add('scope-drag-over');
    });
    dropEl.addEventListener('dragleave', (e) => {
        if (e.target === dropEl) dropEl.classList.remove('scope-drag-over');
    });
    dropEl.addEventListener('drop', (e) => {
        e.preventDefault();
        e.stopPropagation();
        dropEl.classList.remove('scope-drag-over');
        if (e.dataTransfer && e.dataTransfer.files && e.dataTransfer.files.length) {
            loadLocalAudioFilesIntoWaves(e.dataTransfer.files);
        }
    });
});
const waveLiveApplyBtn = document.getElementById('wave-live-apply');
if (waveLiveApplyBtn) waveLiveApplyBtn.addEventListener('click', (e) => {
    e.stopPropagation();
    waveBrowserState.liveApply = !waveBrowserState.liveApply;
    waveLiveApplyBtn.classList.toggle('active', waveBrowserState.liveApply);
});
const waveAuditionBtn = document.getElementById('wave-audition-btn');
if (waveAuditionBtn) waveAuditionBtn.addEventListener('click', (e) => {
    e.stopPropagation();
    if (waveBrowserState.auditioningVoice) {
        stopWaveAudition();
    } else {
        auditionWave(waveBrowserState.selectedId);
    }
});
const waveInsertBtn = document.getElementById('wave-insert-btn');
if (waveInsertBtn) waveInsertBtn.addEventListener('click', (e) => {
    e.stopPropagation();
    const snippet = `w ${waveBrowserState.selectedId} `;
    const cur = cmdInput.value;
    cmdInput.value = (cur && !cur.endsWith(' ')) ? `${cur} ${snippet}` : `${cur}${snippet}`;
    cmdInput.focus();
});
const waveGridEl = document.getElementById('scope-waves-grid');
if (waveGridEl) waveGridEl.addEventListener('keydown', (e) => {
    if (!['ArrowLeft', 'ArrowRight', 'ArrowUp', 'ArrowDown', 'Enter'].includes(e.key)) return;
    e.preventDefault();
    if (e.key === 'Enter') {
        auditionWave(waveBrowserState.selectedId);
        return;
    }
    const list = getFilteredWaveCatalog();
    if (!list.length) return;
    const idx = Math.max(0, list.findIndex(w => w.id === waveBrowserState.selectedId));
    const cols = window.innerWidth <= 680 ? 2 : 3;
    const delta = e.key === 'ArrowRight' ? 1 : (e.key === 'ArrowLeft' ? -1 : (e.key === 'ArrowDown' ? cols : -cols));
    const nextIdx = Math.max(0, Math.min(list.length - 1, idx + delta));
    const nextWave = list[nextIdx];
    if (nextWave) {
        selectWaveInBrowser(nextWave.id, { apply: true, audition: false });
        const chip = waveGridEl.querySelector(`.wave-chip[data-wave-id="${nextWave.id}"]`);
        if (chip) chip.scrollIntoView({ block: 'nearest' });
    }
});
const engineStatusEl = document.getElementById('engine-status');
if (engineStatusEl) engineStatusEl.addEventListener('click', () => {
    if (typeof ensureBooted === 'function') ensureBooted();
    if (workletAudioContext && workletAudioContext.state === 'suspended') {
        workletAudioContext.resume().catch(() => {});
    }
});
const scopeFreezeBtn = document.getElementById('scope-freeze-btn');
if (scopeFreezeBtn) scopeFreezeBtn.addEventListener('click', () => {
    scopeFrozen = !scopeFrozen;
    scopeFreezeBtn.textContent = scopeFrozen ? 'LIVE' : 'HOLD';
});

(function initScopeAndWavesDrag() {
    ['scope-panel', 'waves-panel'].forEach(panelId => {
        const panel = document.getElementById(panelId);
        const header = panel ? panel.querySelector('.scope-header') : null;
        if (!panel || !header) return;
        let dragging = false;
        let startX = 0, startY = 0, origLeft = 0, origTop = 0;

        header.addEventListener('pointerdown', (e) => {
            if (e.target.closest('button')) return;
            const rect = panel.getBoundingClientRect();
            dragging = true;
            startX = e.clientX;
            startY = e.clientY;
            origLeft = rect.left;
            origTop = rect.top;
            panel.style.left = origLeft + 'px';
            panel.style.top = origTop + 'px';
            panel.style.right = 'auto';
            panel.style.bottom = 'auto';
            header.setPointerCapture(e.pointerId);
            e.preventDefault();
        });

        header.addEventListener('pointermove', (e) => {
            if (!dragging) return;
            const maxLeft = Math.max(0, window.innerWidth - panel.offsetWidth);
            const maxTop = Math.max(0, window.innerHeight - panel.offsetHeight);
            const nextLeft = Math.min(maxLeft, Math.max(0, origLeft + (e.clientX - startX)));
            const nextTop = Math.min(maxTop, Math.max(0, origTop + (e.clientY - startY)));
            panel.style.left = nextLeft + 'px';
            panel.style.top = nextTop + 'px';
        });

        const endDrag = (e) => {
            if (!dragging) return;
            dragging = false;
            try { header.releasePointerCapture(e.pointerId); } catch (_) {}
        };
        header.addEventListener('pointerup', endDrag);
        header.addEventListener('pointercancel', endDrag);
    });
})();

(function initMoreMenuAndHelpPanel() {
    // 1. Option 3 "More" overflow popover (Files, Save, Demos, Theme, Font)
    const moreBtn = document.getElementById('more-toggle');
    const moreMenu = document.getElementById('more-menu');
    const demosBtn = document.getElementById('demos-menu-btn');
    const fontBtn = document.getElementById('font-toggle-btn');
    const macrosToggleBtn = document.getElementById('macros-toggle-btn');
    const funcBarEl = document.getElementById('function-bar');
    const funcHideBtn = document.getElementById('func-hide-btn');
    const funcBarCloseBtn = document.getElementById('func-bar-close-btn');

    function setMacrosVisible(visible, persist) {
        if (!funcBarEl) return;
        const show = !!visible;
        funcBarEl.classList.toggle('func-hidden', !show);
        if (macrosToggleBtn) {
            macrosToggleBtn.classList.toggle('active', show);
            macrosToggleBtn.textContent = show ? 'Nav Strip: On' : 'Nav Strip: Off';
        }
        if (persist) {
            try { localStorage.setItem('skred_macros_open', show ? '1' : '0'); } catch (e) {}
        }
    }
    let savedMacros = false;
    try { savedMacros = localStorage.getItem('skred_macros_open') === '1'; } catch (e) {}
    setMacrosVisible(savedMacros, false);

    if (macrosToggleBtn) {
        macrosToggleBtn.addEventListener('click', (e) => {
            e.stopPropagation();
            const isHidden = funcBarEl ? funcBarEl.classList.contains('func-hidden') : true;
            setMacrosVisible(isHidden, true);
        });
    }
    if (funcHideBtn) funcHideBtn.addEventListener('click', (e) => { e.stopPropagation(); setMacrosVisible(false, true); });
    if (funcBarCloseBtn) funcBarCloseBtn.addEventListener('click', (e) => { e.stopPropagation(); setMacrosVisible(false, true); });

    function setMoreOpen(open) {
        if (!moreMenu || !moreBtn) return;
        const next = !!open;
        moreMenu.classList.toggle('more-open', next);
        moreBtn.classList.toggle('active', next);
        moreBtn.setAttribute('aria-expanded', next ? 'true' : 'false');
    }

    function syncFontBtnLabel() {
        if (!fontBtn) return;
        const isLarge = document.documentElement.dataset.textSize === 'large';
        fontBtn.textContent = isLarge ? 'Text Size: Normal' : 'Text Size: Large';
    }
    syncFontBtnLabel();

    if (moreBtn && moreMenu) {
        moreBtn.addEventListener('click', (e) => {
            e.stopPropagation();
            setMoreOpen(!moreMenu.classList.contains('more-open'));
        });
        moreMenu.addEventListener('click', (e) => {
            if (e.target.closest('.more-menu-item')) {
                setMoreOpen(false);
            }
        });
        document.addEventListener('click', (e) => {
            if (moreMenu.classList.contains('more-open') &&
                !e.target.closest('#more-menu') &&
                !e.target.closest('#more-toggle')) {
                setMoreOpen(false);
            }
        });
    }

    if (demosBtn) {
        demosBtn.addEventListener('click', (e) => {
            e.stopPropagation();
            if (typeof openGitDemoDialog === 'function') openGitDemoDialog('');
        });
    }

    if (fontBtn) {
        fontBtn.addEventListener('click', (e) => {
            e.stopPropagation();
            const isLarge = document.documentElement.dataset.textSize === 'large';
            applyTextSize(isLarge ? 'normal' : 'large');
            syncFontBtnLabel();
        });
    }

    // 2. Floating searchable Help & Command Reference panel
    const panel = document.getElementById('help-panel');
    const toggleBtn = document.getElementById('help-toggle');
    const closeBtn = document.getElementById('help-close-btn');
    const midiBtn = document.getElementById('help-midi-howto-btn');
    const searchInput = document.getElementById('help-search-input');
    const catsEl = document.getElementById('help-cats');
    const bodyEl = document.getElementById('help-body');
    const countEl = document.getElementById('help-count-hint');
    const hdr = panel ? panel.querySelector('.help-header') : null;

    const STARTER_GROUPS = [
        {
            title: 'Sound Basics',
            items: [
                { cmd: 'voice 0', aliases: 'v0', summary: 'Select active voice (0..255)', docKey: 'voice' },
                { cmd: 'wave SAW', aliases: 'w2', summary: 'Waveform: SIN, SQR, SAW, SAW_UP, TRI, NOISE', docKey: 'wave' },
                { cmd: 'note 60', aliases: 'n60', summary: 'MIDI note pitch (60 = C4; m is mute!)', docKey: 'note' },
                { cmd: 'freq 440', aliases: 'f440', summary: 'Oscillator frequency in Hz', docKey: 'freq' },
                { cmd: 'amp -8', aliases: 'a-8', summary: 'Voice output level in dB', docKey: 'amp' },
                { cmd: 'env .01 .2 .6 .3', aliases: 'e...', summary: 'Amp ADSR envelope (A, D, S, R)', docKey: 'env' },
                { cmd: 'vel 1', aliases: 'l1 / on / off', summary: 'Trigger gate/velocity (l0 or off to release)', docKey: 'vel' },
                { cmd: 'mute 1', aliases: 'm1 / m0', summary: 'Mute or unmute active voice', docKey: 'mute' }
            ]
        },
        {
            title: 'Filter & Modulation',
            items: [
                { cmd: 'filt LP', aliases: 'j1', summary: 'Filter mode: LP, HP, BP, NOTCH', docKey: 'filt' },
                { cmd: 'cut 900', aliases: 'k900', summary: 'Filter cutoff frequency in Hz', docKey: 'cut' },
                { cmd: 'res 3.5', aliases: 'q3.5 / rez', summary: 'Filter resonance', docKey: 'res' },
                { cmd: 'lfo FILT 2 400 SIN', aliases: 'lfo', summary: 'LFO on target (AMP, FILT, PITCH, PAN...)', docKey: 'lfo' },
                { cmd: 'delay/send .3', aliases: 'ds .3', summary: 'Send voice to stereo delay bus', docKey: 'delay/send' }
            ]
        },
        {
            title: 'Patterns, Racks & Song',
            items: [
                { cmd: 'tempo 120', aliases: 'bpm / M120', summary: 'Global tempo in BPM', docKey: 'tempo' },
                { cmd: 'pat 0 pat/len 8', aliases: 'y0 yl 8', summary: 'Select pattern and set step length', docKey: 'pat' },
                { cmd: '[v0 note 60 vel 1] step 0', aliases: 'x0', summary: 'Assign Skode program to pattern step', docKey: 'step' },
                { cmd: 'pat/run 1', aliases: 'z1 / z0', summary: 'Start or stop active pattern', docKey: 'pat/run' },
                { cmd: '[bass] rack! 0 4 4', aliases: 'ctr!', summary: 'Create isolated 6.1 rack (voices, patterns)', docKey: 'rack!' },
                { cmd: 'rack 0', aliases: 'rack -1', summary: 'Enter rack context (or -1 for global)', docKey: 'rack' },
                { cmd: '[file.sk] rack/load 0', aliases: 'ctr/load', summary: 'Load .sk instrument file into rack slot', docKey: 'rack/load' },
                { cmd: '(0) scene/def 0', aliases: 'scene/now / scene/cue', summary: 'Define, trigger, or cue downbeat scenes', docKey: 'scene/def' },
                { cmd: 'song/step 0 0 0', aliases: 'song/now / song/stop', summary: 'Arrange multi-rack scenes with Song Conductor', docKey: 'song/step' }
            ]
        },
        {
            title: 'Events, Constants & Aliases',
            items: [
                { cmd: '[v0 note 72 on] event/on EVT_USER 1', aliases: '/ceb', summary: 'Bind Skode command to control event', docKey: 'event/on' },
                { cmd: 'event 1', aliases: 'ce 1', summary: 'Emit custom user event (usable inside patterns)', docKey: 'event' },
                { cmd: 'const?', aliases: 'const', summary: 'List built-in & user constants (AMP, SAW, EVT_*, POLY...)', docKey: 'const?' },
                { cmd: '[cut] [c] alias', aliases: 'alias', summary: 'Define your own command alias at runtime', docKey: 'alias' }
            ]
        }
    ];

    const HOST_ITEMS = [
        { cmd: '-restart', aliases: '-restart 32 256', summary: 'Restart audio engine with optional voice count and frame size' },
        { cmd: '-stop', aliases: '-start', summary: 'Halt or resume audio output' },
        { cmd: '-panic', aliases: 'O', summary: 'Silence all active voices immediately' },
        { cmd: '-status', aliases: '', summary: 'Show audio engine & telemetry status' },
        { cmd: '-git', aliases: '-git file.sk', summary: 'Browse and load demos from octetta/sk3/demos' },
        { cmd: '-mls', aliases: '-min / -mout / -mstatus', summary: 'List or connect Web MIDI input/output ports' },
        { cmd: '-als', aliases: '-aout / -ain', summary: 'List or select audio devices' },
        { cmd: '-ls', aliases: '-cd / -pwd', summary: 'Browse virtual filesystem (-ls wav, -ls sk)' },
        { cmd: '-tray', aliases: '-add / -del / -zip', summary: 'Manage staged files or pack/mount .zip sessions' },
        { cmd: '-clear', aliases: '-reset', summary: 'Clear terminal output or reset engine state' },
        { cmd: '-link', aliases: '-open / -stage', summary: 'Share/open serverless #code= URL (web + CLI) or toggle Stage projection mode' },
        { cmd: '-howto midi', aliases: '-help midi', summary: 'Step-by-step VMPK & MIDI keyboard setup guide' }
    ];

    const helpState = {
        open: false,
        category: 'starter',
        query: '',
        catalog: null,
        consts: [],
        groups: []
    };

    function isReadableToken(tok) {
        return (tok.includes('/') && !tok.startsWith('/')) ||
               (tok.length >= 4 && /^[a-z][a-z0-9/?!]*$/i.test(tok));
    }

    function buildHelpCatalog() {
        if (helpState.catalog) return;
        const dict = window.SKODE_COMMANDS_DICT || {};
        const byCanon = new Map();
        const consts = [];
        const groupSet = new Set();

        for (const key of Object.keys(dict)) {
            const item = dict[key];
            if (!item || !item.cmd) continue;
            if (item.cmd.startsWith('-') || item.cmd.startsWith('.')) continue;
            if (item.group === 'const') {
                consts.push(item);
                continue;
            }
            // Canonical key is item.alt when item.cmd is an alias pointing to an underscore/canonical entry in dict
            const altInDict = item.alt && dict[item.alt] && dict[item.alt].group === item.group;
            const canonKey = item.canon || ((altInDict && dict[item.alt].alt !== item.alt && !item.cmd.includes('_'))
                ? item.alt
                : item.cmd);
            let rec = byCanon.get(canonKey);
            if (!rec) {
                rec = {
                    canon: canonKey,
                    group: item.group || 'sys',
                    summary: item.summary || '',
                    exec: item.exec || '',
                    names: new Set()
                };
                byCanon.set(canonKey, rec);
                groupSet.add(rec.group);
            }
            rec.names.add(item.cmd);
            if (item.alt) rec.names.add(item.alt);
            if (!rec.summary && item.summary) rec.summary = item.summary;
            if (!rec.exec && item.exec) rec.exec = item.exec;
        }

        const catalog = [];
        for (const rec of byCanon.values()) {
            const allNames = Array.from(rec.names);
            // Pick best human-readable name first (prefer namespace/verb, then readable alpha, then short)
            allNames.sort((a, b) => {
                const score = (s) => {
                    if (s.includes('/') && !s.startsWith('/')) return 0;
                    if (isReadableToken(s) && !s.includes('_')) return 1;
                    if (!s.includes('_') && !s.startsWith('/') && !s.startsWith('?')) return 2;
                    if (s.includes('_')) return 4;
                    return 3;
                };
                const sa = score(a), sb = score(b);
                if (sa !== sb) return sa - sb;
                return a.localeCompare(b);
            });
            const primary = allNames[0];
            const aliases = allNames.slice(1);
            catalog.push({
                cmd: primary,
                canon: rec.canon,
                aliases: aliases.join(', '),
                allLower: allNames.join(' ').toLowerCase(),
                group: rec.group,
                exec: rec.exec || '',
                summary: rec.summary,
                summaryLower: (rec.summary || '').toLowerCase()
            });
        }
        catalog.sort((a, b) => a.cmd.localeCompare(b.cmd));
        consts.sort((a, b) => a.cmd.localeCompare(b.cmd));

        const preferredOrder = ['voice', 'osc', 'filter', 'env', 'mod', 'delay', 'seq', 'poly', 'midi', 'wave', 'ctrl', 'rec', 'vfs', 'stream', 'data', 'macro', 'repeat', 'scope', 'ksynth', 'sys'];
        const groups = ['starter', 'all', 'const'];
        for (const g of preferredOrder) {
            if (groupSet.has(g)) groups.push(g);
        }
        for (const g of Array.from(groupSet).sort()) {
            if (!groups.includes(g)) groups.push(g);
        }
        groups.push('host');

        helpState.catalog = catalog;
        helpState.consts = consts;
        helpState.groups = groups;
    }

    function insertCommandIntoPrompt(text) {
        if (!cmdInput || !text) return;
        const cur = cmdInput.value;
        const sep = (cur.length > 0 && !/\s$/.test(cur)) ? ' ' : '';
        cmdInput.value = cur + sep + text + (text.includes(' ') ? '' : ' ');
        cmdInput.focus();
        cmdInput.setSelectionRange(cmdInput.value.length, cmdInput.value.length);
    }

    function makeHelpRow(entry, allowDocs) {
        const row = document.createElement('div');
        row.className = 'help-row';
        row.title = `Click to insert "${entry.cmd}" into prompt`;
        row.addEventListener('click', (e) => {
            if (e.target.closest('button')) return;
            insertCommandIntoPrompt(entry.cmd);
        });

        const main = document.createElement('div');
        main.className = 'help-row-main';
        const head = document.createElement('div');
        head.className = 'help-row-head';
        const nameEl = document.createElement('span');
        nameEl.className = 'help-cmd-name';
        nameEl.textContent = entry.cmd;
        head.appendChild(nameEl);

        if (entry.aliases) {
            const alEl = document.createElement('span');
            alEl.className = 'help-cmd-aliases';
            alEl.textContent = entry.aliases;
            head.appendChild(alEl);
        }
        if (entry.exec) {
            const exEl = document.createElement('span');
            exEl.className = `help-exec-pill is-${entry.exec}`;
            exEl.textContent = entry.exec === 'rt' ? 'RT' : (entry.exec === 'hyb' ? 'RT+' : 'IMM');
            exEl.title = entry.exec === 'rt'
                ? 'Realtime — audio-thread safe inside patterns and events'
                : (entry.exec === 'hyb'
                    ? 'Hybrid — some clauses are realtime (pattern-safe) and some are immediate'
                    : 'Immediate — control plane / REPL command');
            head.appendChild(exEl);
        }
        if (entry.group && (helpState.query || helpState.category === 'all')) {
            const grpEl = document.createElement('span');
            grpEl.className = 'rack-meta-pill';
            grpEl.textContent = entry.group;
            head.appendChild(grpEl);
        }
        main.appendChild(head);

        if (entry.summary) {
            const sumEl = document.createElement('div');
            sumEl.className = 'help-cmd-summary';
            sumEl.textContent = entry.summary;
            main.appendChild(sumEl);
        }
        row.appendChild(main);

        if (allowDocs) {
            const acts = document.createElement('div');
            acts.className = 'help-row-actions';
            const docBtn = document.createElement('button');
            docBtn.type = 'button';
            docBtn.className = 'racks-pill-btn';
            docBtn.textContent = 'Docs';
            docBtn.title = `Show full clauses & usage inline for ${entry.docKey || entry.cmd}`;
            docBtn.addEventListener('click', (e) => {
                e.stopPropagation();
                const existing = main.querySelector('.help-doc-drawer');
                if (existing) {
                    existing.remove();
                    docBtn.classList.remove('is-active');
                    return;
                }
                const key = entry.canon || entry.docKey || entry.cmd;
                const clauses = (typeof window.skodeGetDocs === 'function') ? window.skodeGetDocs(key) : null;
                const drawer = document.createElement('div');
                drawer.className = 'help-doc-drawer';
                drawer.addEventListener('click', (ev) => ev.stopPropagation());
                if (clauses && clauses.length > 0) {
                    clauses.forEach((cl, idx) => {
                        const itemEl = document.createElement('div');
                        itemEl.className = 'help-clause-item';
                        const ch = document.createElement('div');
                        ch.className = 'help-clause-head';
                        const ar = document.createElement('span');
                        ar.className = 'help-clause-arity';
                        const aTxt = cl.a === '0' ? '0 args' : (cl.a === '1' ? '1 arg' : (cl.a ? `${cl.a} args` : `clause ${idx + 1}`));
                        ar.textContent = aTxt;
                        ch.appendChild(ar);
                        ch.appendChild(document.createTextNode(cl.s || ''));
                        itemEl.appendChild(ch);
                        if (cl.d) {
                            const cd = document.createElement('div');
                            cd.className = 'help-clause-doc';
                            cd.textContent = cl.d;
                            itemEl.appendChild(cd);
                        }
                        drawer.appendChild(itemEl);
                    });
                } else {
                    const empty = document.createElement('div');
                    empty.className = 'help-clause-doc';
                    empty.textContent = entry.summary || 'No additional clause details.';
                    drawer.appendChild(empty);
                }
                main.appendChild(drawer);
                docBtn.classList.add('is-active');
            });
            acts.appendChild(docBtn);
            row.appendChild(acts);
        }
        return row;
    }

    function renderHelpCats() {
        if (midiBtn) midiBtn.classList.toggle('active', !helpState.query && helpState.category === 'midi-guide');
        if (!catsEl) return;
        catsEl.innerHTML = '';
        for (const cat of helpState.groups) {
            const btn = document.createElement('button');
            btn.type = 'button';
            btn.className = 'help-cat-btn' + (!helpState.query && helpState.category === cat ? ' active' : '');
            btn.textContent = cat;
            btn.addEventListener('click', (e) => {
                e.stopPropagation();
                helpState.category = cat;
                helpState.query = '';
                if (searchInput) searchInput.value = '';
                renderHelpPanel();
            });
            catsEl.appendChild(btn);
        }
    }

    function renderHelpPanel() {
        buildHelpCatalog();
        renderHelpCats();
        if (!bodyEl) return;
        bodyEl.innerHTML = '';

        const q = (helpState.query || '').trim().toLowerCase();
        let shown = 0;

        if (q) {
            // Search constants first if matching
            const matchingConsts = helpState.consts.filter(c =>
                c.cmd.toLowerCase().includes(q) || (c.summary || '').toLowerCase().includes(q)
            );
            const matchingCmds = helpState.catalog.filter(c => {
                if (q === 'rt' || q === 'realtime') return c.exec === 'rt' || c.exec === 'hyb';
                if (q === 'imm' || q === 'immediate') return c.exec === 'imm';
                return c.allLower.includes(q) || c.summaryLower.includes(q) || c.group.includes(q);
            });
            // Rank exact & prefix matches before substring matches
            matchingCmds.sort((a, b) => {
                const rank = (c) => {
                    const tokens = c.allLower.split(' ');
                    if (tokens.includes(q)) return 0;
                    if (tokens.some(t => t.startsWith(q))) return 1;
                    if (c.allLower.includes(q)) return 2;
                    return 3;
                };
                const ra = rank(a), rb = rank(b);
                return ra !== rb ? ra - rb : a.cmd.localeCompare(b.cmd);
            });
            const matchingHost = HOST_ITEMS.filter(h =>
                h.cmd.toLowerCase().includes(q) || h.aliases.toLowerCase().includes(q) || h.summary.toLowerCase().includes(q)
            );

            if (matchingCmds.length > 0) {
                const lbl = document.createElement('div');
                lbl.className = 'help-group-title';
                lbl.textContent = `Commands (${matchingCmds.length})`;
                bodyEl.appendChild(lbl);
                for (const c of matchingCmds.slice(0, 120)) {
                    bodyEl.appendChild(makeHelpRow(c, true));
                    shown++;
                }
            }
            if (matchingConsts.length > 0) {
                const lbl = document.createElement('div');
                lbl.className = 'help-group-title';
                lbl.textContent = `Constants (${matchingConsts.length})`;
                bodyEl.appendChild(lbl);
                const grid = document.createElement('div');
                grid.className = 'help-const-grid';
                for (const c of matchingConsts) {
                    const chip = document.createElement('button');
                    chip.type = 'button';
                    chip.className = 'help-const-chip';
                    chip.textContent = `${c.cmd}=${c.alt}`;
                    chip.title = `Insert constant ${c.cmd}`;
                    chip.addEventListener('click', (e) => {
                        e.stopPropagation();
                        insertCommandIntoPrompt(c.cmd);
                    });
                    grid.appendChild(chip);
                    shown++;
                }
                bodyEl.appendChild(grid);
            }
            if (matchingHost.length > 0) {
                const lbl = document.createElement('div');
                lbl.className = 'help-group-title';
                lbl.textContent = `Host / Shell (${matchingHost.length})`;
                bodyEl.appendChild(lbl);
                for (const h of matchingHost) {
                    bodyEl.appendChild(makeHelpRow(h, false));
                    shown++;
                }
            }
            if (shown === 0) {
                const empty = document.createElement('div');
                empty.className = 'racks-empty';
                empty.textContent = `No commands or constants matching "${helpState.query}".`;
                bodyEl.appendChild(empty);
            }
        } else if (helpState.category === 'starter') {
            for (const grp of STARTER_GROUPS) {
                const lbl = document.createElement('div');
                lbl.className = 'help-group-title';
                lbl.textContent = grp.title;
                bodyEl.appendChild(lbl);
                for (const item of grp.items) {
                    bodyEl.appendChild(makeHelpRow(item, true));
                    shown++;
                }
            }
        } else if (helpState.category === 'const') {
            const buckets = [
                { title: 'Modulation Targets (env / lfo / menv)', match: c => ['AMP','FILT','PITCH','CZ','PWM','PAN','RES','NMIX','DELAY'].includes(c.cmd) },
                { title: 'Waveforms & LFO Shapes', match: c => ['SIN','SINE','SQR','PULSE','SAW','SAW_UP','TRI','NOISE'].includes(c.cmd) },
                { title: 'Filter Modes (filt / j)', match: c => ['LP','HP','BP','NOTCH'].includes(c.cmd) },
                { title: 'Control Events (event/on)', match: c => c.cmd.startsWith('EVT_') },
                { title: 'Polyphony (poly/pool & poly/mode)', match: c => ['POLY','MONO','RETRIG','LEGATO'].includes(c.cmd) || c.cmd.startsWith('STEAL_') || c.cmd.startsWith('PRIO_') }
            ];
            for (const b of buckets) {
                const items = helpState.consts.filter(b.match);
                if (items.length === 0) continue;
                const lbl = document.createElement('div');
                lbl.className = 'help-group-title';
                lbl.textContent = b.title;
                bodyEl.appendChild(lbl);
                const grid = document.createElement('div');
                grid.className = 'help-const-grid';
                for (const c of items) {
                    const chip = document.createElement('button');
                    chip.type = 'button';
                    chip.className = 'help-const-chip';
                    chip.textContent = `${c.cmd}=${c.alt}`;
                    chip.title = `Insert ${c.cmd} into prompt`;
                    chip.addEventListener('click', (e) => {
                        e.stopPropagation();
                        insertCommandIntoPrompt(c.cmd);
                    });
                    grid.appendChild(chip);
                    shown++;
                }
                bodyEl.appendChild(grid);
            }
        } else if (helpState.category === 'midi-guide') {
            const steps = [
                {
                    title: '1. Configure VMPK / Virtual MIDI Keyboard',
                    text: 'Linux: MIDI OUT Driver = ALSA, Output = Midi Through Port-0. macOS/Windows: IAC Driver / loopMIDI. Chrome/Edge/Brave support Web MIDI out of the box (Firefox: dom.webmidi.enabled=true).',
                    cmds: []
                },
                {
                    title: '2. List & Connect MIDI Input Port',
                    text: 'Click any command below to insert it into the prompt:',
                    cmds: ['-mls', '-min 0', '-mstatus']
                },
                {
                    title: '3. Patch an ADSR Voice & Route MIDI',
                    text: 'Configure voice 0 with a saw wave + ADSR envelope, then route incoming MIDI (. = any channel) to voice 0:',
                    cmds: ['v0 wave SAW amp -6 env .02 .2 .7 .3', 'midi/voice . 0']
                },
                {
                    title: '4. Polyphonic Playing & Routes',
                    text: 'Or route MIDI to a 4-voice poly pool, inspect routes, or silence all:',
                    cmds: ['poly/group 0 0 1; poly/pool 0 0 0 4 STEAL_OLD; midi/pool . 0', 'midi/routes?', 'midi/routes/clear', '-panic']
                }
            ];
            for (const st of steps) {
                const card = document.createElement('div');
                card.className = 'help-guide-step';
                const t = document.createElement('div');
                t.className = 'help-guide-step-title';
                t.textContent = st.title;
                const d = document.createElement('div');
                d.className = 'help-guide-step-text';
                d.textContent = st.text;
                card.appendChild(t);
                card.appendChild(d);
                for (const c of st.cmds) {
                    const btn = document.createElement('button');
                    btn.type = 'button';
                    btn.className = 'help-guide-code';
                    btn.textContent = c;
                    btn.title = 'Click to insert into prompt';
                    btn.addEventListener('click', (ev) => {
                        ev.stopPropagation();
                        insertCommandIntoPrompt(c);
                    });
                    card.appendChild(btn);
                }
                bodyEl.appendChild(card);
                shown++;
            }
        } else if (helpState.category === 'host') {
            const lbl = document.createElement('div');
            lbl.className = 'help-group-title';
            lbl.textContent = 'Host / Shell Commands';
            bodyEl.appendChild(lbl);
            for (const h of HOST_ITEMS) {
                bodyEl.appendChild(makeHelpRow(h, false));
                shown++;
            }
        } else {
            const list = (helpState.category === 'all')
                ? helpState.catalog
                : helpState.catalog.filter(c => c.group === helpState.category);
            for (const c of list) {
                bodyEl.appendChild(makeHelpRow(c, true));
                shown++;
            }
        }

        if (countEl) {
            countEl.textContent = `${shown} item${shown === 1 ? '' : 's'}`;
        }
    }

    function setHelpOpen(open) {
        helpState.open = !!open;
        if (panel) panel.classList.toggle('help-open', helpState.open);
        if (toggleBtn) toggleBtn.classList.toggle('active', helpState.open);
        if (helpState.open) {
            renderHelpPanel();
            if (searchInput) setTimeout(() => searchInput.focus(), 20);
        }
    }

    if (toggleBtn) toggleBtn.addEventListener('click', (e) => { e.stopPropagation(); setHelpOpen(!helpState.open); });
    if (closeBtn) closeBtn.addEventListener('click', (e) => { e.stopPropagation(); setHelpOpen(false); });
    if (midiBtn) midiBtn.addEventListener('click', (e) => {
        e.stopPropagation();
        helpState.query = '';
        if (searchInput) searchInput.value = '';
        helpState.category = (helpState.category === 'midi-guide') ? 'starter' : 'midi-guide';
        midiBtn.classList.toggle('active', helpState.category === 'midi-guide');
        renderHelpPanel();
    });
    if (searchInput) {
        searchInput.addEventListener('input', () => {
            helpState.query = searchInput.value;
            renderHelpPanel();
        });
        searchInput.addEventListener('keydown', (e) => {
            if (e.key === 'Escape') {
                if (searchInput.value) {
                    searchInput.value = '';
                    helpState.query = '';
                    renderHelpPanel();
                } else {
                    setHelpOpen(false);
                }
            }
        });
    }

    document.addEventListener('keydown', (e) => {
        if (e.key === 'F1') {
            e.preventDefault();
            setHelpOpen(!helpState.open);
        } else if (!e.defaultPrevented && e.key === 'Escape' && moreMenu && moreMenu.classList.contains('more-open')) {
            e.preventDefault();
            setMoreOpen(false);
        }
    });

    if (panel && hdr) {
        let dragging = false, sx = 0, sy = 0, sl = 0, st = 0;
        hdr.addEventListener('pointerdown', (e) => {
            if (e.target && e.target.closest('button, input, label, select, a')) return;
            const r = panel.getBoundingClientRect();
            dragging = true; sx = e.clientX; sy = e.clientY; sl = r.left; st = r.top;
            panel.style.left = sl + 'px'; panel.style.top = st + 'px'; panel.style.right = 'auto';
            hdr.setPointerCapture(e.pointerId);
        });
        hdr.addEventListener('pointermove', (e) => {
            if (!dragging) return;
            panel.style.left = Math.min(Math.max(0, window.innerWidth - panel.offsetWidth), Math.max(0, sl + e.clientX - sx)) + 'px';
            panel.style.top = Math.min(Math.max(0, window.innerHeight - panel.offsetHeight), Math.max(0, st + e.clientY - sy)) + 'px';
        });
        const end = (e) => { if (!dragging) return; dragging = false; try { hdr.releasePointerCapture(e.pointerId); } catch (_) {} };
        hdr.addEventListener('pointerup', end);
        hdr.addEventListener('pointercancel', end);
    }
})();

initEditorSplit();
checkPendingGitDemo();
