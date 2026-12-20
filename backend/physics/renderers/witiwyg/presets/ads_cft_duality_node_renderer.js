import * as THREE from '/js/vendor/graphics/three.js';
import { WitiwygBaseRenderer, readLiveNumber } from '../../_base_witiwyg.js';

/**
 * AdsCftDualityNodeRenderer
 * A single AdS/CFT dictionary node: bulk interior operator <-> boundary CFT.
 *
 * True-Physics contract:
 * - Bulk node sits at radial depth z (deeper -> further from boundary).
 * - Boundary ring is the fixed conformal boundary; a radial connector encodes
 *   the bulk-to-boundary dictionary map.
 * - Connector opacity tracks depth; bounded shimmer only, no node translation.
 */
export class AdsCftDualityNodeRenderer extends WitiwygBaseRenderer {
    initLayers() {
        const r = 1.1;
        this._baseR = r;

        // Interior bulk dual node.
        const bulkGeo = new THREE.OctahedronGeometry(0.32, 0);
        this.bulkMat = new THREE.MeshBasicMaterial({
            color: 0x38bdf8,
            transparent: true,
            opacity: 0.9,
            depthWrite: false
        });
        this.bulkNode = new THREE.Mesh(bulkGeo, this.bulkMat);
        this.bulkNode.position.set(0, -r * 0.35, 0);
        this.group.add(this.bulkNode);
        this.trackMesh(this.bulkNode);

        // Boundary CFT anchor ring (fixed conformal boundary).
        const cftGeo = new THREE.TorusGeometry(r, 0.035, 8, 48);
        this.cftMat = new THREE.MeshBasicMaterial({
            color: 0xf472b6,
            transparent: true,
            opacity: 0.75,
            blending: THREE.AdditiveBlending,
            depthWrite: false
        });
        this.cftRing = new THREE.Mesh(cftGeo, this.cftMat);
        this.cftRing.position.set(0, r * 0.35, 0);
        this.cftRing.rotation.x = Math.PI / 2;
        this.group.add(this.cftRing);
        this.trackMesh(this.cftRing);

        // Holographic radial connector between bulk node and boundary ring.
        const connPts = new Float32Array([0, -r * 0.35, 0, 0, r * 0.35, 0]);
        const connGeo = new THREE.BufferGeometry();
        connGeo.setAttribute('position', new THREE.BufferAttribute(connPts, 3));
        this.connMat = new THREE.LineBasicMaterial({
            color: 0xfbbf24,
            transparent: true,
            opacity: 0.8
        });
        this.connector = new THREE.LineSegments(connGeo, this.connMat);
        this.group.add(this.connector);
        this.trackMesh(this.connector);
    }

    applyLiveProperties(entity) {
        const depth = Math.max(0.2, Math.abs(readLiveNumber(entity, ['z', 'depth', 'adsDepth'], 1.0)));
        // Deeper bulk penetration -> larger separation from the boundary.
        const yOffset = Math.min(1.4, 0.25 + depth * 0.25);
        this.bulkNode.position.y = -yOffset;
        this.cftRing.position.y = yOffset;
        this._depth = depth;
        this._baseConnOpacity = Math.max(0.35, Math.min(0.9, 0.9 / (1 + depth * 0.3)));
        this.connMat.opacity = this._baseConnOpacity;
    }

    stepAnimation(stepDt) {
        // Bounded dictionary-phase cues; boundary ring remains the fixed screen.
        this.phaseAcc += stepDt * 1.8;
        this.bulkNode.rotation.y += stepDt * 1.4;
        this.cftRing.rotation.z -= stepDt * 0.6;
        // Absolute reassignment (never compound) so opacity stays bounded.
        this.connMat.opacity = (this._baseConnOpacity || 0.8) * (0.9 + 0.1 * Math.sin(this.phaseAcc));
    }
}
