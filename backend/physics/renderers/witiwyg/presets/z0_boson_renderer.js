import * as THREE from '/js/vendor/graphics/three.js';
import { WitiwygBaseRenderer, readLiveNumber } from '../../_base_witiwyg.js';

/**
 * Z0BosonRenderer
 * Neutral massive weak boson (Z^0): short-range Yukawa envelope, no charge sign.
 *
 * True-Physics contract:
 * - Neutral: no charge-sign asymmetry (unlike W+/-).
 * - Heavy mass -> short range: concentric shells fade as exp(-m r) (Yukawa).
 * - Compact core, bounded envelope pulse; no long-range electromagnetic wave.
 */
export class Z0BosonRenderer extends WitiwygBaseRenderer {
    initLayers() {
        const r = 0.58;
        this._baseR = r;

        // Neutral core.
        const coreGeo = new THREE.IcosahedronGeometry(r * 0.65, 0);
        this.coreMat = new THREE.MeshBasicMaterial({
            color: 0x8b5cf6,
            transparent: true,
            opacity: 0.88,
            depthWrite: false
        });
        this.coreMesh = new THREE.Mesh(coreGeo, this.coreMat);
        this.group.add(this.coreMesh);
        this.trackMesh(this.coreMesh);

        // Short-range Yukawa envelope shells.
        this.envelope = [];
        for (let i = 0; i < 3; i++) {
            const geo = new THREE.TorusGeometry(r * (1.05 + i * 0.5), 0.035, 8, 40);
            const mat = new THREE.MeshBasicMaterial({
                color: 0xc4b5fd,
                transparent: true,
                opacity: 0.7 - i * 0.2,
                blending: THREE.AdditiveBlending,
                depthWrite: false
            });
            const ring = new THREE.Mesh(geo, mat);
            ring.rotation.y = Math.PI / 4;
            this.group.add(ring);
            this.trackMesh(ring);
            this.envelope.push(ring);
        }
    }

    applyLiveProperties(entity) {
        const mass = Math.max(1, readLiveNumber(entity, ['mass'], 91.2));
        this._range = Math.max(0.5, Math.min(1.2, 91.2 / mass));
    }

    stepAnimation(stepDt) {
        this.phaseAcc += stepDt * 2.7;
        this.coreMesh.rotation.x += stepDt * 1.9;
        const range = this._range || 1;
        for (let i = 0; i < this.envelope.length; i++) {
            const yukawa = Math.exp(-i * 0.8 / range);
            this.envelope[i].material.opacity = (0.7 - i * 0.18) * yukawa;
            this.envelope[i].scale.setScalar(range * (1 + 0.03 * Math.sin(this.phaseAcc - i * 0.6)));
            this.envelope[i].rotation.z -= stepDt * (1.4 + i * 0.3);
        }
    }
}
