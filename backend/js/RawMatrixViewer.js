function resolveThree() {
    if (typeof window !== 'undefined' && window.THREE) return window.THREE;
    if (typeof THREE !== 'undefined') return THREE;
    return null;
}

function createTextSprite(THREE, text, colorHex = '#00ffcc', bgHex = 'rgba(5, 8, 8, 0.85)') {
    const canvas = document.createElement('canvas');
    canvas.width = 512;
    canvas.height = 96;
    const ctx = canvas.getContext('2d');
    if (ctx) {
        ctx.fillStyle = bgHex;
        ctx.fillRect(0, 0, canvas.width, canvas.height);
        ctx.strokeStyle = colorHex;
        ctx.lineWidth = 3;
        ctx.strokeRect(4, 4, canvas.width - 8, canvas.height - 8);
        ctx.fillStyle = colorHex;
        ctx.font = 'bold 28px "Courier New", monospace';
        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';
        ctx.fillText(text, canvas.width * 0.5, canvas.height * 0.52);
    }
    const texture = new THREE.CanvasTexture(canvas);
    texture.needsUpdate = true;
    const material = new THREE.SpriteMaterial({
        map: texture,
        transparent: true,
        depthTest: false,
    });
    const sprite = new THREE.Sprite(material);
    sprite.scale.set(9.5, 1.8, 1);
    return sprite;
}

export class RawMatrixViewer {
    constructor(container, options = {}) {
        this.container = typeof container === 'string' ? document.getElementById(container) : container;
        if (!this.container) {
            console.error('[CH-03] Container element not found.');
            return;
        }

        this.currentData = null;
        this.prevSliceData = null;
        this.deltaMap = null;
        this.baseMatrix = null;
        this.gridSize = 32;
        this.futureSlicesCount = 30;
        this.pastSlicesCount = 30;
        this.numSlices = 61; // 30 future + 1 present (Z=30) + 30 past
        this.currentZ = 30; // index 30 = PRESENT 2D gate in center of 61 slices
        this.isHueMode = true;
        this.viewMode = '3d';
        this.numberFormat = 'float';
        this._lastPayload = null;
        this._contextModelId = null;
        this._unsubscribeStream = null;
        this.lastSeq = -1;
        this.lastStep = -1;
        this.lastTimestampSec = null;
        this.dtSeconds = 0.05;
        this.hasRealTimestamps = false;
        this.activeNodesCount = null;
        this.coupledMask = null;
        this.slicePeakAbs = 1.0;
        this.displayScale = 1.0;
        this._fallbackCanvas = null;

        // Discrete slice film-reel state: each entry holds a static snapshot + frameId
        this.filmFrames = [];
        this.frameCounter = 0;

        this._three = {
            scene: null,
            camera: null,
            renderer: null,
            mesh: null,
            axisGroup: null,
            cellMap: [],
            raycaster: null,
            pointer: null,
            rafId: null,
            isDragging: false,
            lastX: 0,
            lastY: 0,
            yaw: 0.55,
            pitch: 0.38,
            distance: 38,
            builtN: 0,
            builtZ: 0,
        };

        this.renderLayout();
        this.initThreeScene();
        this.initListeners();

        const v3Channel = typeof BroadcastChannel !== 'undefined'
            ? new BroadcastChannel('hte_unified_telemetry_v3')
            : null;
        if (v3Channel) {
            v3Channel.onmessage = (event) => {
                const frame = event?.data;
                if (!frame || typeof frame !== 'object') return;
                if (frame.projections && frame.projections['CH-03']) {
                    this.update({
                        ...frame,
                        projection: frame.projections['CH-03'],
                    });
                } else if (frame.projection?.matrix) {
                    this.update(frame);
                }
            };
        }

        const legacyChannel = typeof BroadcastChannel !== 'undefined'
            ? new BroadcastChannel('holographic_telemetry_channel')
            : null;
        if (legacyChannel) {
            legacyChannel.onmessage = (event) => {
                const data = event?.data;
                if (!data || typeof data !== 'object') return;
                if (typeof this.lastSeq === 'number' && this.lastSeq >= 0) return;
                if ((data.type === 'hud_update' || data.type === 'hud_model_state') && Array.isArray(data.nodes)) {
                    this.update(data);
                }
            };
        }

        if (options.streamClient) {
            this.bindStreamClient(options.streamClient);
        }
    }

    _(selector) {
        return this.container ? this.container.querySelector(selector) : null;
    }

    getCenterSliceIndex() {
        return this.futureSlicesCount; // 30 when 30 future + 1 present + 30 past = 61
    }

    bindStreamClient(streamClient) {
        if (!streamClient || typeof streamClient.on !== 'function') return;
        if (typeof this._unsubscribeStream === 'function') {
            this._unsubscribeStream();
        }
        this._unsubscribeStream = streamClient.on('CH-03', (payload) => {
            if (payload) {
                this.update(payload);
            }
        });
    }

