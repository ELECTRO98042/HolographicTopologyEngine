import {
  createCanonicalModel,
  normalizeNode,
  normalizeEdge,
  PIPELINE_MODES,
} from '../physics/schema.js';
import {
  SubatomicNodeFactory,
  evaluateNodeFromSchema,
} from '../physics/rendermath/index.js';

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
    formula: '(i\\gamma^\\mu \\partial_\\mu - m)\\psi = 0',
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
    formula: 'm_\\mu \\approx 105.66\\text{ MeV}/c^2',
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
    formula: 'm_\\tau \\approx 1776.86\\text{ MeV}/c^2',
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
    formula: 'P(\\nu_\\alpha \\to \\nu_\\beta)',
    quantum: { lepton_number: 1, baryon_number: 0, isospin: 0.5, hypercharge: -1 },
    extensions: { qftType: 'NEUTRINO_FLAVOR', flavor: 'muon', baselineKm: 295, energyGeV: 0.6 },
  },
  {
    id: 'preset_quark',
    label: 'Quark (QCD Confinement)',
    species: 'quark',
    type: 'FIELD',
    pdg_id: 2,
    charge: 2 / 3,
    spin: 0.5,
    mass: 0.00216,
    formula: 'V_{\\text{QCD}}(r) \\sim -\\frac{4\\alpha_s}{3r} + \\sigma r',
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
    formula: '|qqq\\rangle_{\\text{color-singlet}}',
    quantum: { color_charge: 'neutral_rgb', baryon_number: 1, lepton_number: 0 },
    extensions: { qftType: 'QUARK_TRIAD' },
  },
  {
    id: 'preset_hadron',
    label: 'Hadron (Proton / Pion)',
    species: 'hadron',
    type: 'TOPOLOGY',
    pdg_id: 2212,
    charge: 1,
    spin: 0.5,
    mass: 0.938272088,
    formula: 'p(uud),\\ \\pi^+(u\\bar{d})',
    quantum: { baryon_number: 1, lepton_number: 0, isospin: 0.5 },
    extensions: { qftType: 'HADRON_COMPOSITE', hadron: 'proton' },
  },
  {
    id: 'preset_photon',
    label: 'Photon (gamma, U(1) Wave)',
    species: 'photon',
    type: 'FIELD',
    pdg_id: 22,
    charge: 0,
    spin: 1,
    mass: 0,
    formula: 'F_{\\mu\\nu} = \\partial_\\mu A_\\nu - \\partial_\\nu A_\\mu',
    quantum: { baryon_number: 0, lepton_number: 0 },
    extensions: { qftType: 'PHOTON_BOSON' },
  },
  {
    id: 'preset_gluon',
    label: 'Gluon (SU(3) Octet)',
    species: 'gluon',
    type: 'FIELD',
    pdg_id: 21,
    charge: 0,
    spin: 1,
    mass: 0,
    formula: 'G_{\\mu\\nu}^a = \\partial_\\mu A_\\nu^a - \\partial_\\nu A_\\mu^a + g_s f^{abc} A_\\mu^b A_\\nu^c',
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
    formula: 'm_W \\approx 80.37\\text{ GeV}/c^2',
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
    formula: 'm_Z \\approx 91.19\\text{ GeV}/c^2',
    quantum: { baryon_number: 0, lepton_number: 0 },
    extensions: { qftType: 'Z_BOSON' },
  },
  {
    id: 'preset_higgs_boson',
    label: 'Higgs Boson (H0)',
    species: 'higgsBoson',
    type: 'POTENTIAL',
    pdg_id: 25,
    charge: 0,
    spin: 0,
    mass: 125.25,
    formula: 'm_H \\approx 125.25\\text{ GeV}/c^2',
    extensions: { qftType: 'HIGGS_BOSON', excitation: 1.0 },
  },
  {
    id: 'preset_higgs_condensate',
    label: 'Higgs Condensate (VEV)',
    species: 'higgsCondensate',
    type: 'POTENTIAL',
    charge: 0,
    spin: 0,
    formula: 'v \\approx 246.22\\text{ GeV}',
    extensions: { qftType: 'HIGGS_CONDENSATE', vev_gev: 246.22 },
  },
  {
    id: 'preset_graviton',
    label: 'Graviton (Spin-2)',
    species: 'graviton',
    type: 'METRIC',
    pdg_id: 39,
    charge: 0,
    spin: 2,
    mass: 0,
    formula: 'g_{\\mu\\nu} = \\eta_{\\mu\\nu} + h_{\\mu\\nu}',
    extensions: { qftType: 'GRAVITON_TENSOR' },
  },
  {
    id: 'preset_vacuum',
    label: 'Vacuum Fluctuations',
    species: 'vacuumFluctuations',
    type: 'FIELD',
    charge: 0,
    spin: 0,
    formula: 'E_0 = \\frac{1}{2}\\sum \\hbar\\omega_k',
    extensions: { qftType: 'VACUUM_FOAM' },
  },
  {
    id: 'preset_entanglement',
    label: 'Entanglement Pair',
    species: 'entanglement',
    type: 'TOPOLOGY',
    charge: 0,
    spin: 0.5,
    formula: '|\\Phi^+\\rangle = \\frac{1}{\\sqrt{2}}(|00\\rangle + |11\\rangle)',
    extensions: { qftType: 'ENTANGLEMENT_PAIR' },
  },
  {
    id: 'preset_ads_duality',
    label: 'AdS/CFT Bulk-Boundary',
    species: 'ads_duality',
    type: 'TOPOLOGY',
    formula: 'S_A = \\text{Area}(\\gamma_A)/(4G_N)',
    extensions: { qftType: 'ADS_DUALITY', u: 0.65, theta: 0.5 },
  },
]);

