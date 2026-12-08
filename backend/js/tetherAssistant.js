// backend/js/tetherAssistant.js
/**
 * Tether Assistant
 * Guides the observer node-by-node through establishing verified, rule-compliant tethers,
 * prioritizing core/boundary anchors and ordering candidate tethers by property force precedence.
 */

const FORCE_TIER_WEIGHT = {
    METRIC: 400,
    BOUNDARY: 350,
    TOPOLOGY: 320,
    FIELD: 300,
    GAUGE: 280,
    PARTICLE: 200,
    SUBSYSTEM: 150
};

function endpointId(endpoint) {
    if (!endpoint) return '';
    return typeof endpoint === 'object' ? String(endpoint.id ?? endpoint.name ?? '') : String(endpoint);
}

function getNodePosition(node) {
    const pos = node?.position || node?.data?.position || node?.coords || {};
    return {
        x: Number.isFinite(Number(pos.x)) ? Number(pos.x) : 0,
        y: Number.isFinite(Number(pos.y)) ? Number(pos.y) : 0,
        z: Number.isFinite(Number(pos.z)) ? Number(pos.z) : 0
    };
}

function getForcePrecedenceScore(node, sourceNode, context = {}) {
    const typeUpper = String(node?.type || node?.data?.type || '').toUpperCase();
    const idStr = String(node?.id ?? '');
    const isManifoldAnchor = idStr.startsWith('N-');
    const isTopologyType = typeUpper.includes('TOPOLOGY') || typeUpper.includes('METRIC') || typeUpper.includes('BOUNDARY');
    const isCoreAnchor = isManifoldAnchor || isTopologyType;

    let tierScore = FORCE_TIER_WEIGHT[typeUpper] ?? (isCoreAnchor ? 310 : 100);
    if (isManifoldAnchor) {
        tierScore += 60;
    }

    const rawForce = Number(
        node?.force ??
        node?.data?.force ??
        node?.coupling ??
        node?.data?.coupling ??
        node?.mass ??
        node?.data?.mass ??
        node?.strength ??
        node?.data?.strength ??
        1
    );
    const forceMagnitude = Number.isFinite(rawForce) ? Math.max(0.1, Math.min(50, Math.abs(rawForce))) : 1;

    const aPos = getNodePosition(sourceNode);
    const bPos = getNodePosition(node);
    const dist = Math.hypot(bPos.x - aPos.x, bPos.y - aPos.y, bPos.z - aPos.z);
    const safeDist = Math.max(dist, 1e-3);

    const boundaryRegime = context.boundaryRegime || context.activeBoundary || '';
    const nodeRegime = String(node?.boundary || node?.data?.boundary || node?.regime || node?.data?.regime || '');
    const regimeBonus = boundaryRegime && nodeRegime && nodeRegime.toLowerCase().includes(String(boundaryRegime).toLowerCase()) ? 25 : 0;

    // Higher score = higher physical force precedence and tighter spatial/boundary alignment
    const score = tierScore + forceMagnitude * 10 + regimeBonus - safeDist * 0.25;
    return { score, tierScore, forceMagnitude, distance: dist, isCoreAnchor };
}

/**
 * Ranks and aligns candidate tether targets for a given source node by physical force precedence.
 * Invalid/duplicate candidates are marked `valid: false` and sorted after valid candidates.
 */
