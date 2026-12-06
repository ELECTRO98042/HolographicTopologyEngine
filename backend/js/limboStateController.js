import { PreCommitValidator } from './preCommitValidator.js';
import { ImportSanityNormalizer } from './importSanityNormalizer.js';

export class LimboStateController {
    constructor(deckViewport) {
        this.deck = deckViewport;
        this.validator = new PreCommitValidator();

        this.state = 'IDLE'; // 'STAGING_VALIDATION' | 'COMMITTED_IDLE' | 'IDLE'
        this.isLimbo = false;
        this.hasCommittedOnce = false;
        this._hasLocalEditsSinceCommit = false;
        this._lastCommittedSignature = null;
        this._editHistory = [];
        this.stagedModel = null;

        window.limboController = this;
        this.initUI();
        this.startDirtyWatcher();
    }

    initUI() {
        const existingBanner = document.getElementById('limbo-staging-banner');
        if (existingBanner) existingBanner.remove();

        this.banner = document.createElement('div');
        this.banner.id = 'limbo-staging-banner';
        this.banner.style.display = 'none';
        this.banner.className = 'absolute top-4 left-1/2 transform -translate-x-1/2 bg-amber-950/90 border border-amber-500/50 text-amber-400 px-4 py-2 rounded font-mono text-xs z-50 flex items-center space-x-3 shadow-lg';
        this.banner.innerHTML = `
            <span>[MODE: STAGING LIMBO - UNCOMMITTED MODEL]</span>
            <button id="btn-banner-commit-model" disabled class="bg-emerald-600/30 border border-emerald-500/40 text-emerald-300 hover:bg-emerald-600/50 px-2 py-1 rounded text-[10px] font-bold disabled:opacity-40 disabled:cursor-not-allowed">
                COMMIT MODEL
            </button>
        `;
        document.body.appendChild(this.banner);
    }

    _cloneModel(model) {
        if (!model) return null;
        try {
            return structuredClone(model);
        } catch {
            return JSON.parse(JSON.stringify(model));
        }
    }

    _recordStepHistory(reason = 'edit', snapshot = null) {
        const target = snapshot || this._buildCurrentDeckSnapshot() || this.stagedModel;
        if (!target) return;

        const cloned = this._cloneModel(target);
        const prev = this._editHistory[this._editHistory.length - 1];
        const prevSig = prev ? JSON.stringify({ nodes: prev.snapshot?.nodes, edges: prev.snapshot?.edges }) : null;
        const nextSig = JSON.stringify({ nodes: cloned?.nodes, edges: cloned?.edges });

        if (prevSig !== nextSig) {
            this._editHistory.push({
                reason,
                timestamp: Date.now(),
                snapshot: cloned
            });
            if (this._editHistory.length > 40) {
                this._editHistory.shift();
            }
        }
    }

    resetHistoryForFreshImport(reason = 'fresh_hud_import', initialSnapshot = null) {
        this._editHistory = [];
        const base = initialSnapshot || this._buildCurrentDeckSnapshot() || this.stagedModel;
        if (base) {
            this._editHistory.push({
                reason,
                timestamp: Date.now(),
                snapshot: this._cloneModel(base)
            });
        }
        if (window.sessionPropertyStore && typeof window.sessionPropertyStore.reset === 'function') {
            window.sessionPropertyStore.reset(reason, this.deck, window.consoleManager);
        }
    }

    stepBackEdit() {
        if (this._editHistory.length <= 1) {
            console.warn('[LIMBO] At earliest recorded step; nothing further to step back.');
            return false;
        }

        this._editHistory.pop();
        const prior = this._editHistory[this._editHistory.length - 1];
        if (!prior || !prior.snapshot) return false;

        const restored = ImportSanityNormalizer.sanitize(prior.snapshot);
        this.state = 'STAGING_VALIDATION';
        this.isLimbo = true;
        this.stagedModel = restored;

        if (this.deck && typeof this.deck.applySyncedNodes === 'function') {
            this.deck.isExternalSync = true;
            this.deck.applySyncedNodes(
                restored.nodes || [],
                restored.edges || restored.connections || []
            );
        }

        this._hasLocalEditsSinceCommit = this.hasCommittedOnce ? this.hasUncommittedChanges() : true;
        this._setReloadButtonVisible(false);
        this.validateAndRefreshCommitButton();
        this._restoreActionControls(false);
        return true;
    }

