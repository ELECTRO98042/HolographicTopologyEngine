import * as THREE from './vendor/graphics/three.js';

const WAVE_SPECS = {
    phase: {
        key: 'phase',
        label: 'Phase Field',
        unit: 'cos(rad)',
        refMax: 1.0,
        gain: 1.6,
        animated: true,
    },
    emp: {
        key: 'emp',
        label: 'EMP Pulse',
        unit: 'A',
        refMax: 2.0,
        gain: 1.6,
        animated: true,
    },
    snr: {
        key: 'snr',
        label: 'SNR Wave',
        unit: 'A (dB)',
        refMax: 2.0,
        gain: 1.5,
        animated: true,
    },
    vacuum: {
        key: 'vacuum',
        label: 'Vacuum Fluctuations',
        unit: 'δA',
        refMax: 0.5,
        gain: 0.45,
        animated: true,
    },
    interference: {
        key: 'interference',
        label: 'Interference Beats',
        unit: 'A',
        refMax: 2.0,
        gain: 1.6,
        animated: true,
    },
};

const RULER_GREEN_HEX = 0x39ff14;
const RULER_GREEN_CSS = '#39ff14';

export class TopologyMeshViewer {
    constructor(canvas) {
        this.canvas = canvas;
        this.container = this.canvas.parentElement;
        this.gridSize = 64; // 64x64 vertex grid (4,096 vertices)
        this.planeSize = 20;
        this.zScale = 1.0;
        this.cameraZoom = 1.0;
        this.activeWaveKey = 'phase';
        this._rippleTime = 0;
        this._lastAnimMs = performance.now();
        this._projectedNodes = null;

        this.isServerDriven = false;
        this.hasHudModel = false;
        this.latestModelState = null;
        this._lastW = 0;
        this._lastH = 0;

        this.renderLayout();
        this.resize();
        this.bindEvents();

        // 1. Scene & Camera Setup (framed to show full 20x20 mesh)
        this.scene = new THREE.Scene();

        const width = this.canvas.clientWidth || window.innerWidth;
        const height = this.canvas.clientHeight || window.innerHeight;
        this.baseCameraPos = new THREE.Vector3(0, -24, 18);
        this.camera = new THREE.PerspectiveCamera(40, width / height, 0.1, 1000);
        this.camera.position.copy(this.baseCameraPos);
        this.camera.lookAt(0, 0, 0);
        this.camera.updateProjectionMatrix();

        // 2. Renderer Setup
        this.renderer = new THREE.WebGLRenderer({
            canvas: this.canvas,
            antialias: true,
            alpha: true,
        });
        this.renderer.setSize(width, height, false);
        this.renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));

        // 3. 64x64 Wireframe Geometry + Vertex Color Buffer
        this.geometry = new THREE.PlaneGeometry(
            this.planeSize,
            this.planeSize,
            this.gridSize - 1,
            this.gridSize - 1
        );
        const count = this.geometry.attributes.position.count;
        this._colors = new Float32Array(count * 3);
        this.geometry.setAttribute('color', new THREE.BufferAttribute(this._colors, 3));

        this.material = new THREE.MeshBasicMaterial({
            vertexColors: true,
            wireframe: true,
            transparent: true,
            opacity: 0.85,
        });

        this.mesh = new THREE.Mesh(this.geometry, this.material);
        this.scene.add(this.mesh);

        // 3b. Graduated Z-Axis Tick Ruler & Z=0 Reference Perimeter
        this._zRulerGroup = new THREE.Group();
        this._zTickSprites = [];
        this._buildZRuler();
        this.scene.add(this._zRulerGroup);

        this._syncMetricReadouts();
        this._applyZColors();
        this._applyCameraZoom();

        // 4. Listen for active Main HUD model updates on holographic_sync_channel
        this.syncChannel = new BroadcastChannel('holographic_sync_channel');
        this.syncChannel.onmessage = (event) => {
            const msg = event.data;
            if (!msg || !Array.isArray(msg.nodes)) return;

            if (
                msg.type === 'SYNC_FROM_HUD' ||
                msg.type === 'SYNC_TOPOLOGY' ||
                msg.type === 'SYNC_FROM_BUILDER'
            ) {
                this.setModelState({
                    type: msg.type,
                    source: msg.origin || 'MAIN_HUD',
                    nodes: msg.nodes,
                    edges: Array.isArray(msg.edges) ? msg.edges : [],
                });
            }
        };

        // 6. Connect live stream and start render loop
        this.connect();
        this.animate();

        // Debug CH-02
        window.__ch02Viewer = this;
    }

    _getWaveSpec() {
        return WAVE_SPECS[this.activeWaveKey] || WAVE_SPECS.phase;
    }

    _drawTickCanvas(canvas, text, colorCss = RULER_GREEN_CSS) {
        const ctx = canvas.getContext('2d');
        ctx.clearRect(0, 0, canvas.width, canvas.height);

        ctx.font = 'bold 20px monospace';
        ctx.fillStyle = colorCss;
        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';
        ctx.fillText(text, canvas.width * 0.5, canvas.height * 0.5);
    }

    _makeTickSprite(text, colorCss = RULER_GREEN_CSS) {
        const c = document.createElement('canvas');
        c.width = 136;
        c.height = 40;
        this._drawTickCanvas(c, text, colorCss);

        const tex = new THREE.CanvasTexture(c);
        tex.minFilter = THREE.LinearFilter;
        const mat = new THREE.SpriteMaterial({ map: tex, transparent: true, depthTest: false });
        const sprite = new THREE.Sprite(mat);
        sprite.scale.set(2.3, 0.58, 1);
        return sprite;
    }

    _updateTickSpriteText(sprite, text, colorCss = RULER_GREEN_CSS) {
        const tex = sprite?.material?.map;
        if (!tex || !tex.image) return;
        this._drawTickCanvas(tex.image, text, colorCss);
        tex.needsUpdate = true;
    }

    _colorForFraction(frac) {
        const norm = Math.max(-1, Math.min(1, frac));
        let r = 0.0, g = 0.88, b = 1.0;

        if (norm >= 0) {
            if (norm < 0.5) {
                const t = norm * 2;
                r = t;
                g = 0.88 + 0.02 * t;
                b = 1.0 - 0.9 * t;
            } else {
                const t = (norm - 0.5) * 2;
                r = 1.0;
                g = 0.9 - 0.76 * t;
                b = 0.1 + 0.04 * t;
            }
        } else {
            const mag = -norm;
            if (mag < 0.5) {
                const t = mag * 2;
                r = 0.15 * t;
                g = 0.88 - 0.46 * t;
                b = 1.0;
            } else {
                const t = (mag - 0.5) * 2;
                r = 0.15 + 0.57 * t;
                g = 0.42 - 0.17 * t;
                b = 1.0;
            }
        }

        return `rgb(${Math.round(r * 255)}, ${Math.round(g * 255)}, ${Math.round(b * 255)})`;
    }

    _buildZRuler() {
        const half = this.planeSize * 0.5;
        const rulerX = -half;
        const rulerY = half;
        const span = 3.4;
        const tickValues = [-1, -0.75, -0.5, -0.25, 0, 0.25, 0.5, 0.75, 1];

        const pts = [];
        // Vertical Z axis spine rising directly from the top-left mesh corner (-half, half)
        pts.push(rulerX, rulerY, -span, rulerX, rulerY, span);

        // Horizontal tick marks extending outward to the left into open black space
        for (const frac of tickValues) {
            const zPos = frac * span;
            pts.push(rulerX - 0.65, rulerY, zPos, rulerX + 0.1, rulerY, zPos);
        }

        // Subtle Z=0 perimeter reference line around 20x20 lattice
        pts.push(
            -half, -half, 0, half, -half, 0,
            half, -half, 0, half, half, 0,
            half, half, 0, -half, half, 0,
            -half, half, 0, -half, -half, 0
        );

        const lineGeo = new THREE.BufferGeometry();
        lineGeo.setAttribute('position', new THREE.Float32BufferAttribute(pts, 3));
        const lineMat = new THREE.LineBasicMaterial({
            color: RULER_GREEN_HEX,
            transparent: true,
            opacity: 0.88,
        });
        this._zRulerLines = new THREE.LineSegments(lineGeo, lineMat);
        this._zRulerGroup.add(this._zRulerLines);

        this._tickFractions = tickValues;
        this._tickSpan = span;
        for (const frac of tickValues) {
            const sprite = this._makeTickSprite('0.0', this._colorForFraction(frac));
            sprite.userData.tickFrac = frac;
            sprite.position.set(rulerX - 2.35, rulerY, frac * span);
            this._zRulerGroup.add(sprite);
            this._zTickSprites.push(sprite);
        }

        this._updateZRulerLabels();
    }

    _updateZRulerLabels() {
        const spec = this._getWaveSpec();
        const maxVal = spec.refMax * this.zScale;
        const decimals = Math.abs(maxVal) < 1 ? 2 : 1;

        for (let i = 0; i < this._zTickSprites.length; i++) {
            const sprite = this._zTickSprites[i];
            const frac = sprite?.userData?.tickFrac ?? this._tickFractions[i];
            const metricVal = frac * maxVal;
            const sign = metricVal > 0 ? '+' : '';
            const formatted = metricVal.toFixed(decimals);
            this._updateTickSpriteText(
                sprite,
                `${sign}${formatted}`,
                this._colorForFraction(frac)
            );
        }
    }

    _syncMetricReadouts() {
        const spec = this._getWaveSpec();
        const maxVal = spec.refMax * this.zScale;
        const unitEl = document.getElementById('val-wave-unit');
        const minEl = document.getElementById('val-scale-min');
        const midEl = document.getElementById('val-scale-mid');
        const maxEl = document.getElementById('val-scale-max');
        const snrEl = document.getElementById('val-snr-metric');

        if (unitEl) unitEl.textContent = `${spec.label} [${spec.unit}]`;
        const decimals = Math.abs(maxVal) < 1 ? 2 : 1;
        const fmt = (v) => v.toFixed(decimals);
        if (minEl) minEl.textContent = `-${fmt(maxVal)} ${spec.unit}`;
        if (midEl) midEl.textContent = `0 ${spec.unit}`;
        if (maxEl) maxEl.textContent = `+${fmt(maxVal)} ${spec.unit}`;

        if (snrEl) {
            if (this.activeWaveKey === 'snr') {
                snrEl.style.display = 'flex';
                snrEl.textContent = 'SNR Reference: +10.9 dB (coherent vs. jitter)';
            } else {
                snrEl.style.display = 'none';
            }
        }

        this._updateZRulerLabels();
    }

    _applyCameraZoom() {
        if (!this.camera || !this.baseCameraPos) return;
        const invZoom = 1 / Math.max(0.35, Math.min(3.0, this.cameraZoom));
        this.camera.position.copy(this.baseCameraPos).multiplyScalar(invZoom);
        this.camera.lookAt(0, 0, 0);
    }

    setModelState(modelState) {
        if (!modelState || typeof modelState !== 'object') return;
        this.latestModelState = modelState;

        const nodes = Array.isArray(modelState.nodes) ? modelState.nodes : [];
        if (nodes.length > 0) {
            this.hasHudModel = true;
            this.updateCoordinates(nodes);
        }
    }

    renderLayout() {
        if (!this.container) return;
        this.container.style.display = 'flex';
        this.container.style.flexDirection = 'row';
        this.container.style.position = 'relative';
        this.container.style.width = '100%';
        this.container.style.maxWidth = '100%';
        this.container.style.minWidth = '0';
        this.container.style.boxSizing = 'border-box';
        this.container.style.overflow = 'hidden';

        this.canvas.style.flex = '1 1 0';
        this.canvas.style.width = '0';
        this.canvas.style.minWidth = '0';
        this.canvas.style.maxWidth = '100%';
        this.canvas.style.height = '100%';
        this.canvas.style.boxSizing = 'border-box';
        this.canvas.style.display = 'block';

        if (!this.container.querySelector('#lattice-controls-panel')) {
            const panel = document.createElement('div');
            panel.id = 'lattice-controls-panel';
            panel.style.cssText =
                'flex: 0 0 220px; width: 220px; box-sizing: border-box; background: #080d0d; border-left: 1.5px solid #00ffcc33; padding: 12px; display: flex; flex-direction: column; gap: 10px; overflow-y: auto; z-index: 5; flex-shrink: 0;';
            panel.innerHTML = `
                <div style="color: #00ffcc; font-size: 11px; font-weight: bold; letter-spacing: 1px;">LATTICE CONTROLS</div>
                <div style="background: rgba(0,255,204,0.05); border: 1.5px solid #00ffcc33; padding: 8px; display: flex; flex-direction: column; gap: 6px;">
                    <div style="display: flex; justify-content: space-between; font-size: 10px; color: #00ffcc;">
                        <span>Z-Height Scale:</span><span id="val-zscale">1.00x</span>
                    </div>
                    <input type="range" id="slider-zscale" min="0.1" max="5.0" step="0.1" value="1.0" style="width: 100%; accent-color: #00ffcc; cursor: pointer; margin: 0;">
                </div>
                <div style="background: rgba(0,255,204,0.05); border: 1.5px solid #00ffcc33; padding: 8px; display: flex; flex-direction: column; gap: 6px;">
                    <div style="display: flex; justify-content: space-between; font-size: 10px; color: #00ffcc;">
                        <span>Camera Zoom:</span><span id="val-camzoom">1.00x</span>
                    </div>
                    <input type="range" id="slider-camzoom" min="0.5" max="2.5" step="0.05" value="1.0" style="width: 100%; accent-color: #00ffcc; cursor: pointer; margin: 0;">
                </div>
                <div style="background: rgba(0,255,204,0.04); border: 1px solid #00ffcc22; padding: 8px; display: flex; flex-direction: column; gap: 5px; font-size: 9.5px; color: #00ffcc;">
                    <div style="display: flex; justify-content: space-between; align-items: center;">
                        <span style="font-weight: bold; letter-spacing: 0.5px;">WAVE MODE (1 ACTIVE)</span>
                    </div>
                    <div id="val-wave-unit" style="font-size: 9px; color: ${RULER_GREEN_CSS};">Phase Field [cos(rad)]</div>
                    <label style="display:flex;align-items:center;gap:6px;cursor:pointer;">
                        <input type="checkbox" data-wave="phase" checked style="accent-color:#00ffcc;"> Phase (cos φ)
                    </label>
                    <label style="display:flex;align-items:center;gap:6px;cursor:pointer;">
                        <input type="checkbox" data-wave="emp" style="accent-color:#00ffcc;"> EMP Pulse (A)
                    </label>
                    <label style="display:flex;align-items:center;gap:6px;cursor:pointer;">
                        <input type="checkbox" data-wave="snr" style="accent-color:#00ffcc;"> SNR Wave (A / dB)
                    </label>
                    <label style="display:flex;align-items:center;gap:6px;cursor:pointer;">
                        <input type="checkbox" data-wave="vacuum" style="accent-color:#00ffcc;"> Vacuum Fluctuations (δA)
                    </label>
                    <label style="display:flex;align-items:center;gap:6px;cursor:pointer;">
                        <input type="checkbox" data-wave="interference" style="accent-color:#00ffcc;"> Interference Beats (A)
                    </label>
                    <div id="val-snr-metric" style="display:none; font-size:8.5px; color:#fde047; padding-top:2px;"></div>
                </div>
                <div style="background: rgba(57,255,20,0.05); border: 1px solid rgba(57,255,20,0.35); padding: 7px; display: flex; flex-direction: column; gap: 4px; font-size: 9px; color: ${RULER_GREEN_CSS};">
                    <div style="font-weight: bold;">Z-ELEVATION SCALE</div>
                    <div style="height: 8px; width: 100%; background: linear-gradient(to right, #b84dff, #2563eb, #00e5ff, #fde047, #ff2a2a); border: 1px solid rgba(57,255,20,0.45);"></div>
                    <div style="display: flex; justify-content: space-between; font-size: 8.5px;">
                        <span id="val-scale-min">-1.0</span>
                        <span id="val-scale-mid">0</span>
                        <span id="val-scale-max">+1.0</span>
                    </div>
                </div>
            `;
            this.container.appendChild(panel);
        }
    }

    bindEvents() {
        const zScaleSlider = document.getElementById('slider-zscale');
        if (zScaleSlider) {
            zScaleSlider.addEventListener('input', (e) => {
                this.zScale = parseFloat(e.target.value);
                const valEl = document.getElementById('val-zscale');
                if (valEl) valEl.textContent = `${this.zScale.toFixed(2)}x`;
                this._syncMetricReadouts();
                if (this.latestModelState) {
                    this.setModelState(this.latestModelState);
                }
            });
        }

        const camZoomSlider = document.getElementById('slider-camzoom');
        if (camZoomSlider) {
            camZoomSlider.addEventListener('input', (e) => {
                this.cameraZoom = parseFloat(e.target.value);
                const valEl = document.getElementById('val-camzoom');
                if (valEl) valEl.textContent = `${this.cameraZoom.toFixed(2)}x`;
                this._applyCameraZoom();
            });
        }

        const waveBoxes = Array.from(
            this.container?.querySelectorAll('#lattice-controls-panel input[type="checkbox"][data-wave]') || []
        );
        waveBoxes.forEach((cb) => {
            cb.addEventListener('change', (e) => {
                const key = e.target.getAttribute('data-wave');
                if (!key || !(key in WAVE_SPECS)) return;

                if (e.target.checked) {
                    this.activeWaveKey = key;
                    waveBoxes.forEach((other) => {
                        if (other !== e.target) other.checked = false;
                    });
                } else {
                    this.activeWaveKey = 'phase';
                    waveBoxes.forEach((other) => {
                        other.checked = other.getAttribute('data-wave') === 'phase';
                    });
                }

                this._syncMetricReadouts();
                if (this.latestModelState) {
                    this.setModelState(this.latestModelState);
                }
            });
        });
    }

    _applyZColors() {
        const posAttr = this.geometry?.attributes?.position;
        const colorAttr = this.geometry?.attributes?.color;
        if (!posAttr || !colorAttr) return;

        const arr = posAttr.array;
        const colors = this._colors;
        const spec = this._getWaveSpec();
        const maxRef = Math.max(0.1, spec.refMax * this.zScale * 1.4);
        const invMax = 1 / maxRef;

        for (let i = 0, cIdx = 0; i < posAttr.count; i++, cIdx += 3) {
            const z = arr[i * 3 + 2];
            const norm = Math.max(-1, Math.min(1, z * invMax));

            let r = 0.0;
            let g = 0.88;
            let b = 1.0;

            if (norm >= 0) {
                if (norm < 0.5) {
                    const t = norm * 2;
                    r = t;
                    g = 0.88 + 0.02 * t;
                    b = 1.0 - 0.9 * t;
                } else {
                    const t = (norm - 0.5) * 2;
                    r = 1.0;
                    g = 0.9 - 0.76 * t;
                    b = 0.1 + 0.04 * t;
                }
            } else {
                const mag = -norm;
                if (mag < 0.5) {
                    const t = mag * 2;
                    r = 0.15 * t;
                    g = 0.88 - 0.46 * t;
                    b = 1.0;
                } else {
                    const t = (mag - 0.5) * 2;
                    r = 0.15 + 0.57 * t;
                    g = 0.42 - 0.17 * t;
                    b = 1.0;
                }
            }

            colors[cIdx] = r;
            colors[cIdx + 1] = g;
            colors[cIdx + 2] = b;
        }

        colorAttr.needsUpdate = true;
    }

    _projectNodesToFloor(nodes) {
        const nLen = nodes.length;
        const flatX = new Float32Array(nLen);
        const flatY = new Float32Array(nLen);
        const phaseValArr = new Float32Array(nLen);
        const phaseZ = new Float32Array(nLen);

        for (let n = 0; n < nLen; n++) {
            const node = nodes[n];
            const px = Number.isFinite(Number(node?.x))
                ? Number(node.x)
                : (Array.isArray(node?.position) ? Number(node.position[0]) || 0 : 0);
            const py = Number.isFinite(Number(node?.y))
                ? Number(node.y)
                : (Array.isArray(node?.position) ? Number(node.position[1]) || 0 : 0);
            const pz = Number.isFinite(Number(node?.z))
                ? Number(node.z)
                : (Array.isArray(node?.position) && Number.isFinite(Number(node.position[2]))
                    ? Number(node.position[2])
                    : 0);

            flatX[n] = px + pz * 0.25;
            flatY[n] = py + pz * 0.25;

            const phaseVal = Number(node?.phase);
            const validPhase = Number.isFinite(phaseVal) ? phaseVal : 0;
            phaseValArr[n] = validPhase;
            phaseZ[n] = Number.isFinite(phaseVal)
                ? Math.cos(phaseVal)
                : (Number.isFinite(Number(node?.value)) ? Number(node.value) : 1.0);
        }

        let cx = 0;
        let cy = 0;
        for (let n = 0; n < nLen; n++) {
            cx += flatX[n];
            cy += flatY[n];
        }
        cx /= nLen;
        cy /= nLen;

        let maxRadius = 0;
        for (let n = 0; n < nLen; n++) {
            const r = Math.hypot(flatX[n] - cx, flatY[n] - cy);
            if (r > maxRadius) maxRadius = r;
        }

        const targetRadius = 6.8;
        const scaleFactor = maxRadius > 1e-4 ? targetRadius / maxRadius : 1.0;
        const yStretch = 1.3;
        const maxBound = this.planeSize * 0.46;

        for (let n = 0; n < nLen; n++) {
            const ox = (flatX[n] - cx) * scaleFactor;
            const oy = (flatY[n] - cy) * scaleFactor * yStretch;
            flatX[n] = Math.max(-maxBound, Math.min(maxBound, ox));
            flatY[n] = Math.max(-maxBound, Math.min(maxBound, oy));
        }

        return { flatX, flatY, phaseValArr, phaseZ, nLen };
    }

    _evalActiveWave(modeKey, r, nx, ny, nodeIdx, rawPhase, cosPhase, t) {
        if (modeKey === 'emp') {
            const atten = Math.exp(-0.22 * r) / (1.0 + 0.35 * r);
            return atten * Math.cos(3.4 * r - 4.5 * t + rawPhase) * 1.4;
        }

        if (modeKey === 'snr') {
            const signal = 0.82 * Math.cos(2.4 * r - 2.2 * t + rawPhase) * Math.exp(-0.16 * r);
            const noise =
                0.23 *
                Math.sin(nx * 7.1 + ny * 5.7 + nodeIdx * 2.3 + t * 11.5) *
                Math.cos(ny * 6.3 - nx * 4.7 - t * 9.0);
            return (signal + noise) * 1.25;
        }

        if (modeKey === 'vacuum') {
            const zpf =
                Math.sin(7.0 * r - 7.5 * t + nodeIdx * 1.1) *
                Math.cos(4.8 * (nx - ny) + 5.8 * t) *
                Math.exp(-0.14 * r);
            return zpf * 0.45;
        }

        if (modeKey === 'interference') {
            return (
                1.15 *
                Math.sin(2.6 * r + rawPhase) *
                Math.cos(1.8 * t + nodeIdx * 0.65) *
                Math.exp(-0.18 * r)
            );
        }

        const sigma = 0.9;
        const invTwoSigmaSq = -0.5 / (sigma * sigma);
        const radiusSq = (sigma * 3.0) * (sigma * 3.0);
        if (r * r >= radiusSq) return 0;
        const animatedPhase = Math.cos(rawPhase - 2.0 * t);
        return Math.exp((r * r) * invTwoSigmaSq) * animatedPhase * 1.6;
    }

    updateCoordinates(input) {
        if (!this.geometry) return;

        const positionAttribute = this.geometry.attributes.position;
        if (!positionAttribute) return;
        const posArr = positionAttribute.array;
        const count = positionAttribute.count;
        const scale = this.zScale;

        if (Array.isArray(input) && input.length > 0 && !Array.isArray(input[0])) {
            const projected = this._projectNodesToFloor(input);
            this._projectedNodes = projected;
            this._applyActiveWaveToMesh(scale);
            return;
        }

        let data = null;
        if (input && typeof input === 'object' && 'gridPositions' in input) {
            data = input.gridPositions;
        } else if (input instanceof Float64Array || input instanceof Float32Array || Array.isArray(input)) {
            data = input;
        }
        if (!data) return;

        if (data.length === count) {
            for (let i = 0; i < count; i++) {
                const val = Number(data[i]);
                posArr[i * 3 + 2] = (Number.isFinite(val) ? val : 0) * scale;
            }
            positionAttribute.needsUpdate = true;
            this._applyZColors();
            return;
        }

        const pointCount = Math.min(count, Math.floor(data.length / 3));
        for (let i = 0; i < pointCount; i++) {
            const val = Number(data[i * 3 + 2]);
            posArr[i * 3 + 2] = (Number.isFinite(val) ? val : 0) * scale;
        }
        positionAttribute.needsUpdate = true;
        this._applyZColors();
    }

    _zeroMeshBuffers() {
        if (!this.geometry) return;

        const posAttr = this.geometry.attributes?.position;
        if (posAttr && posAttr.array) {
            const arr = posAttr.array;
            for (let i = 2; i < arr.length; i += 3) {
                arr[i] = 0;
            }
            posAttr.needsUpdate = true;
        }

        const colorAttr = this.geometry.attributes?.color;
        if (colorAttr && colorAttr.array) {
            colorAttr.array.fill(0);
            colorAttr.needsUpdate = true;
        }

        this.geometry.computeBoundingSphere();
    }

    clearModelState() {
        this._projectedNodes = null;
        this.latestModelState = null;
        this.hasHudModel = false;
        this._zeroMeshBuffers();
    }

    _logNodeIngress(methodName, count, meta = {}) {
        if (count >= 6 || meta.type !== 'SYNC_FROM_HUD') {
            console.groupCollapsed(`[CH-02 ${methodName}] count=${count} type=${meta.type ?? 'n/a'} source=${meta.source ?? 'n/a'}`);
            console.log('meta:', meta);
            console.trace('caller stack');
            console.groupEnd();
        }
    }

    _applyActiveWaveToMesh(scale = this.zScale) {
        if (!this.geometry || !this._projectedNodes) return;

        this._zeroMeshBuffers();

        const posAttr = this.geometry.attributes.position;
        if (!posAttr) return;
        const posArr = posAttr.array;
        const count = posAttr.count;

        const { flatX, flatY, phaseValArr, phaseZ, nLen } = this._projectedNodes;
        const modeKey = this.activeWaveKey;
        const t = this._rippleTime;
        const maxCutSq = 9.5 * 9.5;

        for (let i = 0; i < count; i++) {
            const vx = posArr[i * 3];
            const vy = posArr[i * 3 + 1];
            let zSum = 0;

            for (let n = 0; n < nLen; n++) {
                const dx = vx - flatX[n];
                const dy = vy - flatY[n];
                const d2 = dx * dx + dy * dy;
                if (d2 < maxCutSq) {
                    const r = Math.sqrt(d2);
                    zSum += this._evalActiveWave(
                        modeKey,
                        r,
                        flatX[n],
                        flatY[n],
                        n,
                        phaseValArr[n],
                        phaseZ[n],
                        t
                    );
                }
            }

            posArr[i * 3 + 2] = zSum * scale;
        }

        posAttr.needsUpdate = true;
        this._applyZColors();
    }

    animate() {
        requestAnimationFrame(() => this.animate());
        const now = performance.now();
        const dt = Math.min(0.05, Math.max(0, (now - this._lastAnimMs) / 1000));
        this._lastAnimMs = now;

        const spec = this._getWaveSpec();
        if (spec.animated && this._projectedNodes && dt > 0) {
            this._rippleTime += dt;
            this._applyActiveWaveToMesh(this.zScale);
        }

        if (this.renderer && this.scene && this.camera) {
            this.renderer.render(this.scene, this.camera);
        }
    }

    resize() {
        if (!this.renderer || !this.camera) return;

        const targetEl = this.container || (this.canvas && this.canvas.parentElement) || this.canvas;
        if (!targetEl) return;

        const panel = this.container?.querySelector('#lattice-controls-panel');
        const panelW = panel ? panel.getBoundingClientRect().width : 0;
        const rect = targetEl.getBoundingClientRect ? targetEl.getBoundingClientRect() : null;
        const width = Math.max(1, Math.floor(((rect && rect.width) || targetEl.clientWidth || 1) - panelW));
        const height = Math.max(1, Math.floor((rect && rect.height) || targetEl.clientHeight || 1));

        if (width === this._lastW && height === this._lastH) return;
        this._lastW = width;
        this._lastH = height;

        this.renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
        this.camera.aspect = width / height;
        this.camera.updateProjectionMatrix();
        this.renderer.setSize(width, height, false);
    }

    connect(url = '/ws/telemetry') {
        if (this.ws) {
            try {
                this.ws.onclose = null;
                this.ws.close();
            } catch (_) { }
        }

        const protocol = window.location.protocol === 'https:' ? 'wss:' : 'ws:';
        const wsUrl = url.startsWith('ws') ? url : `${protocol}//${window.location.host}${url}`;

        this.ws = new WebSocket(wsUrl);
        this.ws.binaryType = 'arraybuffer';

        this.ws.onmessage = (event) => {
            if (typeof event.data === 'string') {
                try {
                    const payload = JSON.parse(event.data);
                    const ch02 = payload?.projection?.channel === 'CH-02'
                        ? payload.projection
                        : payload?.projections?.['CH-02'];

                    if (ch02 && Array.isArray(ch02.nodes) && ch02.nodes.length > 0) {
                        this.isServerDriven = true;
                        this.setModelState({
                            type: 'WS_TELEMETRY',
                            source: 'MAIN_HUD_WS',
                            nodes: ch02.nodes,
                            edges: Array.isArray(ch02.edges) ? ch02.edges : [],
                        });
                    }
                } catch (err) {
                    console.warn('[TopologyMeshViewer] Failed to parse WS JSON frame:', err);
                }
                return;
            }

            if (event.data instanceof ArrayBuffer) {
                this.isServerDriven = true;
                const floatData = new Float32Array(event.data);
                this.updateCoordinates(floatData);
            }
        };

        this.ws.onerror = (error) => {
            console.error('[CH-02] WebSocket error:', error);
        };
        this.ws.onclose = () => {
            setTimeout(() => this.connect(url), 3000);
        };
    }
}

if (typeof window !== 'undefined') {
    window.TopologyMeshViewer = TopologyMeshViewer;
}