export const REFERENCE_PARTICLE_FILES = Object.freeze([
  { label: 'Select Reference JSON...', path: '' },
  { label: 'Electron & Photon QED', path: 'examples/particles/electron_photon_qed.json' },
  { label: 'Muon & Tau Leptons', path: 'examples/particles/muon_and_tau.json' },
  { label: 'Neutrino PMNS Oscillation', path: 'examples/particles/neutrino_pmns_oscillation.json' },
  { label: 'Quark Confinement & Triad', path: 'examples/particles/quark_confinement_triad.json' },
  { label: 'Hadron Baryon & Meson Pair', path: 'examples/particles/hadron_baryon_meson_pair.json' },
  { label: 'Gauge Carriers (Gluon, W+, Z0)', path: 'examples/particles/gauge_carriers_gluon_wz.json' },
  { label: 'Higgs Boson & Condensate', path: 'examples/particles/higgs_boson_condensate.json' },
  { label: 'Graviton & Vacuum Foam', path: 'examples/particles/graviton_vacuum_foam.json' },
  { label: 'Bell Entanglement Pair', path: 'examples/particles/entanglement_bell_pair.json' },
  { label: 'AdS/CFT Holographic Model', path: 'examples/particles/ads_cft_holographic_model.json' },
]);

export class FreestyleDeckIntegration {
  constructor(deckViewport, nodeFactory = new SubatomicNodeFactory()) {
    this.deck = deckViewport;
    this.nodeFactory = nodeFactory;
    this.lastEducationalNote = null;
  }

  buildCanonicalNodeFromPreset(presetId, overrides = {}, index = 0) {
    const preset =
      FREESTYLE_PARTICLE_PRESETS.find((p) => p.id === presetId) ||
      FREESTYLE_PARTICLE_PRESETS[0];

    return normalizeNode(
      {
        ...preset,
        ...overrides,
        id: overrides.id ?? `P-${String(index + 1).padStart(3, '0')}`,
        label: overrides.label ?? preset.label,
        quantum: { ...(preset.quantum || {}), ...(overrides.quantum || {}) },
        extensions: { ...(preset.extensions || {}), ...(overrides.extensions || {}) },
      },
      index
    );
  }