    renderLayout() {
        const mid = this.getCenterSliceIndex();
        const maxIdx = Math.max(0, this.numSlices - 1);

        this.container.innerHTML = `
        <div class="matrix-app-container" style="display: flex; flex-direction: column; height: 100%; width: 100%; min-height: 0; padding: 10px; box-sizing: border-box; background: #050808; font-family: 'Courier New', Courier, monospace; color: #00ffcc;">
            
            <!-- Top Header & Format / View Toolbar -->
            <div class="matrix-header" style="display: flex; flex-wrap: wrap; align-items: center; justify-content: space-between; gap: 6px 10px; margin-bottom: 10px; border-bottom: 1px solid #00ffcc33; padding-bottom: 8px; flex-shrink: 0;">
                <div style="display: flex; flex-direction: column; gap: 2px; min-width: 0; flex: 1 1 220px;">
                    <div style="font-size: 13px; letter-spacing: 2px; color: #00ffcc; white-space: nowrap; overflow: hidden; text-overflow: ellipsis;">
                        CH-03 // TENSOR MATRIX INSPECTOR // INVARIANT LAB
                    </div>
                    <div id="matrixMetaBar" style="font-size: 10px; color: #00ffcc99; letter-spacing: 0.5px; white-space: nowrap; overflow: hidden; text-overflow: ellipsis;">
                        AWAITING MATRIX STREAM
                    </div>
                </div>
                <div class="controls-toolbar" style="display: flex; flex-wrap: wrap; align-items: center; justify-content: flex-end; gap: 5px; flex: 0 1 auto;">
                    <span style="font-size: 10px; color: #ff00ff; letter-spacing: 1px; margin-right: 2px;">FORMAT:</span>
                    <button type="button" class="hud-btn" id="formatHex" style="background: transparent; border: 1px solid #00ffcc; color: #00ffcc; padding: 3px 7px; font-size: 10px; font-family: monospace; cursor: pointer;">HEX</button>
                    <button type="button" class="hud-btn active" id="formatFloatBtn" style="background: #00ffcc; border: 1px solid #00ffcc; color: #000; padding: 3px 7px; font-size: 10px; font-family: monospace; cursor: pointer;">FLOAT32</button>
                    <button type="button" class="hud-btn" id="formatSciBtn" style="background: transparent; border: 1px solid #00ffcc; color: #00ffcc; padding: 3px 7px; font-size: 10px; font-family: monospace; cursor: pointer;">SCIENTIFIC</button>
                    <span style="width: 1px; height: 14px; background: #00ffcc33; margin: 0 2px;"></span>
                    <button type="button" class="hud-btn" id="view2dBtn" style="background: transparent; border: 1px solid #00ffcc; color: #00ffcc; padding: 3px 7px; font-size: 10px; font-family: monospace; cursor: pointer;">2D</button>
                    <button type="button" class="hud-btn active" id="view3dBtn" style="background: #00ffcc; border: 1px solid #00ffcc; color: #000; padding: 3px 7px; font-size: 10px; font-family: monospace; cursor: pointer;">3D</button>
                </div>
            </div>

            <!-- Main Workspace Body -->
            <div style="display: flex; flex: 1; min-height: 0; gap: 12px; overflow: hidden;">
                
                <!-- Left Sidebar: Metrics & Controls -->
                <div style="width: 235px; display: flex; flex-direction: column; gap: 8px; flex-shrink: 0; overflow-y: auto; padding-right: 4px;">
                    
                    <!-- Metric Cards -->
                    <div style="background: #00ffcc08; border: 1px solid #00ffcc33; padding: 7px 9px;">
                        <div style="font-size: 9px; color: #00ffcc88; letter-spacing: 1px;">Frobenius Norm</div>
                        <div id="metricNorm" style="font-size: 14px; color: #ff00ff; font-weight: bold; margin-top: 2px;">0.0000</div>
                    </div>
                    <div style="background: #00ffcc08; border: 1px solid #00ffcc33; padding: 7px 9px;">
                        <div style="font-size: 9px; color: #00ffcc88; letter-spacing: 1px;">Matrix Trace</div>
                        <div id="metricTrace" style="font-size: 14px; color: #ff00ff; font-weight: bold; margin-top: 2px;">0.0000</div>
                    </div>
                    <div style="background: #00ffcc08; border: 1px solid #00ffcc33; padding: 7px 9px;">
                        <div style="font-size: 9px; color: #00ffcc88; letter-spacing: 1px;">Sparsity Density</div>
                        <div id="metricSparsity" style="font-size: 14px; color: #00ffcc; font-weight: bold; margin-top: 2px;">0.0%</div>
                    </div>
                    <div style="background: #00ffcc08; border: 1px solid #00ffcc33; padding: 7px 9px;">
                        <div style="font-size: 9px; color: #00ffcc88; letter-spacing: 1px;">Peak Amplitude (Min / Max)</div>
                        <div id="metricMinMax" style="font-size: 13px; color: #ff00ff; font-weight: bold; margin-top: 2px;">0.00 / 0.00</div>
                        <div id="metricPeakCoord" style="font-size: 9px; color: #00ffccaa; margin-top: 2px;">Peak @ (-, -) · Active N: -</div>
                    </div>
                    <div style="background: #00ffcc08; border: 1px solid #00ffcc33; padding: 7px 9px;">
                        <div style="font-size: 9px; color: #00ffcc88; letter-spacing: 1px;">Cell Probe</div>
                        <div id="matrixCellProbe" style="font-size: 10px; color: #00ffcc; margin-top: 2px; white-space: nowrap; overflow: hidden; text-overflow: ellipsis;">Hover cell to inspect (r, c)</div>
                    </div>

                    <!-- Spatial Z-Slice Filter -->
                    <div style="background: #00ffcc08; border: 1px solid #00ffcc33; padding: 7px 9px;">
                        <div style="font-size: 9px; color: #00ffcc88; letter-spacing: 1px; margin-bottom: 4px;">Film Gate Slice (Z=30 Present)</div>
                        <input type="range" id="zSlicerRange" min="0" max="${maxIdx}" value="${mid}" style="width: 100%; accent-color: #00ffcc; cursor: pointer; margin: 0;">
                        <div id="zSliceVal" style="font-size: 10px; color: #ff00ff; margin-top: 3px;">Z: ${mid} / ${maxIdx} · PRESENT (0.00s)</div>
                    </div>

                    <!-- A/B Mode Toggle Button -->
                    <div style="background: #ff00ff08; border: 1px solid #ff00ff44; padding: 7px 9px;">
                        <div style="font-size: 9px; color: #ff00ffaa; letter-spacing: 1px; margin-bottom: 4px;">Visual Shader Mode</div>
                        <button type="button" id="modeToggleBtn" style="width: 100%; background: transparent; border: 1px solid #ff00ff; color: #ff00ff; padding: 5px; font-family: monospace; font-size: 10px; cursor: pointer; letter-spacing: 0.8px;">Mode: Full Hue Heatmap (B)</button>
                    </div>

                    <!-- Color Index / Legend Reference -->
                    <div style="background: #00ffcc08; border: 1px solid #00ffcc33; padding: 7px 9px;">
                        <div style="font-size: 9px; color: #00ffcc88; letter-spacing: 1px; margin-bottom: 4px;">Color Index Reference</div>
                        <div style="height: 10px; width: 100%; background: linear-gradient(to right, #00b4ff, #050808, #00ffaa); border: 1px solid #00ffcc44; margin-bottom: 3px;"></div>
                        <div style="display: flex; justify-content: space-between; font-size: 9px; color: #00ffccaa;">
                            <span>(-Neg)</span>
                            <span>(Zero)</span>
                            <span>(+Pos)</span>
                        </div>
                        <div id="matrixScaleRange" style="display: flex; justify-content: space-between; font-size: 9px; color: #ff00ffcc; margin-top: 3px;">
                            <span>MIN: 0.000</span>
                            <span>MAX: 0.000</span>
                        </div>
                    </div>

                </div>

                <!-- Right Viewport: 2D / 3D Matrix Render Area -->
                <div id="matrix-render-viewport" style="position: relative; flex: 1; min-width: 0; min-height: 0; background: #020404; border: 1px solid #00ffcc33; overflow: hidden; box-sizing: border-box;">
                    <div id="matrix-3d-host" style="width: 100%; height: 100%;"></div>

                    <div id="matrixBottomAxisDesc" style="position: absolute; left: 10px; bottom: 10px; pointer-events: none; background: rgba(5, 8, 8, 0.85); border: 1px solid #00ffcc33; padding: 5px 8px; font-size: 10px; color: #00ffaa;">
                        FILM STRIP Z-AXIS: FUTURE GHOST → [PRESENT 2D GATE] → PAST GHOST → EXIT
                    </div>

                    <div id="matrixCellOverlay" style="position: absolute; right: 10px; bottom: 10px; pointer-events: none; background: rgba(5, 8, 8, 0.85); border: 1px solid #00ffcc44; padding: 5px 8px; font-size: 10px; color: #00ffcc;">
                        VIEW: 3D FILM STRIP (${this.numSlices} SLICES) · FUTURE → PRESENT (Z=${mid}) → PAST
                    </div>
                </div>

            </div>
        </div>
        `;
    }

