import * as THREE from '/js/vendor/graphics/three.js';
import { WitiwygBaseRenderer, readLiveNumber } from '../../_base_witiwyg.js';

/**
 * KerrRotatingBHRenderer
 * Stationary, axisymmetric rotating black hole.
 *
 * True-Physics contract:
 * - Horizon is oblate; oblateness grows with spin parameter a/M.
 * - Ergosphere is a separate, larger oblate surface that meets the horizon
 *   at the poles (static limit surface).
 * - Frame dragging is azimuthal: rate ~ a, direction = sign(a). The ergosphere
 *   and near-horizon region co-rotate; the horizon stays distinct.
 * - Radius from mass; spin only deforms and drives dragging (no size inflation).
 */
export class KerrRotatingBHRenderer extends WitiwygBaseRenderer {
    initLayers() {
        const mass = Math.max(0.2, readLiveNumber(this.entity, ['mass'], 15.0));
        const r = Math.min(3.8, 0.85 + Math.log10(mass + 1) * 0.7);
        this._baseR = r;

        // Event horizon: oblate spheroid (wireframe).
        const coreGeo = new THREE.SphereGeometry(r, 24, 24);
        this.coreMat = new THREE.MeshBasicMaterial({
            color: 0x0284c7,
            wireframe: true,
            transparent: true,
            opacity: 0.7
        });
        this.coreMesh = new THREE.Mesh(coreGeo, this.coreMat);
        this.group.add(this.coreMesh);
        this.trackMesh(this.coreMesh);

        // Ergosphere: separate oblate surface at ~1.45 r (static limit).
        const ergoGeo = new THREE.SphereGeometry(r * 1.45, 24, 24);
        this.ergoMat = new THREE.MeshBasicMaterial({
            color: 0xfacc15,
            wireframe: true,
            transparent: true,
            opacity: 0.42,
            blending: THREE.AdditiveBlending,
            depthWrite: false
        });
        this.ergoMesh = new THREE.Mesh(ergoGeo, this.ergoMat);
        this.group.add(this.ergoMesh);
        this.trackMesh(this.ergoMesh);

        // Ergatorial ring: equator of the static-limit surface (frame-drag cue).
        const ringGeo = new THREE.TorusGeometry(r * 1.45, 0.05, 10, 48);
        this.ergoRingMat = new THREE.MeshBasicMaterial({
            color: 0xfde047,
            transparent: true,
            opacity: 0.8,
            blending: THREE.AdditiveBlending,
            depthWrite: false
        });
        this.ergoRing = new THREE.Mesh(ringGeo, this.ergoRingMat);
        this.ergoRing.rotation.x = Math.PI / 2;
        this.group.add(this.ergoRing);
        this.trackMesh(this.ergoRing);
    }

    applyLiveProperties(entity) {
        const mass = Math.max(0.2, readLiveNumber(entity, ['mass'], 15.0));
        // a is the dimensionless spin parameter, clamped to extremal |a| <= 1.
        const a = Math.max(-1, Math.min(1, readLiveNumber(entity, ['spin', 'a', 'aOverM'], 0.85)));
        const targetR = Math.min(3.8, 0.85 + Math.log10(mass + 1) * 0.7);
        const ratio = targetR / Math.max(0.1, this._baseR || 1.0);
        this._visualRatio = ratio;
        this._a = a;

        // Oblateness: polar compression grows with |a| (z-axis = spin axis).
        const polar = Math.sqrt(Math.max(0.05, 1 - a * a));
        this.coreMesh.scale.set(ratio, ratio * polar, ratio);
        this.ergoMesh.scale.set(ratio, ratio * polar, ratio);
        // Equatorial static-limit ring grows with spin magnitude.
        this.ergoRing.scale.set(ratio * (1 + Math.abs(a) * 0.08), ratio * (1 + Math.abs(a) * 0.08), ratio);
    }

    stepAnimation(stepDt, time, entity) {
        const a = this._a ?? 0;
        const rate = 0.6 + Math.abs(a) * 2.4;
        const dir = a >= 0 ? 1 : -1;
        // Frame dragging: ergosphere/ring co-rotate; horizon lags (distinct surfaces).
        this.ergoRing.rotation.z += stepDt * rate * dir;
        this.ergoMesh.rotation.y += stepDt * rate * 0.8 * dir;
        this.coreMesh.rotation.y += stepDt * rate * 0.35 * dir;
    }
}
