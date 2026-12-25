#!/usr/bin/env node
/*
 * qa-vision-tasks.mjs — split a round's shot set into N vision-reviewer task files.
 *
 * Reads <in>/results.jsonl (qa-harness output), then writes <out>/vision-task-<k>.json
 * for k = 1..N. Every page gets its render shot reviewed; pages the engine flagged
 * additionally get their post-play shot and the flag list as context. Unflagged pages
 * are distributed round-robin so each reviewer gets a balanced slice of the full site.
 *
 * Usage: node scripts/qa-vision-tasks.mjs --round 3 --in /tmp/qa-r3 --out .dsh/qa/r3 --workers 8
 */
import { readFileSync, writeFileSync, mkdirSync, existsSync } from 'node:fs';
import { join } from 'node:path';

const arg = (name, dflt) => {
  const i = process.argv.indexOf(name);
  return i >= 0 && process.argv[i + 1] ? process.argv[i + 1] : dflt;
};

const ROUND = arg('--round', '1');
const IN = arg('--in', `/tmp/qa-r${ROUND}`);
const SHOTS = arg('--shots', IN);
const OUT = arg('--out', `.dsh/qa/r${ROUND}`);
const N = Number(arg('--workers', '8'));

const lines = readFileSync(join(IN, 'results.jsonl'), 'utf8').split('\n').filter(Boolean);
const recs = lines.map((l) => JSON.parse(l));

const flagOf = (r) => {
  const f = [];
  if (r.anomalies && r.anomalies.length) f.push(...r.anomalies);
  if (r.errors && r.errors.length) f.push(`console:${r.errors.length}`);
  if (r.checks && r.checks.hOverflow) f.push('h-overflow');
  if (r.checks && r.checks.brokenImgs) f.push(`broken-img:${r.checks.brokenImgs}`);
  if (r.checks && r.checks.modalVisible) f.push('modal-visible');
  if (r.dialogs && r.dialogs.length) f.push(`dialogs:${r.dialogs.length}`);
  return f;
};

const flagged = [];
const clean = [];
for (const r of recs) (flagOf(r).length ? flagged : clean).push(r);

// balanced buckets: flagged pages first (they carry after-shots), then clean round-robin
const buckets = Array.from({ length: N }, () => []);
flagged.forEach((r, i) => buckets[i % N].push(r));
clean.forEach((r, i) => buckets[(flagged.length + i) % N].push(r));

mkdirSync(OUT, { recursive: true });
const summary = [];
buckets.forEach((b, k) => {
  const pages = b.map((r) => {
    const entry = {
      slug: r.slug,
      title: r.title || '',
      renderShot: join(SHOTS, `${r.slug}.png`),
      flags: flagOf(r),
    };
    if (existsSync(join(SHOTS, `${r.slug}-after.png`))) entry.afterShot = join(SHOTS, `${r.slug}-after.png`);
    return entry;
  });
  const doc = {
    round: Number(ROUND),
    reviewer: k + 1,
    instruction:
      'You are a visual QA reviewer for a kids game site. For EVERY page in "pages": open its renderShot image (read_image) and judge the DESKTOP UI render: layout breaks (overlap, clipping, horizontal overflow, content under sticky header), blank/missing canvas or board, illegible or low-contrast text, missing glyphs/tofu, controls unreachable or mis-sized, modals stuck or invisible, anything visually wrong. If afterShot exists, also verify the page entered a real play/state after the engine interaction (state changed vs renderShot); a pixel-identical afterShot on an interactive page is a frozen-state defect. Ignore purely cosmetic taste. Report ONLY defects you can see in the image, with the slug, a severity (P0 blocked/unusable, P1 clearly broken or unreadable, P2 noticeable, P3 nit), a one-sentence what, and the evidence path. Write your findings as JSON { "reviewer": N, "ok": <count>, "issues": [ { "slug", "severity", "what", "evidence" } ] } to ' + join(OUT, `vision-result-${k + 1}.json`) + '. Pages with no defect: count them in ok. Do not modify any game file. Your reviewer number is ' + (k + 1) + '.',
    pages,
  };
  const p = join(OUT, `vision-task-${k + 1}.json`);
  writeFileSync(p, JSON.stringify(doc, null, 2));
  summary.push(`task-${k + 1}: ${pages.length} pages (${pages.filter((x) => x.afterShot).length} with after-shot)`);
});
console.log(`round ${ROUND}: ${recs.length} pages → ${N} tasks; flagged=${flagged.length} clean=${clean.length}`);
console.log(summary.join('\n'));