    formatCellValue(val, compact = false) {
        const safe = Number.isFinite(val) ? val : 0.0;
        if (this.numberFormat === 'hex') {
            const intVal = Math.abs(Math.round(safe * 100)) & 0xFFFF;
            return '0x' + intVal.toString(16).toUpperCase().padStart(4, '0');
        }
        if (this.numberFormat === 'sci') {
            return compact ? `${safe.toFixed(1)}` : `⟨ψ|${safe.toFixed(2)}⟩`;
        }
        return compact ? safe.toFixed(1) : safe.toFixed(3);
    }

    formatRelativeTime(offsetSteps) {
        if (Math.abs(offsetSteps) === 0) return '0.00s';
        const prefix = this.hasRealTimestamps ? '' : '~';
        const sec = offsetSteps * this.dtSeconds;
        return `${prefix}${sec >= 0 ? '+' : ''}${sec.toFixed(2)}s`;
    }

    formatSliceLabel(zIdx) {
        const center = this.getCenterSliceIndex();
        const maxIdx = Math.max(0, this.numSlices - 1);
        const relOffset = zIdx - center;
        const tStr = this.formatRelativeTime(relOffset);
        if (relOffset === 0) return `Z: ${zIdx} / ${maxIdx} · PRESENT (0.00s)`;
        if (relOffset < 0) return `Z: ${zIdx} / ${maxIdx} · FUTURE (${tStr})`;
        return `Z: ${zIdx} / ${maxIdx} · PAST (${tStr})`;
    }

    updateAxisTimeGuide() {
        const descEl = this._('#matrixBottomAxisDesc');
        if (!descEl) return;
        const center = this.getCenterSliceIndex();
        const maxIdx = Math.max(0, this.numSlices - 1);
        const halfSpanSec = (center * this.dtSeconds).toFixed(2);
        const prefix = this.hasRealTimestamps ? '' : '~';
        if (this.viewMode === '2d') {
            descEl.textContent = `2D PRESENT GATE · Z=${this.currentZ}/${maxIdx} (${this.formatSliceLabel(this.currentZ)}) · ROWS=i · COLS=j`;
        } else {
            descEl.textContent = `FILM STRIP Z-AXIS (${this.numSlices} SLICES): FUTURE GHOST (${prefix}+${halfSpanSec}s) → [PRESENT 2D GATE] → PAST GHOST (${prefix}-${halfSpanSec}s) → EXIT`;
        }
    }

    syncAxisLabels3D(THREE, halfZ, spanXY) {
        if (!THREE || !this._three.scene) return;
        if (this._three.axisGroup) {
            this._three.scene.remove(this._three.axisGroup);
            this._three.axisGroup = null;
        }

        const group = new THREE.Group();
        const lineMat = new THREE.LineBasicMaterial({ color: 0x00ffcc, transparent: true, opacity: 0.45 });
        const lineGeo = new THREE.BufferGeometry().setFromPoints([
            new THREE.Vector3(0, -spanXY * 0.62, -halfZ - 2.0),
            new THREE.Vector3(0, -spanXY * 0.62, halfZ + 2.0),
        ]);
        group.add(new THREE.Line(lineGeo, lineMat));

        const futureSprite = createTextSprite(THREE, 'FUTURE GHOST (30) →', '#66ccff');
        futureSprite.position.set(0, -spanXY * 0.68, halfZ + 3.8);
        group.add(futureSprite);

        const presentSprite = createTextSprite(THREE, '● PRESENT (2D GATE)', '#00ffaa');
        presentSprite.position.set(0, spanXY * 0.68, 0);
        group.add(presentSprite);

        const pastSprite = createTextSprite(THREE, '← PAST GHOST (30) → EXIT', '#cc88ff');
        pastSprite.position.set(0, -spanXY * 0.68, -halfZ - 3.8);
        group.add(pastSprite);

        this._three.scene.add(group);
        this._three.axisGroup = group;
    }

    initThreeScene() {
        const host = this._('#matrix-3d-host');
        if (!host) return;

        const THREE = resolveThree();
        if (!THREE) {
            this.initCanvasFallback(host);
            return;
        }

        const width = Math.max(1, host.clientWidth || 640);
        const height = Math.max(1, host.clientHeight || 480);

        const scene = new THREE.Scene();
        scene.background = new THREE.Color(0x020404);

        const camera = new THREE.PerspectiveCamera(45, width / height, 0.1, 800);
        const renderer = new THREE.WebGLRenderer({ antialias: true, powerPreference: 'high-performance' });
        renderer.setSize(width, height);
        renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
        host.innerHTML = '';
        host.appendChild(renderer.domElement);

        scene.add(new THREE.AmbientLight(0xffffff, 0.85));
        const dirLight = new THREE.DirectionalLight(0x00ffcc, 0.72);
        dirLight.position.set(18, 28, 28);
        scene.add(dirLight);

        const fillLight = new THREE.DirectionalLight(0xff00ff, 0.22);
        fillLight.position.set(-18, -12, 16);
        scene.add(fillLight);

        this._three.scene = scene;
        this._three.camera = camera;
        this._three.renderer = renderer;
        this._three.raycaster = new THREE.Raycaster();
        this._three.pointer = new THREE.Vector2(-99, -99);

        this.updateCameraPose();

        if (typeof ResizeObserver !== 'undefined') {
            new ResizeObserver(() => {
                if (!host || !this._three.renderer || !this._three.camera) return;
                const w = Math.max(1, host.clientWidth);
                const h = Math.max(1, host.clientHeight);
                this._three.camera.aspect = w / h;
                this._three.camera.updateProjectionMatrix();
                this._three.renderer.setSize(w, h);
                if (this._fallbackCanvas && this.currentData) {
                    this.renderCanvasFallback(this.currentData);
                }
            }).observe(host);
        }

        renderer.domElement.addEventListener('pointerdown', (e) => {
            if (this.viewMode === '3d') {
                this._three.isDragging = true;
                this._three.lastX = e.clientX;
                this._three.lastY = e.clientY;
            }
        });

        window.addEventListener('pointerup', () => {
            this._three.isDragging = false;
        });

        renderer.domElement.addEventListener('pointermove', (e) => {
            const rect = renderer.domElement.getBoundingClientRect();
            this._three.pointer.x = ((e.clientX - rect.left) / Math.max(1, rect.width)) * 2 - 1;
            this._three.pointer.y = -((e.clientY - rect.top) / Math.max(1, rect.height)) * 2 + 1;

            if (this.viewMode === '3d' && this._three.isDragging) {
                const dx = e.clientX - this._three.lastX;
                const dy = e.clientY - this._three.lastY;
                this._three.lastX = e.clientX;
                this._three.lastY = e.clientY;
                this._three.yaw -= dx * 0.008;
                this._three.pitch = Math.max(-1.35, Math.min(1.35, this._three.pitch + dy * 0.008));
                this.updateCameraPose();
            }

            this.inspectHoveredCell(e.clientX, e.clientY);
        });

        renderer.domElement.addEventListener('wheel', (e) => {
            e.preventDefault();
            this._three.distance = Math.max(6, Math.min(200, this._three.distance + e.deltaY * 0.025));
            this.updateCameraPose();
        }, { passive: false });

        const loop = () => {
            this._three.rafId = requestAnimationFrame(loop);
            if (this._three.renderer && this._three.scene && this._three.camera) {
                this._three.renderer.render(this._three.scene, this._three.camera);
            }
        };
        loop();
    }