export function rankAndAlignCandidateTethers(sourceNode, candidateNodes = [], existingEdges = [], context = {}) {
    if (!sourceNode || !Array.isArray(candidateNodes)) return [];

    const srcId = String(sourceNode.id ?? '');
    const srcType = String(sourceNode.type || sourceNode.data?.type || '').toUpperCase();
    const checkBondValidity = typeof context.checkBondValidity === 'function' ? context.checkBondValidity : null;

    const ranked = candidateNodes
        .filter((cand) => cand && String(cand.id ?? '') !== srcId)
        .map((cand) => {
            const tgtId = String(cand.id ?? '');
            const tgtType = String(cand.type || cand.data?.type || '').toUpperCase();

            const duplicate = existingEdges.some((e) => {
                const s = endpointId(e.source);
                const t = endpointId(e.target);
                return (s === srcId && t === tgtId) || (s === tgtId && t === srcId);
            });

            const bondOk = checkBondValidity ? Boolean(checkBondValidity(tgtType, srcType) || checkBondValidity(srcType, tgtType)) : true;
            const metrics = getForcePrecedenceScore(cand, sourceNode, context);

            const reasons = [];
            if (duplicate) reasons.push('Already tethered');
            if (!bondOk) reasons.push(`Bond rule mismatch (${srcType || 'UNKNOWN'} ↔ ${tgtType || 'UNKNOWN'})`);
            if (metrics.isCoreAnchor) reasons.push('Core/anchor precedence');
            if (metrics.forceMagnitude > 1) reasons.push(`Force weight ${metrics.forceMagnitude.toFixed(1)}`);
            if (metrics.distance > 0) reasons.push(`Dist ${metrics.distance.toFixed(1)}`);

            const valid = !duplicate && bondOk;
            const finalScore = valid ? metrics.score : metrics.score - 1e6;

            return {
                node: cand,
                id: tgtId,
                type: tgtType || 'NODE',
                valid,
                duplicate,
                bondOk,
                score: finalScore,
                distance: metrics.distance,
                reasons
            };
        });

    ranked.sort((a, b) => {
        if (a.valid !== b.valid) return a.valid ? -1 : 1;
        if (b.score !== a.score) return b.score - a.score;
        if (a.distance !== b.distance) return a.distance - b.distance;
        return a.id.localeCompare(b.id);
    });

    return ranked;
}

export class TetherAssistant {
    constructor(deckViewport) {
        this.deck = deckViewport;
        this.activeSession = null;
        this.currentIndex = 0;
        this.stagedModel = null;
    }

    startGuidedSession(stagedModel) {
        this.stagedModel = stagedModel;
        this.currentIndex = 0;

        if (this.stagedModel && Array.isArray(this.stagedModel.nodes)) {
            const referenceNode = this.stagedModel.nodes[0] || null;
            const context = this.getTetherContext();
            this.stagedModel.nodes = [...this.stagedModel.nodes].sort((a, b) => {
                const aScore = referenceNode ? getForcePrecedenceScore(a, referenceNode, context).score : 0;
                const bScore = referenceNode ? getForcePrecedenceScore(b, referenceNode, context).score : 0;
                const aIsCore = String(a.id).startsWith('N-') || String(a.type || '').toUpperCase().includes('TOPOLOGY');
                const bIsCore = String(b.id).startsWith('N-') || String(b.type || '').toUpperCase().includes('TOPOLOGY');
                if (aIsCore !== bIsCore) return aIsCore ? -1 : 1;
                if (bScore !== aScore) return bScore - aScore;
                return String(a.id).localeCompare(String(b.id));
            });
        }

        this.renderWizardModal();
    }

    getOrphanNodes(nodes = this.stagedModel?.nodes || [], edges = this.stagedModel?.edges || this.stagedModel?.connections || []) {
        const connectedIds = new Set();
        for (const edge of edges) {
            const s = endpointId(edge?.source);
            const t = endpointId(edge?.target);
            if (s) connectedIds.add(s);
            if (t) connectedIds.add(t);
        }
        return nodes.filter((n) => n && !connectedIds.has(String(n.id ?? '')));
    }

    highlightOrphanNodes(active = true) {
        const orphans = this.getOrphanNodes();
        const orphanIds = new Set(orphans.map((n) => String(n.id)));
        const deckNodes = this.deck?.nodes || [];

        for (const deckNode of deckNodes) {
            const id = String(deckNode?.data?.id ?? '');
            if (!id || !deckNode.mesh?.material) continue;

            if (active && orphanIds.has(id)) {
                deckNode.mesh.material.color.setHex(0xf59e0b); // Amber highlight for isolated orphans
                deckNode.mesh.scale.setScalar(1.25);
            } else {
                deckNode.mesh.scale.setScalar(1.0);
                if (typeof this.deck?.restoreNodeColor === 'function') {
                    this.deck.restoreNodeColor(deckNode);
                }
            }
        }

        return orphans;
    }

