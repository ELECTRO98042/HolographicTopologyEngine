import {
  createCanonicalModel,
  normalizeNode,
  normalizeEdge,
  PIPELINE_MODES,
} from './schema.js';
import {
  RENDER_MATH_REGISTRY,
  SubatomicNodeFactory,
  evaluateNodeFromSchema,
} from './rendermath/index.js';

export const FREESTYLE_PARTICLE_PRESETS = Object.freeze([
  {
    id: 'preset_electron',
    label: 'Electron (e-, Dirac)',
    species: 'electron',
    type: 'FIELD',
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
    type: 'FIELD',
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
    type: 'FIELD',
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
    type: 'FIELD',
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
    type: 'FIELD',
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
    type: 'TOPOLOGY',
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
    type: 'TOPOLOGY',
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
    type: 'FIELD',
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
    type: 'FIELD',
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
    type: 'FIELD',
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
    type: 'FIELD',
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
    type: 'POTENTIAL',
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
    type: 'POTENTIAL',
    charge: 0,
    spin: 0,
    extensions: { qftType: 'HIGGS_CONDENSATE', vev_gev: 246.22 },
  },
  {
    id: 'preset_graviton',
    label: 'Graviton (Spin-2 Tidal)',
    species: 'graviton',
    type: 'METRIC',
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
    type: 'FIELD',
    charge: 0,
    spin: 0,
    extensions: { qftType: 'VACUUM_FOAM' },
  },
  {
    id: 'preset_entanglement',
    label: 'Entanglement Pair (Bell)',
    species: 'entanglement',
    type: 'TOPOLOGY',
    charge: 0,
    spin: 0.5,
    extensions: { qftType: 'ENTANGLEMENT_PAIR' },
  },
  {
    id: 'preset_ads_duality',
    label: 'AdS/CFT Bulk-Boundary Node',
    species: 'ads_duality',
    type: 'TOPOLOGY',
    extensions: { qftType: 'ADS_DUALITY', u: 0.65, theta: 0.5 },
  },
]);

/**
 * Canonical Pantry drawer descriptors matching extendedPantryTemplates in deck_render.js.
 * Kept free of fabricated physical mass/charge constants; captures structural/model role only.
 */
export const PANTRY_DRAWER_TEMPLATES = Object.freeze([
  { id: 'pantry-btz', name: 'BTZ Rotating Black Hole', type: 'METRIC', species: 'btz_metric', roleWeight: 0.45 },
  { id: 'pantry-ads-bulk', name: 'Anti-de Sitter (AdS) Bulk', type: 'METRIC', species: 'ads_bulk', roleWeight: 0.45 },
  { id: 'pantry-ds-space', name: 'de Sitter (dS) Space', type: 'METRIC', species: 'ds_space', roleWeight: 0.42 },
  { id: 'pantry-reissner-nordstrom', name: 'Reissner-Nordström Charged BH', type: 'METRIC', species: 'reissner_nordstrom', roleWeight: 0.48 },
  { id: 'pantry-chern-simons', name: 'Chern-Simons Topological Term', type: 'TOPOLOGY', species: 'chern_simons', roleWeight: 0.32 },
  { id: 'pantry-yang-mills', name: 'Yang-Mills Instanton', type: 'FIELD', species: 'yang_mills', roleWeight: 0.28 },
  { id: 'pantry-maxwell-cs', name: 'Maxwell-Chern-Simons Field', type: 'FIELD', species: 'maxwell_cs', roleWeight: 0.25 },
  { id: 'pantry-higgs-potential', name: 'Scalar Higgs Potential', type: 'POTENTIAL', species: 'higgs_potential', roleWeight: 0.35 },
  { id: 'pantry-correlator', name: 'Bulk-Boundary Correlator', type: 'FIELD', species: 'correlator', roleWeight: 0.25 },
  { id: 'pantry-ryu-takayanagi', name: 'Ryu-Takayanagi Minimal Surface', type: 'TOPOLOGY', species: 'ryu_takayanagi', roleWeight: 0.34 },
  { id: 'pantry-entanglement-wedge', name: 'Entanglement Wedge Cross-Section', type: 'TOPOLOGY', species: 'entanglement_wedge', roleWeight: 0.32 },
  { id: 'pantry-modular-hamiltonian', name: 'Modular Hamiltonian Shell', type: 'POTENTIAL', species: 'modular_hamiltonian', roleWeight: 0.30 },
]);

