import * as THREE from '/js/vendor/graphics/three.js';

export class OpenSpaceTopology {
    constructor() {
        this.name = 'open';
        this.outerRadius = 260;
        this.equilibriumDist = 90;
        this.minSeparation = 46;
        this.provenance = 'computed';
        this.disclaimer = 'Computed open space with dynamic equilibrium and boundary containment.';
    }

    createMesh(scale = 1.0) {
        const group = new THREE.Group();
        group.name = 'manifold_open';

        const shellConfig = [
            { radius: 35, color: 0xffffff, opacity: 0.02 },
            { radius: 70, color: 0xfacc15, opacity: 0.03 },
            { radius: 110, color: 0xf97316, opacity: 0.04 },
            { radius: 155, color: 0xef4444, opacity: 0.06 },
            { radius: 205, color: 0xa855f7, opacity: 0.09 },
            { radius: 260, color: 0x3b82f6, opacity: 0.08 }
        ];

        shellConfig.forEach((cfg, index) => {
            const geometry = new THREE.SphereGeometry(cfg.radius * scale, 32, 32);
            const material = new THREE.MeshBasicMaterial({
                color: cfg.color,
                wireframe: true,
                transparent: true,
                opacity: cfg.opacity,
                blending: THREE.AdditiveBlending,
                depthWrite: false
            });

            const shellMesh = new THREE.Mesh(geometry, material);
            shellMesh.name = `shell_${index}`;
            group.add(shellMesh);
        });

        return group;
    }

    calculateTargets(nodes, scale = 1.0) {
        // Scale-aware target calculation for open space equilibrium
        const s = Math.max(0.25, scale);
        const count = nodes.length;
        if (count === 0) return;

        // Distribute nodes in a cubic lattice centered at origin
        const spacing = this.equilibriumDist * s;
        const side = Math.ceil(Math.cbrt(count));
        const offset = ((side - 1) * spacing) / 2;

        nodes.forEach((node, i) => {
            const x = (i % side) * spacing - offset;
            const y = (Math.floor(i / side) % side) * spacing - offset;
            const z = (Math.floor(i / (side * side))) * spacing - offset;
            node.targetX = x;
            node.targetY = y;
            node.targetZ = z;
        });
    }

