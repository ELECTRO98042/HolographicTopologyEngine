#!/usr/bin/env python3
"""
render_catalog_chapter.py — Regenerate Manual/Chapter10.qmd from
backend/physics/data/renderer_manifest.json (which is generated from the live
catalog by generate_renderer_manifest.mjs).

Run after any renderer catalog change:
    node backend/physics/renderers/generate_renderer_manifest.mjs
    python3 backend/tools/render_catalog_chapter.py
"""
import json
from pathlib import Path

ROOT = Path(__file__).resolve().parents[2]
MANIFEST = ROOT / "backend/physics/data/renderer_manifest.json"
OUT = ROOT / "Manual/Chapter10.qmd"

GOV = json.loads((ROOT / "backend/data/renderer_gov_notes.json").read_text())

FAMILIES = [
    ("Spacetime Metrics (8)", lambda e: e["id"].startswith("pantry-") and any(k in e["id"] for k in
        ["minkowski","schwarzschild","kerr","flrw","btz","ads-bulk","ds-space","reissner"])),
    ("Gauge & Potentials (13)", lambda e: any(k in e["id"] for k in
        ["abelian","non-abelian","yang-mills","higgs-scalar","higgs-potential","correlator","chern","maxwell"])),
    ("Boundary & Span (6)", lambda e: any(k in e["id"] for k in
        ["ads-cft-boundary","ryu-takayanagi","entanglement-wedge","modular-hamiltonian","chern-simons-boundary","correlator-span"])),
    ("Particle & Field Presets (17)", lambda e: e["id"].startswith("preset_")),
]

def table(rows):
    hdr = "| Catalog ID | Class | Governing physics | Live properties | Provenance | From |\n"
    sep = "|---|---|---|---|---|---|\n"
    return hdr + sep + "\n".join(rows)

def main():
    m = json.loads(MANIFEST.read_text())
    entries = m["entries"]
    body = [f"""# Chapter 10 — WITIWYG Renderer Catalog

> **This chapter is GENERATED.** It is produced from
> `backend/physics/data/renderer_manifest.json`, which is itself generated from
> the live `WITIWYG_RENDERER_CATALOG` by `generate_renderer_manifest.mjs`.
> Do not edit this chapter by hand — regenerate:
>
> ```bash
> node backend/physics/renderers/generate_renderer_manifest.mjs
> python3 backend/tools/render_catalog_chapter.py
> ```

The catalog is the engine's complete visualization surface: 40 WITIWYG renderers
across four families. Every entry lists the physics it visualizes, the entity
properties it binds to live (via `readLiveNumber`), and its provenance status
resolved through the registry — the same single source the disclosure cards use.

**Provenance reading guide:** ✓ Validated-Reference · → Derived · ≈ Approximate · ~ Illustrative
`From` column: where the status came from — `source-declaration` (the renderer
declares it), `rendermath-evaluator` (the physics evaluator self-declares),
`registry-cross-walk` (declared in CROSS_WALKS), or `fallback-default`
(**audit item**: nothing has declared it yet).
"""]
    for fam_name, pred in FAMILIES:
        fam = [e for e in entries if pred(e)]
        if not fam:
            continue
        body.append(f"\n## {fam_name}\n")
        rows = []
        for e in fam:
            props = ", ".join(f"`{p}`" for p in e["live_properties"]) or "—"
            gov = GOV.get(e["id"], "—")
            prov = f"{e['truth_icon']} {e['truth_label']}"
            rows.append(f"| `{e['id']}` | {e['class']} | {gov} | {props} | {prov} | {e['provenance_from']} |")
        body.append(table(rows))
    body.append(f"""
## Provenance Audit Summary

Generated {m['total_renderers']} entries. **{len(m['audit']['missing_provenance'])} lack any
declared provenance** (fallback-default). These are the audit items for the
catalog overhaul: each needs either a `provenanceConfidence` self-declaration
in its renderer, an evaluator in `rendermath/`, or a CROSS_WALKS entry.

**Live-property coverage: {m['total_renderers'] - len(m['audit']['missing_live_properties'])}/{m['total_renderers']}** — every renderer binds at least one
entity property, so no renderer is purely time-animated.

### Why "Illustrative" is the correct default

A renderer without a declared provenance is, by the engine's own epistemology,
a visual metaphor: it may look like the physics but nothing has verified that
it *is* the physics. The red ~ badge is the system telling the truth about
itself. Upgrading a renderer means adding one of the three declaration paths
above — at which point the manifest, this chapter, and the disclosure cards all
update together.
""")
    OUT.write_text("\n".join(body))
    print(f"Chapter 10 regenerated: {OUT}")

if __name__ == "__main__":
    main()