  spawnPresetNode(presetId, position = null) {
    if (!this.deck) return null;
    const idx = Array.isArray(this.deck.nodes) ? this.deck.nodes.length : 0;
    const spreadAngle = idx * 1.1;
    const targetPos =
      position ||
      new THREE.Vector3(Math.cos(spreadAngle) * 8, 0, Math.sin(spreadAngle) * 8);

    const schemaNode = this.buildCanonicalNodeFromPreset(
      presetId,
      { position: [targetPos.x, targetPos.y, targetPos.z] },
      idx
    );

    const created = this.deck.createNodeMesh(
      {
        ...schemaNode,
        name: schemaNode.label,
        formula: schemaNode.extensions?.formula || FREESTYLE_PARTICLE_PRESETS.find((p) => p.id === presetId)?.formula,
      },
      targetPos
    );

    if (created && created.data) {
      Object.assign(created.data, {
        species: schemaNode.species,
        pdg_id: schemaNode.pdg_id,
        charge: schemaNode.charge,
        spin: schemaNode.spin,
        mass: schemaNode.mass,
        energy: schemaNode.energy,
        phase: schemaNode.phase,
        quantum: schemaNode.quantum,
        extensions: schemaNode.extensions,
        mathMetrics: evaluateNodeFromSchema(schemaNode),
      });

      this.deck.selectNode(created);
      window.limboController?.markPostCommitDirty?.('spawn_preset', { tetherSkipped: false });
      this.promptTetherForNode(created);
    }
    window.sessionPropertyStore?.recordCheckpoint('spawn_preset', this.deck, window.consoleManager);

    return created;
  }

  async loadReferenceJsonPath(jsonPath) {
    if (!jsonPath) return null;
    const response = await fetch(jsonPath, { cache: 'no-store' });
    if (!response.ok) {
      throw new Error(`Failed to fetch reference model (${response.status}): ${jsonPath}`);
    }
    const rawJson = await response.json();
    return this.ingestReferenceModel(rawJson);
  }

