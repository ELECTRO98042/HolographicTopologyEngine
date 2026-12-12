/**
 * CH-01: High-Performance Mixed-Signal Real-Time Oscilloscope Viewer
 * Ultra-High Analog Bandwidth (100+ GHz) & Sampling Rate (200+ GS/s) Engine
 * Holographic HUD Telemetry Suite v2.7.3
 */

function classifyProvenanceStatus(rawProv, { derived = false } = {}) {
    if (derived) {
        return { status: 'DERIVED', tier: 'derived' };
    }
    const rawStr = typeof rawProv === 'string'
        ? rawProv
        : (typeof rawProv?.status === 'string' ? rawProv.status : '');
    const norm = rawStr.trim().toLowerCase().replace(/\s+/g, '_');

    if (!norm || norm === 'unpopulated') {
        return { status: 'UNPOPULATED', tier: 'unpopulated' };
    }
    if (norm === 'no_data') {
        return { status: 'NO DATA', tier: 'unpopulated' };
    }
    if (norm === 'exact') {
        return { status: 'EXACT', tier: 'exact' };
    }
    if (norm === 'derived') {
        return { status: 'DERIVED', tier: 'derived' };
    }
    if (norm === 'reduced_order' || norm === 'approximate' || norm === 'approx') {
        return { status: 'REDUCED_ORDER', tier: 'reduced_order' };
    }
    if (norm === 'visual_only' || norm === 'visual_amplitude' || norm === 'visual' || norm === 'heuristic') {
        return { status: norm.toUpperCase(), tier: 'visual' };
    }
    return { status: norm.toUpperCase(), tier: 'unpopulated' };
}

export class OscilloscopeViewer {
    constructor(containerId, options = {}) {
        this.container = typeof containerId === 'string' ? document.getElementById(containerId) : containerId;
        if (!this.container) {
            console.error(`[CH-01] Container '${containerId}' not found.`);
            return;
        }

        // Instrument State Settings
        this.state = {
            ch1Enabled: true,
            ch2Enabled: true,
            ch3Enabled: true,
            ch4Enabled: true,
            digitalEnabled: true,
            ch1VoltsPerDiv: 0.5,
            ch2VoltsPerDiv: 0.5,
            ch3VoltsPerDiv: 0.5,
            ch4VoltsPerDiv: 0.5,
            ch1Offset: 0.0,
            ch2Offset: -1.0,
            ch3Offset: 1.0,
            ch4Offset: -2.0,
            timePerDiv: 1.0,
            triggerLevel: 0.0,
            triggerMode: 'auto',
            sampleRateGS: 200,
            bandwidthGHz: 100,
            persistence: 0.85,
            fftMode: false,
            protocolDecode: true,
            jitterVis: true,
            gridDivsX: 10,
            gridDivsY: 8,
            couplingCh1: 'DC',
            couplingCh2: 'DC',
            ch1Metric: 'ch1_trace_a',
            ch2Metric: 'ch2_trace_a',
            ch3Metric: 'ch3_trace_a',
            ch4Metric: 'ch4_trace_a',
            trigSource: 'ch1',
            unwrapPhase: false,
            ch3XyMode: false
        };

        // Trace buffers for all 4 channels
        this.numPoints = 5000;
        this.ch1Buffer = new Float32Array(this.numPoints);
        this.ch2Buffer = new Float32Array(this.numPoints);
        this.ch3Buffer = new Float32Array(this.numPoints);
        this.ch4Buffer = new Float32Array(this.numPoints);
        this.digitalBuffer = new Uint8Array(this.numPoints);
        this.fftBuffer = new Float32Array(512);
        this._lastPayload = null;
        this._lastHistory = null;
        this._contextModelId = null;
        this._ch1ValidMask = null;
        this._ch2ValidMask = null;
        this._ch3ValidMask = null;
        this._ch4ValidMask = null;

        this.initDOM();
        this.initCanvas();
        this.bindEvents();

        this.lastFrameTime = performance.now();
        this.animate = this.animate.bind(this);
        requestAnimationFrame(this.animate);

        console.log("[CH-01] Mixed-Signal Real-Time Oscilloscope Engine v2.7.3 Online.");
        const telemetryChannel = new BroadcastChannel('holographic_telemetry_channel');
        telemetryChannel.onmessage = (event) => {
            const data = event.data;
            if (data && data.type === 'hud_update' && data.nodes) {
                this.updateWaveform(data.nodes);
            }
        };
    }

    initDOM() {
        this.container.innerHTML = '';
        this.container.style.position = 'relative';
        this.container.style.display = 'flex';
        this.container.style.flexDirection = 'row';
        this.container.style.width = '100%';
        this.container.style.height = '100%';
        this.container.style.backgroundColor = '#030712';
        this.container.style.fontFamily = 'monospace, system-ui, sans-serif';
        this.container.style.overflow = 'hidden';
        this.container.style.boxSizing = 'border-box';

        this.viewport = document.createElement('div');
        this.viewport.className = 'scope-viewport';
        this.viewport.style.position = 'relative';
        this.viewport.style.flex = '1';
        this.viewport.style.height = '100%';
        this.viewport.style.overflow = 'hidden';
        this.viewport.style.display = 'flex';
        this.viewport.style.flexDirection = 'column';

        const headerHTML = `
            <div style="position: absolute; top: 12px; left: 16px; z-index: 10; pointer-events: none; display: flex; gap: 16px; align-items: center; background: rgba(3, 7, 18, 0.75); padding: 6px 12px; border-radius: 6px; border: 1px solid rgba(6, 182, 212, 0.3); backdrop-filter: blur(4px);">
                <div style="display: flex; align-items: center; gap: 6px;">
                    <span style="width: 8px; height: 8px; border-radius: 50%; background: #06b6d4; box-shadow: 0 0 8px #06b6d4;"></span>
                    <span style="color: #22d3ee; font-weight: bold; font-size: 13px; letter-spacing: 0.05em;">CH-01 // MSO-100G</span>
                </div>
                <div style="color: #94a3b8; font-size: 11px;">BW: <span id="hdr-bw" style="color:#06b6d4">100 GHz</span></div>
                <div style="color: #94a3b8; font-size: 11px;">SR: <span id="hdr-sr" style="color:#06b6d4">200 GS/s</span></div>
                <div style="color: #94a3b8; font-size: 11px;">TDIV: <span id="hdr-tdiv" style="color:#f59e0b">1.00 ns/div</span></div>
                <div style="color: #94a3b8; font-size: 11px;">MEM: <span style="color:#a855f7">2 Gpts</span></div>
                <div style="color: #10b981; font-size: 11px; font-weight: bold;">[TRIG READY]</div>
            </div>
        `;
        this.viewport.innerHTML = headerHTML;

        this.canvasContainer = document.createElement('div');
        this.canvasContainer.style.position = 'relative';
        this.canvasContainer.style.width = '100%';
        this.canvasContainer.style.height = '100%';

        this.traceCanvas = document.createElement('canvas');
        this.traceCanvas.style.position = 'absolute';
        this.traceCanvas.style.top = '0';
        this.traceCanvas.style.left = '0';
        this.traceCanvas.style.width = '100%';
        this.traceCanvas.style.height = '100%';

        this.gridCanvas = document.createElement('canvas');
        this.gridCanvas.style.position = 'absolute';
        this.gridCanvas.style.top = '0';
        this.gridCanvas.style.left = '0';
        this.gridCanvas.style.width = '100%';
        this.gridCanvas.style.height = '100%';
        this.gridCanvas.style.pointerEvents = 'none';

        this.canvasContainer.appendChild(this.traceCanvas);
        this.canvasContainer.appendChild(this.gridCanvas);
        this.viewport.appendChild(this.canvasContainer);

        this.controlPanel = document.createElement('div');
        this.controlPanel.className = 'scope-control-panel';
        this.controlPanel.style.width = '330px';
        this.controlPanel.style.height = '100%';
        this.controlPanel.style.backgroundColor = '#0b0f19';
        this.controlPanel.style.borderLeft = '1px solid rgba(6, 182, 212, 0.2)';
        this.controlPanel.style.boxSizing = 'border-box';
        this.controlPanel.style.display = 'flex';
        this.controlPanel.style.flexDirection = 'column';
        this.controlPanel.style.padding = '8px 10px';
        this.controlPanel.style.gap = '7px';
        this.controlPanel.style.overflowY = 'auto';
        this.controlPanel.style.color = '#e2e8f0';
        this.controlPanel.style.zIndex = '20';

        this.controlPanel.innerHTML = this.renderControlsHTML();

        this.container.appendChild(this.viewport);
        this.container.appendChild(this.controlPanel);
    }

