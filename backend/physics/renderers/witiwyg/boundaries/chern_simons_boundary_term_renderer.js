import * as THREE from '/js/vendor/graphics/three.js';
import { WitiwygBaseRenderer, readLiveNumber } from '../../_base_witiwyg.js';

/**
 * ChernSimonsBoundaryTermRenderer
 * A Chern-Simons term induces a chiral WZW edge state on the boundary.
 *
 * True-Physics contract:
 * - Holonomy loop = boundary gauge holonomy.
 * - Chiral edge modes circulate in ONE direction; sign(k) sets chirality and
 *   |k| bounds the number of edge markers (quantized edge degeneracy).
 * - Motion is strictly along the boundary (edge-localized), never radial drift.
 */
export class ChernSimonsBoundaryTermRenderer extends WitiwygBaseRenderer {
    initLayers() {
        const r = Math.max(1.0, readLiveNumber(this.entity, ['radius', 'extent'], 1.8));
        this._baseR = r;

        // Boundary holonomy loop.
        const holonomyGeo = new THREE.TorusGeometry(r, 0.05, 10, 56);
        this.holonomyMat = new THREE.MeshBasicMaterial({
            color: 0xa855f7,
            transparent: true,
            opacity: 0.82,
            blending: THREE.AdditiveBlending,
            depthWrite: false
        });
        this.holonomyLoop = new THREE.Mesh(holonomyGeo, this.holonomyMat);
        this.group.add(this.holonomyLoop);
        this.trackMesh(this.holonomyLoop);

        // Chiral edge-state markers (rebuilt when |k| changes).
        this.edgeMarkers = [];
        this._lastCount = null;
        this.edgeMat = new THREE.MeshBasicMaterial({ color: 0x34d399 });
        this.trackResource(null, this.edgeMat);
    }

    _rebuildEdgeMarkers(count) {
        for (const m of this.edgeMarkers) {
            this.group.remove(m);
            if (m.geometry && m.geometry.dispose) m.geometry.dispose();
        }
        this.edgeMarkers = [];
        const geo = new THREE.OctahedronGeometry(0.14, 0);
        for (let i = 0; i < count; i++) {
            const m = new THREE.Mesh(geo, this.edgeMat);
            this.group.add(m);
            this.trackMesh(m);
            this.edgeMarkers.push(m);
        }
    }

    applyLiveProperties(entity) {
        const k = Math.round(readLiveNumber(entity, ['level', 'k', 'winding'], 1)) || 1;
        this._chirality = k >= 0 ? 1 : -1;
        this.holonomyMat.color.setHex(k >= 0 ? 0xa855f7 : 0xf43f5e);
        const count = Math.min(6, Math.max(1, Math.abs(k)));
        if (count !== this._lastCount) {
            this._rebuildEdgeMarkers(count);
            this._lastCount = count;
        }
    }

    stepAnimation(stepDt, time, entity) {
        const k = Math.abs(readLiveNumber(entity, ['level', 'k', 'winding'], 1));
        const dir = this._chirality || 1;
        const speed = (0.9 + k * 0.5) * dir;
        this.phaseAcc += stepDt * speed;
        const r = this._baseR || 1.8;
        for (let i = 0; i < this.edgeMarkers.length; i++) {
            const a = this.phaseAcc + (i * Math.PI * 2) / this.edgeMarkers.length;
            this.edgeMarkers[i].position.set(Math.cos(a) * r, Math.sin(a) * r, 0);
        }
    }
}