  ingestReferenceModel(rawJson) {
    const parsed = typeof rawJson === 'string' ? JSON.parse(rawJson) : rawJson;
    const canonical = createCanonicalModel({
      modelId: parsed?.model_id ?? 'ref_model',
      title: parsed?.title ?? 'Reference Particle Model',
      mode: parsed?.mode ?? PIPELINE_MODES.BENCHMARK_SYNTHETIC,
      referenceFrame: parsed?.reference_frame ?? 'lab_inertial',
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

    const enrichedNodes = canonical.nodes.map((node, i) => {
      const rawNode = parsed.nodes?.[i] || {};
      return {
        ...node,
        name: node.label,
        x: node.position[0],
        y: node.position[1],
        z: node.position[2],
        type: rawNode.type || (node.species === 'ads_duality' ? 'TOPOLOGY' : 'FIELD'),
        mathMetrics: evaluateNodeFromSchema(node),
      };
    });

    const normalizedEdges = canonical.edges.map((e, i) => normalizeEdge(e, i));
    this.lastEducationalNote = parsed?.educational ?? null;
    this.renderEducationalBox(this.lastEducationalNote, enrichedNodes);

    const sanitized = ImportSanityNormalizer.sanitize({
      ...canonical,
      nodes: enrichedNodes,
      edges: normalizedEdges,
    });

    if (window.limboController && typeof window.limboController.enterLimbo === 'function') {
      window.limboController.enterLimbo(sanitized, {
        freshImport: true,
        reason: 'reference_json_import',
      });
    } else if (this.deck && typeof this.deck.applySyncedNodes === 'function') {
      this.deck.applySyncedNodes(enrichedNodes, normalizedEdges);
    }

    return { canonical, educational: this.lastEducationalNote, nodes: enrichedNodes };
  }

  reloadCommittedModelFromHUD() {
    if (window.limboController && typeof window.limboController.reloadFromMainHUD === 'function') {
      return window.limboController.reloadFromMainHUD();
    }
    return false;
  }

  promptTetherForNode(newNode) {
    if (!this.deck || !newNode || !Array.isArray(this.deck.nodes)) return;

    const candidates = this.deck.nodes.filter((n) => n !== newNode);
    if (candidates.length === 0) return;

    document.getElementById('freestyle-tether-modal')?.remove();

    const optionsHtml = candidates
      .map((n, i) => {
        const valid =
          typeof this.deck.checkBondValidity === 'function'
            ? this.deck.checkBondValidity(newNode.data.type, n.data.type)
            : true;
        const bondTag = valid ? '' : ' <span class="text-amber-400">[check bond]</span>';
        return `<option value="${i}">${i + 1}: ${n.data.id} — ${n.data.name} (${n.data.type})${bondTag ? ' [check bond]' : ''}</option>`;
      })
      .join('');

    const modal = document.createElement('div');
    modal.id = 'freestyle-tether-modal';
    modal.style.cssText =
      'position:fixed;inset:0;z-index:9999;display:flex;align-items:center;justify-content:center;background:rgba(2,6,23,0.72);font-family:monospace;';

    modal.innerHTML = `
      <div style="width:380px;max-width:92vw;background:#070d18;border:1px solid rgba(0,240,255,0.35);border-radius:6px;padding:14px;color:#e2e8f0;box-shadow:0 12px 32px rgba(0,0,0,0.65);">
        <div style="font-size:11px;font-weight:700;color:#00f0ff;margin-bottom:6px;">
          Do you want to tether this node to an existing one?
        </div>
        <div style="font-size:10px;color:#94a3b8;margin-bottom:8px;">
          New Node: <span style="color:#f8fafc;">${newNode.data.id} (${newNode.data.name}, ${newNode.data.type})</span>
        </div>
        <div style="font-size:10px;color:#94a3b8;margin-bottom:4px;">Available nodes:</div>
        <select id="tether-target-select" size="${Math.min(candidates.length, 5)}" style="width:100%;background:#0b1322;color:#e2e8f0;border:1px solid #334155;border-radius:4px;padding:6px;font-family:monospace;font-size:10px;margin-bottom:10px;outline:none;">
          ${optionsHtml}
        </select>
        <div style="display:flex;justify-content:flex-end;gap:8px;">
          <button id="btn-tether-skip" type="button" style="padding:5px 12px;border-radius:4px;background:#0f172a;border:1px solid #334155;color:#cbd5e1;font-family:monospace;font-size:10px;font-weight:600;cursor:pointer;">
            Skip
          </button>
          <button id="btn-tether-confirm" type="button" style="padding:5px 12px;border-radius:4px;background:rgba(0,240,255,0.14);border:1px solid rgba(0,240,255,0.45);color:#00f0ff;font-family:monospace;font-size:10px;font-weight:700;cursor:pointer;">
            Tether Node
          </button>
        </div>
      </div>
    `;

    document.body.appendChild(modal);

    const selectEl = document.getElementById('tether-target-select');
    
    if (selectEl && selectEl.options.length > 0 && selectEl.selectedIndex < 0) {
      selectEl.selectedIndex = 0;
    }

    const closeModal = () => modal.remove();

    const handleTetherSkipOrExit = () => {
      closeModal();
      window.limboController?.markPostCommitDirty?.('tether_skipped_or_exited', {
        tetherSkipped: true,
      });
    };

    document.getElementById('btn-tether-skip')?.addEventListener('click', handleTetherSkipOrExit);
    modal.addEventListener('click', (e) => {
      if (e.target === modal) handleTetherSkipOrExit();
    });

    document.getElementById('btn-tether-confirm')?.addEventListener('click', () => {
      const idx = parseInt(selectEl?.value ?? '-1', 10);
      if (!Number.isNaN(idx) && idx >= 0 && idx < candidates.length) {
        const targetNode = candidates[idx];
        this.deck.createConnectionLine(newNode, targetNode);
        window.limboController?.markPostCommitDirty?.('tether_added', {
          tetherSkipped: false,
        });
      }
      closeModal();
    });
  }

  renderEducationalBox(edu, nodes = []) {
    const box = document.getElementById('freestyle-edu-summary');
    if (!box) return;

    const evalLines = nodes
      .filter((n) => n.mathMetrics)
      .map((n) => {
        const summaryVal =
          typeof n.mathMetrics === 'object'
            ? JSON.stringify(n.mathMetrics).slice(0, 110)
            : String(n.mathMetrics);
        return `<div class="text-[9px] text-engine-cyan truncate">${n.id} (${n.species}): ${summaryVal}</div>`;
      })
      .join('');

    if (!edu && !evalLines) {
      box.innerHTML = `<div class="text-slate-500 italic">No reference notes loaded.</div>`;
      return;
    }

    const tips = Array.isArray(edu?.what_to_observe)
      ? edu.what_to_observe.map((t) => `<li>• ${t}</li>`).join('')
      : '';

    box.innerHTML = `
      ${edu?.summary ? `<div class="text-slate-200 leading-snug">${edu.summary}</div>` : ''}
      ${tips ? `<ul class="text-slate-400 text-[9px] space-y-0.5 mt-1">${tips}</ul>` : ''}
      ${evalLines ? `<div class="mt-1.5 pt-1 border-t border-slate-800 space-y-0.5">${evalLines}</div>` : ''}
    `;
  }

  mountUI(auxViewport = document.getElementById('aux-render-viewport')) {
    if (!auxViewport || document.getElementById('freestyle-particle-deck-panel')) return;

    auxViewport.style.borderColor = '#1e293b';
    auxViewport.style.outline = 'none';

    const panel = document.createElement('div');
    panel.id = 'freestyle-particle-deck-panel';
    panel.style.cssText =
      'margin-bottom:12px;padding-bottom:12px;border-bottom:1px solid #1e293b;outline:none;font-family:monospace;font-size:10px;';

    panel.innerHTML = `
      <div style="color:#00f0ff;font-size:10px;font-weight:700;letter-spacing:0.06em;margin-bottom:6px;text-transform:uppercase;">
        FREESTYLE PARTICLE & REFERENCE DECK
      </div>
      <div style="background:#070d18;border:1px solid #1e293b;border-radius:4px;padding:8px;outline:none;">
        <label for="freestyle-preset-select" style="display:block;font-size:9px;color:#94a3b8;margin-bottom:4px;">
          Spawn Particle / Field Preset
        </label>
        <div style="display:flex;gap:6px;align-items:center;">
          <select id="freestyle-preset-select" style="flex:1;min-width:0;background:#0b1322;color:#e2e8f0;border:1px solid #334155;border-radius:4px;padding:4px 6px;font-family:monospace;font-size:10px;outline:none;">
            ${FREESTYLE_PARTICLE_PRESETS.map((p) => `<option value="${p.id}" style="background:#0b1322;color:#e2e8f0;">${p.label}</option>`).join('')}
          </select>
          <button id="btn-spawn-particle-preset" type="button" style="background:rgba(0,240,255,0.14);border:1px solid rgba(0,240,255,0.45);color:#00f0ff;border-radius:4px;padding:4px 8px;font-family:monospace;font-size:10px;font-weight:700;cursor:pointer;white-space:nowrap;">
            + ADD
          </button>
        </div>

        <label for="freestyle-ref-json-select" style="display:block;font-size:9px;color:#94a3b8;margin-top:8px;margin-bottom:4px;">
          Load Reference JSON (examples/particles)
        </label>
        <select id="freestyle-ref-json-select" style="width:100%;background:#0b1322;color:#e2e8f0;border:1px solid #334155;border-radius:4px;padding:4px 6px;font-family:monospace;font-size:10px;outline:none;">
          ${REFERENCE_PARTICLE_FILES.map((f) => `<option value="${f.path}" style="background:#0b1322;color:#e2e8f0;">${f.label}</option>`).join('')}
        </select>
        <button id="btn-reload-hud-model" type="button" style="width:100%;margin-top:8px;background:rgba(16,185,129,0.14);border:1px solid rgba(16,185,129,0.45);color:#34d399;border-radius:4px;padding:4px 8px;font-family:monospace;font-size:10px;font-weight:700;cursor:pointer;">
          ↻ Reload Committed Model from HUD
        </button>
        <div id="freestyle-edu-summary" style="font-size:10px;margin-top:8px;color:#94a3b8;">
          <div style="color:#64748b;font-style:italic;">Pick a preset or reference JSON model to inspect physics.</div>
        </div>
      </div>
    `;

    auxViewport.prepend(panel);

    document.getElementById('btn-spawn-particle-preset')?.addEventListener('click', () => {
      const presetId = document.getElementById('freestyle-preset-select')?.value;
      this.spawnPresetNode(presetId);
    });

    document.getElementById('freestyle-ref-json-select')?.addEventListener('change', async (e) => {
      const path = e.target.value;
      if (!path) return;
      try {
        await this.loadReferenceJsonPath(path);
      } catch (err) {
        console.error('[FreestyleDeckIntegration] Reference JSON load failed:', err);
      }
    });

    const reloadBtn = panel.querySelector('#btn-reload-hud-model');
    if (reloadBtn) {
      reloadBtn.disabled = false;
      // Hidden until a clean COMMIT occurs
      reloadBtn.style.display = window.limboController?.state === 'COMMITTED_IDLE' ? '' : 'none';
      reloadBtn.addEventListener('click', () => {
        const reloaded = this.reloadCommittedModelFromHUD();
        const original = reloadBtn.textContent;
        if (!reloaded) {
          reloadBtn.textContent = '⚠ Reload Canceled / Unavailable';
        } else {
          reloadBtn.textContent = '✔ Reloaded into Validation';
        }
        setTimeout(() => {
          reloadBtn.textContent = original;
        }, 1800);
      });
    }
  }
}