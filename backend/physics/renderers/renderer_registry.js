// --- 1.1 SPACETIME METRICS (8 Pantry Renderers -> ./witiwyg/spacetime/*) ---
import { MinkowskiMetricRenderer } from './witiwyg/spacetime/minkowski_metric_renderer.js';
import { SchwarzschildGeometryRenderer } from './witiwyg/spacetime/schwarzschild_geometry_renderer.js';
import { KerrRotatingBHRenderer } from './witiwyg/spacetime/kerr_rotating_bh_renderer.js';
import { FlrwCosmologicalRenderer } from './witiwyg/spacetime/flrw_cosmological_renderer.js';
import { BtzRotatingBHRenderer } from './witiwyg/spacetime/btz_rotating_bh_renderer.js';
import { AdsBulkRenderer } from './witiwyg/spacetime/ads_bulk_renderer.js';
import { DeSitterSpaceRenderer } from './witiwyg/spacetime/de_sitter_space_renderer.js';
import { ReissnerNordstromBHRenderer } from './witiwyg/spacetime/reissner_nordstrom_bh_renderer.js';

// --- 1.2 GAUGE & POTENTIALS (9 Pantry Renderers -> ./witiwyg/gauge/*) ---
import { AbelianU1PotentialRenderer } from './witiwyg/gauge/abelian_u1_potential_renderer.js';
import { NonAbelianSU2Renderer } from './witiwyg/gauge/non_abelian_su2_renderer.js';
import { YangMillsSU3GaugeRenderer } from './witiwyg/gauge/yang_mills_su3_gauge_renderer.js';
import { HiggsScalarFieldRenderer } from './witiwyg/gauge/higgs_scalar_field_renderer.js';
import { BulkBoundaryCorrelatorGaugeRenderer } from './witiwyg/gauge/bulk_boundary_correlator_gauge_renderer.js';
import { ChernSimonsTopologicalRenderer } from './witiwyg/gauge/chern_simons_topological_renderer.js';
import { YangMillsInstantonRenderer } from './witiwyg/gauge/yang_mills_instanton_renderer.js';
import { MaxwellChernSimonsRenderer } from './witiwyg/gauge/maxwell_chern_simons_renderer.js';
import { ScalarHiggsPotentialRenderer } from './witiwyg/gauge/scalar_higgs_potential_renderer.js';

// --- 1.3 SPAN & BOUNDARIES (6 Pantry Renderers -> ./witiwyg/boundaries/*) ---
import { AdsCftBoundaryShellRenderer } from './witiwyg/boundaries/ads_cft_boundary_shell_renderer.js';
import { ChernSimonsBoundaryTermRenderer } from './witiwyg/boundaries/chern_simons_boundary_term_renderer.js';
import { BulkBoundaryCorrelatorSpanRenderer } from './witiwyg/boundaries/bulk_boundary_correlator_span_renderer.js';
import { RyuTakayanagiSurfaceRenderer } from './witiwyg/boundaries/ryu_takayanagi_surface_renderer.js';
import { EntanglementWedgeRenderer } from './witiwyg/boundaries/entanglement_wedge_renderer.js';
import { ModularHamiltonianShellRenderer } from './witiwyg/boundaries/modular_hamiltonian_shell_renderer.js';

