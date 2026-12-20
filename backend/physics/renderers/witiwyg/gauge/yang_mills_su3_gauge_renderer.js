import * as THREE from '/js/vendor/graphics/three.js';
import { WitiwygBaseRenderer, readLiveNumber } from '../../_base_witiwyg.js';

/**
 * YangMillsSU3GaugeRenderer
 * SU(3) color gauge field: three fundamental color charges (R, G, B) bound by
 * an eight-gluon adjoint flux network.
 *
 * True-Physics contract:
 * - Fundamental color charges shown as RGB rings (not a fake literal 8-body).
 * - Adjoint gluon flux represented by connecting tubes between charges;
 *   coupling g drives flux strength and precession.
 * - Confinement cue: flux links keep the triplet tightly coupled.
 * - Manager owns group scale; renderer scales only its children.
 */
export class YangMillsSU3GaugeRenderer extends WitiwygBaseRenderer {
    initLayers() {
        const coupling = Math.max(0.2, Math.abs(readLiveNumber(this.entity, ['coupling', 'g', 'tension'], 1.0)));
        const r = Math.min(3.2, 1.15 + coupling * 0.45);
        this._baseR = r;

        const colors = [0xef4444, 0x22c55e, 0x3b82f6];
        this.tripletRings = [];
        this.colorCenters = [];
        for (let i = 0; i < 3; i++) {
            const geo = new THREE.TorusGeometry(r * 0.7, 0.045, 10, 44);
            const mat = new THREE.MeshBasicMaterial({
                color: colors[i],
                transparent: true,
                opacity: 0.78,
                blending: THREE.AdditiveBlending,
                depthWrite: false
            });
            const ring = new THREE.Mesh(geo, mat);
            const angle = (i * Math.PI * 2) / 3;
            const c = new THREE.Vector3(Math.cos(angle) * r * 0.4, Math.sin(angle) * r * 0.4, 0);
            ring.position.copy(c);
            ring.rotation.set(angle, angle * 0.7, 0);
            this.group.add(ring);
            this.trackMesh(ring);
            this.tripletRings.push(ring);
            this.colorCenters.push(c);
        }

        // Adjoint gluon flux tubes connecting color charges (confinement).
        this.fluxTubes = [];
        for (let i = 0; i < 3; i++) {
            const a = this.colorCenters[i];
            const b = this.colorCenters[(i + 1) % 3];
            const curve = new THREE.QuadraticBezierCurve3(
                a.clone(),
                new THREE.Vector3(0, 0, -r * 0.5).add(a.clone().add(b).multiplyScalar(0.5)),
                b.clone()
            );
            const geo = new THREE.TubeGeometry(curve, 18, 0.022, 6, false);
            const mat = new THREE.MeshBasicMaterial({
                color: 0xe2e8f0,
                transparent: true,
                opacity: 0.5,
                blending: THREE.AdditiveBlending,
                depthWrite: false
            });
            const tube = new THREE.Mesh(geo, mat);
            this.group.add(tube);
            this.trackMesh(tube);
            this.fluxTubes.push(tube);
        }
    }

    applyLiveProperties(entity) {
        const coupling = Math.max(0.2, Math.abs(readLiveNumber(entity, ['coupling', 'g', 'tension'], 1.0)));
        const r = Math.min(3.2, 1.15 + coupling * 0.45);
        // Manager owns group scale; renderer scales only its own children.
        this._visualRatio = r / Math.max(0.1, this._baseR || 1.0);
        this._coupling = coupling;
    }

    stepAnimation(stepDt, time, entity) {
        const g = this._coupling || 1.0;
        const omega = 1.0 + g * 1.6;
        const ratio = this._visualRatio || 1.0;
        for (let i = 0; i < this.tripletRings.length; i++) {
            const dir = i % 2 === 0 ? 1 : -1;
            const pulse = 1.0 + 0.05 * Math.sin(this.phaseAcc + i * 2.1);
            this.tripletRings[i].scale.setScalar(ratio * pulse);
            this.tripletRings[i].rotation.x += stepDt * omega * (0.8 + i * 0.25) * dir;
            this.tripletRings[i].rotation.y += stepDt * omega * 0.6;
            this.fluxTubes[i].material.opacity = 0.35 + 0.2 * Math.min(1, g);
        }
        this.phaseAcc += stepDt * omega;
    }
}
