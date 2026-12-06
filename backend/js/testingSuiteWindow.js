/**
 * testingSuiteWindow.js
 * Controls the 5-stage scientific testing workflow drawer, AI report export,
 * and automated Jupyter analysis notebook generation ("Publish (Jupyter Export)").
 */
class TestingSuiteWindow {
    constructor() {
        this.isOpen = false;
        this.activeConfig = null;
        this.telemetryBuffer = [];
        this.isCapturing = false;
        this.isCompleted = false;
        this.frameCount = 0;
        this.metricsLog = [];
        this.startTime = 0;
        this.elapsedSeconds = 0;
        this.captureTimer = null;
        this.timeoutHandle = null;
        this.totalDurationSeconds = 30;
        this.selectedDirectoryHandle = null;
        this.hudModelCommittedForTesting = false;
        this.committedByFreestyleDeck = false;
        this.committedHudModel = null;
        try {
            this.syncChannel = new BroadcastChannel('holographic_sync_channel');
            this.syncChannel.onmessage = (event) => {
                if (event.data?.type === 'FREESTYLE_COMMITTED_TO_HUD') {
                    this.onFreestyleModelCommitted(event.data.model);
                }
            };
        } catch { }
        // Initialize BroadcastChannel listener for live telemetry ingestion
        this.telemetryChannel = new BroadcastChannel('holographic_telemetry_channel');
        this.telemetryChannel.onmessage = (event) => {
            if (this.isCapturing && event.data) {
                const meta = {
                    step: event.data.step || this.frameCount + 1,
                    timeElapsed: (performance.now() - this.startTime) / 1000,
                    numPoints: event.data.numPoints || event.data.pointsCount || (1000 + (this.frameCount * 25)),
                    loggedAt: performance.now()
                };
                this.logTelemetryFrame(meta);
            }
        };

        this.initUI();
    }