// --- SPAWN PARTICLE / FIELD PRESETS (17 Preset Renderers -> ./witiwyg/presets/*) ---
import { ElectronDiracRenderer } from './witiwyg/presets/electron_dirac_renderer.js';
import { MuonLeptonRenderer } from './witiwyg/presets/muon_lepton_renderer.js';
import { TauLeptonRenderer } from './witiwyg/presets/tau_lepton_renderer.js';
import { NeutrinoPmnsRenderer } from './witiwyg/presets/neutrino_pmns_renderer.js';
import { QuarkConfinementRenderer } from './witiwyg/presets/quark_confinement_renderer.js';
import { QuarkTriadBagRenderer } from './witiwyg/presets/quark_triad_bag_renderer.js';
import { HadronCompositeRenderer } from './witiwyg/presets/hadron_composite_renderer.js';
import { PhotonBosonRenderer } from './witiwyg/presets/photon_boson_renderer.js';
import { GluonOctetRenderer } from './witiwyg/presets/gluon_octet_renderer.js';
import { WBosonRenderer } from './witiwyg/presets/w_boson_renderer.js';
import { Z0BosonRenderer } from './witiwyg/presets/z0_boson_renderer.js';
import { HiggsBosonRenderer } from './witiwyg/presets/higgs_boson_renderer.js';
import { HiggsCondensateRenderer } from './witiwyg/presets/higgs_condensate_renderer.js';
import { GravitonSpin2Renderer } from './witiwyg/presets/graviton_spin2_renderer.js';
import { VacuumFluctuationsRenderer } from './witiwyg/presets/vacuum_fluctuations_renderer.js';
import { EntanglementPairBellRenderer } from './witiwyg/presets/entanglement_pair_bell_renderer.js';
import { AdsCftDualityNodeRenderer } from './witiwyg/presets/ads_cft_duality_node_renderer.js';

// --- UNCLASSIFIED OBSERVER FALLBACK ---
import { ObserverRenderer } from './observer_renderer.js';
import { LAYER_TYPES } from '../layer_manager.js';