    _ensureReloadControl() {
        let reloadBtn = document.getElementById('btn-reload-hud-model');
        if (reloadBtn) return reloadBtn;

        const host =
            document.getElementById('limbo-staging-panel') ||
            document.getElementById('right-console-body') ||
            document.getElementById('auxiliary-subsystems-panel');
        if (!host) return null;

        reloadBtn = document.createElement('button');
        reloadBtn.id = 'btn-reload-hud-model';
        reloadBtn.type = 'button';
        reloadBtn.textContent = 'RELOAD COMMITTED MODEL FROM HUD';
        reloadBtn.className = 'w-full py-1.5 px-2.5 mt-2 rounded bg-sky-600/30 border border-sky-400/50 text-sky-200 hover:bg-sky-600/50 font-mono text-[10px] font-bold cursor-pointer';
        reloadBtn.onclick = () => this.reloadFromMainHUD();
        host.appendChild(reloadBtn);
        return reloadBtn;
    }

    _setReloadButtonVisible(visible) {
        const reloadBtn = visible ? this._ensureReloadControl() : document.getElementById('btn-reload-hud-model');
        if (!reloadBtn) return;
        reloadBtn.hidden = !visible;
        reloadBtn.disabled = !visible;
        reloadBtn.style.display = visible ? '' : 'none';
    }

    enterLimbo(sanitizedModel, options = {}) {
        const isFreshImport = Boolean(options.freshImport);

        this.state = 'STAGING_VALIDATION';
        this.isLimbo = true;
        this.stagedModel = sanitizedModel;

        if (isFreshImport) {
            this._hasLocalEditsSinceCommit = false;
            this.resetHistoryForFreshImport('fresh_hud_import', sanitizedModel);
        } else {
            this._recordStepHistory(options.reason || 'enter_limbo', sanitizedModel);
        }

        if (this.deck) {
            this.deck.isExternalSync = true;
        }

        let banner = document.getElementById('import-limbo-banner') || document.getElementById('import-prompt-banner');
        if (!banner) {
            banner = document.createElement('div');
            banner.id = 'import-limbo-banner';
            banner.style.cssText = 'position: fixed; top: 12px; left: 50%; transform: translateX(-50%); z-index: 99999; background: rgba(12, 16, 23, 0.95); border: 1px solid rgba(0, 240, 255, 0.6); padding: 12px 24px; border-radius: 8px; font-family: monospace; font-size: 11px; color: #00f0ff; backdrop-filter: blur(16px); box-shadow: 0 10px 30px rgba(0,0,0,0.8); text-align: center; pointer-events: auto;';
            document.body.appendChild(banner);
        }
        banner.innerHTML = `
            <div class="font-bold text-amber-400 mb-1 tracking-wider text-xs">⚡ LIMBO MODE ACTIVATED</div>
            <div class="text-slate-300 text-[11px]">Model staged (${sanitizedModel.nodes?.length || 0} nodes, ${sanitizedModel.edges?.length || 0} edges). Review validation gates or launch Tether Assistant.</div>
        `;
        banner.style.display = 'block';

        const limboPanel = document.getElementById('limbo-staging-panel');
        if (limboPanel) limboPanel.style.display = 'block';

        this._setReloadButtonVisible(false);

        if (this.deck && typeof this.deck.applySyncedNodes === 'function') {
            this.deck.applySyncedNodes(
                sanitizedModel.nodes || [],
                sanitizedModel.edges || sanitizedModel.connections || []
            );
        }

        this.validateAndRefreshCommitButton();
        this._restoreActionControls(false);
    }

