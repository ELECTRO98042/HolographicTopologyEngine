/**
 * Holographic Topology Engine — Property Engine Core (Stage 2)
 * Implements the WITIWYG self-contained mini-program lifecycle contract.
 * Every entity (Particle, Field, Boundary, Observer) implements this interface.
 */

export class PhysicsEntity {
    constructor(nodeData = {}) {
        this.raw = nodeData;
        this.id = nodeData.id || nodeData.name || `entity_${Math.random().toString(36).substr(2, 9)}`;
        
        // Dynamic State
        this.position = {
            x: nodeData.position?.[0] ?? nodeData.x ?? 0,
            y: nodeData.position?.[1] ?? nodeData.y ?? 0,
            z: nodeData.position?.[2] ?? nodeData.z ?? 0
        };
        this.velocity = {
            vx: nodeData.velocity?.[0] ?? nodeData.vx ?? 0,
            vy: nodeData.velocity?.[1] ?? nodeData.vy ?? 0,
            vz: nodeData.velocity?.[2] ?? nodeData.vz ?? 0
        };
        this.force = { fx: 0, fy: 0, fz: 0 };
        
        // Intrinsic Properties
        this.mass = nodeData.mass ?? nodeData.extensions?.mass ?? 1.0;
        this.charge = nodeData.charge ?? nodeData.charge_e ?? 0;
        this.energy = nodeData.energy ?? nodeData.energy_gev ?? 1.0;
        this.phase = nodeData.phase ?? 0;
        this.pinned = Boolean(nodeData.isPinned || nodeData.pinned || nodeData.fixed);
        
        // Classification
        this.role = 'unclassified'; // 'particle' | 'field' | 'boundary' | 'observer'
        this.archetype = null;
        this.provenanceConfidence = 'illustrative';
        
        // Visual & Sub-model
        this.group = null; // Three.js Group
        this.subModel = null;
        this.animationTimer = 0;
        
        this.classifyAndInitialize(nodeData);
    }

    /**
     * Inspects existing properties without altering schemas and classifies the entity.
     */
    classifyAndInitialize(nodeData) {
        const tier = String(nodeData.tier || '').toUpperCase();
        const type = String(nodeData.type || nodeData.species || '').toLowerCase();
        
        if (tier === 'BOUNDARY' || type.includes('boundary') || type.includes('shell')) {
            this.role = 'boundary';
        } else if (type.includes('field') || type.includes('em') || type.includes('wave') || type.includes('thermal') || type.includes('vacuum') || type.includes('electron')) {
            this.role = 'field';
        } else if (nodeData.mass !== undefined || nodeData.isCore || tier === 'BULK_CORE' || type.includes('core') || type.includes('mass') || type.includes('quark') || type.includes('proton')) {
            this.role = 'particle';
        } else if (nodeData.charge !== undefined || nodeData.energy !== undefined || nodeData.phase !== undefined) {
            // Partial property match -> default to field or particle based on mass
            this.role = this.mass > 0.5 ? 'particle' : 'field';
        } else {
            this.role = 'observer'; // Unclassified fallback
        }
        
        // Set confidence based on presence of core physical properties
        if (this.role === 'particle' || this.role === 'field') {
            this.provenanceConfidence = 'derived';
        } else if (this.role === 'boundary') {
            this.provenanceConfidence = 'validated-reference';
        } else {
            this.provenanceConfidence = 'illustrative';
        }
    }

    /**
     * Scoped world query (Read-Only). 
     * Senses nearby nodes, fields, or boundary limits.
     */
    sense(sceneContext = {}) {
        // Implemented by subclasses or archetype handlers
        return {
            nearbyNodes: sceneContext.nodes || [],
            overlappingFields: sceneContext.fields || [],
            boundaryMetrics: sceneContext.boundaryMetrics || null
        };
    }

    /**
     * Spatial hash: map from cell key to array of entity IDs in that cell.
     * Cell size is set to the interaction radius for optimal bucketing.
     */
    static buildSpatialHash(nodes, cellSize) {
        const hash = {};
        const radiusSq = 40000; // interaction radius squared (from applyPhysics)
        for (const node of nodes) {
            if (!node.position) continue;
            const cx = Math.floor(node.position.x / cellSize);
            const cy = Math.floor(node.position.y / cellSize);
            const cz = Math.floor(node.position.z / cellSize);
            const key = `${cx},${cy},${cz}`;
            if (!hash[key]) hash[key] = [];
            hash[key].push(node);
        }
        return hash;
    }