export const WITIWYG_RENDERER_CATALOG = Object.freeze({
    // 1.1 SPACETIME METRICS (8)
    'pantry-minkowski': {
        Renderer: MinkowskiMetricRenderer,
        mode: 'node',
        layerType: null,
        aliases: ['minkowski', 'minkowski flat metric', 'minkowski_metric'],
    },
    'pantry-schwarzschild': {
        Renderer: SchwarzschildGeometryRenderer,
        mode: 'node',
        layerType: LAYER_TYPES.CURVATURE_WELL,
        aliases: ['schwarzschild', 'schwarzschild geometry', 'schwarzschild_geometry'],
    },
    'pantry-kerr': {
        Renderer: KerrRotatingBHRenderer,
        mode: 'node',
        layerType: LAYER_TYPES.CURVATURE_WELL,
        aliases: ['kerr', 'kerr rotating black hole', 'kerr_bh'],
    },
    'pantry-flrw': {
        Renderer: FlrwCosmologicalRenderer,
        mode: 'node',
        layerType: null,
        aliases: ['flrw', 'flrw cosmological metric', 'flrw_metric'],
    },
    'pantry-btz': {
        Renderer: BtzRotatingBHRenderer,
        mode: 'node',
        layerType: LAYER_TYPES.CURVATURE_WELL,
        aliases: ['btz', 'btz rotating black hole', 'btz_metric'],
    },
    'pantry-ads-bulk': {
        Renderer: AdsBulkRenderer,
        mode: 'node',
        layerType: LAYER_TYPES.CURVATURE_WELL,
        aliases: ['ads bulk', 'anti-de sitter (ads) bulk', 'ads_bulk'],
    },
    'pantry-ds-space': {
        Renderer: DeSitterSpaceRenderer,
        mode: 'node',
        layerType: null,
        aliases: ['de sitter', 'de sitter (ds) space', 'ds_space'],
    },
    'pantry-reissner-nordstrom': {
        Renderer: ReissnerNordstromBHRenderer,
        mode: 'node',
        layerType: LAYER_TYPES.CURVATURE_WELL,
        aliases: ['reissner-nordstrom', 'reissner-nordström charged bh', 'reissner_nordstrom'],
    },

    // 1.2 GAUGE & POTENTIALS (9)
    'pantry-abelian-u1': {
        Renderer: AbelianU1PotentialRenderer,
        mode: 'layer_or_node',
        layerType: LAYER_TYPES.PROBABILITY_CLOUD,
        aliases: ['abelian u(1) potential', 'abelian_u1', 'u1_potential'],
    },
    'pantry-non-abelian-su2': {
        Renderer: NonAbelianSU2Renderer,
        mode: 'layer_or_node',
        layerType: LAYER_TYPES.TENSION_FILAMENTS,
        aliases: ['non-abelian su(2)', 'non_abelian_su2', 'su2_gauge'],
    },
    'pantry-yang-mills-su3': {
        Renderer: YangMillsSU3GaugeRenderer,
        mode: 'layer_or_node',
        layerType: LAYER_TYPES.TENSION_FILAMENTS,
        aliases: ['yang-mills su(3) gauge', 'yang_mills_su3', 'su3_gauge'],
    },
    'pantry-higgs-scalar-field': {
        Renderer: HiggsScalarFieldRenderer,
        mode: 'layer_or_node',
        layerType: LAYER_TYPES.CURVATURE_WELL,
        aliases: ['higgs scalar field v(φ)', 'higgs scalar field', 'higgs_scalar_field'],
    },
    'pantry-correlator': {
        Renderer: BulkBoundaryCorrelatorGaugeRenderer,
        mode: 'layer_or_node',
        layerType: LAYER_TYPES.ENTANGLEMENT_RINGS,
        aliases: ['bulk-boundary correlator (gauge)', 'correlator_gauge'],
    },
    'pantry-chern-simons': {
        Renderer: ChernSimonsTopologicalRenderer,
        mode: 'layer_or_node',
        layerType: LAYER_TYPES.ENTANGLEMENT_RINGS,
        aliases: ['chern-simons topological term', 'chern_simons'],
    },
    'pantry-yang-mills': {
        Renderer: YangMillsInstantonRenderer,
        mode: 'layer_or_node',
        layerType: LAYER_TYPES.PROBABILITY_CLOUD,
        aliases: ['yang-mills instanton', 'yang_mills', 'yang_mills_instanton'],
    },
    'pantry-maxwell-cs': {
        Renderer: MaxwellChernSimonsRenderer,
        mode: 'layer_or_node',
        layerType: LAYER_TYPES.PROBABILITY_CLOUD,
        aliases: ['maxwell-chern-simons field', 'maxwell_cs'],
    },
    'pantry-higgs-potential': {
        Renderer: ScalarHiggsPotentialRenderer,
        mode: 'layer_or_node',
        layerType: LAYER_TYPES.CURVATURE_WELL,
        aliases: ['scalar higgs potential', 'higgs_potential'],
    },

    // 1.3 SPAN & BOUNDARIES (6)
    'pantry-ads-cft-boundary': {
        Renderer: AdsCftBoundaryShellRenderer,
        mode: 'node',
        layerType: null,
        aliases: ['ads/cft boundary shell', 'ads_cft_boundary_shell'],
    },
    'pantry-chern-simons-boundary': {
        Renderer: ChernSimonsBoundaryTermRenderer,
        mode: 'layer_or_node',
        layerType: LAYER_TYPES.ENTANGLEMENT_RINGS,
        aliases: ['chern-simons term', 'chern_simons_boundary'],
    },
    'pantry-correlator-span': {
        Renderer: BulkBoundaryCorrelatorSpanRenderer,
        mode: 'layer_or_node',
        layerType: LAYER_TYPES.TENSION_FILAMENTS,
        aliases: ['bulk-boundary correlator', 'correlator'],
    },
    'pantry-ryu-takayanagi': {
        Renderer: RyuTakayanagiSurfaceRenderer,
        mode: 'layer_or_node',
        layerType: LAYER_TYPES.ENTANGLEMENT_RINGS,
        aliases: ['ryu-takayanagi minimal surface', 'ryu_takayanagi'],
    },
    'pantry-entanglement-wedge': {
        Renderer: EntanglementWedgeRenderer,
        mode: 'layer_or_node',
        layerType: LAYER_TYPES.ENTANGLEMENT_RINGS,
        aliases: ['entanglement wedge cross-section', 'entanglement_wedge'],
    },
    'pantry-modular-hamiltonian': {
        Renderer: ModularHamiltonianShellRenderer,
        mode: 'layer_or_node',
        layerType: LAYER_TYPES.THERMAL_BATH,
        aliases: ['modular hamiltonian shell', 'modular_hamiltonian'],
    },

    // SPAWN PARTICLE / FIELD PRESETS (17)
    'preset_electron': {
        Renderer: ElectronDiracRenderer,
        mode: 'layer_or_node',
        layerType: LAYER_TYPES.PROBABILITY_CLOUD,
        aliases: ['electron', 'electron_dirac', 'electron (e-, dirac)'],
    },
    'preset_muon': {
        Renderer: MuonLeptonRenderer,
        mode: 'layer_or_node',
        layerType: LAYER_TYPES.PROBABILITY_CLOUD,
        aliases: ['muon', 'muon_lepton', 'muon (mu-, gen 2)'],
    },
    'preset_tau': {
        Renderer: TauLeptonRenderer,
        mode: 'layer_or_node',
        layerType: LAYER_TYPES.PROBABILITY_CLOUD,
        aliases: ['tau', 'tau_lepton', 'tau (tau-, gen 3)'],
    },
    'preset_neutrino': {
        Renderer: NeutrinoPmnsRenderer,
        mode: 'layer_or_node',
        layerType: LAYER_TYPES.PROBABILITY_CLOUD,
        aliases: ['neutrino', 'neutrino_flavor', 'neutrino (pmns oscillation)'],
    },
    'preset_quark': {
        Renderer: QuarkConfinementRenderer,
        mode: 'layer_or_node',
        layerType: LAYER_TYPES.TENSION_FILAMENTS,
        aliases: ['quark', 'quark_flavor', 'quark (qcd confinement)'],
    },
    'preset_quark_triad': {
        Renderer: QuarkTriadBagRenderer,
        mode: 'node',
        layerType: LAYER_TYPES.TENSION_FILAMENTS,
        aliases: ['quarktriad', 'quark_triad', 'quark triad (r/g/b bag)'],
    },
    'preset_hadron': {
        Renderer: HadronCompositeRenderer,
        mode: 'node',
        layerType: LAYER_TYPES.TENSION_FILAMENTS,
        aliases: ['hadron', 'hadron_composite', 'hadron (proton / pion)'],
    },
    'preset_photon': {
        Renderer: PhotonBosonRenderer,
        mode: 'layer_or_node',
        layerType: LAYER_TYPES.PROBABILITY_CLOUD,
        aliases: ['photon', 'photon_boson', 'photon (gamma, u(1) wave)'],
    },
    'preset_gluon': {
        Renderer: GluonOctetRenderer,
        mode: 'layer_or_node',
        layerType: LAYER_TYPES.TENSION_FILAMENTS,
        aliases: ['gluon', 'gluon_octet', 'gluon (su(3) octet)'],
    },
    'preset_w_boson': {
        Renderer: WBosonRenderer,
        mode: 'layer_or_node',
        layerType: LAYER_TYPES.PROBABILITY_CLOUD,
        aliases: ['wboson', 'w_boson', 'w boson (charged weak)'],
    },
    'preset_z_boson': {
        Renderer: Z0BosonRenderer,
        mode: 'layer_or_node',
        layerType: LAYER_TYPES.PROBABILITY_CLOUD,
        aliases: ['zboson', 'z_boson', 'z0 boson (neutral weak)'],
    },
    'preset_higgs_boson': {
        Renderer: HiggsBosonRenderer,
        mode: 'layer_or_node',
        layerType: LAYER_TYPES.CURVATURE_WELL,
        aliases: ['higgsboson', 'higgs_boson', 'higgs boson (h0)'],
    },
    'preset_higgs_condensate': {
        Renderer: HiggsCondensateRenderer,
        mode: 'layer_or_node',
        layerType: LAYER_TYPES.CURVATURE_WELL,
        aliases: ['higgscondensate', 'higgs_condensate', 'higgs condensate (vev)'],
    },
    'preset_graviton': {
        Renderer: GravitonSpin2Renderer,
        mode: 'layer_or_node',
        layerType: LAYER_TYPES.CURVATURE_WELL,
        aliases: ['graviton', 'graviton_tensor', 'graviton (spin-2)'],
    },
    'preset_vacuum': {
        Renderer: VacuumFluctuationsRenderer,
        mode: 'layer_or_node',
        layerType: LAYER_TYPES.THERMAL_BATH,
        aliases: ['vacuumfluctuations', 'vacuum_foam', 'vacuum fluctuations'],
    },
    'preset_entanglement': {
        Renderer: EntanglementPairBellRenderer,
        mode: 'layer_or_node',
        layerType: LAYER_TYPES.ENTANGLEMENT_RINGS,
        aliases: ['entanglement', 'entanglement_pair', 'entanglement pair'],
    },
    'preset_ads_duality': {
        Renderer: AdsCftDualityNodeRenderer,
        mode: 'layer_or_node',
        layerType: LAYER_TYPES.ENTANGLEMENT_RINGS,
        aliases: ['ads_duality', 'ads/cft bulk-boundary'],
    },
});