    applyBoundaryForces(nodes, dt = 0.016, scale = 1.0, time = 0) {
        if (!Array.isArray(nodes) || nodes.length === 0) return;

        const s = Math.max(0.25, scale);
        const maxR = this.outerRadius * s;
        const softR = maxR * 0.85;
        const targetDist = this.equilibriumDist * Math.max(0.5, Math.min(2.0, s));

        // OPTIMIZATION: Use spatial bucketing for large node counts
        const NODE_COUNT_THRESHOLD = 100;
        const USE_BUCKETING = nodes.length > NODE_COUNT_THRESHOLD;
        let grid = null;
        let buckets = null;

        if (USE_BUCKETING) {
            const bucketSize = targetDist * 1.5;
            const gridSize = Math.ceil((maxR * 2) / bucketSize);
            grid = new Map();
            buckets = new Array(nodes.length).fill(null);

            for (let i = 0; i < nodes.length; i++) {
                const node = nodes[i];
                if (!node || node.isPinned) continue;

                const x = node.position ? node.position.x : (node.x ?? 0);
                const y = node.position ? node.position.y : (node.y ?? 0);
                const z = node.position ? node.position.z : (node.z ?? 0);

                const bx = Math.floor((x + maxR) / bucketSize);
                const by = Math.floor((y + maxR) / bucketSize);
                const bz = Math.floor((z + maxR) / bucketSize);
                const key = `${bx},${by},${bz}`;

                if (!grid.has(key)) grid.set(key, []);
                grid.get(key).push(i);
                buckets[i] = { bx, by, bz };
            }
        }

        const minSep = (this.minSeparation || 46) * Math.max(0.5, Math.min(2.0, s));
        const minSepSquared = minSep * minSep;

        for (let i = 0; i < nodes.length; i++) {
            const a = nodes[i];
            if (!a || a.isPinned || a === window.selectedNode) continue;

            const ax = a.position ? a.position.x : (a.x ?? 0);
            const ay = a.position ? a.position.y : (a.y ?? 0);
            const az = a.position ? a.position.z : (a.z ?? 0);

            let fx = a.fx || 0;
            let fy = a.fy || 0;
            let fz = a.fz || 0;

            // Pairwise forces with spatial bucketing optimization
            if (USE_BUCKETING) {
                const { bx, by, bz } = buckets[i];
                for (let dbx = -1; dbx <= 1; dbx++) {
                    for (let dby = -1; dby <= 1; dby++) {
                        for (let dbz = -1; dbz <= 1; dbz++) {
                            const key = `${bx + dbx},${by + dby},${bz + dbz}`;
                            const neighbors = grid.get(key);
                            if (!neighbors) continue;

                            for (const j of neighbors) {
                                if (i === j) continue;
                                const b = nodes[j];
                                if (!b) continue;

                                const bx2 = b.position ? b.position.x : (b.x ?? 0);
                                const by2 = b.position ? b.position.y : (b.y ?? 0);
                                const bz2 = b.position ? b.position.z : (b.z ?? 0);

                                let dx = ax - bx2;
                                let dy = ay - by2;
                                let dz = az - bz2;
                                let distSquared = dx*dx + dy*dy + dz*dz;

                                if (distSquared < minSepSquared) {
                                    if (distSquared < 1e-8) {
                                        const angle = ((i - j) * 2.3999632) + time * 0.05;
                                        dx = Math.cos(angle);
                                        dy = Math.sin(angle * 0.5);
                                        dz = Math.sin(angle);
                                        distSquared = 1.0;
                                    }

                                    const dist = Math.sqrt(distSquared);
                                    const nx = dx / dist;
                                    const ny = dy / dist;
                                    const nz = dz / dist;

                                    if (dist < minSep) {
                                        const push = ((minSep - dist) / minSep) * 75.0;
                                        fx += nx * push;
                                        fy += ny * push;
                                        fz += nz * push;
                                    } else if (dist > minSep * 1.6) {
                                        const pull = Math.min(36.0, ((dist - minSep * 1.6) / minSep) * 24.0);
                                        fx -= nx * pull;
                                        fy -= ny * pull;
                                        fz -= nz * pull;
                                    }
                                }
                            }
                        }
                    }
                }
            } else {
                // Direct pairwise for small node counts
                for (let j = 0; j < nodes.length; j++) {
                    if (i === j) continue;
                    const b = nodes[j];
                    if (!b) continue;

                    const bx = b.position ? b.position.x : (b.x ?? 0);
                    const by = b.position ? b.position.y : (b.y ?? 0);
                    const bz = b.position ? b.position.z : (b.z ?? 0);

                    let dx = ax - bx;
                    let dy = ay - by;
                    let dz = az - bz;
                    let distSquared = dx*dx + dy*dy + dz*dz;

                    if (distSquared < 1e-8) {
                        const angle = ((i - j) * 2.3999632) + time * 0.05;
                        dx = Math.cos(angle);
                        dy = Math.sin(angle * 0.5);
                        dz = Math.sin(angle);
                        distSquared = 1.0;
                    }

                    const dist = Math.sqrt(distSquared);
                    const nx = dx / dist;
                    const ny = dy / dist;
                    const nz = dz / dist;

                    if (dist < minSep) {
                        const push = ((minSep - dist) / minSep) * 75.0;
                        fx += nx * push;
                        fy += ny * push;
                        fz += nz * push;
                    } else if (dist > minSep * 1.6) {
                        const pull = Math.min(36.0, ((dist - minSep * 1.6) / minSep) * 24.0);
                        fx -= nx * pull;
                        fy -= ny * pull;
                        fz -= nz * pull;
                    }
                }
            }

            // Boundary containment
            const r = Math.hypot(ax, ay, az);
            if (r > softR && r > 1e-4) {
                const excess = (r - softR) / Math.max(1.0, maxR - softR);
                const pullIn = Math.min(140.0, excess * excess * 75.0);
                fx -= (ax / r) * pullIn;
                fy -= (ay / r) * pullIn;
                fz -= (az / r) * pullIn;
            }

            a.fx = fx;
            a.fy = fy;
            a.fz = fz;
        }
    }

    enforceConstraints(nodePositions, scale = 1.0) {
        if (!Array.isArray(nodePositions) || nodePositions.length === 0) return nodePositions;

        const maxR = this.outerRadius * Math.max(0.25, scale);

        for (let i = 0; i < nodePositions.length; i++) {
            const node = nodePositions[i];
            if (!node || node.isPinned || node.pinned || node.fixed || node === window.selectedNode) continue;
            if (!node) continue;

            let x = node.position ? node.position.x : (node.x ?? 0);
            let y = node.position ? node.position.y : (node.y ?? 0);
            let z = node.position ? node.position.z : (node.z ?? 0);

            if (!Number.isFinite(x)) x = 0;
            if (!Number.isFinite(y)) y = 0;
            if (!Number.isFinite(z)) z = 0;

            const r = Math.hypot(x, y, z);
            if (r > maxR && r > 1e-4) {
                const ratio = maxR / r;
                x *= ratio;
                y *= ratio;
                z *= ratio;

                if (typeof node.vx === 'number') node.vx *= 0.85;
                if (typeof node.vy === 'number') node.vy *= 0.85;
                if (typeof node.vz === 'number') node.vz *= 0.85;
            }

            node.x = x;
            node.y = y;
            node.z = z;
            if (node.position && typeof node.position.set === 'function') {
                node.position.set(x, y, z);
            }
        }

        return nodePositions;
    }
}