    linkOrphanNodesByPrecedence() {
        if (!this.stagedModel || !Array.isArray(this.stagedModel.nodes)) return { linked: [], skipped: [] };

        if (!Array.isArray(this.stagedModel.edges)) {
            this.stagedModel.edges = this.stagedModel.connections ? [...this.stagedModel.connections] : [];
        }

        const edges = this.stagedModel.edges;
        const context = this.getTetherContext();
        const orphans = this.getOrphanNodes(this.stagedModel.nodes, edges);

        const linked = [];
        const skipped = [];

        for (const orphan of orphans) {
            const ranked = rankAndAlignCandidateTethers(
                orphan,
                this.stagedModel.nodes,
                edges,
                context
            );
            const bestValid = ranked.find((entry) => entry.valid);

            if (!bestValid) {
                skipped.push({ id: orphan.id, reason: 'No bond-compatible or untethered anchor available' });
                continue;
            }

            edges.push({
                source: orphan.id,
                target: bestValid.id,
                label: 'Precedence Auto-Tether'
            });
            linked.push({ source: orphan.id, target: bestValid.id, score: bestValid.score });
        }

        if (linked.length > 0) {
            this.stagedModel.edges = edges;
            if (this.deck && typeof this.deck.applySyncedNodes === 'function') {
                this.deck.applySyncedNodes(this.stagedModel.nodes, this.stagedModel.edges);
            }
            if (window.limboController && typeof window.limboController.validateAndRefreshCommitButton === 'function') {
                window.limboController.validateAndRefreshCommitButton();
            }
            this.highlightOrphanNodes(true);
        }

        this.renderWizardModal();
        return { linked, skipped };
    }

    getTetherContext() {
        return {
            checkBondValidity: this.deck?.checkBondValidity?.bind(this.deck) || window.checkBondValidity || null,
            boundaryRegime: this.stagedModel?.boundary?.type || this.deck?.boundaryType || ''
        };
    }

