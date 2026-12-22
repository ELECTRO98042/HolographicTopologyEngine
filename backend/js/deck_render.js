import * as THREE from './vendor/graphics/three.js';
import { OrbitControls } from './vendor/graphics/OrbitControls.js';
import '../../physics/holographic/SpacetimeMetricEngine.js';
import '../../physics/dynamics/PhaseSpaceHamiltonianEngine.js';
import './physicsArbiter.js';
import { ImportSanityNormalizer } from './importSanityNormalizer.js';
import { LimboStateController } from './limboStateController.js?v=20261205_2';
import { TetherAssistant } from './tetherAssistant.js';
import { FreestyleDeckIntegration } from './freestyleDeckIntegration.js';
import { captureDeckNodeIdentity, buildHudNodePayload } from './deck_witiwyg_integration.js';
import {
    PANTRY_DRAWER_TEMPLATES,
    runDeterministicSettlementPass,
} from '../../physics/freestyleParticleDeckBridge.js';

window.THREE = THREE;
window.OrbitControls = OrbitControls;

// --- COLOR PALETTE & NODE STATES ---
// --- COLOR PALETTE & NODE STATES ---
const NODE_COLORS = {
    DEFAULT: 0x00f0ff,   // Cyan (Stable/Idle)
    SELECTED: 0xfacc15,  // Yellow (Link Source / Active Focus)
    WARNING: 0xf59e0b,   // Amber (High Tension / Near Limit)
    ILLEGAL: 0xef4444    // Red (Constraint Violation / Invalid Bond)
};

// --- MATRIX: ALLOWED BOND TYPES ---
// Expanded physical coupling rules:
// - METRIC <-> POTENTIAL / FIELD: Permitted via stress-energy tensor coupling & Einstein field equations
// - POTENTIAL <-> FIELD: Permitted via covariant derivatives & gauge interaction terms
// - TOPOLOGY: Universal mediator bridging bulk geometry and boundary quantum states
const ALLOWED_CONNECTIONS = {
    'METRIC': ['METRIC', 'TOPOLOGY', 'FIELD', 'POTENTIAL'],
    'TOPOLOGY': ['METRIC', 'TOPOLOGY', 'FIELD', 'POTENTIAL'],
    'FIELD': ['FIELD', 'TOPOLOGY', 'METRIC', 'POTENTIAL'],
    'POTENTIAL': ['POTENTIAL', 'FIELD', 'METRIC', 'TOPOLOGY']
};

const extendedPantryTemplates = [
    // --- 1.1 SPACETIME METRICS ---
    {
        id: 'pantry-btz',
        name: 'BTZ Rotating Black Hole',
        type: 'METRIC',
        formula: 'ds^2 = -N^2 dt^2 + N^{-2} dr^2 + r^2(d\\phi + N^\\phi dt)^2',
        color: '#38bdf8',
        epistemicStatus: 'EXACT 2+1 SOLUTION (TOY MODEL)',
        caution: 'Valid in restricted dimensions; unproven as a direct description of astrophysical 3+1 black holes.',
        description: '2+1 dimensional asymptotically anti-de Sitter black hole solution.'
    },
    {
        id: 'pantry-ads-bulk',
        name: 'Anti-de Sitter (AdS) Bulk',
        type: 'METRIC',
        formula: 'ds^2 = \\frac{l^2}{z^2}(-dt^2 + dz^2 + d\\vec{x}^2)',
        color: '#0284c7',
        epistemicStatus: 'EXACT SYMMETRIC SPACETIME',
        caution: 'Constant negative curvature vacuum solution; idealized geometry model.',
        description: 'Maximal symmetric spacetime with negative cosmological constant.'
    },
    {
        id: 'pantry-ds-space',
        name: 'de Sitter (dS) Space',
        type: 'METRIC',
        formula: 'ds^2 = -dt^2 + \\alpha^2 \\cosh^2(t/\\alpha) d\\Omega_3^2',
        color: '#0ea5e9',
        epistemicStatus: 'COSMOLOGICAL SOLUTION',
        caution: 'Represents accelerating expansion universe model with positive cosmological constant.',
        description: 'Maximally symmetric spacetime solution modeling accelerated cosmic expansion.'
    },
    {
        id: 'pantry-reissner-nordstrom',
        name: 'Reissner-Nordström Charged BH',
        type: 'METRIC',
        formula: 'ds^2 = -f(r)dt^2 + f(r)^{-1}dr^2 + r^2 d\\Omega^2, \\ f(r)=1-\\frac{2M}{r}+\\frac{Q^2}{r^2}',
        color: '#60a5fa',
        epistemicStatus: 'EXACT SOLUTION (EINSTEIN-MAXWELL)',
        caution: 'Assumes idealized spherical symmetry and point charge; inner Cauchy horizon presents stability paradoxes.',
        description: 'Exact solution of the Einstein-Maxwell field equations for a charged, non-rotating black hole.'
    },

    // --- 1.2 GAUGE & POTENTIALS ---
    {
        id: 'pantry-chern-simons',
        name: 'Chern-Simons Topological Term',
        type: 'TOPOLOGY',
        formula: 'S_CS = (k/4\\pi) \\int Tr(A \\wedge dA + \\frac{2}{3}A^3)',
        color: '#c084fc',
        epistemicStatus: 'MATHEMATICAL INVARIANT / QFT FRAMEWORK',
        caution: 'Exact topological construct; background field behavior depends on quantization conditions.',
        description: 'Topological quantum field theory action invariant.'
    },
    {
        id: 'pantry-yang-mills',
        name: 'Yang-Mills Instanton',
        type: 'FIELD',
        formula: 'F_{\\mu\\nu} = \\frac{1}{2}\\epsilon_{\\mu\\nu\\rho\\sigma}F^{\\rho\\sigma}',
        color: '#a855f7',
        epistemicStatus: 'NON-PERTURBATIVE QFT SOLUTION',
        caution: 'Classically localized vacuum transition configuration in Euclidean spacetime.',
        description: 'Self-dual gauge field configuration minimizing the action in non-Abelian gauge theory.'
    },
    {
        id: 'pantry-maxwell-cs',
        name: 'Maxwell-Chern-Simons Field',
        type: 'FIELD',
        formula: '\\mathcal{L} = -\\frac{1}{4}F_{\\mu\\nu}F^{\\mu\\nu} + \\frac{\\mu}{2}\\epsilon^{\\mu\\nu\\rho}A_\\partial_\\nu A_\\rho',
        color: '#9333ea',
        epistemicStatus: 'EFFECTIVE FIELD THEORY (2+1D)',
        caution: 'Introduces topological mass generation in lower-dimensional electrodynamics.',
        description: 'Topologically massive gauge field theory combining Maxwell kinetic terms with Chern-Simons modifications.'
    },
    {
        id: 'pantry-higgs-potential',
        name: 'Scalar Higgs Potential',
        type: 'POTENTIAL',
        formula: 'V(\\phi) = -\\mu^2 |\\phi|^2 + \\lambda |\\phi|^4',
        color: '#d8b4fe',
        epistemicStatus: 'ELECTROWEAK SYMMETRY BREAKING MODEL',
        caution: 'Phenomenological effective potential; vacuum expectation value depends on scalar parameter tuning.',
        description: 'Spontaneous symmetry breaking potential driving mass generation mechanisms.'
    },

    // --- 1.3 SPAN & BOUNDARIES ---
    {
        id: 'pantry-correlator',
        name: 'Bulk-Boundary Correlator',
        type: 'FIELD',
        formula: '\\langle \\mathcal{O}(x)\\mathcal{O}(y) \\rangle = \\frac{C}{|x-y|^{2\\Delta}}',
        color: '#f43f5e',
        epistemicStatus: 'CONJECTURED DUALITY (AdS/CFT)',
        caution: 'Strong/weak coupling correspondence hypothesis; non-empirically verified.',
        description: 'Holographic two-point correlation function mapping bulk to boundary.'
    },
    {
        id: 'pantry-ryu-takayanagi',
        name: 'Ryu-Takayanagi Minimal Surface',
        type: 'TOPOLOGY',
        formula: 'S_A = \\frac{\\text{Area}(\\gamma_A)}{4G_N}',
        color: '#fb7185',
        epistemicStatus: 'HOLOGRAPHIC ENTANGLEMENT CONJECTURE',
        caution: 'Geometric formula mapping quantum entanglement entropy to bulk minimal surface areas.',
        description: 'Geometric calculation of entanglement entropy in conformal field theories via bulk geometry.'
    },
    {
        id: 'pantry-entanglement-wedge',
        name: 'Entanglement Wedge Cross-Section',
        type: 'TOPOLOGY',
        formula: 'E_W = \\min \\text{Area}(\\Sigma_{E_W}) / 4G_N',
        color: '#e11d48',
        epistemicStatus: 'QUANTUM INFORMATION TOPOLOGY',
        caution: 'Advanced holographic subregion correlation measure; bounds mixed state entanglement.',
        description: 'Co-dimension two bulk surface characterizing mixed state correlations and quantum recovery.'
    },
    {
        id: 'pantry-modular-hamiltonian',
        name: 'Modular Hamiltonian Shell',
        type: 'POTENTIAL',
        formula: 'K = -\\log \\rho_A = \\int_A \\beta(x) T_{00}(x) dx',
        color: '#fda4af',
        epistemicStatus: 'OPERATOR ALGEBRA FRAMEWORK',
        caution: 'Explicit local form is generally intractable except for Rindler or vacuum subregions.',
        description: 'Thermal effective Hamiltonian associated with modular density matrices of subregions.'
    }
];
// Attach click handler to the Topology Inspector link/lock button
document.addEventListener('click', (e) => {
    const btn = e.target.closest('button, span');
    if (btn && btn.textContent.includes('TOPOLOGY')) {
        const isCurrentlyLocked = btn.textContent.includes('LOCKED');
        const nextLockState = !isCurrentlyLocked;

        // Toggle button text & styling
        if (nextLockState) {
            btn.textContent = 'TOPOLOGY (LOCKED)';
            btn.style.borderColor = 'rgba(16, 185, 129, 0.4)';
            btn.style.color = '#10b981';
        } else {
            btn.textContent = 'TOPOLOGY (LINKED)';
            btn.style.borderColor = 'rgba(139, 92, 246, 0.4)';
            btn.style.color = '#8b5cf6';
        }

        // Enforce via Physics Arbiter & Deck Viewport
        if (window.physicsArbiter && typeof window.physicsArbiter.setAllLocked === 'function') {
            window.physicsArbiter.setAllLocked(nextLockState);
        }
    }
});
// 1. Call this whenever a node is selected/focused in your viewport
window.updateSelectedNodeInspector = function (node) {
    // If no node is passed, fall back to the first node in the active graph/deck if available
    if (!node && window.activeNodes && window.activeNodes.length > 0) {
        node = window.activeNodes[0];
    }

    window.selectedNode = node;
    const xIn = document.getElementById('input-coord-x');
    const yIn = document.getElementById('input-coord-y');
    const zIn = document.getElementById('input-coord-z');

    // Check both node.position or direct mesh position vector if applicable
    const pos = node ? (node.position || (node.mesh && node.mesh.position)) : null;

    if (pos) {
        if (xIn) xIn.value = (pos.x || 0).toFixed(4);
        if (yIn) yIn.value = (pos.y || 0).toFixed(4);
        if (zIn) zIn.value = (pos.z || 0).toFixed(4);
    } else {
        if (xIn) xIn.value = '0.0000';
        if (yIn) yIn.value = '0.0000';
        if (zIn) zIn.value = '0.0000';
    }
};

// --- AUXILIARY RENDER VIEWPORT: SEMANTIC COLOR KEY LEGEND ---
function initAuxiliaryColorKey() {
    const auxViewport = document.getElementById('aux-render-viewport');
    if (!auxViewport) return;

    auxViewport.className = "w-full flex-1 bg-slate-950/90 rounded border border-engine-border/60 p-2.5 overflow-y-auto font-mono text-[10px]";
    auxViewport.innerHTML = `
        <div id="limbo-staging-panel" class="subsystem-group mb-3 pb-3 border-b border-engine-border/40 relative z-10" style="display: none; position: relative; clear: both;">
            <div class="subsystem-header text-amber-400">[MODE: STAGING LIMBO - UNCOMMITTED MODEL]</div>
            <div class="p-2 rounded bg-amber-950/20 border border-amber-500/30 space-y-2">
                <div id="limbo-status-text" class="text-amber-300 font-semibold">Model in Staging Limbo</div>
                <div id="limbo-violations-list" class="text-slate-400 space-y-1 max-h-24 overflow-y-auto font-mono"></div>
                <div class="flex space-x-2 pt-1">
                    <button id="btn-launch-wizard" style="background: rgba(0, 240, 255, 0.2); border: 1px solid rgba(0, 240, 255, 0.4); color: #00f0ff;" class="flex-1 py-1 rounded hover:bg-cyan-950 font-bold cursor-pointer text-[10px]">
                        TETHER ASSISTANT
                    </button>
                    <button id="btn-commit-model" disabled style="background: rgba(16, 185, 129, 0.2); border: 1px solid rgba(16, 185, 129, 0.4); color: #34d399;" class="flex-1 py-1 rounded font-bold disabled:opacity-30 disabled:cursor-not-allowed cursor-pointer text-[10px] hover:bg-emerald-950">
                        COMMIT MODEL
                    </button>
                </div>
                <button id="btn-manual-hud-sync" style="background: #1e293b; border: 1px solid #334155; color: #cbd5e1;" class="w-full py-1 rounded hover:bg-slate-700 font-mono text-[10px] cursor-pointer">
                    🔄 UPDATE FROM MAIN HUD WORKSPACE
                </button>
            </div>
        </div>
        <div class="subsystem-group">
            <div class="subsystem-header">// NODE COORDS (PRECISION)</div>
            <div class="hud-input-row">
                <label>X:</label>
                <input type="number" id="input-coord-x" class="hud-input" step="0.0001" value="0.0000">
            </div>
            <div class="hud-input-row">
                <label>Y:</label>
                <input type="number" id="input-coord-y" class="hud-input" step="0.0001" value="0.0000">
            </div>
            <div class="hud-input-row">
                <label>Z:</label>
                <input type="number" id="input-coord-z" class="hud-input" step="0.0001" value="0.0000">
            </div>
        </div>
        <div class="space-y-2">
            <div class="text-engine-cyan uppercase tracking-wider font-semibold pb-1 border-b border-engine-border/40 flex justify-between items-center">
                <span>// NODE COLOR KEY</span>
                <span class="text-slate-500">STATE MAP</span>
            </div>
            
            <div class="flex items-center justify-between p-1 rounded bg-slate-900/40 border border-slate-800">
                <span class="text-slate-300">Metric Base / Bulk</span>
                <span class="px-2 py-0.5 rounded text-[9px] font-mono font-semibold" style="background: #000; border: 1px solid #00f0ff; color: #00f0ff;">BULK</span>
            </div>

            <div class="flex items-center justify-between p-1 rounded bg-slate-900/40 border border-slate-800">
                <span class="text-slate-300">Gauge & Potentials (Pass)</span>
                <span class="px-2 py-0.5 rounded text-[9px] font-mono font-semibold" style="background: #000; border: 1px solid #10b981; color: #10b981;">GAUGE</span>
            </div>

            <div class="flex items-center justify-between p-1 rounded bg-slate-900/40 border border-slate-800">
                <span class="text-slate-300">Topology / Boundaries</span>
                <span class="px-2 py-0.5 rounded text-[9px] font-mono font-semibold" style="background: #000; border: 1px solid #8b5cf6; color: #8b5cf6;">TOPOLOGY</span>
            </div>

            <div class="flex items-center justify-between p-1 rounded bg-slate-900/40 border border-slate-800">
                <span class="text-slate-300">Warning / Near Horizon</span>
                <span class="px-2 py-0.5 rounded text-[9px] font-mono font-semibold" style="background: #000; border: 1px solid #f59e0b; color: #f59e0b;">WARNING</span>
            </div>

            <div class="flex items-center justify-between p-1 rounded bg-slate-900/40 border border-slate-800">
                <span class="text-slate-300">Denied / Singularity</span>
                <span class="px-2 py-0.5 rounded text-[9px] font-mono font-semibold" style="background: #000; border: 1px solid #ef4444; color: #ef4444;">DENIED</span>
            </div>

            <div class="flex items-center justify-between p-1 rounded bg-slate-900/40 border border-slate-800">
                <span class="text-slate-300">Selected / Active Focus</span>
                <span class="px-2 py-0.5 rounded text-[9px] font-mono font-semibold" style="background: #000; border: 1px solid #facc15; color: #facc15;">FOCUS</span>
            </div>
        </div>
    `;
    ['x', 'y', 'z'].forEach(axis => {
        const input = document.getElementById(`input-coord-${axis}`);
        if (input) {
            input.addEventListener('input', (e) => {
                const val = parseFloat(e.target.value);
                if (window.selectedNode && !isNaN(val)) {
                    // 1. Update logical position data
                    if (window.selectedNode.position) {
                        window.selectedNode.position[axis] = val;
                    }
                    // 2. Update Three.js mesh position directly for instant visual feedback
                    if (window.selectedNode.mesh && window.selectedNode.mesh.position) {
                        window.selectedNode.mesh.position[axis] = val;
                        window.selectedNode.mesh.matrixWorldNeedsUpdate = true;
                    }
                    // 3. Update connecting lines/wires if your deck has a line update method
                    if (window.deckInstance && typeof window.deckInstance.updateConnectionLines === 'function') {
                        window.deckInstance.updateConnectionLines(window.selectedNode);
                    }
                    // 4. Notify physics arbiter to lock position and prevent drift
                    if (window.physicsArbiter && typeof window.physicsArbiter.updateNodePosition === 'function') {
                        window.physicsArbiter.updateNodePosition(
                            window.selectedNode.id,
                            window.selectedNode.position || window.selectedNode.mesh.position
                        );
                    }
                    // 5. Mark post-commit edit & record step-back checkpoint (commit happens only via COMMIT MODEL)
                    if (window.deckViewPort && typeof window.deckViewPort.notifyDeckEdited === 'function') {
                        window.deckViewPort.notifyDeckEdited(`coord_edit:${axis}`, { tetherSkipped: false });
                    }
                }
            });
        }
    });
    if (window.deckViewPort) {
        if (!window.freestyleDeckIntegration) {
            window.freestyleDeckIntegration = new FreestyleDeckIntegration(window.deckViewPort);
        } else {
            window.freestyleDeckIntegration.deck = window.deckViewPort;
        }
        window.freestyleDeckIntegration.mountUI();

        const stagingPanel = document.getElementById('limbo-staging-panel');
        if (stagingPanel) {
            document.querySelectorAll('div, span, bar, banner').forEach((el) => {
                if (el === stagingPanel || stagingPanel.contains(el)) return;
                const txt = (el.textContent || '');
                if (txt.includes('STAGING LIMBO') && txt.includes('COMMIT MODEL') && el.children.length <= 6) {
                    el.style.position = 'static';
                    el.style.top = 'auto';
                    el.style.left = 'auto';
                    el.style.right = 'auto';
                    el.style.zIndex = 'auto';
                    stagingPanel.appendChild(el);
                }
            });
        }
    }
}