    getCurrentDeckSignature() {
        const nodes = Array.isArray(this.deck?.nodes)
            ? this.deck.nodes.map((n) => {
                const d = n.data || n;
                const pos = n.mesh?.position || d.position || {};
                return {
                    id: String(d.id ?? ''),
                    name: String(d.name ?? d.label ?? ''),
                    type: String(d.type ?? ''),
                    species: String(d.species ?? ''),
                    x: Number((pos.x ?? d.x ?? 0).toFixed(3)),
                    y: Number((pos.y ?? d.y ?? 0).toFixed(3)),
                    z: Number((pos.z ?? d.z ?? 0).toFixed(3))
                };
            })
            : [];
        const edges = Array.isArray(this.deck?.connections)
            ? this.deck.connections.map((c) => ({
                source: String(c.nodeA?.data?.id ?? c.nodeA?.id ?? c.source ?? ''),
                target: String(c.nodeB?.data?.id ?? c.nodeB?.id ?? c.target ?? '')
            }))
            : [];
        return JSON.stringify({ nodes, edges });
    }

    _buildCurrentDeckSnapshot() {
        if (!this.deck || !Array.isArray(this.deck.nodes)) return this.stagedModel || null;
        return {
            ...(this.stagedModel || {}),
            nodes: this.deck.nodes.map((n, idx) => {
                const d = n.data || {};
                const pos = n.mesh ? n.mesh.position : (n.position || {});
                return {
                    ...d,
                    id: d.id || `Q-${String(idx + 1).padStart(3, '0')}`,
                    name: d.name || d.label || `Node-${idx + 1}`,
                    label: d.label || d.name || `Node-${idx + 1}`,
                    type: d.type || 'TOPOLOGY',
                    x: Number((pos.x ?? d.x ?? 0).toFixed(4)),
                    y: Number((pos.y ?? d.y ?? 0).toFixed(4)),
                    z: Number((pos.z ?? d.z ?? 0).toFixed(4)),
                    color: n.mesh?.material?.color
                        ? '#' + n.mesh.material.color.getHexString()
                        : (d.color || '#00ffcc'),
                    attrs: d.attrs || {}
                };
            }),
            edges: Array.isArray(this.deck.connections)
                ? this.deck.connections.map((c, idx) => ({
                    index: idx,
                    source: String(c.nodeA?.data?.id ?? c.nodeA?.id ?? c.source ?? ''),
                    target: String(c.nodeB?.data?.id ?? c.nodeB?.id ?? c.target ?? ''),
                    label: c.label || 'Tether'
                }))
                : []
        };
    }

    hasUncommittedChanges() {
        if (this._hasLocalEditsSinceCommit) return true;
        if (this._lastCommittedSignature != null) {
            return this.getCurrentDeckSignature() !== this._lastCommittedSignature;
        }
        try {
            const rawSync = localStorage.getItem('holographic_latest_sync');
            const currentModel = this._buildCurrentDeckSnapshot();
            if (!currentModel) return false;
            if (!rawSync) return (currentModel.nodes?.length || 0) > 0;

            const committed = JSON.parse(rawSync);
            const committedSig = JSON.stringify({
                nodes: (committed.nodes || []).map((n) => ({
                    id: String(n.id ?? ''),
                    name: String(n.name ?? n.label ?? ''),
                    type: String(n.type ?? ''),
                    species: String(n.species ?? ''),
                    x: Number((n.x ?? 0).toFixed(3)),
                    y: Number((n.y ?? 0).toFixed(3)),
                    z: Number((n.z ?? 0).toFixed(3))
                })),
                edges: (committed.edges || committed.connections || []).map((e) => ({
                    source: String(e.source ?? e.from ?? ''),
                    target: String(e.target ?? e.to ?? '')
                }))
            });

            return this.getCurrentDeckSignature() !== committedSig;
        } catch {
            return true;
        }
    }