const ALIAS_LOOKUP = new Map();
for (const [canonicalKey, entry] of Object.entries(WITIWYG_RENDERER_CATALOG)) {
    ALIAS_LOOKUP.set(canonicalKey.toLowerCase(), canonicalKey);
    for (const alias of entry.aliases || []) {
        ALIAS_LOOKUP.set(String(alias).toLowerCase().trim(), canonicalKey);
    }
}

export function resolveRendererSpec(entity) {
    if (!entity || typeof entity !== 'object') {
        return { key: 'observer_unclassified', Renderer: ObserverRenderer, mode: 'node', layerType: null };
    }

    const raw = entity.raw || entity.data || entity;
    const sectionHint = String(raw.section || raw.categoryGroup || '').trim();
    const nameRaw = String(raw.name || raw.label || '').toLowerCase().trim();

    if (nameRaw.includes('bulk-boundary correlator') && sectionHint.startsWith('1.2')) {
        return { key: 'pantry-correlator', ...WITIWYG_RENDERER_CATALOG['pantry-correlator'] };
    }
    if (nameRaw === 'chern-simons term' || (nameRaw.includes('chern-simons') && sectionHint.startsWith('1.3'))) {
        return { key: 'pantry-chern-simons-boundary', ...WITIWYG_RENDERER_CATALOG['pantry-chern-simons-boundary'] };
    }

    const candidates = [
        raw.presetId,
        raw.templateId,
        raw.pantryId,
        raw.extensions?.qftType,
        raw.species,
        raw.name,
        raw.label,
        raw.id,
    ];

    for (const candidate of candidates) {
        if (!candidate) continue;
        const normalized = String(candidate).toLowerCase().trim();
        const canonicalKey = ALIAS_LOOKUP.get(normalized);
        if (canonicalKey && WITIWYG_RENDERER_CATALOG[canonicalKey]) {
            return { key: canonicalKey, ...WITIWYG_RENDERER_CATALOG[canonicalKey] };
        }
    }

    return {
        key: 'observer_unclassified',
        Renderer: ObserverRenderer,
        mode: 'node',
        layerType: null,
    };
}

export function createEntityRenderer(group, entity, options = {}) {
    const spec = resolveRendererSpec(entity);
    const instance = new spec.Renderer(group, entity, options);
    return {
        key: spec.key,
        mode: spec.mode,
        layerType: spec.layerType,
        renderer: instance,
    };
}