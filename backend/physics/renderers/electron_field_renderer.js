import * as THREE from '/js/vendor/graphics/three.js';

/**
 * WITIWYG Electron / Field Renderer
 * Renders an electron not as a hard point node, but as a delocalized charge-wave field distribution
 * shaped by energy, phase, charge, and momentum.
 */
export class ElectronFieldRenderer {
    constructor(group, entity) {
        this.group = group;
        this.entity = entity;
        this.initLayers();
    }

    initLayers() {
        // Layer 1: Delocalized Probability / Field Envelope (Translucent outer shell)
        const radius = Math.max(1.5, (this.entity.energy || 1.0) * 1.8);
        const geo = new THREE.SphereGeometry(radius, 24, 24);
        this.shellMat = new THREE.MeshBasicMaterial({
            color: this.entity.charge < 0 ? 0x00f0ff : 0xff2266, // Cyan for e-, Magenta for positron
            wireframe: true,
            transparent: true,
            opacity: 0.25,
            blending: THREE.AdditiveBlending,
            depthWrite: false
        });
        this.shellMesh = new THREE.Mesh(geo, this.shellMat);
        this.group.add(this.shellMesh);

        // Layer 2: Phase / Wave Ripple Rings
        const ringGeo = new THREE.TorusGeometry(radius * 1.3, 0.04, 8, 32);
        this.ringMat = new THREE.MeshBasicMaterial({
            color: 0x00ffcc,
            transparent: true,
            opacity: 0.5,
            blending: THREE.AdditiveBlending
        });
        this.ringMesh = new THREE.Mesh(ringGeo, this.ringMat);
        this.ringMesh.rotation.x = Math.PI / 2;
        this.group.add(this.ringMesh);

        // Layer 3: Directional Momentum Vector Indicator
        const lineGeo = new THREE.BufferGeometry();
        const linePos = new Float32Array([0, 0, 0, 0, 0, 0]); // Updated in update()
        lineGeo.setAttribute('position', new THREE.BufferAttribute(linePos, 3));
        const lineMat = new THREE.LineBasicMaterial({ color: 0xffff00, transparent: true, opacity: 0.7 });
        this.momentumLine = new THREE.Line(lineGeo, lineMat);
        this.group.add(this.momentumLine);
    }

    update(time, dt, entity) {
        this.entity = entity;
        
        // 1. Animate phase wave ripple
        const omega = 4.0;
        const pulse = 1.0 + 0.15 * Math.sin(time * omega + (entity.phase || 0));
        this.shellMesh.scale.set(pulse, pulse, pulse);
        
        // 2. Rotate phase ring
        this.ringMesh.rotation.z = time * 2.5;
        this.ringMat.opacity = 0.3 + 0.2 * Math.sin(time * 6.0);

        // 3. Orient momentum vector
        const vx = entity.velocity?.vx ?? 0;
        const vy = entity.velocity?.vy ?? 0;
        const vz = entity.velocity?.vz ?? 0;
        const vMag = Math.hypot(vx, vy, vz);
        
        if (vMag > 0.01) {
            this.momentumLine.visible = true;
            const posAttr = this.momentumLine.geometry.attributes.position;
            posAttr.setXYZ(0, 0, 0);
            // Scale momentum tail length
            const scale = Math.min(3.0, vMag * 0.5);
            posAttr.setXYZ(1, (vx / vMag) * scale, (vy / vMag) * scale, (vz / vMag) * scale);
            posAttr.needsUpdate = true;
        } else {
            this.momentumLine.visible = false;
        }
    }
}
