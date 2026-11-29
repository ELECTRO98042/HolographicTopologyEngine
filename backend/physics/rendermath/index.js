import { ADSDualityMath } from './ads_duality.js';
import { ElectronRenderer, ELECTRON_SPEC, evaluateElectronState } from './electron.js';
import { EntanglementRenderer } from './entanglement.js';
import { GLUON_SPEC, GLUON_BASIS_STATES, evaluateGluonFlux } from './gluon.js';
import { GravitonRenderer } from './graviton.js';
import { HADRON_CATALOG, resolveHadronSpec } from './hadron.js';
import { HIGGS_BOSON_SPEC, evaluateHiggsBosonState } from './higgsBoson.js';
import { HiggsCondensateRenderer } from './higgsCondensate.js';
import { MUON_SPEC, evaluateMuonState } from './muon.js';
import { NeutrinoRenderer, NEUTRINO_FLAVORS, evaluateNeutrinoOscillation } from './neutrino.js';
import { PhotonRenderer } from './photon.js';
import { QUARK_CATALOG, ANTIQUARK_CATALOG, COLOR_STATES, resolveAnyQuarkSpec, evaluateQuarkField } from './quark.js';
import { QuarkTriadRenderer } from './quarkTriad.js';
import { TAU_SPEC, evaluateTauState } from './tau.js';
import { VacuumFluctuationsRenderer } from './vacuumFluctuations.js';
import { W_BOSON_SPEC, evaluateWBosonState } from './wBoson.js';
import { Z_BOSON_SPEC, evaluateZBosonState } from './zBoson.js';

export const RENDER_MATH_REGISTRY = Object.freeze({
    electron: {
        key: 'electron',
        qftType: 'ELECTRON_DIRAC',
        kind: 'node_renderer',
        renderer: ElectronRenderer,
        spec: ELECTRON_SPEC,
        evaluate: evaluateElectronState,
    },
    photon: {
        key: 'photon',
        qftType: 'PHOTON_BOSON',
        kind: 'node_renderer',
        renderer: PhotonRenderer,
        spec: { symbol: 'gamma', name: 'Photon', pdg_id: 22, spin: 1, charge_e: 0, mass_gev: 0 },
        evaluate: null,
    },
    quarkTriad: {
        key: 'quarkTriad',
        qftType: 'QUARK_TRIAD',
        kind: 'node_renderer',
        renderer: QuarkTriadRenderer,
        spec: { symbol: 'qqq', name: 'Quark Triad', spin: 0.5 },
        evaluate: null,
    },
    higgsCondensate: {
        key: 'higgsCondensate',
        qftType: 'HIGGS_CONDENSATE',
        kind: 'node_renderer',
        renderer: HiggsCondensateRenderer,
        spec: { symbol: 'phi_H', name: 'Higgs Condensate', vev_gev: HIGGS_BOSON_SPEC.vev_gev },
        evaluate: evaluateHiggsBosonState,
    },
    neutrino: {
        key: 'neutrino',
        qftType: 'NEUTRINO_FLAVOR',
        kind: 'node_renderer',
        renderer: NeutrinoRenderer,
        spec: NEUTRINO_FLAVORS,
        evaluate: evaluateNeutrinoOscillation,
    },
    entanglement: {
        key: 'entanglement',
        qftType: 'ENTANGLEMENT_PAIR',
        kind: 'node_renderer',
        renderer: EntanglementRenderer,
        spec: { symbol: 'Bell', name: 'Entanglement Pair' },
        evaluate: null,
    },
    vacuumFluctuations: {
        key: 'vacuumFluctuations',
        qftType: 'VACUUM_FOAM',
        kind: 'node_renderer',
        renderer: VacuumFluctuationsRenderer,
        spec: { symbol: 'vac', name: 'Vacuum Fluctuations' },
        evaluate: null,
    },
    graviton: {
        key: 'graviton',
        qftType: 'GRAVITON_TENSOR',
        kind: 'node_renderer',
        renderer: GravitonRenderer,
        spec: { symbol: 'G', name: 'Graviton', pdg_id: 39, spin: 2, mass_gev: 0 },
        evaluate: null,
    },
    muon: {
        key: 'muon',
        qftType: 'MUON_LEPTON',
        kind: 'math_evaluator',
        renderer: ElectronRenderer,
        spec: MUON_SPEC,
        evaluate: evaluateMuonState,
    },
    tau: {
        key: 'tau',
        qftType: 'TAU_LEPTON',
        kind: 'math_evaluator',
        renderer: ElectronRenderer,
        spec: TAU_SPEC,
        evaluate: evaluateTauState,
    },
    quark: {
        key: 'quark',
        qftType: 'QUARK_FLAVOR',
        kind: 'math_evaluator',
        renderer: QuarkTriadRenderer,
        spec: QUARK_CATALOG,
        evaluate: evaluateQuarkField,
    },
    hadron: {
        key: 'hadron',
        qftType: 'HADRON_COMPOSITE',
        kind: 'math_evaluator',
        renderer: QuarkTriadRenderer,
        spec: HADRON_CATALOG,
        evaluate: resolveHadronSpec,
    },
    gluon: {
        key: 'gluon',
        qftType: 'GLUON_OCTET',
        kind: 'math_evaluator',
        renderer: PhotonRenderer,
        spec: GLUON_SPEC,
        evaluate: evaluateGluonFlux,
    },
    wBoson: {
        key: 'wBoson',
        qftType: 'W_BOSON',
        kind: 'math_evaluator',
        renderer: PhotonRenderer,
        spec: W_BOSON_SPEC,
        evaluate: evaluateWBosonState,
    },
    zBoson: {
        key: 'zBoson',
        qftType: 'Z_BOSON',
        kind: 'math_evaluator',
        renderer: PhotonRenderer,
        spec: Z_BOSON_SPEC,
        evaluate: evaluateZBosonState,
    },
    higgsBoson: {
        key: 'higgsBoson',
        qftType: 'HIGGS_BOSON',
        kind: 'math_evaluator',
        renderer: HiggsCondensateRenderer,
        spec: HIGGS_BOSON_SPEC,
        evaluate: evaluateHiggsBosonState,
    },
    ads_duality: {
        key: 'ads_duality',
        qftType: 'ADS_DUALITY',
        kind: 'holographic_math',
        renderer: null,
        spec: { name: 'AdS/CFT Duality' },
        evaluate: (params = {}) => new ADSDualityMath(params.radius, params.throatDepth),
    },
});