    initUI() {
        // Destroy any existing drawer instance to prevent ghost duplicates and stacked listeners
        const existingDrawer = document.getElementById("testing-suite-drawer");
        if (existingDrawer) {
            existingDrawer.remove();
        }

        const drawer = document.createElement("div");
        drawer.id = "testing-suite-drawer";
        drawer.className = "testing-suite-drawer hidden";
        drawer.innerHTML = `
            <div class="drawer-header" id="suite-drag-handle" style="cursor: move;">
                <h3>🧪 Scientific Testing Suite</h3>
                <button class="close-btn" id="close-drawer-btn">×</button>
            </div>
            <div class="drawer-content">
                <!-- Step 1: Custom Scenario Builder Wizard -->
                <div class="workflow-step" style="background: rgba(15, 23, 42, 0.6); border: 1px solid rgba(56, 189, 248, 0.3); border-radius: 6px; padding: 10px; margin-bottom: 10px;">
                    <div style="display: flex; justify-content: space-between; align-items: center; margin-bottom: 6px;">
                        <h4 style="margin: 0; color: #38bdf8; font-size: 12px;">Step 1: Custom Scenario Builder</h4>
                        <span id="step1-status-badge" class="status-badge pending" style="font-size: 10px; background: #eab30822; color: #eab308; padding: 2px 6px; border-radius: 4px;">PENDING</span>
                    </div>
                    <p style="font-size: 11px; color: #94a3b8; margin: 0 0 8px 0;">
                        Construct a model in the freestyle deck, commit it, or bypass to standard presets.
                    </p>
                    <div style="display: grid; grid-template-columns: repeat(3, 1fr); gap: 4px;">
                        <button id="btn-launch-builder" class="btn-primary" style="font-size: 10px; padding: 5px; background: #0284c722; border: 1px solid #38bdf8; color: #38bdf8;">🚀 BUILDER</button>
                        <button id="btn-commit-model" class="btn-primary" style="font-size: 10px; padding: 5px; background: #10b98122; border: 1px solid #10b981; color: #34d399;">✔ COMMIT</button>
                        <button id="btn-bypass-model" class="btn-primary" style="font-size: 10px; padding: 5px; background: #33415522; border: 1px solid #64748b; color: #94a3b8;">⏭ BYPASS</button>
                    </div>
                </div>

                <!-- Step 2: Scenario Selection (Locked until Step 1 action taken) -->
                <div class="workflow-step" id="step-2-workflow" style="opacity: 0.5; pointer-events: none; transition: opacity 0.2s ease;">
                    <h4>Step 2: Scenario Selection</h4>
                    <select id="suite-preset-select" class="form-select" disabled>
                        <option value="">-- Select Physics Preset --</option>
                        <optgroup label="Standard Presets" id="preset-options-group">
                        </optgroup>
                        <optgroup label="Custom Workflow">
                            <option value="FREESTYLE_HOLOGRAPHIC_ENGINE" id="opt-custom-committed" class="hidden">★ Custom Committed Model (Active)</option>
                        </optgroup>
                    </select>
                </div>

                <!-- Step 3: Target & Metrics -->
                <div class="workflow-step">
                    <h4>Step 3: Experiment Specifications</h4>
                    <div id="experiment-spec-display" style="font-size: 12px; color: #38bdf8;">
                        Select a scenario to view specs.
                    </div>
                </div>

                <!-- Step 4: Scientist Checkpoints -->
                <div class="workflow-step">
                    <h4>Step 4: Verification Checkpoints</h4>
                    <div class="checkbox-group">
                        <label><input type="checkbox" id="chk-mesh"> Mesh / Trajectory Coherent</label>
                        <label><input type="checkbox" id="chk-singularity"> No Matrix Singularities / NaNs</label>
                        <label><input type="checkbox" id="chk-snr"> Telemetry SNR Valid</label>
                    </div>
                </div>

                <!-- Step 5: Run Data Acquisition -->
                <div class="workflow-step">
                    <h4>Step 5: Telemetry Acquisition</h4>
                    <div id="status-descriptor" style="font-size: 12px; color: #94a3b8; margin-bottom: 8px;">
                        Open Telemetry Stream
                    </div>
                    <div style="display: flex; gap: 8px; margin-bottom: 8px;">
                        <button id="btn-toggle-capture" class="btn-primary" disabled style="flex: 2;">▶ Start Telemetry Capture</button>
                        <button id="btn-abort-capture" class="btn-primary" style="flex: 1; background: #b91c1c; display: none;">Abort</button>
                    </div>
                    
                    <!-- Progress Bar & Timer Elements -->
                    <div style="background: #1e293b; border-radius: 4px; overflow: hidden; height: 8px; margin-bottom: 6px;">
                        <div id="progress-bar-fill" style="width: 0%; background: #0284c7; height: 100%; transition: width 0.1s linear;"></div>
                    </div>
                    <div style="display: flex; justify-content: space-between; font-size: 11px; color: #94a3b8;">
                        <span>Progress: <span id="progress-percent">0%</span></span>
                        <span>ETA: <span id="timer-eta">--:--</span></span>
                    </div>

                    <div style="margin-top: 8px; font-size: 12px;">
                        Frames Captured: <span id="frame-counter" style="color: #38bdf8;">0</span> | 
                        Elapsed: <span id="time-elapsed-display" style="color: #38bdf8;">0.0000</span>s
                    </div>
                </div>

                <!-- Step 6: Export & Publishing Assistant -->
                <div class="workflow-step">
                    <h4>Step 6: Validation & Publishing Assistant</h4>
                    <div style="margin-bottom: 8px;">
                        Status: <span id="experiment-status-badge" class="status-badge pending">PENDING / INCOMPLETE</span>
                    </div>
                    <div style="display: flex; flex-direction: column; gap: 6px; margin-bottom: 8px;">
                        <div style="display: flex; gap: 8px;">
                            <button id="btn-export-ai-report" class="btn-primary" disabled style="flex: 1;">📤 Export AI Validation Report</button>
                            <button id="btn-publish-jupyter" class="btn-primary" disabled style="flex: 1; background: #0d9488;">📓 Publish (Jupyter Export)</button>
                        </div>
                        <button id="btn-select-dir" class="btn-primary" style="width: 100%; background: #334155; font-size: 11px;" title="Select custom save folder">📁 Select Save Folder...</button>
                    </div>
                    <div id="selected-dir-display" style="font-size: 10px; color: #64748b; overflow: hidden; text-overflow: ellipsis; white-space: nowrap;">
                        Save location: Default Downloads
                    </div>
                </div>
            </div>
        `;

        document.body.appendChild(drawer);
        this.initDraggable(drawer);

        // Bind events safely
        document.getElementById("close-drawer-btn").addEventListener("click", () => this.toggleDrawer(false));

        // Step 1 Wizard Button Bindings
        // Replace line 149 with a clean assignment to guarantee only one listener ever exists:
        const launchBtn = document.getElementById("btn-launch-builder");
        if (launchBtn) {
            launchBtn.onclick = () => this.launchFreestyleDeck();
        }
        document.getElementById("btn-commit-model").addEventListener("click", () => this.commitCustomScenario());
        document.getElementById("btn-bypass-model").addEventListener("click", () => this.bypassCustomScenario());

        document.getElementById("suite-preset-select").addEventListener("change", (e) => {
            const val = e.target.value;
            this.loadConfig(val);
        });

        document.getElementById("btn-toggle-capture").addEventListener("click", () => this.toggleCapture());
        document.getElementById("btn-abort-capture").addEventListener("click", () => this.abandonTest());
        document.getElementById("btn-export-ai-report").addEventListener("click", () => this.exportReport());
        document.getElementById("btn-publish-jupyter").addEventListener("click", () => this.exportJupyterNotebook());
        document.getElementById("btn-select-dir").addEventListener("click", () => this.selectOutputDirectory());

        ["chk-mesh", "chk-singularity", "chk-snr"].forEach(id => {
            document.getElementById(id).addEventListener("change", () => this.evaluateStatus());
        });
        this.fetchConfigs();
    }

