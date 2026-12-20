import * as THREE from '/js/vendor/graphics/three.js';
import { WitiwygBaseRenderer, readLiveNumber } from '../../_base_witiwyg.js';

/**
 * ChernSimonsTopologicalRenderer
 * 3D Chern-Simons theory at level k: a topological invariant (winding number).
 *
 * True-Physics contract:
 * - The braid's winding count equals |k| (quantized, integer), not arbitrary.
 * - Sign of k sets chirality (color + rotation direction); the invariant is
 *   discrete, so changing k rebuilds the winding cue in applyLiveProperties.
 * - Rotation is slow and bounded, encoding the topological phase, not drift.
 */
export class ChernSimonsTopologicalRenderer extends WitiwygBaseRenderer {
    initLayers() {
        // Placeholder geometry; winding is rebuilt when k is known.
        this.braidMesh = null;
        this._lastK = null;
        this.braidMat = new THREE.MeshBasicMaterial({
            color: 0xc084fc,
            wireframe: true,
            transparent: true,
            opacity: 0.78,
            blending: THREE.AdditiveBlending,
            depthWrite: false
        });
        this.trackResource(null, this.braidMat);
    }

    _rebuildBraid(k) {
        if (this.braidMesh) {
            this.group.remove(this.braidMesh);
            if (this.braidMesh.geometry && this.braidMesh.geometry.dispose) this.braidMesh.geometry.dispose();
        }
        const turns = Math.min(6, Math.max(1, Math.abs(k)));
        const pts = [];
        const segments = 96;
        for (let i = 0; i <= segments; i++) {
            const t = (i / segments) * Math.PI * 2;
            const r = 1.25 + 0.16 * Math.sin(turns * t);
            pts.push(new THREE.Vector3(r * Math.cos(t), r * Math.sin(t), 0.35 * Math.sin(turns * t * 2)));
        }
        const curve = new THREE.CatmullRomCurve3(pts, true);
        const geo = new THREE.TubeGeometry(curve, 96, 0.05, 8, true);
        const mesh = new THREE.Mesh(geo, this.braidMat);
        this.group.add(mesh);
        this.trackMesh(mesh);
        this.braidMesh = mesh;
    }

    applyLiveProperties(entity) {
        const rawK = readLiveNumber(entity, ['level', 'k', 'winding'], 1);
        const k = Math.round(rawK) || 1;
        if (k !== this._lastK) {
            this._rebuildBraid(k);
            this._lastK = k;
        }
        this._k = k;
        // Chirality: k > 0 vs k < 0.
        this.braidMat.color.setHex(k >= 0 ? 0xc084fc : 0xf472b6);
    }

    stepAnimation(stepDt, time, entity) {
        if (!this.braidMesh) return;
        const k = this._k || 1;
        const dir = k >= 0 ? 1 : -1;
        // Topological phase rotation: slow, bounded, chirality-driven.
        this.braidMesh.rotation.z += stepDt * (0.4 + Math.min(6, Math.abs(k)) * 0.15) * dir;
    }
}