function isFiniteNumber(val) {
  return typeof val === 'number' && Number.isFinite(val);
}

export function findMatchingPreset(node) {
  const speciesKey = String(node?.species || node?.particle || '').toLowerCase();
  const qftKey = String(node?.extensions?.qftType || '').toUpperCase();
  const pdg = node?.pdg_id;

  return (
    FREESTYLE_PARTICLE_PRESETS.find((p) => {
      if (isFiniteNumber(pdg) && isFiniteNumber(p.pdg_id) && p.pdg_id === pdg) {
        if (speciesKey && p.species.toLowerCase() === speciesKey) return true;
        if (!speciesKey) return true;
      }
      if (speciesKey && p.species.toLowerCase() === speciesKey) return true;
      if (qftKey && p.extensions?.qftType === qftKey) return true;
      return false;
    }) || null
  );
}

export function findMatchingPantryTemplate(node) {
  const idKey = String(node?.id || node?.templateId || node?.pantryId || '').toLowerCase();
  const speciesKey = String(node?.species || '').toLowerCase();
  const nameKey = String(node?.name || node?.label || '').toLowerCase();

  return (
    PANTRY_DRAWER_TEMPLATES.find((t) => {
      if (idKey && idKey.startsWith(t.id)) return true;
      if (speciesKey && t.species.toLowerCase() === speciesKey) return true;
      if (nameKey && nameKey.includes(t.name.toLowerCase().split(' (')[0])) return true;
      return false;
    }) || null
  );
}

/**
 * STAGE 0: Provenance-Tracked Property Resolution & Topological Inference
 * Never fabricates physical constants for unknown or pantry-only nodes; preserves explicit zeros.
 */
