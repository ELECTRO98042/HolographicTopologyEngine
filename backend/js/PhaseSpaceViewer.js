import * as THREE from 'three';

const TRAIL_CAPACITY = 96;
const ARC_SEGMENTS = 14;
const JUMP_BREAK_THRESHOLD = 2.15;
const SYNC_CHANNEL_NAME = 'holographic_sync_channel';
const TELEMETRY_CHANNEL_NAME = 'holographic_telemetry_channel';

function finiteNum(val, fallback = 0) {
    const n = Number(val);
    return Number.isFinite(n) ? n : fallback;
}

function clamp(val, min, max) {
    return Math.max(min, Math.min(max, val));
}

function phaseHue(phaseRad) {
    const tau = Math.PI * 2;
    const wrapped = (((finiteNum(phaseRad, 0) % tau) + tau) % tau) / tau;
    return (0.52 + wrapped * 0.85) % 1.0;
}

function phaseToRgb(phaseRad) {
    const color = new THREE.Color();
    color.setHSL(phaseHue(phaseRad), 0.88, 0.56);
    return color;
}

function normalizeProvenance(rawProv, fallbackNotes = '') {
    const rawObj = rawProv && typeof rawProv === 'object' ? rawProv : null;
    const rawStatus = typeof rawProv === 'string'
        ? rawProv
        : (typeof rawObj?.status === 'string' ? rawObj.status : '');
    const normalized = rawStatus.trim().toLowerCase().replace(/\s+/g, '_');

    let status = 'unpopulated';
    let tier = 'unpopulated';

    if (!normalized || normalized === 'unpopulated' || normalized === 'no_data') {
        status = normalized === 'no_data' ? 'no_data' : 'unpopulated';
        tier = 'unpopulated';
    } else if (normalized === 'exact') {
        status = 'exact';
        tier = 'exact';
    } else if (normalized === 'derived') {
        status = 'derived';
        tier = 'derived';
    } else if (normalized === 'reduced_order' || normalized === 'approximate' || normalized === 'approx') {
        status = 'reduced_order';
        tier = 'reduced_order';
    } else if (normalized === 'visual_only' || normalized === 'visual_amplitude' || normalized === 'visual' || normalized === 'heuristic') {
        status = normalized;
        tier = 'visual';
    } else if (normalized === 'degenerate') {
        status = 'degenerate';
        tier = 'degenerate';
    } else {
        status = normalized;
        tier = 'unpopulated';
    }

    return {
        ...(rawObj || {}),
        status,
        tier,
        notes: rawObj?.notes ?? fallbackNotes,
    };
}

export class PhaseSpaceViewer {
    constructor(container) {
        this.container = container;
        this.ws = null;
        this._wsActive = false;
        this._reconnectTimer = null;
        this._disposed = false;
        this.animFrameId = null;
        this._lastTickMs = null;
        this._lastReadoutMs = 0;

        // Primary geometric lenses & modes
        this.geometryLens = 'clifford_torus'; // 'clifford_torus' | 'poincare_ball' | 'conjugate_orbit'
        this.viewMode = 'trajectory';          // 'trajectory' | 'poincare'
        this.poincareOffset = 0.0;             // -1.0 .. +1.0
        this.trailLength = 64;
        this.showMomentumVectors = true;
        this.showCouplingChords = true;
        this.allowVisualMomentumVectors = false;
        this.colorByPhase = true;
        this.showRulers = true;

        // Authoritative pipeline state
        this.modelId = null;
        this.step = 0;
        this.seq = 0;
        this._lastIngestedStep = null;
        this._motionClock = 0;
        this.units = { length: 'fm', momentum: 'GeV/c', phase: 'rad' };
        this.bounds = { x: [-10, 10], y: [-10, 10], z: [-10, 10] };
        this.observables = null;
        this.momentumProvenance = normalizeProvenance(null, 'Awaiting telemetry');
        this.nodes = [];
        this.edges = [];
        this.trails = new Map();     // id -> Array<[x, y, z]>
        this.prevMapped = new Map(); // id -> [x, y, z]

        this._buildDOM();
        this._initThree();
        this._bindEvents();
        this._bindBroadcasts();
        this._syncControlUI();
        this._startLoop();
    }

