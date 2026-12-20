/**
 * renderer_identity.js
 * Single source of truth for mapping a node/entity to a WITIWYG custom renderer.
 *
 * Goals:
 * - Hard-wire the 40 deck/HUD objects (pantry + presets) to their WITIWYG renderer.
 * - Preserve explicit identity through import/export/commit.
 * - For imported models with missing IDs, DEDUCE a renderer from physics/name/formula.
 * - Fall back to observer_unclassified ONLY when no safe deduction exists.
 */
import { WITIWYG_RENDERER_CATALOG, resolveRendererSpec as resolveCatalogSpec } from './renderer_registry.js';

export const RENDERER_IDENTITY_FIELDS = Object.freeze([
  'presetId',
  'templateId',
  'pantryId',
  'rendererKey',
  'rendererId',
  'qftType',
  'species',
  'particle',
  'pdg_id',
  'charge',
  'spin',
  'mass',
  'energy',
  'quantum',
  'extensions',
  'formula',
  'category',
  'tier',
]);

function norm(v) {
  return String(v ?? '').trim().toLowerCase();
}

function normKey(v) {
  return norm(v).replace(/[\s-]+/g, '_');
}

function pick(...vals) {
  for (const v of vals) {
    if (v === undefined || v === null) continue;
    const s = String(v).trim();
    if (s) return v;
  }
  return undefined;
}

function num(v) {
  const n = Number(v);
  return Number.isFinite(n) ? n : undefined;
}

// Explicit pantry/template mapping (deck drag payload -> canonical renderer key).
const PANTRY_TEMPLATE_TO_RENDERER = Object.freeze({
  // 1.1 Spacetime metrics
  'pantry-minkowski': 'pantry-minkowski',
  'pantry-schwarzschild': 'pantry-schwarzschild',
  'pantry-kerr': 'pantry-kerr',
  'pantry-flrw': 'pantry-flrw',
  'pantry-btz': 'pantry-btz',
  'pantry-ads-bulk': 'pantry-ads-bulk',
  'pantry-ds-space': 'pantry-ds-space',
  'pantry-reissner-nordstrom': 'pantry-reissner-nordstrom',
  // 1.2 Gauge & potentials
  'pantry-abelian-u1': 'pantry-abelian-u1',
  'pantry-non-abelian-su2': 'pantry-non-abelian-su2',
  'pantry-yang-mills-su3': 'pantry-yang-mills-su3',
  'pantry-higgs-scalar-field': 'pantry-higgs-scalar-field',
  'pantry-correlator': 'pantry-correlator',
  'pantry-chern-simons': 'pantry-chern-simons',
  'pantry-yang-mills': 'pantry-yang-mills',
  'pantry-maxwell-cs': 'pantry-maxwell-cs',
  'pantry-higgs-potential': 'pantry-higgs-potential',
  // 1.3 Span & boundaries
  'pantry-ads-cft-boundary': 'pantry-ads-cft-boundary',
  'pantry-chern-simons-boundary': 'pantry-chern-simons-boundary',
  'pantry-correlator-span': 'pantry-correlator-span',
  'pantry-ryu-takayanagi': 'pantry-ryu-takayanagi',
  'pantry-entanglement-wedge': 'pantry-entanglement-wedge',
  'pantry-modular-hamiltonian': 'pantry-modular-hamiltonian',
});

// QFT / species explicit mapping (spawn presets + imported particle models).
const QFT_TO_RENDERER = Object.freeze({
  ELECTRON_DIRAC: 'preset_electron',
  MUON_LEPTON: 'preset_muon',
  TAU_LEPTON: 'preset_tau',
  NEUTRINO_FLAVOR: 'preset_neutrino',
  QUARK_FLAVOR: 'preset_quark',
  QUARK_TRIAD: 'preset_quark_triad',
  HADRON_COMPOSITE: 'preset_hadron',
  PHOTON_BOSON: 'preset_photon',
  GLUON_OCTET: 'preset_gluon',
  W_BOSON: 'preset_w_boson',
  Z_BOSON: 'preset_z_boson',
  HIGGS_BOSON: 'preset_higgs_boson',
  HIGGS_CONDENSATE: 'preset_higgs_condensate',
  GRAVITON_TENSOR: 'preset_graviton',
  VACUUM_FOAM: 'preset_vacuum',
  ENTANGLEMENT_PAIR: 'preset_entanglement',
  ADS_DUALITY: 'preset_ads_duality',
});

