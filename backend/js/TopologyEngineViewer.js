/**
 * TopologyEngineViewer.js
 * CH-05: Holographic Topology Engine — 6-Layer Dirac Operator & 6D State Wave Renderer
 * Grounded in main.py canonical frames (projections["CH-05"].state_6d, nodes, edges, observables).
 */

const SYNC_CHANNEL_NAME = 'holographic_sync_channel';
const TELEMETRY_CHANNEL_NAME = 'holographic_telemetry_channel';

const DEFAULT_LAYERS = [
    { name: 'Metric Base', color: '#6366f1', visible: true, operators: ['g_μν', 'x^μ', 'η_μν'] },
    { name: 'Connection', color: '#06b6d4', visible: true, operators: ['∇_μ', 'Γ^λ_μν', '∂_ν'] },
    { name: 'Hamiltonian', color: '#10b981', visible: true, operators: ['H', 'a†', 'a'] },
    { name: 'Entropy', color: '#f59e0b', visible: true, operators: ['δS', '<σ>', 'Δx'] },
    { name: 'Velocity', color: '#3b82f6', visible: true, operators: ['v·∇', '∂_t', 'J_ij'] },
    { name: 'Holographic', color: '#d946ef', visible: true, operators: ['<O>', 'T_μν', 'c'] },
];

function finiteNum(val, fallback = 0) {
    const n = Number(val);
    return Number.isFinite(n) ? n : fallback;
}

function clamp01(val) {
    return Math.max(0, Math.min(1, finiteNum(val, 0)));
}

export class TopologyEngineViewer {
    constructor(container) {
        this.container = container;
        this.ws = null;
        this._wsActive = false;
        this._reconnectTimer = null;
        this._disposed = false;
        this.animFrameId = null;
        this._lastFrameMs = null;
        this._lastTelemetryDomMs = 0;
        this._simPhase = 0;

        this.layerStates = DEFAULT_LAYERS.map((l) => ({ ...l, operators: [...l.operators] }));
        this.operatorType = 'Berry Curvature';

        // Physics modulation parameters
        this.kappa = 0.45;
        this.sigma = 0.25;
        this.velocity = 0.25;
        this.phi = 0.15;
        this._manualOverride = false;

        // 3D gimbal projection angles
        this.rotX = 0.52;
        this.rotY = 0.68;
        this.isDragging = false;
        this.lastMouseX = 0;
        this.lastMouseY = 0;

        // Live 6D model & telemetry state
        this.modelId = 'ring_12_baseline';
        this.step = 0;
        this.seq = 0;
        this.mode = 'live';
        this.units = { length: 'fm', momentum: 'GeV/c', phase: 'rad' };
        this.bounds = { x: [-10, 10], y: [-10, 10], z: [-10, 10] };
        this.state6d = [];
        this.nodes = [];
        this.edges = [];
        this.observables = {
            node_count: 0,
            edge_count: 0,
            mean_degree: 0,
            total_coupling_weight: 0,
            mean_phase_rad: 0,
            phase_coherence_r: 0,
            kinetic_or_momentum_norm: null,
        };

        // Cached DOM refs for smooth loop updates
        this._fcEl = null;
        this._elEl = null;

        // Telemetry log & capture controls
        this.isCapturing = true;
        this.frameCount = 0;
        this.startTime = performance.now();
        this.telemetryBuffer = [];

        this.renderLayout();
        this.canvas = this.container.querySelector('#phaseSpaceCanvas');
        this.ctx = this.canvas ? this.canvas.getContext('2d') : null;
        this._fcEl = this.container.querySelector('#telemetry-frame-count');
        this._elEl = this.container.querySelector('#telemetry-elapsed');

        this.initCanvas();
        this.bindEvents();
        this._bindBroadcasts();
        this.animate();
    }