    renderWizardModal() {
        let modal = document.getElementById('tether-wizard-modal');
        if (!modal) {
            modal = document.createElement('div');
            modal.id = 'tether-wizard-modal';
            modal.style.cssText = "position: fixed; top: 76px; right: 380px; z-index: 10000; width: 380px; font-family: monospace;";
            document.body.appendChild(modal);
        }

        const nodes = this.stagedModel.nodes || [];
        if (nodes.length === 0) return;

        if (this.currentIndex >= nodes.length) {
            this.finishGuidedSession(modal);
            return;
        }

        const currentNode = nodes[this.currentIndex];
        const edges = this.stagedModel.edges || this.stagedModel.connections || [];

        const currentTethers = edges.filter(e => {
            const src = endpointId(e.source);
            const tgt = endpointId(e.target);
            return src === String(currentNode.id) || tgt === String(currentNode.id);
        });
        
        const orphans = this.getOrphanNodes(nodes, edges);

        modal.innerHTML = `
            <div style="background: rgba(12, 16, 23, 0.95); border: 1px solid rgba(0, 240, 255, 0.4); backdrop-filter: blur(12px); box-shadow: 0 10px 30px rgba(0,0,0,0.8);" class="p-4 rounded-lg text-slate-200 space-y-3">
                <div class="flex justify-between items-center border-b border-slate-800 pb-2">
                    <h3 class="text-engine-cyan font-bold text-xs">// TETHER ASSISTANT [Node ${this.currentIndex + 1} of ${nodes.length}]</h3>
                    <button id="wizard-close" style="background: #1e293b; border: 1px solid #334155; color: #94a3b8; padding: 2px 6px; border-radius: 4px;" class="hover:text-white hover:bg-slate-700 text-xs cursor-pointer">✕</button>
                </div>

                <div style="background: #090d13; border: 1px solid #1e293b;" class="p-2.5 rounded space-y-1">
                    <div class="text-[10px] text-slate-400">Current Focus Node:</div>
                    <div class="text-emerald-400 font-bold text-xs">${currentNode.id} - ${currentNode.name || currentNode.id}</div>
                    <div class="text-[9px] text-slate-500">Type: ${currentNode.type} | Active Tethers: ${currentTethers.length}</div>
                </div>

                ${orphans.length > 0 ? `
                <div style="background: rgba(245, 158, 11, 0.08); border: 1px solid rgba(245, 158, 11, 0.35);" class="p-2 rounded space-y-1.5">
                    <div class="flex justify-between items-center text-[10px]">
                        <span class="text-amber-300 font-bold">Isolated Orphans: ${orphans.length}</span>
                        <span class="text-amber-200/80 font-mono truncate max-w-[190px]">${orphans.map(o => o.id).join(', ')}</span>
                    </div>
                    <div class="flex space-x-2">
                        <button id="wizard-highlight-orphans" style="background: rgba(245, 158, 11, 0.18); border: 1px solid rgba(245, 158, 11, 0.45); color: #fbbf24;" class="flex-1 py-1 rounded text-[10px] font-bold cursor-pointer hover:bg-amber-950">
                            Highlight Orphans
                        </button>
                        <button id="wizard-batch-link-orphans" style="background: rgba(16, 185, 129, 0.2); border: 1px solid rgba(16, 185, 129, 0.5); color: #34d399;" class="flex-1 py-1 rounded text-[10px] font-bold cursor-pointer hover:bg-emerald-950">
                            Auto-Link Orphans
                        </button>
                    </div>
                </div>
                ` : ''}

                <div>
                    <div class="flex justify-between items-center text-[10px] text-slate-400 mb-1">
                        <span>Attached Tethers (${currentTethers.length}):</span>
                        <span class="text-[9px] text-slate-500">Scrollable link list</span>
                    </div>
                    <div style="max-height: 220px;" class="overflow-y-auto space-y-1.5 pr-1">
                        ${currentTethers.length > 0 ? currentTethers.map((t) => {
                            const sId = endpointId(t.source);
                            const tId = endpointId(t.target);
                            const peerId = sId === String(currentNode.id) ? tId : sId;
                            const peerNode = nodes.find(n => String(n.id) === peerId);
                            const peerName = peerNode?.name && peerNode.name !== peerId ? ` · ${peerNode.name}` : '';
                            const peerType = peerNode?.type ? ` [${peerNode.type}]` : '';
                            const globalIndex = edges.findIndex(edge => endpointId(edge.source) === sId && endpointId(edge.target) === tId);
                            return `
                                <div style="background: #090d13; border: 1px solid #1e293b;" class="flex justify-between items-center gap-2 px-2 py-1.5 rounded text-[11px]">
                                    <div class="min-w-0">
                                        <div class="text-slate-200 truncate" title="${sId} ↔ ${tId}${peerName}${peerType}">${sId} ↔ ${tId}${peerName}</div>
                                        <div class="text-[9px] text-slate-500 font-mono">Peer: ${peerId}${peerType}</div>
                                    </div>
                                    <button data-remove-edge="${globalIndex}" style="background: rgba(239, 68, 68, 0.2); border: 1px solid rgba(239, 68, 68, 0.5); color: #ef4444; padding: 2px 6px; border-radius: 4px;" class="text-[10px] hover:bg-red-950 cursor-pointer shrink-0">Untether</button>
                                </div>
                            `;
                        }).join('') : '<div class="text-slate-500 text-[10px] italic">No tethers currently attached.</div>'}
                    </div>
                </div>

                <div class="flex space-x-2 pt-2 border-t border-slate-800">
                    <button id="wizard-skip" style="background: #1e293b; border: 1px solid #334155; color: #cbd5e1;" class="flex-1 py-1.5 rounded text-xs transition-all cursor-pointer hover:bg-slate-700">Skip / Next</button>
                    <button id="wizard-add" style="background: rgba(0, 240, 255, 0.2); border: 1px solid rgba(0, 240, 255, 0.5); color: #00f0ff;" class="flex-1 py-1.5 rounded text-xs font-bold transition-all cursor-pointer hover:bg-cyan-950">+ Add Tether...</button>
                </div>

                <div class="flex justify-between pt-1">
                    <button id="wizard-exit" style="background: #1e293b; border: 1px solid #334155; color: #94a3b8; padding: 2px 8px; border-radius: 4px;" class="text-[10px] cursor-pointer hover:text-white hover:bg-slate-700">Exit to Free-form</button>
                </div>
            </div>
        `;

        modal.style.display = 'block';

        const highlightBtn = document.getElementById('wizard-highlight-orphans');
        if (highlightBtn) {
            highlightBtn.onclick = () => {
                this.highlightOrphanNodes(true);
            };
        }

        const batchLinkBtn = document.getElementById('wizard-batch-link-orphans');
        if (batchLinkBtn) {
            batchLinkBtn.onclick = () => {
                const result = this.linkOrphanNodesByPrecedence();
                if (result.skipped.length > 0) {
                    console.warn('[TetherAssistant] Skipped orphans during batch link:', result.skipped);
                }
            };
        }

        document.getElementById('wizard-close').onclick = () => { modal.style.display = 'none'; };
        document.getElementById('wizard-exit').onclick = () => { modal.style.display = 'none'; };
        document.getElementById('wizard-skip').onclick = () => {
            this.currentIndex++;
            this.renderWizardModal();
        };

        document.getElementById('wizard-add').onclick = () => {
            this.promptTargetSelection(currentNode);
        };

        modal.querySelectorAll('[data-remove-edge]').forEach(btn => {
            btn.onclick = (e) => {
                const edgeIdx = parseInt(e.target.getAttribute('data-remove-edge'));
                if (!isNaN(edgeIdx) && edgeIdx > -1) {
                    edges.splice(edgeIdx, 1);
                    this.stagedModel.edges = edges;
                    this.deck.applySyncedNodes(nodes, edges);
                    if (window.limboController) window.limboController.validateAndRefreshCommitButton();
                    this.renderWizardModal();
                }
            };
        });
    }