    renderChannelBlock(num, colorHex, accentHex, checkedAttr, offsetVal) {
        const metricOptions = `
            <option value="ch1_trace_a">CH1 A: Norm Drift Δ⟨ψ|ψ⟩</option>
            <option value="ch1_trace_b">CH1 B: Flux T00 - T0i</option>
            <option value="ch2_trace_a">CH2 A: Surface Aγ / SA</option>
            <option value="ch2_trace_b">CH2 B: Curvature δR</option>
            <option value="ch3_trace_a">CH3 A: Integrated Info Φmax</option>
            <option value="ch3_trace_b">CH3 B: Divergence D_KL</option>
            <option value="ch4_trace_a">CH4 A: Tick Jitter Δt_wall/Δt_sim</option>
            <option value="ch4_trace_b">CH4 B: Complexity Rate dC/dt</option>
            <option value="mean_phase_rad">Mean Phase (rad)</option>
            <option value="unwrapped_phase_rad">Unwrapped Phase (rad)</option>
            <option value="phase_velocity">Phase Velocity (rad/s)</option>
            <option value="phase_spread_rad">Node Phase Spread (rad)</option>
            <option value="coherence_deficit">Coherence Deficit (1 - r)</option>
            <option value="phase_coherence_r">Phase Coherence (r)</option>
            <option value="total_coupling_weight">Total Coupling Weight</option>
            <option value="mean_energy">Mean Energy (GeV)</option>
            <option value="ricci_scalar">Ricci Scalar</option>
            <option value="fubini_study_trace">Fubini-Study Trace</option>
        `;

        const borderStyle = num < 4 ? 'padding-bottom: 4px; border-bottom: 1px solid rgba(51, 65, 85, 0.35);' : '';

        return `
            <div style="display: flex; flex-direction: column; gap: 2px; ${borderStyle}">
                <div style="display: flex; justify-content: space-between; align-items: center; gap: 4px;">
                    <label style="color: ${colorHex}; font-size: 10px; font-weight: bold; display: flex; align-items: center; gap: 4px;">
                        <input type="checkbox" id="chk-ch${num}" ${checkedAttr} style="accent-color: ${colorHex};"> CH${num}
                    </label>
                    <div style="display: flex; align-items: center; gap: 4px;">
                        <span id="txt-vdiv-ch${num}" style="font-size: 9px; color: #94a3b8;">0.50 /div</span>
                        <button type="button" id="btn-fit-ch${num}" title="One-shot scale & center to current buffer" style="background: rgba(30, 41, 59, 0.65); border: 1px solid ${accentHex}; color: ${accentHex}; padding: 0px 4px; border-radius: 3px; font-size: 8px; cursor: pointer;">FIT</button>
                    </div>
                </div>
                <select id="sel-metric-ch${num}" style="width: 100%; background: #090e1a; color: #e2e8f0; border: 1px solid #334155; border-radius: 3px; padding: 1px 4px; font-size: 9px; font-family: monospace;">
                    ${metricOptions}
                </select>
                <div style="display: grid; grid-template-columns: 1fr 1fr; gap: 5px; align-items: center;">
                    <input type="range" id="rng-vdiv-ch${num}" min="0.02" max="5.0" step="0.02" value="0.5" title="CH${num} Scale / div" style="width: 100%; height: 12px; accent-color: ${colorHex};">
                    <input type="range" id="rng-off-ch${num}" min="-4.0" max="4.0" step="0.1" value="${offsetVal}" title="CH${num} Vertical Offset (div)" style="width: 100%; height: 12px; accent-color: ${accentHex};">
                </div>
                <div id="stat-ch${num}" style="font-size: 8.5px; color: #94a3b8; display: flex; justify-content: space-between; gap: 4px;">
                    <span>--</span><span id="val-ch${num}">--</span>
                </div>
            </div>
        `;
    }

    renderControlsHTML() {
        return `
            <div style="font-size: 11px; font-weight: bold; color: #22d3ee; border-bottom: 1px solid rgba(6,182,212,0.3); padding-bottom: 3px; display: flex; justify-content: space-between; align-items: center;">
                <span>INSTRUMENT CONTROL</span>
                <span id="txt-run-meta" style="font-size: 9px; color: #94a3b8; max-width: 155px; overflow: hidden; text-overflow: ellipsis; white-space: nowrap;">step --</span>
            </div>

            <!-- 4 TRACE CHANNELS & PER-TRACE READOUTS -->
            <div style="background: rgba(15, 23, 42, 0.6); padding: 5px 7px; border-radius: 6px; border: 1px solid rgba(51, 65, 85, 0.5); display: flex; flex-direction: column; gap: 4px;">
                <div style="display: flex; justify-content: space-between; align-items: center;">
                    <span style="font-size: 9px; font-weight: bold; color: #38bdf8; letter-spacing: 0.04em;">TRACE CHANNELS (CH1–CH4)</span>
                    <button type="button" id="btn-ch3-xy" style="background: rgba(30, 41, 59, 0.8); border: 1px solid #64748b; color: #cbd5e1; padding: 0px 5px; border-radius: 3px; font-size: 8.5px; cursor: pointer;">CH3 X-Y: OFF</button>
                </div>
                ${this.renderChannelBlock(1, '#06b6d4', '#22d3ee', 'checked', '0.0')}
                ${this.renderChannelBlock(2, '#ec4899', '#f472b6', 'checked', '-1.0')}
                ${this.renderChannelBlock(3, '#a855f7', '#c084fc', 'checked', '1.0')}
                ${this.renderChannelBlock(4, '#10b981', '#34d399', 'checked', '-2.0')}
            </div>

            <!-- TIMEBASE & TRIGGER -->
            <div style="background: rgba(15, 23, 42, 0.6); padding: 5px 7px; border-radius: 6px; border: 1px solid rgba(51, 65, 85, 0.5); display: flex; flex-direction: column; gap: 4px;">
                <div style="font-size: 9px; font-weight: bold; color: #f59e0b;">TIMEBASE & TRIGGER</div>

                <div style="display: flex; flex-direction: column; gap: 1px;">
                    <div style="display: flex; justify-content: space-between; align-items: center;">
                        <span style="font-size: 9px; color: #cbd5e1;">Time / Div</span>
                        <span id="txt-tdiv" style="font-size: 9px; color: #f59e0b;">1.00 div</span>
                    </div>
                    <input type="range" id="rng-tdiv" min="0.1" max="10.0" step="0.1" value="1.0" style="width: 100%; height: 12px; accent-color: #f59e0b;">
                </div>

                <div style="display: flex; flex-direction: column; gap: 1px;">
                    <div style="display: flex; justify-content: space-between; align-items: center; gap: 4px;">
                        <span style="font-size: 9px; color: #cbd5e1;">Trig <span id="txt-trig" style="color: #10b981;">0.00</span></span>
                        <select id="sel-trig-src" style="background: #090e1a; color: #cbd5e1; border: 1px solid #334155; border-radius: 3px; padding: 0px 4px; font-size: 8.5px; font-family: monospace;">
                            <option value="ch1">SRC: CH1</option>
                            <option value="ch2">SRC: CH2</option>
                            <option value="ch3">SRC: CH3</option>
                            <option value="ch4">SRC: CH4</option>
                        </select>
                    </div>
                    <input type="range" id="rng-trig" min="-2.0" max="2.0" step="0.05" value="0.0" style="width: 100%; height: 12px; accent-color: #10b981;">
                </div>
            </div>

            <!-- DSP & PHOSPHOR EFFECTS -->
            <div style="background: rgba(15, 23, 42, 0.6); padding: 5px 7px; border-radius: 6px; border: 1px solid rgba(51, 65, 85, 0.5); display: flex; flex-direction: column; gap: 4px;">
                <div style="font-size: 9px; font-weight: bold; color: #a855f7;">DSP & PHOSPHOR EFFECTS</div>

                <div style="display: flex; flex-direction: column; gap: 1px;">
                    <div style="display: flex; justify-content: space-between; align-items: center;">
                        <span style="font-size: 9px; color: #cbd5e1;">Persistence</span>
                        <span id="txt-pers" style="font-size: 9px; color: #a855f7;">85%</span>
                    </div>
                    <input type="range" id="rng-pers" min="0.0" max="0.95" step="0.05" value="0.85" style="width: 100%; height: 12px; accent-color: #a855f7;">
                </div>

                <div style="display: grid; grid-template-columns: 1fr 1fr 1fr 1fr; gap: 4px;">
                    <button type="button" id="btn-fft" style="background: rgba(30, 41, 59, 0.8); border: 1px solid #64748b; color: #cbd5e1; padding: 3px 2px; border-radius: 4px; font-size: 8.5px; font-weight: bold; cursor: pointer;">FFT</button>
                    <button type="button" id="btn-decode" style="background: rgba(16, 185, 129, 0.2); border: 1px solid #10b981; color: #34d399; padding: 3px 2px; border-radius: 4px; font-size: 8.5px; font-weight: bold; cursor: pointer;">DECODE</button>
                    <button type="button" id="btn-unwrap" style="background: rgba(30, 41, 59, 0.8); border: 1px solid #64748b; color: #cbd5e1; padding: 3px 2px; border-radius: 4px; font-size: 8.5px; font-weight: bold; cursor: pointer;">UNWRAP</button>
                    <button type="button" id="btn-diag" style="background: rgba(6, 182, 212, 0.15); border: 1px solid #22d3ee; color: #67e8f9; padding: 3px 2px; border-radius: 4px; font-size: 8.5px; font-weight: bold; cursor: pointer;">DIAG</button>
                </div>
            </div>

            <!-- DIGITAL MSO BUS -->
            <div style="background: rgba(15, 23, 42, 0.6); padding: 5px 7px; border-radius: 6px; border: 1px solid rgba(51, 65, 85, 0.5);">
                <div style="font-size: 9px; font-weight: bold; color: #10b981; margin-bottom: 2px;">DIGITAL MSO BUS</div>
                <label style="color: #cbd5e1; font-size: 9.5px; display: flex; align-items: center; gap: 5px;">
                    <input type="checkbox" id="chk-digital" checked style="accent-color: #10b981;"> Enable 8-Bit Logic Pod
                </label>
                <div style="font-size: 8.5px; color: #64748b; margin-top: 2px;">Bus: SPI, I2C, PCIe Gen5, CXL</div>
            </div>
        `;
    }

