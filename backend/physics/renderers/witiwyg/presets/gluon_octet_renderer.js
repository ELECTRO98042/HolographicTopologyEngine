import * as THREE from '/js/vendor/graphics/three.js';
import { WitiwygBaseRenderer, readLiveNumber } from '../../_base_witiwyg.js';

// SU(3) adjoint octet: color-anticolor basis states (without the singlet).
const COLOR = [0xef4444, 0x22c55e, 0x3b82f6]; // R, G, B
const OCTET_PAIRS = [
    [COLOR[0], COLOR[1]], // r anti-g
    [COLOR[0], COLOR[2]], // r anti-b
    [COLOR[1], COLOR[0]], // g anti-r
    [COLOR[1], COLOR[2]], // g anti-b
    [COLOR[2], COLOR[0]], // b anti-r
    [COLOR[2], COLOR[1]], // b anti-g
    [0xf59e0b, 0x8b5cf6], // lambda-8 combination
    [0x14b8a6, 0xec4899]  // lambda-3 combination
];

/**
 * GluonOctetRenderer
 * One gluon from the SU(3) adjoint octet: a color-anticolor state.
 *
 * True-Physics contract:
 * - Octet index (0..7) selects an actual color-anticolor basis state; the two
 *   loops encode color (solid) vs anticolor (dimmer) distinctly.
 * - Coupling drives the exchange rate; no fixed red/green default.
 */
export class GluonOctetRenderer extends WitiwygBaseRenderer {
    initLayers() {
        const r = 0.82;
        this._baseR = r;

        const loopGeo = new THREE.TorusGeometry(r * 0.78, 0.045, 10, 36);
        this.loopAMat = new THREE.MeshBasicMaterial({
            color: COLOR[0],
            transparent: true,
            opacity: 0.85,
            blending: THREE.AdditiveBlending,
            depthWrite: false
        });
        this.loopA = new THREE.Mesh(loopGeo, this.loopAMat);
        this.loopA.position.x = -r * 0.25;
        this.group.add(this.loopA);
        this.trackMesh(this.loopA);

        this.loopBMat = new THREE.MeshBasicMaterial({
            color: COLOR[1],
            transparent: true,
            opacity: 0.55,
            wireframe: true,
            blending: THREE.AdditiveBlending,
            depthWrite: false
        });
        this.loopB = new THREE.Mesh(loopGeo, this.loopBMat);
        this.loopB.position.x = r * 0.25;
        this.loopB.rotation.y = Math.PI / 3;
        this.group.add(this.loopB);
        this.trackMesh(this.loopB);
    }

    applyLiveProperties(entity) {
        const octetIdx = Math.abs(Math.round(readLiveNumber(entity, ['octetIndex', 'colorIndex'], 0))) % 8;
        const [c1, c2] = OCTET_PAIRS[octetIdx];
        this.loopAMat.color.setHex(c1); // color
        this.loopBMat.color.setHex(c2); // anticolor
    }

    stepAnimation(stepDt, time, entity) {
        const coupling = Math.max(0.3, Math.abs(readLiveNumber(entity, ['coupling', 'g', 'tension'], 1.0)));
        const rate = 1.6 + coupling * 2.0;
        // Color-anticolor exchange is antiparallel.
        this.loopA.rotation.x += stepDt * rate;
        this.loopB.rotation.y -= stepDt * rate * 1.1;
    }
}