    initCanvasFallback(host) {
        const canvas = document.createElement('canvas');
        canvas.style.width = '100%';
        canvas.style.height = '100%';
        canvas.style.display = 'block';
        host.innerHTML = '';
        host.appendChild(canvas);
        this._fallbackCanvas = canvas;

        const syncSize = () => {
            const rect = host.getBoundingClientRect();
            const dpr = Math.min(window.devicePixelRatio || 1, 2);
            canvas.width = Math.max(1, Math.floor(rect.width * dpr));
            canvas.height = Math.max(1, Math.floor(rect.height * dpr));
            if (this.currentData) this.renderCanvasFallback(this.currentData);
        };
        syncSize();
        if (typeof ResizeObserver !== 'undefined') {
            new ResizeObserver(syncSize).observe(host);
        }

        canvas.addEventListener('pointerdown', (e) => {
            if (this.viewMode === '3d') {
                this._three.isDragging = true;
                this._three.lastX = e.clientX;
                this._three.lastY = e.clientY;
            }
        });
        window.addEventListener('pointerup', () => {
            this._three.isDragging = false;
        });
        canvas.addEventListener('pointermove', (e) => {
            if (this.viewMode === '3d' && this._three.isDragging) {
                const dx = e.clientX - this._three.lastX;
                const dy = e.clientY - this._three.lastY;
                this._three.lastX = e.clientX;
                this._three.lastY = e.clientY;
                this._three.yaw -= dx * 0.008;
                this._three.pitch = Math.max(0.15, Math.min(1.25, this._three.pitch + dy * 0.008));
                if (this.currentData) this.renderCanvasFallback(this.currentData);
            }
        });
    }

    getSliceProjectorGain(distFromPresent) {
        if (distFromPresent === 0) return 1.0;
        const falloffSpan = Math.max(6, this.futureSlicesCount * 0.45);
        const t = Math.min(1, distFromPresent / falloffSpan);
        return Math.max(0.22, 1.0 - 0.78 * (t * t));
    }

    renderCanvasFallback(data) {
        const canvas = this._fallbackCanvas;
        if (!canvas || !data) return;
        const ctx = canvas.getContext('2d');
        if (!ctx) return;

        const W = canvas.width;
        const H = canvas.height;
        const dpr = Math.min(window.devicePixelRatio || 1, 2);
        ctx.clearRect(0, 0, W, H);
        ctx.fillStyle = '#020404';
        ctx.fillRect(0, 0, W, H);

        const N = this.gridSize;
        const Z = this.numSlices;
        const sliceSize = N * N;
        const activeZ = Math.min(this.currentZ, Math.max(0, Z - 1));
        const scaleDenom = Math.max(this.displayScale || this.slicePeakAbs || 1e-4, 1e-4);

        if (this.viewMode === '2d') {
            const pad = 24 * dpr;
            const gridPx = Math.max(48, Math.min(W, H) - pad * 2);
            const cellPx = gridPx / N;
            const ox = (W - gridPx) * 0.5;
            const oy = (H - gridPx) * 0.5;
            const startIdx = activeZ * sliceSize;
            const compact = N > 16 || this.numberFormat === 'sci';
            const fontPx = Math.max(7 * dpr, Math.min(13 * dpr, cellPx * (this.numberFormat === 'hex' ? 0.25 : 0.34)));
            const view2dTrim = 0.875; // ~12.5% reduction on 2D peak flash/brightness

            ctx.font = `${Math.round(fontPx)}px "Courier New", monospace`;
            ctx.textAlign = 'center';
            ctx.textBaseline = 'middle';

            for (let r = 0; r < N; r++) {
                for (let c = 0; c < N; c++) {
                    const idx = r * N + c;
                    const val = Number(data[startIdx + idx]) || 0;
                    const absVal = Math.abs(val);
                    const vis = absVal < 1e-6 ? 0 : Math.min(1, Math.max(0.26, Math.pow(Math.min(1, absVal / scaleDenom), 0.72)));
                    const hue = val >= 0 ? Math.round(165 - vis * 45) : Math.round(205 + vis * 75);
                    const cx = ox + c * cellPx;
                    const cy = oy + r * cellPx;

                    ctx.fillStyle = absVal < 1e-6
                        ? 'rgba(10, 22, 24, 0.72)'
                        : (this.isHueMode
                            ? `hsla(${hue}, ${Math.round(68 + vis * 26)}%, ${Math.round((22 + vis * 30) * view2dTrim)}%, ${(0.36 + vis * 0.6 * view2dTrim).toFixed(2)})`
                            : `hsla(168, 100%, ${Math.round((20 + vis * 34) * view2dTrim)}%, ${(0.34 + vis * 0.6 * view2dTrim).toFixed(2)})`);
                    ctx.fillRect(cx + 0.5, cy + 0.5, Math.max(1, cellPx - 1), Math.max(1, cellPx - 1));

                    if (cellPx >= 14 * dpr) {
                        ctx.fillStyle = absVal < 1e-6
                            ? 'rgba(165, 220, 215, 0.48)'
                            : (vis >= 0.74 ? '#040808' : '#f4ffff');
                        ctx.fillText(this.formatCellValue(val, compact), cx + cellPx * 0.5, cy + cellPx * 0.5);
                    }
                }
            }
            return;
        }

        const cosY = Math.cos(this._three.yaw);
        const sinY = Math.sin(this._three.yaw);
        const tilt = Math.max(0.25, Math.min(1.1, this._three.pitch));
        const scale = (Math.min(W, H) / (N * 2.55)) * 1.75;
        const halfN = (N - 1) * 0.5;
        const halfZ = (Z - 1) * 0.5;

        for (let z = Z - 1; z >= 0; z--) {
            const zOffset = z * sliceSize;
            const distFromPresent = Math.abs(z - activeZ);
            const isPresent = distFromPresent === 0;
            const gain = this.getSliceProjectorGain(distFromPresent);
            const wz = (z - halfZ) * 0.52;

            for (let r = 0; r < N; r++) {
                const wy = (halfN - r);
                for (let c = 0; c < N; c++) {
                    const localIdx = r * N + c;
                    const val = Number(data[zOffset + localIdx]) || 0;
                    const absVal = Math.abs(val);

                    const wx = (c - halfN);
                    const rx = wx * cosY - wz * sinY;
                    const rz = wx * sinY + wz * cosY;
                    const sx = W * 0.5 + rx * scale;
                    const sy = H * 0.52 - (wy * Math.cos(tilt) - rz * Math.sin(tilt)) * scale;

                    const vis = absVal < 1e-6 ? 0 : Math.min(1, Math.max(0.24, Math.pow(Math.min(1, absVal / scaleDenom), 0.72)));
                    const boxSize = Math.max(1.5, scale * (0.24 + vis * 0.56) * (isPresent ? 1.0 : 0.72));
                    const hue = val >= 0 ? Math.round(165 - vis * 45) : Math.round(205 + vis * 75);
                    const alpha = isPresent ? 0.92 : Math.min(0.4, gain * 0.4);

                    ctx.fillStyle = absVal < 1e-6
                        ? `rgba(12, 26, 28, ${(alpha * 0.35).toFixed(3)})`
                        : (this.isHueMode
                            ? `hsla(${hue}, 80%, ${Math.round(20 + vis * 28 * gain)}%, ${alpha.toFixed(3)})`
                            : `hsla(168, 92%, ${Math.round(19 + vis * 28 * gain)}%, ${alpha.toFixed(3)})`);
                    ctx.fillRect(sx - boxSize * 0.5, sy - boxSize * 0.5, boxSize, boxSize);
                }
            }
        }
    }