    _restoreActionControls(tetherSkippedOrExited = false) {
        const nodeCount = Array.isArray(this.deck?.nodes)
            ? this.deck.nodes.length
            : (this.stagedModel?.nodes?.length || 0);

        const tetherCandidates = [
            document.getElementById('btn-tether-assistant'),
            document.getElementById('tether-assistant-btn'),
            document.getElementById('btn-launch-wizard'),
            document.querySelector('[data-action="tether-assistant"]'),
            ...Array.from(document.querySelectorAll('button')).filter((b) =>
                /tether\s*assistant/i.test(b.textContent || '')
            )
        ].filter(Boolean);

        const shouldEnableTether =
            this.isLimbo &&
            (nodeCount > 1 || Boolean(tetherSkippedOrExited) || Boolean(this._hasLocalEditsSinceCommit));

        for (const btn of new Set(tetherCandidates)) {
            btn.style.display = this.isLimbo ? '' : 'none';
            btn.hidden = !this.isLimbo;
            btn.removeAttribute('disabled');
            btn.disabled = !shouldEnableTether;
            if (!shouldEnableTether) {
                btn.setAttribute('disabled', 'true');
            }
        }

        const commitCandidates = [
            document.getElementById('btn-commit-model'),
            document.getElementById('btn-banner-commit-model'),
            document.getElementById('commit-model-btn'),
            document.querySelector('[data-action="commit-model"]')
        ].filter(Boolean);

        for (const btn of new Set(commitCandidates)) {
            btn.style.display = this.isLimbo ? '' : 'none';
            btn.hidden = !this.isLimbo;
        }
    }

    markPostCommitDirty(reason = 'post_commit_edit', options = {}) {
        const snapshot = this._buildCurrentDeckSnapshot();
        if (snapshot) {
            this.stagedModel = snapshot;
            this._recordStepHistory(reason, snapshot);
        }

        if (this.hasCommittedOnce) {
            this._hasLocalEditsSinceCommit = true;
        }

        this.state = 'STAGING_VALIDATION';
        this.isLimbo = true;

        this._setReloadButtonVisible(false);

        const limboPanel = document.getElementById('limbo-staging-panel');
        if (limboPanel) {
            limboPanel.hidden = false;
            limboPanel.style.display = 'block';
        }
        if (this.banner) {
            this.banner.style.display = 'flex';
        }

        this.validateAndRefreshCommitButton();
        this._restoreActionControls(Boolean(options.tetherSkipped));

        if (window.consoleManager && typeof window.consoleManager.syncLimboControls === 'function') {
            window.consoleManager.syncLimboControls({
                isLimbo: true,
                canTether: true,
                canCommit: Boolean(this.validator?.validate(this.stagedModel)?.isValid),
                showReload: false
            });
        }
    }

    notifyModelMutated(options = {}) {
        this.markPostCommitDirty(options.reason || 'model_mutated', options);
    }

    checkAndReenableOnDirtyEdit(reason = 'dirty_watcher') {
        if (!this.hasCommittedOnce || !this.deck) return false;

        const currentSig = this.getCurrentDeckSignature();
        const isDifferentFromCommit =
            this._lastCommittedSignature != null && currentSig !== this._lastCommittedSignature;

        if (!isDifferentFromCommit && !this._hasLocalEditsSinceCommit) {
            return false;
        }

        if (!this.isLimbo) {
            this.markPostCommitDirty(reason, { tetherSkipped: false });
        } else {
            const snapshot = this._buildCurrentDeckSnapshot();
            if (snapshot) this.stagedModel = snapshot;
            this._hasLocalEditsSinceCommit = true;
            this._setReloadButtonVisible(false);
            this.validateAndRefreshCommitButton();
            this._restoreActionControls(false);
        }
        return true;
    }

    startDirtyWatcher() {
        if (this._dirtyWatcherTimer) {
            clearInterval(this._dirtyWatcherTimer);
        }
        this._dirtyWatcherTimer = setInterval(() => {
            if (this.hasCommittedOnce && !this.isLimbo) {
                this.checkAndReenableOnDirtyEdit('poll_dirty_check');
            }
        }, 350);
    }