    initCanvas() {
        this.ctxTrace = this.traceCanvas.getContext('2d');
        this.ctxGrid = this.gridCanvas.getContext('2d');
        this.resize();
    }

    resize() {
        const rect = this.canvasContainer.getBoundingClientRect();
        this.width = rect.width || 800;
        this.height = rect.height || 600;

        this.traceCanvas.width = this.width;
        this.traceCanvas.height = this.height;
        this.gridCanvas.width = this.width;
        this.gridCanvas.height = this.height;

        this.renderGrid();
    }

    bindEvents() {
        window.addEventListener('resize', () => this.resize());

        const metricKeys = ['ch1Metric', 'ch2Metric', 'ch3Metric', 'ch4Metric'];
        const vdivKeys = ['ch1VoltsPerDiv', 'ch2VoltsPerDiv', 'ch3VoltsPerDiv', 'ch4VoltsPerDiv'];
        const offKeys = ['ch1Offset', 'ch2Offset', 'ch3Offset', 'ch4Offset'];
        const enKeys = ['ch1Enabled', 'ch2Enabled', 'ch3Enabled', 'ch4Enabled'];

        [1, 2, 3, 4].forEach((num, idx) => {
            const chk = this.controlPanel.querySelector(`#chk-ch${num}`);
            if (chk) chk.addEventListener('change', (e) => { this.state[enKeys[idx]] = e.target.checked; });

            const sel = this.controlPanel.querySelector(`#sel-metric-ch${num}`);
            if (sel) {
                sel.value = this.state[metricKeys[idx]];
                sel.addEventListener('change', (e) => {
                    this.state[metricKeys[idx]] = e.target.value;
                    if (this._lastHistory) this.applyHistoryMetrics(this._lastHistory);
                });
            }

            const rngV = this.controlPanel.querySelector(`#rng-vdiv-ch${num}`);
            if (rngV) {
                rngV.addEventListener('input', (e) => {
                    this.state[vdivKeys[idx]] = parseFloat(e.target.value);
                    const lbl = this.controlPanel.querySelector(`#txt-vdiv-ch${num}`);
                    if (lbl) lbl.textContent = `${this.state[vdivKeys[idx]].toFixed(2)} /div`;
                });
            }

            const rngO = this.controlPanel.querySelector(`#rng-off-ch${num}`);
            if (rngO) {
                rngO.value = String(this.state[offKeys[idx]]);
                rngO.addEventListener('input', (e) => {
                    this.state[offKeys[idx]] = parseFloat(e.target.value);
                });
            }

            const btnFit = this.controlPanel.querySelector(`#btn-fit-ch${num}`);
            if (btnFit) btnFit.addEventListener('click', () => this.fitChannelScale(num));
        });

        const rngTDiv = this.controlPanel.querySelector('#rng-tdiv');
        if (rngTDiv) rngTDiv.addEventListener('input', (e) => {
            this.state.timePerDiv = parseFloat(e.target.value);
            const valStr = `${this.state.timePerDiv.toFixed(2)} ns/div`;
            this.controlPanel.querySelector('#txt-tdiv').textContent = valStr;
            const hdrTdiv = this.viewport.querySelector('#hdr-tdiv');
            if (hdrTdiv) hdrTdiv.textContent = valStr;
        });

        const rngTrig = this.controlPanel.querySelector('#rng-trig');
        if (rngTrig) rngTrig.addEventListener('input', (e) => {
            this.state.triggerLevel = parseFloat(e.target.value);
            this.controlPanel.querySelector('#txt-trig').textContent = `${this.state.triggerLevel.toFixed(2)} V`;
            this.renderGrid();
        });

        const selTrigSrc = this.controlPanel.querySelector('#sel-trig-src');
        if (selTrigSrc) {
            selTrigSrc.value = this.state.trigSource;
            selTrigSrc.addEventListener('change', (e) => {
                this.state.trigSource = e.target.value;
                this.refreshDigitalBuffer();
            });
        }

        const rngPers = this.controlPanel.querySelector('#rng-pers');
        if (rngPers) rngPers.addEventListener('input', (e) => {
            this.state.persistence = parseFloat(e.target.value);
            this.controlPanel.querySelector('#txt-pers').textContent = `${Math.round(this.state.persistence * 100)}%`;
        });

        const btnFFT = this.controlPanel.querySelector('#btn-fft');
        if (btnFFT) btnFFT.addEventListener('click', () => {
            this.state.fftMode = !this.state.fftMode;
            btnFFT.style.background = this.state.fftMode ? 'rgba(168, 85, 247, 0.4)' : 'rgba(30, 41, 59, 0.8)';
            btnFFT.style.borderColor = this.state.fftMode ? '#a855f7' : '#64748b';
        });

        const btnDecode = this.controlPanel.querySelector('#btn-decode');
        if (btnDecode) btnDecode.addEventListener('click', () => {
            this.state.protocolDecode = !this.state.protocolDecode;
            btnDecode.style.background = this.state.protocolDecode ? 'rgba(16, 185, 129, 0.2)' : 'rgba(30, 41, 59, 0.8)';
            btnDecode.style.borderColor = this.state.protocolDecode ? '#10b981' : '#64748b';
        });

        const btnUnwrap = this.controlPanel.querySelector('#btn-unwrap');
        if (btnUnwrap) {
            btnUnwrap.addEventListener('click', () => {
                this.state.unwrapPhase = !this.state.unwrapPhase;
                btnUnwrap.style.background = this.state.unwrapPhase ? 'rgba(168, 85, 247, 0.25)' : 'rgba(30, 41, 59, 0.8)';
                btnUnwrap.style.borderColor = this.state.unwrapPhase ? '#a855f7' : '#64748b';
                btnUnwrap.style.color = this.state.unwrapPhase ? '#e9d5ff' : '#cbd5e1';
                if (this._lastHistory) this.applyHistoryMetrics(this._lastHistory);
            });
        }

        const btnCh3Xy = this.controlPanel.querySelector('#btn-ch3-xy');
        if (btnCh3Xy) {
            btnCh3Xy.addEventListener('click', () => {
                this.state.ch3XyMode = !this.state.ch3XyMode;
                btnCh3Xy.textContent = this.state.ch3XyMode ? 'CH3 X-Y: ON' : 'CH3 X-Y: OFF';
                btnCh3Xy.style.background = this.state.ch3XyMode ? 'rgba(6, 182, 212, 0.25)' : 'rgba(30, 41, 59, 0.8)';
                btnCh3Xy.style.borderColor = this.state.ch3XyMode ? '#22d3ee' : '#64748b';
                btnCh3Xy.style.color = this.state.ch3XyMode ? '#67e8f9' : '#cbd5e1';
            });
        }

        const chkDigital = this.controlPanel.querySelector('#chk-digital');
        if (chkDigital) chkDigital.addEventListener('change', (e) => this.state.digitalEnabled = e.target.checked);

        const btnDiag = this.controlPanel.querySelector('#btn-diag');
        if (btnDiag) {
            btnDiag.addEventListener('click', () => this.openDiagnosticPopup());
        }
    }