export function resolveNodePropertiesWithProvenance(node, allNodes = [], edges = [], context = {}) {
  const safeNode = node && typeof node === 'object' ? node : {};
  const preset = findMatchingPreset(safeNode);
  const pantryTemplate = findMatchingPantryTemplate(safeNode);

  const provenance = {
    mass: 'unresolved_neutral',
    charge: 'unresolved_neutral',
    spin: 'unresolved_neutral',
    energy: 'unresolved_neutral',
    role: 'unresolved_neutral',
  };

  let mass = null;
  if (isFiniteNumber(safeNode.mass)) {
    mass = safeNode.mass;
    provenance.mass = 'explicit';
  } else if (isFiniteNumber(safeNode.attrs?.mass) && safeNode.attrs?.massExplicit === true) {
    mass = safeNode.attrs.mass;
    provenance.mass = 'explicit';
  } else if (preset && isFiniteNumber(preset.mass)) {
    mass = preset.mass;
    provenance.mass = 'canonical_preset';
  }

  let charge = null;
  if (isFiniteNumber(safeNode.charge)) {
    charge = safeNode.charge;
    provenance.charge = 'explicit';
  } else if (preset && isFiniteNumber(preset.charge)) {
    charge = preset.charge;
    provenance.charge = 'canonical_preset';
  }

  let spin = null;
  if (isFiniteNumber(safeNode.spin)) {
    spin = safeNode.spin;
    provenance.spin = 'explicit';
  } else if (preset && isFiniteNumber(preset.spin)) {
    spin = preset.spin;
    provenance.spin = 'canonical_preset';
  }

  let energy = null;
  if (isFiniteNumber(safeNode.energy)) {
    energy = safeNode.energy;
    provenance.energy = 'explicit';
  } else if (preset && isFiniteNumber(preset.energy)) {
    energy = preset.energy;
    provenance.energy = 'canonical_preset';
  } else if (preset && isFiniteNumber(preset.extensions?.vev_gev)) {
    energy = preset.extensions.vev_gev;
    provenance.energy = 'canonical_preset';
  }

  const nodeId = String(safeNode.id ?? '');
  const degree = Array.isArray(edges)
    ? edges.filter((e) => String(e.source) === nodeId || String(e.target) === nodeId).length
    : 0;

  let role = 'unresolved_neutral';
  if (preset) {
    role = 'canonical_preset';
  } else if (
    pantryTemplate ||
    degree > 0 ||
    safeNode.type === 'METRIC' ||
    safeNode.type === 'POTENTIAL' ||
    context?.metricSpec ||
    context?.domainBounds
  ) {
    role = 'relational_inferred';
  }
  provenance.role = role;

  const quantum = {
    ...(preset?.quantum || {}),
    ...(safeNode.quantum && typeof safeNode.quantum === 'object' ? safeNode.quantum : {}),
  };
  const extensions = {
    ...(preset?.extensions || {}),
    ...(safeNode.extensions && typeof safeNode.extensions === 'object' ? safeNode.extensions : {}),
  };

  const resolved = {
    ...safeNode,
    type: safeNode.type || preset?.type || pantryTemplate?.type || 'TOPOLOGY',
    species: safeNode.species || preset?.species || pantryTemplate?.species || 'generic',
    mass,
    charge,
    spin,
    energy,
    quantum,
    extensions,
    _degree: degree,
    _pantryRoleWeight: pantryTemplate?.roleWeight ?? 0,
    _propertyProvenance: provenance,
  };

  resolved.mathMetrics = evaluateNodeFromSchema(resolved);
  return resolved;
}

/**
 * STAGE 1: Property Dominance & Pairwise Force Coupling
 */
export function computeNodeDominance(node) {
  const prov = node?._propertyProvenance || {};
  const hasPhysicalGround =
    prov.mass === 'explicit' ||
    prov.mass === 'canonical_preset' ||
    prov.charge === 'explicit' ||
    prov.charge === 'canonical_preset' ||
    prov.energy === 'explicit' ||
    prov.energy === 'canonical_preset' ||
    prov.role === 'canonical_preset';

  const hasRelationalGround =
    prov.role === 'relational_inferred' ||
    (node?._degree || 0) > 0 ||
    (node?._pantryRoleWeight || 0) > 0;

  if (!hasPhysicalGround && !hasRelationalGround) {
    return 0.05;
  }

  const massScore =
    isFiniteNumber(node?.mass) && node.mass > 0
      ? Math.min(1.0, Math.log10(1 + node.mass * 10) / 2.2)
      : 0;
  const energyScore =
    isFiniteNumber(node?.energy) && node.energy > 0
      ? Math.min(0.8, Math.log10(1 + node.energy) / 3.0)
      : 0;
  const chargeScore = isFiniteNumber(node?.charge)
    ? Math.min(0.6, Math.abs(node.charge) * 0.45)
    : 0;
  const pantryBonus = Number(node?._pantryRoleWeight || 0);
  const typeBonus =
    node?.type === 'METRIC' || node?.species === 'graviton'
      ? 0.4
      : node?.type === 'POTENTIAL' || node?.species === 'higgsCondensate'
        ? 0.3
        : node?.type === 'TOPOLOGY'
          ? 0.2
          : 0.1;
  const degreeBonus = Math.min(0.4, (node?._degree || 0) * 0.12);

  const confidenceScale = hasPhysicalGround ? 1.0 : 0.5;
  return Number(
    ((massScore + energyScore + chargeScore + pantryBonus + typeBonus + degreeBonus) * confidenceScale).toFixed(4)
  );
}

