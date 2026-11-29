import {
  createCanonicalModel,
  normalizeNode,
  normalizeEdge,
  PIPELINE_MODES,
} from '../physics/schema.js';
import {
  RENDER_MATH_REGISTRY,
  SubatomicNodeFactory,
  evaluateNodeFromSchema,
} from '../physics/rendermath/index.js';

export const FREESTYLE_PARTICLE_PRESETS = Object.freeze([
  {
    id: 'preset_electron',
    label: 'Electron (e-, Dirac)',
    species: 'electron',
    pdg_id: 11,
    charge: -1,
    spin: 0.5,
    mass: 0.00051099895,
    quantum: { lepton_number: 1, baryon_number: 0, isospin: -0.5, hypercharge: -1 },
    extensions: { qftType: 'ELECTRON_DIRAC', chargeSign: -1 },
  },
  {
    id: 'preset_muon',
    label: 'Muon (mu-, Gen 2)',
    species: 'muon',
    pdg_id: 13,
    charge: -1,
    spin: 0.5,
    mass: 0.1056583755,
    quantum: { lepton_number: 1, baryon_number: 0, isospin: -0.5, hypercharge: -1 },
    extensions: { qftType: 'MUON_LEPTON', chargeSign: -1 },
  },
  {
    id: 'preset_tau',
    label: 'Tau (tau-, Gen 3)',
    species: 'tau',
    pdg_id: 15,
    charge: -1,
    spin: 0.5,
    mass: 1.77686,
    quantum: { lepton_number: 1, baryon_number: 0, isospin: -0.5, hypercharge: -1 },
    extensions: { qftType: 'TAU_LEPTON', chargeSign: -1 },
  },
  {
    id: 'preset_neutrino',
    label: 'Neutrino (PMNS Oscillation)',
    species: 'neutrino',
    pdg_id: 14,
    charge: 0,
    spin: 0.5,
    energy: 0.6,
    quantum: { lepton_number: 1, baryon_number: 0, isospin: 0.5, hypercharge: -1 },
    extensions: { qftType: 'NEUTRINO_FLAVOR', flavor: 'muon', baselineKm: 295, energyGeV: 0.6 },
  },
  {
    id: 'preset_quark',
    label: 'Quark (Color / Confinement)',
    species: 'quark',
    pdg_id: 2,
    charge: 2 / 3,
    spin: 0.5,
    mass: 0.00216,
    quantum: { color_charge: 'red', baryon_number: 1 / 3, lepton_number: 0, isospin: 0.5 },
    extensions: { qftType: 'QUARK_FLAVOR', flavor: 'up', confinementRadiusFm: 1.0 },
  },
  {
    id: 'preset_quark_triad',
    label: 'Quark Triad (R/G/B Bag)',
    species: 'quarkTriad',
    pdg_id: 2212,
    charge: 1,
    spin: 0.5,
    quantum: { color_charge: 'neutral_rgb', baryon_number: 1, lepton_number: 0 },
    extensions: { qftType: 'QUARK_TRIAD' },
  },
  {
    id: 'preset_hadron',
    label: 'Hadron (Proton / Meson / Baryon)',
    species: 'hadron',
    pdg_id: 2212,
    charge: 1,
    spin: 0.5,
    mass: 0.938272088,
    quantum: { baryon_number: 1, lepton_number: 0, isospin: 0.5 },
    extensions: { qftType: 'HADRON_COMPOSITE', hadron: 'proton' },
  },
  {
    id: 'preset_photon',
    label: 'Photon (gamma, E/B Wave)',
    species: 'photon',
    pdg_id: 22,
    charge: 0,
    spin: 1,
    mass: 0,
    quantum: { baryon_number: 0, lepton_number: 0 },
    extensions: { qftType: 'PHOTON_BOSON' },
  },
  {
    id: 'preset_gluon',
    label: 'Gluon (Octet Flux)',
    species: 'gluon',
    pdg_id: 21,
    charge: 0,
    spin: 1,
    mass: 0,
    quantum: { color_charge: 'r_bbar', baryon_number: 0, lepton_number: 0 },
    extensions: { qftType: 'GLUON_OCTET', basisIndex: 0, couplingAlphaS: 0.118 },
  },
  {
    id: 'preset_w_boson',
    label: 'W Boson (Charged Weak)',
    species: 'wBoson',
    pdg_id: 24,
    charge: 1,
    spin: 1,
    mass: 80.3692,
    quantum: { baryon_number: 0, lepton_number: 0 },
    extensions: { qftType: 'W_BOSON', chargeSign: 1 },
  },
  {
    id: 'preset_z_boson',
    label: 'Z0 Boson (Neutral Weak)',
    species: 'zBoson',
    pdg_id: 23,
    charge: 0,
    spin: 1,
    mass: 91.1876,
    quantum: { baryon_number: 0, lepton_number: 0 },
    extensions: { qftType: 'Z_BOSON' },
  },
  {
    id: 'preset_higgs_boson',
    label: 'Higgs Boson (H0 Excitation)',
    species: 'higgsBoson',
    pdg_id: 25,
    charge: 0,
    spin: 0,
    mass: 125.25,
    extensions: { qftType: 'HIGGS_BOSON', excitation: 1.0 },
  },
  {
    id: 'preset_higgs_condensate',
    label: 'Higgs Condensate (VEV Aura)',
    species: 'higgsCondensate',
    charge: 0,
    spin: 0,
    extensions: { qftType: 'HIGGS_CONDENSATE', vev_gev: 246.22 },
  },
  {
    id: 'preset_graviton',
    label: 'Graviton (Spin-2 Tidal)',
    species: 'graviton',
    pdg_id: 39,
    charge: 0,
    spin: 2,
    mass: 0,
    extensions: { qftType: 'GRAVITON_TENSOR' },
  },
  {
    id: 'preset_vacuum',
    label: 'Vacuum Fluctuations (Zero-Point)',
    species: 'vacuumFluctuations',
    charge: 0,
    spin: 0,
    extensions: { qftType: 'VACUUM_FOAM' },
  },
  {
    id: 'preset_entanglement',
    label: 'Entanglement Pair (Bell)',
    species: 'entanglement',
    charge: 0,
    spin: 0.5,
    extensions: { qftType: 'ENTANGLEMENT_PAIR' },
  },
  {
    id: 'preset_ads_duality',
    label: 'AdS/CFT Bulk-Boundary Node',
    species: 'ads_duality',
    extensions: { qftType: 'ADS_DUALITY', u: 0.65, theta: 0.5 },
  },
]);