    renderLayout() {
        let layersHTML = '';
        for (let i = 0; i < this.layerStates.length; i++) {
            const l = this.layerStates[i];
            layersHTML += `
                <div style="display:flex;align-items:center;justify-content:space-between;font-size:9px;color:${l.color};gap:4px;">
                    <span style="white-space:nowrap;overflow:hidden;text-overflow:ellipsis;">L${i + 1}: ${l.name}</span>
                    <div style="display:flex;gap:4px;flex-shrink:0;">
                        <button type="button" class="btn-layer-mute" data-layer="${i}" style="background:#000;border:1px solid ${l.color};color:${l.color};padding:2px 6px;cursor:pointer;font-size:8px;font-family:inherit;">MUTE</button>
                        <button type="button" class="btn-layer-solo" data-layer="${i}" style="background:#000;border:1px solid ${l.color};color:${l.color};padding:2px 6px;cursor:pointer;font-size:8px;font-family:inherit;">SOLO</button>
                    </div>
                </div>
            `;
        }

        this.container.innerHTML = `
            <div class="topology-app-container" style="display:flex;flex-direction:column;height:100%;width:100%;padding:12px;box-sizing:border-box;background:#050808;font-family:'Courier New',Courier,monospace;color:#00ffcc;">
                <div class="matrix-header" style="display:flex;flex-wrap:wrap;align-items:center;justify-content:space-between;gap:8px;margin-bottom:10px;border-bottom:1.5px solid #00ffcc33;padding-bottom:8px;">
                    <div style="font-size:12px;letter-spacing:1.5px;font-weight:bold;">
                        CH-05 // HOLOGRAPHIC TOPOLOGY ENGINE · <span id="ch05-op-label" style="color:#f0abfc;">${this.operatorType.toUpperCase()}</span>
                    </div>
                    <div id="ch05-6d-bar" style="font-size:10px;color:#99f6e4;">
                        model: ring_12_baseline · step 0 · r=0.00 · 6D rms=[0.00, 0.00, 0.00, 0.00, 0.00, 0.00]
                    </div>
                </div>

                <div style="display:flex;flex:1;gap:14px;min-height:0;overflow:hidden;">
                    <div id="preset-creator-panel" style="width:276px;display:flex;flex-direction:column;gap:10px;flex-shrink:0;overflow-y:auto;padding-right:4px;">
                        <div style="background:rgba(0,255,204,0.05);border:1.5px solid #00ffcc33;padding:9px;">
                            <div style="font-size:10px;font-weight:bold;margin-bottom:6px;color:#00ffcc;">// v2.7.8 PRESET & OPERATOR</div>
                            <input type="text" id="preset-id-input" value="custom_operator_01" style="width:100%;background:#000;border:1px solid #00ff33;color:#00ffcc;padding:4px;margin-bottom:6px;box-sizing:border-box;font-family:inherit;font-size:10px;">
                            <select id="operator-type-select" style="width:100%;background:#000;border:1px solid #00ff33;color:#00ffcc;padding:4px;margin-bottom:6px;box-sizing:border-box;font-family:inherit;font-size:10px;">
                                <option value="Berry Curvature">Berry Curvature Tensor</option>
                                <option value="Topological Gauge">Topological Gauge Field</option>
                                <option value="Non-Hermitian Hamiltonian">Non-Hermitian Hamiltonian</option>
                            </select>
                            <button type="button" id="compile-preset-btn" style="width:100%;background:#00ffcc;color:#000;font-weight:bold;border:none;padding:6px;cursor:pointer;font-family:inherit;font-size:10px;">COMPILE & STREAM</button>
                            <div id="compiler-status" style="font-size:9px;margin-top:6px;color:#ff00ff;min-height:12px;"></div>
                        </div>

                        <div style="background:rgba(0,255,204,0.05);border:1.5px solid #00ffcc33;padding:9px;display:flex;flex-direction:column;gap:7px;">
                            <div style="display:flex;justify-content:space-between;font-size:10px;">
                                <span>Layer Coupling (κ):</span><span id="val-kappa">${this.kappa.toFixed(2)}</span>
                            </div>
                            <input type="range" id="slider-kappa" min="0" max="1" step="0.01" value="${this.kappa}" style="width:100%;accent-color:#00ffcc;cursor:pointer;">

                            <div style="display:flex;justify-content:space-between;font-size:10px;">
                                <span>Packet Dispersion (σ):</span><span id="val-sigma">${this.sigma.toFixed(2)}</span>
                            </div>
                            <input type="range" id="slider-sigma" min="0" max="1" step="0.01" value="${this.sigma}" style="width:100%;accent-color:#00ffcc;cursor:pointer;">

                            <div style="display:flex;justify-content:space-between;font-size:10px;">
                                <span>Wave Vel (v):</span><span id="val-velocity">${this.velocity.toFixed(2)}</span>
                            </div>
                            <input type="range" id="slider-velocity" min="0" max="1" step="0.01" value="${this.velocity}" style="width:100%;accent-color:#00ffcc;cursor:pointer;">

                            <div style="display:flex;justify-content:space-between;font-size:10px;">
                                <span>Scalar Phase (φ):</span><span id="val-phi">${this.phi.toFixed(2)}</span>
                            </div>
                            <input type="range" id="slider-phi" min="0" max="1" step="0.01" value="${this.phi}" style="width:100%;accent-color:#00ffcc;cursor:pointer;">

                            <div style="font-size:9px;color:#94a3b8;line-height:1.35;">
                                κ: stratum spacing · σ: corner phase gauge · v: wave rate · φ: 2π phase shift
                            </div>

                            <div style="display:flex;gap:6px;margin-top:2px;">
                                <button type="button" id="btn-sync-telemetry" style="flex:1;background:#00ffcc22;border:1px solid #00ffcc;color:#00ffcc;font-size:9px;padding:4px;cursor:pointer;font-family:inherit;">Sync 6D Metrics</button>
                                <button type="button" id="btn-reset-sliders" style="flex:1;background:transparent;border:1px solid #00ffcc55;color:#00ffcc;font-size:9px;padding:4px;cursor:pointer;font-family:inherit;">Reset</button>
                            </div>
                        </div>

                        <div style="background:rgba(0,255,204,0.05);border:1.5px solid #00ffcc33;padding:9px;display:flex;flex-direction:column;gap:5px;">
                            <div style="font-size:10px;font-weight:bold;margin-bottom:2px;">// 6-LAYER DIRAC STACK</div>
                            ${layersHTML}
                        </div>

                        <div style="background:rgba(0,255,204,0.05);border:1.5px solid #00ffcc33;padding:9px;display:flex;flex-direction:column;gap:5px;font-size:9px;">
                            <div style="display:flex;justify-content:space-between;">
                                <span>Status:</span><span id="telemetry-status-badge" style="color:#34d399;font-weight:bold;">CAPTURING</span>
                            </div>
                            <div>Frames: <span id="telemetry-frame-count">000000</span></div>
                            <div>Elapsed: <span id="telemetry-elapsed">0.000s</span></div>
                            <div id="ch05-axes-detail" style="color:#94a3b8;line-height:1.35;margin-top:2px;">
                                Spatial: x, y, z (fm) · Conjugate: px, py, pz/φ (GeV/c, rad)
                            </div>
                            <button type="button" id="btn-toggle-capture" style="background:#00ffcc33;border:1px solid #00ffcc;color:#00ffcc;padding:4px;cursor:pointer;font-weight:bold;margin-top:2px;font-family:inherit;"><span id="capture-btn-text">Pause Acquisition</span></button>
                            <div style="display:flex;gap:6px;margin-top:2px;">
                                <button type="button" id="btn-export-json" style="flex:1;background:#000;border:1px solid #00ffcc;color:#00ffcc;padding:4px;cursor:pointer;font-family:inherit;">Export JSON</button>
                                <button type="button" id="btn-export-jupyter" style="flex:1;background:#000;border:1px solid #00ffcc;color:#00ffcc;padding:4px;cursor:pointer;font-family:inherit;">Export .ipynb</button>
                            </div>
                        </div>
                    </div>

                    <div id="topologyContainerInner" style="flex:1;position:relative;min-width:0;min-height:0;background:#000;border:1.5px solid #00ffcc33;overflow:hidden;">
                        <canvas id="phaseSpaceCanvas" style="width:100%;height:100%;display:block;cursor:grab;"></canvas>
                    </div>
                </div>
            </div>
        `;
    }