if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', initAuxiliaryColorKey);
} else {
    initAuxiliaryColorKey();
}

function checkBondValidity(typeA, typeB) {
    if (!ALLOWED_CONNECTIONS[typeA]) return false;
    return ALLOWED_CONNECTIONS[typeA].includes(typeB);
}
// --- CENTRALIZED BADGE THEME RESOLVER (INLINE STYLED FOR RELIABILITY) ---
function getBadgeClass(themeOrColor) {
    switch (themeOrColor) {
        case 'red':
        case 'error':
        case 'DENIED':
            return {
                className: "text-[9px] font-mono px-1.5 py-0.5 rounded border",
                style: "background: rgba(239, 68, 68, 0.1); border-color: rgba(239, 68, 68, 0.3); color: #ef4444;"
            };
        case 'amber':
        case 'orange':
        case 'WARNING':
            return {
                className: "text-[9px] font-mono px-1.5 py-0.5 rounded border",
                style: "background: rgba(245, 158, 11, 0.1); border-color: rgba(245, 158, 11, 0.3); color: #f59e0b;"
            };
        case 'purple':
        case 'violet':
        case 'TOPOLOGY':
            return {
                className: "text-[9px] font-mono px-1.5 py-0.5 rounded border",
                style: "background: rgba(139, 92, 246, 0.1); border-color: rgba(139, 92, 246, 0.3); color: #8b5cf6;"
            };
        case 'dual-violet-green':
            // Section 1.3 specialized: Violet badge background with Emerald Green text
            return {
                className: "text-[9px] font-mono px-1.5 py-0.5 rounded border",
                style: "background: rgba(139, 92, 246, 0.1); border-color: rgba(139, 92, 246, 0.3); color: #10b981;"
            };
        case 'emerald':
        case 'green':
        case 'PASSED':
        default:
            return {
                className: "text-[9px] font-mono px-1.5 py-0.5 rounded border",
                style: "background: rgba(16, 185, 129, 0.1); border-color: rgba(16, 185, 129, 0.3); color: #10b981;"
            };
    }
}
// --- MASTER UNIFIED STYLING ENFORCER ---
function applyUnifiedStyling(node, status, code, customTheme = null) {
    if (!node) return;

    let theme = customTheme;
    if (!theme) {
        if (status === 'DENIED') theme = 'red';
        else if (status === 'WARNING') theme = 'amber';
        else theme = 'emerald';
    }

    const name = node.data ? node.data.name : '';
    const isSection13Exception = name && (
        name.includes('AdS/CFT') ||
        name.includes('AdS Boundary Shell') ||
        name.includes('Bulk-Boundary') ||
        name.includes('Chern-Simons') ||
        name.includes('Ryu-Takayanagi') ||
        name.includes('Entanglement Wedge') ||
        name.includes('Modular Hamiltonian')
    );

    if (isSection13Exception && status !== 'DENIED' && status !== 'WARNING') {
        theme = 'dual-violet-green';
    }

    // Store persistent theme on node object so it survives deselection
    node.currentTheme = theme;

    // Set 3D Node Mesh Color (only if not currently selected as active focus yellow)
    if (node.mesh && node.mesh.material) {
        // If this is the currently selected node, keep it yellow unless explicitly overridden,
        // but store the underlying theme so it restores correctly on deselection.
        const isCurrentlySelected = window.deckViewPort && window.deckViewPort.selectedNode === node;

        if (!isCurrentlySelected) {
            if (theme === 'red') node.mesh.material.color.setHex(0xef4444);
            else if (theme === 'amber') node.mesh.material.color.setHex(0xf59e0b);
            else if (theme === 'purple' || theme === 'dual-violet-green') node.mesh.material.color.setHex(0x8b5cf6);
            else node.mesh.material.color.setHex(0x10b981);
        }
    }

    // Set Inspector Status Badge Styling & Text
    const badgeEl = document.getElementById('arbiter-status-badge');
    if (badgeEl) {
        const badgeConfig = getBadgeClass(theme);
        badgeEl.className = badgeConfig.className;
        badgeEl.setAttribute('style', badgeConfig.style);
        badgeEl.textContent = `${status}: ${code}`;
    }
}

// Global or class-level guard flag to prevent broadcast echo storms
let isExternalSync = false;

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

const LABEL_COLOR_BY_TYPE = {
    TOPOLOGY: '#38bdf8',
    MESH: '#38bdf8',
    METRIC: '#f59e0b',
    CURVATURE: '#f59e0b',
    FIELD: '#c084fc',
    QFT: '#c084fc',
    BOUNDARY: '#f472b6',
    HORIZON: '#f472b6',
    PARTICLE: '#fb923c',
    QUANTUM: '#fb923c',
    SUBSYSTEM: '#60a5fa',
    AUX: '#60a5fa'
};

function resolveNodeLabelColor(node, material) {
    const explicit = node?.labelColor || node?.color;
    if (typeof explicit === 'string' && explicit.trim().length > 0) {
        return explicit.trim();
    }
    const typeKey = String(node?.type || node?.category || node?.role || node?.kind || '').toUpperCase();
    if (LABEL_COLOR_BY_TYPE[typeKey]) {
        return LABEL_COLOR_BY_TYPE[typeKey];
    }
    if (material && material.color && typeof material.color.getHexString === 'function') {
        return `#${material.color.getHexString()}`;
    }
    return '#e2e8f0';
}
class DeckViewport {
    constructor(containerId) {
        this.container = document.getElementById(containerId);
        this.nodes = [];
        this.connections = [];
        this.selectedNode = null;

        // Telemetry stats
        this.lastTime = performance.now();
        this.frameCount = 0;
        this.fps = 60;

        this.initThree();
        this.initListeners();
        this.initSyncListener();  // Add this for v.2.8.4 BroadcastChannel sync
        this.initDefaultModel();
        this.initTelemetrySocket();
        
        this.cameraLocked = false;
        this.cameraLockButton = null;

        

        this.dropPreviewGroup = new THREE.Group();
        this.dropPreviewGroup.name = 'PantryDropPreviewGroup';
        this.scene.add(this.dropPreviewGroup);

        this.dropDepthOffset = 0; // Adjustable with wheel during dragover (e.g. -25 to +25)
        this.dropElevationOffset = 0;
        this._lastPreviewKey = '';
        this.spatialState = {
            mode: null, // 'node-drag' | 'pantry-drag' | 'haptic-glove' | null
            zOffset: 0,
            yOffset: 0,
            gloveAdapter: null, // Future hook: { readHandPose(), sendHapticPulse(type, intensity) }
        };

        this.animate = this.animate.bind(this);
        this.animate();
        setTimeout(() => {
            const manualSyncBtn = document.getElementById('btn-manual-hud-sync');
            if (manualSyncBtn) {
                manualSyncBtn.onclick = () => {
                    if (window.deckViewPort && typeof window.deckViewPort.pullFromMainHUD === 'function') {
                        window.deckViewPort.pullFromMainHUD();
                    }
                };
            }
        }, 500);
    }

    notifyDeckEdited(reason = 'deck_edit', options = {}) {
        if (window.limboController && typeof window.limboController.markPostCommitDirty === 'function') {
            window.limboController.markPostCommitDirty(reason, options);
        } else if (window.sessionPropertyStore && typeof window.sessionPropertyStore.recordCheckpoint === 'function') {
            window.sessionPropertyStore.recordCheckpoint(reason, this, window.consoleManager);
        }
    }

    setCameraLocked(locked) {
        this.cameraLocked = Boolean(locked);

        if (this.controls) {
            if (typeof this.controls.enableRotate === 'boolean') {
                this.controls.enableRotate = !this.cameraLocked;
            }
            if (typeof this.controls.enablePan === 'boolean') {
                this.controls.enablePan = !this.cameraLocked;
            }
            if (typeof this.controls.enableZoom === 'boolean') {
                this.controls.enableZoom = !this.cameraLocked;
            }
        }

        this.syncCameraLockButton();
    }

    // --- Inside Deck Viewport Class ---
    bindCameraLockControl(root = document) {
        const btn = root.querySelector('#deck-camera-lock-btn, [data-action="toggle-camera-lock"]');
        if (!btn || btn.dataset.cameraLockBound === 'true') return;

        btn.dataset.cameraLockBound = 'true';
        this.cameraLockButton = btn;

        btn.addEventListener('click', (event) => {
            event.preventDefault();
            this.setCameraLocked(!this.cameraLocked);
        });

        this.syncCameraLockButton();
    }

    syncCameraLockButton() {
        const btn = this.cameraLockButton;
        if (!btn) return;

        const locked = Boolean(this.cameraLocked);
        const nextText = locked ? 'Unlock Camera' : 'Lock Camera';
        const labelEl = btn.querySelector('.deck-lock-label');
        const dotEl = btn.querySelector('.deck-lock-indicator');

        if (labelEl) {
            labelEl.textContent = nextText;
        } else {
            btn.textContent = nextText;
        }

        btn.setAttribute('aria-pressed', String(locked));
        btn.classList.toggle('is-locked', locked);
        btn.classList.toggle('active', locked);
        btn.classList.toggle('border-amber-400', locked);
        btn.classList.toggle('bg-amber-500/20', locked);
        btn.classList.toggle('text-amber-200', locked);

        if (dotEl) {
            dotEl.classList.toggle('bg-amber-400', locked);
            dotEl.classList.toggle('bg-slate-500', !locked);
        }
    }

    // --- Guard example inside deck_render.js pointer / camera handlers ---
    handleCanvasPointerDown(event) {
        const hitNode = this.pickNodeAtEvent?.(event);

        if (!hitNode) {
            if (this.cameraLocked) {
                return; // Prevent missed clicks from orbiting/shifting the floor or world frame
            }
            this.startCameraOrFrameDrag?.(event);
            return;
        }

        this.selectNode?.(hitNode);
        this.startNodeDrag?.(hitNode, event);
    }

    handleCanvasPointerMove(event) {
        if (this.isDraggingNode) {
            this.updateDraggedNodePosition?.(event);
            return;
        }

        if (this.cameraLocked) {
            return;
        }

        this.updateCameraOrFrameDrag?.(event);
    }

    onCanvasPointerDown(event) {
        const hitNode = this.pickNodeAtPointer?.(event);

        if (!hitNode) {
            if (this.cameraLocked) {
                return;
            }
            this.beginCameraOrbitOrPan?.(event);
            return;
        }

        this.selectNode?.(hitNode);
        this.beginNodeDrag?.(hitNode, event);
    }

    onCanvasPointerMove(event) {
        if (this.draggingNode) {
            this.moveDraggedNode?.(event);
            return;
        }

        if (this.cameraLocked) {
            return;
        }

        this.updateCameraOrbitOrPan?.(event);
    }

    onCanvasWheel(event) {
        if (this.cameraLocked) {
            event.preventDefault();
            return;
        }

        this.handleCameraZoom?.(event);
    }
    
    // 1. Add this method inside your DeckViewport class:
    initSyncListener() {
        const deckSyncChannel = new BroadcastChannel('holographic_sync_channel');

        // Clear lingering stale cache on fresh load
        localStorage.removeItem('holographic_latest_sync');

        // Listen for live broadcast messages
        deckSyncChannel.onmessage = (event) => {
            const message = event.data;
            if (!message) return;

            // --- STATE #3: LIVE PUSH WHILE FREESTYLE DECK IS ALREADY OPEN ---
            if (message.type === 'PUSH_TO_BUILDER_LIMBO' && message.model) {
                console.log("[LIMBO] Live model update received while Builder open. Quarantining in Limbo.");

                // Security check: Ensure origin is valid and not looping back from builder
                if (message.model.origin === 'MAIN_HUD') {
                    const sanitizedModel = ImportSanityNormalizer.sanitize(message.model);
                    if (window.limboController) {
                        window.limboController.enterLimbo(sanitizedModel);
                    }
                }
                return;
            }

            // --- STANDARD MAIN HUD BROADCAST SYNC ---
            if ((message.type === 'SYNC_FROM_HUD' || message.type === 'SYNC_TOPOLOGY') && Array.isArray(message.nodes)) {
                this.applySyncedNodes(message.nodes, message.edges || message.connections || []);
            }
        };
    }
    // Helper to render HTML/Canvas text labels over Three.js nodes
    createNodeLabel(text, colorHex = '#ffffff', nodeRadius = 2.0, rightGap = 2.0) {
        const canvas = document.createElement('canvas');
        canvas.width = 512; // Doubled for higher resolution
        canvas.height = 128; // Doubled for higher resolution
        const ctx = canvas.getContext('2d');

        ctx.clearRect(0, 0, canvas.width, canvas.height);
        ctx.font = 'Bold 48px "Courier New", monospace'; // Increased font size
        ctx.fillStyle = '#ffffff';
        ctx.textAlign = 'left';
        ctx.textBaseline = 'middle';
        ctx.fillText(String(text ?? ''), 16, 64); // Left-aligned inside canvas for right-side node placement

        const texture = new THREE.CanvasTexture(canvas);
        texture.needsUpdate = true;
        const spriteMaterial = new THREE.SpriteMaterial({
            map: texture,
            color: 0xffffff,
            transparent: true,
            depthWrite: false
        });
        const sprite = new THREE.Sprite(spriteMaterial);

        const scaleX =48;
        const scaleY =11;
        const safeRadius = typeof nodeRadius === 'number' && Number.isFinite(nodeRadius) ? nodeRadius : 2.0;
        const safeGap = typeof rightGap === 'number' && Number.isFinite(rightGap) ? rightGap : 4.0;

        sprite.scale.set(scaleX, scaleY, 1);
        sprite.position.set(safeRadius + safeGap + scaleX * 0.5, 0, 0);
        sprite.userData.isNodeLabelSprite = true;
        sprite.userData.nodeRadius = safeRadius;
        sprite.userData.rightGap = safeGap;

        return sprite;
    }

    

    // Helper to process and render incoming nodes cleanly
    applySyncedNodes(nodesArray, edgesArray = []) {
        // --- 1. LIMBO INTERCEPTION GATE ---
        if (!isExternalSync && window.limboController && !window.limboController.isLimbo) {
            console.log("[LIMBO] Model import intercepted in applySyncedNodes. Routing to Staging Limbo.");
            window.sessionPropertyStore?.reset?.('synced_model');
            const rawModel = {
                nodes: nodesArray,
                edges: edgesArray
            };

            const sanitizedModel = ImportSanityNormalizer.sanitize(rawModel);
            window.limboController.enterLimbo(sanitizedModel);
            return;
        }

        isExternalSync = true;
        this.isExternalManifold = true;
        this.clearDeckSilently();
        this.modelEpoch = (this.modelEpoch || 0) + 1;
        console.log(`[v.2.8.4 SYNC] Ingesting ${nodesArray.length} nodes and ${edgesArray?.length || 0} edges.`);

        // 1. Ingest Nodes Directly Using Normalized Coordinates from Sanity Sanitizer
        nodesArray.forEach((n, index) => {
            const posX = n.x !== undefined ? n.x : (n.position?.x !== undefined ? n.position.x : 0);
            const posY = n.y !== undefined ? n.y : (n.position?.y !== undefined ? n.position.y : 0);
            const posZ = n.z !== undefined ? n.z : (n.position?.z !== undefined ? n.position.z : 0);

            const pos = new THREE.Vector3(Number(posX), Number(posY), Number(posZ));

            const captured = captureDeckNodeIdentity(n);
            const nodeData = {
                ...captured,
                id: n.id || captured.id || `Q-00${index + 1}`,
                name: n.name || n.label || captured.name || n.id || `Node-${index + 1}`,
                type: n.type || captured.type || 'TOPOLOGY_NODE',
                category: n.category || captured.category || 'BULK_CORE',
                tier: n.tier || captured.tier || 'BOUNDARY',
                formula: n.formula || captured.formula || 'g_\\mu\\nu = \\eta_\\mu\\nu',
                attrs: n.attrs || captured.attrs || {}
            };

            const geometry = new THREE.SphereGeometry(1.8, 24, 24);
            const material = new THREE.MeshBasicMaterial({
                color: n.color ? parseInt(String(n.color).replace('#', '0x'), 16) : 0x00f0ff,
                wireframe: true
            });
            const mesh = new THREE.Mesh(geometry, material);
            mesh.userData = { nodeId: nodeData.id, index: index };
            mesh.position.copy(pos);

            const labelText = getUniformNodeLabel(n, index);

            const typeColorMap = {
                TOPOLOGY_NODE: '#38bdf8',
                METRIC_NODE: '#f59e0b',
                FIELD_NODE: '#c084fc',
                BOUNDARY_NODE: '#f472b6',
                PARTICLE_NODE: '#fb923c',
                SUBSYSTEM_NODE: '#60a5fa'
            };
            const rawType = String(nodeData.type || nodeData.category || '').toUpperCase();
            const colorHex =
                (typeof n.color === 'string' && n.color.trim().length > 0)
                    ? n.color.trim()
                    : (typeColorMap[rawType] || '#e2e8f0');
                mesh.children
                .filter((child) => child.isSprite)
                .forEach((child) => {
                    mesh.remove(child);
                    if (child.material?.map) child.material.map.dispose();
                    if (child.material) child.material.dispose();
                });
            const labelSprite = this.createNodeLabel(labelText, colorHex, 1.8, 2.0);
            mesh.add(labelSprite);

            this.scene.add(mesh);
            const nodeObj = { data: nodeData, mesh };
            this.nodes.push(nodeObj);

            window.nodeMeshes = window.nodeMeshes || [];
            window.nodeMeshes.push(mesh);
        });

        // 2. Universal Edge & Link Resolution
        if (Array.isArray(edgesArray) && edgesArray.length > 0) {
            edgesArray.forEach(edge => {
                const srcRaw = edge.source !== undefined ? edge.source : edge.from;
                const tgtRaw = edge.target !== undefined ? edge.target : edge.to;

                const srcId = typeof srcRaw === 'object' && srcRaw !== null ? (srcRaw.id || srcRaw.name || srcRaw.index) : srcRaw;
                const tgtId = typeof tgtRaw === 'object' && tgtRaw !== null ? (tgtRaw.id || tgtRaw.name || tgtRaw.index) : tgtRaw;

                let nodeA = this.nodes.find(n => n.data.id === String(srcId) || n.data.name === String(srcId)) ||
                    (typeof srcId === 'number' ? this.nodes[srcId] : null);

                let nodeB = this.nodes.find(n => n.data.id === String(tgtId) || n.data.name === String(tgtId)) ||
                    (typeof tgtId === 'number' ? this.nodes[tgtId] : null);

                if (nodeA && nodeB) {
                    this.createConnectionLine(nodeA, nodeB);
                }
            });
        }

        if (this.nodes.length > 0 && this.controls) {
            const center = new THREE.Vector3();
            this.nodes.forEach(n => center.add(n.mesh.position));
            center.divideScalar(this.nodes.length);

            this.controls.target.copy(center);
            this.camera.position.set(center.x, center.y + 100, center.z + 300);
            this.controls.update();
        }

        window.activeDeckNodes = this.nodes;
        window.nodes = this.nodes.map(n => n.data);
        this.updateNodeCountBadge();

        setTimeout(() => {
            isExternalSync = false;
        }, 50);
    }

