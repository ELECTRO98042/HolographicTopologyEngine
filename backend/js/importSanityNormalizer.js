import {
    resolveNodePropertiesWithProvenance,
} from '../physics/freestyleParticleDeckBridge.js';
import { extractRendererIdentity } from '../physics/renderers/renderer_identity.js';

// backend/js/importSanityNormalizer.js (TRUE PHYSICS PATCH)
// Fixes: preserves renderer identity fields (presetId/templateId/pantryId/qftType/species/quantum/extensions...)
// so WITIWYG renderers can be hard-wired on commit/import.

export class ImportSanityNormalizer {
    static preserveSchemaFields(source = {}, target = {}) {
        const out = { ...target };
        const identity = extractRendererIdentity(source);

        // Carry identity explicitly.
        for (const [k, v] of Object.entries(identity)) {
            if (v !== undefined) out[k] = v;
        }

        // Preserve structured fields (do not drop them)
        if (source.quantum && typeof source.quantum === 'object') out.quantum = { ...source.quantum };
        else if (source.attributes?.quantum && typeof source.attributes.quantum === 'object') out.quantum = { ...source.attributes.quantum };
        if (source.extensions && typeof source.extensions === 'object') out.extensions = { ...source.extensions };
        if (source.attrs && typeof source.attrs === 'object') out.attrs = { ...source.attrs, ...(out.attrs || {}) };
        if (source.data && typeof source.data === 'object') out.data = { ...source.data, ...(out.data || {}) };

        // Common aliases
        if (source.particle !== undefined && out.species === undefined) out.species = source.particle;
        if (source.label !== undefined && out.label === undefined) out.label = source.label;

        return out;
    }
    /**
     * INBOUND: Sanitizes incoming models, enforces 3D spatial standards, 
     * and maps raw data into clean FHPP packets.
     */
    static sanitize(rawData) {
        const warnings = [];
        let parsed = typeof rawData === 'string' ? JSON.parse(rawData) : rawData;

        console.log("[DEBUG 3 - NORMALIZER ENTRY]", {
            incomingRawData: rawData,
            parsedEdges: parsed.edges,
            parsedKeys: Object.keys(parsed)
        });

        const rawNodes = parsed.nodes || parsed.vertices || [];
        const rawEdges = parsed.edges || parsed.links || parsed.connections || parsed.bonds || parsed.relations || parsed.tethers || [];

        const seenIds = new Set();
        const totalNodes = rawNodes.length;

        const sanitizedNodes = rawNodes.map((n, idx) => {
            const rawType = (n.type || n.category || 'TOPOLOGY').toUpperCase();
            let normalizedType = 'TOPOLOGY';

            if (rawType.includes('BOUNDARY') || rawType.includes('QUBIT')) {
                normalizedType = 'TOPOLOGY';
            } else if (rawType.includes('BULK') || rawType.includes('CORE')) {
                normalizedType = 'METRIC';
            } else if (['METRIC', 'TOPOLOGY', 'FIELD', 'POTENTIAL'].includes(rawType)) {
                normalizedType = rawType;
            }

            let id = n.id !== undefined ? String(n.id) : `Q-${String(idx + 1).padStart(3, '0')}`;

            if (seenIds.has(id)) {
                const newId = `${id}_dup${idx}`;
                warnings.push(`Duplicate node ID '${id}' detected. Renamed to '${newId}'.`);
                id = newId;
            }
            seenIds.add(id);

            let rawX = n.position?.x !== undefined ? n.position.x : (n.x !== undefined ? n.x : (Array.isArray(n.position) ? n.position[0] : 0));
            let rawY = n.position?.y !== undefined ? n.position.y : (n.y !== undefined ? n.y : (Array.isArray(n.position) ? n.position[1] : 0));
            let rawZ = n.position?.z !== undefined ? n.position.z : (n.z !== undefined ? n.z : (Array.isArray(n.position) ? n.position[2] : 0));

            const base = {
                ...n,
                id: id,
                name: n.name || n.label || id || `Node-${idx + 1}`,
                type: normalizedType,
                category: n.category || 'BULK_CORE',
                tier: n.tier || 'BOUNDARY',
                formula: n.formula || 'g_μν = η_μν',
                x: Number(Number(rawX || 0).toFixed(4)),
                y: Number(Number(rawY || 0).toFixed(4)),
                z: Number(Number(rawZ || 0).toFixed(4)),
                color: n.color || '#00ffcc',
                attrs: n.attrs || {
                    mass: n.mass || 1.0,
                    temperature: n.temperature || 50.0,
                    dampingFactor: n.dampingFactor || 0.90
                }
            };

            // CRITICAL: preserve renderer identity + physics schema fields.
            return ImportSanityNormalizer.preserveSchemaFields(n, base);
        });

        // Robust multi-tier edge resolution across root, wrapper objects, and node definitions
        const edges = rawEdges.map((e, idx) => {
            const srcRaw = e.source !== undefined ? e.source : (e.from !== undefined ? e.from : e.sourceId);
            const tgtRaw = e.target !== undefined ? e.target : (e.to !== undefined ? e.to : e.targetId);

            return {
                ...e,
                index: idx,
                source: String(typeof srcRaw === 'object' && srcRaw !== null ? (srcRaw.id || srcRaw.name) : srcRaw),
                target: String(typeof tgtRaw === 'object' && tgtRaw !== null ? (tgtRaw.id || tgtRaw.name) : tgtRaw),
                label: e.label || 'Tether'
            };
        });

        const context = {
            domainBounds: parsed.domain_bounds ?? null,
            referenceFrame: parsed.reference_frame ?? 'lab_inertial',
            metricSpec: parsed.metric_spec ?? null,
        };

        const provenanceNodes = sanitizedNodes.map((node) =>
            resolveNodePropertiesWithProvenance(node, sanitizedNodes, edges, context)
        );

        // resolveNodePropertiesWithProvenance may copy fields; ensure identity survives it.
        const finalNodes = provenanceNodes.map((n, i) => ImportSanityNormalizer.preserveSchemaFields(sanitizedNodes[i], n));

        return {
            ...parsed,
            version: parsed.version || '2.9.0',
            coordinate_system: '3D',
            timestamp: new Date().toISOString(),
            nodes: finalNodes,
            edges: edges,
            warnings
        };
    }

