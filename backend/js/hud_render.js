// =============================================================================
// hud_render.js — Holographic Topology Engine GPU Renderer (Three.js)
// -----------------------------------------------------------------------------
// All screen rendering (spectral shells, floor grid, nodes, tethers, overlays,
// gimbal) lives here.
// =============================================================================

import * as THREE from 'three';
window.__THREE = THREE;
import { CSS2DRenderer, CSS2DObject } from 'three/addons/renderers/CSS2DRenderer.js';
import { ReferenceFrameManager } from '/physics/reference_frames.js';
import { SubatomicNodeFactory } from '/physics/rendermath/index.js';
import { ThermalOverlay } from '/physics/visuals/thermal_overlay.js';
import { EmpOverlay } from '/physics/visuals/emp_overlay.js';
import { QETetherManager } from '/physics/visuals/qe_tether_manager.js';
import { AdSOverlay } from '/physics/visuals/ads_overlay.js';
import { SNROverlay } from '../physics/visuals/snr_overlay.js';
import { OpenSpaceOverlay } from '/physics/visuals/open_space_overlay.js';
import { DopplerShiftOverlay } from '/physics/visuals/doppler_shift_overlay.js';
import { TensegrityTensionManager } from '/physics/visuals/tensegrity_tension_manager.js';
import { VacuumFluctuationsManager } from '/physics/visuals/vacuum_fluctuations_manager.js';
import { evaluateNodeFromSchema } from '/physics/rendermath/index.js';


const subatomicFactory = new SubatomicNodeFactory();
const nodeRenderGroups = new Map();
window.__nodeRenderGroups = nodeRenderGroups;

// -----------------------------------------------------------------------------
// Constants & States
// -----------------------------------------------------------------------------
const MAX_NODES = 32;
const MAX_TETHERS = 48;
const MAX_PAIRS = 1200;
const SEGMENTS_PER_TETHER = 18;
const VERTS_PER_TETHER = SEGMENTS_PER_TETHER * 2;
const MAX_NODE_INSTANCES = 2048;

const REST_DIST = 90.0;
const FLOOR_Y = -80.0;
const BASE_SPAN = 500.0;
const PAIR_INTERACTION_RADIUS = 240.0;

// -----------------------------------------------------------------------------
// Module state
// -----------------------------------------------------------------------------
let initialized = false;
let renderer = null;
let labelRenderer = null;
let scene = null;
let camera = null;

let gizmoRenderer = null;
let gizmoScene = null;
let gizmoCamera = null;

let shellMaterial = null;
let shellMode = null;

let floorGrid = null;
let floorKey = '';

let nodeMesh = null;
let nodeGlow = null;
let dummyObject = null;
const nodeLabels = new Map();
const labelColor = new THREE.Color();

let tetherGeometry = null;
let tetherLines = null;
let tetherPositions = null;
let tetherColors = null;

let auraGeometry = null;
let auraLines = null;
let auraPositions = null;
let auraColors = null;

let ghostGeometry = null;
let ghostLines = null;
let ghostPositions = null;
let ghostColors = null;

let monoGeometry = null;
let monoPoints = null;
let monoPositions = null;
let monoColors = null;
const MONO_PER_TETHER = 3;

let vaporPoints = null;
let vaporMaterial = null;
const VAPOR_COUNT = 12000;

const EMP_RINGS_PER_NODE = 2;
const MAX_EMP_NODES = 8;

let thermalOverlay = null;
let empOverlay = null;
let qeTetherManager = null;
// --- 1. SNR GATE: Dedicated Red Technical Indicator Layer ---
let snrOverlay = null;
let snrGateGeometry = null;
let snrGateLines = null;
let snrGatePositions = null;
let snrGateColors = null;
const SNR_VERTS_PER_PAIR = 4; // Two orthogonal cross segments at each gated link midpoint
let snrGateInstancedMesh = null;
const SNR_BARS_PER_PAIR = 2; // Horizontal + vertical crosshair arm per gated link
const SNR_MAX_BARS = MAX_PAIRS * SNR_BARS_PER_PAIR;
const snrDummy = new THREE.Object3D();
let snrGateRenderState = {
    active: false,
    threshold: 0.05
};

let openSpaceOverlay = null;
let dopplerShiftOverlay = null;


let tensegrityTensionManager = null;
let vacuumFluctuationsManager = null;

let dopplerGeometry = null;
let dopplerLines = null;
let dopplerPositions = null;
let dopplerColors = null;

let phaseFluxInstancedMesh = null;
const FLUX_BARS_PER_PAIR = 2;
const FLUX_MAX_BARS = MAX_PAIRS * FLUX_BARS_PER_PAIR;
const fluxDummy = new THREE.Object3D();

let phaseFluxRenderState = {
    active: false,
    threshold: 0.35
};

let worldFrameLocked = false;
let activeDragNodeId = null;

let pinLocksInstancedMesh = null;
const pinDummy = new THREE.Object3D();

let highCouplingInstancedMesh = null;
const couplingDummy = new THREE.Object3D();

let pathDivergenceInstancedMesh = null;
const pathDivDummy = new THREE.Object3D();

let baseDeltaInstancedMesh = null;
const baseDeltaDummy = new THREE.Object3D();

let raycaster = null;
let pointerNDC = new THREE.Vector2();
let dragPlane = new THREE.Plane(new THREE.Vector3(0, 1, 0), 0);
let dragPoint = new THREE.Vector3();
let dragNode = null;
let isGizmoDragging = false;
let gizmoLastX = 0;
let gizmoLastY = 0;

let simulationTime = 0;
let lastTimestamp = performance.now();
let frameHandle = null;

const cameraState = {
    rotX: 0.3,
    rotY: 0.0,
    rotZ: 0.0,
    distance: 800
};

const fieldNodePos = Array.from({ length: MAX_NODES }, () => new THREE.Vector3());
const fieldNodeVel = Array.from({ length: MAX_NODES }, () => new THREE.Vector3());
const fieldNodeHot = new Array(MAX_NODES).fill(0);
const fieldTetherMid = Array.from({ length: MAX_TETHERS }, () => new THREE.Vector3());

const tempVec = new THREE.Vector3();
const tempColor = new THREE.Color();

const hudTelemetryChannel = typeof BroadcastChannel !== 'undefined'
    ? new BroadcastChannel('holographic_telemetry_channel')
    : null;
let lastOscPushTime = 0;

// -----------------------------------------------------------------------------
// Initialisation
// -----------------------------------------------------------------------------
let adsOverlay = null;
export function initHUDRenderer(options = {}) {
    if (initialized) return getAPI();

    const canvas = options.canvas || document.getElementById('hudCanvas');
    if (!canvas) throw new Error('[HUD Renderer] Missing #hudCanvas');

    scene = new THREE.Scene();
    scene.background = new THREE.Color(0x05050a);
    scene.fog = new THREE.FogExp2(0x05050a, 0.00055);

    window.referenceFrameManager = new ReferenceFrameManager(scene);
    window.referenceFrameManager.switchFrame('open', 1.0);

    qeTetherManager = new QETetherManager(scene);
    adsOverlay = new AdSOverlay(scene, window.referenceFrameManager, '#deck-body-content');
    window.adsOverlay = adsOverlay;
    thermalOverlay = new ThermalOverlay(scene, window.referenceFrameManager, '#deck-body-content');
    empOverlay = new EmpOverlay(scene, window.referenceFrameManager, '#deck-body-content');
    snrOverlay = new SNROverlay(scene, window.referenceFrameManager, '#deck-body-content');
    openSpaceOverlay = new OpenSpaceOverlay(scene, window.referenceFrameManager, '#deck-body-content');
    dopplerShiftOverlay = new DopplerShiftOverlay(scene, window.referenceFrameManager, '#deck-body-content');
    tensegrityTensionManager = new TensegrityTensionManager(scene, window.referenceFrameManager, '#deck-body-content');
    vacuumFluctuationsManager = new VacuumFluctuationsManager(scene, window.referenceFrameManager, '#deck-body-content');

    window.snrOverlay = snrOverlay;
    window.dopplerShiftOverlay = dopplerShiftOverlay;
    window.tensegrityTensionManager = tensegrityTensionManager;
    window.vacuumFluctuationsManager = vacuumFluctuationsManager;
    window.toggleThermalOverlay = function (active) {
        if (!thermalOverlay) return;
        if (active) {
            thermalOverlay.enable();
            setOverlays({ thermal: true });
        } else {
            thermalOverlay.disable();
            setOverlays({ thermal: false });
        }
    };

    window.toggleEmpOverlay = function (active) {
        if (!empOverlay) return;
        if (active) {
            empOverlay.enable();
            setOverlays({ emp: true });
        } else {
            empOverlay.disable();
            setOverlays({ emp: false });
        }
    };

    camera = new THREE.PerspectiveCamera(52, window.innerWidth / window.innerHeight, 1, 6000);
    camera.position.set(0, 180, 480);

    renderer = new THREE.WebGLRenderer({
        canvas,
        antialias: true,
        alpha: false,
        powerPreference: 'high-performance'
    });
    renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
    renderer.setSize(window.innerWidth, window.innerHeight);
    renderer.setClearColor(0x05050a, 1);
    renderer.outputColorSpace = THREE.SRGBColorSpace;
    renderer.toneMapping = THREE.ACESFilmicToneMapping;
    renderer.toneMappingExposure = 1.15;

    labelRenderer = new CSS2DRenderer();
    labelRenderer.setSize(window.innerWidth, window.innerHeight);
    const labelContainer = labelRenderer.domElement;
    labelContainer.style.position = 'fixed';
    labelContainer.style.top = '0';
    labelContainer.style.left = '0';
    labelContainer.style.pointerEvents = 'none';
    labelContainer.style.zIndex = '20';
    document.body.appendChild(labelContainer);

    dummyObject = new THREE.Object3D();
    raycaster = new THREE.Raycaster();

    buildNodeMeshes();
    // Create particle buffer geometry for point sprites
    const glowGeometry = new THREE.BufferGeometry();
    const positions = new Float32Array(MAX_NODE_INSTANCES * 3);
    glowGeometry.setAttribute('position', new THREE.BufferAttribute(positions, 3));

    const glowMaterial = new THREE.ShaderMaterial({
        uniforms: {
            uColor: { value: new THREE.Color(0xffffff) },
            uIntensity: { value: 1.0 }
        },
        vertexShader: `
            attribute vec3 instanceColor;
            attribute float instanceSize;
            varying vec3 vColor;
            void main() {
                vColor = instanceColor;
                vec4 mvPosition = modelViewMatrix * vec4(position, 1.0);
                gl_Position = projectionMatrix * mvPosition;
                // Scale point size based on distance and individual node radius/speed
                gl_PointSize = instanceSize * (300.0 / -mvPosition.z);
            }
        `,
        fragmentShader: `
            varying vec3 vColor;
            void main() {
                float dist = distance(gl_PointCoord, vec2(0.5));
                if (dist > 0.5) discard;
                
                // True radial gradient: 45% luminous core fading smoothly to 1% at outer edge
                float falloff = smoothstep(0.5, 0.0, dist);
                float alpha = mix(0.01, 0.45, falloff);
                
                gl_FragColor = vec4(vColor, alpha);
            }
        `,
        transparent: true,
        depthWrite: false,
        blending: THREE.AdditiveBlending,
        toneMapped: false
    });

    // Add custom attributes for instanced color and size per point
    glowGeometry.setAttribute('instanceColor', new THREE.InstancedBufferAttribute(new Float32Array(MAX_NODE_INSTANCES * 3), 3));
    glowGeometry.setAttribute('instanceSize', new THREE.InstancedBufferAttribute(new Float32Array(MAX_NODE_INSTANCES), 1));

    nodeGlow = new THREE.Points(glowGeometry, glowMaterial);
    scene.add(nodeGlow);

    buildTetherMeshes();
    buildVaporField();
    buildDopplerField();
    // keep these separated as they belong to different rendering systems.
    buildSnrGateMarkers();
    buildPhaseFluxMarkers();
    buildPinLocksMarkers();
    buildHighCouplingMarkers();
    buildPathDivergenceMarkers();
    buildBaseDeltaMarkers();
    buildShell(options.mode || 'open');
    buildGizmo(options.gizmoCanvas || document.getElementById('gizmoCanvas'));

    // Ensure empOverlay is initialized here:
    empOverlay = new EmpOverlay(scene, window.referenceFrameManager, '#deck-body-content');

    attachMainCanvasEvents(canvas);
    attachGizmoEvents(options.gizmoCanvas || document.getElementById('gizmoCanvas'));
    window.addEventListener('resize', handleResize);

    initialized = true;
    handleResize();
    setRenderMode(options.mode || 'open');
    lastTimestamp = performance.now();
    frameHandle = requestAnimationFrame(animationLoop);

    const api = getAPI();
    window.HUDRenderer = api;
    window.hudViewport = api;
    return api;
}

export function setWorldFrameLocked(locked) {
    worldFrameLocked = Boolean(locked);
    if (window.hudConfig) {
        window.hudConfig.worldFrameLocked = worldFrameLocked;
    }
    window.dispatchEvent(new CustomEvent('hud:world-lock-changed', {
        detail: { locked: worldFrameLocked }
    }));
}

let provenanceLabel = null;
let provenanceEl = null;

function ensureProvenanceObject() {
    if (provenanceLabel && provenanceEl) return { provenanceLabel, provenanceEl };

    provenanceEl = document.createElement('div');
    provenanceEl.className = 'hud-node-provenance';
    provenanceEl.style.cssText = [
        'pointer-events: none',
        'margin-left: 14px',
        'margin-top: 26px',
        'padding: 6px 8px',
        'border-radius: 4px',
        'background: rgba(6, 12, 22, 0.92)',
        'border: 1px solid rgba(0, 255, 204, 0.35)',
        'color: #e6fffb',
        'font: 11px/1.35 "Courier New", monospace',
        'white-space: nowrap',
        'box-shadow: 0 4px 14px rgba(0, 0, 0, 0.55)',
        'z-index: 25'
    ].join(';');

    provenanceLabel = new CSS2DObject(provenanceEl);
    provenanceLabel.center.set(0, 0);
    provenanceLabel.visible = false;
    scene.add(provenanceLabel);
    return { provenanceLabel, provenanceEl };
}