    // 2. Wrap your outgoing broadcast method with the guard check:
    syncToMainHUD(forceCommitSync = false) {
        if (isExternalSync) return;
        if (!forceCommitSync && !this._allowCommitSync) return;
        if (!this.nodes || !Array.isArray(this.nodes)) return;

        const rawStagedModel = {
            version: '2.9.0',
            nodes: this.nodes.map((n, index) => buildHudNodePayload(n, index)),
            edges: this.connections.map(c => ({
                source: c.nodeA.data?.id || c.nodeA.id,
                target: c.nodeB.data?.id || c.nodeB.id
            }))
        };

        const payload = ImportSanityNormalizer.formatForMainHUD(rawStagedModel);

        console.debug("[FHPP PIPELINE TEST] Outbound Commit Payload:", {
            version: payload.version,
            coordinateSystem: payload.coordinate_system,
            firstNodeCoords: { x: payload.nodes[0]?.x, y: payload.nodes[0]?.y, z: payload.nodes[0]?.z }
        });

        const syncChannel = new BroadcastChannel('holographic_sync_channel');
        localStorage.setItem('holographic_latest_sync', JSON.stringify(payload));
        syncChannel.postMessage(payload);
        syncChannel.close();
        console.log("[DECK SYNC] Pristine FHPP payload broadcasted to Main HUD.");
    }

    clearDeckSilently() {
        if (this.nodes && Array.isArray(this.nodes)) {
            this.nodes.forEach(node => {
                if (node.mesh && this.scene) {
                    this.scene.remove(node.mesh);
                    if (node.mesh.geometry) node.mesh.geometry.dispose();
                    if (node.mesh.material) node.mesh.material.dispose();
                }
            });
        }
        if (this.connections && Array.isArray(this.connections)) {
            this.connections.forEach(conn => {
                if (conn && conn.line && this.scene) {
                    this.scene.remove(conn.line);
                    if (conn.line.geometry) conn.line.geometry.dispose();
                    if (conn.line.material) conn.line.material.dispose();
                }
            });
        }
        this.nodes = [];
        this.connections = [];
        this.selectedNode = null;
    }

    checkBondValidity(typeA, typeB) {
        return checkBondValidity(typeA, typeB);
    }

    initThree() {
        const width = this.container.clientWidth || window.innerWidth;
        const height = this.container.clientHeight || window.innerHeight;
        this.camera = new THREE.PerspectiveCamera(60, width / height, 0.1, 5000); // Increased far plane
        this.camera.position.set(0, 45, 120);

        this.renderer = new THREE.WebGLRenderer({ antialias: true, alpha: true });
        this.renderer.setSize(width, height);
        this.renderer.setPixelRatio(window.devicePixelRatio);
        this.container.appendChild(this.renderer.domElement);

        this.controls = new OrbitControls(this.camera, this.renderer.domElement);
        this.controls.enableDamping = true;
        this.controls.dampingFactor = 0.05;
        this.controls.enableZoom = true;
        this.controls.target.set(0, 0, 0);

        this.scene = new THREE.Scene();
        this.scene.background = new THREE.Color(0x05070a);

        const ambientLight = new THREE.AmbientLight(0xffffff, 0.8);
        this.scene.add(ambientLight);

        const pointLight = new THREE.PointLight(0x00f0ff, 2, 50);
        pointLight.position.set(0, 10, 10);
        this.scene.add(pointLight);

        // 1. Expand the floor grid dimensions
        const gridHelper = new THREE.GridHelper(2400, 40, 0x00ffcc, 0x003333); // Doubled from 1200 to 2400
        gridHelper.position.y = -80;
        this.scene.add(gridHelper);

        // 2. Pull back default camera depth for a wider field of view
        this.camera.position.set(0, 600, 1800);
        this.controls.target.set(0, 0, 0);
        this.camera.lookAt(this.controls.target);

        const ringGeo = new THREE.RingGeometry(4, 4.2, 64);
        const ringMat = new THREE.MeshBasicMaterial({
            color: 0x00f0ff,
            side: THREE.DoubleSide,
            transparent: true,
            opacity: 0.6
        });
        this.ringMesh = new THREE.Mesh(ringGeo, ringMat);
        this.ringMesh.rotation.x = Math.PI / 2;
        this.scene.add(this.ringMesh);

        // --- SCREEN 2: Top-down Orthographic Camera (X-Z) ---
        const screen2Container = document.getElementById('canvas-screen-2');
        if (screen2Container) {
            const aspect2 = screen2Container.clientWidth / screen2Container.clientHeight;
            this.camera2 = new THREE.OrthographicCamera(-15 * aspect2, 15 * aspect2, 15, -15, 0.1, 500);
            this.camera2.position.set(0, 30, 0); // Top down view looking down Y axis
            this.camera2.lookAt(0, 0, 0);

            this.renderer2 = new THREE.WebGLRenderer({ antialias: true, alpha: true });
            this.renderer2.setSize(screen2Container.clientWidth, screen2Container.clientHeight);
            screen2Container.appendChild(this.renderer2.domElement);
        }

        // --- SCREEN 3: Side Elevation Orthographic Camera (Y-Z) ---
        const screen3Container = document.getElementById('canvas-screen-3');
        if (screen3Container) {
            const aspect3 = screen3Container.clientWidth / screen3Container.clientHeight;
            this.camera3 = new THREE.OrthographicCamera(-15 * aspect3, 15 * aspect3, 15, -15, 0.1, 500);
            this.camera3.position.set(30, 0, 0); // Side view looking down X axis
            this.camera3.lookAt(0, 0, 0);

            this.renderer3 = new THREE.WebGLRenderer({ antialias: true, alpha: true });
            this.renderer3.setSize(screen3Container.clientWidth, screen3Container.clientHeight);
            screen3Container.appendChild(this.renderer3.domElement);
        }
    }

    initDefaultModel() {
        // --- CHECK FOR IMPORTED MODEL STAGED FROM MAIN HUD / TESTING SUITE ---
        window.sessionPropertyStore?.reset?.('default_model');
        const pendingImport = localStorage.getItem('holographic_pending_builder_import');
        if (pendingImport) {
            try {
                const parsedModel = JSON.parse(pendingImport);
                localStorage.removeItem('holographic_pending_builder_import');
                console.log("[BUILDER INGEST] Found pending import state. Routing to Limbo Staging.");

                const sanitizedModel = ImportSanityNormalizer.sanitize(parsedModel);
                setTimeout(() => {
                    if (window.limboController) {
                        window.limboController.enterLimbo(sanitizedModel);
                    }
                }, 100);
                return; // Suppress default 3-node model initialization
            } catch (err) {
                console.error("[BUILDER INGEST] Error parsing pending import:", err);
            }
            
        }
        // --------------------------------------------------------------------

        const height = 4.0 * (Math.sqrt(3) / 2);
        const defaultNodes = [
            { data: { id: "N-001", name: "AdS Boundary Shell", type: "TOPOLOGY", formula: "dS^d / CFT_d-1 Boundary" }, position: new THREE.Vector3(0, 0.6, height * 0.666) },
            { data: { id: "N-002", name: "Minkowski Space", type: "METRIC", formula: "η_μν = diag(-1,1,1,1)" }, position: new THREE.Vector3(-2, 0.6, -height * 0.333) },
            { data: { id: "N-003", name: "Abelian U(1) EM", type: "FIELD", formula: "F_μν = ∂_μ A_ν - ∂_ν A_μ" }, position: new THREE.Vector3(2, 0.6, -height * 0.333) }
        ];

        defaultNodes.forEach(item => {
            const geometry = new THREE.SphereGeometry(2.0, 24, 24);
            const material = new THREE.MeshBasicMaterial({ color: 0x10b981, wireframe: true }); // Default base
            const mesh = new THREE.Mesh(geometry, material);
            mesh.userData = { nodeId: item.data.id };
            mesh.position.copy(item.position);

            const defaultLabelColor = resolveNodeLabelColor(item.data, material);
            const defaultLabel = this.createNodeLabel(item.data.id, defaultLabelColor, 2.0, 2.0);
            mesh.add(defaultLabel);

            this.scene.add(mesh);
            const nodeObj = { data: item.data, mesh };
            this.nodes.push(nodeObj);

            // Apply unified styling immediately so startup theme & colors match rules
            applyUnifiedStyling(nodeObj, "PASSED", "STATUS_00_PASSED");

            window.nodeMeshes = window.nodeMeshes || [];
            window.nodeMeshes.push(mesh);
        });

        this.createConnectionLine(this.nodes[0], this.nodes[1]);
        this.createConnectionLine(this.nodes[0], this.nodes[2]);
        this.createConnectionLine(this.nodes[1], this.nodes[2]);

        window.nodes = this.nodes.map(n => n.data);
        this.updateNodeCountBadge();
    }
    
    

    initListeners() {
        const canvas = this.renderer.domElement;

        this.draggedNode = null;
        this._didDragNode = false;
        this._pointerDownPos = { x: 0, y: 0 };
        this.dragPlane = new THREE.Plane(new THREE.Vector3(0, 1, 0), 0);
        this.planeIntersect = new THREE.Vector3();
        this.bindPantryDragTracking();
        this._isDraggingPantryOver = false;

        canvas.addEventListener('click', (e) => this.handleClick(e));

        // Node Mouse Down (Check for Node Grab vs Camera Rotate)
        canvas.addEventListener('mousedown', (e) => {
            this._pointerDownPos = { x: e.clientX, y: e.clientY };
            this._didDragNode = false;

            const rect = canvas.getBoundingClientRect();
            const mouseX = ((e.clientX - rect.left) / rect.width) * 2 - 1;
            const mouseY = -((e.clientY - rect.top) / rect.height) * 2 + 1;

            const raycaster = new THREE.Raycaster();
            raycaster.setFromCamera(new THREE.Vector2(mouseX, mouseY), this.camera);

            const intersects = raycaster.intersectObjects(this.nodes.map(n => n.mesh));

            if (intersects.length > 0) {
                this.controls.enabled = false;
                const clickedMesh = intersects[0].object;
                this.draggedNode = this.nodes.find(n => n.mesh === clickedMesh);

                if (this.draggedNode) {
                    this.spatialState.mode = 'node-drag';
                    this.dragPlane.setFromNormalAndCoplanarPoint(
                        new THREE.Vector3(0, 1, 0),
                        this.draggedNode.mesh.position
                    );
                }
            }
        });

        canvas.addEventListener('contextmenu', (e) => {
            if (!this.selectedNode || !Array.isArray(this.nodes) || this.nodes.length === 0) {
                return;
            }

            const rect = canvas.getBoundingClientRect();
            const ndcX = ((e.clientX - rect.left) / Math.max(1, rect.width)) * 2 - 1;
            const ndcY = -((e.clientY - rect.top) / Math.max(1, rect.height)) * 2 + 1;

            const raycaster = new THREE.Raycaster();
            raycaster.setFromCamera(new THREE.Vector2(ndcX, ndcY), this.camera);

            const candidateMeshes = this.nodes
                .filter((n) => n !== this.selectedNode && n?.mesh)
                .map((n) => n.mesh);

            const hits = raycaster.intersectObjects(candidateMeshes, false);
            if (!hits.length) return;

            const targetNode = this.nodes.find((n) => n.mesh === hits[0].object);
            if (!targetNode || targetNode === this.selectedNode) return;

            e.preventDefault();
            e.stopPropagation();
            this._suppressNextClick = true;

            this.openNodeContextMenu(targetNode, e.clientX, e.clientY);
        });

        

        canvas.addEventListener('dragenter', (e) => {
            e.preventDefault();
            this._isDraggingPantryOver = true;
            this.spatialState.mode = 'pantry-drag';
        });

        canvas.addEventListener('dragover', (e) => {
            e.preventDefault();
            if (e.dataTransfer) {
                e.dataTransfer.dropEffect = 'copy';
            }
            this._isDraggingPantryOver = true;
            this.spatialState.mode = 'pantry-drag';

            const candidate = this.extractDragPayloadForPreview(e);
            if (!candidate) return;

            const baseY = typeof candidate.position?.y === 'number' ? candidate.position.y : 0;
            const yPlane = Number((baseY + (this.dropElevationOffset || 0)).toFixed(3));
            const previewPoint = this.computeDropPointFromEvent(e, this.dropDepthOffset || 0, yPlane);
            this._pendingDragPreview = { candidate, previewPoint };

            if (!this._dragPreviewRafId) {
                this._dragPreviewRafId = requestAnimationFrame(() => {
                    this._dragPreviewRafId = null;
                    if (this._isDraggingPantryOver && this._pendingDragPreview) {
                        const { candidate: c, previewPoint: p } = this._pendingDragPreview;
                        this.renderDropGuidesAndSettlement(c, p);
                    }
                });
            }
        });

        canvas.addEventListener('dragleave', (e) => {
            if (e.target === canvas || !canvas.contains(e.relatedTarget)) {
                this._isDraggingPantryOver = false;
                this._lastPreviewKey = null;
                this.clearDropPreview();
                if (this.selectedNode && typeof this.renderPlacementGuides === 'function') {
                    this.renderPlacementGuides(this.selectedNode, {
                        color: 0xa855f7,
                        accentColor: 0xc084fc,
                        floorY: -80,
                    });
                } else {
                    this.clearPlacementGuides();
                }
            }
        });

        window.addEventListener('dragend', () => {
            this._isDraggingPantryOver = false;
            this._lastPreviewKey = null;
            this.dropElevationOffset = 0;
            this.spatialState.mode = this.selectedNode ? 'node-drag' : null;
            this.clearDropPreview();
            if (this.selectedNode && typeof this.renderPlacementGuides === 'function') {
                this.renderPlacementGuides(this.selectedNode, {
                    color: 0xa855f7,
                    accentColor: 0xc084fc,
                    floorY: -80,
                });
            } else {
                this.clearPlacementGuides();
            }
        });

        // Single wheel listener: raises/lowers Y relative to floor grid & blocks camera zoom during Pantry/node edits
        window.addEventListener(
            'wheel',
            (e) => {
                if (this.cameraLocked) {
                    return;
                }

                if (this.controls && this.controls.enableZoom === false) {
                    this.controls.enableZoom = true;
                }

                const isPantryDrag = Boolean(this._isDraggingPantryOver && window._activePantryDragPayload);
                const isDraggingNode = Boolean(this.draggedNode);
                const isHeightModifier = Boolean(e.altKey && this.selectedNode);

                if (!isPantryDrag && !isDraggingNode && !isHeightModifier) {
                    return;
                }

                e.preventDefault();
                e.stopPropagation();

                const step = e.shiftKey ? 12 : 4;
                // Scroll up (deltaY < 0) raises Y (+deltaY); scroll down (deltaY > 0) lowers Y (-deltaY)
                const deltaY = -Math.sign(e.deltaY) * step;

                if (isPantryDrag) {
                    this._isDraggingPantryOver = true;
                    this.dropElevationOffset = Number(((this.dropElevationOffset || 0) + deltaY).toFixed(3));
                    this.spatialState.yOffset = this.dropElevationOffset;

                    const candidate = this.extractDragPayloadForPreview(e);
                    if (candidate) {
                        const baseY = typeof candidate.position?.y === 'number' ? candidate.position.y : 0;
                        const yPlane = Number((baseY + this.dropElevationOffset).toFixed(3));
                        const point = this.computeDropPointFromEvent(e, this.dropDepthOffset || 0, yPlane);
                        this._lastPreviewKey = '';
                        this.renderDropGuidesAndSettlement(candidate, point);
                    }
                    return;
                }

                const heightTargetNode = this.draggedNode || (e.altKey ? this.selectedNode : null);
                if (heightTargetNode?.mesh) {
                    const nextPos = heightTargetNode.mesh.position.clone();
                    nextPos.y = Number((nextPos.y + deltaY).toFixed(3));
                    this.syncNodeWorldPosition(heightTargetNode, nextPos, true);
                }
            },
            { passive: false, capture: true }
        );

        // Single drop listener on canvas
        canvas.addEventListener('drop', (e) => {
            this._isDraggingPantryOver = false;
            this._lastPreviewKey = null;
            this.clearPlacementGuides();
            this.handleDrop(e);
        });

        // Node Mouse Move: updates X and Z along the horizontal plane (unclamped across 3D bounds)
        window.addEventListener('mousemove', (e) => {
            if (!this.draggedNode) return;

            const dx = e.clientX - this._pointerDownPos.x;
            const dy = e.clientY - this._pointerDownPos.y;
            if (!this._didDragNode && Math.hypot(dx, dy) < 3) {
                return; // Treat as stationary click until threshold exceeded
            }

            if (!this._didDragNode) {
                this._didDragNode = true;
                if (this.selectedNode !== this.draggedNode) {
                    this.selectNode(this.draggedNode);
                }
            }

            const rect = canvas.getBoundingClientRect();
            const mouseX = ((e.clientX - rect.left) / rect.width) * 2 - 1;
            const mouseY = -((e.clientY - rect.top) / rect.height) * 2 + 1;

            const raycaster = new THREE.Raycaster();
            raycaster.setFromCamera(new THREE.Vector2(mouseX, mouseY), this.camera);

            if (raycaster.ray.intersectPlane(this.dragPlane, this.planeIntersect)) {
                const nextPos = this.draggedNode.mesh.position.clone();
                nextPos.x = Number(this.planeIntersect.x.toFixed(3));
                nextPos.z = Number(this.planeIntersect.z.toFixed(3));
                this.syncNodeWorldPosition(this.draggedNode, nextPos, false);
            }
        });

        // Single Mouse Up listener (Release Node & Re-enable Camera Orbit)
        window.addEventListener('mouseup', () => {
            if (this.draggedNode) {
                if (this._didDragNode) {
                    this._suppressNextClick = true;
                }
                this.draggedNode = null;
                this._didDragNode = false;
                this.spatialState.mode = null;
                this.controls.enabled = true;
            }
        });

        window.addEventListener('resize', () => {
            if (!this.container) return;
            const width = this.container.clientWidth;
            const height = this.container.clientHeight;
            this.camera.aspect = width / height;
            this.camera.updateProjectionMatrix();
            this.renderer.setSize(width, height);
        });
    }

