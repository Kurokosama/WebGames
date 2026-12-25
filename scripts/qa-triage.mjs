#!/usr/bin/env node
/**
 * qa-triage.mjs — merge one QA round's engine results + vision verdicts into a
 * single triage sheet for QACheck.md.
 *
 *   node scripts/qa-triage.mjs --round 1 [--dir .dsh/qa/r1]
 *
 * Reads:  <dir>/results.jsonl          (harness engine output)
 *         <dir>/vision-result-*.json   (vision subagent verdicts, if present)
 * Prints: markdown sections — engine anomalies, vision issues, cross-flags,
 *         soft-flag list (no-state-change pages needing visual confirmation),
 *         and counts. No writes; the lead copies what matters into QACheck.md.
 */
import { readFileSync, existsSync, readdirSync } from 'node:fs';
import { join } from 'node:path';

const args = process.argv.slice(2);
const arg = (name, dflt) => { const i = args.indexOf('--' + name); return i >= 0 && args[i + 1] ? args[i + 1] : dflt; };
const ROUND = arg('round', null);
if (!ROUND) { console.error('usage: node scripts/qa-triage.mjs --round N [--dir DIR]'); process.exit(2); }
const DIR = arg('dir', `.dsh/qa/r${ROUND}`);

const jsonl = join(DIR, 'results.jsonl');
if (!existsSync(jsonl)) { console.error('missing ' + jsonl); process.exit(1); }
const recs = readFileSync(jsonl, 'utf8').trim().split('\n').filter(Boolean).map(l => JSON.parse(l));

// vision verdicts: [{shot, verdict, severity, note}, ...] keyed by shot basename
const vision = new Map();
for (const f of readdirSync(DIR).filter(f => /^vision-result-.*\.json$/.test(f))) {
  try {
    const arr = JSON.parse(readFileSync(join(DIR, f), 'utf8'));
    for (const v of (Array.isArray(arr) ? arr : [])) {
      if (v && v.shot) vision.set(String(v.shot).split('/').pop(), v);
    }
  } catch (e) { console.error('vision file unreadable: ' + f + ' — ' + e.message); }
}

const bySlug = new Map(recs.map(r => [r.slug, r]));
const engine = [];      // hard engine anomalies
const soft = [];        // no-state-change only
const visionIssues = [];
const cross = [];

for (const r of recs) {
  const hard = (r.anomalies || []).filter(a => a !== 'no-state-change');
  const hasSoft = (r.anomalies || []).includes('no-state-change');
  if (hard.length || r.fatal) engine.push({ slug: r.slug, anomalies: r.anomalies || [], fatal: r.fatal || null, errors: (r.errors || []).map(e => e.type + ': ' + String(e.text).slice(0, 120)) });
  else if (hasSoft) soft.push(r.slug);
  const v = vision.get(r.slug + '.png');
  if (v && v.verdict && v.verdict !== 'ok') {
    visionIssues.push({ slug: r.slug, severity: v.severity || '?', note: v.note || '' });
    if (hard.length || r.fatal) cross.push(r.slug);
  }
}
// vision shots with no engine record (shouldn't happen)
for (const [shot, v] of vision) {
  const slug = shot.replace(/\.png$/, '');
  if (!bySlug.has(slug) && v.verdict && v.verdict !== 'ok') visionIssues.push({ slug: slug + ' (no engine record)', severity: v.severity || '?', note: v.note || '' });
}

const seen = new Set();
const uniq = arr => arr.filter(x => (seen.has(x) ? false : (seen.add(x), true)));

console.log(`# QA round ${ROUND} triage — ${DIR}`);
console.log(`pages processed: ${recs.length} · vision verdicts: ${vision.size}`);
console.log(`engine-flagged: ${uniq(engine.map(e => e.slug)).length} · vision-flagged: ${uniq(visionIssues.map(v => v.slug)).length} · cross-flags: ${cross.length}`);
console.log(`soft (no-state-change, needs visual confirm): ${soft.length}`);

console.log('\n## Engine anomalies (hard)');
if (!engine.length) console.log('(none)');
for (const e of engine) console.log(`- ${e.slug}: ${e.anomalies.join(', ')}${e.fatal ? ' | FATAL ' + e.fatal : ''}${e.errors.length ? ' | ' + e.errors.join(' | ') : ''}`);

console.log('\n## Vision issues');
if (!visionIssues.length) console.log('(none)');
for (const v of visionIssues) console.log(`- [${v.severity}] ${v.slug}: ${v.note}`);

console.log('\n## Cross-flags (engine + vision)');
if (!cross.length) console.log('(none)');
for (const c of cross) console.log('- ' + c);

console.log('\n## Soft flags (no-state-change)');
console.log(soft.length ? soft.map(s => '- ' + s).join('\n') : '(none)');

// dialogs / game-over sanity (informational)
const withDialogs = recs.filter(r => (r.dialogs || []).length).map(r => `${r.slug}(${r.dialogs.length})`);
const gameOvers = recs.filter(r => r.gameOverSeen).map(r => r.slug);
console.log(`\ninfo: pages with dialogs: ${withDialogs.length ? withDialogs.join(', ') : 'none'}`);
console.log(`info: game-over modals observed during play: ${gameOvers.length ? gameOvers.join(', ') : 'none'}`);