const SPECIES_TO_RENDERER = Object.freeze({
  electron: 'preset_electron',
  muon: 'preset_muon',
  tau: 'preset_tau',
  neutrino: 'preset_neutrino',
  quark: 'preset_quark',
  quarktriad: 'preset_quark_triad',
  hadron: 'preset_hadron',
  photon: 'preset_photon',
  gluon: 'preset_gluon',
  wboson: 'preset_w_boson',
  w_boson: 'preset_w_boson',
  zboson: 'preset_z_boson',
  z_boson: 'preset_z_boson',
  higgsboson: 'preset_higgs_boson',
  higgs_boson: 'preset_higgs_boson',
  higgscondensate: 'preset_higgs_condensate',
  higgs_condensate: 'preset_higgs_condensate',
  graviton: 'preset_graviton',
  vacuumfluctuations: 'preset_vacuum',
  vacuum_foam: 'preset_vacuum',
  entanglement: 'preset_entanglement',
  ads_duality: 'preset_ads_duality',
});

/**
 * Extract a stable renderer identity from any node-ish object.
 * This is what the deck should store on node.data and what the normalizer/HUD should preserve.
 */
export function extractRendererIdentity(source = {}) {
  const raw = source?.raw || source?.data || source || {};
  const ext = raw.extensions || raw.ext || {};
  const quantum = raw.quantum || {};
  const id = pick(raw.presetId, raw.templateId, raw.pantryId, raw.id, source?.id);
  const qftType = pick(raw.qftType, ext.qftType, raw.qft_type, ext.qft_type);
  const species = pick(raw.species, raw.particle, ext.species);
  const name = pick(raw.name, raw.label, source?.name);

  // Canonicalize known IDs.
  const idNorm = norm(id);
  const pantryKey = PANTRY_TEMPLATE_TO_RENDERER[idNorm] ? idNorm : undefined;
  const presetKey = idNorm.startsWith('preset_') ? idNorm : undefined;

  return pruneUndefined({
    presetId: presetKey || (qftType && QFT_TO_RENDERER[String(qftType).toUpperCase()]) || (species && SPECIES_TO_RENDERER[normKey(species)]),
    templateId: pantryKey,
    pantryId: pantryKey,
    qftType: qftType ? String(qftType).toUpperCase() : undefined,
    species: species ? String(species) : undefined,
    rendererKey: pick(raw.rendererKey, raw.rendererId, ext.rendererKey),
    pdg_id: num(pick(raw.pdg_id, raw.pdg, ext.pdg_id)),
    charge: num(pick(raw.charge, raw.em, ext.charge)),
    spin: num(pick(raw.spin, quantum.spin, ext.spin)),
    mass: num(pick(raw.mass, raw.energy, ext.mass)),
    formula: pick(raw.formula, raw.equation),
    name,
    type: pick(raw.type, raw.category),
    tier: pick(raw.tier),
  });
}

function pruneUndefined(obj) {
  const out = {};
  for (const [k, v] of Object.entries(obj)) {
    if (v !== undefined) out[k] = v;
  }
  return out;
}

function hasAny(obj, keys) {
  return keys.some((k) => obj[k] !== undefined && obj[k] !== null && String(obj[k]).trim() !== '');
}

/**
 * Deductive resolver for imported/untyped nodes.
 * Returns a canonical renderer key or null.
 */
