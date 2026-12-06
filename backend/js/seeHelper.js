import { RyuTakayanagiCalculator } from '../physics/holographic/RyuTakayanagiCalculator.js';

function readRtSpec(frame) {
    if (!frame || typeof frame !== 'object') return null;
    const spec = frame.extensions?.holographic_entanglement
        ?? frame.observables?.holographic_entanglement
        ?? null;
    if (!spec || typeof spec !== 'object') return null;

    const subregionRadius = Number(spec.subregionRadius);
    const cutoffEpsilon = spec.cutoffEpsilon !== undefined ? Number(spec.cutoffEpsilon) : 0.01;
    const adsRadius = spec.adsRadius !== undefined ? Number(spec.adsRadius) : 1.0;
    const newtonConstant = spec.newtonConstant !== undefined ? Number(spec.newtonConstant) : 1.0;

    if (!Number.isFinite(subregionRadius) || !Number.isFinite(cutoffEpsilon)) return null;
    if (!Number.isFinite(adsRadius) || adsRadius <= 0) return null;
    if (!Number.isFinite(newtonConstant) || newtonConstant <= 0) return null;
    if (subregionRadius <= cutoffEpsilon) return null;

    return { subregionRadius, cutoffEpsilon, adsRadius, newtonConstant };
}

export class EntanglementHelper {
    constructor() {
        this.latestValue = null;
        this.listeners = new Set();
        this._lastKey = '';
    }

    subscribe(listener) {
        if (typeof listener !== 'function') return () => {};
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
            } catch (_) {}
        }
    }

    updateFromFrame(frame) {
        const spec = readRtSpec(frame);
        if (!spec) {
            this._lastKey = '';
            this._emit(null);
            return this.latestValue;
        }

        const key = `${spec.subregionRadius}|${spec.cutoffEpsilon}|${spec.adsRadius}|${spec.newtonConstant}`;
        if (key === this._lastKey && this.latestValue !== null) {
            return this.latestValue;
        }
        this._lastKey = key;

        try {
            const calc = new RyuTakayanagiCalculator({
                newtonConstant: spec.newtonConstant,
                AdSRadius: spec.adsRadius,
            });
            const value = calc.computeEntanglementEntropy(spec.subregionRadius, spec.cutoffEpsilon);
            this._emit(value);
        } catch (_) {
            this._emit(null);
        }
        return this.latestValue;
    }
}

export const seeHelper = new EntanglementHelper();
window.seeHelper = seeHelper;