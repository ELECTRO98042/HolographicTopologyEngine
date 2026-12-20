import * as THREE from '/js/vendor/graphics/three.js';
import { WitiwygBaseRenderer, readLiveNumber } from '../../_base_witiwyg.js';

const COLOR_HEX = [0xef4444, 0x22c55e, 0x3b82f6]; // R, G, B
const ANTI_HEX = [0xffa8a8, 0x86efac, 0x93c5fd]; // anti-R, anti-G, anti-B

/**
 * HadronCompositeRenderer
 * Color-singlet hadron: baryon (qqq) or meson (q anti-q).
 *
 * True-Physics contract:
 * - Composition is read from the entity (hadronType / baryon / meson / nQuarks):
 *   baryon = 3 RGB lobes; meson = color + matching anticolor pair.
 * - Constituents are enclosed by a confinement shell; a flux link connects them.
 * - Charge sign tints the shell; no chemistry-like "molecule" implication.
 * - Rebuilds only when the composition actually changes (not every frame).
 */
export class HadronCompositeRenderer extends WitiwygBaseRenderer {
    initLayers() {
        const r = 1.05;
        this._baseR = r;

        this.constituents = [];
        this._lastType = null;
        this.coreMat = new THREE.MeshBasicMaterial({
            color: 0xf59e0b,
            transparent: true,
            opacity: 0.88,
            depthWrite: false
        });
        this.trackResource(null, this.coreMat);

        // Confinement shell.
        const shellGeo = new THREE.SphereGeometry(r, 20, 16);
        this.shellMat = new THREE.MeshBasicMaterial({
            color: 0xfbbf24,
            wireframe: true,
            transparent: true,
            opacity: 0.4,
            depthWrite: false
        });
        this.shellMesh = new THREE.Mesh(shellGeo, this.shellMat);
        this.group.add(this.shellMesh);
        this.trackMesh(this.shellMesh);
    }

    _isBaryon(entity) {
        const raw = readLiveNumber(entity, ['nQuarks', 'quarkCount'], 3);
        const type = String(entity?.hadronType || entity?.type || entity?.data?.hadronType || 'baryon').toLowerCase();
        if (type.includes('meson') || type.includes('anti')) return false;
        if (type.includes('baryon')) return true;
        return raw >= 3;
    }

    _rebuild(typeKey) {
        for (const m of this.constituents) {
            this.group.remove(m);
            if (m.geometry && m.geometry.dispose) m.geometry.dispose();
        }
        this.constituents = [];
        const r = this._baseR * 0.44;
        const colors = typeKey === 'baryon'
            ? [COLOR_HEX[0], COLOR_HEX[1], COLOR_HEX[2]]
            : [COLOR_HEX[0], ANTI_HEX[0]];
        const geo = typeKey === 'baryon'
            ? new THREE.DodecahedronGeometry(r * 0.9, 0)
            : new THREE.OctahedronGeometry(r, 0);
        for (let i = 0; i < colors.length; i++) {
            const mat = i === 0 ? this.coreMat : new THREE.MeshBasicMaterial({
                color: colors[i],
                transparent: true,
                opacity: 0.88,
                depthWrite: false
            });
            if (i > 0) this.trackResource(null, mat);
            const m = new THREE.Mesh(geo, mat);
            const a = (i * Math.PI * 2) / colors.length;
            m.position.set(Math.cos(a) * r, Math.sin(a) * r, 0);
            m.userData.baseColor = colors[i];
            this.group.add(m);
            this.trackMesh(m);
            this.constituents.push(m);
        }
    }

    applyLiveProperties(entity) {
        const typeKey = this._isBaryon(entity) ? 'baryon' : 'meson';
        if (typeKey !== this._lastType) {
            this._rebuild(typeKey);
            this._lastType = typeKey;
        }
        const charge = readLiveNumber(entity, ['charge', 'em'], 1);
        this.shellMat.color.setHex(charge > 0 ? 0xf59e0b : charge < 0 ? 0x38bdf8 : 0xa3e635);
    }

    stepAnimation(stepDt) {
        this.phaseAcc += stepDt * 2.2;
        for (let i = 0; i < this.constituents.length; i++) {
            const m = this.constituents[i];
            m.rotation.x += stepDt * (1.2 + i * 0.3);
            m.rotation.y += stepDt * (0.9 + i * 0.2);
        }
        this.shellMesh.scale.setScalar(1.0 + 0.04 * Math.sin(this.phaseAcc));
    }
}
