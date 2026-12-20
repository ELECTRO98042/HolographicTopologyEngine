import * as THREE from '/js/vendor/graphics/three.js';
import { WitiwygBaseRenderer, readLiveNumber } from '../../_base_witiwyg.js';

/**
 * MinkowskiMetricRenderer
 * Flat spacetime (eta_mu_nu = diag(-1,+1,+1,+1)).
 *
 * True-Physics contract:
 * - Inertial frame: static lattice + orthogonal spatial axes. No frame dragging,
 *   no curvature, no unmotivated motion.
 * - Light cone: null generators at 45 degrees (c = 1). Future/past cones share
 *   an apex at the event origin.
 * - Only a minimal coordinate-time cue (gentle null-cone shimmer), dt-driven.
 */
export class MinkowskiMetricRenderer extends WitiwygBaseRenderer {
    initLayers() {
        const span = Math.max(2.0, readLiveNumber(this.entity, ['radius', 'extent'], 3.2));
        this._baseSpan = span;

        // Inertial coordinate cell (flat spatial slices).
        const boxGeo = new THREE.BoxGeometry(span, span, span);
        const edgesGeo = new THREE.EdgesGeometry(boxGeo);
        boxGeo.dispose();

        this.frameMat = new THREE.LineBasicMaterial({
            color: 0x38bdf8,
            transparent: true,
            opacity: 0.5
        });
        this.frameMesh = new THREE.LineSegments(edgesGeo, this.frameMat);
        this.group.add(this.frameMesh);
        this.trackMesh(this.frameMesh);

        // Orthogonal spatial axes of the inertial frame.
        const half = span * 0.7;
        const axisPts = new Float32Array([
            -half, 0, 0, half, 0, 0,
            0, -half, 0, 0, half, 0,
            0, 0, -half, 0, 0, half
        ]);
        const axisGeo = new THREE.BufferGeometry();
        axisGeo.setAttribute('position', new THREE.BufferAttribute(axisPts, 3));
        this.axisMat = new THREE.LineBasicMaterial({
            color: 0x7dd3fc,
            transparent: true,
            opacity: 0.3
        });
        this.axisLines = new THREE.LineSegments(axisGeo, this.axisMat);
        this.group.add(this.axisLines);
        this.trackMesh(this.axisLines);

        // Light cone: future and past null surfaces (45 degrees, c = 1).
        const coneH = span * 0.72;
        const coneGeo = new THREE.ConeGeometry(coneH, coneH, 32, 1, true);
        this.coneMat = new THREE.MeshBasicMaterial({
            color: 0xfbbf24,
            transparent: true,
            opacity: 0.16,
            side: THREE.DoubleSide,
            blending: THREE.AdditiveBlending,
            depthWrite: false
        });
        this.futureCone = new THREE.Mesh(coneGeo, this.coneMat);
        this.futureCone.position.y = coneH * 0.5; // apex at origin, opens +Y (future)
        this.group.add(this.futureCone);
        this.trackMesh(this.futureCone);

        this.pastCone = new THREE.Mesh(coneGeo, this.coneMat);
        this.pastCone.position.y = -coneH * 0.5;
        this.pastCone.rotation.x = Math.PI; // opens -Y (past)
        this.group.add(this.pastCone);
        this.trackMesh(this.pastCone);

        // Explicit null generator lines (45-degree worldlines of light).
        const nullPts = new Float32Array([
            0, 0, 0, coneH * 0.7, coneH * 0.7, 0,
            0, 0, 0, -coneH * 0.7, coneH * 0.7, 0,
            0, 0, 0, coneH * 0.7, -coneH * 0.7, 0,
            0, 0, 0, -coneH * 0.7, -coneH * 0.7, 0
        ]);
        const nullGeo = new THREE.BufferGeometry();
        nullGeo.setAttribute('position', new THREE.BufferAttribute(nullPts, 3));
        this.nullMat = new THREE.LineBasicMaterial({
            color: 0xfde68a,
            transparent: true,
            opacity: 0.6
        });
        this.nullLines = new THREE.LineSegments(nullGeo, this.nullMat);
        this.group.add(this.nullLines);
        this.trackMesh(this.nullLines);
    }

    applyLiveProperties(entity) {
        // Flat metric: only a uniform coordinate scale; no curvature-driven shape.
        const scale = Math.max(0.25, readLiveNumber(entity, ['worldScale', 'currentScale'], 1.0));
        this._uniformScale = scale;
        this.frameMesh.scale.setScalar(scale);
        this.axisLines.scale.setScalar(scale);
        this.futureCone.scale.setScalar(scale);
        this.pastCone.scale.setScalar(scale);
        this.nullLines.scale.setScalar(scale);
    }

    stepAnimation(stepDt) {
        // Minimal coordinate-time cue only: null cone shimmer. Axes stay fixed.
        this.phaseAcc += stepDt * 1.0;
        this.coneMat.opacity = 0.13 + 0.05 * Math.sin(this.phaseAcc);
        this.nullMat.opacity = 0.5 + 0.18 * Math.sin(this.phaseAcc);
    }
}