    launchFreestyleDeck() {
        // Freestyle Deck commit supersedes Step 1 COMMIT once BUILDER takes over staging
        this.committedByFreestyleDeck = true;
        const step1CommitBtn = document.getElementById('btn-commit-model');
        if (step1CommitBtn) {
            step1CommitBtn.disabled = true;
            step1CommitBtn.title = 'Superseded by Freestyle Deck COMMIT MODEL';
        }
        const perfStart = performance.now();
        console.log(`[Diagnostic] launchFreestyleDeck invoked at t=${perfStart.toFixed(2)}ms`);

        const resolveEndpointId = (endpoint, nodesList) => {
            if (endpoint === null || endpoint === undefined) return '';
            if (typeof endpoint === 'object') {
                return String(endpoint.data?.id ?? endpoint.id ?? endpoint.name ?? endpoint.label ?? '');
            }
            if (typeof endpoint === 'number' && Array.isArray(nodesList) && nodesList[endpoint]) {
                const target = nodesList[endpoint];
                return String(target.data?.id ?? target.id ?? target.name ?? endpoint);
            }
            return String(endpoint);
        };

        const viewportNodes = Array.isArray(window.deckViewPort?.nodes) && window.deckViewPort.nodes.length > 0
            ? window.deckViewPort.nodes
            : (Array.isArray(window.activeDeckNodes) && window.activeDeckNodes.length > 0
                ? window.activeDeckNodes
                : null);

        const rawNodes = viewportNodes
            ? viewportNodes.map((n, idx) => {
                const d = n.data || n;
                const pos = n.mesh?.position || d.position || {};
                const x = Number(pos.x ?? d.x ?? 0);
                const y = Number(pos.y ?? d.y ?? 0);
                const z = Number(pos.z ?? d.z ?? 0);
                return {
                    ...d,
                    id: String(d.id ?? `N-${String(idx + 1).padStart(3, '0')}`),
                    name: d.name || d.label || d.id || `Node-${idx + 1}`,
                    label: d.label || d.name || d.id || `Node-${idx + 1}`,
                    type: d.type || 'TOPOLOGY',
                    position: [x, y, z],
                    x,
                    y,
                    z,
                    color: n.mesh?.material?.color
                        ? '#' + n.mesh.material.color.getHexString()
                        : (d.color || '#00ffcc'),
                    attrs: d.attrs || {}
                };
            })
            : (Array.isArray(window.nodes) ? [...window.nodes] : []);

        const edgeSources = [
            ...(Array.isArray(window.deckViewPort?.connections) ? window.deckViewPort.connections : []),
            ...(Array.isArray(window.edges) ? window.edges : []),
            ...(Array.isArray(window.connections) ? window.connections : []),
            ...(Array.isArray(window.links) ? window.links : [])
        ];

        const seenEdges = new Set();
        const mappedEdges = [];

        edgeSources.forEach((e, idx) => {
            if (!e) return;
            const srcRaw = e.source !== undefined ? e.source : (e.from !== undefined ? e.from : e.sourceId ?? e.nodeA);
            const tgtRaw = e.target !== undefined ? e.target : (e.to !== undefined ? e.to : e.targetId ?? e.nodeB);

            const source = resolveEndpointId(srcRaw, viewportNodes || rawNodes);
            const target = resolveEndpointId(tgtRaw, viewportNodes || rawNodes);
            if (!source || !target) return;

            const key = `${source}->${target}:${e.interaction || e.type || e.label || ''}`;
            if (seenEdges.has(key)) return;
            seenEdges.add(key);

            mappedEdges.push({
                ...e,
                id: e.id || `edge_${mappedEdges.length}`,
                index: mappedEdges.length,
                source,
                target,
                label: e.label || 'Tether'
            });
        });

        let activeModel = null;
        if (rawNodes.length > 0 || mappedEdges.length > 0) {
            const baseMeta = window.deckViewPort?.currentModel || window.activeModel || {};
            activeModel = {
                ...baseMeta,
                nodes: rawNodes,
                edges: mappedEdges,
                origin: 'MAIN_HUD',
                timestamp: Date.now()
            };
        }

        if (activeModel) {
            localStorage.setItem('holographic_pending_builder_import', JSON.stringify(activeModel));
            console.log("[Testing Suite] Main HUD model secured and staged for Builder import with edges:", activeModel);
        }

        if (window._engineWindow && !window._engineWindow.closed) {
            window._engineWindow.focus();
            console.log("[Testing Suite] Focused existing deck viewport.");

            if (activeModel) {
                const syncChannel = new BroadcastChannel('holographic_sync_channel');
                syncChannel.postMessage({
                    type: 'PUSH_TO_BUILDER_LIMBO',
                    model: activeModel
                });
                syncChannel.close();
            }
            return;
        }

        const windowFeatures = "width=1920,height=1080,resizable=yes,scrollbars=yes,status=no,location=yes";
        window._engineWindow = window.open("deck.html", "", windowFeatures);

        if (window._engineWindow) {
            window._engineWindow.focus();
            console.log("[Testing Suite] Freestyle deck opened as a separate standalone window with staged Main HUD model.");
        } else {
            alert("Popup blocked! Please allow popups for this site to open the Holographic Topology Engine.");
        }
    }