    updateWaveform(input) {
        if (!input) return;

        if (typeof window !== 'undefined') {
            window.__ch01LastInput = input;
            window.__ch01LastHistory = this._lastHistory;
            window.__ch01LastPayload = this._lastPayload;
        }

        if (Array.isArray(input)) {
            const points = Math.min(this.numPoints, input.length);
            this._ch1ValidMask = new Array(this.numPoints).fill(false);
            this._ch2ValidMask = new Array(this.numPoints).fill(false);
            this._ch3ValidMask = new Array(this.numPoints).fill(false);
            this._ch4ValidMask = new Array(this.numPoints).fill(false);
            for (let i = 0; i < points; i++) {
                const node = input[i];
                this.ch1Buffer[i] = (node.x || 0) * 0.05;
                this.ch2Buffer[i] = (node.y || 0) * 0.05;
                this.ch3Buffer[i] = (node.z || 0) * 0.05;
                this.ch4Buffer[i] = Number.isFinite(node.phase) ? node.phase * 0.1 : 0;
                this._ch1ValidMask[i] = true;
                this._ch2ValidMask[i] = true;
                this._ch3ValidMask[i] = true;
                this._ch4ValidMask[i] = true;
            }
            this.refreshDigitalBuffer();
            return;
        }

        if (input && typeof input === 'object' && !ArrayBuffer.isView(input)) {
            this._lastPayload = input;
            const proj = input.projection || input;
            const hist = Array.isArray(proj.history) && proj.history.length > 0
                ? proj.history
                : (proj.latest ? [proj.latest] : null);

            if (!hist) return;
            this._lastHistory = hist;
            this.applyHistoryMetrics(hist);
            return;
        }

        let floatData;
        if (input instanceof ArrayBuffer) {
            floatData = new Float32Array(input);
        } else if (input instanceof Float32Array) {
            floatData = input;
        } else {
            return;
        }

        const points = Math.min(this.numPoints, Math.floor(floatData.length / 2));
        this._ch1ValidMask = new Array(this.numPoints).fill(false);
        this._ch2ValidMask = new Array(this.numPoints).fill(false);
        for (let i = 0; i < points; i++) {
            this.ch1Buffer[i] = floatData[i * 2];
            this.ch2Buffer[i] = floatData[i * 2 + 1];
            this._ch1ValidMask[i] = Number.isFinite(this.ch1Buffer[i]);
            this._ch2ValidMask[i] = Number.isFinite(this.ch2Buffer[i]);
        }
        this.refreshDigitalBuffer();
    }

    setContextModel(modelId) {
        this._contextModelId = modelId || null;
        this.updateRunMetadata(this._lastPayload, this._lastHistory);
    }

    wrapAngleDiff(a, b) {
        const diff = a - b;
        return Math.atan2(Math.sin(diff), Math.cos(diff));
    }

    unwrapSeries(values) {
        if (!Array.isArray(values) || values.length === 0) return [];
        const out = new Array(values.length);
        let offset = 0;
        let prev = values[0];
        out[0] = prev;
        const twoPi = Math.PI * 2;
        for (let i = 1; i < values.length; i++) {
            const curr = values[i];
            const delta = curr - prev;
            if (delta > Math.PI) offset -= twoPi;
            else if (delta < -Math.PI) offset += twoPi;
            out[i] = curr + offset;
            prev = curr;
        }
        return out;
    }

    computeCircularSpreadRad(nodePhases) {
        if (!Array.isArray(nodePhases) || nodePhases.length === 0) return null;
        const phases = [];
        for (const n of nodePhases) {
            const p = typeof n?.phase_rad === 'number' ? n.phase_rad : (typeof n === 'number' ? n : null);
            if (p !== null && Number.isFinite(p)) phases.push(p);
        }
        if (phases.length === 0) return null;
        if (phases.length === 1) return 0;

        let sumSin = 0;
        let sumCos = 0;
        for (const p of phases) {
            sumSin += Math.sin(p);
            sumCos += Math.cos(p);
        }
        const meanDir = Math.atan2(sumSin, sumCos);

        let maxAbsDev = 0;
        for (const p of phases) {
            const dev = Math.abs(this.wrapAngleDiff(p, meanDir));
            if (dev > maxAbsDev) maxAbsDev = dev;
        }
        return maxAbsDev;
    }

