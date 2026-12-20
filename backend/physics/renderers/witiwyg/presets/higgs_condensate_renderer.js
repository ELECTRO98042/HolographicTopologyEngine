import * as THREE from '/js/vendor/graphics/three.js';
import { WitiwygBaseRenderer, readLiveNumber } from '../../_base_witiwyg.js';

/**
 * HiggsCondensateRenderer
 * The uniform Higgs VEV background (condensate) with small fluctuations.
 * Distinct from the localized Higgs boson: there is NO sharp particle core.
 *
 * True-Physics contract:
 * - Broad aura = uniform vacuum expectation value filling space.
 * - Band ring marks the VEV magnitude v.
 * - Small deterministic fluctuation markers sit ON the aura (bounded).
 * - VEV sets the overall extent; no localized excitation peak.
 */
export class HiggsCondensateRenderer extends WitiwygBaseRenderer {
    initLayers() {
        const r = 1.45;
        this._baseR = r;

        // Uniform VEV condensate aura (no sharp core).
        const auraGeo = new THREE.SphereGeometry(r, 24, 20);
        this.auraMat = new THREE.MeshBasicMaterial({
            color: 0xeab308,
            wireframe: true,
            transparent: true,
            opacity: 0.26,
            blending: THREE.AdditiveBlending,
            depthWrite: false
        });
        this.auraMesh = new THREE.Mesh(auraGeo, this.auraMat);
        this.group.add(this.auraMesh);
        this.trackMesh(this.auraMesh);

        // VEV magnitude band.
        const bandGeo = new THREE.TorusGeometry(r * 0.85, 0.03, 8, 48);
        this.bandMat = new THREE.MeshBasicMaterial({
            color: 0xfef08a,
            transparent: true,
            opacity: 0.45,
            blending: THREE.AdditiveBlending,
            depthWrite: false
        });
        this.bandRing = new THREE.Mesh(bandGeo, this.bandMat);
        this.bandRing.rotation.x = Math.PI / 2;
        this.group.add(this.bandRing);
        this.trackMesh(this.bandRing);

        // Small vacuum fluctuations on the condensate surface.
        this.fluctuations = [];
        const flucGeo = new THREE.SphereGeometry(0.05, 8, 8);
        for (let i = 0; i < 8; i++) {
            const mat = new THREE.MeshBasicMaterial({ color: 0xfde047, transparent: true, opacity: 0.7 });
            const m = new THREE.Mesh(flucGeo, mat);
            const phi = Math.acos(1 - (2 * (i + 0.5)) / 8);
            const theta = Math.PI * (1 + Math.sqrt(5)) * i;
            m.userData.dir = new THREE.Vector3(
                Math.sin(phi) * Math.cos(theta), Math.cos(phi), Math.sin(phi) * Math.sin(theta)
            );
            this.group.add(m);
            this.trackMesh(m);
            this.fluctuations.push(m);
        }
    }

    applyLiveProperties(entity) {
        const vev = Math.max(0.2, Math.abs(readLiveNumber(entity, ['vev', 'v', 'phi'], 1.0)));
        const scale = Math.max(0.75, Math.min(1.8, 0.85 + vev * 0.35));
        this._vevScale = scale;
        this.auraMesh.scale.setScalar(scale);
        this.bandRing.scale.setScalar(scale);
    }

    stepAnimation(stepDt) {
        this.phaseAcc += stepDt * 1.2;
        this.auraMesh.rotation.y += stepDt * 0.2;
        this.bandRing.rotation.z -= stepDt * 0.3;
        this.bandMat.opacity = 0.32 + 0.16 * Math.sin(this.phaseAcc);
        // Bounded fluctuations remain on the condensate surface.
        const scale = this._vevScale || 1;
        for (let i = 0; i < this.fluctuations.length; i++) {
            const m = this.fluctuations[i];
            const r = this._baseR * scale * (0.95 + 0.03 * Math.sin(this.phaseAcc + i));
            m.position.copy(m.userData.dir).multiplyScalar(r);
            m.material.opacity = 0.5 + 0.3 * Math.sin(this.phaseAcc * 1.3 + i * 0.8);
        }
    }
}