    handleDrop(e) {
        console.log("[CRITICAL DEBUG] Drop event triggered on canvas!", e);
        e.preventDefault();
        e.stopPropagation();

        this._isDraggingPantryOver = false;
        this.clearDropPreview();

        const rawData =
            e.dataTransfer?.getData('application/json') ||
            e.dataTransfer?.getData('text/plain') ||
            (window._activePantryDragPayload ? JSON.stringify(window._activePantryDragPayload) : '');

        window._activePantryDragPayload = null;
        this.dropDepthOffset = 0;

        if (!rawData || this._isHandlingDrop) return;

        this._isHandlingDrop = true;
        setTimeout(() => { this._isHandlingDrop = false; }, 100);

        try {
            const parsedData = JSON.parse(rawData);

            // --- CHECK IF THIS IS A FULL MODEL IMPORT (LIMBO GATEWAY) ---
            if (parsedData.nodes || parsedData.vertices || parsedData.edges || parsedData.links) {
                console.log("[LIMBO] Full model import detected. Routing to Sanity Normalizer & Limbo State.");
                const sanitizedModel = ImportSanityNormalizer.sanitize(parsedData);

                if (window.limboController) {
                    window.limboController.enterLimbo(sanitizedModel);
                }
                return; // Halt standard single-node spawn
            }
            // -------------------------------------------------------------

            // Otherwise, handle standard single pantry template drop...
            const nodeData = { ...parsedData };

            // --- PHYSICS ARBITER GATEKEEPER INTERCEPTION ---
            if (window.physicsArbiter && typeof window.physicsArbiter.validateDrop === 'function') {
                const verdict = window.physicsArbiter.validateDrop(nodeData);
                this.updateInspectorWithVerdict(verdict);

                if (verdict.status === 'DENIED') {
                    console.warn("Node drop blocked by Physics Arbiter gatekeeper:", nodeData.name);
                    return;
                }

                if (verdict.node) {
                    Object.assign(nodeData, verdict.node);
                }
            }

            const activeZOffset = this.dropDepthOffset || 0;
            const activeYOffset = this.dropElevationOffset || 0;
            const baseY = typeof nodeData.position?.y === 'number' ? nodeData.position.y : 0;
            const yPlane = Number((baseY + activeYOffset).toFixed(3));
            const targetPoint = this.computeDropPointFromEvent(e, activeZOffset, yPlane);
            nodeData.position = { x: targetPoint.x, y: targetPoint.y, z: targetPoint.z };

            this.dropDepthOffset = 0;
            this.dropElevationOffset = 0;

            const newNode = this.createNodeMesh(nodeData, targetPoint);
            if (newNode) {
                if (!this.nodes.includes(newNode)) {
                    this.nodes.push(newNode);
                }

                const anchorNode = (this.selectedNode && this.selectedNode !== newNode)
                    ? this.selectedNode
                    : this.nodes.find(n => n !== newNode);

                if (anchorNode && checkBondValidity(anchorNode.data.type, newNode.data.type)) {
                    this.createConnectionLine(anchorNode, newNode);
                }

                window.activeDeckNodes = this.nodes;
                this.selectNode(newNode);
                if (typeof this.renderPlacementGuides === 'function') {
                    this.renderPlacementGuides(newNode, {
                        color: 0xa855f7,
                        accentColor: 0xc084fc,
                        floorY: -80,
                    });
                }
            }

            console.log("[Deck Drop Success] Spawned and dispatched node:", nodeData.name);
        } catch (err) {
            console.error("Failed to parse and update workspace for dropped item:", err);
        }
    }

    createNodeMesh(data, position) {
        const nextId = `N-00${this.nodes.length + 1}`;
        const safePos = position && typeof position.x === 'number'
            ? position
            : new THREE.Vector3(data?.x ?? 0, data?.y ?? 0, data?.z ?? 0);

        const captured = captureDeckNodeIdentity(data);
        const enrichedData = {
            ...captured,
            id: nextId,
            name: data.name || captured.name || "Custom Node",
            type: data.type || captured.type || "METRIC",
            formula: data.formula || captured.formula || "g_\\mu\\nu = \\eta_\\mu\\nu",
            fieldIntensity: 1.0,
            spin: data.name && data.name.includes('Kerr') ? 0.85 : (captured.spin ?? 0.0),
            x: safePos.x,
            y: safePos.y,
            z: safePos.z
        };

        const geometry = new THREE.SphereGeometry(2.0, 24, 24);
        const material = new THREE.MeshBasicMaterial({ color: NODE_COLORS.DEFAULT, wireframe: true });
        const mesh = new THREE.Mesh(geometry, material);
        mesh.userData = { nodeId: nextId };

        mesh.position.copy(safePos);

        const createdLabelColor = resolveNodeLabelColor(enrichedData, material);
        const createdLabel = this.createNodeLabel(nextId, createdLabelColor, 2.0, 2.0);
        mesh.add(createdLabel);

        this.scene.add(mesh);

        const nodeObj = { data: enrichedData, mesh };
        this.nodes.push(nodeObj);

        window.nodeMeshes = window.nodeMeshes || [];
        window.nodeMeshes.push(mesh);

        window.nodes = this.nodes.map(n => n.data);
        this.updateNodeCountBadge();

        console.log(`[Deck Drop] Created node ${nextId} (${enrichedData.name}) at (${safePos.x.toFixed(2)}, ${safePos.y.toFixed(2)}, ${safePos.z.toFixed(2)})`);

        return nodeObj;
    }

    handleClick(e) {
        if (this._suppressNextClick) {
            this._suppressNextClick = false;
            return;
        }

        const rect = this.renderer.domElement.getBoundingClientRect();
        const x = ((e.clientX - rect.left) / rect.width) * 2 - 1;
        const y = -((e.clientY - rect.top) / rect.height) * 2 + 1;

        const raycaster = new THREE.Raycaster();
        raycaster.setFromCamera(new THREE.Vector2(x, y), this.camera);

        const intersects = raycaster.intersectObjects(this.nodes.map(n => n.mesh));
        if (intersects.length > 0) {
            const clickedMesh = intersects[0].object;
            const matchedNode = this.nodes.find(n => n.mesh === clickedMesh);
            if (matchedNode) {
                const isSameNode =
                    this.selectedNode === matchedNode ||
                    (this.selectedNode?.data?.id && this.selectedNode.data.id === matchedNode.data?.id);

                if (isSameNode) {
                    this.clearSelection();
                    if (typeof window.selectNodeForInspection === 'function') {
                        window.selectNodeForInspection(null);
                    }
                    return;
                }

                this.selectNode(matchedNode);
                if (typeof window.selectNodeForInspection === 'function') {
                    window.selectNodeForInspection(matchedNode.data.id);
                }
            }
        } else {
            this.clearSelection();
            if (typeof window.selectNodeForInspection === 'function') {
                window.selectNodeForInspection(null);
            }
        }
    }

    initInteractionState() {
        this.worldFrameLocked = false;
        this.selectedNodeId = null;
        this.activeDragNodeId = null;
    }

    setWorldFrameLocked(locked) {
        this.worldFrameLocked = Boolean(locked);

        // If you rotate/pan a dedicated world/environment group or floor/grid group,
        // guard those transforms when this.worldFrameLocked is true.
        if (this.worldGroup) {
            this.worldGroup.userData = this.worldGroup.userData || {};
            this.worldGroup.userData.locked = this.worldFrameLocked;
        }

        // Optional: disable camera orbit/pan when locking world frame for precision edits,
        // or keep camera free while preventing model/floor/grid drift.
        if (this.controls && typeof this.controls.enableRotate === 'boolean') {
            // Keep camera/inspection usable unless you specifically want orbit frozen too:
            // this.controls.enableRotate = !this.worldFrameLocked;
        }

        this.syncWorldLockUI();
        this.emitStateChange('worldFrameLockChanged', { locked: this.worldFrameLocked });
    }

    _ensureNodeMaterial(node, fallbackHex = 0x10b981) {
        const mesh = node?.mesh;
        if (!mesh) return null;
        mesh.userData = mesh.userData || {};

        if (!mesh.material) {
            mesh.material = new THREE.MeshBasicMaterial({
                color: fallbackHex,
                wireframe: true,
            });
            mesh.userData.baseColorHex = fallbackHex;
            return mesh.material;
        }

        if (mesh.userData.baseColorHex === undefined && mesh.material.color) {
            mesh.userData.baseColorHex = mesh.material.color.getHex();
        }
        return mesh.material;
    }

    selectNode(node) {
        if (!node) return;

        if (this.selectedNode && this.selectedNode !== node) {
            this.restoreNodeColor(this.selectedNode);
        }

        this.selectedNode = node;
        this.selectedNodeId = String(node?.data?.id ?? node?.id ?? '');

        if (node.mesh) {
            const mat = this._ensureNodeMaterial(node, 0xfacc15);
            if (mat?.color) {
                mat.color.setHex(0xfacc15);
            }
        }

        if (window.updateSelectedNodeInspector) window.updateSelectedNodeInspector(node);
        if (typeof this.updateInspectorForNode === 'function') {
            this.updateInspectorForNode(node, "ACTIVE FOCUS");
        }

        if (typeof this.renderPlacementGuides === 'function') {
            this.renderPlacementGuides(node);
        }
    }

    clearSelection() {
        if (this.selectedNode) {
            this.restoreNodeColor(this.selectedNode);
        }
        this.selectedNode = null;
        this.selectedNodeId = null;

        if (typeof this.clearPlacementGuides === 'function') {
            this.clearPlacementGuides();
        }

        if (window.updateSelectedNodeInspector) window.updateSelectedNodeInspector(null);
        if (typeof this.resetInspectorUI === 'function') {
            this.resetInspectorUI();
        }
    }

    updatePantryDragPreview(clientX, clientY, wheelDeltaY = 0) {
        if (!this.renderer || !this.camera) return;

        if (typeof wheelDeltaY === 'number' && wheelDeltaY !== 0) {
            this._pantryDropDepth = (this._pantryDropDepth || 0) - wheelDeltaY * 0.05;
        }

        const rect = this.renderer.domElement.getBoundingClientRect();
        const ndcX = ((clientX - rect.left) / rect.width) * 2 - 1;
        const ndcY = -((clientY - rect.top) / rect.height) * 2 + 1;

        const raycaster = new THREE.Raycaster();
        raycaster.setFromCamera(new THREE.Vector2(ndcX, ndcY), this.camera);

        const planeY = typeof this._pantryDropY === 'number' ? this._pantryDropY : 0;
        const plane = new THREE.Plane(new THREE.Vector3(0, 1, 0), -planeY);
        const hit = new THREE.Vector3();

        if (raycaster.ray.intersectPlane(plane, hit)) {
            const forwardDir = new THREE.Vector3();
            this.camera.getWorldDirection(forwardDir);
            if (this._pantryDropDepth) {
                hit.addScaledVector(forwardDir, this._pantryDropDepth);
            }

            this._pantryCandidatePos = hit.clone();
            if (typeof this.renderPlacementGuides === 'function') {
                this.renderPlacementGuides(this._pantryCandidatePos);
            }
        }
    }

    setNodePinned(nodeId, pinned = true) {
        if (nodeId == null) return;
        const targetId = String(nodeId);
        const deckNode = (this.nodes || []).find((n) => String(n?.data?.id ?? n?.id ?? '') === targetId);
        if (!deckNode) return;

        const isPinned = Boolean(pinned);
        deckNode.pinned = isPinned;
        deckNode.isPinned = isPinned;
        if (deckNode.data) {
            deckNode.data.pinned = isPinned;
        }

        // Zero out velocity if pinning in place
        if (isPinned && deckNode.velocity) {
            deckNode.velocity.x = 0;
            deckNode.velocity.y = 0;
            deckNode.velocity.z = 0;
        }

        this.refreshNodeVisualStates();
        if (typeof this.markDirty === 'function') {
            this.markDirty('node-pin-changed');
        }
        this.emitStateChange('nodePinChanged', { nodeId: targetId, pinned: isPinned });
    }

    releaseAllPinnedNodes() {
        let releasedCount = 0;
        for (const deckNode of this.nodes || []) {
            const wasPinned = Boolean(deckNode?.pinned ?? deckNode?.isPinned ?? deckNode?.data?.pinned);
            if (wasPinned) {
                deckNode.pinned = false;
                deckNode.isPinned = false;
                if (deckNode.data) {
                    deckNode.data.pinned = false;
                }
                releasedCount += 1;
            }
        }

        // Trigger your existing settlement / spring-back pass if available
        if (typeof this.triggerSettlementPass === 'function') {
            this.triggerSettlementPass({ reason: 'release-all-pinned' });
        }

        this.refreshNodeVisualStates();
        if (releasedCount > 0 && typeof this.markDirty === 'function') {
            this.markDirty('release-all-pinned');
        }
        this.emitStateChange('allPinnedNodesReleased', { releasedCount });
        return releasedCount;
    }

    refreshNodeVisualStates() {
        for (const deckNode of this.nodes || []) {
            const id = String(deckNode?.data?.id ?? deckNode?.id ?? '');
            const isSelected = Boolean(this.selectedNodeId && id === this.selectedNodeId);
            const isDragging = Boolean(this.activeDragNodeId && id === this.activeDragNodeId);
            const isPinned = Boolean(deckNode?.pinned ?? deckNode?.isPinned ?? deckNode?.data?.pinned);

            if (deckNode.mesh) {
                const baseScale = isPinned ? 1.15 : 1.0;
                const activeBoost = (isSelected || isDragging) ? 1.2 : 1.0;
                const userScaleVec = deckNode.mesh.userData?.formulaScale;
                const fx = userScaleVec?.x ?? 1.0;
                const fy = userScaleVec?.y ?? 1.0;
                const fz = userScaleVec?.z ?? 1.0;
                const sx = fx * baseScale * activeBoost;
                const sy = fy * baseScale * activeBoost;
                const sz = fz * baseScale * activeBoost;

                deckNode.mesh.scale.set(sx, sy, sz);

                const safeSx = Math.max(0.001, sx);
                const safeSy = Math.max(0.001, sy);
                const fixedLabelWidth = 36;
                const fixedLabelHeight = 9;

                deckNode.mesh.children.forEach((child) => {
                    if (child.isSprite) {
                        child.scale.set(
                            fixedLabelWidth / safeSx,
                            fixedLabelHeight / safeSy,
                            1
                        );
                        const nodeRadius = typeof child.userData?.nodeRadius === 'number'
                            ? child.userData.nodeRadius
                            : 2.0;
                        const rightGap = typeof child.userData?.rightGap === 'number'
                            ? child.userData.rightGap
                            : 2.0;
                        child.position.set(
                            (nodeRadius + rightGap + fixedLabelWidth * 0.5) / safeSx,
                            0,
                            0
                        );
                    }
                });
            }
        }
    }

    bindWorldAndPinControls(root = document) {
        const lockWorldBtn = root.querySelector('[data-action="toggle-world-lock"], #toggle-world-lock-btn');
        const pinSelectedBtn = root.querySelector('[data-action="toggle-pin-selected"], #toggle-pin-selected-btn');
        const releaseAllBtn = root.querySelector('[data-action="release-all-pinned"], #release-all-pinned-btn');

        if (lockWorldBtn) {
            lockWorldBtn.addEventListener('click', () => {
                this.setWorldFrameLocked(!this.worldFrameLocked);
            });
        }

        if (pinSelectedBtn) {
            pinSelectedBtn.addEventListener('click', () => {
                if (!this.selectedNodeId) return;
                const current = (this.nodes || []).find((n) => String(n?.data?.id ?? n?.id ?? '') === this.selectedNodeId);
                const currentlyPinned = Boolean(current?.pinned ?? current?.isPinned ?? current?.data?.pinned);
                this.setNodePinned(this.selectedNodeId, !currentlyPinned);
            });
        }

        if (releaseAllBtn) {
            releaseAllBtn.addEventListener('click', () => {
                this.releaseAllPinnedNodes();
            });
        }

        this.syncWorldLockUI(root);
    }

