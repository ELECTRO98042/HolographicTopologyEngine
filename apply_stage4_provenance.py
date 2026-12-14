from pathlib import Path

ROOT = Path(".")
PHASE_SPACE_PATH = ROOT / "backend/js/PhaseSpaceViewer.js"
OSCILLOSCOPE_PATH = ROOT / "backend/js/OscilloscopeViewer.js"


def replace_once(text: str, old: str, new: str, label: str) -> str:
    count = text.count(old)
    if count != 1:
        raise RuntimeError(f"[{label}] Expected 1 match, found {count}.")
    return text.replace(old, new, 1)


def patch_phase_space_viewer() -> None:
    src = PHASE_SPACE_PATH.read_text(encoding="utf-8")

    helper_block = """function phaseToRgb(phaseRad) {
    const color = new THREE.Color();
    color.setHSL(phaseHue(phaseRad), 0.88, 0.56);
    return color;
}"""

    helper_replacement = helper_block + """

function normalizeProvenance(rawProv, fallbackNotes = '') {
    const rawObj = rawProv && typeof rawProv === 'object' ? rawProv : null;
    const rawStatus = typeof rawProv === 'string'
        ? rawProv
        : (typeof rawObj?.status === 'string' ? rawObj.status : '');
    const normalized = rawStatus.trim().toLowerCase().replace(/\\s+/g, '_');

    let status = 'unpopulated';
    let tier = 'unpopulated';

    if (!normalized || normalized === 'unpopulated' || normalized === 'no_data') {
        status = normalized === 'no_data' ? 'no_data' : 'unpopulated';
        tier = 'unpopulated';
    } else if (normalized === 'exact') {
        status = 'exact';
        tier = 'exact';
    } else if (normalized === 'derived') {
        status = 'derived';
        tier = 'derived';
    } else if (normalized === 'reduced_order' || normalized === 'approximate' || normalized === 'approx') {
        status = 'reduced_order';
        tier = 'reduced_order';
    } else if (normalized === 'visual_only' || normalized === 'visual_amplitude' || normalized === 'visual' || normalized === 'heuristic') {
        status = normalized;
        tier = 'visual';
    } else if (normalized === 'degenerate') {
        status = 'degenerate';
        tier = 'degenerate';
    } else {
        status = normalized;
        tier = 'unpopulated';
    }

    return {
        ...(rawObj || {}),
        status,
        tier,
        notes: rawObj?.notes ?? fallbackNotes,
    };
}"""

    src = replace_once(src, helper_block, helper_replacement, "PS:normalizeProvenance")

    src = replace_once(
        src,
        """        this.showMomentumVectors = true;
        this.showCouplingChords = true;""",
        """        this.showMomentumVectors = true;
        this.showCouplingChords = true;
        this.allowVisualMomentumVectors = false;""",
        "PS:allowVisualMomentumVectors",
    )

    src = replace_once(
        src,
        """        this.momentumProvenance = { status: 'unpopulated', notes: 'Awaiting telemetry' };""",
        """        this.momentumProvenance = normalizeProvenance(null, 'Awaiting telemetry');""",
        "PS:initMomentumProvenance",
    )

    src = replace_once(
        src,
        """        const prov = proj.provenance || frame.observables?.momentum_provenance;
        if (prov && typeof prov === 'object') {
            this.momentumProvenance = prov;
        }""",
        """        const rawProv = proj.provenance ?? frame.observables?.momentum_provenance;
        if (rawProv !== undefined && rawProv !== null) {
            this.momentumProvenance = normalizeProvenance(rawProv);
        }""",
        "PS:ingestFrameProv",
    )

    src = replace_once(
        src,
        """        const vecSegs = [];
        const mappedById = new Map();
        const sliceY = this.poincareOffset * 3.8;""",
        """        const vecSegs = [];
        const mappedById = new Map();
        const sliceY = this.poincareOffset * 3.8;
        const prov = normalizeProvenance(this.momentumProvenance);
        const canRenderMomentumVectors = Boolean(
            this.showMomentumVectors &&
            (prov.tier === 'exact' || prov.tier === 'derived' || prov.tier === 'reduced_order' || prov.tier === 'degenerate' ||
                (prov.tier === 'visual' && this.allowVisualMomentumVectors))
        );""",
        "PS:vectorGateVar",
    )

    src = replace_once(
        src,
        """            if (this.showMomentumVectors && node.momentum) {""",
        """            if (canRenderMomentumVectors && node.momentum) {""",
        "PS:vectorGateUse",
    )

    src = replace_once(
        src,
        """        const badge = this.container.querySelector('#psProvBadge');
        const status = this.momentumProvenance?.status || 'unpopulated';
        if (badge) {
            const isExact = status === 'exact';
            badge.textContent = isExact ? 'MOMENTUM: EXACT' : `MOMENTUM: ${status.toUpperCase()}`;
            badge.style.color = isExact ? '#00ffcc' : '#ffaa00';
            badge.style.borderColor = isExact ? '#00ffcc66' : '#ffaa0066';
        }""",
        """        const badge = this.container.querySelector('#psProvBadge');
        const prov = normalizeProvenance(this.momentumProvenance);
        const status = prov.status;
        if (badge) {
            let color = '#ffaa00';
            let label = `MOMENTUM: ${status.toUpperCase()}`;
            if (prov.tier === 'exact' || prov.tier === 'derived') {
                color = '#00ffcc';
                label = prov.tier === 'exact' ? 'MOMENTUM: EXACT' : 'MOMENTUM: DERIVED';
            } else if (prov.tier === 'reduced_order') {
                color = '#38bdf8';
                label = 'MOMENTUM: REDUCED_ORDER';
            } else if (prov.tier === 'visual') {
                color = '#c084fc';
                label = `MOMENTUM: VISUAL (${status.toUpperCase()})`;
            }
            badge.textContent = label;
            badge.style.color = color;
            badge.style.borderColor = `${color}66`;
        }""",
        "PS:badgeTierStyling",
    )

    PHASE_SPACE_PATH.write_text(src, encoding="utf-8")
    print(f"Patched {PHASE_SPACE_PATH}")


