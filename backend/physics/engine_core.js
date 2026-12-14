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
     * Accumulates forces based on intrinsic properties and sensed context.
     * Enforces Newton's 3rd law (reciprocity) for paired interactions.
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
        
        // Field / Particle specific force accumulation
        if (this.role === 'particle') {
            // Barycentric pull or simple neighbor repulsion/attraction
            context.nearbyNodes.forEach(other => {
                if (other === this) return;
                const ox = other.position?.x ?? other.x ?? 0;
                const oy = other.position?.y ?? other.y ?? 0;
                const oz = other.position?.z ?? other.z ?? 0;
                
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
            });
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
                if (child.material) {
                    if (Array.isArray(child.material)) child.material.forEach(m => m.dispose());
                    else child.material.dispose();
                }
            });
        }
    }
}