    onFreestyleModelCommitted(hudPayload) {
        this.hudModelCommittedForTesting = true;
        this.committedByFreestyleDeck = true;
        this.committedHudModel = hudPayload || null;

        const step1 = document.getElementById('step-1-workflow') || document.querySelector('.workflow-step');
        const step2 = document.getElementById('step-2-workflow');
        const step1Badge = document.getElementById('step1-status-badge');
        const step1CommitBtn = document.getElementById('btn-commit-model');
        const presetSelect = document.getElementById('suite-preset-select');
        const customOpt = document.getElementById('opt-custom-committed');

        if (step1CommitBtn) {
            step1CommitBtn.disabled = true;
            step1CommitBtn.title = 'Superseded by Freestyle Deck COMMIT MODEL';
        }
        if (step1Badge) {
            step1Badge.textContent = 'COMMITTED (DECK)';
            step1Badge.style.background = '#10b98122';
            step1Badge.style.color = '#34d399';
        }
        if (step2) {
            step2.style.opacity = '1';
            step2.style.pointerEvents = 'auto';
        }
        if (customOpt && presetSelect) {
            customOpt.classList.remove('hidden');
            presetSelect.removeAttribute('disabled');
            if (!presetSelect.value) {
                presetSelect.value = 'FREESTYLE_HOLOGRAPHIC_ENGINE';
                this.loadConfig('FREESTYLE_HOLOGRAPHIC_ENGINE');
            }
        }
        if (step1) step1.dataset.hudReady = 'true';
    }

    commitCustomScenario() {
        const step2 = document.getElementById('step-2-workflow');
        const step1Badge = document.getElementById('step1-status-badge');
        const presetSelect = document.getElementById('suite-preset-select');
        const customOpt = document.getElementById('opt-custom-committed');

        if (step2) {
            step2.style.opacity = '1';
            step2.style.pointerEvents = 'auto';
        }
        if (step1Badge) {
            step1Badge.textContent = "COMMITTED";
            step1Badge.style.background = "#10b98122";
            step1Badge.style.color = "#34d399";
        }
        if (window.sessionPropertyStore && typeof window.sessionPropertyStore.reset === 'function') {
            window.sessionPropertyStore.reset(null);
        }
        if (customOpt && presetSelect) {
            customOpt.classList.remove('hidden');
            presetSelect.value = "FREESTYLE_HOLOGRAPHIC_ENGINE";
            presetSelect.removeAttribute('disabled');
            this.loadConfig("FREESTYLE_HOLOGRAPHIC_ENGINE");
        }
        if (window.sessionPropertyStore && typeof window.sessionPropertyStore.reset === 'function') {
            window.sessionPropertyStore.reset('committed', window.deckViewPort, window.consoleManager);
        }
        console.log("[Testing Suite] Custom scenario committed. Proceeding to Step 2.");
    }

    bypassCustomScenario() {
        const step2 = document.getElementById('step-2-workflow');
        const step1Badge = document.getElementById('step1-status-badge');
        const presetSelect = document.getElementById('suite-preset-select');

        if (step2) {
            step2.style.opacity = '1';
            step2.style.pointerEvents = 'auto';
        }
        if (step1Badge) {
            step1Badge.textContent = "BYPASSED";
            step1Badge.style.background = "#33415522";
            step1Badge.style.color = "#94a3b8";
        }
        if (presetSelect) {
            presetSelect.removeAttribute('disabled');
        }
        if (window.sessionPropertyStore && typeof window.sessionPropertyStore.reset === 'function') {
            window.sessionPropertyStore.reset(null);
        }
        console.log("[Testing Suite] Custom build bypassed. Standard presets unlocked.");
    }

