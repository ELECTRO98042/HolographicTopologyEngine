from pathlib import Path

TARGET = Path("backend/js/channelAlignment.js")


def replace_once(text: str, old: str, new: str, label: str) -> str:
    count = text.count(old)
    if count != 1:
        raise RuntimeError(f"[{label}] Expected 1 match, found {count}.")
    return text.replace(old, new, 1)


def main() -> None:
    src = TARGET.read_text(encoding="utf-8")

    src = replace_once(
        src,
        """export const VALID_PROVENANCE = new Set([
  "exact",
  "reduced_order",
  "unpopulated",
  "degenerate",
]);

export function formatObservableValue(val, provenance, { decimals = 4, unit = "" } = {}) {
  const status = provenance?.status || "unpopulated";
  if (status === "unpopulated") {
    return {
      display: "UNPOPULATED",
      status,
      isNumeric: false,
      missingInputs: provenance?.missing_inputs || [],
    };
  }
  if (status === "degenerate") {
    return {
      display: "DEGENERATE",
      status,
      isNumeric: false,
      notes: provenance?.notes || "",
    };
  }
  if (typeof val !== "number" || !Number.isFinite(val)) {
    return {
      display: "UNPOPULATED",
      status: "unpopulated",
      isNumeric: false,
    };
  }
  const formatted = `${val.toFixed(decimals)}${unit ? ` ${unit}` : ""}`;
  return {
    display: formatted,
    status,
    isNumeric: true,
    numericValue: val,
  };
}""",
        """export const VALID_PROVENANCE = new Set([
  "exact",
  "derived",
  "reduced_order",
  "unpopulated",
  "degenerate",
]);

export const PROVENANCE_TIERS = new Set([
  "exact",
  "derived",
  "reduced_order",
  "visual",
  "degenerate",
  "unpopulated",
]);

export function normalizeProvenance(rawProv, fallbackNotes = "") {
  const rawObj = rawProv && typeof rawProv === "object" ? rawProv : null;
  const rawStatus = typeof rawProv === "string"
    ? rawProv
    : (typeof rawObj?.status === "string" ? rawObj.status : "");
  const normalized = rawStatus.trim().toLowerCase().replace(/\\s+/g, "_");

  let status = "unpopulated";
  let tier = "unpopulated";

  if (!normalized || normalized === "unpopulated" || normalized === "no_data") {
    status = normalized === "no_data" ? "no_data" : "unpopulated";
    tier = "unpopulated";
  } else if (normalized === "exact") {
    status = "exact";
    tier = "exact";
  } else if (normalized === "derived") {
    status = "derived";
    tier = "derived";
  } else if (normalized === "reduced_order" || normalized === "approximate" || normalized === "approx") {
    status = "reduced_order";
    tier = "reduced_order";
  } else if (
    normalized === "visual_only" ||
    normalized === "visual_amplitude" ||
    normalized === "visual" ||
    normalized === "heuristic"
  ) {
    status = normalized;
    tier = "visual";
  } else if (normalized === "degenerate") {
    status = "degenerate";
    tier = "degenerate";
  } else {
    status = normalized;
    tier = "unpopulated";
  }

  return {
    ...(rawObj || {}),
    status,
    tier,
    missing_inputs: Array.isArray(rawObj?.missing_inputs) ? rawObj.missing_inputs : [],
    notes: rawObj?.notes ?? fallbackNotes,
  };
}

export function formatObservableValue(val, provenance, { decimals = 4, unit = "" } = {}) {
  const normProv = normalizeProvenance(provenance);
  const status = normProv.status;
  const tier = normProv.tier;
  const isVisual = tier === "visual";

  if (status === "unpopulated" || status === "no_data") {
    return {
      display: status === "no_data" ? "NO DATA" : "UNPOPULATED",
      status,
      tier,
      isVisual: false,
      isNumeric: false,
      missingInputs: normProv.missing_inputs || [],
    };
  }
  if (status === "degenerate") {
    return {
      display: "DEGENERATE",
      status,
      tier,
      isVisual: false,
      isNumeric: false,
      notes: normProv.notes || "",
    };
  }
  if (typeof val !== "number" || !Number.isFinite(val)) {
    return {
      display: "UNPOPULATED",
      status: "unpopulated",
      tier: "unpopulated",
      isVisual: false,
      isNumeric: false,
    };
  }
  const formatted = `${val.toFixed(decimals)}${unit ? ` ${unit}` : ""}`;
  return {
    display: formatted,
    status,
    tier,
    isVisual,
    isNumeric: true,
    numericValue: val,
  };
}""",
        "CA:normalizeAndFormat",
    )

    src = replace_once(
        src,
        """    return {
      schemaVersion: frame?.schema_version,
      frameContractVersion: frame?.frame_contract_version,
      channel: channelId,
      seq: frame?.seq ?? 0,
      step: frame?.step ?? 0,
      timestamp: frame?.timestamp ?? 0,
      mode: frame?.mode || "live",
      modelId: frame?.model_id || "unknown",
      title: frame?.title || "",
      referenceFrame: frame?.reference_frame || "lab_inertial",
      units: frame?.units || {},
      domainBounds: frame?.domain_bounds || { x: [-10, 10], y: [-10, 10], z: [-10, 10] },
      observables,
      projection,
    };""",
        """    const normalizedObservables = {
      ...observables,
      ...(observables?.momentum_provenance !== undefined
        ? { momentum_provenance: normalizeProvenance(observables.momentum_provenance) }
        : {}),
    };
    const normalizedProjection = projection && typeof projection === "object" && projection.provenance !== undefined
      ? { ...projection, provenance: normalizeProvenance(projection.provenance) }
      : projection;

    return {
      schemaVersion: frame?.schema_version,
      frameContractVersion: frame?.frame_contract_version,
      channel: channelId,
      seq: frame?.seq ?? 0,
      step: frame?.step ?? 0,
      timestamp: frame?.timestamp ?? 0,
      mode: frame?.mode || "live",
      modelId: frame?.model_id || "unknown",
      title: frame?.title || "",
      referenceFrame: frame?.reference_frame || "lab_inertial",
      units: frame?.units || {},
      domainBounds: frame?.domain_bounds || { x: [-10, 10], y: [-10, 10], z: [-10, 10] },
      observables: normalizedObservables,
      projection: normalizedProjection,
    };""",
        "CA:registryViewModel",
    )

    TARGET.write_text(src, encoding="utf-8")
    print(f"Patched {TARGET}")


if __name__ == "__main__":
    main()