    computeMetricSeries(metricKey, history) {
        if (!Array.isArray(history) || history.length === 0) {
            return { values: [], validMask: [], status: 'NO DATA', unit: '', latestVal: null, minVal: null, maxVal: null };
        }

        const channelTraceMatch = metricKey.match(/^(ch[1-4])_(trace_[ab])$/);
        if (channelTraceMatch) {
            const [, chKey, trKey] = channelTraceMatch;
            const validFlags = history.map(entry => {
                const v = entry?.channels?.[chKey]?.[trKey]?.value;
                return typeof v === 'number' && Number.isFinite(v);
            });
            const anyValid = validFlags.some(Boolean);
            const sampleTrace = history[history.length - 1]?.channels?.[chKey]?.[trKey]
                || history.find(h => h?.channels?.[chKey]?.[trKey])?.channels?.[chKey]?.[trKey];
            const unit = sampleTrace?.unit || '';
            const prov = classifyProvenanceStatus(sampleTrace?.provenance);

            if (!anyValid) {
                return {
                    values: new Array(history.length).fill(null),
                    validMask: new Array(history.length).fill(false),
                    status: prov.status,
                    unit,
                    latestVal: null,
                    minVal: null,
                    maxVal: null
                };
            }

            const values = history.map((entry, idx) => validFlags[idx] ? entry.channels[chKey][trKey].value : null);
            const finiteVals = values.filter(v => typeof v === 'number' && Number.isFinite(v));
            const lastRaw = history[history.length - 1]?.channels?.[chKey]?.[trKey]?.value;
            return {
                values,
                validMask: validFlags,
                status: prov.status,
                unit,
                latestVal: (typeof lastRaw === 'number' && Number.isFinite(lastRaw)) ? lastRaw : null,
                minVal: finiteVals.length ? Math.min(...finiteVals) : null,
                maxVal: finiteVals.length ? Math.max(...finiteVals) : null
            };
        }

        const getTraceObj = (entry, name) => entry?.traces?.[name] ?? null;

        const directTraceKeys = new Set([
            'mean_phase_rad',
            'phase_coherence_r',
            'total_coupling_weight',
            'mean_energy',
            'ricci_scalar',
            'fubini_study_trace'
        ]);

        if (directTraceKeys.has(metricKey)) {
            const validFlags = history.map(entry => {
                const v = getTraceObj(entry, metricKey)?.value;
                return typeof v === 'number' && Number.isFinite(v);
            });
            const anyValid = validFlags.some(Boolean);
            const sampleTrace = getTraceObj(history[history.length - 1], metricKey)
                || getTraceObj(history.find(h => getTraceObj(h, metricKey)), metricKey);
            const unit = sampleTrace?.unit || '';
            const prov = classifyProvenanceStatus(sampleTrace?.provenance);

            if (!anyValid) {
                return {
                    values: new Array(history.length).fill(null),
                    validMask: new Array(history.length).fill(false),
                    status: prov.status,
                    unit,
                    latestVal: null,
                    minVal: null,
                    maxVal: null
                };
            }

            const values = history.map((entry, idx) => validFlags[idx] ? getTraceObj(entry, metricKey).value : null);
            const finiteVals = values.filter(v => typeof v === 'number' && Number.isFinite(v));
            const lastRaw = getTraceObj(history[history.length - 1], metricKey)?.value;
            return {
                values,
                validMask: validFlags,
                status: prov.status,
                unit,
                latestVal: (typeof lastRaw === 'number' && Number.isFinite(lastRaw)) ? lastRaw : null,
                minVal: finiteVals.length ? Math.min(...finiteVals) : null,
                maxVal: finiteVals.length ? Math.max(...finiteVals) : null
            };
        }

        if (metricKey === 'unwrapped_phase_rad') {
            const rawEntries = history.map(entry => getTraceObj(entry, 'mean_phase_rad')?.value);
            const anyValid = rawEntries.some(v => typeof v === 'number' && Number.isFinite(v));
            if (!anyValid) {
                return { values: new Array(history.length).fill(null), validMask: new Array(history.length).fill(false), status: 'UNPOPULATED', unit: 'rad', latestVal: null, minVal: null, maxVal: null };
            }
            const safeRaw = rawEntries.map(v => (typeof v === 'number' && Number.isFinite(v)) ? v : 0);
            const unwrapped = this.unwrapSeries(safeRaw);
            return {
                values: unwrapped,
                validMask: new Array(history.length).fill(true),
                status: 'DERIVED',
                unit: 'rad',
                latestVal: unwrapped[unwrapped.length - 1],
                minVal: Math.min(...unwrapped),
                maxVal: Math.max(...unwrapped)
            };
        }

        if (metricKey === 'phase_velocity') {
            const rawEntries = history.map(entry => getTraceObj(entry, 'mean_phase_rad')?.value);
            const anyValid = rawEntries.some(v => typeof v === 'number' && Number.isFinite(v));
            if (!anyValid) {
                return { values: new Array(history.length).fill(null), validMask: new Array(history.length).fill(false), status: 'UNPOPULATED', unit: 'rad/s', latestVal: null, minVal: null, maxVal: null };
            }
            const safeRaw = rawEntries.map(v => (typeof v === 'number' && Number.isFinite(v)) ? v : 0);
            const vel = new Array(safeRaw.length).fill(0);
            for (let i = 1; i < safeRaw.length; i++) {
                const dTheta = this.state.unwrapPhase
                    ? (safeRaw[i] - safeRaw[i - 1])
                    : this.wrapAngleDiff(safeRaw[i], safeRaw[i - 1]);
                const dt = (typeof history[i]?.dt === 'number' && Number.isFinite(history[i].dt) && history[i].dt > 0)
                    ? history[i].dt
                    : 1.0;
                vel[i] = dTheta / dt;
            }
            return {
                values: vel,
                validMask: new Array(vel.length).fill(true),
                status: 'DERIVED',
                unit: 'rad/s',
                latestVal: vel[vel.length - 1],
                minVal: Math.min(...vel),
                maxVal: Math.max(...vel)
            };
        }

        if (metricKey === 'phase_spread_rad') {
            const spreads = history.map(entry => this.computeCircularSpreadRad(entry?.node_phases));
            const validMask = spreads.map(v => typeof v === 'number' && Number.isFinite(v));
            if (!validMask.some(Boolean)) {
                return { values: new Array(history.length).fill(null), validMask, status: 'UNPOPULATED', unit: 'rad', latestVal: null, minVal: null, maxVal: null };
            }
            const finiteVals = spreads.filter(v => typeof v === 'number' && Number.isFinite(v));
            return {
                values: spreads,
                validMask,
                status: 'DERIVED',
                unit: 'rad',
                latestVal: spreads[spreads.length - 1] ?? null,
                minVal: Math.min(...finiteVals),
                maxVal: Math.max(...finiteVals)
            };
        }

        if (metricKey === 'coherence_deficit') {
            const deficits = history.map(entry => {
                const r = getTraceObj(entry, 'phase_coherence_r')?.value;
                return (typeof r === 'number' && Number.isFinite(r)) ? (1 - r) : null;
            });
            const validMask = deficits.map(v => typeof v === 'number' && Number.isFinite(v));
            if (!validMask.some(Boolean)) {
                return { values: new Array(history.length).fill(null), validMask, status: 'UNPOPULATED', unit: '1-r', latestVal: null, minVal: null, maxVal: null };
            }
            const finiteVals = deficits.filter(v => typeof v === 'number' && Number.isFinite(v));
            return {
                values: deficits,
                validMask,
                status: 'DERIVED',
                unit: '1-r',
                latestVal: deficits[deficits.length - 1] ?? null,
                minVal: Math.min(...finiteVals),
                maxVal: Math.max(...finiteVals)
            };
        }

        return { values: new Array(history.length).fill(null), validMask: new Array(history.length).fill(false), status: 'UNKNOWN', unit: '', latestVal: null, minVal: null, maxVal: null };
    }

    resampleIntoBuffer(metricResult, targetBuffer, targetMask) {
        const vals = metricResult.values || [];
        const len = vals.length;
        for (let i = 0; i < this.numPoints; i++) {
            if (len === 0) {
                targetBuffer[i] = NaN;
                targetMask[i] = false;
                continue;
            }
            const pos = len === 1 ? 0 : (i / Math.max(1, this.numPoints - 1)) * (len - 1);
            const idx0 = Math.floor(pos);
            const idx1 = Math.min(idx0 + 1, len - 1);
            const frac = pos - idx0;

            const va = vals[idx0];
            const vb = vals[idx1];
            if (typeof va === 'number' && Number.isFinite(va) && typeof vb === 'number' && Number.isFinite(vb)) {
                targetBuffer[i] = va + (vb - va) * frac;
                targetMask[i] = true;
            } else {
                targetBuffer[i] = NaN;
                targetMask[i] = false;
            }
        }
    }

    applyHistoryMetrics(hist) {
        if (!Array.isArray(hist) || hist.length === 0) return;

        const metricKeys = [this.state.ch1Metric, this.state.ch2Metric, this.state.ch3Metric, this.state.ch4Metric];
        const buffers = [this.ch1Buffer, this.ch2Buffer, this.ch3Buffer, this.ch4Buffer];
        const masks = [
            new Array(this.numPoints).fill(false),
            new Array(this.numPoints).fill(false),
            new Array(this.numPoints).fill(false),
            new Array(this.numPoints).fill(false),
        ];

        const results = metricKeys.map((key, idx) => {
            const m = this.computeMetricSeries(key, hist);
            const series = (this.state.unwrapPhase && key !== 'unwrapped_phase_rad' && m.status !== 'UNPOPULATED')
                ? { ...m, values: this.unwrapSeries(m.values.map(v => Number.isFinite(v) ? v : 0)) }
                : m;
            this.resampleIntoBuffer(series, buffers[idx], masks[idx]);
            return series;
        });

        this._ch1ValidMask = masks[0];
        this._ch2ValidMask = masks[1];
        this._ch3ValidMask = masks[2];
        this._ch4ValidMask = masks[3];

        if (typeof window !== 'undefined') {
            window.__ch01Snapshot = {
                capturedAt: new Date().toISOString(),
                modelId: this._contextModelId || this._lastPayload?.model_id || null,
                lastPayload: this._lastPayload,
                historyTail: Array.isArray(hist) ? hist.slice(-12) : null,
                state: { ...this.state },
            };
        }

        this.refreshDigitalBuffer();
        this.updateChannelReadouts(results[0], results[1], results[2], results[3]);
        this.updateRunMetadata(this._lastPayload, hist);
    }

    refreshDigitalBuffer() {
        const map = {
            ch1: this.ch1Buffer,
            ch2: this.ch2Buffer,
            ch3: this.ch3Buffer,
            ch4: this.ch4Buffer,
        };
        const trigBuf = map[this.state.trigSource] || this.ch1Buffer;
        for (let i = 0; i < this.numPoints; i++) {
            const v = trigBuf[i];
            this.digitalBuffer[i] = (Number.isFinite(v) && v > this.state.triggerLevel) ? 1 : 0;
        }
    }