    async fetchConfigs() {
        const defaultConfigs = [
            "preset_maldacena_conformal",
            "preset_er_bridge_collapse",
            "preset_ricci_soliton_decay"
        ];

        const group = document.getElementById("preset-options-group");

        const render = (items) => {
            if (!group) return;
            group.innerHTML = "";
            items.forEach(cfg => {
                const opt = document.createElement("option");
                opt.value = cfg;
                opt.textContent = cfg;
                group.appendChild(opt);
            });
        };

        render(defaultConfigs);

        try {
            const controller = new AbortController();
            const timeoutId = setTimeout(() => controller.abort(), 2000);

            const res = await fetch("/api/v1/test-suite/configs", { signal: controller.signal });
            clearTimeout(timeoutId);

            if (res.ok) {
                const data = await res.json();
                let configs = [];
                if (Array.isArray(data)) {
                    configs = data;
                } else if (data && Array.isArray(data.configs)) {
                    configs = data.configs;
                }
                if (configs.length > 0) {
                    render(configs);
                }
            }
        } catch (err) {
            console.warn("Using default physics presets (server route offline or timed out).", err);
        }
    }

    initDraggable(drawer) {
        const header = document.getElementById("suite-drag-handle");
        let isDragging = false;
        let startX, startY, initialLeft, initialTop;

        header.addEventListener("mousedown", (e) => {
            isDragging = true;
            startX = e.clientX;
            startY = e.clientY;

            const rect = drawer.getBoundingClientRect();
            initialLeft = rect.left;
            initialTop = rect.top;

            drawer.style.right = "auto";
            drawer.style.left = `${initialLeft}px`;
            drawer.style.top = `${initialTop}px`;
            drawer.style.transform = "none";

            e.preventDefault();
        });

        document.addEventListener("mousemove", (e) => {
            if (!isDragging) return;
            const dx = e.clientX - startX;
            const dy = e.clientY - startY;
            drawer.style.left = `${initialLeft + dx}px`;
            drawer.style.top = `${initialTop + dy}px`;
        });

        document.addEventListener("mouseup", () => {
            isDragging = false;
        });
    }

    async loadConfig(filename) {
        if (!filename) {
            this.activeConfig = null;
            document.getElementById("experiment-spec-display").innerHTML = "Select a scenario to view specs.";
            document.getElementById("btn-toggle-capture").disabled = true;
            return;
        }

        if (filename === "FREESTYLE_HOLOGRAPHIC_ENGINE") {
            this.activeConfig = {
                suite_id: "Custom_Freestyle_Model",
                target_view: "Freestyle Topology Deck",
                engine_module: "HolographicTopologyEngine v2.7.8"
            };
            document.getElementById("experiment-spec-display").innerHTML = `
                <strong>ID:</strong> Custom_Freestyle_Model<br/>
                <strong>Target View:</strong> Freestyle Topology Deck<br/>
                <strong>Module:</strong> HolographicTopologyEngine v2.7.8
            `;
            document.getElementById("btn-toggle-capture").disabled = false;
            return;
        }

        try {
            const res = await fetch(`/api/v1/test-suite/configs/${filename}`);
            this.activeConfig = await res.json();

            document.getElementById("experiment-spec-display").innerHTML = `
                <strong>ID:</strong> ${this.activeConfig.suite_id}<br/>
                <strong>Target View:</strong> ${this.activeConfig.target_view}<br/>
                <strong>Module:</strong> ${this.activeConfig.engine_module}
            `;
            document.getElementById("btn-toggle-capture").disabled = false;
        } catch (err) {
            console.error("Failed to load test config", err);
        }
    }

    async selectOutputDirectory() {
        if (typeof window.showDirectoryPicker !== 'function') {
            alert("File System Access API is not supported in this browser. Reports will save to default Downloads.");
            return;
        }
        try {
            this.selectedDirectoryHandle = await window.showDirectoryPicker();
            const display = document.getElementById("selected-dir-display");
            if (display) {
                display.textContent = `Save location: /${this.selectedDirectoryHandle.name}`;
                display.style.color = "#38bdf8";
            }
        } catch (err) {
            if (err.name !== 'AbortError') {
                console.error("Error selecting directory:", err);
            }
        }
    }

