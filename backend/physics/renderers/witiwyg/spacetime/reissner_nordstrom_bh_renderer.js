import * as THREE from '/js/vendor/graphics/three.js';
import { WitiwygBaseRenderer, readLiveNumber } from '../../_base_witiwyg.js';

/**
 * ReissnerNordstromBHRenderer
 * Static, spherically symmetric charged black hole.
 *
 * True-Physics contract:
 * - Outer horizon r+ = M + sqrt(M^2 - Q^2), inner (Cauchy) horizon
 *   r- = M - sqrt(M^2 - Q^2), in geometric units.
 * - Extremal (Q = M): horizons merge. Overcharged (Q > M): no horizon ->
 *   naked singularity warning state (distinct color + marker).
 * - Charge sign encodes field direction (color); charge magnitude splits r+/r-.
 * - No rotation: horizons are concentric and static.
 */
export class ReissnerNordstromBHRenderer extends WitiwygBaseRenderer {
    initLayers() {
        const mass = Math.max(0.2, readLiveNumber(this.entity, ['mass'], 12.0));
        const r = Math.min(3.8, 0.85 + Math.log10(mass + 1) * 0.7);
        this._baseR = r;

        // Outer event horizon r+.
        const outerGeo = new THREE.SphereGeometry(r, 24, 24);
        this.outerMat = new THREE.MeshBasicMaterial({
            color: 0x60a5fa,
            wireframe: true,
            transparent: true,
            opacity: 0.62
        });
        this.outerMesh = new THREE.Mesh(outerGeo, this.outerMat);
        this.group.add(this.outerMesh);
        this.trackMesh(this.outerMesh);

        // Inner Cauchy horizon r- (collapses toward r+ as Q -> M).
        const innerGeo = new THREE.SphereGeometry(r * 0.55, 20, 20);
        this.innerMat = new THREE.MeshBasicMaterial({
            color: 0xf472b6,
            wireframe: true,
            transparent: true,
            opacity: 0.7,
            blending: THREE.AdditiveBlending,
            depthWrite: false
        });
        this.innerMesh = new THREE.Mesh(innerGeo, this.innerMat);
        this.group.add(this.innerMesh);
        this.trackMesh(this.innerMesh);

        // Charge-field ring (electric flux direction via color).
        const chargeGeo = new THREE.TorusGeometry(r * 1.25, 0.045, 10, 48);
        this.chargeMat = new THREE.MeshBasicMaterial({
            color: 0xf472b6,
            transparent: true,
            opacity: 0.7,
            blending: THREE.AdditiveBlending,
            depthWrite: false
        });
        this.chargeRing = new THREE.Mesh(chargeGeo, this.chargeMat);
        this.chargeRing.rotation.x = Math.PI / 2;
        this.group.add(this.chargeRing);
        this.trackMesh(this.chargeRing);

        // Naked-singularity marker (only visible when Q > M).
        const singGeo = new THREE.IcosahedronGeometry(0.14, 0);
        this.singMat = new THREE.MeshBasicMaterial({ color: 0xff2d55 });
        this.singularity = new THREE.Mesh(singGeo, this.singMat);
        this.singularity.visible = false;
        this.group.add(this.singularity);
        this.trackMesh(this.singularity);
    }

    applyLiveProperties(entity) {
        const mass = Math.max(0.2, readLiveNumber(entity, ['mass'], 12.0));
        const q = readLiveNumber(entity, ['charge', 'q', 'em'], 0.5);
        const absQ = Math.abs(q);
        const targetR = Math.min(3.8, 0.85 + Math.log10(mass + 1) * 0.7);
        const ratio = targetR / Math.max(0.1, this._baseR || 1.0);
        this._visualRatio = ratio;

        // Geometric-unit horizon radii, normalized by M.
        const discriminant = mass * mass - absQ * absQ;
        const overcharged = discriminant < 0;
        const sqrtD = Math.sqrt(Math.max(0, discriminant));
        const rPlus = overcharged ? 0.35 : (mass + sqrtD) / (2 * mass); // in [0.5, 1]
        const rMinus = overcharged ? 0 : (mass - sqrtD) / (2 * mass);    // in [0, 0.5]

        this.outerMesh.scale.setScalar(ratio * (overcharged ? 0.6 : Math.max(0.35, rPlus * 1.2)));
        this.innerMesh.scale.setScalar(ratio * Math.max(0.05, rMinus * 2.2));
        this.chargeRing.scale.setScalar(ratio * (1 + Math.min(1, absQ) * 0.2));

        const signColor = q >= 0 ? 0xf472b6 : 0x00f0ff;
        this.chargeMat.color.setHex(signColor);
        this.innerMat.color.setHex(signColor);

        // Extremal / overcharged states.
        if (overcharged) {
            this.outerMat.color.setHex(0xff2d55);
            this.singularity.visible = true;
        } else {
            this.outerMat.color.setHex(0x60a5fa);
            this.singularity.visible = false;
        }
    }

    stepAnimation(stepDt, time, entity) {
        const q = readLiveNumber(entity, ['charge', 'q', 'em'], 0.5);
        // Static horizons: only the charge-field ring carries a slow flux cue.
        this.chargeRing.rotation.z += stepDt * (0.4 + Math.abs(q) * 1.2);
        this.phaseAcc += stepDt * 1.0;
        this.chargeMat.opacity = 0.6 + 0.12 * Math.sin(this.phaseAcc);
    }
}