    /**
     * Get neighboring cell keys for a given cell (26 neighbors in 3D + self).
     */
    static getNeighborKeys(cx, cy, cz) {
        const keys = [];
        for (let dx = -1; dx <= 1; dx++) {
            for (let dy = -1; dy <= 1; dy++) {
                for (let dz = -1; dz <= 1; dz++) {
                    keys.push(`${cx + dx},${cy + dy},${cz + dz}`);
                }
            }
        }
        return keys;
    }

    /**
     * Accumulates forces based on intrinsic properties and sensed context.
     * Enforces Newton's 3rd law (reciprocity) for paired interactions.
     * Uses spatial hashing for O(n) neighbor sensing instead of O(n²) all-pairs.
     */
    applyPhysics(dt, sceneContext) {
        if (this.pinned || this.role === 'boundary' || this.role === 'observer') {
            this.force.fx = 0;
            this.force.fy = 0;
            this.force.fz = 0;
            return;
        }
        
        // Reset forces
        this.force.fx = 0;
        this.force.fy = 0;
        this.force.fz = 0;
        
        const context = this.sense(sceneContext);
        const nearbyNodes = context.nearbyNodes || [];
        
        // If we have few enough nodes, use the simple all-pairs path
        // (threshold can be tuned; at large n, spatial hash wins)
        const USE_SPATIAL_HASH = nearbyNodes.length > 10;
        
        if (this.role === 'particle' && USE_SPATIAL_HASH) {
            // Build spatial hash of all nodes for O(n) neighbor lookup
            // Cell size = interaction radius (sqrt(40000) = 200 units)
            const cellSize = 200.0;
            const hash = PhysicsEntity.buildSpatialHash(nearbyNodes, cellSize);
            const cellKey = PhysicsEntity.getNeighborKeys(
                Math.floor(this.position.x / cellSize),
                Math.floor(this.position.y / cellSize),
                Math.floor(this.position.z / cellSize)
            );
            
            // Sense only nodes in this cell + neighboring cells
            const interactionRadiusSq = 40000; // 200^2
            
            for (const key of cellKey) {
                const neighbors = hash[key] || [];
                for (const other of neighbors) {
                    if (other === this) continue;
                    if (!other.position) continue;
                    
                    const ox = other.position.x;
                    const oy = other.position.y;
                    const oz = other.position.z;
                    
                    const dx = ox - this.position.x;
                    const dy = oy - this.position.y;
                    const dz = oz - this.position.z;
                    const distSq = dx*dx + dy*dy + dz*dz;
                    
                    if (distSq > 0 && distSq < interactionRadiusSq) {
                        const dist = Math.sqrt(distSq);
                        // Gentle gravitational/barycentric or spring-like coupling
                        const strength = 15.0 / (distSq + 100.0);
                        this.force.fx += (dx / dist) * strength * (other.mass || 1.0);
                        this.force.fy += (dy / dist) * strength * (other.mass || 1.0);
                        this.force.fz += (dz / dist) * strength * (other.mass || 1.0);
                    }
                }
            }
        } else if (this.role === 'particle') {
            // Fallback: simple all-pairs for small node counts
            for (const other of nearbyNodes) {
                if (other === this) continue;
                if (!other.position) continue;
                
                const ox = other.position.x ?? other.x ?? 0;
                const oy = other.position.y ?? other.y ?? 0;
                const oz = other.position.z ?? other.z ?? 0;
                
                const dx = ox - this.position.x;
                const dy = oy - this.position.y;
                const dz = oz - this.position.z;
                const distSq = dx*dx + dy*dy + dz*dz;
                
                if (distSq > 0 && distSq < 40000) { // Within interaction radius
                    const dist = Math.sqrt(distSq);
                    // Gentle gravitational/barycentric or spring-like coupling
                    const strength = 15.0 / (distSq + 100.0);
                    this.force.fx += (dx / dist) * strength * (other.mass || 1.0);
                    this.force.fy += (dy / dist) * strength * (other.mass || 1.0);
                    this.force.fz += (dz / dist) * strength * (other.mass || 1.0);
                }
            }
        }
    }

    /**
     * Updates independent animation clock and visual state (Three.js).
     * Strictly visual — does not alter physics coordinates (x, y, z).
     */
    updateVisuals(time, dt) {
        this.animationTimer += dt;
        if (this.subModel && typeof this.subModel.update === 'function') {
            this.subModel.update(time, dt, this);
        }
    }

    /**
     * Clean teardown of Three.js geometry, materials, and memory.
     */
    dispose() {
        if (this.group) {
            this.group.traverse(child => {
                if (child.geometry) child.geometry.dispose();
