import * as THREE from '/js/vendor/graphics/three.js';
import { WitiwygBaseRenderer, readLiveNumber } from '../../_base_witiwyg.js';

const COLOR_CHARGE_HEX = [0xef4444, 0x22c55e, 0x3b82f6]; // R, G, B

/**
 * QuarkConfinementRenderer
 * A single color-charged quark with its confinement field.
 *
 * True-Physics contract:
 * - Core color encodes the color charge (R/G/B); no fixed red default.
 * - Confinement shell + radial flux lines represent the color field; string
 *   tension sets the confinement radius (higher tension -> tighter shell).
 * - Bounded breathing only; a free quark is never shown escaping the shell.
 */
export class QuarkConfinementRenderer extends WitiwygBaseRenderer {
    initLayers() {
        const r = 0.68;
        this._baseR = r;

        // Color-charge core.
        const coreGeo = new THREE.OctahedronGeometry(r * 0.45, 0);
        this.coreMat = new THREE.MeshBasicMaterial({
            color: COLOR_CHARGE_HEX[0],
            transparent: true,
            opacity: 0.9,
            depthWrite: false
        });
        this.coreMesh = new THREE.Mesh(coreGeo, this.coreMat);
        this.group.add(this.coreMesh);
        this.trackMesh(this.coreMesh);

        // Confinement field shell.
        const confineGeo = new THREE.SphereGeometry(r, 18, 18);
        this.confineMat = new THREE.MeshBasicMaterial({
            color: 0xf97316,
            wireframe: true,
            transparent: true,
            opacity: 0.45,
            depthWrite: false
        });
        this.confineMesh = new THREE.Mesh(confineGeo, this.confineMat);
        this.group.add(this.confineMesh);
        this.trackMesh(this.confineMesh);

        // Radial color-flux lines (confinement field).
        const fluxPts = [];
        const spokes = 10;
        for (let i = 0; i < spokes; i++) {
            const a = (i * Math.PI * 2) / spokes;
            fluxPts.push(Math.cos(a) * r * 0.45, 0, Math.sin(a) * r * 0.45);
            fluxPts.push(Math.cos(a) * r * 0.95, 0, Math.sin(a) * r * 0.95);
        }
        const fluxGeo = new THREE.BufferGeometry();
        fluxGeo.setAttribute('position', new THREE.BufferAttribute(new Float32Array(fluxPts), 3));
        this.fluxMat = new THREE.LineBasicMaterial({ color: 0xf97316, transparent: true, opacity: 0.5 });
        this.fluxLines = new THREE.LineSegments(fluxGeo, this.fluxMat);
        this.group.add(this.fluxLines);
        this.trackMesh(this.fluxLines);
    }

    applyLiveProperties(entity) {
        const idx = Math.abs(Math.round(readLiveNumber(entity, ['colorIndex', 'colorCharge'], 0))) % 3;
        const hex = COLOR_CHARGE_HEX[idx];
        this.coreMat.color.setHex(hex);
        this.confineMat.color.setHex(hex);
        this.fluxMat.color.setHex(hex);
        const tension = Math.max(0.2, Math.abs(readLiveNumber(entity, ['tension', 'stringTension'], 1.0)));
        // Higher tension -> tighter confinement shell.
        this._shellScale = Math.max(0.6, Math.min(1.3, 1.0 / Math.sqrt(tension)));
    }

    stepAnimation(stepDt) {
        // Bounded confinement breathing; core never leaves the shell.
        this.phaseAcc += stepDt * 2.4;
        this.coreMesh.rotation.y += stepDt * 1.9;
        const breath = 1.0 + 0.05 * Math.sin(this.phaseAcc);
        const s = (this._shellScale || 1) * breath;
        this.confineMesh.scale.setScalar(s);
        this.fluxLines.scale.setScalar(s);
    }
}