    formatScientificNumber(val) {
        if (val === null || val === undefined || !Number.isFinite(val)) return 'null';
        const abs = Math.abs(val);
        if (abs === 0) return '0.000';
        if (abs < 1e-3 || abs >= 1e4) return val.toExponential(2);
        return val.toFixed(4);
    }

    updateChannelReadouts(m1, m2, m3, m4) {
        const formatChannelSummary = (m) => {
            if (!m || m.status === 'UNPOPULATED' || m.latestVal === null || !Number.isFinite(m.latestVal)) {
                return 'null';
            }
            const latestStr = this.formatScientificNumber(m.latestVal);
            const minStr = this.formatScientificNumber(m.minVal);
            const maxStr = this.formatScientificNumber(m.maxVal);
            const unitStr = m.unit ? ` ${m.unit}` : '';
            return `${latestStr}${unitStr} [${minStr}..${maxStr}]`;
        };

        const items = [
            { m: m1, vdivKey: 'ch1VoltsPerDiv', color: '#38bdf8' },
            { m: m2, vdivKey: 'ch2VoltsPerDiv', color: '#f472b6' },
            { m: m3, vdivKey: 'ch3VoltsPerDiv', color: '#c084fc' },
            { m: m4, vdivKey: 'ch4VoltsPerDiv', color: '#34d399' },
        ];

        items.forEach(({ m, vdivKey, color }, i) => {
            const num = i + 1;
            const statEl = this.controlPanel?.querySelector(`#stat-ch${num}`);
            const vdivEl = this.controlPanel?.querySelector(`#txt-vdiv-ch${num}`);
            if (vdivEl) vdivEl.textContent = `${this.state[vdivKey].toFixed(2)} ${m?.unit || 'u'}/div`;
            if (statEl) {
                const status = m?.status || 'NO DATA';
                const info = classifyProvenanceStatus(status);
                const statusColor = info.tier === 'visual' ? '#c084fc' : ((info.tier === 'unpopulated' || status === 'NO DATA') ? '#f59e0b' : color);
                statEl.innerHTML = `<span style="color:${statusColor}">${status}</span><span style="overflow:hidden;text-overflow:ellipsis;white-space:nowrap;">${formatChannelSummary(m)}</span>`;
            }
        });
    }

    updateRunMetadata(payload, hist) {
        const el = this.controlPanel?.querySelector('#txt-run-meta');
        if (!el) return;
        const latest = payload?.projection?.latest || (Array.isArray(hist) ? hist[hist.length - 1] : null);
        const modelId = payload?.model_id || payload?.projection?.model_id || latest?.model_id || this._contextModelId || null;
        const step = latest?.step ?? latest?.seq ?? null;
        const simTime = (typeof latest?.sim_time === 'number' && Number.isFinite(latest.sim_time))
            ? `t=${latest.sim_time.toFixed(2)}`
            : null;

        const parts = [];
        if (modelId) parts.push(String(modelId));
        if (step !== null && step !== undefined) parts.push(`#${step}`);
        if (simTime) parts.push(simTime);
        el.textContent = parts.length ? parts.join(' · ') : 'live stream';
    }

    fitChannelScale(chNum) {
        const buffers = {
            1: this.ch1Buffer,
            2: this.ch2Buffer,
            3: this.ch3Buffer,
            4: this.ch4Buffer,
        };
        const vdivKeys = {
            1: 'ch1VoltsPerDiv',
            2: 'ch2VoltsPerDiv',
            3: 'ch3VoltsPerDiv',
            4: 'ch4VoltsPerDiv',
        };
        const offKeys = {
            1: 'ch1Offset',
            2: 'ch2Offset',
            3: 'ch3Offset',
            4: 'ch4Offset',
        };

        const buf = buffers[chNum];
        if (!buf || buf.length === 0) return;

        let minV = Infinity;
        let maxV = -Infinity;
        for (let i = 0; i < buf.length; i++) {
            const v = buf[i];
            if (typeof v === 'number' && Number.isFinite(v)) {
                if (v < minV) minV = v;
                if (v > maxV) maxV = v;
            }
        }
        if (minV === Infinity || maxV === -Infinity) return;

        const span = Math.max(maxV - minV, 1e-4);
        const mid = (maxV + minV) * 0.5;
        const idealDiv = Math.min(5.0, Math.max(0.02, span / 6));
        const clampedOffset = Math.min(4.0, Math.max(-4.0, -mid / idealDiv));

        this.state[vdivKeys[chNum]] = idealDiv;
        this.state[offKeys[chNum]] = clampedOffset;

        const rngV = this.controlPanel?.querySelector(`#rng-vdiv-ch${chNum}`);
        const rngO = this.controlPanel?.querySelector(`#rng-off-ch${chNum}`);
        if (rngV) rngV.value = idealDiv.toFixed(2);
        if (rngO) rngO.value = clampedOffset.toFixed(1);

        if (this._lastHistory) this.applyHistoryMetrics(this._lastHistory);
    }

    renderGrid() {
        const ctx = this.ctxGrid;
        ctx.clearRect(0, 0, this.width, this.height);

        const divsX = this.state.gridDivsX;
        const divsY = this.state.gridDivsY;
        const stepX = this.width / divsX;
        const stepY = this.height / divsY;

        ctx.strokeStyle = 'rgba(30, 58, 138, 0.25)';
        ctx.lineWidth = 1;

        ctx.beginPath();
        for (let x = 0; x <= this.width; x += stepX / 5) {
            ctx.moveTo(x, 0);
            ctx.lineTo(x, this.height);
        }
        for (let y = 0; y <= this.height; y += stepY / 5) {
            ctx.moveTo(0, y);
            ctx.lineTo(this.width, y);
        }
        ctx.stroke();

        ctx.strokeStyle = 'rgba(6, 182, 212, 0.35)';
        ctx.lineWidth = 1.2;
        ctx.beginPath();
        for (let i = 0; i <= divsX; i++) {
            ctx.moveTo(i * stepX, 0);
            ctx.lineTo(i * stepX, this.height);
        }
        for (let j = 0; j <= divsY; j++) {
            ctx.moveTo(0, j * stepY);
            ctx.lineTo(this.width, j * stepY);
        }
        ctx.stroke();

        ctx.strokeStyle = 'rgba(34, 211, 238, 0.6)';
        ctx.lineWidth = 1.5;
        ctx.beginPath();
        ctx.moveTo(0, this.height / 2);
        ctx.lineTo(this.width, this.height / 2);
        ctx.moveTo(this.width / 2, 0);
        ctx.lineTo(this.width / 2, this.height);
        ctx.stroke();

        const trigY = (this.height / 2) - (this.state.triggerLevel / this.state.ch1VoltsPerDiv) * stepY;
        ctx.strokeStyle = 'rgba(16, 185, 129, 0.8)';
        ctx.setLineDash([4, 4]);
        ctx.beginPath();
        ctx.moveTo(0, trigY);
        ctx.lineTo(this.width, trigY);
        ctx.stroke();
        ctx.setLineDash([]);

        ctx.fillStyle = '#10b981';
        ctx.font = '10px monospace';
        ctx.fillText('T', 6, trigY - 4);
    }

    drawAnalogTrace(ctx, buffer, enabled, offset, voltsPerDiv, stepY, centerY, stepX, color, lineWidth = 1.8) {
        if (!enabled) return;
        ctx.strokeStyle = color;
        ctx.shadowColor = color;
        ctx.shadowBlur = 6;
        ctx.lineWidth = lineWidth;
        ctx.beginPath();

        let hasStarted = false;
        for (let i = 0; i < this.numPoints; i++) {
            const raw = buffer[i];
            if (!Number.isFinite(raw)) {
                hasStarted = false;
                continue;
            }
            const val = raw + offset;
            const x = i * stepX;
            const y = centerY - (val / voltsPerDiv) * stepY;

            if (!hasStarted) {
                ctx.moveTo(x, y);
                hasStarted = true;
            } else {
                ctx.lineTo(x, y);
            }
        }
        ctx.stroke();
        ctx.shadowBlur = 0;
    }

