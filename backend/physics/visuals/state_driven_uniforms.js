/**
 * state_driven_uniforms.js — Pure functions mapping entity physics state to
 * shader uniform VALUES. No Three.js, no GLSL, no time dependence.
 *
 * Contract ("True Physics Driven" rendering):
 *   - uTime may modulate PRESENTATION only (opacity, glow, phase of a wave
 *     whose shape is already determined by state).
 *   - Any quantity the HUD reports as physics (frequency, shift, precession
 *     rate, pulse speed) must be computed here from entity/pair state.
 *
 * Every function is pure and deterministic: same state in, same value out.
 * This makes the render path auditable — uniform provenance can be traced
 * to the state that produced it.
 */

/**
 * Relativistic Doppler factor for a source moving toward/away from an
 * observer. Non-relativistic safe: clamps beta to sub-luminal.
 *
 * @param {number} vRel - radial relative velocity (positive = approaching)
 * @param {number} c - wave/reference speed in the same units
 * @returns {number} Doppler factor D = 1/(1 - beta), ~1.0 at rest
 */
export function dopplerFromVelocity(vRel, c) {
    const cSafe = Math.max(1e-6, Math.abs(c));
    const beta = Math.max(-0.99, Math.min(0.99, vRel / cSafe));
    return 1.0 / (1.0 - beta);
}

/**
 * QE tether pulse speed from measured pair state.
 * The traveling pulse along a tether represents information/energy exchange;
 * its speed should reflect the coupling strength of the pair, not wall-clock.
 *
 * Uses the pair's normalized tension (|dist - rest| / rest) as the coupling
 * proxy: tighter-bound pairs exchange faster. Bounded so extremes remain
 * readable on screen.
 *
 * @param {number} tension - normalized pair tension in [0, 1] (0 = at rest length)
 * @param {number} baseSpeed - manager-tuned base speed (visual calibration)
 * @returns {number} pulse speed >= baseSpeed
 */
export function pulseSpeedFromTension(tension, baseSpeed = 2.5) {
    const t = Math.max(0, Math.min(1, Number(tension) || 0));
    // +80% at full tension; monotonic; always >= base
    return baseSpeed * (1.0 + 0.8 * t);
}

/**
 * QE tether wave modulation from pair distance.
 * The standing-wave spatial frequency reflects how many wavelengths fit in
 * the tether: closer pairs (stronger coupling geometry) show denser structure.
 *
 * @param {number} dist - world-space pair distance
 * @param {number} restDist - rest separation used for calibration
 * @returns {number} wave density factor in [0.6, 1.6]
 */
export function waveDensityFromDistance(dist, restDist = 140.0) {
    const d = Math.max(1e-4, Number(dist) || 0);
    const ratio = restDist / d;
    return Math.max(0.6, Math.min(1.6, ratio));
}

/**
 * Gauge/flux precession rate from computed field strength.
 * Generic: precession rate proportional to coupling x field magnitude,
 * replacing synthetic omega = 1 + g*k patterns.
 *
 * @param {number} coupling - coupling constant g
 * @param {number} fieldStrength - |F| or |B| magnitude from engine state
 * @param {number} baseOmega - visual calibration base
 * @returns {number} precession angular rate >= baseOmega
 */
export function precessionFromField(coupling, fieldStrength, baseOmega = 1.0) {
    const g = Math.max(0, Number(coupling) || 0);
    const f = Math.max(0, Number(fieldStrength) || 0);
    return baseOmega * (1.0 + g * f);
}