export function inferRendererKey(entity = {}) {
  const raw = entity?.raw || entity?.data || entity || {};
  const ext = raw.extensions || {};
  const q = raw.quantum || {};
  const name = norm(pick(raw.name, raw.label, raw.id));
  const formula = norm(pick(raw.formula, raw.equation));
  const type = norm(raw.type);
  const tier = norm(raw.tier);
  const species = normKey(pick(raw.species, raw.particle, ext.species));
  const qft = String(pick(raw.qftType, ext.qftType) || '').toUpperCase();
  const charge = num(pick(raw.charge, raw.em));
  const spin = num(pick(raw.spin, q.spin));
  const mass = num(pick(raw.mass, raw.energy));
  const pdg = num(pick(raw.pdg_id, raw.pdg));
  const hay = `${name} ${formula} ${species} ${qft}`;

  // 1) Explicit IDs / qft / species
  const explicitId = norm(pick(raw.presetId, raw.templateId, raw.pantryId, raw.id));
  if (explicitId && PANTRY_TEMPLATE_TO_RENDERER[explicitId]) return explicitId;
  if (explicitId && WITIWYG_RENDERER_CATALOG[explicitId]) return explicitId;
  if (qft && QFT_TO_RENDERER[qft]) return QFT_TO_RENDERER[qft];
  if (species && SPECIES_TO_RENDERER[species]) return SPECIES_TO_RENDERER[species];
  if (pdg === 11) return 'preset_electron';
  if (pdg === 13) return 'preset_muon';
  if (pdg === 15) return 'preset_tau';
  if (pdg === 22) return 'preset_photon';
  if (pdg === 21) return 'preset_gluon';
  if (pdg === 24) return 'preset_w_boson';
  if (pdg === 23) return 'preset_z_boson';
  if (pdg === 25) return 'preset_higgs_boson';
  if (pdg === 39) return 'preset_graviton';

  // 2) Name/formula keyword inference (safe, specific-first)
  if (/(reissner|rn\b|r_n\b)/.test(hay)) return 'pantry-reissner-nordstrom';
  if (/(schwarzschild)/.test(hay)) return 'pantry-schwarzschild';
  if (/(kerr)/.test(hay)) return 'pantry-kerr';
  if (/(btz)/.test(hay)) return 'pantry-btz';
  if (/(flrw|friedmann|robertson|walker|cosmolog)/.test(hay)) return 'pantry-flrw';
  if (/(de\s*sitter|\bds\b)/.test(hay)) return 'pantry-ds-space';
  if (/(anti-?de\s*sitter|\bads\b).*bulk|ads\s*bulk/.test(hay)) return 'pantry-ads-bulk';
  if (/(minkowski|flat\s*metric|eta_?mu)/.test(hay)) return 'pantry-minkowski';

  if (/(chern.?simons).*(boundary|term)/.test(hay) || (name.includes('chern-simons term') && tier !== 'field')) return 'pantry-chern-simons-boundary';
  if (/(chern.?simons)/.test(hay)) return 'pantry-chern-simons';
  if (/(ryu.?takayanagi|\brt\b|minimal\s*surface)/.test(hay)) return 'pantry-ryu-takayanagi';
  if (/(entanglement\s*wedge|wedge\s*cross)/.test(hay)) return 'pantry-entanglement-wedge';
  if (/(modular\s*hamiltonian)/.test(hay)) return 'pantry-modular-hamiltonian';
  if (/(bulk.?boundary\s*correlator)/.test(hay) && /(boundary|span)/.test(hay)) return 'pantry-correlator-span';
  if (/(bulk.?boundary\s*correlator)/.test(hay) && /(gauge|field|potential)/.test(hay)) return 'pantry-correlator';
  if (/(bulk.?boundary\s*correlator)/.test(hay)) return 'pantry-correlator-span';
  if (/(ads.?cft).*(boundary|shell)/.test(hay) || /boundary\s*shell/.test(hay)) return 'pantry-ads-cft-boundary';
  if (/(ads.?cft|holographic\s*duality|bulk.?boundary\s*duality)/.test(hay)) return 'preset_ads_duality';

  if (/(yang.?mills).*(instanton)/.test(hay)) return 'pantry-yang-mills';
  if (/(yang.?mills).*(su\(3\)|su3|qcd)/.test(hay)) return 'pantry-yang-mills-su3';
  if (/(su\(2\)|su2|weak\s*isospin|non-?abelian)/.test(hay)) return 'pantry-non-abelian-su2';
  if (/(u\(1\)|u1|abelian|electromag|maxwell\s*potential)/.test(hay) && !/chern/.test(hay)) return 'pantry-abelian-u1';
  if (/(maxwell).*(chern.?simons)/.test(hay)) return 'pantry-maxwell-cs';
  if (/(higgs).*(condensate|vev)/.test(hay)) return 'preset_higgs_condensate';
  if (/(higgs).*(boson|h0|125)/.test(hay)) return 'preset_higgs_boson';
  if (/(higgs).*(potential|mexican|v\(phi\)|v\(|scalar\s*potential)/.test(hay)) return 'pantry-higgs-potential';
  if (/(higgs).*(field|scalar\s*field)/.test(hay)) return 'pantry-higgs-scalar-field';

  if (/(entangle|bell|epr)/.test(hay)) return 'preset_entanglement';
  if (/(vacuum|zero.?point|casimir|foam)/.test(hay)) return 'preset_vacuum';
  if (/(graviton|spin.?2|tensor\s*perturb|h_?mu.?nu)/.test(hay)) return 'preset_graviton';
  if (/(photon|gamma|electromagnetic\s*wave|f_?mu.?nu)/.test(hay)) return 'preset_photon';
  if (/(gluon|octet|color\s*flux|su\(3\)\s*gauge\s*boson)/.test(hay)) return 'preset_gluon';
  if (/(w\+|w-|w\s*boson|charged\s*weak)/.test(hay)) return 'preset_w_boson';
  if (/(z0|z\s*boson|neutral\s*weak)/.test(hay)) return 'preset_z_boson';
  if (/(neutrino|pmns|oscillat)/.test(hay)) return 'preset_neutrino';
  if (/(muon|mu-|\bmu\b)/.test(hay)) return 'preset_muon';
  if (/(tau|tau-)/.test(hay)) return 'preset_tau';
  if (/(electron|dirac|positron|e-)/.test(hay)) return 'preset_electron';
  if (/(quark\s*triad|baryon\s*bag|rgb\s*bag)/.test(hay)) return 'preset_quark_triad';
  if (/(hadron|proton|neutron|meson|pion)/.test(hay)) return 'preset_hadron';
  if (/(quark|color\s*charge|confinement|qcd\s*string)/.test(hay)) return 'preset_quark';

  // 3) Structural deduction (conservative; only when signature is clear)
  // Charged leptons by mass ladder (GeV-ish / MeV normalized values used in this codebase).
  if (type === 'field' || type === 'particle' || !type) {
    if (spin === 0.5 && charge === 0) return 'preset_neutrino';
    if (spin === 0.5 && (charge === -1 || charge === 1)) {
      if (mass !== undefined) {
        if (mass > 1.0) return 'preset_tau';
        if (mass > 0.01) return 'preset_muon';
        return 'preset_electron';
      }
      // charge+spin lepton but unknown mass: prefer electron only if name/id hints, else generic
      if (/e|electron|lepton/.test(hay)) return 'preset_electron';
    }
    if (spin === 1 && charge === 0 && mass === 0) return 'preset_photon';
    if (spin === 2 && (mass === 0 || mass === undefined)) return 'preset_graviton';
    if (spin === 1 && (charge === 1 || charge === -1) && mass !== undefined && mass > 10) return 'preset_w_boson';
    if (spin === 1 && charge === 0 && mass !== undefined && mass > 10) return 'preset_z_boson';
    if (spin === 0 && mass !== undefined && mass > 100) return 'preset_higgs_boson';
  }

  if (type === 'metric' || /metric|spacetime|geometry/.test(hay)) {
    // generic metric but no specific signature -> do not guess a specific black hole; observer fallback
    return null;
  }

  return null;
}

/**
 * Resolve to a full renderer spec from the catalog.
 * Always returns a spec (falls back to observer_unclassified).
 */
export function resolveRendererSpec(entity = {}) {
  const raw = entity?.raw || entity?.data || entity || {};
  const identity = extractRendererIdentity(raw);

  // Build a candidate object enriched with inferred identity so the catalog resolver sees it.
  const inferredKey = inferRendererKey({ ...raw, ...identity });
  const candidate = {
    ...raw,
    ...identity,
    // Help catalog alias matching
    id: pick(raw.id, identity.presetId, identity.templateId),
    presetId: identity.presetId || (inferredKey && inferredKey.startsWith('preset_') ? inferredKey : raw.presetId),
    templateId: identity.templateId || (inferredKey && inferredKey.startsWith('pantry-') ? inferredKey : raw.templateId),
    pantryId: identity.pantryId || (inferredKey && inferredKey.startsWith('pantry-') ? inferredKey : raw.pantryId),
    qftType: identity.qftType || raw.qftType || raw.extensions?.qftType,
    species: identity.species || raw.species,
    rendererKey: identity.rendererKey || inferredKey || raw.rendererKey,
  };

  // If we inferred a concrete catalog key, prefer it directly.
  if (inferredKey && WITIWYG_RENDERER_CATALOG[inferredKey]) {
    return { key: inferredKey, ...WITIWYG_RENDERER_CATALOG[inferredKey], identity: extractRendererIdentity(candidate), inferred: !hasAny(raw, ['presetId','templateId','pantryId','qftType','rendererKey']) };
  }

  // Fall back to existing catalog resolver (handles aliases/section hints).
  const spec = resolveCatalogSpec(candidate);
  const isObserver = !spec || spec.key === 'observer_unclassified';
  if (!isObserver) {
    return { ...spec, identity: extractRendererIdentity(candidate), inferred: !hasAny(raw, ['presetId','templateId','pantryId','qftType','rendererKey']) };
  }

  // Last-resort: infer by name+formula only; if still unknown, observer.
  const lastKey = inferRendererKey(candidate);
  if (lastKey && WITIWYG_RENDERER_CATALOG[lastKey]) {
    return { key: lastKey, ...WITIWYG_RENDERER_CATALOG[lastKey], identity: extractRendererIdentity(candidate), inferred: true, unresolved: false };
  }

  const observerSpec = (spec && spec.Renderer) ? spec : resolveCatalogSpec({});
  return {
    ...observerSpec,
    key: observerSpec?.key || 'observer_unclassified',
    identity: extractRendererIdentity(candidate),
    inferred: false,
    unresolved: true,
  };
}

/**
 * Build a HUD-ready node payload that preserves renderer identity.
 * Use this in deck_render.js syncToMainHUD() so commit carries identity.
 */
export function buildHudPayloadNode(node, index = 0) {
  const d = node?.data || node || {};
  const pos = node?.mesh?.position || node?.position || {};
  const x = num(pos.x) ?? num(d.x) ?? 0;
  const y = num(pos.y) ?? num(d.y) ?? 0;
  const z = num(pos.z) ?? num(d.z) ?? 0;
  const identity = extractRendererIdentity(d);

  return {
    ...d,
    id: d.id || `Q-${String(index + 1).padStart(3, '0')}`,
    name: d.name || d.label || d.id || `Node-${index + 1}`,
    label: d.label || d.name || d.id || `Node-${index + 1}`,
    type: d.type || 'TOPOLOGY',
    tier: d.tier || 'BOUNDARY',
    category: d.category || d.tier || 'BULK_CORE',
    x: Number(Number(x).toFixed(4)),
    y: Number(Number(y).toFixed(4)),
    z: Number(Number(z).toFixed(4)),
    position: [Number(x), Number(y), Number(z)],
    color: node?.mesh?.material?.color ? `#${node.mesh.material.color.getHexString()}` : (d.color || '#00ffcc'),
    attrs: d.attrs || {},
    // Identity (hard-wire)
    ...identity,
    // Preserve nested structures explicitly
    quantum: d.quantum || (d.attributes && d.attributes.quantum) || undefined,
    extensions: d.extensions || undefined,
  };
}