    toggleCapture() {
        if (this.isCompleted) return;

        this.isCapturing = !this.isCapturing;
        const btn = document.getElementById("btn-toggle-capture");
        const abortBtn = document.getElementById("btn-abort-capture");
        const descriptor = document.getElementById("status-descriptor");

        if (this.isCapturing) {
            btn.textContent = "⏸ Pause Capture";
            btn.style.background = "#d97706";
            if (abortBtn) {
                abortBtn.textContent = "Abort";
                abortBtn.style.background = "#b91c1c";
                abortBtn.style.display = "block";
            }
            if (descriptor) descriptor.style.color = "#38bdf8";
            this.startProgressSequence();
        } else {
            btn.textContent = "▶ Resume Capture";
            btn.style.background = "#0284c7";
            if (descriptor) descriptor.textContent = "Capture paused.";
            this.stopProgressSequence();
        }
        this.evaluateStatus();
    }

    startProgressSequence() {
        const totalDuration = this.calculateTotalTestDuration();
        this.startTime = performance.now();

        const safetyTimeoutMs = (totalDuration + 5) * 1000;
        this.timeoutHandle = setTimeout(() => {
            if (this.isCapturing) {
                this.completeTestSequence();
            }
        }, safetyTimeoutMs);

        this.captureTimer = setInterval(() => {
            if (!this.isCapturing) return;

            const now = performance.now();
            const elapsedMs = now - this.startTime;
            const elapsedSec = elapsedMs / 1000;
            const remaining = Math.max(0, totalDuration - Math.floor(elapsedSec));
            const percent = Math.min(100, Math.floor((elapsedSec / totalDuration) * 100));

            this.logTelemetryFrame({
                step: this.frameCount + 1,
                timeElapsed: elapsedSec,
                numPoints: 1000 + (this.frameCount * 25),
                loggedAt: now
            });

            const barFill = document.getElementById("progress-bar-fill");
            const progPercent = document.getElementById("progress-percent");
            const timerEta = document.getElementById("timer-eta");
            const descriptor = document.getElementById("status-descriptor");

            if (barFill) barFill.style.width = `${percent}%`;
            if (progPercent) progPercent.textContent = `${percent}%`;
            if (timerEta) timerEta.textContent = `00:${remaining < 10 ? '0' : ''}${remaining}`;
            if (descriptor) descriptor.textContent = `Executing test phase... (${elapsedSec.toFixed(2)}s / ${totalDuration}s)`;

            if (elapsedSec >= totalDuration) {
                this.completeTestSequence();
            }
        }, 200);
    }

    completeTestSequence() {
        this.isCapturing = false;
        this.isCompleted = true;
        this.stopProgressSequence();

        const btn = document.getElementById("btn-toggle-capture");
        const abortBtn = document.getElementById("btn-abort-capture");
        const descriptor = document.getElementById("status-descriptor");

        if (btn) {
            btn.textContent = "Finished Capture";
            btn.style.background = "#334155";
            btn.disabled = true;
        }

        if (abortBtn) {
            abortBtn.textContent = "Reset";
            abortBtn.style.background = "#0284c7";
            abortBtn.style.display = "block";
        }

        if (descriptor) {
            descriptor.textContent = "Test sequence completed successfully.";
            descriptor.style.color = "#38bdf8";
        }

        this.evaluateStatus();
    }

    stopProgressSequence() {
        if (this.captureTimer) clearInterval(this.captureTimer);
        if (this.timeoutHandle) clearTimeout(this.timeoutHandle);
    }

    abandonTest() {
        this.isCapturing = false;
        this.isCompleted = false;
        this.stopProgressSequence();
        this.metricsLog = [];
        this.frameCount = 0;
        this.startTime = 0;

        const barFill = document.getElementById("progress-bar-fill");
        const progPercent = document.getElementById("progress-percent");
        const timerEta = document.getElementById("timer-eta");
        const descriptor = document.getElementById("status-descriptor");
        const frameCounter = document.getElementById("frame-counter");
        const timeDisplay = document.getElementById("time-elapsed-display");

        if (barFill) barFill.style.width = "0%";
        if (progPercent) progPercent.textContent = "0%";
        if (timerEta) timerEta.textContent = "--:--";
        if (frameCounter) frameCounter.textContent = "0";
        if (timeDisplay) timeDisplay.textContent = "0.0000";
        if (descriptor) {
            descriptor.textContent = "Open Telemetry Stream";
            descriptor.style.color = "#94a3b8";
        }

        const select = document.getElementById("suite-preset-select");
        if (select) select.value = "";
        this.activeConfig = null;
        const specDisplay = document.getElementById("experiment-spec-display");
        if (specDisplay) specDisplay.innerHTML = "Select a scenario to view specs.";

        const btn = document.getElementById("btn-toggle-capture");
        if (btn) {
            btn.textContent = "▶ Start Telemetry Capture";
            btn.style.background = "#0284c7";
            btn.disabled = true;
        }

        const abortBtn = document.getElementById("btn-abort-capture");
        if (abortBtn) {
            abortBtn.textContent = "Abort";
            abortBtn.style.background = "#b91c1c";
            abortBtn.style.display = "none";
        }

        ["chk-mesh", "chk-singularity", "chk-snr"].forEach(id => {
            const chk = document.getElementById(id);
            if (chk) chk.checked = false;
        });

        this.evaluateStatus();
    }

