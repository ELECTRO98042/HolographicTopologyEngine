import { IntegratedInformationCalculator } from '../physics/information/IntegratedInformationCalculator.js';

function mapPipelineNodes(frame) {
    const ch02 = frame?.projections?.["CH-02"] || frame?.projections?.CH02 || null;
    const rawNodes = Array.isArray(frame?.nodes)
        ? frame.nodes
        : (Array.isArray(ch02?.nodes) ? ch02?.nodes : []);

    if (!Array.isArray(rawNodes) || rawNodes.length === 0) return null;

    const edges = Array.isArray(frame?.edges)
        ? frame.edges
        : (Array.isArray(ch02?.edges) ? ch02?.edges : []);

    const edgeCounts = new Map();
    for (const e of edges) {
        if (!e || typeof e !== 'object') continue;
        if (typeof e.source === 'string') edgeCounts.set(e.source, (edgeCounts.get(e.source) || 0) + 1);
        if (typeof e.target === 'string') edgeCounts.set(e.target, (edgeCounts.get(e.target) || 0) + 1);
    }

    return rawNodes.map((n, idx) => {
        const explicitBonds = n?.extensions?.activeBonds ?? n?.activeBonds;
        const bondCount = (typeof explicitBonds === 'number' && Number.isFinite(explicitBonds))
            ? explicitBonds
            : (edgeCounts.get(n?.id) ?? 0);
        return {
            id: n?.id ?? `node_${idx}`,
            activeBonds: Math.max(0, bondCount),
        };
    });
}

export class IntegratedInfoHelper {
    constructor() {
        this.calc = null;
        this._nodeSignature = '';
        this._lastTickAt = 0;
        this.latestValue = null;
        this.listeners = new Set();
    }

    subscribe(listener) {
        if (typeof listener !== 'function') return () => { };
        this.listeners.add(listener);
        listener(this.latestValue);
        return () => this.listeners.delete(listener);
    }

    getValue() {
        return this.latestValue;
    }

    _emit(nextValue) {
        const normalized = (typeof nextValue === 'number' && Number.isFinite(nextValue))
            ? nextValue
            : null;
        if (normalized === this.latestValue) return;
        this.latestValue = normalized;
        for (const fn of this.listeners) {
            try {
                fn(this.latestValue);
            } catch (_) { }
        }
    }

    recordGraphTick(nodes = null, edges = null, options = {}) {
        const minIntervalMs = Number.isFinite(options?.minIntervalMs) ? options.minIntervalMs : 250;
        const now = Date.now();
        if (!options?.force && (now - this._lastTickAt) < minIntervalMs) {
            return this.latestValue;
        }
        this._lastTickAt = now;

        const targetNodes = Array.isArray(nodes)
            ? nodes
            : (typeof window !== 'undefined' && Array.isArray(window.nodes) ? window.nodes : null);
        const targetEdges = Array.isArray(edges)
            ? edges
            : (typeof window !== 'undefined' && Array.isArray(window.edges) ? window.edges : []);

        if (!targetNodes || targetNodes.length === 0) {
            return this.latestValue;
        }

        return this.updateFromFrame({ nodes: targetNodes, edges: targetEdges });
    }

    updateFromFrame(frame) {
        const mapped = mapPipelineNodes(frame);
        if (!mapped) {
            return this.latestValue;
        }

        const sig = mapped.map((n) => n.id).join('|');
        if (!this.calc || sig !== this._nodeSignature) {
            this.calc = new IntegratedInformationCalculator(mapped.length);
            this._nodeSignature = sig;
        }

        const rawPhi = this.calc.calculatePhi(mapped);
        if (this.calc.stateHistory.length < 3) {
            this._emit(null);
            return this.latestValue;
        }

        this._emit(rawPhi);
        return this.latestValue;
    }
}

export const phiHelper = new IntegratedInfoHelper();
window.phiHelper = phiHelper;
if (typeof window !== 'undefined') {
    const bindStreamClient = () => {
        const client = window.streamClient;
        if (!client || typeof client.on !== 'function' || client.__phiBound) {
            return false;
        }
        client.__phiBound = true;
        client.on('*', (_payload, rawFrame) => {
            phiHelper.updateFromFrame(rawFrame || _payload);
        });
        return true;
    };

    if (!bindStreamClient()) {
        window.addEventListener('DOMContentLoaded', bindStreamClient, { once: true });
        setTimeout(bindStreamClient, 250);
    }
}