    promptTargetSelection(sourceNode) {
        const modal = document.getElementById('tether-wizard-modal');
        const edges = this.stagedModel.edges || this.stagedModel.connections || [];
        const rankedCandidates = rankAndAlignCandidateTethers(
            sourceNode,
            this.stagedModel.nodes || [],
            edges,
            this.getTetherContext()
        );

        modal.innerHTML = `
            <div style="background: rgba(12, 16, 23, 0.95); border: 1px solid rgba(0, 240, 255, 0.4); backdrop-filter: blur(12px); box-shadow: 0 10px 30px rgba(0,0,0,0.8);" class="p-4 rounded-lg text-slate-200 space-y-3">
                <h3 class="text-engine-cyan font-bold text-xs border-b border-slate-800 pb-2">// SELECT TARGET TETHER NODE (FORCE PRECEDENCE)</h3>
                <p class="text-[11px] text-slate-300">
                    Ordered by physical force precedence for <span class="text-emerald-400 font-bold">${sourceNode.id}</span>:
                </p>

                <div class="max-h-48 overflow-y-auto space-y-1 pr-1">
                    ${rankedCandidates.map((entry, idx) => {
            const n = entry.node;
            const badge = idx === 0 && entry.valid ? '<span class="text-[9px] text-emerald-400 font-bold">TOP PRECEDENCE</span>' : '';
            const statusStyle = entry.valid
                ? 'bg-slate-950 border-slate-800 hover:border-engine-cyan cursor-pointer'
                : 'bg-slate-950/50 border-rose-900/50 opacity-60 cursor-not-allowed';
            return `
                        <div class="target-option p-2 rounded border ${statusStyle} flex flex-col gap-0.5 text-xs" data-target-id="${n.id}" data-valid="${entry.valid}">
                            <div class="flex justify-between items-center">
                                <span class="text-slate-200 font-semibold">${n.id} - ${n.name || n.id}</span>
                                <span class="text-[9px] text-slate-400 font-mono">${n.type} ${badge}</span>
                            </div>
                            <div class="text-[9px] text-slate-400 font-mono">
                                Score: ${entry.score.toFixed(1)} · ${entry.reasons.join(' · ') || 'Standard'}
                            </div>
                        </div>
                    `;
        }).join('')}
                </div>

                <div class="flex justify-end pt-2 border-t border-slate-800">
                    <button id="target-back" style="background: #1e293b; border: 1px solid #334155; color: #cbd5e1;" class="px-3 py-1.5 rounded text-xs cursor-pointer hover:bg-slate-700">Back</button>
                </div>
            </div>
        `;

        document.getElementById('target-back').onclick = () => this.renderWizardModal();

        modal.querySelectorAll('.target-option').forEach(el => {
            el.onclick = () => {
                const targetId = el.getAttribute('data-target-id');
                const isValid = el.getAttribute('data-valid') === 'true';
                if (!isValid) {
                    alert("Fault Check: Target is either already tethered or incompatible with physical bond/force rules.");
                    return;
                }
                this.validateAndCreateTether(sourceNode.id, targetId);
            };
        });
    }

