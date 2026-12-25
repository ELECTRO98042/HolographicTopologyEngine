/**
 * provenance_disclosure.js — Single-source resolver for provenance disclosure cards.
 *
 * Every UI surface that displays provenance (context-menu cards, HUD badges,
 * inspector panels) MUST resolve labels, colors, icons, tolerances, error
 * bounds, and benchmark references through this module — never hardcode them.
 *
 * Data sources (in priority order):
 *   1. Entity's own provenanceConfidence  (engine_core.js classification)
 *   2. Registry truth label               (yang_mills_registry.js CROSS_WALKS)
 *   3. Fallback: illustrative             (least-privilege default)
 *
 * All values originate from TRUTH_LABELS / registry metadata so the UI and
 * the physics backend cannot drift apart. Property test invariant #7
 * (test_properties.py) asserts this sync.
 */

import {
    TRUTH_LABELS,
    getTruthLabel,
    getTruthColor,
    getTruthIcon,
    YANG_MILLS_REGISTRY,
} from './yang_mills_registry.js';

/** Tolerances and benchmark references, keyed by provenance status. */
const VALIDATION_METADATA = Object.freeze({
    'validated_reference': {
        error_bounds: '≤ 1e-6 vs. analytic benchmark',
        benchmark_reference: 'Lindblad purity decay; RT surface area; TBA mass gap',
    },
    'derived': {
        error_bounds: null, // derived quantities carry no explicit error bar yet
        benchmark_reference: null,
    },
    'approximate': {
        error_bounds: 'reduced-order; bounds vary by subsystem (see Ch. 3 App. A)',
        benchmark_reference: 'Oct 2026 TBA / Lean M4Y+3 (claim — audit pending)',
    },
    'illustrative': {
        error_bounds: 'not quantitatively valid',
        benchmark_reference: null,
    },
    'speculative': {
        error_bounds: 'unbounded — untested against benchmarks',
        benchmark_reference: null,
    },
});

/**
 * Resolves the canonical provenance key for an entity.
 * @param {object} entity - PhysicsEntity or node data
 * @param {string} registryKey - optional registry key (e.g. 'instanton_action')
 */
function normalizeKey(key) {
    // Registry TRUTH_LABELS use underscores; entity provenanceConfidence uses hyphens.
    return String(key || '').trim().toLowerCase().replace(/-/g, '_');
}

function resolveCrossWalkKey(registryKey) {
    // getTruthLabel resolves CROSS_WALKS.<domain>[key] -> TRUTH_LABELS[walk];
    // it returns the illustrative default when the key is absent. Recover the
    // canonical status key by matching the resolved label object identity.
    const resolved = getTruthLabel(registryKey);
    for (const [statusKey, labelObj] of Object.entries(TRUTH_LABELS)) {
        if (labelObj === resolved) return statusKey;
    }
    return null;
}

export function resolveProvenanceKey(entity, registryKey = null) {
    if (registryKey) {
        const walked = resolveCrossWalkKey(registryKey);
        if (walked && walked !== 'illustrative') return walked;
        // Key absent from cross-walks: fall through to entity confidence
        // rather than mislabeling an unknown registry key as illustrative.
    }
    const conf = normalizeKey(entity?.provenanceConfidence || entity?.raw?.provenanceConfidence);
    if (conf && (VALIDATION_METADATA[conf] || TRUTH_LABELS[conf])) return conf;
    return 'illustrative';
}

/**
 * Builds the complete disclosure payload for a provenance card.
 * Returns everything a card needs; callers never compute provenance themselves.
 */
export function buildProvenanceDisclosure(entity, registryKey = null) {
    const key = resolveProvenanceKey(entity, registryKey);
    const label = TRUTH_LABELS[key] || TRUTH_LABELS.illustrative;
    const meta = VALIDATION_METADATA[key] || VALIDATION_METADATA.illustrative;

    return {
        status: key,
        label: label.label,
        icon: label.icon,
        color: label.color,
        colorCss: '#' + label.color.toString(16).padStart(6, '0'),
        description: label.description,
        error_bounds: meta.error_bounds,
        benchmark_reference: meta.benchmark_reference,
        last_validated: key === 'validated_reference'
            ? (YANG_MILLS_REGISTRY.engine_correspondence?.last_validated || null)
            : null,
    };
}

/**
 * Formats a single HTML row for the disclosure card.
 */
export function formatProvenanceRow(disclosure) {
    if (!disclosure) return '';
    return [
        `<div><strong>Provenance:</strong> `,
        `<span style="color:${disclosure.colorCss}">${disclosure.icon} ${disclosure.label}</span></div>`,
        disclosure.error_bounds
            ? `<div><strong>Error bounds:</strong> ${disclosure.error_bounds}</div>` : '',
        disclosure.benchmark_reference
            ? `<div><strong>Benchmark:</strong> ${disclosure.benchmark_reference}</div>` : '',
        disclosure.last_validated
            ? `<div><strong>Last validated:</strong> ${disclosure.last_validated}</div>` : '',
    ].filter(Boolean).join('\n');
}