    initCanvas() {
        this.resize();
        this._onResize = () => this.resize();
        window.addEventListener('resize', this._onResize);
    }

    resize() {
        if (!this.container || !this.canvas) return;
        const wrap = this.container.querySelector('#topologyContainerInner') || this.container;
        const rect = wrap.getBoundingClientRect();
        this.width = Math.max(1, Math.floor(rect.width || this.container.clientWidth || 640));
        this.height = Math.max(1, Math.floor(rect.height || this.container.clientHeight || 420));
        const dpr = Math.min(window.devicePixelRatio || 1, 2);
        this.canvas.width = Math.floor(this.width * dpr);
        this.canvas.height = Math.floor(this.height * dpr);
        if (this.ctx) {
            this.ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
        }
    }

    _setSliderValues(k, s, v, p) {
        this.kappa = clamp01(k);
        this.sigma = clamp01(s);
        this.velocity = clamp01(v);
        this.phi = clamp01(p);

        const pairs = [
            ['slider-kappa', 'val-kappa', this.kappa],
            ['slider-sigma', 'val-sigma', this.sigma],
            ['slider-velocity', 'val-velocity', this.velocity],
            ['slider-phi', 'val-phi', this.phi],
        ];
        for (const [sliderId, valId, num] of pairs) {
            const sEl = this.container.querySelector(`#${sliderId}`);
            const vEl = this.container.querySelector(`#${valId}`);
            if (sEl) sEl.value = num.toFixed(2);
            if (vEl) vEl.textContent = num.toFixed(2);
        }
    }

    _deriveParamsFromTelemetry() {
        if (this._manualOverride) return;
        const obs = this.observables || {};
        const nNodes = Math.max(1, this.state6d.length || obs.node_count || 1);

        const couplingNorm = clamp01((finiteNum(obs.total_coupling_weight, 0) / nNodes) / 2.0);
        const dispersionNorm = clamp01(1.0 - finiteNum(obs.phase_coherence_r, 0));
        const momNorm = finiteNum(obs.kinetic_or_momentum_norm, NaN);
        const velNorm = Number.isFinite(momNorm)
            ? clamp01(momNorm / Math.max(1.0, Math.sqrt(nNodes) * 1.5))
            : 0.25;

        const tau = Math.PI * 2;
        const wrappedPhase = (((finiteNum(obs.mean_phase_rad, 0) % tau) + tau) % tau) / tau;

        this._setSliderValues(
            couplingNorm > 0 ? couplingNorm : 0.45,
            dispersionNorm > 0 ? dispersionNorm : 0.25,
            velNorm > 0 ? velNorm : 0.25,
            wrappedPhase
        );
    }