    animate() {
        requestAnimationFrame(this.animate);

        const ctx = this.ctxTrace;

        ctx.fillStyle = `rgba(3, 7, 18, ${1.0 - this.state.persistence})`;
        ctx.fillRect(0, 0, this.width, this.height);

        const divsY = this.state.gridDivsY;
        const stepY = this.height / divsY;
        const centerY = this.height / 2;

        const timeScale = 1.0 / Math.max(0.1, this.state.timePerDiv);
        const stepX = (this.width / this.numPoints) * timeScale;

        this.drawAnalogTrace(
            ctx, this.ch1Buffer, this.state.ch1Enabled, this.state.ch1Offset,
            this.state.ch1VoltsPerDiv, stepY, centerY, stepX, '#06b6d4', 2.0
        );
        this.drawAnalogTrace(
            ctx, this.ch2Buffer, this.state.ch2Enabled, this.state.ch2Offset,
            this.state.ch2VoltsPerDiv, stepY, centerY, stepX, '#ec4899', 1.8
        );
        this.drawAnalogTrace(
            ctx, this.ch3Buffer, this.state.ch3Enabled, this.state.ch3Offset,
            this.state.ch3VoltsPerDiv, stepY, centerY, stepX, '#a855f7', 1.8
        );
        this.drawAnalogTrace(
            ctx, this.ch4Buffer, this.state.ch4Enabled, this.state.ch4Offset,
            this.state.ch4VoltsPerDiv, stepY, centerY, stepX, '#10b981', 1.8
        );

        if (this.state.ch3XyMode && Array.isArray(this._lastHistory) && this._lastHistory.length > 1) {
            const pts = this._lastHistory
                .map(h => h?.channels?.ch3?.xy_point)
                .filter(p => p && typeof p.x === 'number' && Number.isFinite(p.x) && typeof p.y === 'number' && Number.isFinite(p.y));
            if (pts.length > 1) {
                const xs = pts.map(p => p.x);
                const ys = pts.map(p => p.y);
                const minX = Math.min(...xs), maxX = Math.max(...xs);
                const minY = Math.min(...ys), maxY = Math.max(...ys);
                const spanX = Math.max(maxX - minX, 1e-6);
                const spanY = Math.max(maxY - minY, 1e-6);
                const pad = 48;

                ctx.strokeStyle = '#f59e0b';
                ctx.lineWidth = 1.4;
                ctx.beginPath();
                pts.forEach((p, idx) => {
                    const px = pad + ((p.x - minX) / spanX) * Math.max(40, this.width - pad * 2);
                    const py = (this.height - pad) - ((p.y - minY) / spanY) * Math.max(40, this.height - pad * 2);
                    if (idx === 0) ctx.moveTo(px, py);
                    else ctx.lineTo(px, py);
                });
                ctx.stroke();
            }
        }

        if (this.state.digitalEnabled) {
            ctx.strokeStyle = '#10b981';
            ctx.lineWidth = 1.2;
            const digYBase = this.height - 40;
            const digHeight = 16;

            ctx.beginPath();
            for (let i = 0; i < this.numPoints; i++) {
                const bit = this.digitalBuffer[i];
                const x = i * stepX;
                const y = digYBase - (bit * digHeight);

                if (i === 0) ctx.moveTo(x, y);
                else ctx.lineTo(x, y);
            }
            ctx.stroke();

            if (this.state.protocolDecode) {
                ctx.fillStyle = 'rgba(16, 185, 129, 0.2)';
                ctx.fillRect(this.width * 0.15, digYBase - 22, 120, 26);
                ctx.strokeStyle = '#10b981';
                ctx.strokeRect(this.width * 0.15, digYBase - 22, 120, 26);

                ctx.fillStyle = '#34d399';
                ctx.font = '10px monospace';
                ctx.fillText('PCIe 5.0 [0x7E]', this.width * 0.15 + 8, digYBase - 6);
            }
        }

        if (this.state.fftMode) {
            ctx.fillStyle = 'rgba(168, 85, 247, 0.35)';
            const barWidth = this.width / 128;
            for (let i = 0; i < 128; i++) {
                const mag = Math.abs(Math.sin(i * 0.1) * 0.7 + (Math.random() * 0.15)) * (this.height * 0.35);
                ctx.fillRect(i * barWidth, this.height - mag, barWidth - 1, mag);
            }
        }
    }

