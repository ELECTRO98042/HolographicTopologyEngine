import * as THREE from '/js/vendor/graphics/three.js';
import { WitiwygBaseRenderer, readLiveNumber } from '../../_base_witiwyg.js';

const FLAVOR_COLORS = [0x94a3b8, 0x67e8f9, 0xd8b4fe]; // e, mu, tau
const MASS_COLORS = [0x64748b, 0x22d3ee, 0xa78bfa];

/**
 * NeutrinoPmnsRenderer
 * Neutrino flavor oscillation (PMNS mixing).
 *
 * True-Physics contract:
 * - Three mass eigenstate rings with distinct mixing weights.
 * - Flavor composition is a SMOOTH blend of e/mu/tau colors, never a hard jump.
 * - Oscillation phase derives from baseline/energy (L/E) and Delta m^2 when
 *   present: phi ~ 1.27 * Delta m^2 * L / E. Otherwise a slow deterministic cue.
 * - No random teleporting color; all animation dt-driven and bounded.
 */
export class NeutrinoPmnsRenderer extends WitiwygBaseRenderer {
    initLayers() {
        const r = 0.65;
        this._baseR = r;

        // Flavor cloud body.
        const ghostGeo = new THREE.IcosahedronGeometry(r, 1);
        this.ghostMat = new THREE.MeshBasicMaterial({
            color: FLAVOR_COLORS[0],
            wireframe: true,
            transparent: true,
            opacity: 0.34,
            depthWrite: false
        });
        this.ghostMesh = new THREE.Mesh(ghostGeo, this.ghostMat);
        this.group.add(this.ghostMesh);
        this.trackMesh(this.ghostMesh);

        // Mass eigenstate rings.
        this.massRings = [];
        for (let i = 0; i < 3; i++) {
            const geo = new THREE.TorusGeometry(r * (0.5 + i * 0.16), 0.022, 8, 36);
            const mat = new THREE.MeshBasicMaterial({
                color: MASS_COLORS[i],
                transparent: true,
                opacity: 0.6,
                blending: THREE.AdditiveBlending,
                depthWrite: false
            });
            const ring = new THREE.Mesh(geo, mat);
            ring.rotation.set(i * 0.7, i * 1.1, 0);
            this.group.add(ring);
            this.trackMesh(ring);
            this.massRings.push(ring);
        }

        this._flavorColors = FLAVOR_COLORS.map((h) => new THREE.Color(h));
        this._blend = new THREE.Color(FLAVOR_COLORS[0]);
    }

    applyLiveProperties(entity) {
        const flavor = Math.abs(Math.round(readLiveNumber(entity, ['flavorIndex', 'flavor', 'generation'], 0))) % 3;
        const baseline = Math.max(0, readLiveNumber(entity, ['baseline', 'distance', 'L'], 0));
        const energy = Math.max(0.1, readLiveNumber(entity, ['energy', 'E'], 1));
        const dm2 = Math.max(0, readLiveNumber(entity, ['deltaM2', 'deltaMSquared', 'dm2'], 0));
        const theta = readLiveNumber(entity, ['theta', 'mixingAngle'], 0.6);
        this._flavor = flavor;
        // Oscillation phase in natural units (1.27 * Delta m^2 [eV^2] * L [km] / E [GeV]).
        this._phase0 = 1.27 * dm2 * (baseline / energy);
        this._theta = theta;
        this._oscillating = baseline > 0 && dm2 > 0;
        this.ghostMat.color.copy(this._flavorColors[flavor]);
    }

    stepAnimation(stepDt) {
        // Advance phase: physical L/E phase plus a slow deterministic cue.
        this.phaseAcc += stepDt * (this._oscillating ? 0.5 : 1.1);
        const phase = this._phase0 + this.phaseAcc * (this._oscillating ? 1.0 : 0.6);

        // Simplified 3-flavor weights (smooth): sin^2(phase) distributes away
        // from the source flavor according to the mixing angle.
        const s = Math.sin(phase);
        const s2 = s * s;
        const sin2t = Math.sin(2 * this._theta) ** 2;
        const cos2t = Math.cos(2 * this._theta) ** 2;
        const survived = 1 - sin2t * s2;
        const converted = sin2t * s2;
        const w = [0, 0, 0];
        w[this._flavor] = survived;
        const other = (this._flavor + 1) % 3;
        const other2 = (this._flavor + 2) % 3;
        w[other] = converted * cos2t;
        w[other2] = converted * (1 - cos2t);

        // Smooth color blend (no hard jumps).
        this._blend.setRGB(0, 0, 0);
        let total = 0;
        for (let i = 0; i < 3; i++) {
            this._blend.r += this._flavorColors[i].r * w[i];
            this._blend.g += this._flavorColors[i].g * w[i];
            this._blend.b += this._flavorColors[i].b * w[i];
            total += w[i];
        }
        if (total > 0) this._blend.multiplyScalar(1 / total);
        this.ghostMat.color.lerp(this._blend, 0.2);
        for (let i = 0; i < 3; i++) {
            this.massRings[i].material.opacity = 0.3 + 0.5 * w[i];
            this.massRings[i].rotation.z += stepDt * (0.3 + i * 0.15);
        }
        this.ghostMesh.rotation.y += stepDt * 0.35;
    }
}