    updateCameraPose() {
        const { camera, distance, yaw, pitch } = this._three;
        if (!camera) return;

        const span = Math.max(28, Math.max(this.gridSize, this.numSlices * 0.48) * 1.6);
        if (this.viewMode === '2d') {
            camera.position.set(0, 0, Math.max(span * 1.25, distance));
            camera.up.set(0, 1, 0);
            camera.lookAt(0, 0, 0);
            return;
        }

        const effectiveDist = Math.max(span * 0.85, distance * 0.85);
        const cosPitch = Math.cos(pitch);
        const x = effectiveDist * cosPitch * Math.sin(yaw);
        const y = effectiveDist * Math.sin(pitch);
        const z = effectiveDist * cosPitch * Math.cos(yaw);
        camera.position.set(x, y, z);
        camera.up.set(0, 1, 0);
        camera.lookAt(0, 0, 0);
    }

    inspectHoveredCell(clientX, clientY) {
        const { raycaster, pointer, camera, mesh, cellMap } = this._three;
        const probeEl = this._('#matrixCellProbe');
        const overlayEl = this._('#matrixCellOverlay');
        if (!raycaster || !pointer || !camera || !mesh || !cellMap.length) return;

        raycaster.setFromCamera(pointer, camera);
        const hits = raycaster.intersectObject(mesh, false);
        if (!hits.length || hits[0].instanceId === undefined) return;

        const meta = cellMap[hits[0].instanceId];
        if (!meta) return;

        const center = this.getCenterSliceIndex();
        const relOffset = meta.z - center;
        const temporalRole = relOffset === 0 ? 'PRESENT' : (relOffset < 0 ? 'FUTURE' : 'PAST');
        const tLabel = this.formatRelativeTime(relOffset);
        const isCoupled = Boolean(this.coupledMask && this.coupledMask[meta.r] && this.coupledMask[meta.c]);
        const tag = isCoupled ? 'EDGE' : 'FIELD';
        const formatted = this.formatCellValue(meta.val, false);
        const exact = Number.isFinite(meta.val) ? meta.val.toFixed(4) : '0.0000';
        const frameTag = meta.frameId !== undefined ? `F#${meta.frameId}` : `Z=${meta.z}`;

        if (probeEl) {
            probeEl.textContent = `(${meta.r}, ${meta.c}) ${frameTag} ${temporalRole} [${tLabel}] ${tag}: ${exact}`;
        }
        if (overlayEl) {
            overlayEl.textContent = `VIEW: ${this.viewMode.toUpperCase()} (${this.numSlices} SLICES) · (${meta.r}, ${meta.c}) ${frameTag} ${temporalRole} (${tLabel}) · ${formatted}`;
            if (clientX !== undefined && clientY !== undefined) {
                overlayEl.dataset.lastHit = `${meta.r},${meta.c},${meta.z}`;
            }
        }
    }

    setViewMode(mode) {
        const nextMode = mode === '2d' ? '2d' : '3d';
        this.viewMode = nextMode;

        const btn2d = this._('#view2dBtn');
        const btn3d = this._('#view3dBtn');
        [btn2d, btn3d].forEach((btn) => {
            if (!btn) return;
            const active = (btn === btn2d && nextMode === '2d') || (btn === btn3d && nextMode === '3d');
            btn.classList.toggle('active', active);
            btn.style.background = active ? '#00ffcc' : 'transparent';
            btn.style.color = active ? '#000' : '#00ffcc';
        });

        this.updateAxisTimeGuide();
        this.updateCameraPose();
        if (this.currentData) {
            this.renderGrid(this.currentData);
        }
    }

    initListeners() {
        const slider = this._('#zSlicerRange');
        if (slider) {
            slider.addEventListener('input', (e) => {
                this.setZSlice(parseInt(e.target.value, 10));
            });
        }

        const modeBtn = this._('#modeToggleBtn');
        if (modeBtn) {
            modeBtn.addEventListener('click', () => {
                this.toggleColorMode();
                modeBtn.textContent = this.isHueMode
                    ? 'Mode: Full Hue Heatmap (B)'
                    : 'Mode: Monochrome Sweep (A)';
            });
        }

        const btnHex = this._('#formatHex');
        const btnFloat = this._('#formatFloatBtn');
        const btnSci = this._('#formatSciBtn');
        const btn2d = this._('#view2dBtn');
        const btn3d = this._('#view3dBtn');

        const updateFormatButtons = (activeBtn) => {
            [btnHex, btnFloat, btnSci].forEach((b) => {
                if (!b) return;
                b.classList.remove('active');
                b.style.background = 'transparent';
                b.style.color = '#00ffcc';
            });
            if (activeBtn) {
                activeBtn.classList.add('active');
                activeBtn.style.background = '#00ffcc';
                activeBtn.style.color = '#000';
            }
        };

        if (btnFloat) updateFormatButtons(btnFloat);

        if (btnHex) {
            btnHex.addEventListener('click', () => {
                this.numberFormat = 'hex';
                updateFormatButtons(btnHex);
                if (this.currentData) this.renderGrid(this.currentData);
            });
        }

        if (btnFloat) {
            btnFloat.addEventListener('click', () => {
                this.numberFormat = 'float';
                updateFormatButtons(btnFloat);
                if (this.currentData) this.renderGrid(this.currentData);
            });
        }

        if (btnSci) {
            btnSci.addEventListener('click', () => {
                this.numberFormat = 'sci';
                updateFormatButtons(btnSci);
                if (this.currentData) this.renderGrid(this.currentData);
            });
        }

        if (btn2d) {
            btn2d.addEventListener('click', () => this.setViewMode('2d'));
        }

        if (btn3d) {
            btn3d.addEventListener('click', () => this.setViewMode('3d'));
        }
    }