export function computePairwiseCoupling(a, b) {
  const domA = computeNodeDominance(a);
  const domB = computeNodeDominance(b);
  const qA = isFiniteNumber(a?.charge) ? a.charge : 0;
  const qB = isFiniteNumber(b?.charge) ? b.charge : 0;

  const isConfinedPair =
    ['quark', 'quarkTriad', 'gluon', 'hadron'].includes(a?.species) &&
    ['quark', 'quarkTriad', 'gluon', 'hadron'].includes(b?.species);

  const isEntangledOrDual =
    ['entanglement', 'ads_duality', 'ryu_takayanagi', 'entanglement_wedge', 'correlator'].includes(
      a?.species
    ) ||
    ['entanglement', 'ads_duality', 'ryu_takayanagi', 'entanglement_wedge', 'correlator'].includes(
      b?.species
    );

  let polarity = 0.15;
  if (isConfinedPair || isEntangledOrDual) {
    polarity = 0.85;
  } else if (qA !== 0 && qB !== 0) {
    polarity = qA * qB < 0 ? 0.65 : -0.55;
  } else {
    polarity = 0.2 * Math.min(1, domA + domB);
  }

  const strength = Math.max(0.05, (domA + domB) * 0.5 * (0.5 + Math.abs(polarity)));
  const equilibriumRadius = isConfinedPair ? 3.5 : isEntangledOrDual ? 5.0 : 7.0;

  return { strength, polarity, equilibriumRadius };
}

/**
 * STAGE 2: Closed-Boundary Containment & Deterministic Structural Relaxation
 */
export function runDeterministicSettlementPass(
  rawNodes = [],
  rawEdges = [],
  {
    domainBounds = null,
    referenceFrame = 'lab_inertial',
    metricSpec = null,
    iterations = 36,
    damping = 0.25,
    enforcePoincareZ = true,
  } = {}
) {
  const normalizedEdges = (Array.isArray(rawEdges) ? rawEdges : []).map((e, idx) =>
    normalizeEdge(e, idx)
  );

  const working = (Array.isArray(rawNodes) ? rawNodes : []).map((n, idx) => {
    const pos = Array.isArray(n.position)
      ? { x: n.position[0] ?? 0, y: n.position[1] ?? 0, z: n.position[2] ?? 0 }
      : { x: n.x ?? 0, y: n.y ?? 0, z: n.z ?? 0 };
    const resolved = resolveNodePropertiesWithProvenance(
      { ...n, x: pos.x, y: pos.y, z: pos.z },
      rawNodes,
      normalizedEdges,
      { domainBounds, referenceFrame, metricSpec }
    );
    return {
      ...resolved,
      _idx: idx,
      _dom: computeNodeDominance(resolved),
      x: isFiniteNumber(Number(pos.x)) ? Number(pos.x) : 0,
      y: isFiniteNumber(Number(pos.y)) ? Number(pos.y) : 0,
      z: isFiniteNumber(Number(pos.z)) ? Number(pos.z) : 0,
    };
  });

  const maxDom = Math.max(0.05, ...working.map((n) => n._dom));

  for (let iter = 0; iter < iterations; iter++) {
    const stepScale = damping * (1 - iter / (iterations * 1.25));
    const forces = working.map(() => ({ fx: 0, fy: 0, fz: 0 }));

    for (let i = 0; i < working.length; i++) {
      const a = working[i];
      if (a.locked) continue;

      const dominanceRatio = a._dom / maxDom;
      const targetCenterPull = dominanceRatio > 0.7 ? 0.08 * dominanceRatio : 0.015;
      forces[i].fx += -a.x * targetCenterPull;
      forces[i].fy += -a.y * targetCenterPull;
      forces[i].fz += -a.z * targetCenterPull;

      for (let j = i + 1; j < working.length; j++) {
        const b = working[j];
        const dx = b.x - a.x;
        const dy = b.y - a.y;
        const dz = b.z - a.z;
        const dist = Math.max(0.25, Math.hypot(dx, dy, dz));
        const nx = dx / dist;
        const ny = dy / dist;
        const nz = dz / dist;

        const { strength, polarity, equilibriumRadius } = computePairwiseCoupling(a, b);
        const delta = dist - equilibriumRadius;
        const mag = polarity * delta * strength * 0.12;

        if (!a.locked) {
          forces[i].fx += nx * mag;
          forces[i].fy += ny * mag;
          forces[i].fz += nz * mag;
        }
        if (!b.locked) {
          forces[j].fx -= nx * mag;
          forces[j].fy -= ny * mag;
          forces[j].fz -= nz * mag;
        }
      }
    }

    for (let i = 0; i < working.length; i++) {
      const node = working[i];
      if (node.locked) continue;

      node.x = Number((node.x + forces[i].fx * stepScale).toFixed(4));
      node.y = Number((node.y + forces[i].fy * stepScale).toFixed(4));
      node.z = Number((node.z + forces[i].fz * stepScale).toFixed(4));

      if (domainBounds && typeof domainBounds === 'object') {
        const limitX = isFiniteNumber(domainBounds.x) ? Math.abs(domainBounds.x) : 25;
        const limitY = isFiniteNumber(domainBounds.y) ? Math.abs(domainBounds.y) : 25;
        const limitZ = isFiniteNumber(domainBounds.z) ? Math.abs(domainBounds.z) : 25;
        node.x = Math.max(-limitX, Math.min(limitX, node.x));
        node.y = Math.max(-limitY, Math.min(limitY, node.y));
        node.z = Math.max(-limitZ, Math.min(limitZ, node.z));
      }

      if (enforcePoincareZ && (node.type === 'METRIC' || node.species === 'graviton')) {
        node.z = Math.max(0.1, node.z);
      }

      node.position = [node.x, node.y, node.z];
    }
  }

  return {
    nodes: working,
    edges: normalizedEdges,
    referenceFrame,
  };
}

