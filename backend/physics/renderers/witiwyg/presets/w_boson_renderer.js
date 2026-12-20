import * as THREE from '/js/vendor/graphics/three.js';
import { WitiwygBaseRenderer, readLiveNumber } from '../../_base_witiwyg.js';

/**
 * WBosonRenderer
 * Charged massive weak boson (W+/-): short-range Yukawa envelope.
 *
 * True-Physics contract:
 * - Charge sign selects W+ vs W- color; neutrality is NOT implied.
 * - Heavy mass -> short range: concentric shells fade as exp(-m r) (Yukawa).
 * - Compact core, bounded envelope pulse; no photon-like long-range wave.
 */
export class WBosonRenderer extends WitiwygBaseRenderer {
    initLayers() {
        const r = 0.56;
        this._baseR = r;

        // Compact charged core.
        const coreGeo = new THREE.OctahedronGeometry(r * 0.65, 1);
        this.coreMat = new THREE.MeshBasicMaterial({
            color: 0xf97316,
            transparent: true,
            opacity: 0.9,
            depthWrite: false
        });
        this.coreMesh = new THREE.Mesh(coreGeo, this.coreMat);
        this.group.add(this.coreMesh);
        this.trackMesh(this.coreMesh);

        // Short-range Yukawa envelope shells.
        this.envelope = [];
        for (let i = 0; i < 3; i++) {
            const geo = new THREE.TorusGeometry(r * (1.0 + i * 0.5), 0.035, 8, 36);
            const mat = new THREE.MeshBasicMaterial({
                color: 0xfdba74,
                transparent: true,
                opacity: 0.7 - i * 0.2,
                blending: THREE.AdditiveBlending,
                depthWrite: false
            });
            const ring = new THREE.Mesh(geo, mat);
            ring.rotation.x = Math.PI / 3;
            this.group.add(ring);
            this.trackMesh(ring);
            this.envelope.push(ring);
        }
    }

    applyLiveProperties(entity) {
        const charge = readLiveNumber(entity, ['charge', 'em'], 1);
        const positive = charge >= 0;
        this._chargeSign = positive ? 1 : -1;
        this.coreMat.color.setHex(positive ? 0xf97316 : 0xef4444);
        const mass = Math.max(1, readLiveNumber(entity, ['mass'], 80.4));
        // Range ~ 1/m; heavier -> tighter envelope.
        this._range = Math.max(0.5, Math.min(1.2, 80.4 / mass));
    }

    stepAnimation(stepDt) {
        this.phaseAcc += stepDt * 3.0;
        this.coreMesh.rotation.y += stepDt * 2.2 * this._chargeSign;
        const range = this._range || 1;
        for (let i = 0; i < this.envelope.length; i++) {
            const yukawa = Math.exp(-i * 0.8 / range); // exp(-m r) falloff
            this.envelope[i].material.opacity = (0.7 - i * 0.18) * yukawa;
            this.envelope[i].scale.setScalar(range * (1 + 0.03 * Math.sin(this.phaseAcc - i * 0.7)));
            this.envelope[i].rotation.z += stepDt * (1.5 + i * 0.4) * this._chargeSign;
        }
    }
}