    setContextModel(modelId) {
        this._contextModelId = modelId || null;
        this.updateMetaHeader(this._lastPayload);
    }

    updateMetaHeader(payload) {
        const metaEl = this._('#matrixMetaBar');
        if (!metaEl) return;

        const proj = payload?.projection || (Array.isArray(payload?.matrix) ? payload : null);
        const modelId = payload?.model_id || proj?.model_id || this._contextModelId || 'live_stream';
        const step = payload?.step ?? proj?.step ?? null;
        const seq = payload?.seq ?? proj?.seq ?? null;
        const mode = payload?.mode ?? proj?.mode ?? null;
        const halfSpanSec = (this.futureSlicesCount * this.dtSeconds).toFixed(2);
        const prefix = this.hasRealTimestamps ? '' : '~';
        const shapeLabel = `${this.gridSize}×${this.gridSize} × ${this.numSlices}Z (30F/P/30P · ${prefix}±${halfSpanSec}s)`;

        const parts = [String(modelId), shapeLabel];
        if (step !== null && step !== undefined) parts.push(`step #${step}`);
        if (seq !== null && seq !== undefined) parts.push(`seq ${seq}`);
        if (mode) parts.push(String(mode));
        metaEl.textContent = parts.join(' · ');
    }

    syncSliceSliderRange() {
        const slider = this._('#zSlicerRange');
        const maxIdx = Math.max(0, this.numSlices - 1);
        if (this.currentZ > maxIdx) {
            this.currentZ = this.getCenterSliceIndex();
        }
        if (slider) {
            slider.max = String(maxIdx);
            slider.value = String(this.currentZ);
        }
        const zValSpan = this._('#zSliceVal');
        if (zValSpan) {
            zValSpan.innerText = this.formatSliceLabel(this.currentZ);
        }
        this.updateAxisTimeGuide();
    }

    toggleColorMode() {
        this.isHueMode = !this.isHueMode;
        if (this.currentData) {
            this.renderGrid(this.currentData);
        }
    }

    extractFloat32FromBuffer(buffer) {
        if (buffer instanceof Float32Array) {
            return buffer;
        }
        if (!(buffer instanceof ArrayBuffer)) {
            return new Float32Array(0);
        }
        if (buffer.byteLength >= 24) {
            const view = new DataView(buffer);
            const magic = String.fromCharCode(
                view.getUint8(0),
                view.getUint8(1),
                view.getUint8(2),
                view.getUint8(3)
            );
            if (magic === 'HTEF') {
                const payloadBytes = buffer.byteLength - 24;
                const count = Math.floor(payloadBytes / 4);
                return new Float32Array(buffer, 24, count);
            }
        }
        const count = Math.floor(buffer.byteLength / 4);
        return new Float32Array(buffer, 0, count);
    }

    recordTimeStep(payload, incomingStep) {
        const rawTs = payload?.timestamp ?? payload?.projection?.timestamp;
        const tsNum = Number(rawTs);
        if (Number.isFinite(tsNum) && tsNum > 0) {
            const tsSec = tsNum > 1e6 ? tsNum * 0.001 : tsNum;
            if (this.lastTimestampSec !== null && tsSec > this.lastTimestampSec) {
                const deltaSec = tsSec - this.lastTimestampSec;
                if (deltaSec > 1e-4 && deltaSec < 10) {
                    this.dtSeconds = deltaSec;
                    this.hasRealTimestamps = true;
                }
            }
            this.lastTimestampSec = tsSec;
        } else if (incomingStep !== null && this.lastStep >= 0 && incomingStep > this.lastStep) {
            const stepDiff = incomingStep - this.lastStep;
            if (stepDiff > 0 && stepDiff < 500) {
                this.dtSeconds = Math.max(0.01, Math.min(1.0, 0.05 * stepDiff));
            }
        }
    }

    buildMultiSliceTensor(sourceArray, gridSize, _stepPhase = 0) {
        this.gridSize = gridSize;
        this.numSlices = this.futureSlicesCount + 1 + this.pastSlicesCount; // 61 slices (30 future + present + 30 past)
        const sliceSize = gridSize * gridSize;
        const srcLen = Math.max(1, sourceArray.length);

        const nextDelta = new Float32Array(sliceSize);
        const snap = new Float32Array(sliceSize);
        for (let idx = 0; idx < sliceSize; idx++) {
            const curVal = Number(sourceArray[idx % srcLen]) || 0.0;
            snap[idx] = curVal;
            const prevVal = this.prevSliceData && this.prevSliceData.length === sliceSize
                ? (Number(this.prevSliceData[idx]) || 0.0)
                : curVal;
            const prevDelta = this.deltaMap && this.deltaMap.length === sliceSize
                ? (Number(this.deltaMap[idx]) || 0.0)
                : 0.0;
            const instDelta = Math.abs(curVal - prevVal);
            nextDelta[idx] = Math.max(instDelta, prevDelta * 0.45);
        }
        this.deltaMap = nextDelta;
        this.prevSliceData = snap;

        this.frameCounter += 1;
        this.filmFrames.unshift({
            frameId: this.frameCounter,
            data: snap,
        });
        if (this.filmFrames.length > this.numSlices) {
            this.filmFrames.length = this.numSlices;
        }

        const multiSliceData = new Float32Array(sliceSize * this.numSlices);
        for (let z = 0; z < this.numSlices; z++) {
            const frameEntry = this.filmFrames[z] || this.filmFrames[this.filmFrames.length - 1];
            const frameSlice = frameEntry ? frameEntry.data : snap;
            multiSliceData.set(frameSlice, z * sliceSize);
        }
        return multiSliceData;
    }