def patch_oscilloscope_viewer() -> None:
    src = OSCILLOSCOPE_PATH.read_text(encoding="utf-8")

    src = replace_once(
        src,
        """export class OscilloscopeViewer {""",
        """function classifyProvenanceStatus(rawProv, { derived = false } = {}) {
    if (derived) {
        return { status: 'DERIVED', tier: 'derived' };
    }
    const rawStr = typeof rawProv === 'string'
        ? rawProv
        : (typeof rawProv?.status === 'string' ? rawProv.status : '');
    const norm = rawStr.trim().toLowerCase().replace(/\\s+/g, '_');

    if (!norm || norm === 'unpopulated') {
        return { status: 'UNPOPULATED', tier: 'unpopulated' };
    }
    if (norm === 'no_data') {
        return { status: 'NO DATA', tier: 'unpopulated' };
    }
    if (norm === 'exact') {
        return { status: 'EXACT', tier: 'exact' };
    }
    if (norm === 'derived') {
        return { status: 'DERIVED', tier: 'derived' };
    }
    if (norm === 'reduced_order' || norm === 'approximate' || norm === 'approx') {
        return { status: 'REDUCED_ORDER', tier: 'reduced_order' };
    }
    if (norm === 'visual_only' || norm === 'visual_amplitude' || norm === 'visual' || norm === 'heuristic') {
        return { status: norm.toUpperCase(), tier: 'visual' };
    }
    return { status: norm.toUpperCase(), tier: 'unpopulated' };
}

export class OscilloscopeViewer {""",
        "OSC:classifyProvenanceStatus",
    )

    src = replace_once(
        src,
        """            const unit = sampleTrace?.unit || '';
            const provStatus = sampleTrace?.provenance?.status || (anyValid ? 'exact' : 'unpopulated');

            if (!anyValid) {
                return {
                    values: new Array(history.length).fill(null),
                    validMask: new Array(history.length).fill(false),
                    status: provStatus.toUpperCase(),
                    unit,
                    latestVal: null,
                    minVal: null,
                    maxVal: null
                };
            }

            const values = history.map((entry, idx) => validFlags[idx] ? entry.channels[chKey][trKey].value : null);
            const finiteVals = values.filter(v => typeof v === 'number' && Number.isFinite(v));
            const lastRaw = history[history.length - 1]?.channels?.[chKey]?.[trKey]?.value;
            return {
                values,
                validMask: validFlags,
                status: provStatus.toUpperCase(),""",
        """            const unit = sampleTrace?.unit || '';
            const prov = classifyProvenanceStatus(sampleTrace?.provenance);

            if (!anyValid) {
                return {
                    values: new Array(history.length).fill(null),
                    validMask: new Array(history.length).fill(false),
                    status: prov.status,
                    unit,
                    latestVal: null,
                    minVal: null,
                    maxVal: null
                };
            }

            const values = history.map((entry, idx) => validFlags[idx] ? entry.channels[chKey][trKey].value : null);
            const finiteVals = values.filter(v => typeof v === 'number' && Number.isFinite(v));
            const lastRaw = history[history.length - 1]?.channels?.[chKey]?.[trKey]?.value;
            return {
                values,
                validMask: validFlags,
                status: prov.status,""",
        "OSC:channelTraceMatchProv",
    )

    src = replace_once(
        src,
        """            const unit = sampleTrace?.unit || '';
            const provStatus = sampleTrace?.provenance?.status || (anyValid ? 'exact' : 'unpopulated');

            if (!anyValid) {
                return {
                    values: new Array(history.length).fill(null),
                    validMask: new Array(history.length).fill(false),
                    status: provStatus.toUpperCase(),
                    unit,
                    latestVal: null,
                    minVal: null,
                    maxVal: null
                };
            }

            const values = history.map((entry, idx) => validFlags[idx] ? getTraceObj(entry, metricKey).value : null);
            const finiteVals = values.filter(v => typeof v === 'number' && Number.isFinite(v));
            const lastRaw = getTraceObj(history[history.length - 1], metricKey)?.value;
            return {
                values,
                validMask: validFlags,
                status: provStatus.toUpperCase(),""",
        """            const unit = sampleTrace?.unit || '';
            const prov = classifyProvenanceStatus(sampleTrace?.provenance);

            if (!anyValid) {
                return {
                    values: new Array(history.length).fill(null),
                    validMask: new Array(history.length).fill(false),
                    status: prov.status,
                    unit,
                    latestVal: null,
                    minVal: null,
                    maxVal: null
                };
            }

            const values = history.map((entry, idx) => validFlags[idx] ? getTraceObj(entry, metricKey).value : null);
            const finiteVals = values.filter(v => typeof v === 'number' && Number.isFinite(v));
            const lastRaw = getTraceObj(history[history.length - 1], metricKey)?.value;
            return {
                values,
                validMask: validFlags,
                status: prov.status,""",
        "OSC:directTraceKeysProv",
    )

    src = replace_once(
        src,
        """            if (statEl) {
                const status = m?.status || 'NO DATA';
                const statusColor = (status === 'UNPOPULATED' || status === 'NO DATA') ? '#f59e0b' : color;
                statEl.innerHTML = `<span style="color:${statusColor}">${status}</span><span style="overflow:hidden;text-overflow:ellipsis;white-space:nowrap;">${formatChannelSummary(m)}</span>`;
            }""",
        """            if (statEl) {
                const status = m?.status || 'NO DATA';
                const info = classifyProvenanceStatus(status);
                const statusColor = info.tier === 'visual' ? '#c084fc' : ((info.tier === 'unpopulated' || status === 'NO DATA') ? '#f59e0b' : color);
                statEl.innerHTML = `<span style="color:${statusColor}">${status}</span><span style="overflow:hidden;text-overflow:ellipsis;white-space:nowrap;">${formatChannelSummary(m)}</span>`;
            }""",
        "OSC:updateChannelReadouts",
    )

    src = replace_once(
        src,
        """        const badge = (status) => {
            const s = String(status || 'UNPOPULATED').toUpperCase();
            const color = s === 'EXACT' || s === 'DERIVED' ? '#34d399'
                : (s === 'REDUCED_ORDER' ? '#38bdf8' : '#f59e0b');
            return `<span style="color:${color};border:1px solid ${color}55;padding:0 4px;border-radius:3px;font-size:9px;">${s}</span>`;
        };""",
        """        const badge = (status) => {
            const info = classifyProvenanceStatus(status);
            let color = '#f59e0b';
            if (info.tier === 'exact' || info.tier === 'derived') {
                color = '#34d399';
            } else if (info.tier === 'reduced_order') {
                color = '#38bdf8';
            } else if (info.tier === 'visual') {
                color = '#c084fc';
            }
            return `<span style="color:${color};border:1px solid ${color}55;padding:0 4px;border-radius:3px;font-size:9px;">${info.status}</span>`;
        };""",
        "OSC:popupBadge",
    )

    src = replace_once(
        src,
        """                        kvRow('CH-01 Oscilloscope', `hist=${hist.length} samples`, hist.length ? 'EXACT' : 'UNPOPULATED') +""",
        """                        kvRow('CH-01 Oscilloscope', `hist=${hist.length} samples`, projs['CH-01']?.provenance?.status || (hist.length ? 'reduced_order' : 'unpopulated')) +""",
        "OSC:ch01PipelineRow",
    )

    OSCILLOSCOPE_PATH.write_text(src, encoding="utf-8")
    print(f"Patched {OSCILLOSCOPE_PATH}")


if __name__ == "__main__":
    patch_phase_space_viewer()
    patch_oscilloscope_viewer()