    openDiagnosticPopup() {
        const win = window.open(
            '',
            'HTEPipelineOverview',
            'width=1240,height=780,resizable=yes,scrollbars=yes'
        );
        if (!win) {
            console.warn('[CH-01] Pop-up blocked by browser.');
            return;
        }

        win.document.title = 'HTE // Full Pipeline Classification Overview';
        win.document.body.style.cssText =
            'margin:0;padding:14px;background:#040711;color:#e2e8f0;font-family:monospace;font-size:11px;';

        win.document.body.innerHTML = `
        <div style="display:flex;justify-content:space-between;align-items:center;border-bottom:1px solid #1e293b;padding-bottom:8px;margin-bottom:10px;">
            <div>
                <strong style="color:#22d3ee;font-size:13px;">HOLOGRAPHIC TOPOLOGY ENGINE // PIPELINE CLASSIFICATION OVERVIEW</strong>
                <div id="diag-meta" style="color:#94a3b8;margin-top:2px;">connecting to unified frame...</div>
            </div>
            <div style="display:flex;gap:8px;">
                <button id="diag-copy-json" style="background:#0f172a;color:#38bdf8;border:1px solid #38bdf8;padding:4px 8px;cursor:pointer;font-family:monospace;">Copy Unified Snapshot</button>
                <button id="diag-pause" style="background:#0f172a;color:#fbbf24;border:1px solid #fbbf24;padding:4px 8px;cursor:pointer;font-family:monospace;">Pause</button>
            </div>
        </div>
        <div style="display:grid;grid-template-columns:380px 1fr;gap:12px;align-items:start;">
            <div id="diag-classes" style="display:flex;flex-direction:column;gap:8px;"></div>
            <div id="diag-traces" style="display:flex;flex-direction:column;gap:8px;"></div>
        </div>
    `;

        let paused = false;
        let latestFullFrame = null;

        const proto = window.location.protocol === 'https:' ? 'wss:' : 'ws:';
        const fullWs = new WebSocket(`${proto}//${window.location.host}/ws/telemetry`);
        fullWs.onmessage = (ev) => {
            if (paused || typeof ev.data !== 'string') return;
            try { latestFullFrame = JSON.parse(ev.data); } catch (_) { }
        };

        win.document.getElementById('diag-pause')?.addEventListener('click', (e) => {
            paused = !paused;
            e.target.textContent = paused ? 'Resume' : 'Pause';
        });

        win.document.getElementById('diag-copy-json')?.addEventListener('click', async () => {
            const dump = JSON.stringify({
                capturedAt: new Date().toISOString(),
                unifiedFrame: latestFullFrame,
                ch01HistoryTail: (this._lastHistory || []).slice(-12),
            }, null, 2);
            try { await win.navigator?.clipboard?.writeText(dump); } catch (_) { }
        });

        const badge = (status) => {
            const info = classifyProvenanceStatus(status);
            let color = '#f59e0b';
            if (info.tier === 'exact' || info.tier === 'derived') {
                color = '#34d399';
            } else if (info.tier === 'reduced_order') {
                color = '#38bdf8';
            } else if (info.tier === 'visual') {
                color = '#c084fc';
            }
            return `<span style="color:${color};border:1px solid ${color}55;padding:0 4px;border-radius:3px;font-size:9px;">${info.status}</span>`;
        };

        const kvRow = (label, val, provStatus = null) => `
        <div style="display:flex;justify-content:space-between;align-items:center;padding:2px 0;border-bottom:1px solid #0f172a;">
            <span style="color:#94a3b8;">${label}</span>
            <span style="color:#f8fafc;font-weight:bold;">${val} ${provStatus ? badge(provStatus) : ''}</span>
        </div>
    `;

        const card = (title, accent, bodyHtml) => `
        <div style="background:#090e1c;border:1px solid #1e293b;border-left:3px solid ${accent};border-radius:4px;padding:8px 10px;">
            <div style="color:${accent};font-weight:bold;font-size:10px;letter-spacing:0.06em;margin-bottom:6px;">${title}</div>
            ${bodyHtml}
        </div>
    `;

        const traceGroups = [
            {
                title: 'CLASS V-A // CONSERVATION & FLUX (CH1)',
                accent: '#06b6d4',
                keys: ['ch1_trace_a', 'ch1_trace_b']
            },
            {
                title: 'CLASS V-B // GEOMETRY & CURVATURE PERTURBATIONS (CH2)',
                accent: '#ec4899',
                keys: ['ch2_trace_a', 'ch2_trace_b', 'ricci_scalar', 'fubini_study_trace']
            },
            {
                title: 'CLASS V-C // INFORMATION & ENTANGLEMENT (CH3)',
                accent: '#a855f7',
                keys: ['ch3_trace_a', 'ch3_trace_b', 'total_coupling_weight', 'mean_energy']
            },
            {
                title: 'CLASS V-D // PHASE SYNCHRONIZATION & TIMING JITTER (CH4)',
                accent: '#10b981',
                keys: ['ch4_trace_a', 'ch4_trace_b', 'mean_phase_rad', 'unwrapped_phase_rad', 'phase_velocity', 'phase_spread_rad', 'phase_coherence_r', 'coherence_deficit']
            }
        ];

        const intervalId = setInterval(() => {
            if (win.closed) {
                clearInterval(intervalId);
                try { fullWs.close(); } catch (_) { }
                return;
            }
            if (paused) return;

            const hist = this._lastHistory || [];
            const latestOsc = hist[hist.length - 1] || {};
            const frame = latestFullFrame || {};
            const obs = frame.observables || {};
            const projs = frame.projections || {};

            const metaEl = win.document.getElementById('diag-meta');
            if (metaEl) {
                metaEl.textContent =
                    `model=${frame.model_id || this._contextModelId || '--'} | mode=${frame.mode || '--'} | ` +
                    `seq=${frame.seq ?? '--'} | step=${frame.step ?? latestOsc.step ?? '--'} | ` +
                    `wall=${typeof obs.step_wall_s === 'number' ? (obs.step_wall_s * 1000).toFixed(2) + ' ms' : '--'}`;
            }

            const classesEl = win.document.getElementById('diag-classes');
            if (classesEl) {
                const mc = obs.metric_curvature || {};
                const ig = obs.information_geometry || {};
                const ch2 = projs['CH-02'] || {};
                const ch3 = projs['CH-03'] || {};
                const ch4 = projs['CH-04'] || {};
                const ch5 = projs['CH-05'] || {};

                classesEl.innerHTML = [
                    card('CLASS I // AUTHORITY & EXECUTION CONTRACT', '#22d3ee',
                        kvRow('Contract / Schema', `${frame.frame_contract_version || '--'} / ${frame.schema_version || '--'}`) +
                        kvRow('Reference Frame', frame.reference_frame || '--') +
                        kvRow('Grid Resolution', obs.grid_resolution ? `${obs.grid_resolution}×${obs.grid_resolution}` : '--') +
                        kvRow('Step Compute Wall', typeof obs.step_wall_s === 'number' ? `${(obs.step_wall_s * 1000).toFixed(2)} ms` : '--')
                    ),
                    card('CLASS II // GRAPH TOPOLOGY & KINEMATICS', '#38bdf8',
                        kvRow('Nodes / Edges', `${obs.node_count ?? '--'} / ${obs.edge_count ?? '--'}`) +
                        kvRow('Mean Degree', this.formatScientificNumber(obs.mean_degree)) +
                        kvRow('Coupling Weight Σ|w|', this.formatScientificNumber(obs.total_coupling_weight)) +
                        kvRow('Momentum Norm ‖p‖', this.formatScientificNumber(obs.kinetic_or_momentum_norm), obs.momentum_provenance?.status) +
                        kvRow('Coherence r / Phase', `${this.formatScientificNumber(obs.phase_coherence_r)} / ${this.formatScientificNumber(obs.mean_phase_rad)} rad`)
                    ),
                    card('CLASS III // DIFFERENTIAL & INFORMATION GEOMETRY', '#f472b6',
                        kvRow('Metric Type', mc.metric_type || 'none') +
                        kvRow('Ricci Scalar R', this.formatScientificNumber(mc.ricci_scalar), mc.provenance?.status) +
                        kvRow('Manifold Type', ig.manifold_type || 'none') +
                        kvRow('Fubini-Study Trace', this.formatScientificNumber(ig.fubini_study_trace), ig.provenance?.status)
                    ),
                    card('CLASS IV // MULTI-CHANNEL PROJECTION PIPELINE', '#fbbf24',
                        kvRow('CH-01 Oscilloscope', `hist=${hist.length} samples`, projs['CH-01']?.provenance?.status || (hist.length ? 'reduced_order' : 'unpopulated')) +
                        kvRow('CH-02 Lattice Field', ch2.grid_shape ? `[${ch2.grid_shape.join('×')}] ${ch2.dtype}` : '--', ch2.provenance?.status) +
                        kvRow('CH-03 Coupling Matrix', ch3.shape ? `[${ch3.shape.join('×')}] active=${ch3.active_nodes}` : '--', ch3.provenance?.status) +
                        kvRow('CH-04 Phase Space', ch4.count !== undefined ? `${ch4.count} vectors` : '--', ch4.provenance?.status) +
                        kvRow('CH-05 6D Topology', ch5.shape ? `[${ch5.shape.join('×')}]` : '--', ch5.provenance?.status)
                    )
                ].join('');
            }

            const tracesEl = win.document.getElementById('diag-traces');
            if (tracesEl) {
                tracesEl.innerHTML = traceGroups.map((grp) => {
                    const rows = grp.keys.map((key) => {
                        const series = this.computeMetricSeries(key, hist);
                        const vals = (series.values || []).filter((v) => typeof v === 'number' && Number.isFinite(v));
                        const tail = vals.slice(-48);
                        const min = vals.length ? Math.min(...vals) : null;
                        const max = vals.length ? Math.max(...vals) : null;
                        const span = min !== null && max !== null && max - min > 1e-12 ? max - min : 1;

                        const bars = tail.map((v) => {
                            const norm = Math.max(0, Math.min(1, (v - (min ?? 0)) / span));
                            const h = Math.max(2, Math.round(norm * 14));
                            return `<span style="display:inline-block;flex:1;height:${h}px;background:${grp.accent};align-self:flex-end;opacity:0.85;"></span>`;
                        }).join('');

                        return `
                        <div style="display:grid;grid-template-columns:165px 85px 150px 1fr;align-items:center;gap:8px;padding:3px 0;border-bottom:1px solid #0f172a;">
                            <span style="color:#f8fafc;">${key}</span>
                            <span>${badge(series.status)}</span>
                            <span style="color:#cbd5e1;">${this.formatScientificNumber(series.latestVal)} ${series.unit || ''}</span>
                            <div style="height:16px;display:flex;align-items:flex-end;gap:1px;background:#030712;padding:1px 3px;border-radius:2px;">
                                ${bars || '<span style="color:#475569;font-size:9px;">unpopulated</span>'}
                            </div>
                        </div>
                    `;
                    }).join('');
                    return card(grp.title, grp.accent, rows);
                }).join('');
            }
        }, 180);
    }

    connect(url = '/ws/oscilloscope') {
        const protocol = window.location.protocol === 'https:' ? 'wss:' : 'ws:';
        const wsUrl = url.startsWith('ws') ? url : `${protocol}//${window.location.host}${url}`;

        console.log(`[CH-01] Connecting to Oscilloscope telemetry stream: ${wsUrl}`);
        this.ws = new WebSocket(wsUrl);
        this.ws.binaryType = 'arraybuffer';

        this.ws.onopen = () => {
            console.log("[CH-01] WebSocket connected successfully.");
        };

        this.ws.onmessage = (event) => {
            if (event.data instanceof ArrayBuffer) {
                this.updateWaveform(event.data);
                return;
            }
            if (typeof event.data === 'string') {
                try {
                    const payload = JSON.parse(event.data);
                    this.updateWaveform(payload);
                } catch (err) {
                    console.warn('[CH-01] Failed to parse WS JSON frame:', err);
                }
            }
        };

        this.ws.onerror = (error) => {
            console.error("[CH-01] WebSocket error:", error);
        };

        this.ws.onclose = () => {
            console.warn("[CH-01] WebSocket disconnected. Attempting reconnect in 3s...");
            setTimeout(() => this.connect(url), 3000);
        };
    }
}

if (typeof window !== 'undefined') {
    window.OscilloscopeViewer = OscilloscopeViewer;
}