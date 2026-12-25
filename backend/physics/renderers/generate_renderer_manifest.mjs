/**
 * generate_renderer_manifest.mjs
 * -------------------------------
 * Generates a JSON manifest of the WITIWYG renderer catalog by STATIC
 * PARSING renderer_registry.js — never by hand, never by importing
 * browser-dependent modules. Documentation regenerates from this manifest,
 * so docs cannot drift from code.
 *
 * Usage:
 *   node backend/physics/renderers/generate_renderer_manifest.mjs
 * Output:
 *   backend/data/renderer_manifest.json
 */

import { readFileSync, writeFileSync, mkdirSync, readdirSync } from 'fs';
import { dirname, join } from 'path';
import { fileURLToPath } from 'url';

const __dirname = dirname(fileURLToPath(import.meta.url));
const REGISTRY_PATH = join(__dirname, 'renderer_registry.js');
const RENDERER_DIRS = [
    join(__dirname, 'witiwyg', 'spacetime'),
    join(__dirname, 'witiwyg', 'gauge'),
    join(__dirname, 'witiwyg', 'boundaries'),
    join(__dirname, 'witiwyg', 'presets'),
    __dirname,
];

// ---- Truth labels (mirrored from yang_mills_registry.js; keep in sync via test) ----
const TRUTH_LABELS = {
    validated_reference: { label: 'Validated-Reference', icon: '\u2713' },
    derived: { label: 'Derived', icon: '\u2192' },
    approximate: { label: 'Approximate', icon: '\u2248' },
    illustrative: { label: 'Illustrative', icon: '~' },
    speculative: { label: 'Speculative', icon: '?' },
};

// Cross-walks (mirrored from yang_mills_registry.js)
const CROSS_WALKS = {
    yang_mills: {
        instanton_action: 'validated_reference',
        chromomagnetic_energy: 'derived',
        color_confinement_winding: 'validated_reference',
        flux_tubes: 'derived',
    },
    sigma_model: {
        vacuum_fluctuations: 'approximate',
        thermal_dissipation: 'derived',
        mass_gap: 'approximate',
        bound_states: 'approximate',
    },
};

// ---- Parse the registry statically ------------------------------------------

const registrySrc = readFileSync(REGISTRY_PATH, 'utf8');

// Match catalog entries: 'key': { Renderer: X, mode: 'y', layerType: Z, aliases: [...] }
const entryRe = /'([a-z0-9_-]+)':\s*{\s*Renderer:\s*([A-Za-z0-9_]+),\s*mode:\s*'([a-z_]+)',\s*layerType:\s*([A-Za-z0-9_.]+|null),\s*aliases:\s*\[([^\]]*)\]/g;

const entries = [];
let m;
while ((m = entryRe.exec(registrySrc)) !== null) {
    const [, key, rendererClass, mode, layerTypeRaw, aliasesRaw] = m;
    const aliases = aliasesRaw.split(',')
        .map(s => s.trim().replace(/['"]/g, ''))
        .filter(Boolean);
    const layerType = layerTypeRaw === 'null' ? null : layerTypeRaw.split('.').pop();
    entries.push({ key, rendererClass, mode, layerType, aliases });
}

// ---- Scan renderer source files for live properties + provenance ------------

function scanRendererFile(className) {
    for (const dir of RENDERER_DIRS) {
        let files = [];
        try { files = readdirSync(dir); } catch { continue; }
        for (const file of files) {
            if (!file.endsWith('.js')) continue;
            const full = join(dir, file);
            let src = '';
            try { src = readFileSync(full, 'utf8'); } catch { continue; }
            if (!src.includes('class ' + className)) continue;

            const re = /readLiveNumber\(\s*(?:this\.entity|entity)\s*,\s*\[([^\]]*)\]/g;
            const props = new Set();
            let pm;
            while ((pm = re.exec(src)) !== null) {
                pm[1].split(',')
                    .map(s => s.trim().replace(/[\'"]/g, ''))
                    .filter(Boolean)
                    .forEach(k => props.add(k));
            }

            let provenance_source = 'undeclared';
            const provMatch = src.match(/provenance(?:Confidence)?\s*[:=]\s*[\'"]([a-z_-]+)[\'"]/);
            if (provMatch) provenance_source = provMatch[1];

            return {
                properties: [...props].sort(),
                provenance_source,
                source_file: full.split('HolographicTopologyEngine').pop(),
            };
        }
    }
    return { properties: [], provenance_source: 'unknown', source_file: null };
}

// ---- Assemble manifest -------------------------------------------------------

const manifestEntries = [];
const audit = { missing_provenance: [], missing_live_properties: [], total: 0 };

for (const e of entries) {
    audit.total++;
    const scanned = scanRendererFile(e.rendererClass);

    let provenance_status = scanned.provenance_source;
    let provenance_from = 'source-declaration';

    const valid = Object.keys(TRUTH_LABELS);
    const norm = s => String(s || '').trim().toLowerCase().replace(/-/g, '_');
    if (!provenance_status || provenance_status === 'undeclared' || provenance_status === 'unknown' || !valid.includes(norm(provenance_status))) {
        // Try registry cross-walk via catalog key
        let walked = null;
        for (const domain of Object.values(CROSS_WALKS)) {
            if (domain[e.key]) { walked = domain[e.key]; break; }
        }
        if (walked && valid.includes(walked)) {
            provenance_status = walked;
            provenance_from = 'registry-cross-walk';
        } else {
            provenance_status = 'illustrative';
            provenance_from = 'fallback-default';
            audit.missing_provenance.push(e.key);
        }
    } else {
        provenance_status = norm(provenance_status);
    }

    if (!scanned.properties.length) audit.missing_live_properties.push(e.key);

    manifestEntries.push({
        id: e.key,
        class: e.rendererClass,
        mode: e.mode,
        layerType: e.layerType,
        aliases: e.aliases,
        live_properties: scanned.properties,
        provenance_status,
        provenance_from,
        truth_label: TRUTH_LABELS[provenance_status]?.label || 'Illustrative',
        truth_icon: TRUTH_LABELS[provenance_status]?.icon || '~',
        source_file: scanned.source_file,
    });
}

const manifest = {
    generated_by: 'generate_renderer_manifest.mjs',
    note: 'Auto-generated from the live WITIWYG_RENDERER_CATALOG source. Do not edit by hand; regenerate instead.',
    total_renderers: manifestEntries.length,
    audit,
    entries: manifestEntries,
};

const outDir = join(__dirname, '..', 'data');
mkdirSync(outDir, { recursive: true });
const outPath = join(outDir, 'renderer_manifest.json');
writeFileSync(outPath, JSON.stringify(manifest, null, 2));

console.log('Manifest written: ' + outPath);
console.log('Renderers: ' + manifestEntries.length);
console.log('Missing provenance declaration: ' + audit.missing_provenance.length + (audit.missing_provenance.length ? ' -> ' + audit.missing_provenance.join(', ') : ''));
console.log('Missing live properties: ' + audit.missing_live_properties.length + (audit.missing_live_properties.length ? ' -> ' + audit.missing_live_properties.join(', ') : ''));