const QFT_TO_KEY = Object.freeze(
    Object.fromEntries(
        Object.values(RENDER_MATH_REGISTRY).map((entry) => [entry.qftType, entry.key])
    )
);

const SPECIES_ALIASES = Object.freeze({
    e: 'electron',
    'e-': 'electron',
    'e+': 'electron',
    positron: 'electron',
    mu: 'muon',
    'mu-': 'muon',
    'mu+': 'muon',
    antimuon: 'muon',
    tau: 'tau',
    'tau-': 'tau',
    'tau+': 'tau',
    antitau: 'tau',
    nu: 'neutrino',
    nu_e: 'neutrino',
    nu_mu: 'neutrino',
    nu_tau: 'neutrino',
    antineutrino: 'neutrino',
    q: 'quark',
    antiquark: 'quark',
    triad: 'quarkTriad',
    baryon: 'hadron',
    meson: 'hadron',
    proton: 'hadron',
    neutron: 'hadron',
    gamma: 'photon',
    g: 'gluon',
    gluon: 'gluon',
    w: 'wBoson',
    'w+': 'wBoson',
    'w-': 'wBoson',
    w_boson: 'wBoson',
    z: 'zBoson',
    z0: 'zBoson',
    z_boson: 'zBoson',
    higgs: 'higgsBoson',
    h0: 'higgsBoson',
    higgs_boson: 'higgsBoson',
    higgs_condensate: 'higgsCondensate',
    graviton: 'graviton',
    vacuum: 'vacuumFluctuations',
    vacuum_foam: 'vacuumFluctuations',
    entanglement: 'entanglement',
    ads: 'ads_duality',
    ads_cft: 'ads_duality',
});

export function resolveRegistryEntry(typeOrSpecies) {
    if (!typeOrSpecies) return RENDER_MATH_REGISTRY.electron;
    const raw = String(typeOrSpecies).trim();
    if (RENDER_MATH_REGISTRY[raw]) return RENDER_MATH_REGISTRY[raw];
    const mappedKey = QFT_TO_KEY[raw.toUpperCase()];
    if (mappedKey && RENDER_MATH_REGISTRY[mappedKey]) return RENDER_MATH_REGISTRY[mappedKey];
    const lower = raw.toLowerCase();
    if (RENDER_MATH_REGISTRY[lower]) return RENDER_MATH_REGISTRY[lower];
    const aliasKey = SPECIES_ALIASES[lower];
    if (aliasKey && RENDER_MATH_REGISTRY[aliasKey]) return RENDER_MATH_REGISTRY[aliasKey];
    return RENDER_MATH_REGISTRY.electron;
}

/**
 * Bridges a schema.js node (species, pdg_id, position, momentum, phase, quantum, extensions)
 * to its corresponding pure-math evaluator when available.
 */