    update(input) {
        if (!input) return;

        if (
            input &&
            typeof input === 'object' &&
            !ArrayBuffer.isView(input) &&
            !Array.isArray(input) &&
            !(input instanceof ArrayBuffer)
        ) {
            const proj = input.projection || input;
            const rawSeq = input.seq ?? proj.seq;
            const rawStep = input.step ?? proj.step;
            const incomingSeq = Number.isInteger(Number(rawSeq)) && rawSeq !== null && rawSeq !== undefined
                ? Number(rawSeq)
                : null;
            const incomingStep = Number.isFinite(Number(rawStep)) && rawStep !== null && rawStep !== undefined
                ? Number(rawStep)
                : null;

            if (incomingSeq !== null && typeof this.lastSeq === 'number' && this.lastSeq >= 0 && incomingSeq < this.lastSeq) {
                return;
            }

            const hasMatrix = Array.isArray(proj.matrix) && proj.matrix.length > 0 && Array.isArray(proj.matrix[0]);
            if (!hasMatrix && typeof this.lastSeq === 'number' && this.lastSeq >= 0 && incomingSeq === null) {
                return;
            }

            this.recordTimeStep(input, incomingStep);
            this._lastPayload = input;
            if (incomingSeq !== null) {
                this.lastSeq = incomingSeq;
            }
            if (incomingStep !== null) {
                this.lastStep = incomingStep;
            }

            const stepNum = Number(incomingStep ?? incomingSeq ?? 0);
            const tsNum = Number(input.timestamp ?? 0);
            const stepPhase = Number.isFinite(stepNum) && stepNum !== 0
                ? (stepNum * 0.15)
                : (Number.isFinite(tsNum) ? (tsNum % (Math.PI * 2)) : 0);

            if (hasMatrix) {
                this.activeNodesCount = Number.isFinite(Number(proj.active_nodes))
                    ? Number(proj.active_nodes)
                    : Math.min(proj.matrix.length, proj.matrix[0].length);
                this.coupledMask = Array.isArray(proj.coupled_mask) ? proj.coupled_mask : null;

                const n = Math.max(1, Math.min(proj.matrix.length, proj.matrix[0].length, 32));
                const matFlat = new Float32Array(n * n);
                for (let r = 0; r < n; r++) {
                    const rowArr = proj.matrix[r] || [];
                    for (let c = 0; c < n; c++) {
                        const v = Number(rowArr[c]);
                        matFlat[r * n + c] = Number.isFinite(v) ? v : 0.0;
                    }
                }
                this.baseMatrix = matFlat;
                this.currentData = this.buildMultiSliceTensor(matFlat, n, stepPhase);
                this.syncSliceSliderRange();
                this.updateMetaHeader(input);
                this.computeInvariants(this.currentData);
                this.renderGrid(this.currentData);
                return;
            }

            if (Array.isArray(input.nodes) && input.nodes.length > 0) {
                input = input.nodes;
            } else {
                return;
            }
        }

        let float32Array;
        if (Array.isArray(input)) {
            float32Array = new Float32Array(input.length);
            for (let i = 0; i < input.length; i++) {
                const n = input[i];
                const rawVal = typeof n === 'number' ? n : (n?.x ?? n?.phase ?? 0);
                float32Array[i] = Number.isFinite(rawVal) ? rawVal : 0.0;
            }
        } else if (input instanceof ArrayBuffer || ArrayBuffer.isView(input)) {
            float32Array = this.extractFloat32FromBuffer(input);
        } else {
            return;
        }

        if (!float32Array || float32Array.length === 0) return;

        const nowSec = (performance.now() * 0.001) % (Math.PI * 2);
        this.currentData = this.buildMultiSliceTensor(float32Array, 32, nowSec);
        this.syncSliceSliderRange();
        this.updateMetaHeader(this._lastPayload);
        this.computeInvariants(this.currentData);
        this.renderGrid(this.currentData);
    }

    computeInvariants(data) {
        if (!data || data.length === 0) return;

        let frobeniusSum = 0;
        let trace = 0;
        let zeros = 0;
        let min = Infinity;
        let max = -Infinity;
        let peakAbs = 0;
        let peakRow = 0;
        let peakCol = 0;

        const N = this.gridSize;
        const sliceSize = N * N;
        const startIdx = Math.min(this.currentZ, Math.max(0, this.numSlices - 1)) * sliceSize;
        const endIdx = Math.min(startIdx + sliceSize, data.length);
        const countInSlice = Math.max(1, endIdx - startIdx);

        for (let i = startIdx; i < endIdx; i++) {
            const val = Number.isFinite(data[i]) ? data[i] : 0.0;
            const localOffset = i - startIdx;
            frobeniusSum += val * val;
            if (localOffset % (N + 1) === 0) {
                trace += val;
            }
            if (Math.abs(val) < 1e-5) zeros++;
            if (val < min) min = val;
            if (val > max) max = val;
            const absVal = Math.abs(val);
            if (absVal > peakAbs) {
                peakAbs = absVal;
                peakRow = Math.floor(localOffset / N);
                peakCol = localOffset % N;
            }
        }

        this.slicePeakAbs = peakAbs > 1e-6 ? peakAbs : 1.0;

        const safeMin = min === Infinity ? 0 : min;
        const safeMax = max === -Infinity ? 0 : max;
        const rangeSpan = Math.abs(safeMax - safeMin) * 0.5;
        this.displayScale = peakAbs > 1e-6
            ? Math.max(peakAbs, rangeSpan, 1e-4)
            : Math.max(rangeSpan, 1e-4);

        const frobNorm = Math.sqrt(frobeniusSum);
        const sparsity = (zeros / countInSlice) * 100;

        const mNorm = this._('#metricNorm');
        const mTrace = this._('#metricTrace');
        const mSparsity = this._('#metricSparsity');
        const mMinMax = this._('#metricMinMax');
        const peakCoordEl = this._('#metricPeakCoord');
        if (peakCoordEl) {
            const activeLabel = this.activeNodesCount !== null ? this.activeNodesCount : N;
            peakCoordEl.innerText = peakAbs > 1e-6
                ? `Peak @ (${peakRow}, ${peakCol}) · Active N: ${activeLabel}`
                : `Peak @ (-, -) · Active N: ${activeLabel}`;
        }

        if (mNorm) mNorm.innerText = frobNorm.toFixed(4);
        if (mTrace) mTrace.innerText = trace.toFixed(4);
        if (mSparsity) mSparsity.innerText = sparsity.toFixed(1) + '%';
        if (mMinMax) {
            mMinMax.innerText = `${safeMin.toFixed(2)} / ${safeMax.toFixed(2)}`;
        }

        const scaleRangeEl = this._('#matrixScaleRange');
        if (scaleRangeEl) {
            scaleRangeEl.innerHTML = `<span>MIN: ${safeMin.toFixed(3)}</span><span>MAX: ${safeMax.toFixed(3)}</span>`;
        }
    }

    setZSlice(z) {
        const maxIdx = Math.max(0, this.numSlices - 1);
        const clamped = Number.isFinite(z) ? Math.max(0, Math.min(maxIdx, z)) : this.getCenterSliceIndex();
        this.currentZ = clamped;

        const slider = this._('#zSlicerRange');
        const zValSpan = this._('#zSliceVal');

        if (slider) {
            slider.max = String(maxIdx);
            slider.value = String(clamped);
        }
        if (zValSpan) {
            zValSpan.innerText = this.formatSliceLabel(clamped);
        }

        this.updateAxisTimeGuide();
        if (this.currentData) {
            this.computeInvariants(this.currentData);
            this.renderGrid(this.currentData);
        }
    }

    ensureInstancedMesh(N, Z, THREE) {
        const totalInstances = N * N * Z;
        if (this._three.mesh && this._three.builtN === N && this._three.builtZ === Z) {
            return this._three.mesh;
        }

        if (this._three.mesh && this._three.scene) {
            this._three.scene.remove(this._three.mesh);
            this._three.mesh.geometry.dispose();
            this._three.mesh.material.dispose();
        }

        const geometry = new THREE.BoxGeometry(0.76, 0.76, 0.76);
        const material = new THREE.MeshStandardMaterial({
            color: 0xffffff,
            roughness: 0.45,
            metalness: 0.1,
        });

        const mesh = new THREE.InstancedMesh(geometry, material, totalInstances);
        mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
        this._three.scene.add(mesh);
        this._three.mesh = mesh;
        this._three.builtN = N;
        this._three.builtZ = Z;
        return mesh;
    }