    bindEvents() {
        const opSelect = this.container.querySelector('#operator-type-select');
        const opLabel = this.container.querySelector('#ch05-op-label');
        opSelect?.addEventListener('change', (e) => {
            this.operatorType = String(e.target.value || 'Berry Curvature');
            if (opLabel) opLabel.textContent = this.operatorType.toUpperCase();
        });

        const compileBtn = this.container.querySelector('#compile-preset-btn');
        const statusDiv = this.container.querySelector('#compiler-status');
        compileBtn?.addEventListener('click', async () => {
            const presetId = String(this.container.querySelector('#preset-id-input')?.value || 'custom_operator_01').trim();
            const operatorType = String(this.container.querySelector('#operator-type-select')?.value || this.operatorType);
            this.operatorType = operatorType;
            if (opLabel) opLabel.textContent = operatorType.toUpperCase();
            if (statusDiv) {
                statusDiv.style.color = '#ff00ff';
                statusDiv.textContent = 'Applying operator & model metadata...';
            }

            try {
                const res = await fetch('/api/v2.7.8/presets/compile', {
                    method: 'POST',
                    headers: { 'Content-Type': 'application/json' },
                    body: JSON.stringify({
                        preset_id: presetId,
                        operator_type: operatorType,
                        parameters: { kappa: this.kappa, sigma: this.sigma, velocity: this.velocity, phi: this.phi },
                    }),
                });
                if (res.ok) {
                    if (statusDiv) {
                        statusDiv.style.color = '#00ffcc';
                        statusDiv.textContent = `Compiled ${presetId} (${operatorType})`;
                    }
                    return;
                }
            } catch (_) {
                // Fall back to canonical model update if v2.7.8 endpoint isn't present
            }

            try {
                const fallbackRes = await fetch('/api/telemetry/model', {
                    method: 'POST',
                    headers: { 'Content-Type': 'application/json' },
                    body: JSON.stringify({
                        replace_graph: false,
                        extensions: {
                            ch05_preset_id: presetId,
                            ch05_operator_type: operatorType,
                        },
                    }),
                });
                if (fallbackRes.ok && statusDiv) {
                    statusDiv.style.color = '#00ffcc';
                    statusDiv.textContent = `Active operator: ${operatorType} (synced to main.py)`;
                } else if (statusDiv) {
                    statusDiv.style.color = '#ffaa00';
                    statusDiv.textContent = `Operator set to ${operatorType} (local view)`;
                }
            } catch (_) {
                if (statusDiv) {
                    statusDiv.style.color = '#ffaa00';
                    statusDiv.textContent = `Operator set to ${operatorType} (offline/local)`;
                }
            }
        });

        const bindSlider = (id, valId, setter) => {
            const el = this.container.querySelector(`#${id}`);
            const valEl = this.container.querySelector(`#${valId}`);
            el?.addEventListener('input', (e) => {
                this._manualOverride = true;
                const next = clamp01(parseFloat(e.target.value));
                setter(next);
                if (valEl) valEl.textContent = next.toFixed(2);
            });
        };

        bindSlider('slider-kappa', 'val-kappa', (v) => { this.kappa = v; });
        bindSlider('slider-sigma', 'val-sigma', (v) => { this.sigma = v; });
        bindSlider('slider-velocity', 'val-velocity', (v) => { this.velocity = v; });
        bindSlider('slider-phi', 'val-phi', (v) => { this.phi = v; });

        this.container.querySelector('#btn-sync-telemetry')?.addEventListener('click', () => {
            this._manualOverride = false;
            this._deriveParamsFromTelemetry();
        });

        this.container.querySelector('#btn-reset-sliders')?.addEventListener('click', () => {
            this._manualOverride = false;
            this._setSliderValues(0.45, 0.25, 0.25, 0.15);
        });

        if (this.canvas) {
            this.canvas.addEventListener('mousedown', (e) => {
                this.isDragging = true;
                this.lastMouseX = e.clientX;
                this.lastMouseY = e.clientY;
                this.canvas.style.cursor = 'grabbing';
            });

            this._onMouseMove = (e) => {
                if (!this.isDragging) return;
                const dx = e.clientX - this.lastMouseX;
                const dy = e.clientY - this.lastMouseY;
                this.rotY += dx * 0.008;
                this.rotX -= dy * 0.008;
                this.lastMouseX = e.clientX;
                this.lastMouseY = e.clientY;
            };
            window.addEventListener('mousemove', this._onMouseMove);

            this._onMouseUp = () => {
                if (!this.isDragging) return;
                this.isDragging = false;
                if (this.canvas) this.canvas.style.cursor = 'grab';
            };
            window.addEventListener('mouseup', this._onMouseUp);
        }

        this.container.querySelectorAll('.btn-layer-mute').forEach((btn) => {
            btn.addEventListener('click', (e) => {
                const idx = parseInt(e.currentTarget.getAttribute('data-layer'), 10);
                if (!Number.isInteger(idx) || !this.layerStates[idx]) return;
                this.layerStates[idx].visible = !this.layerStates[idx].visible;
                e.currentTarget.style.opacity = this.layerStates[idx].visible ? '1' : '0.45';
            });
        });

        this.container.querySelectorAll('.btn-layer-solo').forEach((btn) => {
            btn.addEventListener('click', (e) => {
                const idx = parseInt(e.currentTarget.getAttribute('data-layer'), 10);
                if (!Number.isInteger(idx) || !this.layerStates[idx]) return;
                const isAlreadySolo =
                    this.layerStates[idx].visible &&
                    this.layerStates.every((l, i) => (i === idx ? l.visible : !l.visible));
                this.layerStates.forEach((l, i) => {
                    l.visible = isAlreadySolo ? true : i === idx;
                });
                this.container.querySelectorAll('.btn-layer-mute').forEach((mBtn, i) => {
                    mBtn.style.opacity = this.layerStates[i]?.visible ? '1' : '0.45';
                });
            });
        });

        this.container.querySelector('#btn-toggle-capture')?.addEventListener('click', () => {
            this.isCapturing = !this.isCapturing;
            const btnText = this.container.querySelector('#capture-btn-text');
            const badge = this.container.querySelector('#telemetry-status-badge');
            if (btnText) {
                btnText.textContent = this.isCapturing ? 'Pause Acquisition' : 'Resume Acquisition';
            }
            if (badge) {
                badge.textContent = this.isCapturing ? 'CAPTURING' : 'PAUSED';
                badge.style.color = this.isCapturing ? '#34d399' : '#fbbf24';
            }
        });

        this.container.querySelector('#btn-export-json')?.addEventListener('click', () => this.exportJSON());
        this.container.querySelector('#btn-export-jupyter')?.addEventListener('click', () => this.exportJupyter());
    }