    _buildDOM() {
        this.container.innerHTML = `
            <div class="ps-root" style="display:flex;flex-direction:column;height:100%;width:100%;background:#050808;color:#00ffcc;font-family:'Courier New',Courier,monospace;box-sizing:border-box;overflow:hidden;">
                <div class="ps-topbar" style="display:flex;flex-wrap:wrap;align-items:center;justify-content:space-between;gap:8px;padding:8px 14px;border-bottom:1px solid #00ffcc33;background:#070c0c;font-size:11px;">
                    <div style="display:flex;align-items:center;gap:10px;">
                        <span style="letter-spacing:1.5px;font-weight:bold;">CH-04 // PHASE SPACE CONSTRUCTOR</span>
                        <span id="psProvBadge" style="padding:2px 6px;border:1px solid #ffaa0066;color:#ffaa00;font-size:10px;">MOMENTUM: UNPOPULATED</span>
                    </div>
                    <div style="display:flex;align-items:center;gap:6px;flex-wrap:wrap;">
                        <span style="color:#00ffcc88;font-size:10px;">LENS:</span>
                        <button type="button" data-lens="clifford_torus" class="ps-lens-btn" style="background:#00ffcc;color:#050808;border:1px solid #00ffcc;padding:3px 8px;font-family:inherit;font-size:10px;font-weight:bold;cursor:pointer;">TORUS LATTICE (T²)</button>
                        <button type="button" data-lens="poincare_ball" class="ps-lens-btn" style="background:transparent;color:#00ffcc;border:1px solid #00ffcc66;padding:3px 8px;font-family:inherit;font-size:10px;cursor:pointer;">POINCARÉ BALL</button>
                        <button type="button" data-lens="conjugate_orbit" class="ps-lens-btn" style="background:transparent;color:#00ffcc;border:1px solid #00ffcc66;padding:3px 8px;font-family:inherit;font-size:10px;cursor:pointer;">CONJUGATE (x, Px, y)</button>
                        <span style="width:6px;"></span>
                        <button type="button" id="psViewTrajectory" style="background:#00ffcc;color:#050808;border:1px solid #00ffcc;padding:3px 8px;font-family:inherit;font-size:10px;font-weight:bold;cursor:pointer;">TRAJECTORY</button>
                        <button type="button" id="psViewPoincare" style="background:transparent;color:#00ffcc;border:1px solid #00ffcc66;padding:3px 8px;font-family:inherit;font-size:10px;cursor:pointer;">POINCARÉ SLICE</button>
                    </div>
                </div>

                <div style="display:flex;flex:1;min-height:0;overflow:hidden;">
                    <aside style="width:268px;flex-shrink:0;padding:10px;border-right:1px solid #00ffcc26;background:#060a0a;display:flex;flex-direction:column;gap:10px;overflow-y:auto;font-size:11px;">
                        <div style="border:1px solid #00ffcc2b;background:#00ffcc06;padding:8px;">
                            <div style="font-size:10px;color:#00ffcc88;">TELEMETRY & ENSEMBLE</div>
                            <div id="psReadoutSummary" style="margin-top:4px;color:#e6fff9;font-weight:bold;">step 0 · 0 nodes · r=0.00</div>
                            <div id="psReadoutSpread" style="margin-top:3px;color:#00ffccaa;font-size:10px;">spread: 0.00 fm · ||p||: 0.00</div>
                        </div>

                        <div id="psLensExplain" style="border:1px solid #00ffcc22;background:#040808;padding:8px;font-size:10px;line-height:1.45;color:#cbd5e1;"></div>

                        <div style="border:1px solid #00ffcc2b;background:#00ffcc06;padding:8px;">
                            <div style="display:flex;justify-content:space-between;font-size:10px;color:#00ffcc88;margin-bottom:4px;">
                                <span>TRAIL STEPS</span>
                                <span id="psTrailVal" style="color:#00ffcc;">64</span>
                            </div>
                            <input id="psTrailSlider" type="range" min="0" max="96" step="4" value="64" style="width:100%;accent-color:#00ffcc;cursor:pointer;">
                        </div>

                        <div id="psPoincareControl" style="display:none;border:1px solid #ff00ff55;background:#ff00ff0a;padding:8px;">
                            <div style="display:flex;justify-content:space-between;font-size:10px;color:#ff88ff;margin-bottom:4px;">
                                <span>POINCARÉ PLANE (Y)</span>
                                <span id="psSliceVal">0.00</span>
                            </div>
                            <input id="psSliceSlider" type="range" min="-100" max="100" step="2" value="0" style="width:100%;accent-color:#ff00ff;cursor:pointer;">
                        </div>

                        <div style="border:1px solid #00ffcc2b;background:#00ffcc06;padding:8px;display:flex;flex-direction:column;gap:6px;font-size:10px;">
                            <div style="color:#00ffcc88;">LAYERS & PHASE SCALE</div>
                            <label style="display:flex;align-items:center;gap:6px;cursor:pointer;">
                                <input id="psChkPhase" type="checkbox" checked style="accent-color:#00ffcc;">
                                <span>Color by Phase (φ)</span>
                            </label>
                            <label style="display:flex;align-items:center;gap:6px;cursor:pointer;">
                                <input id="psChkMomentum" type="checkbox" checked style="accent-color:#00ffcc;">
                                <span>Momentum Vectors (p)</span>
                            </label>
                            <label style="display:flex;align-items:center;gap:6px;cursor:pointer;">
                                <input id="psChkEdges" type="checkbox" checked style="accent-color:#00ffcc;">
                                <span>Geodesic Coupling Chords</span>
                            </label>
                            <div style="margin-top:4px;">
                                <div style="height:8px;border-radius:2px;background:linear-gradient(90deg,#00f5d4,#00bbf9,#9b5de5,#f15bb5,#fee440,#00f5d4);"></div>
                                <div style="display:flex;justify-content:space-between;font-size:9px;color:#94a3b8;margin-top:2px;">
                                    <span>0 rad</span>
                                    <span>π rad</span>
                                    <span>2π rad</span>
                                </div>
                            </div>
                            <label style="display:flex;align-items:center;gap:6px;cursor:pointer;">
                                <input id="psChkRulers" type="checkbox" checked style="accent-color:#00ffcc;">
                                <span>Scale / Measure Rulers</span>
                            </label>
                            <div id="psScaleLegend" style="margin-top:4px;padding-top:6px;border-top:1px solid #00ffcc1c;font-size:9px;color:#94a3b8;line-height:1.4;">
                                x: [-10.0, 10.0] fm · y: [-10.0, 10.0] fm · z: [-10.0, 10.0] fm
                            </div>
                        </div>
                    </aside>

                    <div id="psViewportWrap" style="flex:1;position:relative;min-width:0;min-height:0;background:#020404;">
                        <canvas id="phaseCanvas" style="width:100%;height:100%;display:block;"></canvas>
                    </div>
                </div>
            </div>
        `;

        this.canvas = this.container.querySelector('#phaseCanvas');
        this.viewportWrap = this.canvas ? this.canvas.parentElement : this.container;
    }

