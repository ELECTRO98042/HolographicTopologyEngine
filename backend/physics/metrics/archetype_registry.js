/**
 * Archetype Registry — Maps raw node properties to WITIWYG renderers.
 * Each entry defines the required physical properties and the assigned mini-program behavior.
 */

export const ARCHETYPES = Object.freeze({
    BULK_CORE: {
        id: 'particle_mass_heavy',
        role: 'particle',
        match: (p) => p.isCore || p.tier === 'BULK_CORE' || p.mass > 10,
        renderParams: { coreScale: 1.2, hasHalo: true },
        animation: 'inertial_drift'
    },
    ELECTRON_FIELD: {
        id: 'field_em_carrier',
        role: 'field',
        match: (p) => String(p.species || p.type).toLowerCase().includes('electron') || p.charge !== 0,
        renderParams: { delocalized: true, rippleFreq: 3.5 },
        animation: 'phase_wave'
    },
    BOUNDARY_SHELL: {
        id: 'boundary_conformal',
        role: 'boundary',
        match: (p) => p.tier === 'BOUNDARY' || String(p.name).toLowerCase().includes('boundary'),
        renderParams: { wireframe: true, geodesic: true },
        animation: 'shimmer'
    },
    TENSEGRITY_STRUT: {
        id: 'particle_coupled',
        role: 'particle',
        match: (p) => p.coupling !== undefined || p.tension !== undefined,
        renderParams: { showsSpokes: true },
        animation: 'elastic_oscillation'
    },
    ENTANGLED_PAIR: {
        id: 'particle_correlated',
        role: 'particle',
        match: (p) => p.qe !== undefined || p.S_ee !== undefined,
        renderParams: { phaseRings: 2 },
        animation: 'precession'
    },
    PHASE_FLUX: {
        id: 'field_wave',
        role: 'field',
        match: (p) => p.omega !== undefined || p.dPhase !== undefined,
        renderParams: { concentricRings: true },
        animation: 'radial_expansion'
    },
    THERMAL_NOISE: {
        id: 'field_stochastic',
        role: 'field',
        match: (p) => p.thermal !== undefined || p.noise !== undefined,
        renderParams: { stippled: true, jitter: true },
        animation: 'stochastic_shimmer'
    },
    VACUUM_WELL: {
        id: 'field_potential',
        role: 'field',
        match: (p) => p.vacuum !== undefined || p.lambda !== undefined,
        renderParams: { wellContour: true },
        animation: 'contour_breathing'
    },
    OBSERVER_FALLBACK: {
        id: 'observer_unclassified',
        role: 'observer',
        match: () => true, // Fallback
        renderParams: { dashed: true, color: 0x888888 },
        animation: 'idle_pulse'
    }
});

/**
 * Returns the best matching archetype for a given property set.
 */
export function classifyEntity(properties) {
    for (const key in ARCHETYPES) {
        if (ARCHETYPES[key].match(properties)) {
            return ARCHETYPES[key];
        }
    }
    return ARCHETYPES.OBSERVER_FALLBACK;
}