    _bindBroadcasts() {
        const handleBroadcast = (event) => {
            if (this._wsActive) return;
            const msg = event?.data;
            if (!msg || typeof msg !== 'object') return;
            if (msg.frame) {
                this.ingestFrame(msg.frame);
            } else if (msg.type === 'hud_update' && Array.isArray(msg.nodes)) {
                this.ingestNodes(msg.nodes, msg.edges || this.edges);
            }
        };

        try {
            this._syncChannel = new BroadcastChannel(SYNC_CHANNEL_NAME);
            this._syncChannel.onmessage = handleBroadcast;
        } catch (_) {
            this._syncChannel = null;
        }
        try {
            this._telChannel = new BroadcastChannel(TELEMETRY_CHANNEL_NAME);
            this._telChannel.onmessage = handleBroadcast;
        } catch (_) {
            this._telChannel = null;
        }
    }

    ingestFrame(frame) {
        if (!frame || typeof frame !== 'object') return;
        const proj = frame.projections?.['CH-05'] || frame.projection || frame;

        this.modelId = frame.model_id || this.modelId;
        this.step = finiteNum(proj.step ?? frame.step, this.step);
        this.seq = finiteNum(proj.seq ?? frame.seq, this.seq);
        this.mode = frame.mode || this.mode;

        if (frame.units && typeof frame.units === 'object') {
            this.units = { ...this.units, ...frame.units };
        }
        if (frame.domain_bounds && typeof frame.domain_bounds === 'object') {
            this.bounds = {
                x: Array.isArray(frame.domain_bounds.x) ? frame.domain_bounds.x : this.bounds.x,
                y: Array.isArray(frame.domain_bounds.y) ? frame.domain_bounds.y : this.bounds.y,
                z: Array.isArray(frame.domain_bounds.z) ? frame.domain_bounds.z : this.bounds.z,
            };
        }
        if (frame.observables && typeof frame.observables === 'object') {
            this.observables = { ...this.observables, ...frame.observables };
        }

        if (Array.isArray(proj.state_6d)) {
            const seen = new Set();
            this.state6d = [];
            for (const n of rawNodes) {
                const pos = Array.isArray(n?.position) ? n.position : [n?.x, n?.y, n?.z];
                const mom = Array.isArray(n?.momentum) ? n.momentum : [0, 0, finiteNum(n?.phase)];
                const clean = [
                    finiteNum(pos?.[0]),
                    finiteNum(pos?.[1]),
                    finiteNum(pos?.[2]),
                    finiteNum(mom?.[0]),
                    finiteNum(mom?.[1]),
                    finiteNum(mom?.[2]),
                ];
                const key = clean.map((v) => v.toFixed(4)).join('|');
                if (!seen.has(key)) {
                    seen.add(key);
                    this.state6d.push(clean);
                }
            }
        }

        const ch02Nodes = frame.projections?.['CH-02']?.nodes;
        const ch02Edges = frame.projections?.['CH-02']?.edges;
        if (Array.isArray(ch02Nodes)) {
            this.nodes = ch02Nodes;
        }
        if (Array.isArray(ch02Edges)) {
            this.edges = ch02Edges;
        }

        if (!Array.isArray(proj.state_6d) && Array.isArray(this.nodes) && this.nodes.length > 0) {
            this.state6d = this.nodes.map((n) => {
                const pos = Array.isArray(n?.position) ? n.position : [n?.x, n?.y, n?.z];
                const mom = Array.isArray(n?.momentum) ? n.momentum : [0, 0, finiteNum(n?.phase)];
                return [
                    finiteNum(pos?.[0]),
                    finiteNum(pos?.[1]),
                    finiteNum(pos?.[2]),
                    finiteNum(mom?.[0]),
                    finiteNum(mom?.[1]),
                    finiteNum(mom?.[2]),
                ];
            });
        }

        this._deriveParamsFromTelemetry();
        this._update6dReadout();
    }

    ingestNodes(rawNodes, edges = []) {
        if (!Array.isArray(rawNodes)) return;
        this.nodes = rawNodes;
        this.edges = Array.isArray(edges) ? edges : this.edges;
        this.state6d = rawNodes.map((n) => {
            const pos = Array.isArray(n?.position) ? n.position : [n?.x, n?.y, n?.z];
            const mom = Array.isArray(n?.momentum) ? n.momentum : [0, 0, finiteNum(n?.phase)];
            return [
                finiteNum(pos?.[0]),
                finiteNum(pos?.[1]),
                finiteNum(pos?.[2]),
                finiteNum(mom?.[0]),
                finiteNum(mom?.[1]),
                finiteNum(mom?.[2]),
            ];
        });
        this._update6dReadout();
    }