/**
 * STAGE 3: Precedence-Ordered Tether Alignment & Formation
 */
export function rankAndAlignCandidateTethers(nodes = [], edges = [], targetNodeId = null) {
  const nodeMap = new Map(nodes.map((n) => [String(n.id), n]));
  const existingSet = new Set(
    (edges || []).map((e) => `${String(e.source)}::${String(e.target)}`)
  );

  const candidates = [];
  for (let i = 0; i < nodes.length; i++) {
    for (let j = i + 1; j < nodes.length; j++) {
      const a = nodes[i];
      const b = nodes[j];
      if (targetNodeId && String(a.id) !== String(targetNodeId) && String(b.id) !== String(targetNodeId)) {
        continue;
      }
      const keyAB = `${String(a.id)}::${String(b.id)}`;
      const keyBA = `${String(b.id)}::${String(a.id)}`;
      const alreadyLinked = existingSet.has(keyAB) || existingSet.has(keyBA);
      const coupling = computePairwiseCoupling(a, b);
      const precedenceScore = Number(
        (computeNodeDominance(a) + computeNodeDominance(b) + coupling.strength).toFixed(4)
      );

      candidates.push({
        sourceId: String(a.id),
        targetId: String(b.id),
        sourceNode: a,
        targetNode: b,
        alreadyLinked,
        precedenceScore,
        coupling,
      });
    }
  }

  candidates.sort((x, y) => y.precedenceScore - x.precedenceScore);

  const alignedNodes = nodes.map((n) => ({ ...n }));
  const alignedMap = new Map(alignedNodes.map((n) => [String(n.id), n]));

  for (const item of candidates) {
    const src = alignedMap.get(item.sourceId);
    const tgt = alignedMap.get(item.targetId);
    if (!src || !tgt) continue;

    const dx = tgt.x - src.x;
    const dy = tgt.y - src.y;
    const dz = tgt.z - src.z;
    const dist = Math.max(0.001, Math.hypot(dx, dy, dz));
    const desired = item.coupling.equilibriumRadius;
    const adjust = ((dist - desired) / dist) * 0.15;

    if (!src.locked && computeNodeDominance(src) < computeNodeDominance(tgt)) {
      src.x = Number((src.x + dx * adjust).toFixed(4));
      src.y = Number((src.y + dy * adjust).toFixed(4));
      src.z = Number((src.z + dz * adjust).toFixed(4));
      src.position = [src.x, src.y, src.z];
    } else if (!tgt.locked && computeNodeDominance(tgt) < computeNodeDominance(src)) {
      tgt.x = Number((tgt.x - dx * adjust).toFixed(4));
      tgt.y = Number((tgt.y - dy * adjust).toFixed(4));
      tgt.z = Number((tgt.z - dz * adjust).toFixed(4));
      tgt.position = [tgt.x, tgt.y, tgt.z];
    }
  }

  return {
    orderedCandidates: candidates,
    alignedNodes,
    nodeMap,
  };
}