export function evaluateNodeFromSchema(node, extra = {}) {
    if (!node || typeof node !== 'object') return null;
    const entry = resolveRegistryEntry(node.species || node.qftType || node.extensions?.qftType);
    if (typeof entry.evaluate !== 'function') return null;

    const position = Array.isArray(node.position) ? node.position : [0, 0, 0];
    const momentum = Array.isArray(node.momentum) ? node.momentum : [0, 0, 0];
    const phase = typeof node.phase === 'number' && Number.isFinite(node.phase) ? node.phase : 0;
    const chargeSign = typeof node.charge === 'number' && node.charge !== 0 ? Math.sign(node.charge) : -1;

    switch (entry.key) {
        case 'electron':
            return entry.evaluate({ chargeSign, position, momentum, phase, ...extra });
        case 'muon':
        case 'tau':
            return entry.evaluate({ chargeSign, position, momentum, phase, ...extra });
        case 'neutrino':
            return entry.evaluate({
                flavor: extra.flavor ?? node.extensions?.flavor ?? 'electron',
                isAntineutrino: extra.isAntineutrino ?? (typeof node.pdg_id === 'number' && node.pdg_id < 0),
                baselineKm: extra.baselineKm ?? node.extensions?.baselineKm ?? 295,
                energyGeV: extra.energyGeV ?? node.energy ?? 0.6,
                phase,
            });
        case 'quark':
            return entry.evaluate({
                flavor: extra.flavor ?? node.extensions?.flavor ?? node.pdg_id ?? node.species ?? 'up',
                color: extra.color ?? node.quantum?.color_charge ?? 'red',
                position,
                phase,
                confinementRadiusFm: extra.confinementRadiusFm ?? node.extensions?.confinementRadiusFm ?? 1.0,
            });
        case 'hadron':
            return entry.evaluate(extra.hadron ?? node.extensions?.hadron ?? node.pdg_id ?? node.species ?? 'proton');
        case 'gluon':
            return entry.evaluate({
                basisIndex: extra.basisIndex ?? node.extensions?.basisIndex ?? 0,
                position,
                couplingAlphaS: extra.couplingAlphaS ?? node.extensions?.couplingAlphaS ?? 0.118,
                phase,
            });
        case 'wBoson':
            return entry.evaluate({
                chargeSign: typeof node.charge === 'number' && node.charge < 0 ? -1 : 1,
                position,
                phase,
                ...extra,
            });
        case 'zBoson':
        case 'higgsBoson':
        case 'higgsCondensate':
            return entry.evaluate({ position, phase, ...extra });
        case 'ads_duality':
            return entry.evaluate(extra);
        default:
            return null;
    }
}

export class SubatomicNodeFactory {
    constructor() {
        this.renderers = Object.freeze(
            Object.fromEntries(
                Object.values(RENDER_MATH_REGISTRY)
                    .filter((entry) => Boolean(entry.renderer))
                    .map((entry) => [entry.qftType, entry.renderer])
            )
        );
    }

    attachRenderer(group, qftTypeOrSpecies) {
        const entry = resolveRegistryEntry(qftTypeOrSpecies);
        const RendererClass = entry.renderer || ElectronRenderer;
        group.userData.mathRegistryKey = entry.key;
        group.userData.mathRenderer = new RendererClass(group);
        return group.userData.mathRenderer;
    }

    updateNode(group, time, delta, layerStates, distanceToCamera = 10, palette = null, nodeCol = null) {
        const renderer = group?.userData?.mathRenderer;
        if (renderer && typeof renderer.update === 'function') {
            renderer.update(time, delta, layerStates, distanceToCamera, palette, nodeCol);
        }
    }
}

export {
    ADSDualityMath,
    ElectronRenderer,
    ELECTRON_SPEC,
    evaluateElectronState,
    EntanglementRenderer,
    GLUON_SPEC,
    GLUON_BASIS_STATES,
    evaluateGluonFlux,
    GravitonRenderer,
    HADRON_CATALOG,
    resolveHadronSpec,
    HIGGS_BOSON_SPEC,
    evaluateHiggsBosonState,
    HiggsCondensateRenderer,
    MUON_SPEC,
    evaluateMuonState,
    NeutrinoRenderer,
    NEUTRINO_FLAVORS,
    evaluateNeutrinoOscillation,
    PhotonRenderer,
    QUARK_CATALOG,
    ANTIQUARK_CATALOG,
    COLOR_STATES,
    resolveAnyQuarkSpec,
    evaluateQuarkField,
    QuarkTriadRenderer,
    TAU_SPEC,
    evaluateTauState,
    VacuumFluctuationsRenderer,
    W_BOSON_SPEC,
    evaluateWBosonState,
    Z_BOSON_SPEC,
    evaluateZBosonState,
};