    renderGrid(data) {
        if (!data) return;
        const maxIdx = Math.max(0, this.numSlices - 1);
        const activeZ = Math.min(this.currentZ, maxIdx);
        const overlayEl = this._('#matrixCellOverlay');
        if (overlayEl) {
            overlayEl.textContent = this.viewMode === '2d'
                ? `VIEW: 2D PRESENT GATE · Z=${activeZ}/${maxIdx} · FMT=${this.numberFormat.toUpperCase()}`
                : `VIEW: 3D FILM STRIP (${this.numSlices} SLICES) · FUTURE → PRESENT (Z=${activeZ}) → PAST`;
        }

        const THREE = resolveThree();
        if (!THREE || !this._three.scene) {
            this.renderCanvasFallback(data);
            return;
        }

        const N = this.gridSize;
        const Z = this.numSlices;
        const sliceSize = N * N;
        const is2D = this.viewMode === '2d';
        const renderSlices = is2D ? 1 : Z;
        const scale3D = is2D ? 1.0 : 1.45;
        const voxel3D = is2D ? 1.0 : 1.35;
        const view2dTrim = is2D ? 0.875 : 1.0; // ~12.5% reduction on 2D peak flash/brightness

        const mesh = this.ensureInstancedMesh(N, renderSlices, THREE);
        const dummy = new THREE.Object3D();
        const color = new THREE.Color();
        const scaleDenom = Math.max(this.displayScale || this.slicePeakAbs || 1e-4, 1e-4);

        const spacingXY = 1.05 * scale3D;
        const spacingZ = is2D ? 0.0 : 0.52 * scale3D;
        const halfN = (N - 1) * 0.5;
        const halfZ = (renderSlices - 1) * 0.5;
        const zBoundary = halfZ * spacingZ + spacingZ * 0.5;

        if (!is2D) {
            this.syncAxisLabels3D(THREE, halfZ * spacingZ, N * spacingXY);
        } else if (this._three.axisGroup) {
            this._three.scene.remove(this._three.axisGroup);
            this._three.axisGroup = null;
        }

        const cellMap = [];
        let instanceIdx = 0;

        for (let zIdx = 0; zIdx < renderSlices; zIdx++) {
            const actualZ = is2D ? activeZ : zIdx;
            const zOffset = actualZ * sliceSize;
            const zPos = is2D ? 0 : (halfZ - zIdx) * spacingZ;
            const beyondBoundary = !is2D && Math.abs(zPos) > zBoundary;

            const distFromPresent = Math.abs(actualZ - activeZ);
            const isPresent = distFromPresent === 0;
            const gain = is2D ? 1.0 : this.getSliceProjectorGain(distFromPresent);
            const frameEntry = this.filmFrames[actualZ];
            const frameId = frameEntry ? frameEntry.frameId : actualZ;

            for (let r = 0; r < N; r++) {
                for (let c = 0; c < N; c++) {
                    const localIdx = r * N + c;
                    const rawVal = data[zOffset + localIdx];
                    const val = typeof rawVal === 'number' && Number.isFinite(rawVal) ? rawVal : 0.0;
                    const absVal = Math.abs(val);

                    const x = (c - halfN) * spacingXY;
                    const y = (halfN - r) * spacingXY;

                    if (beyondBoundary) {
                        dummy.position.set(x, y, zPos);
                        dummy.scale.set(0.0001, 0.0001, 0.0001);
                        dummy.updateMatrix();
                        mesh.setMatrixAt(instanceIdx, dummy.matrix);
                        color.setHSL(0, 0, 0);
                        mesh.setColorAt(instanceIdx, color);
                        cellMap.push({ r, c, z: actualZ, frameId, val });
                        instanceIdx++;
                        continue;
                    }

                    const relNorm = absVal < 1e-6 ? 0 : Math.min(1, absVal / scaleDenom);
                    const visLevel = absVal < 1e-6 ? 0 : Math.min(1, Math.max(0.24, Math.pow(relNorm, 0.72)));

                    const baseScale = (absVal < 1e-6
                        ? 0.14
                        : (0.28 + visLevel * 0.68) * (is2D || isPresent ? 1.0 : 0.74)) * voxel3D;
                    const zScale = is2D ? 0.12 : baseScale * 0.72;

                    dummy.position.set(x, y, zPos);
                    dummy.scale.set(baseScale, baseScale, zScale);
                    dummy.updateMatrix();
                    mesh.setMatrixAt(instanceIdx, dummy.matrix);

                    if (absVal < 1e-6) {
                        color.setHSL(0.47, 0.28, 0.11 * gain * view2dTrim);
                    } else if (this.isHueMode) {
                        const hue = val >= 0
                            ? (165 - visLevel * 45) / 360
                            : (205 + visLevel * 75) / 360;
                        const sat = Math.min(1, 0.65 + visLevel * 0.28);
                        const light = Math.min(0.62, (0.20 + visLevel * 0.34) * gain * view2dTrim);
                        color.setHSL(hue, sat, light);
                    } else {
                        const light = Math.min(0.62, (0.19 + visLevel * 0.34) * gain * view2dTrim);
                        color.setHSL(168 / 360, 0.92, light);
                    }

                    mesh.setColorAt(instanceIdx, color);
                    cellMap.push({ r, c, z: actualZ, frameId, val });
                    instanceIdx++;
                }
            }
        }

        this._three.cellMap = cellMap;
        mesh.instanceMatrix.needsUpdate = true;
        if (mesh.instanceColor) {
            mesh.instanceColor.needsUpdate = true;
        }
    }

    connect(url = '/ws/matrix') {
        const protocol = window.location.protocol === 'https:' ? 'wss:' : 'ws:';
        const wsUrl = url.startsWith('ws') ? url : `${protocol}//${window.location.host}${url}`;

        console.log(`[CH-03] Connecting to Raw Matrix telemetry stream: ${wsUrl}`);
        this.ws = new WebSocket(wsUrl);
        this.ws.binaryType = 'arraybuffer';

        this.ws.onopen = () => {
            console.log('[CH-03] WebSocket connected successfully.');
        };

        this.ws.onmessage = (event) => {
            if (event.data instanceof ArrayBuffer) {
                this.update(event.data);
                return;
            }
            if (typeof event.data === 'string') {
                try {
                    const payload = JSON.parse(event.data);
                    this.update(payload);
                } catch (err) {
                    console.warn('[CH-03] Failed to parse WS JSON frame:', err);
                }
            }
        };

        this.ws.onerror = (error) => {
            console.error('[CH-03] WebSocket error:', error);
        };

        this.ws.onclose = () => {
            console.warn('[CH-03] WebSocket disconnected. Attempting reconnect in 3s...');
            setTimeout(() => this.connect(url), 3000);
        };
    }
}

if (typeof window !== 'undefined') {
    window.RawMatrixViewer = RawMatrixViewer;
}