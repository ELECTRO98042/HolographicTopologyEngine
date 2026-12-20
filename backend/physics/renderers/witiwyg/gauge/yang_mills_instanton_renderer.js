import * as THREE from '/js/vendor/graphics/three.js';
import { WitiwygBaseRenderer, readLiveNumber } from '../../_base_witiwyg.js';

/**
 * YangMillsInstantonRenderer
 * A localized finite-action gauge configuration with integer topological
 * (Pontryagin/winding) charge Q.
 *
 * True-Physics contract:
 * - Action density is localized: a compact lump, never a spreading glow.
 * - Sign of Q sets self-dual vs anti-self-dual (color cue).
 * - Instanton size rho sets the lump extent; winding count is encoded by the
 *   faceted core symmetry and bounded phase, not random motion.
 */
export class YangMillsInstantonRenderer extends WitiwygBaseRenderer {
    initLayers() {
        const rho = Math.max(0.4, readLiveNumber(this.entity, ['rho', 'instantonSize', 'radius'], 1.2));
        this._baseRho = rho;

        // Localized action-density shell.
        const outerGeo = new THREE.DodecahedronGeometry(rho, 0);
        this.outerMat = new THREE.MeshBasicMaterial({
            color: 0xf97316,
            wireframe: true,
            transparent: true,
            opacity: 0.7,
            depthWrite: false
        });
        this.outerMesh = new THREE.Mesh(outerGeo, this.outerMat);
        this.group.add(this.outerMesh);
        this.trackMesh(this.outerMesh);

        // Dense action core (winding/self-dual center).
        const coreGeo = new THREE.OctahedronGeometry(rho * 0.55, 1);
        this.coreMat = new THREE.MeshBasicMaterial({
            color: 0xfdba74,
            transparent: true,
            opacity: 0.65,
            blending: THREE.AdditiveBlending,
            depthWrite: false
        });
        this.coreMesh = new THREE.Mesh(coreGeo, this.coreMat);
        this.group.add(this.coreMesh);
        this.trackMesh(this.coreMesh);
    }

    applyLiveProperties(entity) {
        const qInst = Math.round(readLiveNumber(entity, ['instantonNumber', 'charge', 'winding'], 1));
        const rho = Math.max(0.4, readLiveNumber(entity, ['rho', 'instantonSize', 'radius'], 1.2));
        const ratio = rho / Math.max(0.1, this._baseRho || 1.2);
        this._visualRatio = ratio;
        // Self-dual (Q>0) vs anti-self-dual (Q<0) color.
        const hex = qInst >= 0 ? 0xf97316 : 0x38bdf8;
        this.outerMat.color.setHex(hex);
        this.coreMat.color.setHex(qInst >= 0 ? 0xfdba74 : 0x7dd3fc);
        this.outerMesh.scale.setScalar(ratio);
        this.coreMesh.scale.setScalar(ratio);
    }

    stepAnimation(stepDt) {
        // Localized action lump: bounded pulse only, no spreading.
        this.phaseAcc += stepDt * 2.5;
        this.outerMesh.rotation.y += stepDt * 0.5;
        this.coreMesh.rotation.x -= stepDt * 0.9;
        const pulse = 1.0 + 0.08 * Math.sin(this.phaseAcc);
        this.coreMesh.scale.setScalar((this._visualRatio || 1) * pulse);
    }
}