    _computeRms6d() {
        const n = this.state6d.length;
        if (!n) return [0, 0, 0, 0, 0, 0];
        const sumSq = [0, 0, 0, 0, 0, 0];
        for (let r = 0; r < n; r++) {
            for (let c = 0; c < 6; c++) {
                const v = finiteNum(this.state6d[r][c]);
                sumSq[c] += v * v;
            }
        }
        return sumSq.map((s) => Math.sqrt(s / n));
    }

    _update6dReadout() {
        const bar = this.container.querySelector('#ch05-6d-bar');
        const rVal = finiteNum(this.observables?.phase_coherence_r, 0).toFixed(2);
        const rms = this._computeRms6d();
        const n0 = this.state6d[0] || [0, 0, 0, 0, 0, 0];

        if (bar) {
            bar.textContent =
                `model: ${this.modelId} · step ${this.step} · N=${this.state6d.length} · r=${rVal} · ` +
                `6D rms=[${rms.map((v) => v.toFixed(2)).join(', ')}] · n0=[${n0.map((v) => v.toFixed(2)).join(', ')}]`;
        }
    }

    updateMeshBuffer(floatData) {
        if (!(floatData instanceof Float32Array) || floatData.length === 0) return;
        this.latestMeshFrame = floatData;
        if (floatData.length % 6 === 0) {
            const rows = [];
            for (let i = 0; i < floatData.length; i += 6) {
                rows.push([
                    finiteNum(floatData[i]),
                    finiteNum(floatData[i + 1]),
                    finiteNum(floatData[i + 2]),
                    finiteNum(floatData[i + 3]),
                    finiteNum(floatData[i + 4]),
                    finiteNum(floatData[i + 5]),
                ]);
            }
            this.state6d = rows;
            this._update6dReadout();
        }
    }

    _project3D(x, y, z, cosY, sinY, cosX, sinX, centerX, centerY) {
        const x1 = x * cosY + z * sinY;
        const y1 = y;
        const z1 = -x * sinY + z * cosY;
        const y2 = y1 * cosX - z1 * sinX;
        return {
            px: centerX + x1,
            py: centerY + y2,
            depth: z1,
        };
    }

