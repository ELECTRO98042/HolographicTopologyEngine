/**
 * Neutrino & Weak Isospin Render Module
 * Physics: Chiral left-handed interactions, PMNS matrix flavor oscillation (e -> mu -> tau).
 */
import * as THREE from '../../js/vendor/graphics/three.js';

export const NEUTRINO_FLAVORS = Object.freeze({
    electron: {
        key: "electron",
        symbol: "nu_e",
        name: "Electron Neutrino",
        pdg_id: 12,
        index: 0,
    },
    muon: {
        key: "muon",
        symbol: "nu_mu",
        name: "Muon Neutrino",
        pdg_id: 14,
        index: 1,
    },
    tau: {
        key: "tau",
        symbol: "nu_tau",
        name: "Tau Neutrino",
        pdg_id: 16,
        index: 2,
    },
});

const THETA_12 = 0.587; // rad
const THETA_23 = 0.785; // rad
const THETA_13 = 0.149; // rad
const DM2_21 = 7.53e-5; // eV^2
const DM2_32 = 2.453e-3; // eV^2

export function evaluateNeutrinoOscillation({
    flavor = "electron",
    isAntineutrino = false,
    baselineKm = 295,
    energyGeV = 0.6,
    phase = 0,
} = {}) {
    const key = String(flavor).toLowerCase();
    const spec =
        NEUTRINO_FLAVORS[key] ||
        Object.values(NEUTRINO_FLAVORS).find(
            (f) => f.symbol.toLowerCase() === key || String(Math.abs(f.pdg_id)) === key
        ) ||
        NEUTRINO_FLAVORS.electron;

    const safeE = Math.max(Number.isFinite(energyGeV) ? energyGeV : 0.6, 1e-3);
    const safeL = Math.max(Number.isFinite(baselineKm) ? baselineKm : 295, 0);
    const safePhase = Number.isFinite(phase) ? phase : 0;

    const sin2_2th12 = Math.pow(Math.sin(2 * THETA_12), 2);
    const sin2_2th23 = Math.pow(Math.sin(2 * THETA_23), 2);
    const sin2_2th13 = Math.pow(Math.sin(2 * THETA_13), 2);

    const argSolar = (1.267 * DM2_21 * safeL) / safeE + safePhase * 0.25;
    const argAtm = (1.267 * Math.abs(DM2_32) * safeL) / safeE + safePhase;

    const pSurvive = Math.max(
        0,
        Math.min(
            1,
            1 -
            0.5 *
            (sin2_2th13 * Math.pow(Math.sin(argAtm), 2) +
                sin2_2th12 * Math.pow(Math.sin(argSolar), 2))
        )
    );
    const pTrans = Math.max(
        0,
        Math.min(1 - pSurvive, 0.5 * sin2_2th23 * Math.pow(Math.sin(argAtm), 2))
    );
    const pThird = Math.max(0, 1 - pSurvive - pTrans);

    const probabilities =
        spec.index === 0
            ? { nu_e: pSurvive, nu_mu: pTrans, nu_tau: pThird }
            : spec.index === 1
                ? { nu_mu: pSurvive, nu_tau: pTrans, nu_e: pThird }
                : { nu_tau: pSurvive, nu_e: pTrans, nu_mu: pThird };

    return {
        particle: "neutrino",
        spec,
        pdg_id: isAntineutrino ? -spec.pdg_id : spec.pdg_id,
        is_antineutrino: Boolean(isAntineutrino),
        charge_e: 0,
        spin: 0.5,
        lepton_number: isAntineutrino ? -1 : 1,
        approximation: "approximate_two_flavor",
        provenance: "reduced_order",
        omits_delta_cp: true,
        baseline_km: safeL,
        energy_gev: safeE,
        probabilities,
    };
}

export class NeutrinoRenderer {
    constructor(group) {
        this.group = group;
        this.initLayers();
    }

    initLayers() {
        // Layer 1: Ghostly wireframe shell
        const geo = new THREE.IcosahedronGeometry(1.5, 1);
        this.mat = new THREE.MeshBasicMaterial({ color: 0x00ff88, wireframe: true, transparent: true, opacity: 0.25 });
        this.mesh = new THREE.Mesh(geo, this.mat);
        this.group.add(this.mesh);
    }

    update(time, delta, layerStates, distanceToCamera = 10, palette = null, nodeCol = null) {
        if (nodeCol && this.mat) {
            this.mat.color.copy(nodeCol);
        }
        if (layerStates.surfaceMesh) {
            this.mesh.rotation.y = time * 2.5;
            if (!nodeCol) {
                const hue = (Math.sin(time * 0.5) + 1) * 0.5;
                if (hue < 0.33) this.mat.color.setHex(0x00ff88);
                else if (hue < 0.66) this.mat.color.setHex(0x4488ff);
                else this.mat.color.setHex(0xcccccc);
            }
        }
    }
}