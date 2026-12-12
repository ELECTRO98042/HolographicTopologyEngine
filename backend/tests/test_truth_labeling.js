// Truth Labeling Integration Test
// Demonstrates computed/validated/visualized labeling from Oct 2026 breakthroughs
import {
    YANG_MILLS_REGISTRY,
    TRUTH_LABELS,
    CROSS_WALKS,
    getTruthLabel,
    getTruthColor,
    getTruthIcon,
    isValidated,
} from '../physics/metrics/yang_mills_registry.js';
import {
    SIGMA_MODEL_BENCHMARKS,
    validateAgainstBenchmark,
} from '../physics/benchmarks/sigma_model.js';
import {
    evaluateNodeFromSchema,
    getEntryValidationStatus,
} from '../physics/rendermath/index.js';

console.log('=== Holographic Topology Engine: Truth Labeling Integration Test ===\n');

// Test 1: Yang-Mills registry entries
console.log('--- Test 1: Yang-Mills Registry Entries ---');
for (const [key, entry] of Object.entries(YANG_MILLS_REGISTRY)) {
    if (key === 'engine_correspondence') continue;
    const label = getTruthLabel(key);
    const validated = isValidated(key);
    console.log(`  ${key}:`);
    console.log(`    Label: ${label.label} (${label.color})`);
    console.log(`    Icon: ${label.icon}`);
    console.log(`    Validated: ${validated}`);
    console.log(`    Description: ${label.description}`);
    console.log();
}

// Test 2: Cross-walks
console.log('--- Test 2: Cross-Walks ---');
console.log('  yang_mills instanton_action:', CROSS_WALKS.yang_mills.instanton_action);
console.log('  yang_mills chromomagnetic_fields:', CROSS_WALKS.yang_mills.chromomagnetic_fields);
console.log('  sigma_model vacuum_fluctuations:', CROSS_WALKS.sigma_model.vacuum_fluctuations);
console.log();

// Test 3: Schema evaluation truth labels
console.log('--- Test 3: Schema Evaluation Truth Labels ---');
const testNodes = [
    { species: 'gluon', charge: 0 },  // Should show truth labeling
    { species: 'wBoson', charge: 1 },  // W+ charged
    { species: 'wBoson', charge: 0 },  // W0 neutral
    { species: 'electron', charge: -1 },  // Negative
    { species: 'electron', charge: 1 },  // Positive (positron)
    { species: 'electron', charge: 0 },  // Neutral electron
];

for (const node of testNodes) {
    const result = evaluateNodeFromSchema(node);
    const status = getEntryValidationStatus(node.species || node.qftType || 'unknown');
    console.log(`  species=${node.species}, charge=${node.charge}:`);
    console.log(`    Validation status: ${status}`);
    if (result) {
        console.log(`    ✓ Evaluation successful`);
    } else {
        console.log(`    ✗ Evaluation returned null`);
    }
}
console.log();

// Test 4: Sigma Model Benchmarks
console.log('--- Test 4: Sigma Model Benchmarks ---');
console.log('  sinh_gordon_mass_gap exact value:', SIGMA_MODEL_BENCHMARKS.sinh_gordon_mass_gap.exact_mass_gap);
console.log('  Comparison tolerance:', SIGMA_MODEL_BENCHMARKS.sinh_gordon_mass_gap.comparison_tolerance);
console.log('  Status:', SIGMA_MODEL_BENCHMARKS.sinh_gordon_mass_gap.status);
console.log();

// Test 5: Validation function
console.log('--- Test 5: Validation Function ---');
const validation1 = validateAgainstBenchmark(0.42, 'sinh_gordon_mass_gap');
console.log(`  Benchmark lambda=0.42 vs exact 2.23607:`);
console.log(`    Valid: ${validation1.valid}`);
console.log(`    Reason: ${validation1.reason}`);
console.log();

const validation2 = validateAgainstBenchmark(0.223607, 'sinh_gordon_mass_gap');  // 10x smaller
console.log(`  Benchmark lambda=0.223607 vs exact 2.23607:`);
console.log(`    Valid: ${validation2.valid}`);
console.log(`    Reason: ${validation2.reason}`);
console.log();

console.log('=== Test Complete ===');