function escapeHtml(value) {
    return String(value ?? '')
        .replace(/&/g, '&amp;')
        .replace(/</g, '&lt;')
        .replace(/>/g, '&gt;')
        .replace(/"/g, '&quot;');
}

function formatNum(val, decimals = 2) {
    return typeof val === 'number' && Number.isFinite(val) ? val.toFixed(decimals) : null;
}

const PROVENANCE_LAYER_LABELS = {
    meshVisible: 'Mesh',
    subModels: 'Sub Model',
    ghostMesh: 'Ghost Mesh',
    tensors: 'Tensors',
    surfaceMesh: 'Surface Mesh',
    tethers: 'Tethers',
    referenceShells: 'Ref Shells',
    volumetricPulses: 'Pulses',
    observerCollapse: 'Collapse'
};

function getActiveNodeOverrides(node) {
    const opts = node?.meshOptions;
    if (!opts || typeof opts !== 'object') return [];

    const baseLayers = window.hudConfig?.layerStates && typeof window.hudConfig.layerStates === 'object'
        ? window.hudConfig.layerStates
        : {};

    const active = [];
    for (const [key, label] of Object.entries(PROVENANCE_LAYER_LABELS)) {
        const val = opts[key];
        if (typeof val !== 'boolean') continue;

        const baseline = key === 'meshVisible'
            ? true
            : (typeof baseLayers[key] === 'boolean' ? baseLayers[key] : true);

        if (val !== baseline) {
            active.push(`${label}: ${val ? 'On' : 'Off'}`);
        }
    }
    return active;
}

function updateProvenanceWindow(node) {
    if (!scene) return;
    const { provenanceLabel: labelObj, provenanceEl: el } = ensureProvenanceObject();

    if (!node) {
        labelObj.visible = false;
        return;
    }

    const meta = node.truthMeta && typeof node.truthMeta === 'object' ? node.truthMeta : {};
    const truthObj = typeof node.truthLabel === 'object' && node.truthLabel !== null
        ? node.truthLabel
        : null;

    // 1. Identity & role
    const nodeId = node.id || node.name || node.nodeId || 'Node';
    const nodeLabel = node.label && node.label !== nodeId ? node.label : '';
    const isCore = Boolean(node.isCore || node.tier === 'BULK_CORE');
    const isPinned = Boolean(node.isPinned || node.pinned || node.fixed);
    const roles = [];
    if (isCore) roles.push('BULK_CORE');
    if (isPinned) roles.push('PINNED');
    if (node.tier && !isCore) roles.push(String(node.tier));

    // 2. Epistemic provenance
    const truthTitle = truthObj
        ? (truthObj.label || truthObj.key || 'Unlabeled')
        : (node.truthLabel || 'Unlabeled');
    const truthIcon = truthObj?.icon ? `${truthObj.icon} ` : '';
    const truthColor = truthObj?.color || '#00ffcc';
    const confidence = node.confidenceLevel || meta.confidenceLevel || 'unspecified';
    const registryKey = meta.entryKey || meta.schemaKey || meta.registryKey || '';
    const speciesOrType = node.qftType || node.species || meta.species || meta.qftType || '';
    const referenceNote = meta.reference || meta.source || meta.benchmark || '';
    const validatedText = typeof meta.validated === 'boolean'
        ? (meta.validated ? 'yes' : 'no')
        : '';
    const description = truthObj?.description || meta.description || '';

    // 3. Live physical & simulation state
    const nx = node.position ? node.position.x : node.x;
    const ny = node.position ? node.position.y : node.y;
    const nz = node.position ? node.position.z : node.z;
    const xStr = formatNum(nx, 1);
    const yStr = formatNum(ny, 1);
    const zStr = formatNum(nz, 1);
    const posLine = (xStr !== null && yStr !== null && zStr !== null)
        ? `(${xStr}, ${yStr}, ${zStr})`
        : null;

    const vx = node.vx ?? node.velocity?.x;
    const vy = node.vy ?? node.velocity?.y;
    const vz = node.vz ?? node.velocity?.z;
    const speedVal = [vx, vy, vz].some((v) => typeof v === 'number' && Number.isFinite(v))
        ? Math.hypot(vx || 0, vy || 0, vz || 0)
        : null;
    const speedStr = speedVal !== null ? formatNum(speedVal, 2) : null;

    const phaseStr = formatNum(typeof node.phase === 'number' ? node.phase : node._phase, 2);
    const entropyStr = formatNum(node.entropy, 3);
    const kelvinStr = formatNum(node.kelvin, 0);
    const heatStr = formatNum(node.totalHeat, 2);

    // 4. Active per-node mesh/layer overrides
    const activeOverrides = getActiveNodeOverrides(node);

    const lines = [
        `<div style="display:flex;justify-content:space-between;gap:8px;border-bottom:1px solid rgba(148,163,184,0.2);padding-bottom:3px;margin-bottom:4px;">` +
        `<strong>${escapeHtml(nodeId)}${nodeLabel ? ` · ${escapeHtml(nodeLabel)}` : ''}</strong>` +
        (roles.length ? `<span style="color:#fbbf24;">${escapeHtml(roles.join('/'))}</span>` : '') +
        `</div>`,
        `<div style="font-weight:700;color:${escapeHtml(truthColor)};">${escapeHtml(truthIcon + truthTitle)}</div>`,
        `<div>Confidence: <strong>${escapeHtml(confidence)}</strong></div>`
    ];

    if (speciesOrType) {
        lines.push(`<div>Type/Schema: <strong>${escapeHtml(speciesOrType)}</strong></div>`);
    }
    if (registryKey) {
        lines.push(`<div>Registry: <strong>${escapeHtml(registryKey)}</strong></div>`);
    }
    if (validatedText) {
        lines.push(`<div>Validated: <strong>${escapeHtml(validatedText)}</strong></div>`);
    }
    if (referenceNote) {
        lines.push(`<div>Ref: ${escapeHtml(referenceNote)}</div>`);
    }

    if (activeOverrides.length > 0) {
        lines.push(
            `<div style="margin-top:4px;padding-top:3px;border-top:1px solid rgba(148,163,184,0.18);color:#5eead4;font-size:10px;max-width:250px;white-space:normal;">` +
            `Overrides: <strong>${escapeHtml(activeOverrides.join(', '))}</strong>` +
            `</div>`
        );
    }

    const telemetryParts = [];
    if (posLine) telemetryParts.push(`Pos ${posLine}`);
    if (speedStr !== null) telemetryParts.push(`|v| ${speedStr}`);
    if (phaseStr !== null) telemetryParts.push(`φ ${phaseStr}`);
    if (entropyStr !== null) telemetryParts.push(`S ${entropyStr}`);
    if (kelvinStr !== null) telemetryParts.push(`${kelvinStr}K`);
    if (heatStr !== null) telemetryParts.push(`Q ${heatStr}`);

    if (telemetryParts.length > 0) {
        lines.push(
            `<div style="margin-top:4px;padding-top:3px;border-top:1px solid rgba(148,163,184,0.18);color:#93c5fd;font-size:10px;max-width:250px;white-space:normal;">` +
            `${escapeHtml(telemetryParts.join(' · '))}` +
            `</div>`
        );
    }

    if (description) {
        lines.push(
            `<div style="margin-top:4px;max-width:250px;white-space:normal;color:#cbd5e1;font-size:10px;">${escapeHtml(description)}</div>`
        );
    }

    el.innerHTML = lines.join('');

    const worldScale = window.hudConfig?.worldScale ?? 1;
    labelObj.position.set(
        (nx || 0) * worldScale + 16,
        (ny || 0) * worldScale + 2,
        (nz || 0) * worldScale
    );
    labelObj.visible = true;
}

export function selectNodeHUD(node) {
    if (!node) return;

    const evalMeta = evaluateNodeFromSchema(node);
    if (evalMeta) {
        node.truthLabel = evalMeta.truthLabel;
        node.confidenceLevel = evalMeta.confidenceLevel;
        node.truthMeta = evalMeta;
    }

    window.selectedNode = node;
    updateProvenanceWindow(node);

    if (window.updateSelectedNodeInspector) {
        window.updateSelectedNodeInspector(node);
    }
    window.dispatchEvent(new CustomEvent('hud:node-selected', {
        detail: { node }
    }));
}

export function clearSelectionHUD() {
    window.selectedNode = null;
    updateProvenanceWindow(null);

    if (window.updateSelectedNodeInspector) {
        window.updateSelectedNodeInspector(null);
    }
    window.dispatchEvent(new CustomEvent('hud:node-selection-cleared'));
}

function isNodePinned(node) {
    if (!node || typeof node !== 'object') return false;
    return Boolean(
        node.isPinned ||
        node.pinned ||
        node.fixed ||
        node.flags?.pinned
    );
}

function setNodePinnedState(node, pinned) {
    if (!node || typeof node !== 'object') return;
    const nextPinned = Boolean(pinned);

    node.isPinned = nextPinned;
    if ('pinned' in node || nextPinned) node.pinned = nextPinned;
    if ('fixed' in node || nextPinned) node.fixed = nextPinned;

    if (node.flags && typeof node.flags === 'object') {
        node.flags.pinned = nextPinned;
    } else if (nextPinned) {
        node.flags = { pinned: true };
    }

    if (nextPinned) {
        node.vx = 0;
        node.vy = 0;
        node.vz = 0;
        if (node.velocity && typeof node.velocity === 'object') {
            node.velocity.x = 0;
            node.velocity.y = 0;
            node.velocity.z = 0;
        }
    }
}

export function releaseAllPinnedNodesHUD(nodes = window.nodes) {
    const targetNodes = Array.isArray(nodes) ? nodes : [];
    let releasedCount = 0;

    for (const node of targetNodes) {
        if (!node || typeof node !== 'object') continue;
        const wasPinned = isNodePinned(node);
        setNodePinnedState(node, false);
        if (node.flags && typeof node.flags === 'object') {
            node.flags.pinned = false;
        }
        node.fx = 0;
        node.fy = 0;
        node.fz = 0;
        if (wasPinned) {
            releasedCount += 1;
        }
    }

    if (typeof window.broadcastHUDStateToBuilder === 'function' && Array.isArray(window.nodes)) {
        window.broadcastHUDStateToBuilder(window.nodes);
    }
    if (typeof window.syncModelToTelemetryStream === 'function' && Array.isArray(window.nodes)) {
        window.syncModelToTelemetryStream(window.nodes, window.edges || []);
    }

    return releasedCount;
}

export function setColorPalette(schema) {
    if (!window.hudConfig) window.hudConfig = {};
    const targetSchema = schema || 'dynamic';
    window.hudConfig.colorPalette = targetSchema;

    if (!window.hudConfig.overlays) window.hudConfig.overlays = {};
    if (targetSchema === 'dynamic') {
        window.hudConfig.overlays.qe = false;
        window.hudConfig.overlays.quantumEntanglement = false;
        window.hudConfig.overlays.ads = false;
    }

    if (shellMaterial && shellMaterial.uniforms && shellMaterial.uniforms.uColorSchema) {
        const paletteModes = {
            'dynamic': 0, 'qe': 1, 'ads': 2, 'snr': 3,
            'thermal': 4, 'em': 5, 'doppler': 6, 'tension': 7,
            'vacuum': 8, 'composite': 9
        };
        shellMaterial.uniforms.uColorSchema.value = paletteModes[targetSchema] !== undefined ? paletteModes[targetSchema] : 0;
        shellMaterial.uniforms.uColorSchema.needsUpdate = true;
    }
}

export function setOverlays(overlays) {
    if (!window.hudConfig) window.hudConfig = {};
    window.hudConfig.overlays = Object.assign({}, window.hudConfig.overlays || {}, overlays || {});
}

function getAPI() {
    return {
        setMode: setRenderMode,
        resetCamera: resetRenderCamera,
        setColorPalette,
        setOverlays,
        getCameraState: () => ({ ...cameraState }),
        setCameraState: (next = {}) => {
            Object.assign(cameraState, next);
            updateCamera();
        },
        getRenderer: () => renderer,
        getScene: () => scene,
        getCamera: () => camera
    };
}

// -----------------------------------------------------------------------------
// Camera / viewport
// -----------------------------------------------------------------------------
function updateCamera() {
    const radius = cameraState.distance * 0.6;
    const pitch = cameraState.rotX;
    const yaw = cameraState.rotY;
    const cosPitch = Math.cos(pitch);

    camera.position.set(
        radius * Math.sin(yaw) * cosPitch,
        radius * Math.sin(pitch),
        radius * Math.cos(yaw) * cosPitch
    );
    camera.up.set(0, 1, 0);
    camera.lookAt(0, 0, 0);
    camera.rotateZ(cameraState.rotZ);
}

function handleResize() {
    if (!renderer || !camera) return;
    camera.aspect = window.innerWidth / window.innerHeight;
    camera.updateProjectionMatrix();
    renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
    renderer.setSize(window.innerWidth, window.innerHeight);
    if (labelRenderer) labelRenderer.setSize(window.innerWidth, window.innerHeight);
}

export function resetRenderCamera() {
    cameraState.rotX = 0.3;
    cameraState.rotY = 0.0;
    cameraState.rotZ = 0.0;
    cameraState.distance = 800;
}

const ALLOWED_REFERENCE_FRAMES = new Set([
    'open',
    'spheroid',
    'cubed',
    'toroidal',
    'hyperbolic',
]);

function normalizeRenderFrameMode(mode) {
    if (typeof mode !== 'string') return 'open';
    const normalized = mode.trim().toLowerCase();
    if (normalized === 'cubic') return 'cubed';
    return ALLOWED_REFERENCE_FRAMES.has(normalized) ? normalized : 'open';
}

export function setRenderMode(mode) {
    const nextMode = normalizeRenderFrameMode(mode);
    window.hudMode = nextMode;

    const nodes = getVisibleNodes();

    const scale = window.hudConfig?.worldScale || 1.0;
    if (nextMode === 'open') {
        if (openSpaceOverlay) {
            openSpaceOverlay.enable();
            openSpaceOverlay.captureBaseline(nodes);
        }
    } else {
        if (openSpaceOverlay) openSpaceOverlay.disable();
    }

    if (window.referenceFrameManager && window.referenceFrameManager.activeFrameType === nextMode) {
        window.referenceFrameManager.setScale(window.hudConfig?.worldScale || 1.0);
        return;
    }

    buildShell(nextMode);
}

// -----------------------------------------------------------------------------
// 3D Gimbal
// -----------------------------------------------------------------------------
function buildGizmo(canvas) {
    if (!canvas) return;

    gizmoRenderer = new THREE.WebGLRenderer({
        canvas,
        antialias: true,
        alpha: false,
        powerPreference: 'low-power'
    });
    gizmoRenderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
    gizmoRenderer.setSize(192, 100);
    gizmoRenderer.setClearColor(0x020205, 1);
    gizmoRenderer.outputColorSpace = THREE.SRGBColorSpace;

    gizmoScene = new THREE.Scene();
    gizmoCamera = new THREE.PerspectiveCamera(42, 192 / 100, 0.1, 100);

    const axes = [
        { dir: new THREE.Vector3(1, 0, 0), color: 0xff0055 },
        { dir: new THREE.Vector3(0, 1, 0), color: 0x00ffcc },
        { dir: new THREE.Vector3(0, 0, 1), color: 0x0066ff }
    ];

    axes.forEach(axis => {
        const arrow = new THREE.ArrowHelper(axis.dir, new THREE.Vector3(), 1.15, axis.color, 0.32, 0.18);
        gizmoScene.add(arrow);
        const tip = new THREE.Mesh(
            new THREE.SphereGeometry(0.07, 8, 6),
            new THREE.MeshBasicMaterial({ color: axis.color })
        );
        tip.position.copy(axis.dir).multiplyScalar(1.15);
        gizmoScene.add(tip);
    });

    gizmoScene.add(new THREE.Mesh(
        new THREE.SphereGeometry(0.045, 8, 6),
        new THREE.MeshBasicMaterial({ color: 0xffffff })
    ));
}

function renderGizmo() {
    if (!gizmoRenderer || !gizmoScene || !gizmoCamera) return;
    const dir = tempVec.copy(camera.position).normalize();
    gizmoCamera.position.copy(dir).multiplyScalar(3.4);
    gizmoCamera.up.set(0, 1, 0);
    gizmoCamera.lookAt(0, 0, 0);
    gizmoCamera.rotateZ(cameraState.rotZ);
    gizmoRenderer.render(gizmoScene, gizmoCamera);
}

function attachGizmoEvents(canvas) {
    if (!canvas) return;

    canvas.addEventListener('pointerdown', (event) => {
        isGizmoDragging = true;
        gizmoLastX = event.clientX;
        gizmoLastY = event.clientY;
        canvas.setPointerCapture?.(event.pointerId);
        canvas.style.cursor = 'grabbing';
        event.preventDefault();
    });

    canvas.addEventListener('pointermove', (event) => {
        if (!isGizmoDragging) return;
        const deltaX = event.clientX - gizmoLastX;
        const deltaY = event.clientY - gizmoLastY;

        cameraState.rotY += deltaX * 0.02;
        cameraState.rotX += deltaY * 0.02;
        cameraState.rotX = Math.max(-Math.PI / 2.2, Math.min(Math.PI / 2.2, cameraState.rotX));

        gizmoLastX = event.clientX;
        gizmoLastY = event.clientY;
    });

    const endDrag = (event) => {
        if (!isGizmoDragging) return;
        isGizmoDragging = false;
        canvas.releasePointerCapture?.(event.pointerId);
        canvas.style.cursor = 'grab';
    };

    canvas.addEventListener('pointerup', endDrag);
    canvas.addEventListener('pointercancel', endDrag);
    canvas.style.touchAction = 'none';
}

// -----------------------------------------------------------------------------
// Spectral reference manifolds
// -----------------------------------------------------------------------------
function buildShell(mode) {
    shellMode = mode || 'open';

    if (!shellMaterial) {
        shellMaterial = new THREE.ShaderMaterial({
            uniforms: {
                uTime: { value: 0 },
                uScale: { value: 1 },
                uWarp: { value: 1 },
                uOpacity: { value: 1 },
                uNodes: { value: Array.from({ length: MAX_NODES }, () => new THREE.Vector3()) },
                uNodeCount: { value: 0 },
                uColorSchema: { value: 0 }
            },
            vertexShader: `
                uniform float uTime;
                uniform float uScale;
                uniform float uWarp;
                uniform int uColorSchema;
                uniform vec3 uNodes[${MAX_NODES}];
                uniform int uNodeCount;

                varying vec3 vColor;
                varying float vHighlight;

                void main() {
                    vec3 p = position * uScale;
                    vec3 radial = normalize(p + vec3(0.0001));
                    float harmonic = sin(p.y * 0.045 + uTime * 0.7) * 1.6
                                   + cos(p.x * 0.040 - uTime * 0.5) * 1.25;
                    p += radial * harmonic;

                    float highlight = 0.0;
                    for (int i = 0; i < ${MAX_NODES}; i++) {
                        if (i >= uNodeCount) break;
                        vec3 node = uNodes[i];
                        float dist = distance(p, node);
                        if (dist < 120.0) {
                            float falloff = (120.0 - dist) / 120.0;
                            p += normalize(p - node + vec3(0.0001)) * falloff * 8.0 * uWarp;
                            highlight = max(highlight, falloff);
                        }
                    }

                    vHighlight = highlight;

                    // --- Dynamic Schema Color Routing ---
                    vec3 col = color; // fallback to geometry base
                    if (uColorSchema == 1) {
                        col = vec3(0.61, 0.30, 0.87); // QE Purple
                    } else if (uColorSchema == 2) {
                        col = vec3(0.54, 0.36, 0.96); // AdS Violet
                    } else if (uColorSchema == 3) {
                        col = vec3(0.06, 0.72, 0.50); // SNR Emerald
                    } else {
                        col = vec3(0.08, 0.50, 0.75); // Clean Default / Dynamic Blue-Cyan
                    }

                    vColor = col;
                    gl_Position = projectionMatrix * modelViewMatrix * vec4(p, 1.0);
                }
            `,
            fragmentShader: `
                uniform float uOpacity;
                varying vec3 vColor;
                varying float vHighlight;

                void main() {
                    vec3 col = mix(vColor, vec3(1.0), vHighlight * 0.55);
                    float alpha = (0.24 + vHighlight * 0.32) * uOpacity;
                    gl_FragColor = vec4(col, alpha);
                }
            `,
            transparent: true,
            depthWrite: false,
            blending: THREE.AdditiveBlending,
            vertexColors: true
        });
    }

    if (window.referenceFrameManager) {
        const currentScale = window.hudConfig?.worldScale || 1.0;
        window.referenceFrameManager.switchFrame(shellMode, currentScale);
    }
}
function createRadialGlowTexture() {
    const canvas = document.createElement('canvas');
    canvas.width = 128;
    canvas.height = 128;
    const ctx = canvas.getContext('2d');

    const gradient = ctx.createRadialGradient(64, 64, 0, 64, 64, 64);
    // Inner luminous core (15-20% opacity) fading smoothly to 1% at the outer boundary
    gradient.addColorStop(0.0, 'rgba(255, 255, 255, 0.95)');
    gradient.addColorStop(0.25, 'rgba(255, 255, 255, 0.40)');
    gradient.addColorStop(0.7, 'rgba(255, 255, 255, 0.12)');
    gradient.addColorStop(1.0, 'rgba(255, 255, 255, 0.01)');

    ctx.fillStyle = gradient;
    ctx.fillRect(0, 0, 128, 128);

    const texture = new THREE.CanvasTexture(canvas);
    texture.colorSpace = THREE.SRGBColorSpace;
    return texture;
}
// -----------------------------------------------------------------------------
// Nodes + labels
// -----------------------------------------------------------------------------
function buildNodeMeshes() {
    const geometry = new THREE.SphereGeometry(1, 16, 12);
    const material = new THREE.MeshBasicMaterial({
        toneMapped: false,
        transparent: false
    });

    nodeMesh = new THREE.InstancedMesh(geometry, material, MAX_NODE_INSTANCES);
    nodeMesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    nodeMesh.frustumCulled = false;
    nodeMesh.count = 0;

    const glowGeometry = new THREE.SphereGeometry(1, 16, 12);
    const glowTexture = createRadialGlowTexture();

    const glowMaterial = new THREE.MeshBasicMaterial({
        map: glowTexture,
        transparent: true,
        opacity: 0.85,
        depthWrite: false,
        blending: THREE.AdditiveBlending,
        toneMapped: false,
        side: THREE.DoubleSide
    });


    nodeGlow = new THREE.InstancedMesh(glowGeometry, glowMaterial, MAX_NODE_INSTANCES);
    nodeGlow.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    nodeGlow.frustumCulled = false;
    nodeGlow.count = 0;

    const white = new THREE.Color(0xffffff);
    for (let i = 0; i < MAX_NODE_INSTANCES; i++) {
        nodeMesh.setColorAt(i, white);
        nodeGlow.setColorAt(i, white);
    }

    scene.add(nodeGlow);
    scene.add(nodeMesh);
}

function getUniformNodeLabel(node, index = 0) {
    const data = node?.data || node || {};
    const id = String(
        data.id ??
        node?.id ??
        data.nodeId ??
        node?.nodeId ??
        ''
    ).trim();
    if (id) return id;
    return `Q-${String(index + 1).padStart(3, '0')}`;
}

function applyUniformHudLabelStyle(el, text) {
    if (!el) return;
    if (typeof text === 'string' && el.textContent !== text) {
        el.textContent = text;
    }
    el.style.setProperty('color', '#ffffff', 'important');
    el.style.setProperty('font', 'bold 14px "Courier New", monospace', 'important');
    el.style.setProperty('transform', 'translate(0%, -50%)', 'important');
    el.style.setProperty('margin-left', '14px', 'important');
}

function getNodeLabel(node, index = 0) {
    const key = getUniformNodeLabel(node, index);
    let label = nodeLabels.get(key);
    if (label) return label;

    const element = document.createElement('div');
    element.className = 'hud-node-label';
    element.style.position = 'absolute';
    element.style.font = 'bold 14px "Courier New", monospace';
    element.style.setProperty('color', '#ffffff', 'important');
    element.style.textShadow = '0 0 6px rgba(0, 0, 0, 0.95), 0 0 8px rgba(0, 255, 204, 0.35)';
    element.style.pointerEvents = 'none';
    element.style.whiteSpace = 'nowrap';
    element.style.transform = 'translate(0%, -50%)';
    element.style.marginLeft = '14px';
    element.style.zIndex = '20';
    element.textContent = key;

    label = new CSS2DObject(element);
    label.center.set(0, 0.5);
    label.userData.key = key;
    scene.add(label);
    nodeLabels.set(key, label);
    return label;
}

function updateNodeLabels(nodes, worldScale, visibleSet, resolvedColors) {
    nodeLabels.forEach((label, key) => {
        if (!visibleSet.has(key)) label.visible = false;
    });

    nodes.forEach((node, idx) => {
        const key = getUniformNodeLabel(node, idx);
        visibleSet.add(key);
        const label = getNodeLabel(node, idx);
        const el = label.element;
        if (el && el.textContent !== key) {
            el.textContent = key;
        }

        label.visible = true;
        const nx = node.position ? node.position.x : (node.x || 0);
        const ny = node.position ? node.position.y : (node.y || 0);
        const nz = node.position ? node.position.z : (node.z || 0);
        label.position.set(
            nx * worldScale + 16,
            ny * worldScale + 2,
            nz * worldScale
        );

        if (el) {
            if (el.textContent !== key) el.textContent = key;
            el.style.font = 'bold 14px "Courier New", monospace';
            el.style.setProperty('color', '#ffffff', 'important');
            el.style.transform = 'translate(0%, -50%)';
        }

        const c = resolvedColors[idx] || labelColor.set(node.color || '#10b981');
        el.style.color = `rgba(${Math.round(c.r * 255)}, ${Math.round(c.g * 255)}, ${Math.round(c.b * 255)}, 0.95)`;
        applyUniformHudLabelStyle(el, key);
    });
}
function resolveSchemaNodeColor(node, palette, speed, isCore, outColor) {
    const baseHex = node.color || (isCore ? '#ffffff' : '#10b981');
    switch (palette) {
        case 'qe':
            outColor.set(isCore ? '#38bdf8' : '#a855f7');
            break;
        case 'ads':
            outColor.set(isCore ? '#facc15' : '#8b5cf6');
            break;
        case 'snr':
            outColor.set((node.entropy !== undefined && node.entropy < 0) ? '#ef4444' : '#10b981');
            break;
        case 'thermal':
            if (speed > 1.0 || isCore) outColor.setRGB(1.0, 0.32, 0.08);
            else outColor.setRGB(0.28, 0.52, 1.0);
            break;
        case 'em':
            outColor.set(isCore ? '#00f0ff' : '#3b82f6');
            break;
        case 'doppler':
            outColor.set((node.vx || 0) >= 0 ? '#06b6d4' : '#f43f5e');
            break;
        case 'tension':
            outColor.set(node.isPinned ? '#f59e0b' : '#00ffcc');
            break;
        case 'vacuum':
            outColor.set('#34d399');
            break;
        case 'composite':
            outColor.set(isCore ? '#ffffff' : '#c084fc');
            break;
        case 'dynamic':
        default:
            outColor.set(baseHex);
            break;
    }
    return outColor;
}

const THERMAL_GRADIENT_24 = (() => {
    const stops = [];
    const count = 24;
    for (let i = 0; i < count; i++) {
        const u = i / (count - 1);
        let r, g, b;

        if (u < 0.35) {
            const k = u / 0.35;
            r = 0.38 + 0.52 * k;
            g = 0.06 + 0.10 * Math.pow(k, 1.3);
            b = 0.05 + 0.03 * Math.sin(k * Math.PI);
        } else if (u < 0.72) {
            const k = (u - 0.35) / 0.37;
            r = 0.90 + 0.10 * Math.sin(k * Math.PI * 0.5);
            g = 0.16 + 0.68 * Math.pow(k, 1.15);
            b = 0.05 + 0.22 * Math.pow(k, 1.8);
        } else {
            const k = (u - 0.72) / 0.28;
            r = 1.00 - 0.22 * Math.pow(k, 1.2);
            g = 0.84 + 0.16 * k;
            b = 0.27 + 0.73 * Math.pow(k, 0.9);
        }

        stops.push({ pos: u, r, g, b });
    }
    return stops;
})();

function sampleContinuousThermalColor(heatNorm, outColor) {
    const t = Math.max(0, Math.min(1, heatNorm));
    const stops = THERMAL_GRADIENT_24;
    const scaled = t * (stops.length - 1);
    const idx = Math.min(stops.length - 2, Math.max(0, Math.floor(scaled)));
    const localT = scaled - idx;

    const a = stops[idx];
    const b = stops[idx + 1];

    outColor.setRGB(
        a.r + (b.r - a.r) * localT,
        a.g + (b.g - a.g) * localT,
        a.b + (b.b - a.b) * localT
    );
    return outColor;
}

const EM_GRADIENT_24 = (() => {
    const stops = [];
    const count = 24;
    for (let i = 0; i < count; i++) {
        const u = i / (count - 1);
        let r, g, b;

        if (u < 0.4) {
            // Lower EM activity: deep cobalt/indigo -> rich electric blue
            const k = u / 0.4;
            r = 0.10 + 0.08 * k;
            g = 0.22 + 0.43 * Math.pow(k, 1.15);
            b = 0.65 + 0.35 * k;
        } else if (u < 0.78) {
            // Mid EM activity: electric blue -> bright cyan / aqua
            const k = (u - 0.4) / 0.38;
            r = 0.18 + 0.22 * Math.pow(k, 1.3);
            g = 0.65 + 0.33 * k;
            b = 1.00;
        } else {
            // High EM activity: bright cyan -> luminous ice-white
            const k = (u - 0.78) / 0.22;
            r = 0.40 + 0.55 * k;
            g = 0.98 + 0.02 * k;
            b = 1.00;
        }

        stops.push({ pos: u, r, g, b });
    }
    return stops;
})();

function sampleContinuousEMColor(emNorm, outColor) {
    const t = Math.max(0, Math.min(1, emNorm));
    const stops = EM_GRADIENT_24;
    const scaled = t * (stops.length - 1);
    const idx = Math.min(stops.length - 2, Math.max(0, Math.floor(scaled)));
    const localT = scaled - idx;

    const a = stops[idx];
    const b = stops[idx + 1];

    outColor.setRGB(
        a.r + (b.r - a.r) * localT,
        a.g + (b.g - a.g) * localT,
        a.b + (b.b - a.b) * localT
    );
    return outColor;
}
// Node & Point Sprite Color Assignment (updateNodes): Maps node positions, sizes, and point-sprite aura glow colors (nodeGlow).
function updateNodes(nodes, worldScale, palette, overlays, intensity) {
    const count = Math.min(nodes.length, MAX_NODE_INSTANCES);
    const visibleSet = new Set();
    const resolvedColors = new Array(count);

    nodeMesh.count = count;

    const empActive = !!(overlays.emp || palette === 'em');
    const thermalActive = !!overlays.thermal || palette === 'thermal';
    const waveActive = !!overlays.wave; // <--- Add this back
    const qeActive = !!(overlays.qe || overlays.quantumEntanglement || palette === 'qe');
    const compositeActive = palette === 'composite';
    const activeKeys = new Set();

    const cameraDistance = camera ? camera.position.distanceTo(new THREE.Vector3(0, 0, 0)) : 480;
    const time = simulationTime || 0;
    const dt = 0.016;

    const layerStates = {
        surfaceMesh: true,
        subModels: true,
        ghostMesh: true,
        referenceShells: true,
        tethers: true,
        tensors: true,
        volumetricPulses: true,
        observerCollapse: cameraDistance < 6.0
    };

    // Fetch buffer attribute references once before the loop
    const positionsAttr = nodeGlow.geometry.attributes.position;
    const colorsAttr = nodeGlow.geometry.attributes.instanceColor;
    const sizesAttr = nodeGlow.geometry.attributes.instanceSize;

    const seenKeyCounts = new Map();

    for (let i = 0; i < count; i++) {
        const node = nodes[i];
        const rawId = node?.id ?? node?.name;
        const baseKey = rawId !== undefined && rawId !== null && String(rawId).trim() !== ''
            ? String(rawId).trim()
            : `node-${i}`;
        const dupCount = seenKeyCounts.get(baseKey) || 0;
        seenKeyCounts.set(baseKey, dupCount + 1);
        const key = dupCount === 0 ? baseKey : `${baseKey}__dup${dupCount}`;
        const isCore = node.tier === 'BULK_CORE' || node.isCore;
        const speed = Math.sqrt(
            (node.vx || 0) ** 2 + (node.vy || 0) ** 2 + (node.vz || 0) ** 2
        );
        const radius = (isCore ? 8.0 : 5.0) * (0.9 + Math.min(0.35, speed * 0.05));
        const x = (node.position ? node.position.x : node.x || 0) * worldScale;
        const y = (node.position ? node.position.y : node.y || 0) * worldScale;
        const z = (node.position ? node.position.z : node.z || 0) * worldScale;

        // 1. Update solid node mesh matrix (unchanged)
        dummyObject.position.set(x, y, z);
        dummyObject.scale.setScalar(radius);
        dummyObject.rotation.set(0, 0, 0);
        dummyObject.updateMatrix();
        nodeMesh.setMatrixAt(i, dummyObject.matrix);

        const nodeCol = resolveSchemaNodeColor(node, palette, speed, isCore, new THREE.Color());
        if (window.selectedNode === node) {
            nodeCol.setHex(0xfacc15);
        }
        resolvedColors[i] = nodeCol;
        nodeMesh.setColorAt(i, nodeCol);

        // 2. Set point sprite position directly
        positionsAttr.setXYZ(i, x, y, z);

        let glowRadius = radius * 2.5;
        tempColor.copy(nodeCol);

        const safeDt = Math.max(0.001, Math.min(0.05, dt || 0.016));
        const rawEmNorm = Math.max(0, Math.min(1, speed / 1.8));
        const prevEm = typeof node._smoothEm === 'number' ? node._smoothEm : rawEmNorm;
        const emAlpha = 1.0 - Math.exp(-safeDt * 2.4);
        const smoothEm = prevEm + (rawEmNorm - prevEm) * emAlpha;
        node._smoothEm = smoothEm;

        if (empActive) {
            const spreadEm = Math.pow(smoothEm, 0.78);
            sampleContinuousEMColor(spreadEm, tempColor);
            glowRadius = radius * (1.8 + spreadEm * 1.6);
            const emScale = (0.35 + spreadEm * 0.75) * Math.max(0.25, intensity);
            tempColor.multiplyScalar(emScale);
        } else if (thermalActive) {
            const maxSpeedRef = 4.0;
            const targetHeat = Math.max(0, Math.min(1, speed / maxSpeedRef));

            const prevHeat = typeof node._smoothThermal === 'number' ? node._smoothThermal : targetHeat;
            const graceAlpha = 1.0 - Math.exp(-dt * 2.8);
            const smoothHeat = prevHeat + (targetHeat - prevHeat) * graceAlpha;
            node._smoothThermal = smoothHeat;

            node.kelvin = 250 + smoothHeat * 4750;
            node.totalHeat = 0.4 + smoothHeat * 4.6;

            sampleContinuousThermalColor(smoothHeat, tempColor);

            glowRadius = radius * (2.1 + smoothHeat * 1.9);
            const brightnessScale = (0.45 + smoothHeat * 0.65) * Math.max(0.25, intensity);
            tempColor.multiplyScalar(brightnessScale);

            // Clean scalar intensity without compounding distortion
        } else if (qeActive || palette === 'qe') {
            tempColor.setHex(0xa855f7); // Or 0x7b2cbf for deep violet
            glowRadius = radius * 3.2;
        } else if (waveActive) {
            tempColor.setRGB(0.0, 1.0, 0.94);
            glowRadius = radius * 3.2;
        } else if (compositeActive) {
            glowRadius = radius * 3.8;
        }

        if (!thermalActive) {
            tempColor.multiplyScalar(0.55 * Math.max(0.25, intensity));
        }

        // 3. Assign color and point size to the point sprite attribute buffers
        colorsAttr.setXYZ(i, tempColor.r, tempColor.g, tempColor.b);
        sizesAttr.setX(i, glowRadius * 14.0); // Scale multiplier for point sprite pixel sizing
        activeKeys.add(key);
        let renderGroup = nodeRenderGroups.get(key);
        if (!renderGroup) {
            renderGroup = new THREE.Group();
            scene.add(renderGroup);

            let qftType = node.qftType;
            if (!qftType) {
                if (node.id === 'N-001') qftType = 'ENTANGLEMENT_PAIR';
                else if (node.id === 'N-002' || isCore) qftType = 'GRAVITON_TENSOR';
                else if (node.id === 'N-003') qftType = 'ELECTRON_DIRAC';
                else qftType = 'QUARK_TRIAD';
            }

            subatomicFactory.attachRenderer(renderGroup, qftType, node);
            renderGroup.scale.setScalar(7.0 * worldScale);
            nodeRenderGroups.set(key, renderGroup);
        }
        renderGroup.position.set(x, y, z);

        const opts = getNodeMeshOptions(node);
        const effectiveLayerStates = getEffectiveNodeLayerStates(node, layerStates);
        renderGroup.visible = opts.meshVisible !== false;

        if (renderGroup.visible && typeof subatomicFactory?.updateNode === 'function') {
            subatomicFactory.updateNode(
                renderGroup,
                time,
                dt,
                effectiveLayerStates,
                cameraDistance,
                palette,
                nodeCol
            );
        }
    }
    nodeRenderGroups.forEach((group, key) => {
        if (!activeKeys.has(key)) {
            scene.remove(group);
            group.traverse((child) => {
                if (child.geometry) child.geometry.dispose();
                if (child.material) {
                    if (Array.isArray(child.material)) {
                        child.material.forEach(m => m.dispose());
                    } else {
                        child.material.dispose();
                    }
                }
            });
            nodeRenderGroups.delete(key);
        }
    });

    // Update matrix flags for standard instanced node mesh
    nodeMesh.instanceMatrix.needsUpdate = true;
    if (nodeMesh.instanceColor) nodeMesh.instanceColor.needsUpdate = true;

    // Update geometry draw range for points if count changes
    nodeGlow.geometry.setDrawRange(0, count);

    // Point sprite buffer updates (removed invalid instanceMatrix calls)
    nodeGlow.geometry.attributes.position.needsUpdate = true;
    nodeGlow.geometry.attributes.instanceColor.needsUpdate = true;
    nodeGlow.geometry.attributes.instanceSize.needsUpdate = true;

    updateNodeLabels(nodes, worldScale, visibleSet, resolvedColors);
}
// -----------------------------------------------------------------------------
// Tethers
// -----------------------------------------------------------------------------
function makeDynamicLines(maxVerts, opacity, size = 1) {
    const geometry = new THREE.BufferGeometry();
    const positions = new Float32Array(maxVerts * 3);
    const colors = new Float32Array(maxVerts * 3);
    geometry.setAttribute('position', new THREE.BufferAttribute(positions, 3).setUsage(THREE.DynamicDrawUsage));
    geometry.setAttribute('color', new THREE.BufferAttribute(colors, 3).setUsage(THREE.DynamicDrawUsage));
    geometry.setDrawRange(0, 0);

    const material = new THREE.LineBasicMaterial({
        vertexColors: true,
        transparent: true,
        opacity,
        blending: THREE.AdditiveBlending,
        depthWrite: false,
        toneMapped: false
    });

    const lines = new THREE.LineSegments(geometry, material);
    lines.frustumCulled = false;
    scene.add(lines);
    return { geometry, positions, colors, lines, material, size };
}

function buildTetherMeshes() {
    const tail = makeDynamicLines(MAX_PAIRS * VERTS_PER_TETHER, 0.72);
    tetherGeometry = tail.geometry;
    tetherPositions = tail.positions;
    tetherColors = tail.colors;
    tetherLines = tail.lines;

    const aura = makeDynamicLines(MAX_PAIRS * 2, 0.26);
    auraGeometry = aura.geometry;
    auraPositions = aura.positions;
    auraColors = aura.colors;
    auraLines = aura.lines;
    auraLines.visible = false;

    const ghost = makeDynamicLines(MAX_PAIRS * 4, 0.30);
    ghostGeometry = ghost.geometry;
    ghostPositions = ghost.positions;
    ghostColors = ghost.colors;
    ghostLines = ghost.lines;
    ghostLines.visible = false;

    monoGeometry = new THREE.BufferGeometry();
    monoPositions = new Float32Array(MAX_PAIRS * MONO_PER_TETHER * 3);
    monoColors = new Float32Array(MAX_PAIRS * MONO_PER_TETHER * 3);
    monoGeometry.setAttribute('position', new THREE.BufferAttribute(monoPositions, 3).setUsage(THREE.DynamicDrawUsage));
    monoGeometry.setAttribute('color', new THREE.BufferAttribute(monoColors, 3).setUsage(THREE.DynamicDrawUsage));
    monoGeometry.setDrawRange(0, 0);
    monoPoints = new THREE.Points(monoGeometry, new THREE.PointsMaterial({
        size: 3.4,
        sizeAttenuation: true,
        vertexColors: true,
        transparent: true,
        opacity: 0.9,
        blending: THREE.AdditiveBlending,
        depthWrite: false,
        toneMapped: false
    }));
    monoPoints.frustumCulled = false;
    monoPoints.visible = false;
    scene.add(monoPoints);
}


function buildPairList(nodes, edges, worldScale) {
    window.buildPairList = buildPairList;
    const pairs = [];
    const seenKeys = new Set();

    const pairKey = (a, b) => {
        const ka = a.id || a.name || a;
        const kb = b.id || b.name || b;
        return ka < kb ? `${ka}::${kb}` : `${kb}::${ka}`;
    };

    const makePair = (a, b) => {
        const axRaw = a.position ? a.position.x : (a.x || 0);
        const ayRaw = a.position ? a.position.y : (a.y || 0);
        const azRaw = a.position ? a.position.z : (a.z || 0);
        const bxRaw = b.position ? b.position.x : (b.x || 0);
        const byRaw = b.position ? b.position.y : (b.y || 0);
        const bzRaw = b.position ? b.position.z : (b.z || 0);

        const ax = axRaw * worldScale;
        const ay = ayRaw * worldScale;
        const az = azRaw * worldScale;
        const bx = bxRaw * worldScale;
        const by = byRaw * worldScale;
        const bz = bzRaw * worldScale;

        const dx = bx - ax;
        const dy = by - ay;
        const dz = bz - az;
        const dist = Math.sqrt(dx * dx + dy * dy + dz * dz);
        const rawDist = Math.sqrt((bxRaw - axRaw) ** 2 + (byRaw - ayRaw) ** 2 + (bzRaw - azRaw) ** 2);

        return {
            a, b, nodeA: a, nodeB: b,
            ax, ay, az, bx, by, bz,
            dx, dy, dz, dist, rawDist,
            tension: Math.min(1.0, Math.abs(rawDist - REST_DIST) / REST_DIST)
        };
    };

    const hasExplicitEdges = Array.isArray(edges) && edges.length > 0;
    if (hasExplicitEdges) {
        const nodeMap = new Map();
        nodes.forEach((n, idx) => {
            if (n.id) nodeMap.set(String(n.id), n);
            if (n.name) nodeMap.set(String(n.name), n);
            nodeMap.set(idx, n);
        });

        for (let i = 0; i < edges.length; i++) {
            const e = edges[i];
            const srcKey = typeof e.source === 'object' && e.source !== null ? (e.source.id || e.source.name) : (e.source ?? e.from);
            const tgtKey = typeof e.target === 'object' && e.target !== null ? (e.target.id || e.target.name) : (e.target ?? e.to);
            const a = nodeMap.get(String(srcKey)) || (typeof srcKey === 'number' ? nodes[srcKey] : null);
            const b = nodeMap.get(String(tgtKey)) || (typeof tgtKey === 'number' ? nodes[tgtKey] : null);
            if (a && b && a !== b) {
                const key = pairKey(a, b);
                if (!seenKeys.has(key)) {
                    seenKeys.add(key);
                    pairs.push(makePair(a, b));
                }
            }
        }
        return pairs;
    }

    // Surface proximity-coupled interactions when edges are sparse or omitted
    if (nodes.length > 1 && pairs.length < MAX_PAIRS) {
        const maxRawDist = edges && edges.length > 0 ? PAIR_INTERACTION_RADIUS : Infinity;
        for (let i = 0; i < nodes.length && pairs.length < MAX_PAIRS; i++) {
            const a = nodes[i];
            const axRaw = a.position ? a.position.x : (a.x || 0);
            const ayRaw = a.position ? a.position.y : (a.y || 0);
            const azRaw = a.position ? a.position.z : (a.z || 0);

            for (let j = i + 1; j < nodes.length && pairs.length < MAX_PAIRS; j++) {
                const b = nodes[j];
                const key = pairKey(a, b);
                if (seenKeys.has(key)) continue;

                const bxRaw = b.position ? b.position.x : (b.x || 0);
                const byRaw = b.position ? b.position.y : (b.y || 0);
                const bzRaw = b.position ? b.position.z : (b.z || 0);
                const rawDist = Math.hypot(bxRaw - axRaw, byRaw - ayRaw, bzRaw - azRaw);

                if (rawDist <= maxRawDist) {
                    seenKeys.add(key);
                    pairs.push(makePair(a, b));
                }
            }
        }
    }

    if (pairs.length > MAX_PAIRS) {
        pairs.sort((a, b) => a.dist - b.dist);
        pairs.length = MAX_PAIRS;
    }
    return pairs;
}

function pushVertex(positions, colors, index, x, y, z, color) {
    const offset = index * 3;
    positions[offset] = x;
    positions[offset + 1] = y;
    positions[offset + 2] = z;
    colors[offset] = color.r;
    colors[offset + 1] = color.g;
    colors[offset + 2] = color.b;
    return index + 1;
}

function updateTethers(pairs, time, interpMode, palette, overlays, intensity, noiseThresh = 0.05) {
    let vi = 0;
    const stepMode = interpMode === 'discrete';
    const waveScale = interpMode === 'spline' ? 1.5 : 1.0;
    const primaryCol = new THREE.Color(0x06b6d4);
    const highTensionCol = new THREE.Color(0xff8c00);
    const color = new THREE.Color();

    if (palette === 'qe') { primaryCol.set(0xa855f7); highTensionCol.set(0xc77dff); }
    else if (palette === 'ads') { primaryCol.set(0x8b5cf6); highTensionCol.set(0xfacc15); }
    else if (palette === 'snr') { primaryCol.set(0x10b981); highTensionCol.set(0xef4444); }
    else if (palette === 'thermal') { primaryCol.set(0x3b82f6); highTensionCol.set(0xf97316); }
    else if (palette === 'em') { primaryCol.set(0x00f0ff); highTensionCol.set(0x3b82f6); }
    else if (palette === 'doppler') { primaryCol.set(0x06b6d4); highTensionCol.set(0xf43f5e); }
    else if (palette === 'tension') { primaryCol.set(0x00ffcc); highTensionCol.set(0xf59e0b); }
    else if (palette === 'vacuum') { primaryCol.set(0x34d399); highTensionCol.set(0x6ee7b7); }

    const auraActive = palette === 'ads' || palette === 'qe' || palette === 'composite' || !!overlays.ads;
    const signalParticlesActive = palette === 'snr' || palette === 'em' || palette === 'composite';
    const multipathActive = !!overlays.multipath;
    const waveOverlay = !!overlays.wave || !!overlays.qe;
    const noiseAttenuation = Math.max(0.2, 1.0 - noiseThresh * 1.5);

    let ai = 0;
    let gi = 0;
    let mi = 0;

    for (let p = 0; p < pairs.length; p++) {
        const pair = pairs[p];
        const { ax, ay, az, bx, by, bz, dx, dy, dz, dist, tension } = pair;
        if (dist < 0.001) continue;
        // Tether Gradient & Style Routing (updateTethers): Line geometry, tension colors, aura passes, and signal particle flow along node connections.
        color.copy(tension > 0.55 ? highTensionCol : primaryCol);

        // GPU Vapor Field Shaders (buildVaporField & updateVaporField): Volumetric background haze, atmospheric particle density, and dynamic glow passes.
        if (stepMode) {
            const steps = 8;
            for (let s = 0; s < steps; s++) {
                const t0 = s / steps;
                const t1 = (s + 1) / steps;
                const x0 = ax + dx * t0;
                const y0 = ay + dy * t0;
                const z0 = az + dz * t0;
                const x1 = ax + dx * t1;
                const y1 = ay + dy * t1;
                const z1 = az + dz * t1;
                vi = pushVertex(tetherPositions, tetherColors, vi, x0, y0, z0, color);
                vi = pushVertex(tetherPositions, tetherColors, vi, x1, y0, z0, color);
                vi = pushVertex(tetherPositions, tetherColors, vi, x1, y0, z0, color);
                vi = pushVertex(tetherPositions, tetherColors, vi, x1, y1, z1, color);
            }
        } else {
            const nx = -dz / dist;
            const nz = dx / dist;
            const amplitude = 2.5 * tension * waveScale;
            const qeActive = !!(overlays?.qe || overlays?.quantumEntanglement || palette === 'qe');
            const worldScale = window.hudConfig?.worldScale ?? 1.0;
            let prevX = ax, prevY = ay, prevZ = az;

            for (let s = 1; s <= SEGMENTS_PER_TETHER; s++) {
                const t = s / SEGMENTS_PER_TETHER;
                const envelope = Math.sin(t * Math.PI);
                const wave = Math.sin(t * Math.PI * 6.0 + time * 1.5) * amplitude * envelope;
                const vertical = Math.sin(t * Math.PI * 4.0 + time * 1.15) * amplitude * 0.45 * envelope;
                const x = ax + dx * t + nx * wave;
                const y = ay + dy * t + vertical;
                const z = az + dz * t + nz * wave;

                vi = pushVertex(tetherPositions, tetherColors, vi, prevX, prevY, prevZ, color);
                vi = pushVertex(tetherPositions, tetherColors, vi, x, y, z, color);
                prevX = x; prevY = y; prevZ = z;
            }
        }

        if (auraActive && ai + 2 <= MAX_PAIRS * 2) {
            tempColor.setRGB(0.66, 0.33, 0.97).multiplyScalar(0.55 + Math.abs(Math.sin(time * 4.0 + dist * 0.05)) * 0.25);
            ai = pushVertex(auraPositions, auraColors, ai, ax, ay, az, tempColor);
            ai = pushVertex(auraPositions, auraColors, ai, bx, by, bz, tempColor);
        }

        if (multipathActive && gi + 4 <= MAX_PAIRS * 4) {
            const ox = -dy / dist * 16.0;
            const oz = dx / dist * 16.0;
            for (let m = 1; m <= 2; m++) {
                const offset = m * 16.0 + Math.sin(time * 3.0 + m) * 4.0;
                tempColor.setRGB(0.94, 0.75, 0.16).multiplyScalar(0.42 / m);
                gi = pushVertex(ghostPositions, ghostColors, gi, ax + ox * offset / 16, ay, az + oz * offset / 16, tempColor);
                gi = pushVertex(ghostPositions, ghostColors, gi, bx + ox * offset / 16, by, bz + oz * offset / 16, tempColor);
            }
        }

        if (signalParticlesActive && mi + MONO_PER_TETHER * 3 <= MAX_PAIRS * MONO_PER_TETHER * 3) {
            const nodeA = pair.nodeA || pair.a || {};
            const nodeB = pair.nodeB || pair.b || {};
            const speedA = Math.hypot(nodeA.vx || 0, nodeA.vy || 0, nodeA.vz || 0);
            const speedB = Math.hypot(nodeB.vx || 0, nodeB.vy || 0, nodeB.vz || 0);

            // Project relative node velocity onto normalized tether direction (dx, dy, dz)
            const invDist = dist > 1e-4 ? 1.0 / dist : 0.0;
            const tx = dx * invDist;
            const ty = dy * invDist;
            const tz = dz * invDist;
            const relVx = (nodeB.vx || 0) - (nodeA.vx || 0);
            const relVy = (nodeB.vy || 0) - (nodeA.vy || 0);
            const relVz = (nodeB.vz || 0) - (nodeA.vz || 0);
            const axialDrift = Math.max(-0.25, Math.min(0.25, (relVx * tx + relVy * ty + relVz * tz) * 0.08));

            const avgSpeed = (speedA + speedB) * 0.5;
            const emNorm = Math.max(0, Math.min(1, avgSpeed / 1.8));
            const dotColor = new THREE.Color();

            for (let i = 0; i < MONO_PER_TETHER; i++) {
                const phase = i / MONO_PER_TETHER;
                const t = ((time * (0.16 + emNorm * 0.14) + axialDrift + phase) % 1.0 + 1.0) % 1.0;

                // Slight lateral vector offset aligned with node velocity cross/perp component
                const perpScale = (0.5 + emNorm * 1.5) * Math.sin(t * Math.PI);
                const px = ax + dx * t + (-tz) * perpScale;
                const py = ay + dy * t + (relVy * 0.6) * perpScale;
                const pz = az + dz * t + tx * perpScale;

                const dotSample = Math.max(0, Math.min(1, emNorm * 0.75 + t * 0.25));
                if (palette === 'em' || overlays.em || overlays.emp) {
                    sampleContinuousEMColor(dotSample, dotColor);
                } else {
                    dotColor.copy(primaryCol).lerp(highTensionCol, dotSample);
                }

                monoPositions[mi] = px;
                monoPositions[mi + 1] = py;
                monoPositions[mi + 2] = pz;

                monoColors[mi] = dotColor.r;
                monoColors[mi + 1] = dotColor.g;
                monoColors[mi + 2] = dotColor.b;
                mi += 3;
            }
        }

        if (waveOverlay && vi + 2 <= MAX_PAIRS * VERTS_PER_TETHER) {
            vi = pushVertex(tetherPositions, tetherColors, vi, ax, ay, az, tempColor.setRGB(0.0, 1.0, 0.94));
            vi = pushVertex(tetherPositions, tetherColors, vi, bx, by, bz, tempColor);
        }
    }

    tetherGeometry.setDrawRange(0, vi);
    tetherGeometry.attributes.position.needsUpdate = true;
    tetherGeometry.attributes.color.needsUpdate = true;
    tetherLines.material.opacity = 0.52 * Math.max(0.2, intensity); // [↑] Brighter tethers | [↓] Cleaner node legibility

    auraLines.visible = auraActive;
    if (auraActive) {
        auraGeometry.setDrawRange(0, ai);
        auraGeometry.attributes.position.needsUpdate = true;
        auraGeometry.attributes.color.needsUpdate = true;
        auraLines.material.opacity = 0.18 * Math.max(0.2, intensity) * noiseAttenuation; // [↑] Stronger QE/AdS aura | [↓] Less violet haze
    }

    ghostLines.visible = multipathActive;
    if (multipathActive) {
        ghostGeometry.setDrawRange(0, gi);
        ghostGeometry.attributes.position.needsUpdate = true;
        ghostGeometry.attributes.color.needsUpdate = true;
        ghostLines.material.opacity = 0.32 * Math.max(0.2, intensity);
    }

    monoPoints.visible = signalParticlesActive;
    if (signalParticlesActive) {
        monoPoints.material.opacity = 0.9 * noiseAttenuation * Math.max(0.2, Math.min(1.5, intensity));
        monoGeometry.setDrawRange(0, mi / 3);
        monoGeometry.attributes.position.needsUpdate = true;
        monoGeometry.attributes.color.needsUpdate = true;
    }
}

// -----------------------------------------------------------------------------
// GPU Vapor Field
// -----------------------------------------------------------------------------

function buildVaporField() {
    const positions = new Float32Array(VAPOR_COUNT * 3);
    for (let i = 0; i < VAPOR_COUNT; i++) {
        positions[i * 3] = (Math.random() - 0.5) * 900;
        positions[i * 3 + 1] = (Math.random() - 0.5) * 760 + 35;
        positions[i * 3 + 2] = (Math.random() - 0.5) * 620;
    }

    const geometry = new THREE.BufferGeometry();
    geometry.setAttribute('position', new THREE.BufferAttribute(positions, 3));

    vaporMaterial = new THREE.ShaderMaterial({
        uniforms: {
            uTime: { value: 0 },
            uIntensity: { value: 1 },
            uPixelRatio: { value: Math.min(window.devicePixelRatio || 1, 2) },
            uAtmos: { value: 0 },
            uThermal: { value: 0 },
            uWave: { value: 0 },
            uEmp: { value: 0 },
            uDoppler: { value: 0 },
            uMultipath: { value: 0 },
            uQE: { value: 0 },
            uQEMode: { value: 0 },
            uNodePos: { value: fieldNodePos },
            uNodeVel: { value: fieldNodeVel },
            uNodeHot: { value: fieldNodeHot },
            uNodeCount: { value: 0 },
            uTetherMid: { value: fieldTetherMid },
            uTetherCount: { value: 0 }
        },
        vertexShader: `
            uniform float uQE;
            uniform float uQEMode;
            uniform float uTime;
            uniform float uIntensity;
            uniform float uPixelRatio;
            uniform float uAtmos;
            uniform float uThermal;
            uniform float uWave;
            uniform float uEmp;
            uniform float uDoppler;
            uniform float uMultipath;
            uniform vec3 uNodePos[${MAX_NODES}];
            uniform vec3 uNodeVel[${MAX_NODES}];
            uniform float uNodeHot[${MAX_NODES}];
            uniform int uNodeCount;
            uniform vec3 uTetherMid[${MAX_TETHERS}];
            uniform int uTetherCount;

            varying vec3 vColor;
            varying float vAlpha;

            void main() {
                vec3 p = position;
                float density = 0.05;
                vec3 col = vec3(0.70, 0.78, 0.90);

                if (uQEMode > 0.5) {
                    col = vec3(0.61, 0.30, 0.87); // Luminous QE Purple (matching #9d4edd)
                }

                if (uAtmos > 0.5) {
                    float haze1 = sin(p.x * 0.015 + uTime * 0.8) * cos(p.y * 0.015 - uTime * 0.6) * 0.5 + 0.5;
                    float haze2 = sin((p.x * 0.03 - p.y * 0.03) + uTime * 1.2) * 0.3;
                    float shear = 0.0;
                    for (int i = 0; i < ${MAX_NODES}; i++) {
                        if (i >= uNodeCount) break;
                        vec3 n = uNodePos[i];
                        vec2 d = p.xy - n.xy;
                        float dist = length(d);
                        if (dist < 340.0) {
                            float f = pow(1.0 - dist / 340.0, 1.8);
                            shear += f * 0.35 * (sin(dist * 0.05 - uTime * 2.0) * 0.5 + 0.5);
                        }
                    }
                    density += 0.05 + (haze1 + haze2) * 0.12 + shear;
                    col = vec3(0.47, 0.92, 0.72);
                }

                if (uThermal > 0.5) {
                    float potential = 0.0;
                    for (int i = 0; i < ${MAX_NODES}; i++) {
                        if (i >= uNodeCount) break;
                        vec3 n = uNodePos[i];
                        float vMag = length(uNodeVel[i]);
                        float hot = uNodeHot[i];
                        vec3 d = p - n;
                        d.y += 18.0;
                        float dist = length(d);
                        if (dist < 330.0) {
                            float env = pow(1.0 - dist / 330.0, 1.9) * hot;
                            if (vMag > 0.8 || hot > 1.2) potential = max(potential, env);
                            else potential = min(potential, -env * 0.75);
                        }
                    }
                    if (potential > 0.05) {
                        density += potential * 0.48;
                        col = vec3((225.0 + potential * 30.0) / 255.0, (55.0 + potential * 65.0) / 255.0, 10.0 / 255.0);
                    } else if (potential < -0.05) {
                        float cold = abs(potential);
                        density += cold * 0.42;
                        col = vec3(45.0 / 255.0, (75.0 + cold * 55.0) / 255.0, (220.0 + cold * 35.0) / 255.0);
                    } else {
                        density += 0.04;
                        col = vec3(55.0 / 255.0, 35.0 / 255.0, 130.0 / 255.0);
                    }
                }

                if (uWave > 0.5) {
                    float jitter = sin(p.x * 0.1 + p.y * 0.1 + uTime * 8.0) * 0.015
                                 + cos(p.z * 0.2 - uTime * 6.0) * 0.01;
                    density += abs(jitter);
                    float cumulative = 0.0;
                    for (int i = 0; i < ${MAX_NODES}; i++) {
                        if (i >= uNodeCount) break;
                        vec3 n = uNodePos[i];
                        float dist = distance(p, n);
                        if (dist < 360.0) {
                            float f = pow(1.0 - dist / 360.0, 1.4);
                            float k = dist * 0.065;
                            float freq = sqrt(k * k + 0.0016);
                            cumulative += sin(k - uTime * 5.0 * freq + float(i) * 1.2) * f;
                        }
                    }
                    if (abs(cumulative) > 0.05 || abs(jitter) > 0.01) {
                        density += abs(cumulative) * 0.48;
                        if (cumulative > 0.82) {
                            col = vec3(1.0);
                            density += 0.28;
                        } else if (cumulative > 0.32) {
                            col = vec3(0.0, 1.0, 0.94);
                        } else {
                            col = vec3(25.0 / 255.0, max(0.0, 120.0 - cumulative * 35.0) / 255.0, 1.0);
                        }
                    }
                }

                if (uEmp > 0.5) {
                    float pulseRadius = mod(uTime * 220.0, 320.0);
                    for (int i = 0; i < ${MAX_NODES}; i++) {
                        if (i >= uNodeCount) break;
                        vec3 n = uNodePos[i];
                        vec3 d = p - n;
                        float ringDist = abs(length(d) - pulseRadius);
                        if (ringDist < 14.0) {
                            float shock = pow(1.0 - ringDist / 14.0, 2.5);
                            density += shock * 0.45;
                            col = vec3(0.08, 0.48, 0.58);
                        }
                    }
                }

                if (uDoppler > 0.5) {
                    for (int i = 0; i < ${MAX_NODES}; i++) {
                        if (i >= uNodeCount) break;
                        vec3 vel = uNodeVel[i];
                        float speed = length(vel);
                        if (speed > 0.1) {
                            vec3 d = p - uNodePos[i];
                            float dist = length(d);
                            if (dist < 340.0 && dist > 5.0) {
                                float f = pow(1.0 - dist / 340.0, 1.5);
                                float cosTheta = dot(d / dist, vel / speed);
                                float beta = min(0.75, speed * 0.15);
                                float shift = 1.0 / (1.0 - beta * cosTheta);
                                density += abs(shift - 1.0) * f * 0.45;
                                if (shift > 1.15) col = vec3(20.0 / 255.0, min(1.0, (240.0 + (shift - 1.15) * 15.0) / 255.0), 1.0);
                                else if (shift < 0.85) col = vec3(1.0, min(1.0, (20.0 + shift * 50.0) / 255.0), 140.0 / 255.0);
                            }
                        }
                    }
                }

                if (uMultipath > 0.5) {
                    for (int i = 0; i < ${MAX_TETHERS}; i++) {
                        if (i >= uTetherCount) break;
                        vec3 mid = uTetherMid[i];
                        vec2 d = p.xy - mid.xy;
                        float dist = length(d);
                        if (dist < 220.0) {
                            float caustic = pow(1.0 - dist / 220.0, 2.0) * (sin(uTime * 4.0 + dist * 0.05) * 0.5 + 0.5);
                            density += caustic * 0.3;
                            col = vec3(240.0 / 255.0, 190.0 / 255.0, 40.0 / 255.0);
                        }
                    }
                }

                vColor = col;
                vAlpha = clamp(density * uIntensity * 0.55, 0.015, 0.36); // [↑] Denser vapor haze | [↓] Softer atmospheric veil

                vec4 mvPosition = modelViewMatrix * vec4(p, 1.0);
                gl_PointSize = clamp(uPixelRatio * 700.0 / max(1.0, -mvPosition.z) * 1.6, 1.0, 2.5);
                gl_Position = projectionMatrix * mvPosition;
            }
        `,
        fragmentShader: `
            varying vec3 vColor;
            varying float vAlpha;

            void main() {
                float d = length(gl_PointCoord - vec2(0.5));
                float soft = smoothstep(0.5, 0.05, d);
                if (soft <= 0.01) discard;
                gl_FragColor = vec4(vColor, vAlpha * soft);
            }
        `,
        transparent: true,
        depthWrite: false,
        blending: THREE.AdditiveBlending
    });

    vaporPoints = new THREE.Points(geometry, vaporMaterial);
    vaporPoints.frustumCulled = false;
    vaporPoints.visible = false;
    scene.add(vaporPoints);
}

function updateVaporField(nodes, pairs, overlayFlags, intensity, time, worldScale = 1) {
    const atmosActive = !!overlayFlags.atmos || !!overlayFlags.vacuum;
    const thermalActive = !!overlayFlags.thermal;
    const waveActive = !!overlayFlags.wave;
    const empActive = !!overlayFlags.emp;
    const dopplerActive = !!overlayFlags.doppler;
    const multipathActive = !!overlayFlags.multipath;
    const qeActive = !!overlayFlags.qe || !!overlayFlags.quantumEntanglement; // Declared once here cleanly
    const allOff = !atmosActive && !thermalActive && !waveActive
        && !empActive && !dopplerActive && !multipathActive && !qeActive;

    vaporPoints.visible = !allOff;
    if (allOff) return;

    const nodeCount = Math.min(nodes.length, MAX_NODES);
    for (let i = 0; i < nodeCount; i++) {
        const node = nodes[i];
        const nx = node.position ? node.position.x : (node.x || 0);
        const ny = node.position ? node.position.y : (node.y || 0);
        const nz = node.position ? node.position.z : (node.z || 0);
        fieldNodePos[i].set(nx * worldScale, ny * worldScale, nz * worldScale);
        fieldNodeVel[i].set(node.vx || 0, node.vy || 0, node.vz || 0);
        const speed = Math.sqrt((node.vx || 0) ** 2 + (node.vy || 0) ** 2 + (node.vz || 0) ** 2);
        const isCore = node.tier === 'BULK_CORE' || node.isCore;
        fieldNodeHot[i] = isCore ? 1.4 : (0.7 + speed * 0.6);
    }

    const tetherCount = Math.min(pairs.length, MAX_TETHERS);
    for (let i = 0; i < tetherCount; i++) {
        const pair = pairs[i];
        fieldTetherMid[i].set(
            (pair.ax + pair.bx) * 0.5,
            (pair.ay + pair.by) * 0.5,
            (pair.az + pair.bz) * 0.5
        );
    }

    const u = vaporMaterial.uniforms;
    u.uTime.value = time;
    u.uIntensity.value = intensity;
    u.uPixelRatio.value = Math.min(window.devicePixelRatio || 1, 2);
    u.uAtmos.value = atmosActive ? 1 : 0;
    u.uThermal.value = thermalActive ? 1 : 0;
    u.uWave.value = waveActive ? 1 : 0;
    u.uEmp.value = empActive ? 1 : 0;
    u.uDoppler.value = dopplerActive ? 1 : 0;
    u.uMultipath.value = multipathActive ? 1 : 0;
    u.uQE.value = qeActive ? 1 : 0;
    u.uNodeCount.value = nodeCount;
    u.uTetherCount.value = tetherCount;
    u.uNodeCount.value = nodeCount;
}

// -----------------------------------------------------------------------------
// Doppler velocity streaks
// -----------------------------------------------------------------------------
function buildDopplerField() {
    dopplerGeometry = new THREE.BufferGeometry();
    dopplerPositions = new Float32Array(MAX_NODES * 2 * 3);
    dopplerColors = new Float32Array(MAX_NODES * 2 * 3);
    dopplerGeometry.setAttribute('position', new THREE.BufferAttribute(dopplerPositions, 3).setUsage(THREE.DynamicDrawUsage));
    dopplerGeometry.setAttribute('color', new THREE.BufferAttribute(dopplerColors, 3).setUsage(THREE.DynamicDrawUsage));
    dopplerGeometry.setDrawRange(0, 0);

    dopplerLines = new THREE.LineSegments(dopplerGeometry, new THREE.LineBasicMaterial({
        vertexColors: true,
        transparent: true,
        opacity: 0.7,
        blending: THREE.AdditiveBlending,
        depthWrite: false,
        toneMapped: false
    }));
    dopplerLines.frustumCulled = false;
    dopplerLines.visible = false;
    scene.add(dopplerLines);
}

// SNR GATE TECHNICAL INDICATORS
function syncSnrGateRenderState(detail = {}) {
    const cfg = window.hudConfig || {};
    const active = typeof detail.active === 'boolean'
        ? detail.active
        : Boolean(cfg.diagnosticOverlays?.snrGate);
    const rawThresh = Number.isFinite(detail.threshold)
        ? detail.threshold
        : (Number.isFinite(cfg.noiseThresh) ? cfg.noiseThresh : (cfg.noiseThreshold ?? 0.05));

    snrGateRenderState.active = active;
    snrGateRenderState.threshold = Number(rawThresh);

    if (snrGateInstancedMesh) {
        snrGateInstancedMesh.visible = active;
        if (!active) snrGateInstancedMesh.count = 0;
    }
}

window.addEventListener('hud:snr-gate-update', (e) => {
    syncSnrGateRenderState(e?.detail || {});
});

window.addEventListener('hud:diagnostic-overlay-toggle', (e) => {
    const d = e?.detail || {};
    if (d.key === 'snr-gate' || d.diagnostic === 'snrGate') {
        syncSnrGateRenderState(d);
    }
});

function buildSnrGateMarkers() {
    const barGeo = new THREE.BoxGeometry(1, 1, 1);
    const barMat = new THREE.MeshBasicMaterial({
        color: 0xffffff,
        transparent: true,
        opacity: 0.94,
        blending: THREE.AdditiveBlending,
        depthWrite: false,
        toneMapped: false
    });

    snrGateInstancedMesh = new THREE.InstancedMesh(barGeo, barMat, SNR_MAX_BARS);
    snrGateInstancedMesh.name = 'snrGateTechnicalMarkers';
    snrGateInstancedMesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    snrGateInstancedMesh.frustumCulled = false;
    snrGateInstancedMesh.visible = false;
    snrGateInstancedMesh.count = 0;
    scene.add(snrGateInstancedMesh);
}

function updateSnrGateTechnicalIndicators(pairs) {
    if (!snrGateInstancedMesh) return;

    const cfgActive = Boolean(window.hudConfig?.diagnosticOverlays?.snrGate);
    const active = snrGateRenderState.active || cfgActive;

    if (!active || !Array.isArray(pairs) || pairs.length === 0) {
        snrGateInstancedMesh.visible = false;
        snrGateInstancedMesh.count = 0;
        return;
    }

    snrGateInstancedMesh.visible = true;
    const intensity = Number.isFinite(window.hudConfig?.overlayIntensity)
        ? Math.max(0.25, Math.min(1.0, window.hudConfig.overlayIntensity * 0.92))
        : 0.94;
    snrGateInstancedMesh.material.opacity = intensity;

    const threshold = Number.isFinite(window.hudConfig?.noiseThresh)
        ? window.hudConfig.noiseThresh
        : (Number.isFinite(window.hudConfig?.noiseThreshold) ? window.hudConfig.noiseThreshold : snrGateRenderState.threshold);

    const gatedCandidates = [];
    for (let i = 0; i < pairs.length; i++) {
        const pair = pairs[i];
        if (!pair) continue;

        const a = pair.nodeA || pair.a || {};
        const b = pair.nodeB || pair.b || {};
        const tension = Number.isFinite(pair.tension)
            ? pair.tension
            : (Number.isFinite(pair.strain) ? pair.strain : 0.2);
        const relVel = Math.hypot(
            (b.vx || 0) - (a.vx || 0),
            (b.vy || 0) - (a.vy || 0),
            (b.vz || 0) - (a.vz || 0)
        );
        const noise = Math.min(1, tension * 0.75 + Math.min(0.25, relVel * 0.05));

        if (noise > threshold) {
            gatedCandidates.push({ pair, noise });
        }
    }

    gatedCandidates.sort((x, y) => y.noise - x.noise);

    let barIdx = 0;
    const thickness = 1.4;
    const maxHighlightedLinks = gatedCandidates.length <= 6 ? gatedCandidates.length : 3;

    for (let g = 0; g < maxHighlightedLinks; g++) {
        if (barIdx + 2 > SNR_MAX_BARS) break;
        const { pair } = gatedCandidates[g];
        const isTopGated = g < 3;
        const armLength = isTopGated ? 5.5 : 3.8;

        const mx = (pair.ax + pair.bx) * 0.5;
        const my = (pair.ay + pair.by) * 0.5;
        const mz = (pair.az + pair.bz) * 0.5;

        tempColor.setRGB(1.0, isTopGated ? 0.24 : 0.14, isTopGated ? 0.24 : 0.14);

        snrDummy.position.set(mx, my, mz);
        snrDummy.rotation.set(0, 0, 0);
        snrDummy.scale.set(armLength, thickness, thickness);
        snrDummy.updateMatrix();
        snrGateInstancedMesh.setMatrixAt(barIdx, snrDummy.matrix);
        snrGateInstancedMesh.setColorAt(barIdx, tempColor);
        barIdx++;

        snrDummy.position.set(mx, my, mz);
        snrDummy.rotation.set(0, 0, 0);
        snrDummy.scale.set(thickness, armLength, thickness);
        snrDummy.updateMatrix();
        snrGateInstancedMesh.setMatrixAt(barIdx, snrDummy.matrix);
        snrGateInstancedMesh.setColorAt(barIdx, tempColor);
        barIdx++;
    }

    snrGateInstancedMesh.count = barIdx;
    snrGateInstancedMesh.instanceMatrix.needsUpdate = true;
    if (snrGateInstancedMesh.instanceColor) {
        snrGateInstancedMesh.instanceColor.needsUpdate = true;
    }
}



function updateDoppler(nodes, worldScale, active, intensity) {
    dopplerLines.visible = active;
    if (!active) return;

    let vi = 0;
    for (let i = 0; i < nodes.length && i < MAX_NODES; i++) {
        const node = nodes[i];
        const vx = node.vx || 0;
        const vy = node.vy || 0;
        const vz = node.vz || 0;
        const speed = Math.sqrt(vx * vx + vy * vy + vz * vz);
        if (speed < 0.1) continue;

        const inv = 1 / speed;
        const len = 10 + speed * 6;
        const x = (node.position ? node.position.x : node.x || 0) * worldScale;
        const y = (node.position ? node.position.y : node.y || 0) * worldScale;
        const z = (node.position ? node.position.z : node.z || 0) * worldScale;

        tempColor.setRGB(
            vx * inv >= 0 ? 0.1 : 1.0,
            vx * inv >= 0 ? 0.95 : 0.15,
            vx * inv >= 0 ? 1.0 : 0.55
        ).multiplyScalar(0.85 * Math.max(0.3, intensity));

        vi = pushVertex(dopplerPositions, dopplerColors, vi, x - vx * inv * len, y - vy * inv * len, z - vz * inv * len, tempColor);
        vi = pushVertex(dopplerPositions, dopplerColors, vi, x + vx * inv * len, y + vy * inv * len, z + vz * inv * len, tempColor);
    }

    dopplerGeometry.setDrawRange(0, vi);
    dopplerGeometry.attributes.position.needsUpdate = true;
    dopplerGeometry.attributes.color.needsUpdate = true;
}

function syncPhaseFluxRenderState(detail = {}) {
    const cfg = window.hudConfig || {};
    const active = typeof detail.active === 'boolean'
        ? detail.active
        : Boolean(cfg.diagnosticOverlays?.phaseFlux);
    const rawThresh = Number.isFinite(detail.threshold)
        ? detail.threshold
        : (Number.isFinite(cfg.phaseFluxThresh) ? cfg.phaseFluxThresh : 0.35);

    phaseFluxRenderState.active = active;
    phaseFluxRenderState.threshold = Number(rawThresh);

    if (phaseFluxInstancedMesh) {
        phaseFluxInstancedMesh.visible = active;
        if (!active) phaseFluxInstancedMesh.count = 0;
    }
}

window.addEventListener('hud:phase-flux-update', (e) => {
    syncPhaseFluxRenderState(e?.detail || {});
});

window.addEventListener('hud:diagnostic-overlay-toggle', (e) => {
    const d = e?.detail || {};
    if (d.key === 'wave' || d.diagnostic === 'phaseFlux') {
        syncPhaseFluxRenderState(d);
    }
});

function buildPhaseFluxMarkers() {
    const barGeo = new THREE.BoxGeometry(1, 1, 1);
    const barMat = new THREE.MeshBasicMaterial({
        color: 0xffffff,
        transparent: true,
        opacity: 0.92,
        blending: THREE.AdditiveBlending,
        depthWrite: false,
        toneMapped: false
    });

    phaseFluxInstancedMesh = new THREE.InstancedMesh(barGeo, barMat, FLUX_MAX_BARS);
    phaseFluxInstancedMesh.name = 'phaseFluxTechnicalMarkers';
    phaseFluxInstancedMesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    phaseFluxInstancedMesh.frustumCulled = false;
    phaseFluxInstancedMesh.visible = false;
    phaseFluxInstancedMesh.count = 0;
    scene.add(phaseFluxInstancedMesh);
}

function updatePhaseFluxTechnicalIndicators(pairs, simTime = 0) {
    if (!phaseFluxInstancedMesh) return;

    const cfgActive = Boolean(window.hudConfig?.diagnosticOverlays?.phaseFlux);
    const active = phaseFluxRenderState.active || cfgActive;

    if (!active || !Array.isArray(pairs) || pairs.length === 0) {
        phaseFluxInstancedMesh.visible = false;
        phaseFluxInstancedMesh.count = 0;
        return;
    }

    phaseFluxInstancedMesh.visible = true;
    const intensity = Number.isFinite(window.hudConfig?.overlayIntensity)
        ? Math.max(0.25, Math.min(1.0, window.hudConfig.overlayIntensity * 0.9))
        : 0.92;
    phaseFluxInstancedMesh.material.opacity = intensity;

    const threshold = Number.isFinite(window.hudConfig?.phaseFluxThresh)
        ? window.hudConfig.phaseFluxThresh
        : phaseFluxRenderState.threshold;

    const phaseOf = (n, fallbackAngle) => {
        if (n && typeof n.phase === 'number' && Number.isFinite(n.phase)) return n.phase;
        if (n && typeof n._phase === 'number' && Number.isFinite(n._phase)) return n._phase;
        return fallbackAngle + simTime * 0.5;
    };

    const wrapDiff = (a, b) => {
        let d = (a - b) % (Math.PI * 2);
        if (d > Math.PI) d -= Math.PI * 2;
        if (d < -Math.PI) d += Math.PI * 2;
        return Math.abs(d);
    };

    const candidates = [];
    for (let i = 0; i < pairs.length; i++) {
        const pair = pairs[i];
        if (!pair) continue;

        const a = pair.nodeA || pair.a || {};
        const b = pair.nodeB || pair.b || {};
        const phiA = phaseOf(a, Math.atan2(pair.az, pair.ax));
        const phiB = phaseOf(b, Math.atan2(pair.bz, pair.bx));
        const dPhi = wrapDiff(phiA, phiB);
        const omegaA = Number.isFinite(a.omega) ? a.omega : (Number.isFinite(a.dPhase) ? a.dPhase : 0.25);
        const omegaB = Number.isFinite(b.omega) ? b.omega : (Number.isFinite(b.dPhase) ? b.dPhase : 0.25);
        const flux = Math.min(3.14, dPhi * 0.7 + Math.min(1.0, Math.abs(omegaB - omegaA) * 0.4));

        if (flux > threshold) {
            candidates.push({ pair, flux });
        }
    }

    candidates.sort((x, y) => y.flux - x.flux);

    let barIdx = 0;
    const thickness = 1.4;
    const maxHighlighted = candidates.length <= 6 ? candidates.length : 3;

    for (let g = 0; g < maxHighlighted; g++) {
        if (barIdx + 2 > FLUX_MAX_BARS) break;
        const { pair } = candidates[g];
        const isTop = g < 3;
        const armLength = isTop ? 5.5 : 3.8;

        const mx = (pair.ax + pair.bx) * 0.5;
        const my = (pair.ay + pair.by) * 0.5;
        const mz = (pair.az + pair.bz) * 0.5;

        tempColor.setRGB(1.0, isTop ? 0.75 : 0.62, isTop ? 0.14 : 0.08);

        fluxDummy.position.set(mx, my, mz);
        fluxDummy.rotation.set(0, 0, Math.PI * 0.25);
        fluxDummy.scale.set(armLength, thickness, thickness);
        fluxDummy.updateMatrix();
        phaseFluxInstancedMesh.setMatrixAt(barIdx, fluxDummy.matrix);
        phaseFluxInstancedMesh.setColorAt(barIdx, tempColor);
        barIdx++;

        fluxDummy.position.set(mx, my, mz);
        fluxDummy.rotation.set(0, 0, -Math.PI * 0.25);
        fluxDummy.scale.set(armLength, thickness, thickness);
        fluxDummy.updateMatrix();
        phaseFluxInstancedMesh.setMatrixAt(barIdx, fluxDummy.matrix);
        phaseFluxInstancedMesh.setColorAt(barIdx, tempColor);
        barIdx++;
    }

    phaseFluxInstancedMesh.count = barIdx;
    phaseFluxInstancedMesh.instanceMatrix.needsUpdate = true;
    if (phaseFluxInstancedMesh.instanceColor) {
        phaseFluxInstancedMesh.instanceColor.needsUpdate = true;
    }
}

function makeTechnicalCrosshairMesh(name, maxInstances) {
    const geo = new THREE.BoxGeometry(1, 1, 1);
    const mat = new THREE.MeshBasicMaterial({
        color: 0xffffff,
        transparent: true,
        opacity: 0.92,
        blending: THREE.AdditiveBlending,
        depthWrite: false,
        toneMapped: false
    });
    const mesh = new THREE.InstancedMesh(geo, mat, maxInstances);
    mesh.name = name;
    mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    mesh.frustumCulled = false;
    mesh.visible = false;
    mesh.count = 0;
    scene.add(mesh);
    return mesh;
}

function buildPinLocksMarkers() {
    pinLocksInstancedMesh = makeTechnicalCrosshairMesh("pinLocksTechnicalMarkers", MAX_NODES * 2);
}

function updatePinLocksTechnicalIndicators(nodes, worldScale = 1.0) {
    if (!pinLocksInstancedMesh) return;
    const active = Boolean(window.hudConfig?.diagnosticOverlays?.pinLocks);
    if (!active || !Array.isArray(nodes) || nodes.length === 0) {
        pinLocksInstancedMesh.visible = false;
        pinLocksInstancedMesh.count = 0;
        return;
    }

    const lockedNodes = nodes
        .filter((n) => n && (n.isCore || n.tier === "BULK_CORE" || n.isPinned || n.pinned || n.fixed))
        .slice(0, 6);

    pinLocksInstancedMesh.visible = lockedNodes.length > 0;
    let idx = 0;
    const thickness = 1.4;

    for (let i = 0; i < lockedNodes.length; i++) {
        if (idx + 2 > MAX_NODES * 2) break;
        const n = lockedNodes[i];
        const isCore = Boolean(n.isCore || n.tier === "BULK_CORE");
        const armLen = isCore ? 6.5 : 4.8;
        const x = (n.position ? n.position.x : (n.x || 0)) * worldScale;
        const y = (n.position ? n.position.y : (n.y || 0)) * worldScale;
        const z = (n.position ? n.position.z : (n.z || 0)) * worldScale;

        tempColor.setRGB(0.22, 0.74, 0.97);

        pinDummy.position.set(x, y, z);
        pinDummy.rotation.set(0, 0, 0);
        pinDummy.scale.set(armLen, thickness, thickness);
        pinDummy.updateMatrix();
        pinLocksInstancedMesh.setMatrixAt(idx, pinDummy.matrix);
        pinLocksInstancedMesh.setColorAt(idx, tempColor);
        idx++;

        pinDummy.position.set(x, y, z);
        pinDummy.rotation.set(0, 0, 0);
        pinDummy.scale.set(thickness, armLen, thickness);
        pinDummy.updateMatrix();
        pinLocksInstancedMesh.setMatrixAt(idx, pinDummy.matrix);
        pinLocksInstancedMesh.setColorAt(idx, tempColor);
        idx++;
    }

    pinLocksInstancedMesh.count = idx;
    pinLocksInstancedMesh.instanceMatrix.needsUpdate = true;
    if (pinLocksInstancedMesh.instanceColor) pinLocksInstancedMesh.instanceColor.needsUpdate = true;
}

function buildHighCouplingMarkers() {
    highCouplingInstancedMesh = makeTechnicalCrosshairMesh("highCouplingTechnicalMarkers", MAX_PAIRS * 2);
}

function updateHighCouplingTechnicalIndicators(pairs) {
    if (!highCouplingInstancedMesh) return;
    const active = Boolean(window.hudConfig?.diagnosticOverlays?.highCoupling);
    if (!active || !Array.isArray(pairs) || pairs.length === 0) {
        highCouplingInstancedMesh.visible = false;
        highCouplingInstancedMesh.count = 0;
        return;
    }

    const threshold = Number.isFinite(window.hudConfig?.highCouplingThresh) ? window.hudConfig.highCouplingThresh : 0.55;
    const ranked = pairs
        .map((pair) => {
            const c = Number.isFinite(pair?.coupling) ? pair.coupling : (0.35 + (pair?.tension || 0) * 0.65);
            return { pair, c };
        })
        .filter((x) => x.c >= threshold)
        .sort((a, b) => b.c - a.c)
        .slice(0, 3);

    highCouplingInstancedMesh.visible = ranked.length > 0;
    let idx = 0;
    const thickness = 1.4;
    const armLen = 5.2;

    for (let i = 0; i < ranked.length; i++) {
        if (idx + 2 > MAX_PAIRS * 2) break;
        const { pair } = ranked[i];
        const mx = (pair.ax + pair.bx) * 0.5;
        const my = (pair.ay + pair.by) * 0.5;
        const mz = (pair.az + pair.bz) * 0.5;

        tempColor.setRGB(0.20, 0.83, 0.60);

        couplingDummy.position.set(mx, my, mz);
        couplingDummy.rotation.set(0, 0, Math.PI * 0.25);
        couplingDummy.scale.set(armLen, thickness, thickness);
        couplingDummy.updateMatrix();
        highCouplingInstancedMesh.setMatrixAt(idx, couplingDummy.matrix);
        highCouplingInstancedMesh.setColorAt(idx, tempColor);
        idx++;

        couplingDummy.position.set(mx, my, mz);
        couplingDummy.rotation.set(0, 0, -Math.PI * 0.25);
        couplingDummy.scale.set(armLen, thickness, thickness);
        couplingDummy.updateMatrix();
        highCouplingInstancedMesh.setMatrixAt(idx, couplingDummy.matrix);
        highCouplingInstancedMesh.setColorAt(idx, tempColor);
        idx++;
    }

    highCouplingInstancedMesh.count = idx;
    highCouplingInstancedMesh.instanceMatrix.needsUpdate = true;
    if (highCouplingInstancedMesh.instanceColor) highCouplingInstancedMesh.instanceColor.needsUpdate = true;
}

function buildPathDivergenceMarkers() {
    pathDivergenceInstancedMesh = makeTechnicalCrosshairMesh("pathDivergenceTechnicalMarkers", MAX_NODES * 2);
}

function updatePathDivergenceTechnicalIndicators(nodes, worldScale = 1.0) {
    if (!pathDivergenceInstancedMesh) return;
    const active = Boolean(window.hudConfig?.diagnosticOverlays?.pathDivergence);
    if (!active || !Array.isArray(nodes) || nodes.length === 0) {
        pathDivergenceInstancedMesh.visible = false;
        pathDivergenceInstancedMesh.count = 0;
        return;
    }

    const ranked = nodes
        .map((n) => ({
            n,
            speed: Math.hypot(n?.vx || 0, n?.vy || 0, n?.vz || 0)
        }))
        .sort((a, b) => b.speed - a.speed)
        .slice(0, 3);

    pathDivergenceInstancedMesh.visible = ranked.length > 0;
    let idx = 0;
    const thickness = 1.4;
    const armLen = 5.5;

    for (let i = 0; i < ranked.length; i++) {
        if (idx + 2 > MAX_NODES * 2) break;
        const { n } = ranked[i];
        const x = (n.position ? n.position.x : (n.x || 0)) * worldScale;
        const y = (n.position ? n.position.y : (n.y || 0)) * worldScale;
        const z = (n.position ? n.position.z : (n.z || 0)) * worldScale;

        tempColor.setRGB(0.75, 0.52, 0.99);

        pathDivDummy.position.set(x, y, z);
        pathDivDummy.rotation.set(0, 0, Math.PI * 0.25);
        pathDivDummy.scale.set(armLen, thickness, thickness);
        pathDivDummy.updateMatrix();
        pathDivergenceInstancedMesh.setMatrixAt(idx, pathDivDummy.matrix);
        pathDivergenceInstancedMesh.setColorAt(idx, tempColor);
        idx++;

        pathDivDummy.position.set(x, y, z);
        pathDivDummy.rotation.set(0, 0, -Math.PI * 0.25);
        pathDivDummy.scale.set(armLen, thickness, thickness);
        pathDivDummy.updateMatrix();
        pathDivergenceInstancedMesh.setMatrixAt(idx, pathDivDummy.matrix);
        pathDivergenceInstancedMesh.setColorAt(idx, tempColor);
        idx++;
    }

    pathDivergenceInstancedMesh.count = idx;
    pathDivergenceInstancedMesh.instanceMatrix.needsUpdate = true;
    if (pathDivergenceInstancedMesh.instanceColor) pathDivergenceInstancedMesh.instanceColor.needsUpdate = true;
}

function buildBaseDeltaMarkers() {
    baseDeltaInstancedMesh = makeTechnicalCrosshairMesh("baseDeltaTechnicalMarkers", MAX_NODES * 2);
}

function updateBaseDeltaTechnicalIndicators(nodes, worldScale = 1.0) {
    if (!baseDeltaInstancedMesh) return;
    const active = Boolean(window.hudConfig?.diagnosticOverlays?.baseDelta);
    if (!active || !Array.isArray(nodes) || nodes.length === 0) {
        baseDeltaInstancedMesh.visible = false;
        baseDeltaInstancedMesh.count = 0;
        return;
    }

    const ranked = nodes
        .map((n) => {
            const x = n?.position ? n.position.x : (n?.x || 0);
            const y = n?.position ? n.position.y : (n?.y || 0);
            const z = n?.position ? n.position.z : (n?.z || 0);
            const bx = n?._baseX ?? x;
            const by = n?._baseY ?? y;
            const bz = n?._baseZ ?? z;
            return { n, delta: Math.hypot(x - bx, y - by, z - bz) };
        })
        .sort((a, b) => b.delta - a.delta)
        .slice(0, 3);

    baseDeltaInstancedMesh.visible = ranked.length > 0;
    let idx = 0;
    const thickness = 1.4;
    const armLen = 5.4;

    for (let i = 0; i < ranked.length; i++) {
        if (idx + 2 > MAX_NODES * 2) break;
        const { n } = ranked[i];
        const x = (n.position ? n.position.x : (n.x || 0)) * worldScale;
        const y = (n.position ? n.position.y : (n.y || 0)) * worldScale;
        const z = (n.position ? n.position.z : (n.z || 0)) * worldScale;

        tempColor.setRGB(0.98, 0.57, 0.24);

        baseDeltaDummy.position.set(x, y, z);
        baseDeltaDummy.rotation.set(0, 0, 0);
        baseDeltaDummy.scale.set(armLen, thickness, thickness);
        baseDeltaDummy.updateMatrix();
        baseDeltaInstancedMesh.setMatrixAt(idx, baseDeltaDummy.matrix);
        baseDeltaInstancedMesh.setColorAt(idx, tempColor);
        idx++;

        baseDeltaDummy.position.set(x, y, z);
        baseDeltaDummy.rotation.set(0, 0, 0);
        baseDeltaDummy.scale.set(thickness, armLen, thickness);
        baseDeltaDummy.updateMatrix();
        baseDeltaInstancedMesh.setMatrixAt(idx, baseDeltaDummy.matrix);
        baseDeltaInstancedMesh.setColorAt(idx, tempColor);
        idx++;
    }

    baseDeltaInstancedMesh.count = idx;
    baseDeltaInstancedMesh.instanceMatrix.needsUpdate = true;
    if (baseDeltaInstancedMesh.instanceColor) baseDeltaInstancedMesh.instanceColor.needsUpdate = true;
}

// -----------------------------------------------------------------------------
// Floor grid
// -----------------------------------------------------------------------------
function syncFloor(config) {
    const worldScale = config.worldScale ?? 1;
    const divisions = Math.max(6, Math.round((config.gridDensity ?? 10) * 2));
    const key = `${worldScale.toFixed(2)}|${divisions}`;

    if (key !== floorKey) {
        if (floorGrid) {
            scene.remove(floorGrid);
            floorGrid.geometry.dispose();
            floorGrid.material.dispose();
        }

        floorGrid = new THREE.GridHelper(BASE_SPAN * 2 * worldScale, divisions, 0x00ffcc, 0x004444);
        floorGrid.position.y = FLOOR_Y;
        floorGrid.material.transparent = true;
        floorGrid.material.opacity = 0.45; // Brightened for clarity
        floorGrid.material.depthWrite = false;
        floorGrid.material.blending = THREE.AdditiveBlending;
        floorGrid.material.toneMapped = false;
        floorGrid.frustumCulled = false;
        scene.add(floorGrid);
        floorKey = key;
    }

    floorGrid.visible = config.showFloor !== false;
}

// -----------------------------------------------------------------------------
// Main canvas interaction
// -----------------------------------------------------------------------------
function getVisibleNodes() {
    const nodes = window.nodes || [];
    const filter = window.hudConfig?.streamFilter || 'all';
    if (filter === 'primary') {
        return nodes.filter(node => node.isCore || node.tier === 'BULK_CORE' || node.id === 'N-001');
    }
    if (filter === 'anomaly') {
        return nodes.filter(node => node.entropy < 0 || (node.jitter && node.jitter > 200));
    }
    return nodes;
}

function pickNodeAt(clientX, clientY, canvas) {
    const rect = canvas.getBoundingClientRect();
    const mouseX = clientX - rect.left;
    const mouseY = clientY - rect.top;
    const worldScale = window.hudConfig?.worldScale ?? 1;
    const nodes = getVisibleNodes();

    camera.updateMatrixWorld();
    let best = null;
    let bestDistance = 24;

    for (let i = 0; i < nodes.length; i++) {
        const node = nodes[i];
        const nx = node.position ? node.position.x : (node.x || 0);
        const ny = node.position ? node.position.y : (node.y || 0);
        const nz = node.position ? node.position.z : (node.z || 0);

        tempVec.set(nx * worldScale, ny * worldScale, nz * worldScale).project(camera);

        if (tempVec.z < -1 || tempVec.z > 1) continue;

        const px = (tempVec.x * 0.5 + 0.5) * rect.width;
        const py = (-tempVec.y * 0.5 + 0.5) * rect.height;
        const dx = mouseX - px;
        const dy = mouseY - py;
        const distance = Math.sqrt(dx * dx + dy * dy);

        if (distance < bestDistance) {
            bestDistance = distance;
            best = node;
        }
    }
    return best;
}

let contextMenuEl = null;

function ensureNodeContextMenu() {
    if (contextMenuEl) return contextMenuEl;

    const menu = document.createElement('div');
    menu.className = 'hud-node-context-menu';
    menu.style.cssText = [
        'position: fixed',
        'display: none',
        'z-index: 40',
        'min-width: 170px',
        'padding: 4px',
        'border-radius: 5px',
        'background: rgba(8, 14, 24, 0.96)',
        'border: 1px solid rgba(0, 255, 204, 0.4)',
        'color: #e6fffb',
        'font: 11px/1.4 "Courier New", monospace',
        'box-shadow: 0 8px 22px rgba(0, 0, 0, 0.65)'
    ].join(';');

    document.body.appendChild(menu);
    contextMenuEl = menu;

    document.addEventListener('pointerdown', (e) => {
        if (!menu.contains(e.target)) {
            hideNodeContextMenu();
        }
    });

    window.addEventListener('keydown', (e) => {
        if (e.key === 'Escape') {
            hideNodeContextMenu();
            clearSelectionHUD();
        }
    });

    return menu;
}

function hideNodeContextMenu() {
    if (contextMenuEl) {
        contextMenuEl.style.display = 'none';
    }
}

const NODE_LAYER_KEYS = [
    'surfaceMesh',
    'subModels',
    'ghostMesh',
    'referenceShells',
    'tethers',
    'tensors',
    'volumetricPulses',
    'observerCollapse'
];

function getNodeMeshOptions(node) {
    if (!node.meshOptions || typeof node.meshOptions !== 'object') {
        node.meshOptions = { meshVisible: true };
    } else if (typeof node.meshOptions.meshVisible !== 'boolean') {
        node.meshOptions.meshVisible = true;
    }
    return node.meshOptions;
}

function getEffectiveNodeLayerStates(node, baseLayerStates) {
    const opts = getNodeMeshOptions(node);
    const merged = { ...(baseLayerStates || {}) };
    for (const key of NODE_LAYER_KEYS) {
        if (typeof opts[key] === 'boolean') {
            merged[key] = opts[key];
        }
    }
    return merged;
}

function getNodeRenderGroup(node) {
    if (!node || !nodeRenderGroups) return null;

    if (typeof nodeRenderGroups.get === 'function') {
        const candidates = [node.key, node.id, node.nodeId, node.name, node];
        for (const candidate of candidates) {
            if (candidate !== undefined && candidate !== null && nodeRenderGroups.has(candidate)) {
                return nodeRenderGroups.get(candidate);
            }
        }
    }

    // Fallback: match by node reference or id across map entries
    if (typeof nodeRenderGroups.forEach === 'function') {
        let matched = null;
        nodeRenderGroups.forEach((group, key) => {
            if (matched) return;
            if (
                key === node ||
                key === node.key ||
                key === node.id ||
                key === node.nodeId ||
                group?.userData?.node === node ||
                (node.id && group?.userData?.nodeId === node.id)
            ) {
                matched = group;
            }
        });
        return matched;
    }

    return null;
}

function applyNodeVisualOverrides(node) {
    if (!node) return;
    const opts = getNodeMeshOptions(node);
    const group = getNodeRenderGroup(node);

    if (group) {
        group.visible = opts.meshVisible !== false;
    }

    if (window.selectedNode === node && typeof updateProvenanceWindow === 'function') {
        updateProvenanceWindow(node);
    }

    if (typeof window.broadcastHUDStateToBuilder === 'function' && window.nodes) {
        window.broadcastHUDStateToBuilder(window.nodes);
    }
}

function clampContextMenuPosition(menu, clientX, clientY, margin = 8) {
    const rect = menu.getBoundingClientRect();
    const menuWidth = rect.width || menu.offsetWidth || 180;
    const menuHeight = rect.height || menu.offsetHeight || 260;

    const maxLeft = Math.max(margin, window.innerWidth - menuWidth - margin);
    const maxTop = Math.max(margin, window.innerHeight - menuHeight - margin);

    const clampedLeft = Math.min(Math.max(margin, clientX), maxLeft);
    const clampedTop = Math.min(Math.max(margin, clientY), maxTop);

    menu.style.left = `${Math.round(clampedLeft)}px`;
    menu.style.top = `${Math.round(clampedTop)}px`;
}

function openNodeContextMenu(node, clientX, clientY) {
    const menu = ensureNodeContextMenu();
    const opts = getNodeMeshOptions(node);
    const isPinned = Boolean(node && (node.isPinned || node.pinned || node.fixed));
    const nodeId = node.id || node.name || 'Node';

    menu.innerHTML = '';

    const header = document.createElement('div');
    header.textContent = nodeId;
    header.style.cssText = 'padding:4px 8px;opacity:0.75;border-bottom:1px solid rgba(148,163,184,0.2);margin-bottom:3px;font-weight:700;';
    menu.appendChild(header);

    const addAction = (label, onClick) => {
        const btn = document.createElement('button');
        btn.type = 'button';
        btn.textContent = label;
        btn.style.cssText = [
            'display:block', 'width:100%', 'text-align:left', 'padding:5px 8px',
            'border:0', 'border-radius:3px', 'background:transparent',
            'color:inherit', 'font:inherit', 'cursor:pointer'
        ].join(';');
        btn.addEventListener('mouseenter', () => { btn.style.background = 'rgba(0,255,204,0.14)'; });
        btn.addEventListener('mouseleave', () => { btn.style.background = 'transparent'; });
        btn.addEventListener('click', (ev) => {
            ev.stopPropagation();
            hideNodeContextMenu();
            onClick();
        });
        menu.appendChild(btn);
    };

    const addLayerToggle = (label, key, defaultVal = true) => {
        const current = typeof opts[key] === 'boolean' ? opts[key] : defaultVal;
        addAction(`${label}: ${current ? 'On' : 'Off'}`, () => {
            opts[key] = !current;
            applyNodeVisualOverrides(node);
        });
    };

    addAction(isPinned ? 'Unpin Node' : 'Pin Node', () => {
        const nextPinned = !isPinned;
        if (typeof setNodePinnedState === 'function') {
            setNodePinnedState(node, nextPinned);
        } else if (node) {
            node.isPinned = nextPinned;
            node.pinned = nextPinned;
            node.fixed = nextPinned;
        }

        if (typeof window.hudPhysicsStep === 'function') {
            window.hudPhysicsStep({ reason: 'pin-toggle', node });
        }
        if (typeof broadcastNodePinState === 'function') {
            broadcastNodePinState(node, nextPinned);
        }
        // [UPDATE] Use hideNodeContextMenu() defined in hud_render_2.js
        hideNodeContextMenu();
    });

    addAction(window.selectedNode === node ? 'Close Provenance' : 'Provenance', () => {
        if (window.selectedNode === node) {
            clearSelectionHUD();
        } else {
            selectNodeHUD(node);
        }
    });

    addAction(`Mesh Visible: ${opts.meshVisible !== false ? 'On' : 'Off'}`, () => {
        opts.meshVisible = opts.meshVisible === false;
        applyNodeVisualOverrides(node);
    });

    addLayerToggle('Sub Model', 'subModels', true);
    addLayerToggle('Ghost Mesh', 'ghostMesh', true);
    addLayerToggle('Tensors', 'tensors', true);
    addLayerToggle('Surface Mesh', 'surfaceMesh', true);
    addLayerToggle('Tethers', 'tethers', true);
    addLayerToggle('Ref Shells', 'referenceShells', false);

    addAction('Reset Node Overrides', () => {
        node.meshOptions = { meshVisible: true };
        applyNodeVisualOverrides(node);
    });

    // Show first so getBoundingClientRect() reflects the populated menu height/width
    menu.style.left = `${clientX}px`;
    menu.style.top = `${clientY}px`;
    menu.style.display = 'block';
    clampContextMenuPosition(menu, clientX, clientY, 8);
}

function attachMainCanvasEvents(canvas) {
    if (!canvas) return;

    canvas.style.touchAction = 'none';

    const dragPlane = new THREE.Plane();
    const dragIntersectPoint = new THREE.Vector3();

    let dragNode = null;
    let pointerDownPos = null;
    let didDragNode = false;

    const getWorldScale = () => {
        const s = window.hudConfig?.worldScale;
        return typeof s === 'number' && Number.isFinite(s) && s > 0 ? s : 1;
    };

    const getNodeCoords = (node) => {
        const scale = getWorldScale();
        const x = (node.position ? node.position.x : (node.x ?? 0)) * scale;
        const y = (node.position ? node.position.y : (node.y ?? 0)) * scale;
        const z = (node.position ? node.position.z : (node.z ?? 0)) * scale;
        return { x, y, z, scale };
    };

    const setNodeWorldPosition = (node, worldX, worldZ) => {
        const scale = getWorldScale();
        const localX = worldX / scale;
        const localZ = worldZ / scale;

        if ('x' in node || typeof node.x === 'number') node.x = localX;
        if ('z' in node || typeof node.z === 'number') node.z = localZ;

        if (node.position && typeof node.position.set === 'function') {
            const currentY = typeof node.y === 'number' ? node.y : node.position.y;
            node.position.set(localX, currentY, localZ);
        }

        const renderGroup = getNodeRenderGroup(node);
        if (renderGroup && renderGroup.position) {
            renderGroup.position.x = worldX;
            renderGroup.position.z = worldZ;
        }
    };

    const projectPointerToDragPlane = (clientX, clientY) => {
        if (!camera) return null;
        const rect = canvas.getBoundingClientRect();
        if (!rect.width || !rect.height) return null;

        const ndc = new THREE.Vector2(
            ((clientX - rect.left) / rect.width) * 2 - 1,
            -((clientY - rect.top) / rect.height) * 2 + 1
        );
        const raycaster = new THREE.Raycaster();
        raycaster.setFromCamera(ndc, camera);

        const hit = raycaster.ray.intersectPlane(dragPlane, dragIntersectPoint);
        return hit ? hit.clone() : null;
    };

    const endDrag = (event) => {
        if (dragNode && didDragNode) {
            const movingNode = dragNode;
            movingNode.vx = 0;
            movingNode.vy = 0;
            movingNode.vz = 0;
            if (movingNode.velocity && typeof movingNode.velocity === 'object') {
                movingNode.velocity.x = 0;
                movingNode.velocity.y = 0;
                movingNode.velocity.z = 0;
            }

            if (window.selectedNode === movingNode) {
                updateProvenanceWindow(movingNode);
            }
            if (typeof window.broadcastHUDStateToBuilder === 'function' && window.nodes) {
                window.broadcastHUDStateToBuilder(window.nodes);
            }
        }

        if (event && typeof event.pointerId === 'number') {
            try {
                if (canvas.hasPointerCapture?.(event.pointerId)) {
                    canvas.releasePointerCapture(event.pointerId);
                }
            } catch (error) { /* synthetic pointer */ }
        }

        dragNode = null;
        pointerDownPos = null;
        didDragNode = false;
        canvas.style.cursor = 'default';
    };

    canvas.addEventListener('contextmenu', (event) => {
        event.preventDefault();
        event.stopPropagation();

        const node = pickNodeAt(event.clientX, event.clientY, canvas);
        if (!node) {
            hideNodeContextMenu();
            clearSelectionHUD();
            return;
        }

        openNodeContextMenu(node, event.clientX, event.clientY);
    });

    canvas.addEventListener('pointerdown', (event) => {
        // Right-click is handled via contextmenu / button 2; ignore here
        if (event.button === 2) return;
        if (event.button !== 0) return;

        hideNodeContextMenu();

        const node = pickNodeAt(event.clientX, event.clientY, canvas);
        if (!node) {
            clearSelectionHUD();
            pointerDownPos = null;
            didDragNode = false;
            return;
        }

        if (isNodePinned(node)) {
            selectNodeHUD(node);
            pointerDownPos = null;
            didDragNode = false;
            dragNode = null;
            return;
        }

        pointerDownPos = { x: event.clientX, y: event.clientY };
        didDragNode = false;
        dragNode = node;

        const { y: worldY } = getNodeCoords(node);
        dragPlane.setFromNormalAndCoplanarPoint(
            new THREE.Vector3(0, 1, 0),
            new THREE.Vector3(0, worldY, 0)
        );

        try {
            canvas.setPointerCapture?.(event.pointerId);
        } catch (error) { /* synthetic pointer */ }

        canvas.style.cursor = 'grabbing';
        event.preventDefault();
    });

    canvas.addEventListener('pointermove', (event) => {
        if (!dragNode) {
            const hovered = pickNodeAt(event.clientX, event.clientY, canvas);
            canvas.style.cursor = hovered && !isNodePinned(hovered) ? 'grab' : 'default';
            return;
        }

        if (isNodePinned(dragNode)) {
            dragNode = null;
            pointerDownPos = null;
            didDragNode = false;
            canvas.style.cursor = 'default';
            return;
        }

        if (pointerDownPos && !didDragNode) {
            const dist = Math.hypot(
                event.clientX - pointerDownPos.x,
                event.clientY - pointerDownPos.y
            );
            if (dist > 4) {
                didDragNode = true;
            }
        }

        const hitPoint = projectPointerToDragPlane(event.clientX, event.clientY);
        if (!hitPoint) return;

        setNodeWorldPosition(dragNode, hitPoint.x, hitPoint.z);

        if (window.selectedNode === dragNode) {
            updateProvenanceWindow(dragNode);
        }
    });

    canvas.addEventListener('pointerup', (event) => {
        endDrag(event);
    });

    canvas.addEventListener('pointercancel', (event) => {
        endDrag(event);
    });
}

export function releaseImportedConfigToPhysics(nodes = window.nodes) {
    const targetNodes = Array.isArray(nodes) ? nodes : [];

    for (const node of targetNodes) {
        if (!node || typeof node !== 'object') continue;
        if (node === window.selectedNode) continue;

        // Release configuration/pin locks while preserving node identity,
        // phase, amplitude, and custom properties.
        node.isPinned = false;
        if ('pinned' in node) node.pinned = false;
        if ('fixed' in node) node.fixed = false;
        if ('modelLocked' in node) node.modelLocked = false;
        if ('staticConfig' in node) node.staticConfig = false;
        // Also release core/locked status to allow full physical interaction
        if (node.tier === 'BULK_CORE') node.tier = 'PARTICLE';
        if (node.isCore) node.isCore = false;

        node.fx = 0;
        node.fy = 0;
        node.fz = 0;
        node.transitionRemaining = 0;

        if (node.velocity && typeof node.velocity === 'object') {
            node.velocity.x = Number.isFinite(node.velocity.x) ? node.velocity.x : 0;
            node.velocity.y = Number.isFinite(node.velocity.y) ? node.velocity.y : 0;
            node.velocity.z = Number.isFinite(node.velocity.z) ? node.velocity.z : 0;
        } else {
            node.vx = Number.isFinite(node.vx) ? node.vx : 0;
            node.vy = Number.isFinite(node.vy) ? node.vy : 0;
            node.vz = Number.isFinite(node.vz) ? node.vz : 0;
        }
    }

    const refMgr = window.referenceFrameManager;
    const scale = window.hudConfig?.worldScale ?? 1.0;
    if (refMgr && typeof refMgr.switchFrame === 'function' && refMgr.activeFrameType) {
        refMgr.switchFrame(refMgr.activeFrameType, scale);
    }

    return targetNodes;
}

function resolveHudConfig(rawConfig = {}) {
    const cfg = { ...rawConfig, ...(window.hudConfig || {}) };
    return {
        ...cfg,
        noiseThresh: cfg.noiseThresh ?? cfg.noiseThreshold ?? 0.0,
        colorPalette: cfg.colorPalette ?? cfg.palette ?? 'default',
        interpolationMode: cfg.interpolationMode ?? cfg.interpolation ?? 'linear',
    };
}
// -----------------------------------------------------------------------------
// Animation loopGlobal delta timing, physics steps, overlay state unpacking (qeActive, thermalActive, empActive), and pushing active values down to material uniforms.
// -----------------------------------------------------------------------------
// const clock = new THREE.Clock();
function animationLoop(timestamp = performance.now()) {
    if (!renderer) return;

    const dt = Math.min(0.05, Math.max(0, (timestamp - lastTimestamp) * 0.001));
    lastTimestamp = timestamp;

    const config = resolveHudConfig(window.hudConfig);
    const motionSpeed = config.motionSpeed ?? 1.0;
    simulationTime += dt * motionSpeed;
    config.simulationTime = simulationTime;

    const overlays = config.overlays || {};

    const activeFrame = window.referenceFrameManager?.activeFrameType || window.hudMode || 'open';
    const activeTopo = window.referenceFrameManager?.topologies?.[activeFrame];
    const liveNodes = window.nodes || [];
    const worldScale = config.worldScale ?? 1.0;

    const isLockedOrPaused = Boolean(worldFrameLocked || config.simulationPaused || motionSpeed <= 0);
    if (activeTopo && liveNodes.length > 0 && !isLockedOrPaused) {
        const movableNodes = liveNodes.filter((n) => n && n !== dragNode && !isNodePinned(n));
        if (typeof activeTopo.applyBoundaryForces === 'function') {
            activeTopo.applyBoundaryForces(movableNodes, dt, worldScale, simulationTime);
        }
        if (typeof window.hudPhysicsStep === 'function') {
            window.hudPhysicsStep();
        }
        if (typeof activeTopo.enforceConstraints === 'function') {
            activeTopo.enforceConstraints(movableNodes, worldScale);
        }
    }

    updateCamera();

    const nodes = getVisibleNodes();
    const edges = window.edges || [];
    const palette = config.colorPalette || 'dynamic';
    const intensity = config.overlayIntensity ?? 1.0;
    const interpolation = config.interpolationMode || 'linear';

    // Ensure dynamic mode or other standard palettes explicitly clear stale overlays if not selected
    const isDynamicDefault = (palette === 'dynamic' || palette === '' || !palette);
    const isCompositePalette = (palette === 'composite');

    // Strictly gate qeActive and adsActive so they can NEVER render under Dynamic (Default)
    const qeActive = !isDynamicDefault && !!(overlays.qe || overlays.quantumEntanglement || palette === 'qe');
    const adsActive = !isDynamicDefault && !!(overlays.ads || palette === 'ads' || palette === 'ads-cft');
    const sigmaActive = !isDynamicDefault && !!(overlays.tension || overlays.sigma || palette === 'tension' || palette === 'sigma');
    const vacuumActive = !isDynamicDefault && !!(overlays.vacuum || overlays.lambda || overlays.atmos || palette === 'vacuum' || palette === 'lambda');
    const thermalActive = !!(overlays.thermal || palette === 'thermal');
    const empActive = !!(palette === 'em');
    const dopplerActive = !!(overlays.doppler || palette === 'doppler');
    const noiseThreshold = config.noiseThreshold ?? 0.15;
    const snrActive = palette === 'snr';
    if (snrOverlay) {
        if (snrActive && !snrOverlay.active) snrOverlay.enable();
        else if (!snrActive && snrOverlay.active) snrOverlay.disable();
        if (snrOverlay.active) {
            snrOverlay.update(edges, nodes, simulationTime, noiseThreshold, worldScale);
        }
    }

    // --- Automatic Overlay Sync & Update ---
    if (thermalOverlay) {
        if (thermalActive && !thermalOverlay.active) thermalOverlay.enable();
        else if (!thermalActive && thermalOverlay.active) thermalOverlay.disable();
        if (thermalOverlay.active) {
            thermalOverlay.update(nodes, dt);
        }
    }

    if (empOverlay) {
        if (empActive && !empOverlay.active) empOverlay.enable();
        else if (!empActive && empOverlay.active) empOverlay.disable();
        if (empOverlay.active) {
            empOverlay.update(nodes, dt, motionSpeed, worldScale); // Drives wireframe mesh
        }
    }

    if (adsOverlay) {
        if (adsActive && !adsOverlay.active) adsOverlay.enable();
        else if (!adsActive && adsOverlay.active) adsOverlay.disable();
        if (adsOverlay.active) {
            adsOverlay.update(nodes, simulationTime, intensity, worldScale);
        }
    }

    if (openSpaceOverlay) {
        if (window.hudMode === 'open' && !openSpaceOverlay.active) openSpaceOverlay.enable();
        else if (window.hudMode !== 'open' && openSpaceOverlay.active) openSpaceOverlay.disable();
        if (openSpaceOverlay.active) {
            openSpaceOverlay.update(nodes, simulationTime, intensity, worldScale);
        }
    }

    // --- Synchronized Uniform Feed from EmpOverlay pulseRings (Leading Edge & Diffusion Parity) ---
    if (window.referenceFrameManager && window.referenceFrameManager.empUniforms) {
        const isEmpLive = !!(empActive && empOverlay && empOverlay.active);
        window.referenceFrameManager.empUniforms.uEmpActive.value = isEmpLive ? 1 : 0;

        const radiiVal = window.referenceFrameManager.empUniforms.uEmpRadii.value;
        const opacitiesVal = window.referenceFrameManager.empUniforms.uEmpOpacities.value;
        const centersVal = window.referenceFrameManager.empUniforms.uEmpCenters.value;

        if (isEmpLive && Array.isArray(empOverlay.pulseRings)) {
            const rankedRings = [...empOverlay.pulseRings].sort((a, b) => {
                const lifeA = Math.min(1.0, (a.radius || 0) / Math.max(1.0, a.maxRadius || 120.0));
                const lifeB = Math.min(1.0, (b.radius || 0) / Math.max(1.0, b.maxRadius || 120.0));
                const scoreA = (typeof a.strength === 'number' ? a.strength : 0.5) * (1.0 - lifeA);
                const scoreB = (typeof b.strength === 'number' ? b.strength : 0.5) * (1.0 - lifeB);
                return scoreB - scoreA;
            });

            for (let j = 0; j < 16; j++) {
                if (j < rankedRings.length) {
                    const r = rankedRings[j];
                    const maxR = Math.max(1.0, r.maxRadius || 120.0);
                    radiiVal[j] = r.radius || 0.0;
                    const lifeProgress = Math.min(1.0, (r.radius || 0.0) / maxR);

                    const strength = typeof r.strength === 'number'
                        ? Math.max(0.0, Math.min(1.0, r.strength))
                        : 0.5;

                    const steppedStrength = Math.round(strength * 20) / 20;
                    const reflectionPeak = 0.20 + steppedStrength * 0.20;
                    opacitiesVal[j] = Math.max(0.0, reflectionPeak * (1.0 - lifeProgress));

                    if (r.mesh && r.mesh.position) {
                        centersVal[j].copy(r.mesh.position);
                    }
                } else {
                    radiiVal[j] = 0.0;
                    opacitiesVal[j] = 0.0;
                }
            }
        }

        window.referenceFrameManager.empUniforms.uEmpRadii.needsUpdate = true;
        window.referenceFrameManager.empUniforms.uEmpOpacities.needsUpdate = true;
    }

    if (shellMaterial) {
        shellMaterial.uniforms.uTime.value = simulationTime;
        shellMaterial.uniforms.uScale.value = worldScale;
        shellMaterial.uniforms.uWarp.value = config.warpExaggeration ?? 1.0;
        shellMaterial.uniforms.uOpacity.value = Math.max(0.35, Math.min(1.8, intensity));

        const shellNodeCount = Math.min(nodes.length, MAX_NODES);
        shellMaterial.uniforms.uNodeCount.value = shellNodeCount;
        for (let i = 0; i < shellNodeCount; i++) {
            const node = nodes[i];
            const nx = node.position ? node.position.x : (node.x || 0);
            const ny = node.position ? node.position.y : (node.y || 0);
            const nz = node.position ? node.position.z : (node.z || 0);
            shellMaterial.uniforms.uNodes.value[i].set(nx * worldScale, ny * worldScale, nz * worldScale);
        }
    }

    syncFloor(config);

    const pairs = buildPairList(nodes, edges, worldScale);

    function updateHUDTelemetryStats(nodes, pairs, simTime) {
        const integrityEl = document.querySelector('.hud-integrity');
        const eeEl = document.querySelector('.hud-ee');
        const phiEl = document.querySelector('.hud-phi');
        const telemEl = document.querySelector('.hud-telemetry');

        const totalNodes = Array.isArray(nodes) ? nodes.length : 0;
        let finiteNodes = 0;
        let speedSum = 0;

        for (let i = 0; i < totalNodes; i++) {
            const n = nodes[i] || {};
            const x = n.position ? n.position.x : n.x;
            const y = n.position ? n.position.y : n.y;
            const z = n.position ? n.position.z : n.z;
            const vx = n.vx ?? 0;
            const vy = n.vy ?? 0;
            const vz = n.vz ?? 0;

            const isFiniteAll =
                Number.isFinite(x) && Number.isFinite(y) && Number.isFinite(z) &&
                Number.isFinite(vx) && Number.isFinite(vy) && Number.isFinite(vz);

            if (isFiniteAll) {
                finiteNodes += 1;
                speedSum += Math.hypot(vx, vy, vz);
            }
        }

        const integrityPct = totalNodes > 0 ? (finiteNodes / totalNodes) * 100 : 100;
        const meanSpeed = finiteNodes > 0 ? speedSum / finiteNodes : 0;

        const pairCount = Array.isArray(pairs) ? pairs.length : 0;
        let couplingSum = 0;
        for (let p = 0; p < pairCount; p++) {
            const tVal = Number.isFinite(pairs[p]?.tension) ? pairs[p].tension : 0;
            couplingSum += Math.max(0, Math.min(1, 1 - tVal));
        }
        const meanCoupling = pairCount > 0 ? couplingSum / pairCount : 0;

        const maxPairs = totalNodes > 1 ? (totalNodes * (totalNodes - 1)) / 2 : 1;
        const density = Math.min(1, pairCount / maxPairs);
        const phiProxy = meanCoupling * density;

        if (integrityEl) {
            integrityEl.textContent = `System Integrity: ${integrityPct.toFixed(1)}%`;
        }
        if (eeEl) {
            eeEl.textContent = `Entanglement (See) [proxy]: ${meanCoupling.toFixed(3)}`;
        }
        if (phiEl) {
            phiEl.textContent = `Integrated Info (Phi) [proxy]: ${phiProxy.toFixed(3)}`;
        }
        if (telemEl) {
            telemEl.textContent = `Nodes: ${totalNodes} | Pairs: ${pairCount} | v̄: ${meanSpeed.toFixed(2)} | t: ${simTime.toFixed(1)}s`;
        }
    }

    updateNodes(nodes, worldScale, palette, overlays, intensity);
    updateTethers(pairs, simulationTime, interpolation, palette, overlays, intensity, config.noiseThresh ?? 0.05);
    updateSnrGateTechnicalIndicators(pairs);
    updatePhaseFluxTechnicalIndicators(pairs, simulationTime);
    updatePinLocksTechnicalIndicators(nodes, worldScale);
    updateHighCouplingTechnicalIndicators(pairs);
    updatePathDivergenceTechnicalIndicators(nodes, worldScale);
    updateBaseDeltaTechnicalIndicators(nodes, worldScale);
    updateVaporField(nodes, pairs, overlays, intensity, simulationTime, worldScale);
    updateDoppler(nodes, worldScale, !!overlays.doppler, intensity);

    if (Array.isArray(nodes) && nodes.length > 0) {
        const scopePayloadNodes = nodes.map((n) => ({
            id: n.id,
            phase: typeof n.phase === 'number'
                ? n.phase
                : (typeof n._phase === 'number' ? n._phase : simulationTime),
            x: n.position ? n.position.x : (n.x || 0),
            y: n.position ? n.position.y : (n.y || 0),
            z: n.position ? n.position.z : (n.z || 0)
        }));

        if (
            typeof window !== 'undefined' &&
            window.oscilloscopeViewer &&
            typeof window.oscilloscopeViewer.updateWaveform === 'function'
        ) {
            window.oscilloscopeViewer.updateWaveform(scopePayloadNodes);
        }

        if (hudTelemetryChannel && (timestamp - lastOscPushTime >= 33)) {
            lastOscPushTime = timestamp;
            hudTelemetryChannel.postMessage({
                type: 'hud_update',
                nodes: scopePayloadNodes
            });
        }
    }

    if (tensegrityTensionManager) {
        tensegrityTensionManager.update({
            nodes,
            pairs,
            worldScale,
            dt,
            intensity,
            active: sigmaActive
        });
    }

    if (vacuumFluctuationsManager) {
        vacuumFluctuationsManager.update({
            nodes,
            worldScale,
            dt,
            intensity,
            active: vacuumActive,
            camera
        });
    }

    if (dopplerShiftOverlay) {
        if (dopplerActive && !dopplerShiftOverlay.active) dopplerShiftOverlay.enable();
        else if (!dopplerActive && dopplerShiftOverlay.active) dopplerShiftOverlay.disable();
        if (dopplerShiftOverlay.active) {
            dopplerShiftOverlay.update(nodes, pairs, camera, simulationTime, intensity, worldScale);
        }
    }

    if (qeTetherManager) {
        qeTetherManager.update(pairs, simulationTime, qeActive, worldScale);
    }
    window.qeTetherManager = qeTetherManager; // Expose globally for console debugging

    renderer.render(scene, camera);
    if (labelRenderer) labelRenderer.render(scene, camera);
    renderGizmo();

    frameHandle = requestAnimationFrame(animationLoop);
}

// -----------------------------------------------------------------------------
// Teardown
// -----------------------------------------------------------------------------
export function disposeHUDRenderer() {
    if (!initialized) return;
    if (frameHandle) cancelAnimationFrame(frameHandle);
    frameHandle = null;

    window.removeEventListener('resize', handleResize);
    if (labelRenderer?.domElement?.parentNode) {
        labelRenderer.domElement.parentNode.removeChild(labelRenderer.domElement);
    }

    scene.traverse(object => {
        if (object.geometry) object.geometry.dispose();
        if (object.material) {
            if (Array.isArray(object.material)) object.material.forEach(material => material.dispose());
            else object.material.dispose();
        }
    });

    if (renderer) renderer.dispose();
    if (gizmoRenderer) gizmoRenderer.dispose();

    renderer = null;
    labelRenderer = null;
    scene = null;
    camera = null;
    gizmoRenderer = null;
    gizmoScene = null;
    gizmoCamera = null;
    nodeLabels.clear();
    initialized = false;
    tensegrityTensionManager = null;
    vacuumFluctuationsManager = null;
}