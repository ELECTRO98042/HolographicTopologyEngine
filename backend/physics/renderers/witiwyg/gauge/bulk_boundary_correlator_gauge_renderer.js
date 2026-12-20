import * as THREE from '/js/vendor/graphics/three.js';
import { WitiwygBaseRenderer, readLiveNumber } from '../../_base_witiwyg.js';

/**
 * BulkBoundaryCorrelatorGaugeRenderer
 * Boundary two-point function mediated by a bulk geodesic:
 *   <O(x) O(y)> ~ exp(-Delta * L(x,y)), with L the geodesic length in AdS.
 *
 * True-Physics contract:
 * - Geodesic arc connects two boundary operator insertions.
 * - Scaling dimension Delta (delta/qe) sets attenuation: larger Delta ->
 *   fainter, faster-decaying correlator.
 * - Propagator beads along the geodesic fade with depth (bulk-to-boundary falloff).
 * - A bounded flow phase indicates propagation, not spatial drift.
 */
export class BulkBoundaryCorrelatorGaugeRenderer extends WitiwygBaseRenderer {
    initLayers() {
        const span = Math.max(1.2, readLiveNumber(this.entity, ['separation', 'radius', 'extent'], 2.2));
        this._baseSpan = span;

        const curve = new THREE.QuadraticBezierCurve3(
            new THREE.Vector3(-span * 0.7, 0, 0),
            new THREE.Vector3(0, span * 0.65, 0),
            new THREE.Vector3(span * 0.7, 0, 0)
        );
        const tubeGeo = new THREE.TubeGeometry(curve, 32, 0.045, 8, false);
        this.arcMat = new THREE.MeshBasicMaterial({
            color: 0x38bdf8,
            transparent: true,
            opacity: 0.78,
            blending: THREE.AdditiveBlending,
            depthWrite: false
        });
        this.arcMesh = new THREE.Mesh(tubeGeo, this.arcMat);
        this.group.add(this.arcMesh);
        this.trackMesh(this.arcMesh);

        // Boundary operator insertions.
        const anchorGeo = new THREE.SphereGeometry(0.14, 12, 12);
        this.anchorMat = new THREE.MeshBasicMaterial({ color: 0xfacc15 });
        this.leftAnchor = new THREE.Mesh(anchorGeo, this.anchorMat);
        this.leftAnchor.position.set(-span * 0.7, 0, 0);
        this.rightAnchor = new THREE.Mesh(anchorGeo, this.anchorMat);
        this.rightAnchor.position.set(span * 0.7, 0, 0);
        this.group.add(this.leftAnchor, this.rightAnchor);
        this.trackMesh(this.leftAnchor);
        this.trackMesh(this.rightAnchor);

        // Propagator beads along the geodesic (attenuation cue).
        this.beads = [];
        const beadGeo = new THREE.SphereGeometry(0.05, 8, 8);
        for (let i = 0; i < 7; i++) {
            const t = (i + 1) / 8;
            const p = curve.getPoint(t);
            const mat = new THREE.MeshBasicMaterial({
                color: 0x7dd3fc,
                transparent: true,
                opacity: 0.7,
                depthWrite: false
            });
            const bead = new THREE.Mesh(beadGeo, mat);
            bead.position.copy(p);
            this.group.add(bead);
            this.trackMesh(bead);
            this.beads.push(bead);
        }
    }

    applyLiveProperties(entity) {
        const delta = Math.max(0.3, readLiveNumber(entity, ['dimension', 'delta', 'qe'], 1.0));
        // exp(-Delta * L) attenuation, clamped for visibility.
        this._attenuation = Math.max(0.2, Math.min(0.95, 0.9 / Math.sqrt(delta)));
        this.arcMat.opacity = this._attenuation;
    }

    stepAnimation(stepDt) {
        // Bounded propagation flow along the geodesic (no geometry motion).
        this.phaseAcc += stepDt * 1.6;
        for (let i = 0; i < this.beads.length; i++) {
            const depth = Math.sin((i / (this.beads.length - 1)) * Math.PI); // max at mid-bulk
            const flow = 0.5 + 0.5 * Math.sin(this.phaseAcc - i * 0.7);
            this.beads[i].material.opacity = this._attenuation * (1 - 0.6 * depth) * (0.4 + 0.6 * flow);
        }
    }
}
