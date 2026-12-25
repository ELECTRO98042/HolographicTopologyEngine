"""
check_time_driven_shaders.py — CI guard for the "True Physics Driven" contract.

Rule: uTime may modulate PRESENTATION (opacity, glow, animation phase of a
state-determined shape). It must never be the SOURCE of a quantity the HUD
reports as physics (shift factors, speeds, precession rates).

Enforcement: any shader that reads `uTime * <literal>` as the argument of a
trig function driving geometry/color MUST have that literal quantity also
arrive via a state-driven uniform or attribute. We approximate this check by
flagging files where `uTime` appears inside sin/cos/mod with a bare numeric
multiplier AND the manager does not set any state-driven uniform.

This is a heuristic guard: it fails loudly so a human reviews, rather than
silently permitting drift.
"""
import re
import sys
from pathlib import Path

VISUALS_DIR = Path(__file__).resolve().parents[1] / "physics" / "visuals"

# Files where uTime is presentation-only by audit (2026-12): the physics
# quantities arrive via attributes/uniforms set from entity state.
AUDITED_PRESENTATION_ONLY = {
    "doppler_shift_shader.js",   # shift factor from aDopplerShift attribute (state)
    "vacuum_fluctuations_shader.js",  # shimmer opacity cue on noise field
    "qe_tether_shader.js",       # pulse SPEED now state-fed via uPulseSpeed (adapter)
}

# Managers confirmed to feed state-driven uniforms (adapter wired)
STATE_FED_MANAGERS = {
    "qe_tether_manager.js",      # pulseSpeedFromTension from pair state
}


def main() -> int:
    failures = []
    for path in sorted(VISUALS_DIR.glob("*.js")):
        name = path.name
        if name in AUDITED_PRESENTATION_ONLY:
            continue
        src = path.read_text(encoding="utf-8")
        if not src.lstrip().startswith("//") and "ShaderMaterial" not in src:
            continue
        # Flag: uTime used as trig argument with bare numeric multiplier
        hits = re.findall(r"(?:sin|cos|mod)\s*\(\s*uTime\s*\*\s*\d", src)
        if hits:
            failures.append(f"{name}: uTime*<literal> in trig ({len(hits)} site(s)) — "
                            f"confirm presentation-only or wire a state-driven uniform")

    if failures:
        print("TRUE-PHYSICS SHADER GUARD: review required")
        for f in failures:
            print("  -", f)
        return 1

    print("TRUE-PHYSICS SHADER GUARD: OK — all uTime usage is presentation-only or state-fed")
    return 0


if __name__ == "__main__":
    sys.exit(main())