    renderPhaseSpace(nowMs) {
        if (!this.ctx || !this.width || !this.height) return;
        this.ctx.clearRect(0, 0, this.width, this.height);

        const rawDt = this._lastFrameMs === null ? 16.67 : nowMs - this._lastFrameMs;
        this._lastFrameMs = nowMs;
        const dtMs = Math.max(0, Math.min(40, rawDt));

        // Continuous phase progression without step-jump resets
        const rate = 0.0002 + this.velocity * 0.0018;
        this._simPhase = (this._simPhase + dtMs * rate) % (Math.PI * 200);

        const spanX = Math.max(140, (this.width - 56) * 0.44);
        const spanY = Math.max(130, (this.height - 56) * 0.38);
        const centerX = this.width * 0.5;
        const centerY = this.height * 0.5;

        const cosY = Math.cos(this.rotY);
        const sinY = Math.sin(this.rotY);
        const cosX = Math.cos(this.rotX);
        const sinX = Math.sin(this.rotX);

        const spanBX = Math.max(1e-3, (this.bounds.x[1] - this.bounds.x[0]) * 0.5);
        const midBX = (this.bounds.x[0] + this.bounds.x[1]) * 0.5;
        const spanBY = Math.max(1e-3, (this.bounds.y[1] - this.bounds.y[0]) * 0.5);
        const midBY = (this.bounds.y[0] + this.bounds.y[1]) * 0.5;
        const spanBZ = Math.max(1e-3, (this.bounds.z[1] - this.bounds.z[0]) * 0.5);
        const midBZ = (this.bounds.z[0] + this.bounds.z[1]) * 0.5;

        const scalarPhaseRad = this.phi * Math.PI * 2;
        const stratumSpacing = 18 + this.kappa * 76;
        const dispersionRadius = 8 + this.sigma * 24;

        const rows = this.state6d.length > 0 ? this.state6d : [[0, 0, 0, 0, 0, 0]];
        const activeLayers = this.layerStates
            .map((layer, idx) => ({ layer, idx }))
            .filter(({ layer }) => layer.visible);

        const fieldCols = 14;
        const fieldRows = 10;

        this.ctx.font = '9px "Courier New", monospace';
        this.ctx.textAlign = 'center';
        this.ctx.textBaseline = 'middle';

        for (const { layer, idx: layerIdx } of activeLayers) {
            const zStratum = (layerIdx - 2.5) * stratumSpacing;
            const layerPhase = this._simPhase + scalarPhaseRad + layerIdx * 0.35;

            // Stratum pane frame (c0..c3)
            this.ctx.strokeStyle = layer.color;
            this.ctx.lineWidth = 1;
            this.ctx.globalAlpha = 0.24;
            const corners = [
                this._project3D(-spanX * 0.75, -spanY * 0.75, zStratum, cosY, sinY, cosX, sinX, centerX, centerY),
                this._project3D(spanX * 0.75, -spanY * 0.75, zStratum, cosY, sinY, cosX, sinX, centerX, centerY),
                this._project3D(spanX * 0.75, spanY * 0.75, zStratum, cosY, sinY, cosX, sinX, centerX, centerY),
                this._project3D(-spanX * 0.75, spanY * 0.75, zStratum, cosY, sinY, cosX, sinX, centerX, centerY),
            ];
            this.ctx.beginPath();
            this.ctx.moveTo(corners[0].px, corners[0].py);
            this.ctx.lineTo(corners[1].px, corners[1].py);
            this.ctx.lineTo(corners[2].px, corners[2].py);
            this.ctx.lineTo(corners[3].px, corners[3].py);
            this.ctx.closePath();
            this.ctx.stroke();

            // Pick the screen-space top-left-most corner of this pane
            let topLeftCorner = corners[0];
            for (let c = 1; c < corners.length; c++) {
                if (corners[c].py + corners[c].px * 0.25 < topLeftCorner.py + topLeftCorner.px * 0.25) {
                    topLeftCorner = corners[c];
                }
            }

            // Coupled corner ruler guide: circle + center dot + rotating radius spoke & tip dot
            const cornerX = topLeftCorner.px + dispersionRadius + 6;
            const cornerY = topLeftCorner.py + dispersionRadius + 6;
            const tipX = cornerX + Math.cos(layerPhase) * dispersionRadius;
            const tipY = cornerY + Math.sin(layerPhase) * dispersionRadius;

            this.ctx.strokeStyle = layer.color;
            this.ctx.fillStyle = layer.color;
            this.ctx.globalAlpha = 0.62;
            this.ctx.beginPath();
            this.ctx.arc(cornerX, cornerY, dispersionRadius, 0, Math.PI * 2);
            this.ctx.stroke();

            this.ctx.beginPath();
            this.ctx.moveTo(cornerX, cornerY);
            this.ctx.lineTo(tipX, tipY);
            this.ctx.stroke();

            // Center dot locked at circle center
            this.ctx.globalAlpha = 0.95;
            this.ctx.beginPath();
            this.ctx.arc(cornerX, cornerY, 2.2, 0, Math.PI * 2);
            this.ctx.fill();

            // Tip dot locked to rotating radius end
            this.ctx.beginPath();
            this.ctx.arc(tipX, tipY, 2.6, 0, Math.PI * 2);
            this.ctx.fill();

            // Fuller interior wave/operator lattice across each active pane
            this.ctx.fillStyle = layer.color;
            for (let fi = 0; fi < fieldCols; fi++) {
                const fu = fieldCols > 1 ? (fi / (fieldCols - 1)) * 2 - 1 : 0;
                for (let fj = 0; fj < fieldRows; fj++) {
                    const fv = fieldRows > 1 ? (fj / (fieldRows - 1)) * 2 - 1 : 0;
                    const sampleRow = rows[(fi * fieldRows + fj) % rows.length];
                    const radialDist = Math.hypot(fu, fv);
                    const ripple = Math.sin(
                        radialDist * (4.0 + this.kappa * 2.5) -
                        layerPhase +
                        (finiteNum(sampleRow[3]) + finiteNum(sampleRow[4])) * 0.25
                    );
                    const fx = fu * spanX * 0.68 + Math.cos(layerPhase + fu * 2) * (this.sigma * 5);
                    const fy = fv * spanY * 0.68 + Math.sin(layerPhase + fv * 2) * (this.sigma * 5);
                    const fz = zStratum + ripple * (3.0 + this.kappa * 5.5);
                    const fpt = this._project3D(fx, fy, fz, cosY, sinY, cosX, sinX, centerX, centerY);
                    const fGlyph = layer.operators[(fi + fj + layerIdx) % layer.operators.length];
                    this.ctx.globalAlpha = 0.34 + 0.42 * (0.5 + 0.5 * ripple);
                    this.ctx.fillText(fGlyph, fpt.px, fpt.py);
                }
            }

            // True 6D state points [x, y, z, px, py, pz/phi]
            this.ctx.font = '10px "Courier New", monospace';
            const row = rows[layerIdx % rows.length] || [0, 0, 0, 0, 0, 0];
            const pxMom = finiteNum(row[3]);
            const pyMom = finiteNum(row[4]);
            const pzPhase = finiteNum(row[5]);

            if (Math.abs(pxMom) > 1e-4 || Math.abs(pyMom) > 1e-4) {
                this.ctx.strokeStyle = '#ffaa00';
                this.ctx.globalAlpha = 0.85;
                this.ctx.beginPath();
                this.ctx.moveTo(cornerX, cornerY);
                this.ctx.lineTo(cornerX + pxMom * 16, cornerY - pyMom * 16);
                this.ctx.stroke();
            }

            this.ctx.fillStyle = layer.color;
            this.ctx.globalAlpha = 1.0;
            this.ctx.beginPath();
            this.ctx.arc(cornerX, cornerY, 3.6, 0, Math.PI * 2);
            this.ctx.fill();

            const opGlyph = layer.operators[(layerIdx + Math.floor(Math.abs(pzPhase))) % layer.operators.length];
            this.ctx.fillText(opGlyph, cornerX, cornerY - 10);
            this.ctx.font = '9px "Courier New", monospace';
        }

        this.ctx.globalAlpha = 1.0;
    }