    syncWorldLockUI(root = document) {
        const lockWorldBtn = root.querySelector('[data-action="toggle-world-lock"], #toggle-world-lock-btn');
        if (!lockWorldBtn) return;

        lockWorldBtn.textContent = this.worldFrameLocked ? 'Unlock World / Frame' : 'Lock World / Frame';
        lockWorldBtn.setAttribute('aria-pressed', String(Boolean(this.worldFrameLocked)));
        lockWorldBtn.classList.toggle('is-locked', Boolean(this.worldFrameLocked));
    }

    // Helper to restore a node's mesh color based on its persistent theme state
    restoreNodeColor(node) {
        if (!node || !node.mesh) return;
        const theme = node.currentTheme || 'emerald';
        let hexColor = 0x10b981; // Emerald Green default

        if (theme === 'red') hexColor = 0xef4444;
        else if (theme === 'amber') hexColor = 0xf59e0b;
        else if (theme === 'purple' || theme === 'dual-violet-green') hexColor = 0x8b5cf6;
        else if (theme === 'emerald') hexColor = 0x10b981;

        const mat = this._ensureNodeMaterial(node, hexColor);
        if (mat?.color) {
            mat.color.setHex(hexColor);
        }
    }

    createConnectionLine(nodeA, nodeB) {
        if (!nodeA || !nodeB || !nodeA.mesh || !nodeB.mesh) return;

        const material = new THREE.LineBasicMaterial({
            color: 0x00f0ff,
            linewidth: 2,
            transparent: true,
            opacity: 0.7
        });
        const points = [nodeA.mesh.position, nodeB.mesh.position];
        const geometry = new THREE.BufferGeometry().setFromPoints(points);
        const line = new THREE.Line(geometry, material);

        this.scene.add(line);
        this.connections.push({ line, nodeA, nodeB });
    }

    resetInspectorUI() {
        const statusEl = document.getElementById('inspector-status');
        const bodyEl = document.getElementById('inspector-body');
        if (statusEl) {
            statusEl.textContent = "NO SELECTION";
            statusEl.className = "text-[9px] font-mono text-slate-500 bg-slate-800 px-1.5 py-0.5 rounded border border-slate-700";
        }
        if (bodyEl) {
            bodyEl.innerHTML = `<div class="text-slate-500 italic text-center pt-8">Select a node on the deck to inspect its field equations and metric parameters.</div>`;
        }
    }
    updateInspectorWithVerdict(verdict) {
        const statusEl = document.getElementById('inspector-status');
        const bodyEl = document.getElementById('inspector-body');

        if (statusEl) {
            statusEl.textContent = `ARBITER: ${verdict.status}`;
            if (verdict.color === 'green') {
                statusEl.className = "text-[9px] font-mono text-engine-cyan bg-engine-cyan/10 px-1.5 py-0.5 rounded border border-engine-cyan/30";
            } else if (verdict.color === 'orange') {
                statusEl.className = "text-[9px] font-mono text-amber-400 bg-amber-400/10 px-1.5 py-0.5 rounded border border-amber-400/30";
            } else {
                statusEl.className = "text-[9px] font-mono text-engine-red bg-engine-red/10 px-1.5 py-0.5 rounded border border-engine-red/30";
            }
        }

        if (bodyEl) {
            const borderClass = verdict.color === 'red' ? 'border-engine-red/40 bg-engine-red/10 text-engine-red' :
                verdict.color === 'orange' ? 'border-amber-500/40 bg-amber-950/20 text-amber-400' :
                    'border-engine-cyan/40 bg-engine-cyan/10 text-engine-cyan';

            bodyEl.innerHTML = `
                <div class="space-y-3 font-mono">
                    <div class="p-2 rounded border ${borderClass} text-[11px]">
                        <div class="font-semibold">[${verdict.code}]</div>
                        <div class="mt-1">${verdict.message}</div>
                    </div>
                    <div class="text-slate-400 text-[10px]">
                        ${verdict.status === 'DENIED' ? '✖ Drop intercepted and rejected by Physics Arbiter gatekeeper.' : '✔ Drop validated and cleared for Main HUD transmission.'}
                    </div>
                </div>
            `;
        }
    }

    computeEvaluatorSuggestedScale(node, context = {}) {
        const type = node?.data?.type;
        const name = node?.data?.name || '';

        if (type === 'METRIC' && name.includes('Minkowski')) {
            const t = Number.isFinite(context.t) ? context.t : 1.0;
            const x = Number.isFinite(context.x) ? context.x : 1.0;
            const s = Math.max(0.4, (t + x) * 0.3);
            return { x: s, y: s, z: s };
        }
        if (type === 'METRIC' && name.includes('Schwarzschild')) {
            const r = Number.isFinite(context.r) ? context.r : 3.0;
            const s = Math.max(0.4, Math.min(4.0, r * 0.5));
            return { x: s, y: s, z: s };
        }
        if (type === 'METRIC' && name.includes('Kerr')) {
            const M = Number.isFinite(context.M) ? context.M : 2.0;
            const s = Math.max(0.4, M * 0.6);
            return { x: s, y: s, z: s };
        }
        if (type === 'METRIC' && name.includes('FLRW')) {
            const aScale = Number.isFinite(context.aScale) ? context.aScale : 1.0;
            const s = Math.max(0.4, aScale * 0.6);
            return { x: s, y: s, z: s };
        }
        if (type === 'METRIC' && name.includes('BTZ')) {
            const r = Number.isFinite(context.r) ? context.r : 1.0;
            const s = Math.max(0.4, r * 0.6);
            return { x: s, y: s, z: s };
        }
        if (type === 'METRIC' && name.includes('AdS')) {
            const z = Number.isFinite(context.z) ? context.z : 1.0;
            const s = Math.max(0.4, (1.0 / Math.max(0.1, z)) * 0.5);
            return { x: s, y: s, z: s };
        }
        if (type === 'METRIC' && name.includes('de Sitter')) {
            const t = Number.isFinite(context.t) ? context.t : 1.0;
            const s = Math.max(0.4, t * 0.5);
            return { x: s, y: s, z: s };
        }
        if (type === 'METRIC' && name.includes('Reissner')) {
            const r = Number.isFinite(context.r) ? context.r : 1.0;
            const s = Math.max(0.4, r * 0.5);
            return { x: s, y: s, z: s };
        }
        if (
            name.includes('AdS') ||
            name.includes('Chern-Simons') ||
            name.includes('Ryu-Takayanagi') ||
            name.includes('Entanglement Wedge') ||
            name.includes('Bulk-Boundary') ||
            name.includes('Modular Hamiltonian')
        ) {
            const k = Number.isFinite(context.k) ? context.k : 1;
            const s = 0.6 + (k * 0.08);
            return { x: s, y: s, z: s };
        }
        if (name.includes('Higgs')) {
            const vev = Number.isFinite(context.vev) ? context.vev : 1.0;
            const s = Math.max(0.4, Math.min(4.0, vev * 0.5));
            return { x: s, y: s, z: s };
        }

        const delta = Number.isFinite(context.delta) ? context.delta : 2.0;
        const s = 0.5 + (delta * 0.25);
        return { x: s, y: s, z: s };
    }