    validateAndCreateTether(srcId, tgtId) {
        if (!this.stagedModel.edges) this.stagedModel.edges = [];

        if (String(srcId) === String(tgtId)) {
            alert("Fault Check: A node cannot tether to itself.");
            return;
        }

        const exists = this.stagedModel.edges.some(
            e => (endpointId(e.source) === String(srcId) && endpointId(e.target) === String(tgtId)) ||
                (endpointId(e.source) === String(tgtId) && endpointId(e.target) === String(srcId))
        );
        if (exists) {
            alert("Fault Check: Active tether already exists between these two nodes.");
            return;
        }

        const nodes = this.stagedModel.nodes || [];
        const srcNode = nodes.find(n => String(n.id) === String(srcId));
        const tgtNode = nodes.find(n => String(n.id) === String(tgtId));
        const context = this.getTetherContext();

        if (srcNode && tgtNode && typeof context.checkBondValidity === 'function') {
            const sType = String(srcNode.type || srcNode.data?.type || '').toUpperCase();
            const tType = String(tgtNode.type || tgtNode.data?.type || '').toUpperCase();
            if (!context.checkBondValidity(tType, sType) && !context.checkBondValidity(sType, tType)) {
                alert(`Fault Check: Incompatible tether between ${sType} and ${tType}.`);
                return;
            }
        }

        this.stagedModel.edges.push({
            source: srcId,
            target: tgtId,
            label: 'Guided Tether'
        });

        this.deck.applySyncedNodes(this.stagedModel.nodes, this.stagedModel.edges);
        if (window.limboController) {
            window.limboController.validateAndRefreshCommitButton();
        }

        this.currentIndex++;
        this.renderWizardModal();
    }

    finishGuidedSession(modal) {
        modal.innerHTML = `
            <div style="background: rgba(12, 16, 23, 0.95); border: 1px solid rgba(16, 185, 129, 0.4); backdrop-filter: blur(12px); box-shadow: 0 10px 30px rgba(0,0,0,0.8);" class="p-4 rounded-lg text-slate-200 space-y-3 font-mono">
                <h3 class="text-emerald-400 font-bold text-xs border-b border-slate-800 pb-2">// GUIDED SESSION COMPLETE</h3>
                <p class="text-[11px] text-slate-300">
                    All core and orbital nodes evaluated. Review validation gates in Auxiliary Subsystems and commit when ready.
                </p>
                <div class="flex justify-end pt-2">
                    <button id="wizard-close" style="background: rgba(16, 185, 129, 0.2); border: 1px solid rgba(16, 185, 129, 0.5); color: #34d399;" class="px-3 py-1.5 rounded text-xs font-bold hover:bg-emerald-950 cursor-pointer">
                        Close Assistant
                    </button>
                </div>
            </div>
        `;
        document.getElementById('wizard-close').onclick = () => modal.remove();
    }
}