export class FreestyleParticleDeckController {
  constructor(nodeFactory = new SubatomicNodeFactory()) {
    this.nodeFactory = nodeFactory;
  }

  createNodeFromPreset(presetId, overrides = {}, index = 0) {
    const preset =
      FREESTYLE_PARTICLE_PRESETS.find((p) => p.id === presetId) ||
      FREESTYLE_PARTICLE_PRESETS[0];

    return normalizeNode(
      {
        ...preset,
        ...overrides,
        id: overrides.id ?? `${preset.species}_${Date.now()}_${index}`,
        quantum: { ...(preset.quantum || {}), ...(overrides.quantum || {}) },
        extensions: { ...(preset.extensions || {}), ...(overrides.extensions || {}) },
      },
      index
    );
  }

  importReferenceModelJson(rawJson, referenceFrameOverride = null) {
    const parsed = typeof rawJson === 'string' ? JSON.parse(rawJson) : rawJson;
    const model = createCanonicalModel({
      modelId: parsed?.model_id ?? 'imported_reference_model',
      title: parsed?.title ?? 'Imported Particle Reference Model',
      mode: parsed?.mode ?? PIPELINE_MODES.BENCHMARK_SYNTHETIC,
      referenceFrame: referenceFrameOverride ?? parsed?.reference_frame ?? 'lab_inertial',
      units: parsed?.units,
      domainBounds: parsed?.domain_bounds,
      nodes: Array.isArray(parsed?.nodes) ? parsed.nodes : [],
      edges: Array.isArray(parsed?.edges) ? parsed.edges : [],
      metricSpec: parsed?.metric_spec ?? null,
      stateManifoldSpec: parsed?.state_manifold_spec ?? null,
      extensions: {
        ...(parsed?.extensions || {}),
        educational: parsed?.educational ?? null,
      },
    });

    return {
      model,
      educational: parsed?.educational ?? null,
      evaluations: model.nodes.map((node) => ({
        nodeId: node.id,
        species: node.species,
        metrics: evaluateNodeFromSchema(node),
      })),
    };
  }

  buildModelFromCustomNodes(customSpecs, { title = 'Freestyle Custom Model', referenceFrame = 'lab_inertial', edges = [] } = {}) {
    const nodes = (Array.isArray(customSpecs) ? customSpecs : []).map((spec, idx) => {
      if (spec.presetId) {
        return this.createNodeFromPreset(spec.presetId, spec, idx);
      }
      return normalizeNode(spec, idx);
    });

    const normalizedEdges = (Array.isArray(edges) ? edges : []).map((edge, idx) =>
      normalizeEdge(edge, idx)
    );

    return createCanonicalModel({
      modelId: `freestyle_${Date.now()}`,
      title,
      mode: PIPELINE_MODES.LIVE,
      referenceFrame,
      nodes,
      edges: normalizedEdges,
    });
  }

  spawnThreeGroupForNode(node, createGroupFn) {
    const group = typeof createGroupFn === 'function' ? createGroupFn(node) : null;
    if (!group) return null;
    group.userData = group.userData || {};
    group.userData.schemaNode = node;
    group.userData.physicsMetrics = evaluateNodeFromSchema(node);
    this.nodeFactory.attachRenderer(
      group,
      node.extensions?.qftType || node.species
    );
    return group;
  }

  listAvailableRegistryKeys() {
    return Object.keys(RENDER_MATH_REGISTRY);
  }
}