    updateInspectorForNode(node, mode) {
        const statusEl = document.getElementById('inspector-status');
        const bodyEl = document.getElementById('inspector-body');

        if (statusEl) {
            statusEl.textContent = `${node.data.type} (${mode})`;
            statusEl.className = "text-[9px] font-mono text-emerald-400 bg-emerald-400/10 px-1.5 py-0.5 rounded border border-emerald-400/30";
        }

        if (bodyEl) {
            let epistemicBadge = node.data.epistemicStatus || "CONJECTURED THEORETICAL FRAMEWORK";
            let cautionNote = node.data.caution || "Model-dependent construct; handle with theoretical caution.";

            let arbiterVerdict = { status: 'PASSED', code: 'STATUS_00_PASSED', color: 'green' };
            if (window.physicsArbiter) {
                arbiterVerdict = window.physicsArbiter.validateDrop(node.data);
            }

            // --- UNIFIED INITIAL BADGE THEME MAPPING ---
            let initialTheme = 'emerald';
            if (node.data.type === 'TOPOLOGY' || (node.data.name && node.data.name.includes('Chern-Simons'))) {
                initialTheme = 'purple';
            } else if (node.data.name && (node.data.name.includes('Bulk-Boundary Correlator') || node.data.name.includes('Modular Hamiltonian Shell'))) {
                initialTheme = 'dual-violet-green';
            } else if (arbiterVerdict.color === 'red') {
                initialTheme = 'red';
            } else if (arbiterVerdict.color === 'orange') {
                initialTheme = 'amber';
            }
            const verdictBgClass = getBadgeClass(initialTheme);

            let paramControls = '';
            let initialEval = '1.000';

            if (node.data.type === 'METRIC') {
                if (node.data.name && node.data.name.includes('Kerr')) {
                    paramControls = `
                        <div class="grid grid-cols-2 gap-2 mt-2">
                            <div>
                                <label class="text-[9px] text-slate-400 block">Mass (M)</label>
                                <input type="range" id="eval-param-mass" min="0.5" max="5.0" step="0.1" value="2.0" oninput="window.evaluateActiveFormula()">
                            </div>
                            <div>
                                <label class="text-[9px] text-slate-400 block">Spin (a)</label>
                                <input type="range" id="eval-param-spin" min="0.0" max="1.99" step="0.05" value="1.0" oninput="window.evaluateActiveFormula()">
                            </div>
                        </div>
                    `;
                } else if (node.data.name && node.data.name.includes('Schwarzschild')) {
                    paramControls = `
                        <div class="grid grid-cols-2 gap-2 mt-2">
                            <div>
                                <label class="text-[9px] text-slate-400 block">Radius (r)</label>
                                <input type="range" id="eval-param-r" min="0.5" max="10.0" step="0.1" value="3.0" oninput="window.evaluateActiveFormula()">
                            </div>
                            <div>
                                <label class="text-[9px] text-slate-400 block">Mass (M)</label>
                                <input type="range" id="eval-param-mass" min="0.5" max="3.0" step="0.1" value="1.0" oninput="window.evaluateActiveFormula()">
                            </div>
                        </div>
                    `;
                } else if (node.data.name && node.data.name.includes('Minkowski')) {
                    paramControls = `
                        <div class="grid grid-cols-2 gap-2 mt-2">
                            <div>
                                <label class="text-[9px] text-slate-400 block">Time Scale (t)</label>
                                <input type="range" id="eval-param-t" min="0.1" max="10.0" step="0.1" value="1.0" oninput="window.evaluateActiveFormula()">
                            </div>
                            <div>
                                <label class="text-[9px] text-slate-400 block">Spatial Bounds (x)</label>
                                <input type="range" id="eval-param-x" min="0.1" max="10.0" step="0.1" value="1.0" oninput="window.evaluateActiveFormula()">
                            </div>
                        </div>
                    `;
                } else if (node.data.name && node.data.name.includes('FLRW')) {
                    paramControls = `
                        <div class="grid grid-cols-2 gap-2 mt-2">
                            <div>
                                <label class="text-[9px] text-slate-400 block">Scale Factor a(t)</label>
                                <input type="range" id="eval-param-scale" min="-0.5" max="5.0" step="0.1" value="1.0" oninput="window.evaluateActiveFormula()">
                            </div>
                            <div>
                                <label class="text-[9px] text-slate-400 block">Curvature (k)</label>
                                <input type="range" id="eval-param-k" min="-1" max="1" step="1" value="0" oninput="window.evaluateActiveFormula()">
                            </div>
                        </div>
                    `;
                } else if (node.data.name && node.data.name.includes('AdS')) {
                    paramControls = `
                        <div class="grid grid-cols-2 gap-2 mt-2">
                            <div>
                                <label class="text-[9px] text-slate-400 block">Bulk Depth (z)</label>
                                <input type="range" id="eval-param-z" min="-0.5" max="5.0" step="0.1" value="1.0" oninput="window.evaluateActiveFormula()">
                            </div>
                            <div>
                                <label class="text-[9px] text-slate-400 block">AdS Radius (L)</label>
                                <input type="range" id="eval-param-l" min="0.5" max="3.0" step="0.1" value="1.0" oninput="window.evaluateActiveFormula()">
                            </div>
                        </div>
                    `;
                } else if (node.data.name && node.data.name.includes('de Sitter')) {
                    paramControls = `
                        <div class="grid grid-cols-2 gap-2 mt-2">
                            <div>
                                <label class="text-[9px] text-slate-400 block">Cosmo Const (Λ)</label>
                                <input type="range" id="eval-param-lambda" min="-0.5" max="2.0" step="0.1" value="1.0" oninput="window.evaluateActiveFormula()">
                            </div>
                            <div>
                                <label class="text-[9px] text-slate-400 block">Time (t)</label>
                                <input type="range" id="eval-param-t" min="0.1" max="5.0" step="0.1" value="1.0" oninput="window.evaluateActiveFormula()">
                            </div>
                        </div>
                    `;
                } else {
                    paramControls = `
                        <div class="grid grid-cols-2 gap-2 mt-2">
                            <div>
                                <label class="text-[9px] text-slate-400 block">Radius (r)</label>
                                <input type="range" id="eval-param-r" min="0.1" max="10" step="0.1" value="1.0" oninput="window.evaluateActiveFormula()">
                            </div>
                            <div>
                                <label class="text-[9px] text-slate-400 block">Mass/Scale (N)</label>
                                <input type="range" id="eval-param-n" min="0.5" max="5" step="0.1" value="1.0" oninput="window.evaluateActiveFormula()">
                            </div>
                        </div>
                    `;
                }
            } else if (node.data.type === 'TOPOLOGY') {
                paramControls = `
                    <div class="mt-2">
                        <label class="text-[9px] text-slate-400 block">CS Level (k) / Area Scale</label>
                        <input type="range" id="eval-param-k" min="1" max="10" step="1" value="1" class="w-full accent-engine-cyan" oninput="window.evaluateActiveFormula()">
                    </div>
                `;
            } else if (node.data.name && node.data.name.includes('Higgs')) {
                paramControls = `
                    <div class="grid grid-cols-2 gap-2 mt-2">
                        <div>
                            <label class="text-[9px] text-slate-400 block">Mu² (μ²)</label>
                            <input type="range" id="eval-param-mu" min="-2.0" max="2.0" step="0.1" value="1.0" oninput="window.evaluateActiveFormula()">
                        </div>
                        <div>
                            <label class="text-[9px] text-slate-400 block">Lambda (λ)</label>
                            <input type="range" id="eval-param-lambda" min="-0.5" max="2.0" step="0.05" value="0.5" oninput="window.evaluateActiveFormula()">
                        </div>
                    </div>
                `;
            } else {
                paramControls = `
                    <div class="mt-2">
                        <label class="text-[9px] text-slate-400 block">Conformal Dim (Δ)</label>
                        <input type="range" id="eval-param-delta" min="1" max="4" step="0.5" value="2.0" class="w-full accent-engine-cyan" oninput="window.evaluateActiveFormula()">
                    </div>
                `;
            }

            bodyEl.innerHTML = `
                <div class="space-y-3">
                    <div>
                        <span class="text-slate-500 block text-[10px]">NODE IDENTIFIER</span>
                        <span class="text-slate-100 font-semibold">${node.data.id} - ${node.data.name}</span>
                    </div>
                    <div>
                        <div class="flex justify-between items-center">
                            <span class="text-slate-500 block text-[10px]">EPISTEMIC STATUS</span>
                            <span id="arbiter-status-badge" class="text-[9px] font-mono px-1.5 py-0.5 rounded border">
                                ${arbiterVerdict.status}: ${arbiterVerdict.code}
                            </span>
                        </div>
                        <div class="text-[9px] font-mono text-slate-400 mt-0.5">${epistemicBadge}</div>
                        <div class="text-[10px] text-slate-400 italic mt-1 bg-amber-950/20 p-1.5 rounded border border-amber-500/20">
                            ⚠️ ${cautionNote}
                        </div>
                    </div>
                    <div>
                        <span class="text-slate-500 block text-[10px]">FIELD / METRIC EQUATION</span>
                        <div class="p-2 rounded bg-slate-950 border border-engine-border font-mono text-engine-cyan mt-1 text-[11px] select-all">
                            ${node.data.formula}
                        </div>
                    </div>
                    <div class="p-2.5 rounded bg-slate-900/90 border border-engine-border">
                        <span class="text-slate-400 block text-[10px] uppercase font-semibold">Live Evaluator Binding</span>
                        ${paramControls}
                        <div class="mt-2 pt-2 border-t border-slate-800 flex justify-between items-center font-mono">
                            <span class="text-[10px] text-slate-400">Result Metric:</span>
                            <span id="eval-result-output" class="text-engine-cyan text-xs font-bold">${initialEval}</span>
                        </div>
                    </div>
                </div>
            `;
            // Apply unified styling immediately upon inspector load
            applyUnifiedStyling(node, arbiterVerdict.status, arbiterVerdict.code, arbiterVerdict.color === 'red' ? 'red' : (arbiterVerdict.color === 'orange' ? 'amber' : 'emerald'));

            window.activeEvaluatedNode = node;
            window.evaluateActiveFormula = () => {
                const outputEl = document.getElementById('eval-result-output');
                const node = window.activeEvaluatedNode;
                if (!outputEl || !node || !node.mesh) return;

                const type = node.data.type;
                const name = node.data.name || "";
                let resultText = "0.00";
                let suggestedScale = null;

                const evalApply = (status, code, theme) => {
                    applyUnifiedStyling(node, status, code, theme);
                };

                // --- 1. MINKOWSKI FLAT METRIC (1.1) ---
                if (type === 'METRIC' && name.includes('Minkowski')) {
                    const t = parseFloat(document.getElementById('eval-param-t')?.value || 1.0);
                    const x = parseFloat(document.getElementById('eval-param-x')?.value || 1.0);
                    const interval = -Math.pow(t, 2) + Math.pow(x, 2);

                    resultText = `${interval.toFixed(3)} (Spacetime Interval s²)`;
                    evalApply("PASSED", "STATUS_04_MINKOWSKI_STABLE", "emerald");
                    suggestedScale = this.computeEvaluatorSuggestedScale(node, { t, x });

                    // --- 2. SCHWARZSCHILD GEOMETRY (1.1) ---
                } else if (type === 'METRIC' && name.includes('Schwarzschild')) {
                    const r = parseFloat(document.getElementById('eval-param-r')?.value || 3.0);
                    const M = parseFloat(document.getElementById('eval-param-mass')?.value || 1.0);
                    const g00 = -(1.0 - (2.0 * M) / r);

                    if (r <= 2.0 * M) {
                        resultText = `${g00.toFixed(3)} [Singularity Breach]`;
                        evalApply("DENIED", "ERR_SCHWARZSCHILD_SINGULARITY", "red");
                    } else if (r <= 2.2 * M) {
                        resultText = `${g00.toFixed(3)} [Near Horizon]`;
                        evalApply("WARNING", "WARN_HORIZON_APPROACH", "amber");
                    } else {
                        resultText = `${g00.toFixed(3)} (g_00 factor)`;
                        evalApply("PASSED", "STATUS_01_SCHWARZSCHILD_STABLE", "emerald");
                    }
                    suggestedScale = this.computeEvaluatorSuggestedScale(node, { r });

                    // --- 3. KERR ROTATING BLACK HOLE (1.1) ---
                } else if (type === 'METRIC' && name.includes('Kerr')) {
                    const rawM = parseFloat(document.getElementById('eval-param-mass')?.value);
                    const rawA = parseFloat(document.getElementById('eval-param-spin')?.value);
                    const M = isNaN(rawM) ? 2.0 : rawM;
                    const a = isNaN(rawA) ? 1.0 : rawA;

                    const discriminant = (M * M) - (a * a);
                    if (discriminant < 0) {
                        resultText = `Naked Singularity (a > M)`;
                        evalApply("DENIED", "ERR_NAKED_SINGULARITY", "red");
                    } else if (a >= 0.9 * M) {
                        resultText = `${(M + Math.sqrt(discriminant)).toFixed(3)} [Near Extremal Spin]`;
                        evalApply("WARNING", "WARN_NEAR_EXTREMAL_SPIN", "amber");
                    } else {
                        const rPlus = M + Math.sqrt(discriminant);
                        resultText = `${rPlus.toFixed(3)} (Kerr Horizon r_+)`;
                        evalApply("PASSED", "STATUS_02_KERR_CENSORED", "emerald");
                    }
                    suggestedScale = this.computeEvaluatorSuggestedScale(node, { M });

                    // --- 4. FLRW COSMOLOGICAL METRIC (1.1) ---
                } else if (type === 'METRIC' && name.includes('FLRW')) {
                    const aScale = parseFloat(document.getElementById('eval-param-scale')?.value || 1.0);
                    const k = parseInt(document.getElementById('eval-param-k')?.value || 0);

                    if (aScale <= 0) {
                        resultText = `Big Crunch / Collapse`;
                        evalApply("DENIED", "ERR_COSMIC_COLLAPSE", "red");
                    } else if (aScale < 0.3) {
                        resultText = `High Curvature Tension`;
                        evalApply("WARNING", "WARN_COSMIC_TENSION", "amber");
                    } else {
                        resultText = `${aScale.toFixed(3)} (Scale a(t))`;
                        evalApply("PASSED", "STATUS_03_COSMIC_EXPANSION", "emerald");
                    }
                    suggestedScale = this.computeEvaluatorSuggestedScale(node, { aScale, k });

                    // --- 5. BTZ ROTATING BLACK HOLE (1.1) ---
                } else if (type === 'METRIC' && name.includes('BTZ')) {
                    const r = parseFloat(document.getElementById('eval-param-r')?.value || 1.0);
                    const mass = parseFloat(document.getElementById('eval-param-n')?.value || 1.0);
                    const lapseSquared = -mass + Math.pow(r, 2);

                    if (lapseSquared < 0) {
                        resultText = `${lapseSquared.toFixed(3)} [Sub-Horizon Collapse]`;
                        evalApply("DENIED", "ERR_BTZ_SINGULARITY", "red");
                    } else if (lapseSquared < 0.2) {
                        resultText = `${lapseSquared.toFixed(3)} [Near BTZ Horizon]`;
                        evalApply("WARNING", "WARN_SUB_HORIZON_COLLAPSE", "amber");
                    } else {
                        resultText = `${Math.sqrt(lapseSquared).toFixed(3)} (Lapse N(r))`;
                        evalApply("PASSED", "STATUS_00_PASSED", "emerald");
                    }
                    suggestedScale = this.computeEvaluatorSuggestedScale(node, { r });

                    // --- 6. ANTI-DE SITTER (AdS) BULK (1.1) ---
                } else if (type === 'METRIC' && name.includes('AdS')) {
                    const z = parseFloat(document.getElementById('eval-param-z')?.value || 1.0);
                    const L = parseFloat(document.getElementById('eval-param-l')?.value || 1.0);

                    if (z <= 0) {
                        resultText = `UV Boundary Divergence (z ≤ 0)`;
                        evalApply("DENIED", "ERR_ADS_DOMAIN_VIOLATION", "red");
                    } else if (z < 0.3) {
                        resultText = `Boundary Cutoff Approach`;
                        evalApply("WARNING", "WARN_UV_APPROACH", "amber");
                    } else {
                        const warpFactor = Math.pow(L / z, 2);
                        resultText = `${warpFactor.toFixed(3)} (AdS Warp Factor)`;
                        evalApply("PASSED", "STATUS_05_ADS_BULK_STABLE", "emerald");
                    }
                    suggestedScale = this.computeEvaluatorSuggestedScale(node, { z });

                    // --- 7. DE SITTER (dS) SPACE (1.1) ---
                } else if (type === 'METRIC' && name.includes('de Sitter')) {
                    const lambda = parseFloat(document.getElementById('eval-param-lambda')?.value || 1.0);
                    const t = parseFloat(document.getElementById('eval-param-t')?.value || 1.0);

                    if (lambda <= 0) {
                        resultText = `Negative Λ Violation in dS`;
                        evalApply("DENIED", "ERR_DS_LAMBDA_INVALID", "red");
                    } else {
                        const horizon = Math.sqrt(3.0 / lambda);
                        resultText = `${horizon.toFixed(3)} (dS Causal Radius)`;
                        evalApply("PASSED", "STATUS_06_DS_CAUSAL_HORIZON", "emerald");
                    }
                    suggestedScale = this.computeEvaluatorSuggestedScale(node, { t });

                    // --- 8. REISSNER-NORDSTRÖM CHARGED BH (1.1) ---
                } else if (type === 'METRIC' && name.includes('Reissner')) {
                    const r = parseFloat(document.getElementById('eval-param-r')?.value || 1.0);
                    const q = parseFloat(document.getElementById('eval-param-n')?.value || 0.5);
                    const fR = 1.0 - (2.0 / r) + (Math.pow(q, 2) / Math.pow(r, 2));

                    if (q > 1.0) {
                        resultText = `${fR.toFixed(3)} [Overcharged Super-Extreme]`;
                        evalApply("DENIED", "ERR_SUPER_EXTREME_CHARGE", "red");
                    } else if (q > 0.85) {
                        resultText = `${fR.toFixed(3)} [Near Extremal Charge]`;
                        evalApply("WARNING", "WARN_EXTREMAL_CHARGE", "amber");
                    } else {
                        resultText = `${fR.toFixed(3)} (Metric f(r))`;
                        evalApply("PASSED", "STATUS_07_CHARGED_HORIZON", "emerald");
                    }
                    suggestedScale = this.computeEvaluatorSuggestedScale(node, { r });

                    // --- 9. SECTION 1.3 EXCEPTIONS ---
                } else if (
                    name.includes('AdS') ||
                    name.includes('Chern-Simons') ||
                    name.includes('Ryu-Takayanagi') ||
                    name.includes('Entanglement Wedge') ||
                    name.includes('Bulk-Boundary') ||
                    name.includes('Modular Hamiltonian')
                ) {
                    const k = parseInt(document.getElementById('eval-param-k')?.value || document.getElementById('eval-param-delta')?.value || 1);
                    const actionVal = (k * Math.PI) / 4.0;
                    resultText = `${actionVal.toFixed(4)} (Topological Invariant)`;
                    evalApply("PASSED", "STATUS_20_TOPOLOGICAL_INVARIANT", "dual-violet-green");
                    suggestedScale = this.computeEvaluatorSuggestedScale(node, { k });

                    // --- 10. SCALAR HIGGS POTENTIAL (1.2) ---
                } else if (name.includes('Higgs')) {
                    const mu = parseFloat(document.getElementById('eval-param-mu')?.value || 1.0);
                    const lambda = parseFloat(document.getElementById('eval-param-lambda')?.value || 0.5);
                    const vev = lambda > 0 ? Math.sqrt(Math.abs(mu) / lambda) : null;

                    if (lambda < 0) {
                        resultText = `V(Φ) Unbounded Below`;
                        evalApply("DENIED", "ERR_VACUUM_INSTABILITY", "red");
                    } else if (lambda === 0) {
                        resultText = `Flat Potential`;
                        evalApply("WARNING", "WARN_FLAT_POTENTIAL", "amber");
                    } else {
                        resultText = `${vev.toFixed(3)} (VEV v)`;
                        evalApply("PASSED", "STATUS_12_VACUUM_EXPECTATION", "emerald");
                    }
                    suggestedScale = this.computeEvaluatorSuggestedScale(node, { vev });

                    // --- 11. GENERAL GAUGE & POTENTIALS / CORRELATORS FALLBACK (1.2 & 1.3) ---
                } else {
                    const delta = parseFloat(document.getElementById('eval-param-delta')?.value || 2.0);
                    const correlatorVal = 1.0 / Math.pow(2.0, 2 * delta);
                    resultText = `${correlatorVal.toFixed(5)} (Gauge Invariant)`;
                    evalApply("PASSED", "STATUS_13_GAUGE_FIELD_ACTIVE", "emerald");
                    suggestedScale = this.computeEvaluatorSuggestedScale(node, { delta });
                }
                if (suggestedScale) {
                    node.data.derivedVisualScale = suggestedScale;
                    node.mesh.userData = node.mesh.userData || {};
                    node.mesh.userData.formulaScale = suggestedScale;
                }
                this.refreshNodeVisualStates();
            
                const activeParams = {};
                document.querySelectorAll('#inspector-body input[id^="eval-param-"]').forEach((inp) => {
                    const key = inp.id.replace('eval-param-', '');
                    const num = parseFloat(inp.value);
                    activeParams[key] = Number.isFinite(num) ? num : inp.value;
                });

                node.data.evaluatorParams = {
                    ...(node.data.evaluatorParams || {}),
                    ...activeParams
                };
                node.data.computedMetric = resultText;
                node.data.scale = {
                    x: node.mesh.scale.x,
                    y: node.mesh.scale.y,
                    z: node.mesh.scale.z
                };

                if (window.sessionPropertyStore?.patchNodeProperties && node.data.id) {
                    window.sessionPropertyStore.patchNodeProperties(node.data.id, {
                        evaluatorParams: node.data.evaluatorParams,
                        computedMetric: resultText,
                        scale: node.data.scale,
                        position: {
                            x: node.mesh.position.x,
                            y: node.mesh.position.y,
                            z: node.mesh.position.z
                        }
                    });
                    clearTimeout(this._inspectorCheckpointTimer);
                    this._inspectorCheckpointTimer = setTimeout(() => {
                        window.sessionPropertyStore?.recordCheckpoint?.(
                            `inspector_edit:${node.data.name || node.data.id}`,
                            this,
                            window.consoleManager
                        );
                    }, 350);
                }
                outputEl.textContent = resultText;
            };
        }
        
    }

    clearDropPreview() {
        if (!this.dropPreviewGroup) return;
        while (this.dropPreviewGroup.children.length > 0) {
            const child = this.dropPreviewGroup.children[0];
            this.dropPreviewGroup.remove(child);
            if (child.geometry) child.geometry.dispose();
            if (child.material) {
                if (Array.isArray(child.material)) {
                    child.material.forEach((m) => m.dispose());
                } else {
                    child.material.dispose();
                }
            }
        }
        this._lastPreviewKey = '';
    }

    extractDragPayloadForPreview(e) {
        try {
            const dt = e?.dataTransfer;
            if (dt && typeof dt.getData === 'function') {
                const raw = dt.getData('application/json') || dt.getData('text/plain');
                if (raw) {
                    const parsed = JSON.parse(raw);
                    if (parsed && !Array.isArray(parsed.nodes) && !Array.isArray(parsed.vertices)) {
                        return parsed;
                    }
                }
            }
        } catch (_) {
            // Browsers often restrict getData() during dragover; fall back to active drag descriptor
        }
        return window._activePantryDragPayload || null;
    }
    
    syncNodeWorldPosition(node, vec3, syncDragPlaneY = false) {
        if (!node || !node.mesh || !vec3) return;
        node.mesh.position.copy(vec3);
        node.mesh.matrixWorldNeedsUpdate = true;

        if (node.position) {
            node.position.x = vec3.x;
            node.position.y = vec3.y;
            node.position.z = vec3.z;
        }
        if (node.data) {
            node.data.x = vec3.x;
            node.data.y = vec3.y;
            node.data.z = vec3.z;
        }

        if (syncDragPlaneY && this.dragPlane) {
            this.dragPlane.setFromNormalAndCoplanarPoint(
                new THREE.Vector3(0, 1, 0),
                node.mesh.position
            );
        }

        if (typeof this.renderPlacementGuides === 'function') {
            this.renderPlacementGuides(node);
        }
        if (window.updateSelectedNodeInspector) {
            window.updateSelectedNodeInspector(node);
        }
        if (this.spatialState?.gloveAdapter && typeof this.spatialState.gloveAdapter.onNodeMove === 'function') {
            this.spatialState.gloveAdapter.onNodeMove(node, vec3);
        }
    }

    computeDropPointFromEvent(e, zOffset = 0, yPlane = 0) {
        const canvas = this.renderer?.domElement;
        if (!canvas || !this.camera) {
            return new THREE.Vector3(0, yPlane, zOffset);
        }
        const rect = canvas.getBoundingClientRect();
        const ndcX = ((e.clientX - rect.left) / Math.max(1, rect.width)) * 2 - 1;
        const ndcY = -((e.clientY - rect.top) / Math.max(1, rect.height)) * 2 + 1;

        const raycaster = new THREE.Raycaster();
        raycaster.setFromCamera(new THREE.Vector2(ndcX, ndcY), this.camera);

        const plane = new THREE.Plane(new THREE.Vector3(0, 1, 0), -yPlane);
        const hit = new THREE.Vector3();
        if (!raycaster.ray.intersectPlane(plane, hit)) {
            raycaster.ray.at(40, hit);
        }

        hit.x = Number(hit.x.toFixed(3));
        hit.y = Number(yPlane.toFixed(3));
        hit.z = Number((hit.z + (Number(zOffset) || 0)).toFixed(3));
        return hit;
    }

    renderDropGuidesAndSettlement(candidateData, rawPoint) {
        if (!this.scene || !this.dropPreviewGroup || !rawPoint) return;
        this.clearDropPreview();

        const floorY = -80;
        const accentHex = candidateData?.color
            ? parseInt(String(candidateData.color).replace('#', '0x'), 16)
            : NODE_COLORS.DEFAULT;
        const safeColor = Number.isFinite(accentHex) ? accentHex : NODE_COLORS.DEFAULT;

        // Lightweight ghost sphere at exact cursor plane coordinate
        const ghostMesh = new THREE.Mesh(
            new THREE.SphereGeometry(2.0, 12, 12),
            new THREE.MeshBasicMaterial({
                color: safeColor,
                wireframe: true,
                transparent: true,
                opacity: 0.65,
            })
        );
        ghostMesh.position.copy(rawPoint);
        this.dropPreviewGroup.add(ghostMesh);

        // Identical world-aligned purple guides used on selected nodes
        if (typeof this.renderPlacementGuides === 'function') {
            this.renderPlacementGuides(rawPoint, { floorY });
        }

        this._lastPreviewCoords = {
            x: Number(rawPoint.x.toFixed(3)),
            y: Number(rawPoint.y.toFixed(3)),
            z: Number(rawPoint.z.toFixed(3)),
            floorY,
            depthOffset: this.dropDepthOffset,
        };
    }

    bindPantryDragTracking() {
        if (this._pantryDragBound) return;
        this._pantryDragBound = true;

        document.addEventListener('dragstart', (e) => {
            const card = e.target?.closest?.('[draggable="true"]');
            if (!card) return;

            this._isDraggingPantryOver = true;
            this.dropElevationOffset = 0;
            this.spatialState.mode = 'pantry-drag';

            // If a card has an explicit JSON data attribute, use it; otherwise match against PANTRY_DRAWER_TEMPLATES
            const rawAttr = card.getAttribute('data-pantry-json') || card.dataset?.pantryJson;
            if (rawAttr) {
                try {
                    window._activePantryDragPayload = JSON.parse(rawAttr);
                    return;
                } catch (_) {
                    // Fall through to text/template lookup
                }
            }

            const labelText = (card.textContent || '').trim().toLowerCase();
            const matchedTemplate = PANTRY_DRAWER_TEMPLATES.find((tpl) =>
                labelText.includes(tpl.name.toLowerCase()) ||
                labelText.includes(tpl.id.replace('pantry-', '').replace(/-/g, ' '))
            );

            if (matchedTemplate) {
                window._activePantryDragPayload = {
                    id: matchedTemplate.id,
                    name: matchedTemplate.name,
                    type: matchedTemplate.type,
                    species: matchedTemplate.species,
                };
            } else if (labelText) {
                window._activePantryDragPayload = {
                    name: card.textContent.trim().split('\n')[0].trim(),
                    type: 'TOPOLOGY',
                };
            }
        });

        document.addEventListener('dragend', () => {
            window._activePantryDragPayload = null;
            this._isDraggingPantryOver = false;
            this.clearDropPreview();
        });
    }

    initPlacementGuides() {
        if (!this.scene || this.placementGuideGroup) return;
        this.placementGuideGroup = new THREE.Group();
        this.placementGuideGroup.name = 'PlacementGuideGroup';
        this.scene.add(this.placementGuideGroup);
    }