    _initThree() {
        if (!this.canvas) return;
        this.scene = new THREE.Scene();
        this.scene.background = new THREE.Color('#020404');

        const width = Math.max(1, this.viewportWrap?.clientWidth || 640);
        const height = Math.max(1, this.viewportWrap?.clientHeight || 420);

        this.camera = new THREE.PerspectiveCamera(45, width / height, 0.1, 200);
        this._yaw = 0.72;
        this._pitch = 0.45;
        this._radius = 15.5;
        this._updateCameraOrbit();

        this.renderer = new THREE.WebGLRenderer({
            canvas: this.canvas,
            antialias: true,
            powerPreference: 'high-performance',
        });
        this.renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
        this.renderer.setSize(width, height, false);

        this.scene.add(new THREE.AmbientLight(0xffffff, 0.9));
        const keyLight = new THREE.DirectionalLight(0x99ffee, 1.0);
        keyLight.position.set(10, 14, 10);
        this.scene.add(keyLight);

        const torusRulerMat = new THREE.LineBasicMaterial({
            color: 0x22d3ee,
            transparent: true,
            opacity: 0.48,
        });
        const ballRulerMat = new THREE.LineBasicMaterial({
            color: 0x38bdf8,
            transparent: true,
            opacity: 0.48,
        });
        const conjRulerMat = new THREE.LineBasicMaterial({
            color: 0xfbbf24,
            transparent: true,
            opacity: 0.55,
        });
        const segs = 48;

        const torusGeo = new THREE.TorusGeometry(3.4, 1.35, 16, 48);
        torusGeo.rotateX(Math.PI / 2);
        this.torusGuide = new THREE.LineSegments(
            new THREE.WireframeGeometry(torusGeo),
            new THREE.LineBasicMaterial({ color: 0x00ffcc, transparent: true, opacity: 0.14 })
        );
        this.scene.add(this.torusGuide);

        const torusRulerPts = [];
        const majorR = 3.4;
        for (let m = 0; m < 4; m++) {
            const u = (m * Math.PI) / 2;
            const cosU = Math.cos(u);
            const sinU = Math.sin(u);
            for (const rad of [0.85, 1.35, 1.85]) {
                for (let s = 0; s < segs; s++) {
                    const v0 = (s / segs) * Math.PI * 2;
                    const v1 = ((s + 1) / segs) * Math.PI * 2;
                    torusRulerPts.push(
                        (majorR + rad * Math.cos(v0)) * cosU,
                        rad * Math.sin(v0),
                        (majorR + rad * Math.cos(v0)) * sinU,
                        (majorR + rad * Math.cos(v1)) * cosU,
                        rad * Math.sin(v1),
                        (majorR + rad * Math.cos(v1)) * sinU
                    );
                }
            }
        }
        const torusRulerGeo = new THREE.BufferGeometry();
        torusRulerGeo.setAttribute('position', new THREE.Float32BufferAttribute(torusRulerPts, 3));
        this.torusRulers = new THREE.LineSegments(torusRulerGeo, torusRulerMat);
        this.scene.add(this.torusRulers);

        const ballGeo = new THREE.SphereGeometry(4.4, 24, 18);
        this.ballGuide = new THREE.LineSegments(
            new THREE.WireframeGeometry(ballGeo),
            new THREE.LineBasicMaterial({ color: 0x38bdf8, transparent: true, opacity: 0.14 })
        );
        this.ballGuide.visible = false;
        this.scene.add(this.ballGuide);

        const ballRulerPts = [];
        const ballScale = 4.4;
        for (const frac of [0.25, 0.5, 0.75, 1.0]) {
            const rad = frac * ballScale;
            for (let s = 0; s < segs; s++) {
                const a0 = (s / segs) * Math.PI * 2;
                const a1 = ((s + 1) / segs) * Math.PI * 2;
                ballRulerPts.push(
                    Math.cos(a0) * rad, 0, Math.sin(a0) * rad,
                    Math.cos(a1) * rad, 0, Math.sin(a1) * rad
                );
            }
        }
        ballRulerPts.push(
            -ballScale, 0, 0, ballScale, 0, 0,
            0, -ballScale, 0, 0, ballScale, 0,
            0, 0, -ballScale, 0, 0, ballScale
        );
        const ballRulerGeo = new THREE.BufferGeometry();
        ballRulerGeo.setAttribute('position', new THREE.Float32BufferAttribute(ballRulerPts, 3));
        this.ballRulers = new THREE.LineSegments(ballRulerGeo, ballRulerMat);
        this.ballRulers.visible = false;
        this.scene.add(this.ballRulers);

        const orbitBoxGeo = new THREE.BoxGeometry(8, 8, 8);
        this.orbitGuide = new THREE.LineSegments(
            new THREE.EdgesGeometry(orbitBoxGeo),
            new THREE.LineBasicMaterial({ color: 0x00ffcc, transparent: true, opacity: 0.36 })
        );
        this.orbitGuide.visible = false;
        this.scene.add(this.orbitGuide);

        const conjRulerPts = [];
        const halfBox = 4.0;
        const ticks = 8;
        const tickLen = 0.28;
        for (let t = -ticks; t <= ticks; t++) {
            const pos = (t / ticks) * halfBox;
            conjRulerPts.push(pos, -halfBox, halfBox, pos, -halfBox + tickLen, halfBox);
            conjRulerPts.push(-halfBox, pos, halfBox, -halfBox + tickLen, pos, halfBox);
            conjRulerPts.push(-halfBox, -halfBox, pos, -halfBox + tickLen, -halfBox, pos);
        }
        conjRulerPts.push(
            -halfBox, 0, 0, halfBox, 0, 0,
            0, -halfBox, 0, 0, halfBox, 0,
            0, 0, -halfBox, 0, 0, halfBox
        );
        const conjRulerGeo = new THREE.BufferGeometry();
        conjRulerGeo.setAttribute('position', new THREE.Float32BufferAttribute(conjRulerPts, 3));
        this.conjRulers = new THREE.LineSegments(conjRulerGeo, conjRulerMat);
        this.conjRulers.visible = false;
        this.scene.add(this.conjRulers);

        this._nodeCapacity = 64;
        const nodeSphereGeo = new THREE.SphereGeometry(0.24, 16, 12);
        const nodeMat = new THREE.MeshStandardMaterial({
            color: 0xffffff,
            roughness: 0.35,
            metalness: 0.15,
        });
        this.nodeInstanced = new THREE.InstancedMesh(nodeSphereGeo, nodeMat, this._nodeCapacity);
        this.nodeInstanced.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
        this.scene.add(this.nodeInstanced);

        this.trailsGeo = new THREE.BufferGeometry();
        this.trailsMat = new THREE.LineBasicMaterial({
            color: 0x00ffcc,
            transparent: true,
            opacity: 0.65,
        });
        this.trailsMesh = new THREE.LineSegments(this.trailsGeo, this.trailsMat);
        this.scene.add(this.trailsMesh);

        this.chordsGeo = new THREE.BufferGeometry();
        this.chordsMat = new THREE.LineBasicMaterial({
            color: 0xff00ff,
            transparent: true,
            opacity: 0.52,
        });
        this.chordsMesh = new THREE.LineSegments(this.chordsGeo, this.chordsMat);
        this.scene.add(this.chordsMesh);

        this.vectorsGeo = new THREE.BufferGeometry();
        this.vectorsMat = new THREE.LineBasicMaterial({
            color: 0xffaa00,
            transparent: true,
            opacity: 0.95,
        });
        this.vectorsMesh = new THREE.LineSegments(this.vectorsGeo, this.vectorsMat);
        this.scene.add(this.vectorsMesh);

        const planeGeo = new THREE.PlaneGeometry(8.5, 8.5);
        planeGeo.rotateX(Math.PI / 2);
        const planeMat = new THREE.MeshBasicMaterial({
            color: 0xff00ff,
            transparent: true,
            opacity: 0.22,
            side: THREE.DoubleSide,
            depthWrite: false,
        });
        this.poincarePlane = new THREE.Mesh(planeGeo, planeMat);
        this.poincarePlane.visible = false;
        this.scene.add(this.poincarePlane);

        this.crossingsGeo = new THREE.BufferGeometry();
        this.crossingsMat = new THREE.PointsMaterial({
            color: 0xffff55,
            size: 0.65,
            transparent: true,
            opacity: 0.98,
        });
        this.crossingsMesh = new THREE.Points(this.crossingsGeo, this.crossingsMat);
        this.crossingsMesh.visible = false;
        this.scene.add(this.crossingsMesh);
    }

    _ensureNodeCapacity(needed) {
        if (needed <= this._nodeCapacity || !this.scene) return;
        this.scene.remove(this.nodeInstanced);
        this.nodeInstanced.dispose?.();
        this._nodeCapacity = Math.max(needed * 2, 64);
        const geo = new THREE.SphereGeometry(0.24, 16, 12);
        const mat = new THREE.MeshStandardMaterial({
            color: 0xffffff,
            roughness: 0.35,
            metalness: 0.15,
        });
        this.nodeInstanced = new THREE.InstancedMesh(geo, mat, this._nodeCapacity);
        this.nodeInstanced.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
        this.scene.add(this.nodeInstanced);
    }

    _updateCameraOrbit() {
        if (!this.camera) return;
        const clampedPitch = clamp(this._pitch, -1.35, 1.35);
        this.camera.position.set(
            this._radius * Math.cos(clampedPitch) * Math.sin(this._yaw),
            this._radius * Math.sin(clampedPitch),
            this._radius * Math.cos(clampedPitch) * Math.cos(this._yaw)
        );
        this.camera.lookAt(0, 0, 0);
    }