    animate() {
        const tick = (nowMs) => {
            if (this._disposed) return;
            this.animFrameId = requestAnimationFrame(tick);

            const elapsedSec = (nowMs - this.startTime) / 1000;
            if (this.isCapturing) {
                this.frameCount++;
                if (nowMs - this._lastTelemetryDomMs >= 80) {
                    this._lastTelemetryDomMs = nowMs;
                    if (this._fcEl) this._fcEl.textContent = String(this.frameCount).padStart(6, '0');
                    if (this._elEl) this._elEl.textContent = `${elapsedSec.toFixed(3)}s`;
                }

                if (this.telemetryBuffer.length >= 2048) {
                    this.telemetryBuffer.shift();
                }
                this.telemetryBuffer.push({
                    frame: this.frameCount,
                    step: this.step,
                    model_id: this.modelId,
                    operator_type: this.operatorType,
                    elapsed: elapsedSec,
                    kappa: this.kappa,
                    sigma: this.sigma,
                    velocity: this.velocity,
                    phi: this.phi,
                });
            }

            this.renderPhaseSpace(nowMs);
        };

        this.animFrameId = requestAnimationFrame(tick);
    }

    exportJSON() {
        const payload = {
            model_id: this.modelId,
            operator_type: this.operatorType,
            step: this.step,
            state_6d_shape: [this.state6d.length, 6],
            samples: this.telemetryBuffer,
        };
        const blob = new Blob([JSON.stringify(payload, null, 2)], { type: 'application/json' });
        const url = URL.createObjectURL(blob);
        const a = document.createElement('a');
        a.href = url;
        a.download = `ch05_topology6d_telemetry_${new Date().toISOString().slice(0, 10)}.json`;
        a.click();
        setTimeout(() => URL.revokeObjectURL(url), 1000);
    }

    exportJupyter() {
        const notebookObj = {
            cells: [
                {
                    cell_type: 'markdown',
                    metadata: {},
                    source: [
                        '# CH-05 Holographic Topology Engine: 6D Dirac Wave Telemetry\n',
                        `**Model ID:** \`${this.modelId}\` · **Operator:** \`${this.operatorType}\` · **Step:** \`${this.step}\` · **6D Tensor Shape:** \`[${this.state6d.length}, 6]\`\n`,
                    ],
                },
                {
                    cell_type: 'code',
                    execution_count: null,
                    metadata: {},
                    outputs: [],
                    source: [
                        `telemetry = ${JSON.stringify(this.telemetryBuffer.slice(-150), null, 2)}\n`,
                        `state_6d = ${JSON.stringify(this.state6d, null, 2)}\n`,
                        'print("Frames:", len(telemetry), "6D rows:", len(state_6d))\n',
                    ],
                },
            ],
            metadata: { language_info: { name: 'python' } },
            nbformat: 4,
            nbformat_minor: 2,
        };
        const blob = new Blob([JSON.stringify(notebookObj, null, 2)], { type: 'application/json' });
        const url = URL.createObjectURL(blob);
        const a = document.createElement('a');
        a.href = url;
        a.download = `ch05_topology6d_analysis_${new Date().toISOString().slice(0, 10)}.ipynb`;
        a.click();
        setTimeout(() => URL.revokeObjectURL(url), 1000);
    }

    connect(url = '/ws/topology6d') {
        if (this._disposed) return;
        if (this._reconnectTimer) {
            clearTimeout(this._reconnectTimer);
            this._reconnectTimer = null;
        }
        if (this.ws) {
            this.ws.onclose = null;
            this.ws.close();
            this.ws = null;
        }

        const protocol = window.location.protocol === 'https:' ? 'wss:' : 'ws:';
        const wsUrl = url.startsWith('ws') ? url : `${protocol}//${window.location.host}${url}`;

        this.ws = new WebSocket(wsUrl);
        this.ws.binaryType = 'arraybuffer';

        this.ws.onopen = () => {
            this._wsActive = true;
        };

        this.ws.onmessage = (event) => {
            this._wsActive = true;
            if (typeof event.data === 'string') {
                try {
                    this.ingestFrame(JSON.parse(event.data));
                } catch (_) {
                    // Ignore malformed frame
                }
            } else if (event.data instanceof ArrayBuffer) {
                this.updateMeshBuffer(new Float32Array(event.data));
            }
        };

        this.ws.onclose = () => {
            this._wsActive = false;
            if (this._disposed) return;
            this._reconnectTimer = setTimeout(() => this.connect(url), 2500);
        };

        this.ws.onerror = () => {
            this._wsActive = false;
        };
    }

    destroy() {
        this._disposed = true;
        if (this.animFrameId) cancelAnimationFrame(this.animFrameId);
        if (this._reconnectTimer) clearTimeout(this._reconnectTimer);
        if (this._onResize) window.removeEventListener('resize', this._onResize);
        if (this._onMouseMove) window.removeEventListener('mousemove', this._onMouseMove);
        if (this._onMouseUp) window.removeEventListener('mouseup', this._onMouseUp);
        this._syncChannel?.close();
        this._telChannel?.close();
        if (this.ws) {
            this.ws.onclose = null;
            this.ws.close();
        }
    }
}

if (typeof window !== 'undefined') {
    window.TopologyEngineViewer = TopologyEngineViewer;
}