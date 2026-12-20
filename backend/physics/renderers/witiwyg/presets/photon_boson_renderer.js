import * as THREE from '/js/vendor/graphics/three.js';
import { WitiwygBaseRenderer, readLiveNumber } from '../../_base_witiwyg.js';

/**
 * PhotonBosonRenderer
 * Massless spin-1 gauge boson: transverse electromagnetic wave.
 *
 * True-Physics contract:
 * - E and B fields are mutually orthogonal and both transverse to propagation.
 * - For a plane wave E = c B and they oscillate IN PHASE (same sin), not with a
 *   false 90-degree time lag; the orthogonality is spatial (crossed planes).
 * - Omega / wavelength derive from energy (omega = E/hbar); higher energy ->
 *   tighter wavelength and faster phase.
 * - Absolute scales only; no compounding drift.
 */
export class PhotonBosonRenderer extends WitiwygBaseRenderer {
    initLayers() {
        const r = 0.9;
        this._baseR = r;

        // Orthogonal E-field ring.
        const ringGeo = new THREE.TorusGeometry(r, 0.032, 8, 40);
        this.eMat = new THREE.MeshBasicMaterial({
            color: 0xfef08a,
            transparent: true,
            opacity: 0.85,
            blending: THREE.AdditiveBlending,
            depthWrite: false
        });
        this.eRing = new THREE.Mesh(ringGeo, this.eMat);
        this.group.add(this.eRing);
        this.trackMesh(this.eRing);

        // Orthogonal B-field ring (rotated into the perpendicular plane).
        this.bMat = new THREE.MeshBasicMaterial({
            color: 0x38bdf8,
            transparent: true,
            opacity: 0.78,
            blending: THREE.AdditiveBlending,
            depthWrite: false
        });
        this.bRing = new THREE.Mesh(ringGeo, this.bMat);
        this.bRing.rotation.x = Math.PI / 2;
        this.group.add(this.bRing);
        this.trackMesh(this.bRing);

        // Traveling wave along propagation axis (+X): E-wave trace.
        const segs = 48;
        const waveGeo = new THREE.BufferGeometry();
        waveGeo.setAttribute('position', new THREE.BufferAttribute(new Float32Array((segs + 1) * 3), 3));
        this.waveMat = new THREE.LineBasicMaterial({ color: 0xfde68a, transparent: true, opacity: 0.7 });
        this.waveLine = new THREE.Line(waveGeo, this.waveMat);
        this.group.add(this.waveLine);
        this.trackMesh(this.waveLine);
        this._waveSegs = segs;

        // Propagation direction cue (+X).
        const dirGeo = new THREE.BufferGeometry();
        dirGeo.setAttribute('position', new THREE.BufferAttribute(new Float32Array([
            -r * 1.5, 0, 0, r * 1.5, 0, 0,
            r * 1.5, 0, 0, r * 1.2, 0.15, 0
        ]), 3));
        this.dirMat = new THREE.LineBasicMaterial({ color: 0xf8fafc, transparent: true, opacity: 0.55 });
        this.dirLine = new THREE.LineSegments(dirGeo, this.dirMat);
        this.group.add(this.dirLine);
        this.trackMesh(this.dirLine);
    }

    applyLiveProperties(entity) {
        const energy = Math.max(0.2, readLiveNumber(entity, ['energy', 'frequency', 'omega'], 1.0));
        this._baseScale = Math.max(0.6, Math.min(1.6, 0.8 + Math.log1p(energy) * 0.35));
        this._omega = energy;
        // Wavelength ~ 1/omega (higher energy -> shorter wavelength).
        this._wavelength = Math.max(0.3, Math.min(1.5, 2.4 / (1 + energy)));
    }

    stepAnimation(stepDt, time, entity) {
        const omega = Math.max(0.5, readLiveNumber(entity, ['energy', 'frequency', 'omega'], this._omega || 1.0));
        this.phaseAcc += stepDt * (2.5 + omega * 2.0);
        const base = this._baseScale || 1.0;
        // E and B in phase (both sin of the same phase), crossed planes.
        const amp = 1.0 + 0.1 * Math.sin(this.phaseAcc);
        this.eRing.scale.set(base * amp, base * amp, 1);
        this.bRing.scale.set(base * amp, base * amp, 1);
        this.eRing.rotation.z += stepDt * (1.0 + omega * 0.5);
        this.bRing.rotation.y -= stepDt * (1.0 + omega * 0.5);

        // Traveling transverse wave along propagation axis.
        const pos = this.waveLine.geometry.attributes.position;
        const segs = this._waveSegs;
        const span = this._baseR * 3;
        const k = (Math.PI * 2) / (this._wavelength || 1);
        for (let i = 0; i <= segs; i++) {
            const x = -span / 2 + (span * i) / segs;
            const y = 0.28 * Math.sin(k * x - this.phaseAcc * 2.0);
            pos.setXYZ(i, x, y, 0);
        }
        pos.needsUpdate = true;
    }
}