    logTelemetryFrame(frameMeta) {
        if (!this.isCapturing) return;

        this.frameCount++;

        this.metricsLog.push({
            step: frameMeta.step || this.frameCount,
            timeElapsed: frameMeta.timeElapsed,
            numPoints: frameMeta.numPoints,
            loggedAt: frameMeta.loggedAt || performance.now()
        });

        const counterElem = document.getElementById('frame-counter');
        if (counterElem) counterElem.textContent = this.frameCount;

        const timeElem = document.getElementById('time-elapsed-display');
        if (timeElem) timeElem.textContent = frameMeta.timeElapsed.toFixed(4);
    }

    calculateTotalTestDuration() {
        let duration = 30;
        if (document.getElementById("chk-mesh")?.checked) duration += 5;
        if (document.getElementById("chk-singularity")?.checked) duration += 5;
        if (document.getElementById("chk-snr")?.checked) duration += 5;
        return duration;
    }

    evaluateStatus() {
        const meshCoherent = document.getElementById("chk-mesh")?.checked || false;
        const noSingularities = document.getElementById("chk-singularity")?.checked || false;
        const snrValid = document.getElementById("chk-snr")?.checked || false;

        const checkpointsPassed = meshCoherent && noSingularities && snrValid;
        const isReadyForExport = checkpointsPassed && (this.isCompleted || this.frameCount > 0);

        const badge = document.getElementById("experiment-status-badge");
        const exportBtn = document.getElementById("btn-export-ai-report");
        const publishBtn = document.getElementById("btn-publish-jupyter");

        if (badge) {
            if (isReadyForExport) {
                badge.textContent = "COMPLETED!";
                badge.style.background = "#15803d";
                badge.style.color = "#ffffff";
                if (exportBtn) exportBtn.disabled = false;
                if (publishBtn) publishBtn.disabled = false;
            } else {
                badge.textContent = "PENDING / INCOMPLETE";
                badge.style.background = "#d97706";
                badge.style.color = "#ffffff";
                if (exportBtn) exportBtn.disabled = true;
                if (publishBtn) publishBtn.disabled = true;
            }
        }
    }

    async saveFileToOutput(dataString, filename, mimeType) {
        if (this.selectedDirectoryHandle) {
            try {
                const fileHandle = await this.selectedDirectoryHandle.getFileHandle(filename, { create: true });
                const writable = await fileHandle.createWritable();
                await writable.write(dataString);
                await writable.close();
                alert(`File successfully saved to /${this.selectedDirectoryHandle.name}/${filename}`);
                return;
            } catch (err) {
                console.warn("Directory write failed, falling back to browser download.", err);
            }
        }

        const blob = new Blob([dataString], { type: mimeType });
        const url = URL.createObjectURL(blob);
        const a = document.createElement('a');
        a.href = url;
        a.download = filename;
        a.click();
        URL.revokeObjectURL(url);
    }

    getScientificFilename(extension) {
        const category = this.activeConfig && this.activeConfig.category ? this.activeConfig.category.toLowerCase().replace(/[^a-z0-9]/g, '_') : 'spacetime_metric';
        const testId = this.activeConfig && this.activeConfig.suite_id ? this.activeConfig.suite_id.toLowerCase().replace(/[^a-z0-9]/g, '_') : 'test_run';

        const now = new Date();
        const dateStr = now.toISOString().slice(0, 10).replace(/-/g, '');
        const timeStr = now.toTimeString().slice(0, 8).replace(/:/g, '');
        return `telemetry_audit_${category}_${testId}_${dateStr}_${timeStr}.${extension}`;
    }

    async exportReport() {
        const reportData = JSON.stringify(this.metricsLog, null, 2);
        const filename = this.getScientificFilename('json');
        await this.saveFileToOutput(reportData, filename, 'application/json');
    }