    _bindEvents() {
        this._onResize = () => this.resize();
        window.addEventListener('resize', this._onResize);

        if (this.canvas) {
            let dragging = false;
            let lastX = 0;
            let lastY = 0;

            this.canvas.addEventListener('pointerdown', (e) => {
                dragging = true;
                lastX = e.clientX;
                lastY = e.clientY;
                this.canvas.setPointerCapture?.(e.pointerId);
            });
            this.canvas.addEventListener('pointermove', (e) => {
                if (!dragging) return;
                this._yaw -= (e.clientX - lastX) * 0.008;
                this._pitch += (e.clientY - lastY) * 0.008;
                lastX = e.clientX;
                lastY = e.clientY;
                this._updateCameraOrbit();
            });
            const stopDrag = () => { dragging = false; };
            this.canvas.addEventListener('pointerup', stopDrag);
            this.canvas.addEventListener('pointercancel', stopDrag);
            this.canvas.addEventListener('wheel', (e) => {
                e.preventDefault();
                this._radius = clamp(this._radius + e.deltaY * 0.01, 5.5, 36);
                this._updateCameraOrbit();
            }, { passive: false });
        }

        this.container.querySelectorAll('.ps-lens-btn').forEach((btn) => {
            btn.addEventListener('click', () => {
                const next = btn.getAttribute('data-lens');
                if (!next) return;
                this.geometryLens = next;
                this.trails.clear();
                this.prevMapped.clear();
                this._syncControlUI();
                this._rebuildSceneBuffers();
            });
        });

        this.container.querySelector('#psViewTrajectory')?.addEventListener('click', () => {
            this.viewMode = 'trajectory';
            this._syncControlUI();
            this._rebuildSceneBuffers();
        });

        this.container.querySelector('#psViewPoincare')?.addEventListener('click', () => {
            this.viewMode = 'poincare';
            this._syncControlUI();
            this._rebuildSceneBuffers();
        });

        const rulersChk = this.container.querySelector('#psChkRulers');
        if (rulersChk) {
            rulersChk.checked = Boolean(this.showRulers);
            rulersChk.addEventListener('change', (e) => {
                this.showRulers = Boolean(e.target.checked);
                this._syncControlUI();
            });
        }

        const trailSlider = this.container.querySelector('#psTrailSlider');
        const trailVal = this.container.querySelector('#psTrailVal');
        trailSlider?.addEventListener('input', (e) => {
            this.trailLength = Math.max(0, Math.min(TRAIL_CAPACITY, Math.round(finiteNum(e.target.value, 64))));
            if (trailVal) trailVal.textContent = String(this.trailLength);
            this._rebuildSceneBuffers();
        });

        const sliceSlider = this.container.querySelector('#psSliceSlider');
        const sliceVal = this.container.querySelector('#psSliceVal');
        sliceSlider?.addEventListener('input', (e) => {
            this.poincareOffset = finiteNum(e.target.value, 0) / 100;
            if (sliceVal) sliceVal.textContent = this.poincareOffset.toFixed(2);
            if (this.poincarePlane) {
                this.poincarePlane.position.y = this.poincareOffset * 3.8;
            }
            this._rebuildSceneBuffers();
        });

        this.container.querySelector('#psChkPhase')?.addEventListener('change', (e) => {
            this.colorByPhase = Boolean(e.target.checked);
            this._rebuildSceneBuffers();
        });
        this.container.querySelector('#psChkMomentum')?.addEventListener('change', (e) => {
            this.showMomentumVectors = Boolean(e.target.checked);
            this._rebuildSceneBuffers();
        });
        this.container.querySelector('#psChkEdges')?.addEventListener('change', (e) => {
            this.showCouplingChords = Boolean(e.target.checked);
            this._rebuildSceneBuffers();
        });
    }

    _syncControlUI() {
        this.container.querySelectorAll('.ps-lens-btn').forEach((btn) => {
            const active = btn.getAttribute('data-lens') === this.geometryLens;
            btn.style.background = active ? '#00ffcc' : 'transparent';
            btn.style.color = active ? '#050808' : '#00ffcc';
            btn.style.fontWeight = active ? 'bold' : 'normal';
        });

        const showRulers = Boolean(this.showRulers);
        if (this.torusRulers) {
            this.torusRulers.visible = showRulers && this.geometryLens === 'clifford_torus';
        }
        if (this.ballRulers) {
            this.ballRulers.visible = showRulers && this.geometryLens === 'poincare_ball';
        }
        if (this.conjRulers) {
            this.conjRulers.visible = showRulers && this.geometryLens === 'conjugate_orbit';
        }

        const btnTraj = this.container.querySelector('#psViewTrajectory');
        const btnPoin = this.container.querySelector('#psViewPoincare');
        const isPoin = this.viewMode === 'poincare';

        if (btnTraj) {
            btnTraj.style.background = !isPoin ? '#00ffcc' : 'transparent';
            btnTraj.style.color = !isPoin ? '#050808' : '#00ffcc';
            btnTraj.style.fontWeight = !isPoin ? 'bold' : 'normal';
        }
        if (btnPoin) {
            btnPoin.style.background = isPoin ? '#ff00ff' : 'transparent';
            btnPoin.style.color = isPoin ? '#050808' : '#00ffcc';
            btnPoin.style.borderColor = isPoin ? '#ff00ff' : '#00ffcc66';
            btnPoin.style.fontWeight = isPoin ? 'bold' : 'normal';
        }

        const poincareBox = this.container.querySelector('#psPoincareControl');
        if (poincareBox) poincareBox.style.display = isPoin ? 'block' : 'none';
        if (this.poincarePlane) {
            this.poincarePlane.visible = isPoin;
            this.poincarePlane.position.y = this.poincareOffset * 3.8;
        }
        if (this.crossingsMesh) this.crossingsMesh.visible = isPoin;

        if (this.torusGuide) this.torusGuide.visible = this.geometryLens === 'clifford_torus';
        if (this.ballGuide) this.ballGuide.visible = this.geometryLens === 'poincare_ball';
        if (this.orbitGuide) this.orbitGuide.visible = this.geometryLens === 'conjugate_orbit';

        const explainEl = this.container.querySelector('#psLensExplain');
        if (explainEl) {
            if (this.geometryLens === 'poincare_ball') {
                explainEl.innerHTML = `<strong style="color:#38bdf8;">Poincaré Ball Embedding:</strong><br>Maps radial and phase state inside a unit ball with orbital precessions and 3D momentum vectors. Rulers mark 0.25R–1.0R shells and X/Y/Z axes.`;
            } else if (this.geometryLens === 'conjugate_orbit') {
                explainEl.innerHTML = `<strong style="color:#00ffcc;">Conjugate State (x, Px, y):</strong><br>Plots position against conjugate momentum Px and spatial y with continuous phase-space orbits and 3D conjugate vectors.`;
            } else {
                explainEl.innerHTML = `<strong style="color:#00ffcc;">Torus Oscillator Lattice (T²):</strong><br>Distinct anchors (u0, v0) prevent clumping; precession u, poloidal spin v, and radial breathing r track live excitation with 3D momentum vectors.`;
            }
        }
    }