    reloadFromMainHUD() {
        this.checkAndReenableOnDirtyEdit('reload_hud_check');

        const isDirty = Boolean(this._hasLocalEditsSinceCommit) || this.hasUncommittedChanges();
        if (isDirty) {
            const confirmed = window.confirm(
                'Reloading the committed model from the Main HUD will completely overwrite the current Freestyle Deck model and discard any edits since the last commit.\n\nDo you wish to continue anyway? (yes/no)'
            );
            if (!confirmed) {
                return false;
            }
        }

        let committedModel = null;
        try {
            const rawSync = localStorage.getItem('holographic_latest_sync');
            if (rawSync) committedModel = JSON.parse(rawSync);
        } catch (err) {
            console.warn('[LIMBO] Failed to parse holographic_latest_sync:', err);
        }

        const sourceModel = committedModel || this.stagedModel;
        if (!sourceModel) {
            console.warn('[LIMBO] No committed HUD model available to reload.');
            return false;
        }

        const normalizedNodes = Array.isArray(sourceModel.nodes)
            ? sourceModel.nodes.map((n, idx) => {
                const posArr = Array.isArray(n.position) ? n.position : null;
                const x = Number(n.x ?? posArr?.[0] ?? 0);
                const y = Number(n.y ?? posArr?.[1] ?? 0);
                const z = Number(n.z ?? posArr?.[2] ?? 0);
                return {
                    ...n,
                    id: String(n.id ?? `N-${String(idx + 1).padStart(3, '0')}`),
                    name: n.name || n.label || n.id,
                    label: n.label || n.name || n.id,
                    x,
                    y,
                    z,
                    position: [x, y, z]
                };
            })
            : [];

        const normalizedEdges = Array.isArray(sourceModel.edges)
            ? sourceModel.edges
            : (Array.isArray(sourceModel.connections) ? sourceModel.connections : []);

        const sanitized = ImportSanityNormalizer.sanitize({
            ...sourceModel,
            nodes: normalizedNodes,
            edges: normalizedEdges
        });

        this._hasLocalEditsSinceCommit = false;
        this.resetHistoryForFreshImport('reloaded_committed_hud_model', sanitized);
        this.enterLimbo(sanitized, { freshImport: true, reason: 'reloaded_committed_hud_model' });
        return true;
    }