/**
 * STAGE 4: Commit Hand-Off & Equilibrium-Locked Release Invariant
 */
export function buildSettledCommitPayload(nodes = [], edges = [], meta = {}) {
  const settled = runDeterministicSettlementPass(nodes, edges, {
    domainBounds: meta.domainBounds ?? null,
    referenceFrame: meta.referenceFrame ?? 'lab_inertial',
    metricSpec: meta.metricSpec ?? null,
    iterations: meta.iterations ?? 36,
  });
  const { orderedCandidates, alignedNodes } = rankAndAlignCandidateTethers(
    settled.nodes,
    settled.edges
  );

  return createCanonicalModel({
    modelId: meta.modelId ?? `settled_${Date.now()}`,
    title: meta.title ?? 'Settled Freestyle Model',
    mode: meta.mode ?? PIPELINE_MODES.LIVE,
    referenceFrame: meta.referenceFrame ?? 'lab_inertial',
    domainBounds: meta.domainBounds,
    nodes: alignedNodes,
    edges: settled.edges,
    metricSpec: meta.metricSpec ?? null,
    stateManifoldSpec: meta.stateManifoldSpec ?? null,
    extensions: {
      ...(meta.extensions || {}),
      settlement: {
        stageCompleted: 4,
        equilibriumLocked: true,
        tetherPrecedenceOrder: orderedCandidates.map((c) => ({
          sourceId: c.sourceId,
          targetId: c.targetId,
          precedenceScore: c.precedenceScore,
          alreadyLinked: c.alreadyLinked,
        })),
      },
    },
  });
}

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

    const settled = runDeterministicSettlementPass(model.nodes, model.edges, {
      domainBounds: model.domain_bounds,
      referenceFrame: model.reference_frame,
      metricSpec: model.metric_spec,
    });

    return {
      model: { ...model, nodes: settled.nodes, edges: settled.edges },
      educational: parsed?.educational ?? null,
      evaluations: settled.nodes.map((node) => ({
        nodeId: node.id,
        species: node.species,
        provenance: node._propertyProvenance,
        dominance: node._dom,
        metrics: node.mathMetrics,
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

    const settled = runDeterministicSettlementPass(nodes, normalizedEdges, { referenceFrame });

    return createCanonicalModel({
      modelId: `freestyle_${Date.now()}`,
      title,
      mode: PIPELINE_MODES.LIVE,
      referenceFrame,
      nodes: settled.nodes,
      edges: settled.edges,
    });
  }

  spawnThreeGroupForNode(node, createGroupFn) {
    const group = typeof createGroupFn === 'function' ? createGroupFn(node) : null;
    if (!group) return null;
    group.userData = group.userData || {};
    group.userData.schemaNode = node;
    group.userData.physicsMetrics = node.mathMetrics || evaluateNodeFromSchema(node);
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