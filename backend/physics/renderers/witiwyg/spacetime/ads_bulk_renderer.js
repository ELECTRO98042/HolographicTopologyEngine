import * as THREE from '/js/vendor/graphics/three.js';
import { WitiwygBaseRenderer, readLiveNumber } from '../../_base_witiwyg.js';

/**
 * AdsBulkRenderer
 * Poincare AdS slice: metric ds^2 = (l^2 / z^2)(dz^2 + dx_i^2 - dt^2).
 *
 * True-Physics contract:
 * - Radial warp factor 1/z: surfaces deeper in the bulk (larger z) are
 *   geometrically compressed; rings shrink as 1/z and are spaced by z.
 * - Boundary at z -> 0 is the largest ring; bulk depth z drives the warp.
 * - Geodesics bend toward larger z: a arc whose sag depth is set by z.
 * - No frame dragging; motion is a minimal warp shimmer only.
 */
export class AdsBulkRenderer extends WitiwygBaseRenderer {
    initLayers() {
        const r = Math.max(1.2, readLiveNumber(this.entity, ['radius', 'adsRadius', 'l'], 2.2));
        this._baseR = r;

        // AdS boundary ring (z -> 0, largest proper radius).
        const boundaryGeo = new THREE.TorusGeometry(r, 0.045, 10, 56);
        this.boundaryMat = new THREE.MeshBasicMaterial({
            color: 0x38bdf8,
            transparent: true,
            opacity: 0.75,
            blending: THREE.AdditiveBlending,
            depthWrite: false
        });
        this.boundaryRing = new THREE.Mesh(boundaryGeo, this.boundaryMat);
        this.boundaryRing.rotation.x = Math.PI / 2;
        this.group.add(this.boundaryRing);
        this.trackMesh(this.boundaryRing);

        // Warped depth rings: radius ~ 1/z, positioned along the bulk axis (-Y).
        this.depthRings = [];
        const depths = [0.5, 1.0, 1.6, 2.4];
        for (let i = 0; i < depths.length; i++) {
            const geo = new THREE.TorusGeometry(r / depths[i], 0.03, 8, 40);
            const mat = new THREE.MeshBasicMaterial({
                color: 0x0284c7,
                transparent: true,
                opacity: 0.55 - i * 0.08,
                blending: THREE.AdditiveBlending,
                depthWrite: false
            });
            const ring = new THREE.Mesh(geo, mat);
            ring.rotation.x = Math.PI / 2;
            this.group.add(ring);
            this.trackMesh(ring);
            this.depthRings.push({ ring, z: depths[i] });
        }

        // Boundary-to-bulk geodesic arc (semicircle bending into the bulk).
        const arcPts = [];
        const segments = 24;
        for (let i = 0; i <= segments; i++) {
            const t = i / segments;
            const x = -r + 2 * r * t;
            const y = -Math.sin(Math.PI * t) * r * 0.6; // dips toward -Y (bulk)
            arcPts.push(x, y, 0);
        }
        const arcGeo = new THREE.BufferGeometry();
        arcGeo.setAttribute('position', new THREE.BufferAttribute(new Float32Array(arcPts), 3));
        this.geodesicMat = new THREE.LineBasicMaterial({
            color: 0xf472b6,
            transparent: true,
            opacity: 0.8
        });
        this.geodesic = new THREE.Line(arcGeo, this.geodesicMat);
        this.group.add(this.geodesic);
        this.trackMesh(this.geodesic);
    }

    applyLiveProperties(entity) {
        const z = Math.max(0.2, readLiveNumber(entity, ['z', 'depth'], 1.0));
        // Warp: deeper bulk compresses radial extent as 1/z.
        const warp = Math.max(0.35, Math.min(3.0, 1.0 / z));
        this._warp = warp;
        this._z = z;

        for (const { ring, z: dz } of this.depthRings) {
            ring.scale.setScalar(warp / dz);
            ring.position.y = -dz * 0.55 * warp;
        }
        // Geodesic sag grows with z (deeper bulk probe).
        this.geodesic.scale.set(1, Math.min(2.2, z * 0.9), 1);
    }

    stepAnimation(stepDt) {
        // Minimal warp shimmer; boundary ring remains fixed at z -> 0.
        this.phaseAcc += stepDt * 0.8;
        for (let i = 0; i < this.depthRings.length; i++) {
            this.depthRings[i].ring.material.opacity = (0.5 - i * 0.07) + 0.06 * Math.sin(this.phaseAcc - i * 0.7);
        }
    }
}
