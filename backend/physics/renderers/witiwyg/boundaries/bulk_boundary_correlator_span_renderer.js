import * as THREE from '/js/vendor/graphics/three.js';
import { WitiwygBaseRenderer, readLiveNumber } from '../../_base_witiwyg.js';

/**
 * BulkBoundaryCorrelatorSpanRenderer
 * Extremal surface spanning a boundary interval (the holographic geodesic
 * whose length computes a two-point function).
 *
 * True-Physics contract:
 * - A minimal surface "curtain" sags into the bulk between two boundary anchors.
 * - Scaling dimension delta controls attenuation (opacity), not spatial drift.
 * - The surface is static (extremal); only a bounded correlation shimmer.
 */
export class BulkBoundaryCorrelatorSpanRenderer extends WitiwygBaseRenderer {
    initLayers() {
        const span = Math.max(1.2, readLiveNumber(this.entity, ['radius', 'extent'], 2.2));
        this._baseSpan = span;

        // Boundary anchors.
        const anchorGeo = new THREE.SphereGeometry(0.1, 10, 10);
        this.anchorMat = new THREE.MeshBasicMaterial({ color: 0xfacc15 });
        this.leftAnchor = new THREE.Mesh(anchorGeo, this.anchorMat);
        this.leftAnchor.position.set(-span, 0, 0);
        this.rightAnchor = new THREE.Mesh(anchorGeo, this.anchorMat);
        this.rightAnchor.position.set(span, 0, 0);
        this.group.add(this.leftAnchor, this.rightAnchor);
        this.trackMesh(this.leftAnchor);
        this.trackMesh(this.rightAnchor);

        // Minimal-surface curtain: a grid sagging into the bulk (-Y) at center.
        const segX = 24;
        const segY = 8;
        const geo = new THREE.PlaneGeometry(2 * span, span * 0.9, segX, segY);
        const pos = geo.attributes.position;
        this._baseX = new Float32Array(pos.count);
        this._baseY = new Float32Array(pos.count);
        for (let i = 0; i < pos.count; i++) {
            this._baseX[i] = pos.getX(i);
            this._baseY[i] = pos.getY(i);
        }
        this.spanMat = new THREE.MeshBasicMaterial({
            color: 0xfbbf24,
            wireframe: true,
            transparent: true,
            opacity: 0.72,
            side: THREE.DoubleSide,
            blending: THREE.AdditiveBlending,
            depthWrite: false
        });
        this.spanMesh = new THREE.Mesh(geo, this.spanMat);
        this.group.add(this.spanMesh);
        this.trackMesh(this.spanMesh);
    }

    applyLiveProperties(entity) {
        const delta = Math.max(0.2, readLiveNumber(entity, ['dimension', 'delta', 'qe'], 1.5));
        this._attenuation = Math.max(0.2, Math.min(0.9, 1.1 / (1 + delta * 0.35)));
        this.spanMat.opacity = this._attenuation;
        // Sag depth tied to conformal dimension (larger delta -> deeper probe).
        this._sag = Math.min(1.0, 0.35 + delta * 0.18) * (this._baseSpan || 2.2);
    }

    stepAnimation(stepDt) {
        // Static extremal surface with bounded shimmer; no rotation.
        this.phaseAcc += stepDt * 1.2;
        const pos = this.spanMesh.geometry.attributes.position;
        const span = this._baseSpan || 2.2;
        for (let i = 0; i < pos.count; i++) {
            const x = this._baseX[i] / span;
            const y = this._baseY[i] / span;
            // cos profile: maximum sag at x=0, zero at boundary anchors.
            const sag = this._sag * 0.6 * Math.cos((x * Math.PI) / 2);
            const z = -sag + 0.06 * Math.sin(this.phaseAcc + x * 2.0 + y * 1.5);
            pos.setZ(i, z);
        }
        pos.needsUpdate = true;
    }
}