    /**
     * OUTBOUND: Formats the staged model into a pristine 1:1 FHPP payload 
     * for the Main HUD telemetry stream without scaling distortion.
     */
    static formatForMainHUD(stagedModel) {
        if (!stagedModel || !stagedModel.nodes) {
            console.error("[Normalizer] Invalid staged model provided for Main HUD export.");
            return { nodes: [], edges: [] };
        }

        const formattedNodes = stagedModel.nodes.map(n => {
            const base = {
                ...n,
                id: n.id,
                name: n.name || n.label || n.id,
                type: n.type || 'TOPOLOGY_NODE',
                category: n.category || 'BULK_CORE',
                tier: n.tier || 'BOUNDARY',
                color: n.color || '#00ffcc',
                x: Number((n.x ?? n.position?.x ?? 0).toFixed(4)),
                y: Number((n.y ?? n.position?.y ?? 0).toFixed(4)),
                z: Number((n.z ?? n.position?.z ?? 0).toFixed(4)),
                position: [Number((n.x ?? n.position?.x ?? 0).toFixed(4)), Number((n.y ?? n.position?.y ?? 0).toFixed(4)), Number((n.z ?? n.position?.z ?? 0).toFixed(4))],
                attrs: n.attrs || {}
            };
            return ImportSanityNormalizer.preserveSchemaFields(n, base);
        });

        const formattedEdges = (stagedModel.edges || stagedModel.connections || []).map(e => ({
            ...e,
            source: typeof e.source === 'object' ? (e.source.id || e.source.name) : e.source,
            target: typeof e.target === 'object' ? (e.target.id || e.target.name) : e.target,
            label: e.label || 'Commit Tether'
        }));

        return {
            type: 'SYNC_FROM_BUILDER',
            version: '2.9.0',
            coordinate_system: '3D',
            timestamp: Date.now(),
            nodes: formattedNodes,
            edges: formattedEdges,
            connections: formattedEdges
        };
    }
}
