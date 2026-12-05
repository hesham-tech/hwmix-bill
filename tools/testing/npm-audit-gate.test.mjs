import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtemp, mkdir, writeFile, realpath, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join, dirname, basename } from 'node:path';
import { evaluateAudit, sourceHash } from '../security/npm-audit-gate.mjs';

async function fixture(t) {
  const root = await realpath(await mkdtemp(join(tmpdir(), 'hwnix-audit-policy-')));
  t.after(async () => {
    assert.equal(dirname(await realpath(root)), await realpath(tmpdir()));
    assert.ok(basename(root).startsWith('hwnix-audit-policy-'));
    await rm(root, { recursive: true, force: true });
  });
  await mkdir(join(root, 'src'));
  await mkdir(join(root, 'node_modules/vendor'), { recursive: true });
  const source = 'export const load = () => import("@imgly/background-removal");\n';
  await writeFile(join(root, 'src/client.js'), source);
  await writeFile(join(root, 'node_modules/vendor/index.mjs'), 'reviewed fixture bundle\n');
  const lock = { packages: {
    'node_modules/zod': { version: '3.25.76' },
    'node_modules/@imgly/background-removal': { version: '1.7.0', dependencies: { zod: '^3.23.8' } },
  } };
  const policy = { version: 1, exception: {
    advisory: 'GHSA-mrhx-c7xc-m3w5', expires: '2027-01-04', packages: ['zod', '@imgly/background-removal'],
    versions: { 'node_modules/zod': '3.25.76', 'node_modules/@imgly/background-removal': '1.7.0' },
    consumer: 'src/client.js', zodParents: ['node_modules/@imgly/background-removal'],
    hashes: { 'src/client.js': sourceHash(source), 'node_modules/vendor/index.mjs': sourceHash('reviewed fixture bundle\n') },
  } };
  const report = { metadata: { vulnerabilities: { high: 2, critical: 0, moderate: 0 } }, vulnerabilities: {
    zod: { severity: 'high', nodes: ['node_modules/zod'], via: [
      { name: 'zod', severity: 'high', url: 'https://github.com/advisories/GHSA-mrhx-c7xc-m3w5' },
    ] },
    '@imgly/background-removal': { severity: 'high', nodes: ['node_modules/@imgly/background-removal'], via: ['zod'] },
  } };
  await writeFile(join(root, 'package-lock.json'), JSON.stringify(lock));
  return { root, lock, report, policy, now: new Date('2026-12-05T12:00:00Z') };
}

test('only the reviewed advisory and inherited parent are covered, without erasing registry counts', async t => {
  const f = await fixture(t), result = evaluateAudit(f.report, f);
  assert.equal(result.summary.high, 2);
  assert.deepEqual(result.accepted.sort(), ['@imgly/background-removal', 'zod']);
  assert.deepEqual(result.blocked, []);
});

test('an additional high advisory on the same dependency blocks both package entries', async t => {
  const f = await fixture(t);
  f.report.vulnerabilities.zod.via.push({ name: 'zod', severity: 'high', url: 'https://github.com/advisories/GHSA-new1-new2-new3' });
  assert.equal(evaluateAudit(f.report, f).blocked.length, 2);
});

test('a critical severity is never covered by the high-only decision', async t => {
  const f = await fixture(t);
  for (const entry of Object.values(f.report.vulnerabilities)) entry.severity = 'critical';
  f.report.metadata.vulnerabilities = { high: 0, critical: 2 };
  assert.equal(evaluateAudit(f.report, f).blocked.length, 2);
});

test('another high package inheriting the same advisory is blocked', async t => {
  const f = await fixture(t);
  f.report.vulnerabilities.newPackage = { severity: 'high', nodes: ['node_modules/new-package'], via: ['zod'] };
  f.report.metadata.vulnerabilities.high = 3;
  assert.deepEqual(evaluateAudit(f.report, f).blocked, ['newPackage']);
});

test('expired decisions and changed reviewed code fail closed', async t => {
  const f = await fixture(t);
  assert.throws(() => evaluateAudit(f.report, { ...f, now: new Date('2027-01-05T00:00:00Z') }), /expired/);
  await writeFile(join(f.root, 'src/client.js'), 'changed source');
  assert.throws(() => evaluateAudit(f.report, f), /Reviewed source changed/);
});

test('a new dependency consumer or dependency version requires review', async t => {
  const f = await fixture(t);
  f.lock.packages['node_modules/zod'].version = '4.6.7';
  await writeFile(join(f.root, 'package-lock.json'), JSON.stringify(f.lock));
  assert.throws(() => evaluateAudit(f.report, f), /version changed/);
  f.lock.packages['node_modules/zod'].version = '3.25.76';
  f.lock.packages['node_modules/other'] = { dependencies: { zod: '*' } };
  await writeFile(join(f.root, 'package-lock.json'), JSON.stringify(f.lock));
  assert.throws(() => evaluateAudit(f.report, f), /New Zod dependency consumer/);
});

test('new source imports and direct Zod use invalidate the reviewed surface', async t => {
  const f = await fixture(t);
  await writeFile(join(f.root, 'src/another.js'), 'import {z} from "zod";');
  assert.throws(() => evaluateAudit(f.report, f), /New application Zod import/);
  await writeFile(join(f.root, 'src/another.js'), 'import("@imgly/background-removal");');
  assert.throws(() => evaluateAudit(f.report, f), /import surface changed/);
});

test('registry errors, malformed counts and cyclic dependency graphs fail closed', async t => {
  const f = await fixture(t);
  assert.throws(() => evaluateAudit({ error: { code: 'NETWORK' } }, f), /Incomplete/);
  assert.throws(() => evaluateAudit({ ...f.report, metadata: { vulnerabilities: { high: 0, critical: 0 } } }, f), /Inconsistent/);
  f.report.vulnerabilities.zod.via = ['@imgly/background-removal'];
  assert.throws(() => evaluateAudit(f.report, f), /Invalid advisory/);
});