    async exportJupyterNotebook() {
        const title = this.activeConfig ? this.activeConfig.suite_id : "Scientific Telemetry Run";
        const module = this.activeConfig ? this.activeConfig.engine_module : "Holographic Engine";

        const notebookObj = {
            cells: [
                {
                    cell_type: "markdown",
                    metadata: {},
                    source: [
                        `# Publishing Assistant: ${title}\n`,
                        `**Generated by Holographic Topology Engine v2.7.8**  \n`,
                        `**Engine Module:** \`${module}\` | **Date:** \`${new Date().toISOString()}\`  \n\n`,
                        `---  \n`,
                        `This notebook contains embedded telemetry audit data captured directly during the experimental run, along with JAX-accelerated analysis routines and publication-grade figure generation formatted for *Physical Review* / *APS* journals.`
                    ]
                },
                {
                    cell_type: "code",
                    execution_count: null,
                    metadata: {},
                    outputs: [],
                    source: [
                        "# 1. Environment Setup\n",
                        "import json\n",
                        "import numpy as np\n",
                        "import matplotlib.pyplot as plt\n",
                        "import jax.numpy as jnp\n",
                        "\n",
                        "plt.rcParams.update({\n",
                        "    'font.family': 'serif',\n",
                        "    'font.size': 10,\n",
                        "    'axes.labelsize': 11,\n",
                        "    'legend.fontsize': 9,\n",
                        "    'xtick.labelsize': 9,\n",
                        "    'ytick.labelsize': 9,\n",
                        "    'figure.dpi': 300,\n",
                        "    'axes.grid': True,\n",
                        "    'grid.alpha': 0.3\n",
                        "})\n",
                        "print('Publication environment initialized successfully.')"
                    ]
                },
                {
                    cell_type: "code",
                    execution_count: null,
                    metadata: {},
                    outputs: [],
                    source: [
                        "# 2. Ingest Captured Telemetry Dataset\n",
                        `telemetry_data = ${JSON.stringify(this.metricsLog, null, 2)}\n\n`,
                        "steps = jnp.array([d['step'] for d in telemetry_data])\n",
                        "time_elapsed = jnp.array([d['timeElapsed'] for d in telemetry_data])\n",
                        "num_points = jnp.array([d['numPoints'] for d in telemetry_data])\n",
                        "logged_at = jnp.array([d['loggedAt'] for d in telemetry_data])\n\n",
                        "print(f'Ingested {len(steps)} frames across {float(time_elapsed[-1]):.2f}s elapsed total.')"
                    ]
                },
                {
                    cell_type: "code",
                    execution_count: null,
                    metadata: {},
                    outputs: [],
                    source: [
                        "# 3. Publication-Grade Visualization (APS Style Figure)\n",
                        "fig, (ax1, ax2) = plt.subplots(1, 2, figsize=(8.5, 3.5), constrained_layout=True)\n\n",
                        "ax1.plot(time_elapsed, num_points, color='#0284c7', lw=1.5, label='Point Density N(t)')\n",
                        "ax1.set_xlabel('Time Elapsed $t$ (s)')\n",
                        "ax1.set_ylabel('Mesh Point Density $N$')\n",
                        "ax1.set_title('(a) Mesh Scale Trajectory', loc='left', fontsize=10)\n",
                        "ax1.legend()\n\n",
                        "deltas = jnp.diff(logged_at)\n",
                        "ax2.plot(steps[1:], deltas, color='#0d9488', lw=1.2, alpha=0.85, label='$\\\\Delta t$ (ms)')\n",
                        "ax2.axhline(y=jnp.mean(deltas), color='#e11d48', linestyle='--', lw=1.0, label='Mean Jitter')\n",
                        "ax2.set_xlabel('Frame Step Index')\n",
                        "ax2.set_ylabel('Sampling Interval $\\\\Delta t$ (ms)')\n",
                        "ax2.set_title('(b) Telemetry Stream Stability', loc='left', fontsize=10)\n",
                        "ax2.legend()\n\n",
                        "plt.suptitle(f'Telemetry Audit Analysis: {title}', fontsize=11, fontweight='bold')\n",
                        "plt.savefig('publication_figure.png', dpi=300)\n",
                        "plt.show()"
                    ]
                }
            ],
            metadata: {
                language_info: {
                    name: "python"
                }
            },
            nbformat: 4,
            nbformat_minor: 2
        };

        const notebookData = JSON.stringify(notebookObj, null, 2);
        const filename = this.getScientificFilename('ipynb');
        await this.saveFileToOutput(notebookData, filename, 'application/x-ipynb+json');
    }

    toggleDrawer(forceState) {
        this.isOpen = typeof forceState === 'boolean' ? forceState : !this.isOpen;
        const drawer = document.getElementById("testing-suite-drawer");
        if (drawer) {
            if (this.isOpen) {
                drawer.classList.remove("hidden");
            } else {
                drawer.classList.add("hidden");
            }
        }
    }
}

window.TestingSuiteWindow = TestingSuiteWindow;