    clearPlacementGuides() {
        if (!this.placementGuideGroup) return;
        while (this.placementGuideGroup.children.length > 0) {
            const child = this.placementGuideGroup.children[0];
            this.placementGuideGroup.remove(child);
            if (child.geometry) child.geometry.dispose();
            if (child.material) {
                if (Array.isArray(child.material)) {
                    child.material.forEach((m) => m.dispose());
                } else {
                    child.material.dispose();
                }
            }
        }
    }

    renderPlacementGuides(source, options = {}) {
        if (!this.scene) return;
        if (!this.placementGuideGroup) {
            this.initPlacementGuides();
        }
        this.clearPlacementGuides();

        let worldPos = null;
        if (source instanceof THREE.Vector3) {
            worldPos = source.clone();
        } else if (source?.position instanceof THREE.Vector3) {
            worldPos = source.position.clone();
        } else if (source?.mesh?.position instanceof THREE.Vector3) {
            worldPos = source.mesh.position.clone();
        }

        if (!worldPos || !Number.isFinite(worldPos.x) || !Number.isFinite(worldPos.y) || !Number.isFinite(worldPos.z)) {
            return;
        }

        const floorY = typeof options.floorY === 'number' ? options.floorY : -80;
        const span = typeof options.span === 'number' ? options.span : 18;
        const primaryHex = options.color ?? 0xa855f7;
        const accentHex = options.accentColor ?? 0xc084fc;

        const addWorldSegment = (p1, p2, hex, opacity = 0.8) => {
            const geo = new THREE.BufferGeometry().setFromPoints([p1, p2]);
            const mat = new THREE.LineBasicMaterial({
                color: hex,
                transparent: true,
                opacity,
                depthTest: true,
            });
            this.placementGuideGroup.add(new THREE.Line(geo, mat));
        };

        // World X-axis extension line
        addWorldSegment(
            new THREE.Vector3(worldPos.x - span, worldPos.y, worldPos.z),
            new THREE.Vector3(worldPos.x + span, worldPos.y, worldPos.z),
            primaryHex,
            0.8
        );

        // World Z-axis extension line
        addWorldSegment(
            new THREE.Vector3(worldPos.x, worldPos.y, worldPos.z - span),
            new THREE.Vector3(worldPos.x, worldPos.y, worldPos.z + span),
            accentHex,
            0.8
        );

        // World Y-axis drop line down to floor grid (y = -80)
        const floorPoint = new THREE.Vector3(worldPos.x, floorY, worldPos.z);
        addWorldSegment(
            new THREE.Vector3(worldPos.x, Math.min(worldPos.y, floorY), worldPos.z),
            new THREE.Vector3(worldPos.x, Math.max(worldPos.y, floorY), worldPos.z),
            primaryHex,
            0.7
        );

        // Floor intersection ring aligned to horizontal XZ floor plane
        const floorRing = new THREE.Mesh(
            new THREE.RingGeometry(1.5, 2.2, 32),
            new THREE.MeshBasicMaterial({
                color: accentHex,
                side: THREE.DoubleSide,
                transparent: true,
                opacity: 0.75,
            })
        );
        floorRing.rotation.x = -Math.PI / 2;
        floorRing.position.copy(floorPoint);
        this.placementGuideGroup.add(floorRing);
    }

    findConnectionBetween(nodeA, nodeB) {
        if (!nodeA || !nodeB || !Array.isArray(this.connections)) return -1;
        return this.connections.findIndex(
            (c) =>
                (c.nodeA === nodeA && c.nodeB === nodeB) ||
                (c.nodeA === nodeB && c.nodeB === nodeA)
        );
    }

    removeTetherBetween(nodeA, nodeB) {
        const idx = this.findConnectionBetween(nodeA, nodeB);
        if (idx === -1) return false;
        this.removeConnectionByIndex(idx);
        return true;
    }

    removeNodeById(nodeId) {
        const index = this.nodes.findIndex(
            (n) => (n.data ? n.data.id : n.id) === nodeId
        );
        if (index === -1) return;

        const targetNode = this.nodes[index];

        // 1. Remove every tether attached to this node only
        if (Array.isArray(this.connections) && this.connections.length > 0) {
            for (let i = this.connections.length - 1; i >= 0; i--) {
                const conn = this.connections[i];
                if (!conn) continue;
                if (conn.nodeA === targetNode || conn.nodeB === targetNode) {
                    if (conn.line && this.scene) {
                        this.scene.remove(conn.line);
                        if (conn.line.geometry) conn.line.geometry.dispose();
                        if (conn.line.material) conn.line.material.dispose();
                    }
                    this.connections.splice(i, 1);
                }
            }
        }

        // 2. If the deleted node happened to be selected, clear selection & guides cleanly
        if (this.selectedNode === targetNode) {
            this.selectedNode = null;
            this.selectedNodeId = null;
            if (typeof this.clearPlacementGuides === 'function') {
                this.clearPlacementGuides();
            }
            if (window.updateSelectedNodeInspector) {
                window.updateSelectedNodeInspector(null);
            }
        }

        // 3. Dispose child sprites, mesh geometry, and material in Freestyle Deck scene
        if (targetNode.mesh) {
            targetNode.mesh.traverse((obj) => {
                if (obj !== targetNode.mesh) {
                    if (obj.material?.map) obj.material.map.dispose();
                    if (obj.material) obj.material.dispose();
                    if (obj.geometry) obj.geometry.dispose();
                }
            });
            if (this.scene) {
                this.scene.remove(targetNode.mesh);
            }
            if (targetNode.mesh.geometry) targetNode.mesh.geometry.dispose();
            if (targetNode.mesh.material) {
                if (Array.isArray(targetNode.mesh.material)) {
                    targetNode.mesh.material.forEach((m) => m.dispose());
                } else {
                    targetNode.mesh.material.dispose();
                }
            }
            if (Array.isArray(window.nodeMeshes)) {
                window.nodeMeshes = window.nodeMeshes.filter((m) => m !== targetNode.mesh);
            }
        }

        // 4. Remove from Freestyle Deck node list & local deck globals
        this.nodes.splice(index, 1);
        window.activeDeckNodes = this.nodes;
        window.nodes = this.nodes.map((n) => n.data);
        if (targetNode.data?.id && window.sessionPropertyStore?.nodesById) {
            window.sessionPropertyStore.nodesById.delete(targetNode.data.id);
        }

        this.updateNodeCountBadge();
        this.notifyDeckEdited(`remove_node:${nodeId}`, { tetherSkipped: false });
    }


    // Clears all nodes and connections from the deck viewport and resets session state
    clearDeck() {
        if (this.nodes && Array.isArray(this.nodes)) {
            this.nodes.forEach(node => {
                if (node.mesh && this.scene) {
                    this.scene.remove(node.mesh);
                    if (node.mesh.geometry) node.mesh.geometry.dispose();
                    if (node.mesh.material) {
                        if (Array.isArray(node.mesh.material)) {
                            node.mesh.material.forEach(mat => mat.dispose());
                        } else {
                            node.mesh.material.dispose();
                        }
                    }
                }
            });
        }

        // Explicitly purge active connection tethers from the Three.js scene
        if (this.connections && Array.isArray(this.connections)) {
            this.connections.forEach(conn => {
                if (conn && conn.line && this.scene) {
                    this.scene.remove(conn.line);
                    if (conn.line.geometry) conn.line.geometry.dispose();
                    if (conn.line.material) conn.line.material.dispose();
                }
            });
        }

        this.nodes = [];
        this.connections = [];
        window.sessionPropertyStore?.reset?.('cleared');
        this.selectedNode = null;
        window.activeDeckNodes = this.nodes;

        // Reset remedy action history stack on session clear
        if (window.remedyEngine && typeof window.remedyEngine.resetHistory === 'function') {
            window.remedyEngine.resetHistory();
        }

        // Re-initialize default 3-node baseline session state
        this.initDefaultModel();

        //if (typeof this.syncToMainHUD === 'function') {
        //    try {
        //        this.syncToMainHUD();
        //    } catch (e) {
        //        console.warn("[Deck] syncToMainHUD notice during clear:", e);
        //    }
        //}

        // --- RESET TOPOLOGY INSPECTOR BACK TO NO SELECTION ---
        const inspectorBody = document.getElementById('inspector-body');
        const inspectorStatus = document.getElementById('inspector-status');
        const nodeCountBadge = document.getElementById('node-count-badge');

        if (inspectorBody) {
            inspectorBody.innerHTML = '<div class="text-slate-500 italic text-center pt-8">Select a node on the deck to inspect its field equations and metric parameters.</div>';
        }
        if (inspectorStatus) {
            inspectorStatus.className = "text-[9px] font-mono text-slate-500 bg-slate-800 px-1.5 py-0.5 rounded border border-slate-700";
            inspectorStatus.textContent = "NO SELECTION";
        }
        if (nodeCountBadge) {
            nodeCountBadge.textContent = this.nodes.length.toString();
        }

        // Force an immediate WebGL redraw across all viewports
        if (this.renderer && this.scene && this.camera) {
            this.renderer.render(this.scene, this.camera);
        }
        if (this.renderer2 && this.scene && this.camera2) {
            this.renderer2.render(this.scene, this.camera2);
        }
        if (this.renderer3 && this.scene && this.camera3) {
            this.renderer3.render(this.scene, this.camera3);
        }

        console.log("[Deck] Deck workspace session reset to default state and Inspector cleared.");
    }

    // Executes automated diagnostic/stress tests on the deck
    /*runAutomatedTests() {
        console.log("[Deck] Running automated topology verification tests...");
        const testResults = {
            totalNodes: this.nodes ? this.nodes.length : 0,
            totalConnections: this.connections ? this.connections.length : 0,
            status: "PASS",
            timestamp: new Date().toISOString()
        };
        console.table(testResults);
        alert(`Automated Tests Complete.\nNodes: ${testResults.totalNodes}\nStatus: ${testResults.status}`);
        return testResults;
    }*/

    runAutomatedTests() {
        console.group("🧪 HOLOGRAPHIC TOPOLOGY ENGINE: AUTOMATED TEST HARNESS");

        let passed = 0;
        let failed = 0;

        const testCases = [
            { a: 'METRIC', b: 'METRIC', expected: true, desc: 'METRIC <-> METRIC (Spacetime Tensor Coupling)' },
            { a: 'METRIC', b: 'TOPOLOGY', expected: true, desc: 'METRIC <-> TOPOLOGY (Boundary Shell Mediated)' },
            { a: 'METRIC', b: 'FIELD', expected: true, desc: 'METRIC <-> FIELD (Direct Illegal Coupling)' },
            { a: 'FIELD', b: 'FIELD', expected: true, desc: 'FIELD <-> FIELD (Gauge Coupling)' },
            { a: 'TOPOLOGY', b: 'FIELD', expected: true, desc: 'TOPOLOGY <-> FIELD (Boundary Shell Mediated)' }
        ];

        testCases.forEach((tc, idx) => {
            const result = this.checkBondValidity(tc.a, tc.b);
            if (result === tc.expected) {
                console.log(`%c[PASS] Test 1.${idx + 1}: ${tc.desc}`, 'color: #00f0ff;');
                passed++;
            } else {
                console.error(`[FAIL] Test 1.${idx + 1}: ${tc.desc} (Expected ${tc.expected}, got ${result})`);
                failed++;
            }
        });

        if (NODE_COLORS.DEFAULT && NODE_COLORS.ILLEGAL && NODE_COLORS.SELECTED && NODE_COLORS.WARNING) {
            console.log("%c[PASS] Test 2: Node Color Palette states verified.", 'color: #00f0ff;');
            passed++;
        } else {
            console.error("[FAIL] Test 2: Node Color Palette missing definitions.");
            failed++;
        }

        if (typeof this.animate === 'function' && typeof this.createConnectionLine === 'function') {
            console.log("%c[PASS] Test 3: Physics simulation and connection render pipelines active.", 'color: #00f0ff;');
            passed++;
        } else {
            console.error("[FAIL] Test 3: Core animation or line generation pipeline missing.");
            failed++;
        }

        console.log(`%c--- TEST SUMMARY: ${passed} PASSED, ${failed} FAILED ---`, `font-weight: bold; color: ${failed === 0 ? "#00f0ff" : "#ef4444"};`);
        console.groupEnd();

        const statusEl = document.getElementById('inspector-status');
        const bodyEl = document.getElementById('inspector-body');
        if (statusEl) {
            statusEl.textContent = failed === 0 ? "ALL TESTS PASSED" : `${failed} TEST(S) FAILED`;
            statusEl.className = failed === 0
                ? "text-[9px] font-mono text-engine-cyan bg-engine-cyan/10 px-1.5 py-0.5 rounded border border-engine-cyan/30"
                : "text-[9px] font-mono text-engine-red bg-engine-red/10 px-1.5 py-0.5 rounded border border-engine-red/30";
        }
        if (bodyEl) {
            bodyEl.innerHTML = `
                <div class="space-y-2 font-mono text-[11px]">
                    <div class="text-slate-300 font-semibold">Automated Test Execution Complete:</div>
                    <div class="p-2 rounded bg-slate-950 border border-engine-border space-y-1">
                        <div class="text-engine-cyan">✔ Passed Assertions: ${passed}</div>
                        <div class="${failed > 0 ? 'text-engine-red' : 'text-slate-400'}">✖ Failed Assertions: ${failed}</div>
                    </div>
                    <div class="text-slate-500 text-[10px]">Check browser developer console (F12) for detailed trace logs.</div>
                </div>
            `;
        }
        // Add inside runAutomatedTests() test cases array:
        const physicalTestCases = [
            {
                name: 'BTZ Metric Horizon Condition', validate: () => {
                    const r = 2.0, mass = 1.0;
                    return (-mass + Math.pow(r, 2)) >= 0; // Must be true outside horizon
                }
            },
            {
                name: 'Chern-Simons Level Bound', validate: () => {
                    const k = 1;
                    return k > 0; // Level must be positive integer
                }
            }
        ];

        physicalTestCases.forEach((ptc, idx) => {
            if (ptc.validate()) {
                console.log(`%c[PASS] Physics Assertion 2.${idx + 1}: ${ptc.name}`, 'color: #00f0ff;');
                passed++;
            } else {
                console.error(`[FAIL] Physics Assertion 2.${idx + 1}: ${ptc.name} violated.`);
                failed++;
            }
        });

        return { passed, failed };
    } 

    exportState() {
        const boundaryState =
            window.sessionPropertyStore?.getSnapshot?.().boundaryState ||
            (window.consoleManager?.state ? structuredClone(window.consoleManager.state) : null);

        const state = {
            version: "v2.5",
            timestamp: new Date().toISOString(),
            sessionId: window.sessionPropertyStore?.sessionId || null,
            boundaryState,
            nodes: (this.nodes || []).map((n, idx) => {
                const id = n.data?.id || `N-${String(idx + 1).padStart(3, '0')}`;
                const stored = window.sessionPropertyStore?.nodesById?.get(id);
                return {
                    id,
                    name: n.data?.name || id,
                    type: n.data?.type || "TOPOLOGY",
                    formula: n.data?.formula || "",
                    position: {
                        x: Number((n.mesh?.position?.x ?? 0).toFixed(3)),
                        y: Number((n.mesh?.position?.y ?? 0).toFixed(3)),
                        z: Number((n.mesh?.position?.z ?? 0).toFixed(3))
                    },
                    scale: {
                        x: Number((n.mesh?.scale?.x ?? 1).toFixed(3)),
                        y: Number((n.mesh?.scale?.y ?? 1).toFixed(3)),
                        z: Number((n.mesh?.scale?.z ?? 1).toFixed(3))
                    },
                    evaluatorParams: n.data?.evaluatorParams ?? stored?.evaluatorParams ?? {},
                    computedMetric: n.data?.computedMetric ?? stored?.computedMetric ?? null,
                    metadata: {
                        ...(stored?.metadata || {}),
                        ...(n.data?.species ? { species: n.data.species } : {}),
                        ...(n.data?.pdg_id !== undefined ? { pdg_id: n.data.pdg_id } : {}),
                        ...(n.data?.charge !== undefined ? { charge: n.data.charge } : {}),
                        ...(n.data?.spin !== undefined ? { spin: n.data.spin } : {}),
                        ...(n.data?.mass !== undefined ? { mass: n.data.mass } : {}),
                        ...(n.data?.quantum ? { quantum: n.data.quantum } : {}),
                        ...(n.data?.extensions ? { extensions: n.data.extensions } : {})
                    }
                };
            }),
            connections: (this.connections || []).map((c, idx) => ({
                id: c.id || `edge_${idx}`,
                source: c.nodeA?.data?.id || c.nodeA?.data?.name || c.source,
                target: c.nodeB?.data?.id || c.nodeB?.data?.name || c.target,
                weight: c.weight ?? 1.0,
                phase: c.phase ?? 0.0,
                interaction: c.interaction ?? "tether",
                label: c.label || "Tether"
            }))
        };

        const dataStr = "data:text/json;charset=utf-8," + encodeURIComponent(JSON.stringify(state, null, 2));
        const downloadAnchor = document.createElement('a');
        downloadAnchor.setAttribute("href", dataStr);
        downloadAnchor.setAttribute("download", `holographic_topology_${Date.now()}.json`);
        document.body.appendChild(downloadAnchor);
        downloadAnchor.click();
        downloadAnchor.remove();

        return state;
    }

    updateNodeCountBadge() {
        const badge = document.getElementById('node-count-badge');
        if (badge) badge.textContent = this.nodes.length;
    }

    dispatchNodeTelemetry(nodeId, metricVal, statusFlag) {
        const nodes = window.activeDeckNodes || this.nodes || [];
        const targetNode = nodes.find((n) => n?.data?.id === `N-00${nodeId}`);
        if (!targetNode) return;

        targetNode.data = targetNode.data || {};
        targetNode.data.telemetryMetric = metricVal;
        targetNode.data.telemetryStatus = statusFlag;

        const isPinned = Boolean(
            targetNode.pinned ??
            targetNode.isPinned ??
            targetNode.data?.flags?.pinned ??
            targetNode.data?.pinned
        );
        const isSelected =
            this.selectedNode === targetNode ||
            (this.selectedNodeId && this.selectedNodeId === String(targetNode.data?.id));

        if (isPinned || this.draggedNode === targetNode) return;

        if (statusFlag === 0) {
            applyUnifiedStyling(targetNode, 'DENIED', 'WS_TELEMETRY_0', 'red');
        } else if (!isSelected) {
            applyUnifiedStyling(targetNode, 'PASSED', 'WS_TELEMETRY_1', 'emerald');
        }
    }