    _bindBroadcasts() {
        const handleBroadcast = (event) => {
            if (this._wsActive) return;
            const msg = event?.data;
            if (!msg || typeof msg !== 'object') return;
            if (msg.frame) {
                this.ingestFrame(msg.frame);
            } else if (Array.isArray(msg.nodes)) {
                this.ingestNodes(msg.nodes, msg.edges || this.edges, msg.observables || this.observables);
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

    _advanceMotionClock(nextStep) {
        const prevStep = this._lastIngestedStep;
        if (prevStep === null || prevStep === undefined) {
            this._lastIngestedStep = nextStep;
            this._motionClock += 0.65;
            return;
        }
        const deltaStep = nextStep - prevStep;
        this._lastIngestedStep = nextStep;
        if (deltaStep > 0) {
            this._motionClock += Math.min(4.0, Math.max(0.55, deltaStep * 0.65));
        } else if (deltaStep === 0) {
            this._motionClock += 0.45;
        } else {
            this._motionClock += 0.25;
        }
    }

    ingestFrame(frame) {
        if (!frame || typeof frame !== 'object') return;
        const proj = frame.projections?.['CH-04'] || frame.projection || frame;

        if (frame.model_id && frame.model_id !== this.modelId) {
            this.trails.clear();
            this.prevMapped.clear();
            this._lastIngestedStep = null;
        }
        this.modelId = frame.model_id || this.modelId;
        this.step = finiteNum(proj.step ?? frame.step, this.step);
        this.seq = finiteNum(proj.seq ?? frame.seq, this.seq);
        this._advanceMotionClock(this.step);

        if (frame.observables && typeof frame.observables === 'object') {
            this.observables = frame.observables;
        }

        if (frame.units && typeof frame.units === 'object') {
            this.units = {
                length: frame.units.position || frame.units.length || this.units.length,
                momentum: frame.units.momentum || this.units.momentum,
                phase: frame.units.phase || this.units.phase,
            };
        }
        if (proj.units && typeof proj.units === 'object') {
            this.units.length = proj.units.position || proj.units.length || this.units.length;
            this.units.momentum = proj.units.momentum || this.units.momentum;
            this.units.phase = proj.units.phase || this.units.phase;
        }
        if (frame.domain_bounds && typeof frame.domain_bounds === 'object') {
            if (Array.isArray(frame.domain_bounds.x) && frame.domain_bounds.x.length >= 2) {
                this.bounds.x = frame.domain_bounds.x;
            }
            if (Array.isArray(frame.domain_bounds.y) && frame.domain_bounds.y.length >= 2) {
                this.bounds.y = frame.domain_bounds.y;
            }
            if (Array.isArray(frame.domain_bounds.z) && frame.domain_bounds.z.length >= 2) {
                this.bounds.z = frame.domain_bounds.z;
            }
        }

        const rawProv = proj.provenance ?? frame.provenance ?? frame.observables?.momentum_provenance;
        if (rawProv !== undefined && rawProv !== null) {
            this.momentumProvenance = normalizeProvenance(rawProv);
        }

        const edges =
            Array.isArray(frame.projections?.['CH-02']?.edges)
                ? frame.projections['CH-02'].edges
                : Array.isArray(frame.edges)
                    ? frame.edges
                    : this.edges;

        const points = Array.isArray(proj.points)
            ? proj.points
            : Array.isArray(frame.points)
                ? frame.points
                : Array.isArray(frame.nodes)
                    ? frame.nodes
                    : null;

        if (points) {
            this.ingestNodes(points, edges, frame.observables);
        } else {
            this._rebuildSceneBuffers();
            this._updateReadouts(frame.observables);
        }
    }

    ingestNodes(rawNodes, edges = [], observables = null) {
        if (!Array.isArray(rawNodes)) return;
        this.edges = Array.isArray(edges) ? edges : this.edges;
        if (observables && typeof observables === 'object') {
            this.observables = observables;
        }

        const activeIds = new Set();
        const edgeWeightByNode = new Map();

        if (Array.isArray(this.edges)) {
            for (const e of this.edges) {
                const w = Math.abs(finiteNum(e?.weight, 1));
                const s = String(e?.source ?? '');
                const t = String(e?.target ?? '');
                if (s) edgeWeightByNode.set(s, (edgeWeightByNode.get(s) || 0) + w);
                if (t) edgeWeightByNode.set(t, (edgeWeightByNode.get(t) || 0) + w);
            }
        }

        this.nodes = rawNodes.map((n, idx) => {
            const id = String(n?.id ?? `node_${idx}`);
            activeIds.add(id);

            const pos = Array.isArray(n?.position)
                ? [finiteNum(n.position[0]), finiteNum(n.position[1]), finiteNum(n.position[2])]
                : [finiteNum(n?.x), finiteNum(n?.y), finiteNum(n?.z)];

            const hasMom = Array.isArray(n?.momentum) && n.momentum.length >= 3;
            const hasVel = Number.isFinite(Number(n?.vx)) || Number.isFinite(Number(n?.vy)) || Number.isFinite(Number(n?.vz));
            const mom = hasMom
                ? [finiteNum(n.momentum[0]), finiteNum(n.momentum[1]), finiteNum(n.momentum[2])]
                : hasVel
                    ? [finiteNum(n?.vx), finiteNum(n?.vy), finiteNum(n?.vz)]
                    : null;
            const momMag = mom ? Math.hypot(mom[0], mom[1], mom[2]) : 0;

            return {
                id,
                index: idx,
                position: pos,
                momentum: mom,
                momMag,
                energy: finiteNum(n?.energy, 1.0),
                phase: finiteNum(n?.phase, 0),
                couplingSum: edgeWeightByNode.get(id) || 0,
            };
        });

        for (const key of this.trails.keys()) {
            if (!activeIds.has(key)) {
                this.trails.delete(key);
                this.prevMapped.delete(key);
            }
        }

        this._rebuildSceneBuffers();
        this._updateReadouts(observables);
    }

    _computeTorusAnchors(index, totalNodes) {
        const goldenAngle = Math.PI * (3 - Math.sqrt(5));
        const u0 = (Math.PI * 2 * index) / Math.max(1, totalNodes);
        const v0 = ((index * goldenAngle) % (Math.PI * 2)) - Math.PI;
        return { u0, v0 };
    }

    _unwrapPhase(nodeId, rawPhase) {
        const tau = Math.PI * 2;
        const wrapped = (((finiteNum(rawPhase, 0) % tau) + tau) % tau);
        if (!this._unwrappedPhase) this._unwrappedPhase = new Map();
        if (!this._lastWrappedPhase) this._lastWrappedPhase = new Map();

        if (!this._unwrappedPhase.has(nodeId)) {
            this._unwrappedPhase.set(nodeId, wrapped);
            this._lastWrappedPhase.set(nodeId, wrapped);
            return wrapped;
        }

        const prevWrapped = this._lastWrappedPhase.get(nodeId);
        let delta = wrapped - prevWrapped;
        if (delta > Math.PI) delta -= tau;
        if (delta < -Math.PI) delta += tau;

        const nextUnwrapped = this._unwrappedPhase.get(nodeId) + delta;
        this._unwrappedPhase.set(nodeId, nextUnwrapped);
        this._lastWrappedPhase.set(nodeId, wrapped);
        return nextUnwrapped;
    }

    _mapNodeToScene(node, totalNodes) {
        const [x, y, z] = node.position;
        const mom = node.momentum || [0, 0, 0];
        const [px, py, pz] = mom;
        const clock = this._motionClock || 0;
        const basePhase = this._unwrapPhase(node.id, node.phase);
        const contPhase = basePhase + clock * 0.55;

        if (this.geometryLens === 'poincare_ball') {
            const spanX = Math.max(1e-3, (this.bounds.x[1] - this.bounds.x[0]) * 0.5);
            const spanY = Math.max(1e-3, (this.bounds.y[1] - this.bounds.y[0]) * 0.5);
            const spanZ = Math.max(1e-3, (this.bounds.z[1] - this.bounds.z[0]) * 0.5);

            const radialPos = Math.hypot(x / spanX, y / spanY, z / spanZ);
            const momSpeed = Math.hypot(px, py, pz);
            const shellBias = 0.34 + 0.14 * ((node.index % 3) - 1);
            const rNorm = clamp(
                shellBias + 0.42 * Math.tanh(radialPos * 0.65 + momSpeed * 0.22) + 0.16 * Math.sin(contPhase * 0.9 + node.index * 0.5),
                0.15,
                0.92
            );

            const baseAngle = Math.hypot(x, z) > 1e-5
                ? Math.atan2(z, x)
                : (Math.PI * 2 * node.index) / Math.max(1, totalNodes);
            const theta = baseAngle + contPhase * 0.85 + clock * 0.22;
            const elev = clamp(
                0.78 * Math.sin(contPhase * 0.78 + node.index * 0.65) + (y / spanY) * 0.5 + py * 0.15,
                -0.92,
                0.92
            );

            const scale = 3.95;
            const cosElev = Math.sqrt(Math.max(1e-4, 1 - elev * elev));
            return [
                Math.cos(theta) * cosElev * rNorm * scale,
                elev * rNorm * scale,
                Math.sin(theta) * cosElev * rNorm * scale,
            ];
        }

        if (this.geometryLens === 'conjugate_orbit') {
            const spanX = Math.max(1e-3, (this.bounds.x[1] - this.bounds.x[0]) * 0.5);
            const midX = (this.bounds.x[0] + this.bounds.x[1]) * 0.5;
            const spanY = Math.max(1e-3, (this.bounds.y[1] - this.bounds.y[0]) * 0.5);
            const midY = (this.bounds.y[0] + this.bounds.y[1]) * 0.5;

            const orbitPhase = contPhase + node.index * 0.55;
            const ampScale = 0.85 + 0.35 * ((node.index % 3) * 0.35);
            const effectivePx = node.momentum ? px : Math.cos(orbitPhase) * 1.15;
            const effectivePy = node.momentum ? py : Math.sin(orbitPhase) * 1.05;

            const qx = ((x - midX) / spanX) * 2.2 + Math.cos(orbitPhase) * (1.25 * ampScale + 0.25 * Math.abs(effectivePx));
            const pConj = (effectivePx / 1.4) * 1.8 + Math.sin(orbitPhase * 1.15) * (1.35 * ampScale + 0.2 * Math.abs(effectivePy));
            const qy = ((y - midY) / spanY) * 2.2 + Math.sin(orbitPhase * 0.85 + pz * 0.3 + clock * 0.25) * (1.45 * ampScale);

            return [
                clamp(qx, -3.75, 3.75),
                clamp(pConj, -3.75, 3.75),
                clamp(qy, -3.75, 3.75),
            ];
        }

        const majorRadius = 3.4;
        const minorRadius = 1.35;
        const { u0, v0 } = this._computeTorusAnchors(node.index, totalNodes);

        const globalPrecession = this.step * 0.035 + clock * 0.14;
        const u = u0 + globalPrecession + 0.22 * Math.sin(contPhase);

        const poloidalSpin = this.step * 0.06 + contPhase * 0.85 + clock * 0.18;
        const v = v0 + poloidalSpin;

        const excitation = Math.tanh(
            Math.max(0, node.energy - 0.5) * 0.35 +
            node.momMag * 0.25 +
            node.couplingSum * 0.12
        );
        const radialExcitation = (excitation - 0.35) * 0.65;
        const r = clamp(minorRadius + radialExcitation, 0.55, 2.15);

        const tx = (majorRadius + r * Math.cos(v)) * Math.cos(u);
        const tz = (majorRadius + r * Math.cos(v)) * Math.sin(u);
        const ty = r * Math.sin(v);
        return [tx, ty, tz];
    }

    _computeMomentumVector3D(node, mappedPt) {
        if (!node.momentum) return null;
        const [mx, my, mz] = node.momentum;
        const [sx, sy, sz] = mappedPt;
        const gain = 0.85;

        if (this.geometryLens === 'poincare_ball') {
            const radialLen = Math.hypot(sx, sy, sz) || 1;
            const rx = sx / radialLen;
            const ry = sy / radialLen;
            const rz = sz / radialLen;
            const radialPush = mx * 0.45 + my * 0.25;
            return [
                clamp(sx + mx * gain * 0.7 + rx * radialPush * 0.35, -4.4, 4.4),
                clamp(sy + my * gain * 0.7 + ry * radialPush * 0.35, -4.4, 4.4),
                clamp(sz + mz * gain * 0.7 + rz * radialPush * 0.35, -4.4, 4.4),
            ];
        }

        if (this.geometryLens === 'conjugate_orbit') {
            return [
                clamp(sx + mx * gain * 0.75, -3.9, 3.9),
                clamp(sy + my * gain * 0.75, -3.9, 3.9),
                clamp(sz + mz * gain * 0.75, -3.9, 3.9),
            ];
        }

        const horizDist = Math.hypot(sx, sz) || 1;
        const ux = sx / horizDist;
        const uz = sz / horizDist;
        const tx = -uz;
        const tz = ux;

        const dx = ux * (mx * 0.55) + tx * (mz * 0.75);
        const dy = my * 0.8;
        const dz = uz * (mx * 0.55) + tz * (mz * 0.75);

        return [sx + dx * gain, sy + dy * gain, sz + dz * gain];
    }

    _applyTetherAndHardCore(positions, idToIndex) {
        const count = positions.length;
        if (count <= 1) return;

        const minSep = this.geometryLens === 'clifford_torus' ? 0.52 : 0.42;
        const minSepSq = minSep * minSep;

        const disp = positions.map(() => [0, 0, 0]);

        if (this.showCouplingChords && Array.isArray(this.edges)) {
            for (const edge of this.edges) {
                const i = idToIndex.get(String(edge?.source ?? ''));
                const j = idToIndex.get(String(edge?.target ?? ''));
                if (i === undefined || j === undefined || i === j) continue;

                const weight = clamp(Math.abs(finiteNum(edge?.weight, 1.0)), 0.05, 2.5);
                const dx = positions[j][0] - positions[i][0];
                const dy = positions[j][1] - positions[i][1];
                const dz = positions[j][2] - positions[i][2];
                const dist = Math.hypot(dx, dy, dz);
                if (dist < 1e-5) continue;

                const idealDist = 1.35 / Math.sqrt(weight);
                const pull = (dist - idealDist) * 0.03 * Math.min(1.5, weight);
                const nx = dx / dist;
                const ny = dy / dist;
                const nz = dz / dist;

                disp[i][0] += nx * pull;
                disp[i][1] += ny * pull;
                disp[i][2] += nz * pull;
                disp[j][0] -= nx * pull;
                disp[j][1] -= ny * pull;
                disp[j][2] -= nz * pull;
            }
        }

        for (let i = 0; i < count; i++) {
            for (let j = i + 1; j < count; j++) {
                const dx = positions[j][0] - positions[i][0];
                const dy = positions[j][1] - positions[i][1];
                const dz = positions[j][2] - positions[i][2];
                const dSq = dx * dx + dy * dy + dz * dz;
                if (dSq < minSepSq) {
                    const dist = Math.max(1e-4, Math.sqrt(dSq));
                    const push = ((minSep - dist) / minSep) * 0.14;
                    const nx = dx / dist;
                    const ny = dy / dist;
                    const nz = dz / dist;
                    disp[i][0] -= nx * push;
                    disp[i][1] -= ny * push;
                    disp[i][2] -= nz * push;
                    disp[j][0] += nx * push;
                    disp[j][1] += ny * push;
                    disp[j][2] += nz * push;
                }
            }
        }

        for (let i = 0; i < count; i++) {
            positions[i][0] += disp[i][0];
            positions[i][1] += disp[i][1];
            positions[i][2] += disp[i][2];
        }
    }

    _rebuildSceneBuffers() {
        if (!this.nodeInstanced) return;

        const count = this.nodes.length;
        this._ensureNodeCapacity(count);
        this.nodeInstanced.count = count;

        const nodeScale = count <= 4 ? 1.3 : count <= 12 ? 1.0 : 0.78;
        const dummy = new THREE.Object3D();
        const defaultColor = new THREE.Color('#00ffcc');

        const mappedList = [];
        const idToIndex = new Map();
        for (let i = 0; i < count; i++) {
            idToIndex.set(this.nodes[i].id, i);
            mappedList.push(this._mapNodeToScene(this.nodes[i], count));
        }

        this._applyTetherAndHardCore(mappedList, idToIndex);

        const trailSegs = [];
        const crossingPts = [];
        const vecSegs = [];
        const mappedById = new Map();
        const sliceY = this.poincareOffset * 3.8;
        const prov = normalizeProvenance(this.momentumProvenance);
        const canRenderMomentumVectors = Boolean(
            this.showMomentumVectors &&
            (prov.tier === 'exact' || prov.tier === 'derived' || prov.tier === 'reduced_order' || prov.tier === 'degenerate' ||
                (prov.tier === 'visual' && this.allowVisualMomentumVectors))
        );

        for (let i = 0; i < count; i++) {
            const node = this.nodes[i];
            const [sx, sy, sz] = mappedList[i];
            mappedById.set(node.id, [sx, sy, sz]);

            dummy.position.set(sx, sy, sz);
            dummy.scale.setScalar(nodeScale);
            dummy.updateMatrix();
            this.nodeInstanced.setMatrixAt(i, dummy.matrix);
            this.nodeInstanced.setColorAt(i, this.colorByPhase ? phaseToRgb(node.phase) : defaultColor);

            const history = this.trails.get(node.id) || [];
            const lastPt = history[history.length - 1];
            if (lastPt) {
                const jumpDist = Math.hypot(sx - lastPt[0], sy - lastPt[1], sz - lastPt[2]);
                if (jumpDist > JUMP_BREAK_THRESHOLD) {
                    history.length = 0;
                    history.push([sx, sy, sz]);
                } else if (jumpDist > 0.002) {
                    history.push([sx, sy, sz]);
                }
            } else {
                history.push([sx, sy, sz]);
            }

            while (history.length > Math.max(1, this.trailLength)) history.shift();
            this.trails.set(node.id, history);

            if (this.viewMode === 'trajectory' && this.trailLength > 0) {
                for (let h = 1; h < history.length; h++) {
                    const a = history[h - 1];
                    const b = history[h];
                    if (Math.hypot(b[0] - a[0], b[1] - a[1], b[2] - a[2]) <= JUMP_BREAK_THRESHOLD) {
                        trailSegs.push(a[0], a[1], a[2], b[0], b[1], b[2]);
                    }
                }
            } else if (this.viewMode === 'poincare') {
                const prev = this.prevMapped.get(node.id);
                if (prev) {
                    const d0 = prev[1] - sliceY;
                    const d1 = sy - sliceY;
                    if ((d0 <= 0 && d1 >= 0) || (d0 >= 0 && d1 <= 0)) {
                        const denom = Math.abs(d1 - d0) > 1e-6 ? Math.abs(d1 - d0) : 1;
                        const t = clamp(Math.abs(d0) / denom, 0, 1);
                        crossingPts.push(
                            prev[0] + (sx - prev[0]) * t,
                            sliceY,
                            prev[2] + (sz - prev[2]) * t
                        );
                    }
                }
                if (Math.abs(sy - sliceY) < 0.45) {
                    crossingPts.push(sx, sliceY, sz);
                }
            }

            this.prevMapped.set(node.id, [sx, sy, sz]);

            if (canRenderMomentumVectors && node.momentum) {
                const tip = this._computeMomentumVector3D(node, [sx, sy, sz]);
                if (tip) {
                    vecSegs.push(sx, sy, sz, tip[0], tip[1], tip[2]);
                }
            }
        }

        this.nodeInstanced.instanceMatrix.needsUpdate = true;
        if (this.nodeInstanced.instanceColor) {
            this.nodeInstanced.instanceColor.needsUpdate = true;
        }

        this.trailsGeo.setAttribute('position', new THREE.BufferAttribute(new Float32Array(trailSegs), 3));
        this.trailsGeo.computeBoundingSphere();

        this.crossingsGeo.setAttribute('position', new THREE.BufferAttribute(new Float32Array(crossingPts), 3));
        this.crossingsGeo.computeBoundingSphere();

        this.vectorsGeo.setAttribute('position', new THREE.BufferAttribute(new Float32Array(vecSegs), 3));
        this.vectorsGeo.computeBoundingSphere();

        const chordSegs = [];
        let maxWeight = 0;
        if (this.showCouplingChords && Array.isArray(this.edges)) {
            const pA = new THREE.Vector3();
            const pB = new THREE.Vector3();
            const mid = new THREE.Vector3();
            const ctrl = new THREE.Vector3();
            const sample = new THREE.Vector3();

            for (const edge of this.edges) {
                const a = mappedById.get(String(edge?.source ?? ''));
                const b = mappedById.get(String(edge?.target ?? ''));
                if (!a || !b) continue;

                const w = Math.abs(finiteNum(edge?.weight, 1));
                if (w > maxWeight) maxWeight = w;

                pA.set(a[0], a[1], a[2]);
                pB.set(b[0], b[1], b[2]);
                mid.addVectors(pA, pB).multiplyScalar(0.5);
                const weightFactor = Math.min(0.65, 0.2 + w * 0.25);
                ctrl.copy(mid).multiplyScalar(1 - weightFactor);

                const curve = new THREE.QuadraticBezierCurve3(pA, ctrl, pB);
                let prevPt = curve.getPoint(0);
                for (let s = 1; s <= ARC_SEGMENTS; s++) {
                    curve.getPoint(s / ARC_SEGMENTS, sample);
                    chordSegs.push(prevPt.x, prevPt.y, prevPt.z, sample.x, sample.y, sample.z);
                    prevPt = sample.clone();
                }
            }
        }
        if (this.chordsMat) {
            this.chordsMat.opacity = Math.max(0.32, Math.min(0.85, 0.35 + Math.min(1.5, maxWeight) * 0.25));
        }
        this.chordsGeo.setAttribute('position', new THREE.BufferAttribute(new Float32Array(chordSegs), 3));
        this.chordsGeo.computeBoundingSphere();
    }

    _updateReadouts(observables = null) {
        const now = performance.now();
        if (now - this._lastReadoutMs < 150) return;
        this._lastReadoutMs = now;

        const badge = this.container.querySelector('#psProvBadge');
        const prov = normalizeProvenance(this.momentumProvenance);
        const status = prov.status;
        if (badge) {
            let color = '#ffaa00';
            let label = `MOMENTUM: ${status.toUpperCase()}`;
            if (prov.tier === 'exact' || prov.tier === 'derived') {
                color = '#00ffcc';
                label = prov.tier === 'exact' ? 'MOMENTUM: EXACT' : 'MOMENTUM: DERIVED';
            } else if (prov.tier === 'reduced_order') {
                color = '#38bdf8';
                label = 'MOMENTUM: REDUCED_ORDER';
            } else if (prov.tier === 'visual') {
                color = '#c084fc';
                label = `MOMENTUM: VISUAL (${status.toUpperCase()})`;
            }
            badge.textContent = label;
            badge.style.color = color;
            badge.style.borderColor = `${color}66`;
        }

        const coh =
            typeof observables?.phase_coherence_r === 'number'
                ? observables.phase_coherence_r.toFixed(2)
                : this._computePhaseCoherence().toFixed(2);

        const summaryEl = this.container.querySelector('#psReadoutSummary');
        if (summaryEl) {
            summaryEl.textContent = `step ${this.step} · ${this.nodes.length} nodes · r=${coh}`;
        }

        const spreadEl = this.container.querySelector('#psReadoutSpread');
        if (spreadEl) {
            const posSpread = this._computePositionSpread().toFixed(2);
            const pNorm =
                typeof observables?.kinetic_or_momentum_norm === 'number'
                    ? observables.kinetic_or_momentum_norm.toFixed(2)
                    : this._computeMomentumNorm().toFixed(2);
            spreadEl.textContent = `spread: ${posSpread} ${this.units.length || 'fm'} · ||p||: ${pNorm}`;
        }

        const legendEl = this.container.querySelector('#psScaleLegend');
        if (legendEl) {
            const uLen = this.units?.length || 'fm';
            const uMom = this.units?.momentum || 'GeV/c';
            const xb = this.bounds?.x || [-10, 10];
            const yb = this.bounds?.y || [-10, 10];
            const zb = this.bounds?.z || [-10, 10];
            legendEl.textContent =
                `x:[${xb[0].toFixed(1)}, ${xb[1].toFixed(1)}] · y:[${yb[0].toFixed(1)}, ${yb[1].toFixed(1)}] · ` +
                `z:[${zb[0].toFixed(1)}, ${zb[1].toFixed(1)}] ${uLen} · p:${uMom}`;
        }
    }

    _computeMomentumNorm() {
        let acc = 0;
        for (const n of this.nodes) {
            if (n.momentum) {
                acc += n.momentum[0] ** 2 + n.momentum[1] ** 2 + n.momentum[2] ** 2;
            }
        }
        return Math.sqrt(acc);
    }

    _computePhaseCoherence() {
        if (!this.nodes.length) return 0;
        let re = 0;
        let im = 0;
        for (const n of this.nodes) {
            re += Math.cos(n.phase);
            im += Math.sin(n.phase);
        }
        return Math.hypot(re, im) / this.nodes.length;
    }

    _computePositionSpread() {
        if (!this.nodes.length) return 0;
        let mx = 0;
        let my = 0;
        let mz = 0;
        for (const n of this.nodes) {
            mx += n.position[0];
            my += n.position[1];
            mz += n.position[2];
        }
        const inv = 1 / this.nodes.length;
        mx *= inv;
        my *= inv;
        mz *= inv;
        let acc = 0;
        for (const n of this.nodes) {
            acc +=
                (n.position[0] - mx) ** 2 +
                (n.position[1] - my) ** 2 +
                (n.position[2] - mz) ** 2;
        }
        return Math.sqrt(acc * inv);
    }

    connect(url = '/ws/phasespace') {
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
                    // Ignore malformed frames
                }
            }
        };

        this.ws.onclose = () => {
            this._wsActive = false;
            if (this._disposed) return;
            this._reconnectTimer = setTimeout(() => this.connect(url), 2500);
        };
    }