    validateAndRefreshCommitButton() {
        if (!this.isLimbo || !this.stagedModel) return;

        const result = this.validator.validate(this.stagedModel);

        const statusText = document.getElementById('limbo-status-text');
        const violationsList = document.getElementById('limbo-violations-list');
        const commitBtn = document.getElementById('btn-commit-model');
        const banner = document.getElementById('import-limbo-banner');

        if (statusText) {
            statusText.textContent = result.isValid ? 'Model Ready for Commit' : `${result.violations.length} Violation(s) Detected`;
            statusText.className = result.isValid ? 'text-emerald-400 font-semibold' : 'text-amber-300 font-semibold';
        }

        if (violationsList) {
            if (result.isValid && result.warnings.length === 0) {
                violationsList.innerHTML = `<div class="text-emerald-400">✔ All physics and tether gates passed.</div>`;
            } else {
                const items = [
                    `<div class="text-engine-cyan mb-1">🔗 Active Tethers Parsed: ${result.edgeCount || (this.stagedModel.edges ? this.stagedModel.edges.length : 0)}</div>`,
                    ...result.violations.map((v) => `<div class="text-engine-red">✖ [${v.code}] ${v.message}</div>`),
                    ...result.warnings.map((w) => `<div class="text-amber-400">⚠️ ${w}</div>`)
                ];
                violationsList.innerHTML = items.join('');
            }
        }

        if (commitBtn) {
            if (result.isValid) {
                commitBtn.removeAttribute('disabled');
                commitBtn.className = 'flex-1 py-1 rounded bg-emerald-600 border border-emerald-500 text-white font-bold shadow hover:bg-emerald-500 cursor-pointer';
                commitBtn.onclick = () => this.commitModel();
            } else {
                commitBtn.setAttribute('disabled', 'true');
                commitBtn.className = 'flex-1 py-1 rounded bg-emerald-600/30 border border-emerald-500/40 text-emerald-300 font-bold opacity-40 cursor-not-allowed';
                commitBtn.onclick = null;
            }
        }

        if (banner) {
            if (result.isValid && result.warnings.length === 0) {
                banner.style.borderColor = 'rgba(16, 185, 129, 0.6)';
                banner.innerHTML = `
                    <div class="font-bold text-emerald-400 mb-0.5 tracking-wider">✔ MODEL APPROVED — Safe to Commit</div>
                    <div class="text-slate-300 text-[10px]">Model is topologically sound and ready to commit as-is, or modify further if desired.</div>
                `;
            } else {
                banner.style.borderColor = 'rgba(0, 240, 255, 0.5)';
                banner.innerHTML = `
                    <div class="font-bold text-amber-400 mb-0.5">⚡ LIMBO MODE ACTIVATED</div>
                    <div class="text-slate-300">Model staged. Review validation gates & configure tethers before commit.</div>
                `;
            }
        }

        const wizardBtn = document.getElementById('btn-launch-wizard');
        if (wizardBtn) {
            wizardBtn.onclick = () => {
                if (window.tetherAssistant && this.stagedModel) {
                    window.tetherAssistant.startGuidedSession(this.stagedModel);
                }
            };
        }
    }

    _notifyTestingSuiteCommitted(hudPayload) {
        const readyPayload = {
            type: 'FREESTYLE_COMMITTED_TO_HUD',
            model: hudPayload,
            timestamp: Date.now()
        };

        try {
            localStorage.setItem('holographic_hud_ready_for_testing', JSON.stringify(readyPayload));
        } catch { }

        if (window.testingSuite && typeof window.testingSuite.onFreestyleModelCommitted === 'function') {
            window.testingSuite.onFreestyleModelCommitted(hudPayload);
        }

        try {
            const channel = new BroadcastChannel('holographic_sync_channel');
            channel.postMessage(readyPayload);
            channel.close();
        } catch { }
    }

    commitModel() {
        const snapshot = this._buildCurrentDeckSnapshot() || this.stagedModel;
        if (!snapshot) return;
        this.stagedModel = snapshot;

        const hudPayload = ImportSanityNormalizer.formatForMainHUD(this.stagedModel);

        if (this.deck && typeof this.deck.syncToMainHUD === 'function') {
            this.deck._allowCommitSync = true;
            this.deck.syncToMainHUD(true);
            this.deck._allowCommitSync = false;
        } else {
            const deckSyncChannel = new BroadcastChannel('holographic_sync_channel');
            localStorage.setItem('holographic_latest_sync', JSON.stringify(hudPayload));
            deckSyncChannel.postMessage(hudPayload);
            deckSyncChannel.close();
        }

        this._lastCommittedSignature = this.getCurrentDeckSignature();
        this._hasLocalEditsSinceCommit = false;
        this.hasCommittedOnce = true;
        this.isLimbo = false;
        this.state = 'COMMITTED_IDLE';

        if (this.deck) {
            this.deck.isExternalSync = false;
        }

        const limboPanel = document.getElementById('limbo-staging-panel');
        if (limboPanel) limboPanel.style.display = 'none';
        const banner = document.getElementById('import-limbo-banner');
        if (banner) banner.style.display = 'none';
        if (this.banner) this.banner.style.display = 'none';

        this._restoreActionControls(false);
        this._setReloadButtonVisible(true);
        this._notifyTestingSuiteCommitted(hudPayload);

        console.log('[LIMBO] Model committed and formatted for Main HUD:', hudPayload);
    }
}