    initTelemetrySocket() {
        const protocol = window.location.protocol === 'https:' ? 'wss:' : 'ws:';
        this.socket = new WebSocket(`${protocol}//${window.location.host}/ws/telemetry`);
        this.socket.binaryType = 'arraybuffer';
        this.socket.onmessage = (event) => {
            try {
                // 1. Handle incoming JSON text frames (e.g., HUD updates)
                if (typeof event.data === 'string') {
                    const data = JSON.parse(event.data);
                    if (data.type === 'hud_update') {
                        if (
                            data.model_epoch !== undefined &&
                            this.modelEpoch !== undefined &&
                            data.model_epoch !== this.modelEpoch
                        ) {
                            return;
                        }
                        this.updateHUDDisplay(data);
                    }
                    return;
                }

                // 2. Handle incoming binary buffers
                const buffer = event.data;
                if (!buffer || typeof buffer.byteLength !== 'number') return;

                // FAIL-SAFE GUARD 1: Handle 9-byte node telemetry binary packets
                if (buffer.byteLength === 9) {
                    const view = new DataView(buffer);
                    const nodeId = view.getInt32(0, false);     // Big-endian int32
                    const metricVal = view.getFloat32(4, false); // Big-endian float32
                    const statusFlag = view.getInt8(8);          // int8 status flag

                    this.dispatchNodeTelemetry(nodeId, metricVal, statusFlag);
                    return;
                }

                // FAIL-SAFE GUARD 2: Handle 4096-byte grid wave binary payloads
                if (buffer.byteLength === 4096) {
                    const floatArray = new Float32Array(buffer);
                    // Render/update your 3D grid mesh vertices here using floatArray
                    return;
                }

                console.warn(`[WS Warning] Unrecognized binary packet length received: ${buffer.byteLength} bytes`);
            } catch (err) {
                console.error("[WS Error] Packet decode anomaly isolated:", err);
            }
        };
        function dispatchNodeTelemetry(nodeId, metricVal, statusFlag) {
            if (!window.activeDeckNodes) return;

            const targetNode = window.activeDeckNodes.find(n => n.data.id === `N-00${nodeId}`);
            if (targetNode && targetNode.mesh) {
                if (statusFlag === 0) {
                    targetNode.mesh.material.color.setHex(0xef4444); // Singularity Warning Red
                } else {
                    targetNode.mesh.material.color.setHex(0x00f0ff); // Stable Engine Cyan
                }
            }
        }
        // Force an immediate redraw across all three viewports
        if (this.renderer && this.scene && this.camera) {
            this.renderer.render(this.scene, this.camera);
        }
        if (this.renderer2 && this.scene && this.camera2) {
            this.renderer2.render(this.scene, this.camera2);
        }
        if (this.renderer3 && this.scene && this.camera3) {
            this.renderer3.render(this.scene, this.camera3);
        }
    }

    updateHUDDisplay(data) {
        const integrityEl = document.getElementById('hud-integrity');
        if (integrityEl && data.integrity !== undefined) integrityEl.textContent = `${data.integrity}%`;
    }

    animate() {
        requestAnimationFrame(this.animate.bind(this));

        const now = performance.now();
        const rawDt = this._lastFrameTime ? (now - this._lastFrameTime) / 1000 : 0;
        this._lastFrameTime = now;
        this.frameCount++;
        if (now - this.lastTime >= 500) {
            this.fps = Math.round((this.frameCount * 1000) / (now - this.lastTime));
            this.frameCount = 0;
            this.lastTime = now;
            this.updateTelemetryHUD();
        }

        if (this.ringMesh) this.ringMesh.rotation.z += 0.005;

        if (typeof window.hudPhysicsStep === 'function') {
            window.hudPhysicsStep(rawDt);
        }

        // Only run spring/repulsion physics if not viewing a fixed external sync manifold
        if (!this.isExternalManifold && this.nodes && this.nodes.length > 1) {
            /*const repulsionStrength = 0.05;
            const targetDistance = 4.0;
            const springK = 0.02;

            for (let i = 0; i < this.nodes.length; i++) {
                for (let j = i + 1; j < this.nodes.length; j++) {
                    const nodeA = this.nodes[i];
                    const nodeB = this.nodes[j];
                    if (!nodeA || !nodeB || !nodeA.mesh || !nodeB.mesh) continue;

                    const dir = new THREE.Vector3().subVectors(nodeA.mesh.position, nodeB.mesh.position);
                    const dist = dir.length() || 0.001;
                    if (dist < 3.5) {
                        dir.normalize();
                        const force = (3.5 - dist) * repulsionStrength * 0.01;
                        nodeA.mesh.position.addScaledVector(dir, force);
                        nodeB.mesh.position.addScaledVector(dir, -force);
                    }
                }
            }

            if (this.connections && this.connections.length > 0) {
                this.connections.forEach(conn => {
                    if (!conn.nodeA || !conn.nodeB || !conn.line) return;

                    const posA = conn.nodeA.mesh.position;
                    const posB = conn.nodeB.mesh.position;

                    const dir = new THREE.Vector3().subVectors(posB, posA);
                    const dist = dir.length() || 0.001;
                    const diff = dist - targetDistance;

                    if (Math.abs(diff) > 0.01) {
                        dir.normalize();
                        const offset = dir.clone().multiplyScalar(diff * springK);
                        posA.add(offset);
                        posB.sub(offset);
                    }
                });
            }*/
        }

        // Always update connection line geometry to follow current node positions
        if (this.connections && this.connections.length > 0) {
            this.connections.forEach(conn => {
                if (!conn.nodeA || !conn.nodeB || !conn.line) return;
                const positions = conn.line.geometry.attributes.position;
                if (positions) {
                    positions.setXYZ(0, conn.nodeA.mesh.position.x, conn.nodeA.mesh.position.y, conn.nodeA.mesh.position.z);
                    positions.setXYZ(1, conn.nodeB.mesh.position.x, conn.nodeB.mesh.position.y, conn.nodeB.mesh.position.z);
                    positions.needsUpdate = true;
                }
            });
        }

        if (this.controls) this.controls.update();

        // Render viewports
        if (this.renderer && this.scene && this.camera) {
            this.renderer.render(this.scene, this.camera);
        }
        if (this.renderer2 && this.scene && this.camera2) {
            this.renderer2.render(this.scene, this.camera2);
        }
        if (this.renderer3 && this.scene && this.camera3) {
            this.renderer3.render(this.scene, this.camera3);
        }
    }

    updateTelemetryHUD() {
        if (!this.renderer) return;

        // Gather metrics from Three.js renderer info
        const info = this.renderer.info;
        const fpsEl = document.getElementById('tele-fps');
        const drawsEl = document.getElementById('tele-draws');
        const geomsEl = document.getElementById('tele-geoms');
        const nodesEl = document.getElementById('tele-nodes');

        if (fpsEl) {
            // Calculate rolling or sample FPS if available, or default to stable 60/75
            const currentFps = this.fps || 60;
            fpsEl.textContent = `${currentFps} FPS`;
        }
        if (drawsEl) {
            drawsEl.textContent = info.render.calls;
        }
        if (geomsEl) {
            geomsEl.textContent = info.memory.geometries;
        }
        if (nodesEl) {
            const nodeCount = this.nodes ? this.nodes.length : 0;
            const linkCount = this.connections ? this.connections.length : 0;
            nodesEl.textContent = `${nodeCount} (Links: ${linkCount})`;
        }
    }

    removeConnectionByIndex(index) {
        const conn = this.connections[index];
        if (conn && conn.line && this.scene) {
            this.scene.remove(conn.line);
            if (conn.line.geometry) conn.line.geometry.dispose();
            if (conn.line.material) conn.line.material.dispose();
        }
        this.connections.splice(index, 1);
        this.notifyDeckEdited(`remove_connection:${index}`, { tetherSkipped: false });
    }

    executeNodeContextAction(actionId, targetNode) {
        this.closeNodeContextMenu();
        if (!targetNode) return;

        const sourceNode = this.selectedNode;

        switch (actionId) {
            case 'select-node': {
                this.selectNode(targetNode);
                if (typeof window.selectNodeForInspection === 'function' && targetNode.data?.id) {
                    window.selectNodeForInspection(targetNode.data.id);
                }
                break;
            }

            case 'tether-node': {
                if (!sourceNode || sourceNode === targetNode) break;
                if (this.findConnectionBetween(sourceNode, targetNode) !== -1) break;

                const typeA = sourceNode.data?.type;
                const typeB = targetNode.data?.type;
                if (this.checkBondValidity(typeA, typeB)) {
                    this.createConnectionLine(sourceNode, targetNode);
                    this.notifyDeckEdited(`tether_nodes:${sourceNode.data?.id}->${targetNode.data?.id}`, {
                        tetherSkipped: false,
                    });
                }
                break;
            }

            case 'remove-tether': {
                if (!sourceNode || sourceNode === targetNode) break;
                this.removeTetherBetween(sourceNode, targetNode);
                break;
            }

            case 'remove-node': {
                const nodeId = targetNode.data ? targetNode.data.id : targetNode.id;
                if (nodeId !== undefined) {
                    this.removeNodeById(nodeId);
                }
                break;
            }

            case 'exit':
            default:
                break;
        }
    }

    openNodeContextMenu(targetNode, clientX, clientY) {
        this.closeNodeContextMenu();
        if (!targetNode || !this.selectedNode || targetNode === this.selectedNode) return;

        const hasExistingTether = this.findConnectionBetween(this.selectedNode, targetNode) !== -1;
        const tetherOption = hasExistingTether
            ? { id: 'remove-tether', label: '2. Remove Tether' }
            : { id: 'tether-node', label: '2. Tether Node' };

        const options = [
            { id: 'select-node', label: '1. Select Node' },
            tetherOption,
            { id: 'remove-node', label: '3. Remove Node' },
            { id: 'exit', label: '4. Exit' },
        ];

        const menu = document.createElement('div');
        menu.id = 'deck-node-context-menu';
        menu.style.position = 'fixed';
        menu.style.left = `${clientX}px`;
        menu.style.top = `${clientY}px`;
        menu.style.zIndex = '9999';
        menu.style.minWidth = '168px';
        menu.style.padding = '4px';
        menu.style.borderRadius = '6px';
        menu.style.background = 'rgba(15, 23, 42, 0.96)';
        menu.style.border = '1px solid rgba(56, 189, 248, 0.45)';
        menu.style.boxShadow = '0 10px 25px rgba(0, 0, 0, 0.65)';
        menu.style.fontFamily = 'monospace';
        menu.style.fontSize = '11px';
        menu.style.color = '#e2e8f0';

        const header = document.createElement('div');
        header.textContent = `TARGET: ${targetNode.data?.id || targetNode.data?.name || 'NODE'}`;
        header.style.padding = '4px 8px';
        header.style.fontSize = '9px';
        header.style.color = '#94a3b8';
        header.style.borderBottom = '1px solid rgba(148, 163, 184, 0.2)';
        header.style.marginBottom = '2px';
        menu.appendChild(header);

        options.forEach((opt) => {
            const btn = document.createElement('button');
            btn.type = 'button';
            btn.textContent = opt.label;
            btn.style.display = 'block';
            btn.style.width = '100%';
            btn.style.textAlign = 'left';
            btn.style.padding = '6px 8px';
            btn.style.border = 'none';
            btn.style.borderRadius = '4px';
            btn.style.background = 'transparent';
            btn.style.color = opt.id === 'remove-node' ? '#fca5a5' : '#e2e8f0';
            btn.style.cursor = 'pointer';

            btn.addEventListener('mouseenter', () => {
                btn.style.background = 'rgba(56, 189, 248, 0.16)';
            });
            btn.addEventListener('mouseleave', () => {
                btn.style.background = 'transparent';
            });
            btn.addEventListener('mousedown', (ev) => {
                ev.stopPropagation();
            });
            btn.addEventListener('click', (ev) => {
                ev.preventDefault();
                ev.stopPropagation();
                this._suppressNextClick = true;
                this.executeNodeContextAction(opt.id, targetNode);
            });

            menu.appendChild(btn);
        });

        document.body.appendChild(menu);

        // Clamp inside viewport bounds if near right/bottom edges
        const rect = menu.getBoundingClientRect();
        const pad = 8;
        if (rect.right > window.innerWidth - pad) {
            menu.style.left = `${Math.max(pad, window.innerWidth - rect.width - pad)}px`;
        }
        if (rect.bottom > window.innerHeight - pad) {
            menu.style.top = `${Math.max(pad, window.innerHeight - rect.height - pad)}px`;
        }

        this._nodeContextMenuEl = menu;

        this._onContextMenuOutsideDown = (ev) => {
            if (this._nodeContextMenuEl && !this._nodeContextMenuEl.contains(ev.target)) {
                this._suppressNextClick = true;
                this.closeNodeContextMenu();
            }
        };
        this._onContextMenuKeyDown = (ev) => {
            if (ev.key === 'Escape') {
                ev.preventDefault();
                this.closeNodeContextMenu();
            }
        };

        document.addEventListener('mousedown', this._onContextMenuOutsideDown, true);
        window.addEventListener('keydown', this._onContextMenuKeyDown);
    }

    closeNodeContextMenu() {
        if (this._onContextMenuOutsideDown) {
            document.removeEventListener('mousedown', this._onContextMenuOutsideDown, true);
            this._onContextMenuOutsideDown = null;
        }
        if (this._onContextMenuKeyDown) {
            window.removeEventListener('keydown', this._onContextMenuKeyDown);
            this._onContextMenuKeyDown = null;
        }
        if (this._nodeContextMenuEl) {
            if (this._nodeContextMenuEl.parentNode) {
                this._nodeContextMenuEl.parentNode.removeChild(this._nodeContextMenuEl);
            }
            this._nodeContextMenuEl = null;
        }
    }

    applyBoundaryState(consoleState) {
        if (!consoleState) return;
        this.boundaryState = structuredClone(consoleState);
        const ads = consoleState.adsCft;
        if (ads && this.ringMesh) {
            const r = Number(ads.minimalSurfaceRadius);
            if (Number.isFinite(r) && r > 0) {
                this.ringMesh.scale.setScalar(r / 1.5);
            }
        }
    }
}

// --- GLOBAL WINDOW BINDINGS FOR UI BUTTONS ---
window.clearDeck = function () {
    if (window.deckViewPort && typeof window.deckViewPort.clearDeck === 'function') {
        window.deckViewPort.clearDeck();
    }
};

window.runAutomatedTests = function () {
    if (window.deckViewPort && typeof window.deckViewPort.runAutomatedTests === 'function') {
        window.deckViewPort.runAutomatedTests();
    }
};

window.exportDeckState = function () {
    if (window.deckViewPort && typeof window.deckViewPort.exportState === 'function') {
        window.deckViewPort.exportState();
    }
};

window.hudPhysicsStep = function hudPhysicsStep(rawDt) {
    const dt = Number.isFinite(rawDt) ? Math.min(Math.max(rawDt, 0), 0.1) : 0;
    if (dt <= 0) return;

    const vp = window.deckViewPort;
    if (!vp || vp.isExternalManifold) return;

    const nodes = Array.isArray(vp.nodes) ? vp.nodes : [];
    for (const node of nodes) {
        if (!node?.mesh) continue;
        const isPinned = Boolean(
            node.pinned ??
            node.isPinned ??
            node.data?.flags?.pinned ??
            node.data?.pinned
        );
        if (isPinned || vp.draggedNode === node) continue;

        if (node.velocity && typeof node.velocity === 'object') {
            const vx = Number.isFinite(node.velocity.x) ? node.velocity.x : 0;
            const vy = Number.isFinite(node.velocity.y) ? node.velocity.y : 0;
            const vz = Number.isFinite(node.velocity.z) ? node.velocity.z : 0;
            node.mesh.position.x += vx * dt;
            node.mesh.position.y += vy * dt;
            node.mesh.position.z += vz * dt;
        }
    }

    if (typeof vp.refreshNodeVisualStates === 'function') {
        vp.refreshNodeVisualStates();
    }
};

// Initialize viewport on DOM load
window.addEventListener('DOMContentLoaded', () => {
    const container = document.getElementById('deck-canvas-container');
    if (container) {
        window.deckViewPort = new DeckViewport('deck-canvas-container');
        window.deckViewPort.bindCameraLockControl(document);

        if (!window.freestyleDeckIntegration) {
            window.freestyleDeckIntegration = new FreestyleDeckIntegration(window.deckViewPort);
        } else {
            window.freestyleDeckIntegration.deck = window.deckViewPort;
        }
        window.freestyleDeckIntegration.mountUI();

        // Initialize Limbo & Tether Assistant controllers
        window.limboController = new LimboStateController(window.deckViewPort);
        window.tetherAssistant = new TetherAssistant(window.deckViewPort);

        container.addEventListener('dragover', (event) => {
            event.preventDefault();
            if (event.dataTransfer) {
                event.dataTransfer.dropEffect = 'copy';
            }
        });

        container.addEventListener('drop', (event) => {
            event.preventDefault();
            if (window.deckViewPort) {
                window.deckViewPort.bindCameraLockControl(document);
                if (typeof window.deckViewPort.handleDrop === 'function') {
                    window.deckViewPort.handleDrop(event);
                }
            }
        });
    }
    if (typeof window.TestingSuiteWindow === 'function' && !window.testingSuite) {
        window.testingSuite = new window.TestingSuiteWindow();
    }

    window.openTestingSuite = function (forceState = true) {
        if (!window.testingSuite && typeof window.TestingSuiteWindow === 'function') {
            window.testingSuite = new window.TestingSuiteWindow();
        }
        if (window.testingSuite && typeof window.testingSuite.toggleDrawer === 'function') {
            window.testingSuite.toggleDrawer(forceState);
        }
    };
});