    resize() {
        if (!this.renderer || !this.camera || !this.viewportWrap) return;
        const width = Math.max(1, this.viewportWrap.clientWidth || 640);
        const height = Math.max(1, this.viewportWrap.clientHeight || 420);
        this.camera.aspect = width / height;
        this.camera.updateProjectionMatrix();
        this.renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
        this.renderer.setSize(width, height, false);
    }

    _startLoop() {
        const tick = (now = performance.now()) => {
            if (this._disposed) return;
            this.animFrameId = requestAnimationFrame(tick);

            if (this._lastTickMs !== null) {
                const dt = clamp((now - this._lastTickMs) / 1000, 0, 0.05);
                if (this.nodes.length > 0 && dt > 0) {
                    this._motionClock += dt * 1.35;
                    this._rebuildSceneBuffers();
                }
            }
            this._lastTickMs = now;

            if (this.renderer && this.scene && this.camera) {
                this.renderer.render(this.scene, this.camera);
            }
        };
        this.animFrameId = requestAnimationFrame(tick);
    }

    destroy() {
        this._disposed = true;
        if (this.animFrameId) cancelAnimationFrame(this.animFrameId);
        if (this._reconnectTimer) clearTimeout(this._reconnectTimer);
        if (this._onResize) window.removeEventListener('resize', this._onResize);
        this._syncChannel?.close();
        this._telChannel?.close();
        if (this.ws) {
            this.ws.onclose = null;
            this.ws.close();
        }
        this.renderer?.dispose();
    }
}

if (typeof window !== 'undefined') {
    window.PhaseSpaceViewer = PhaseSpaceViewer;
}