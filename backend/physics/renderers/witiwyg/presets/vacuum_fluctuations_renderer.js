import * as THREE from '/js/vendor/graphics/three.js';
import { WitiwygBaseRenderer, readLiveNumber } from '../../_base_witiwyg.js';

/**
 * VacuumFluctuationsRenderer
 * Quantum vacuum foam: virtual zero-point fluctuations of the fields.
 *
 * True-Physics contract:
 * - Deterministic Fibonacci sphere sampling; every point has a fixed base
 *   position and a bounded radial oscillation (no random walk/teleport).
 * - Zero-point energy sets the fluctuation amplitude (log-scaled, clamped).
 * - Points stay within a bounded shell; never drift away from the node.
 */
export class VacuumFluctuationsRenderer extends WitiwygBaseRenderer {
    initLayers() {
        const count = 96;
        const r = 1.25;
        this._baseR = r;

        const positions = new Float32Array(count * 3);
        this._basePositions = new Float32Array(count * 3);
        this._phases = new Float32Array(count);
        for (let i = 0; i < count; i++) {
            // Deterministic Fibonacci spherical distribution.
            const phi = Math.acos(1 - (2 * (i + 0.5)) / count);
            const theta = Math.PI * (1 + Math.sqrt(5)) * i;
            const rad = r * (0.45 + 0.55 * ((i % 7) / 6));
            const x = rad * Math.sin(phi) * Math.cos(theta);
            const y = rad * Math.cos(phi);
            const z = rad * Math.sin(phi) * Math.sin(theta);
            positions[i * 3] = x;
            positions[i * 3 + 1] = y;
            positions[i * 3 + 2] = z;
            this._basePositions[i * 3] = x;
            this._basePositions[i * 3 + 1] = y;
            this._basePositions[i * 3 + 2] = z;
            this._phases[i] = (i * 0.61803398875) * Math.PI * 2;
        }

        const ptsGeo = new THREE.BufferGeometry();
        ptsGeo.setAttribute('position', new THREE.BufferAttribute(positions, 3));
        this.ptsMat = new THREE.PointsMaterial({
            color: 0x67e8f9,
            size: 0.065,
            transparent: true,
            opacity: 0.72,
            blending: THREE.AdditiveBlending,
            depthWrite: false
        });
        this.foamPoints = new THREE.Points(ptsGeo, this.ptsMat);
        this.group.add(this.foamPoints);
        this.trackMesh(this.foamPoints);
    }

    applyLiveProperties(entity) {
        const energy = Math.max(0.1, Math.abs(readLiveNumber(entity, ['energy', 'zpe', 'vacuumEnergy'], 1.0)));
        this.ptsMat.opacity = Math.max(0.25, Math.min(0.95, 0.45 + Math.log1p(energy) * 0.25));
        // Zero-point amplitude: log-scaled and clamped so points remain bounded.
        this._amplitude = Math.min(0.12, 0.04 + Math.log1p(energy) * 0.03);
    }

    stepAnimation(stepDt) {
        this.phaseAcc += stepDt * 3.5;
        const pos = this.foamPoints.geometry.attributes.position;
        const amp = this._amplitude || 0.05;
        const base = this._basePositions;
        for (let i = 0; i < pos.count; i++) {
            const p = this._phases[i];
            const pulse = 1 + amp * Math.sin(this.phaseAcc + p);
            pos.setXYZ(i, base[i * 3] * pulse, base[i * 3 + 1] * pulse, base[i * 3 + 2] * pulse);
        }
        pos.needsUpdate = true;
        // Very slow bounded frame rotation; the foam shell itself stays bounded.
        this.foamPoints.rotation.y += stepDt * 0.25;
    }
}
