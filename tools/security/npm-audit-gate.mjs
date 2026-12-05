import { readFileSync, readdirSync, realpathSync } from 'node:fs';
import { createHash } from 'node:crypto';
import { resolve, relative, isAbsolute, extname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { spawnSync } from 'node:child_process';

export function sourceHash(value) {
  return createHash('sha256').update(value.replaceAll('\r\n', '\n')).digest('hex');
}

function guardedPath(root, path) {
  const target = realpathSync(resolve(root, path));
  const part = relative(root, target);
  if (isAbsolute(part) || part === '..' || part.startsWith('../') || part.startsWith('..\\')) throw Error('Policy path escapes repository');
  return target;
}

function inspectDecision(root, decision, now) {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(decision.expires)) throw Error('Invalid decision expiry');
  const deadline = new Date(`${decision.expires}T23:59:59.999Z`);
  if (!Number.isFinite(deadline.valueOf()) || !deadline.toISOString().startsWith(decision.expires) || now > deadline) throw Error('Reachability decision expired');
  const lock = JSON.parse(readFileSync(join(root, 'package-lock.json'), 'utf8'));
  for (const [path, version] of Object.entries(decision.versions)) {
    if (lock.packages?.[path]?.version !== version) throw Error('Reviewed dependency version changed');
  }
  const parents = Object.entries(lock.packages).filter(([, pkg]) =>
    ['dependencies', 'optionalDependencies', 'peerDependencies'].some(key => Object.hasOwn(pkg[key] ?? {}, 'zod'))
  ).map(([path]) => path).sort();
  if (JSON.stringify(parents) !== JSON.stringify([...decision.zodParents].sort())) throw Error('New Zod dependency consumer');
  for (const [path, expected] of Object.entries(decision.hashes)) {
    if (!/^[a-f0-9]{64}$/.test(expected) || sourceHash(readFileSync(guardedPath(root, path), 'utf8')) !== expected) throw Error(`Reviewed source changed: ${path}`);
  }
  const consumers = [];
  const walk = path => {
    for (const item of readdirSync(path, { withFileTypes: true })) {
      const child = join(path, item.name);
      if (item.isSymbolicLink()) throw Error('Source symlink requires reachability review');
      if (item.isDirectory()) walk(child);
      else if (['.js', '.mjs', '.ts', '.tsx', '.jsx', '.vue'].includes(extname(child))) {
        const text = readFileSync(child, 'utf8');
        if (text.includes('@imgly/background-removal')) consumers.push(relative(root, child).replaceAll('\\', '/'));
        if (/(?:from\s*|import\s*(?:\(\s*)?|require\s*\(\s*)['"]zod(?:\/[^'"]*)?['"]/.test(text)) throw Error('New application Zod import');
      }
    }
  };
  walk(guardedPath(root, 'src'));
  if (JSON.stringify(consumers.sort()) !== JSON.stringify([decision.consumer])) throw Error('Background-removal import surface changed');
}

export function evaluateAudit(report, { root, policy, now = new Date() }) {
  const summary = report?.metadata?.vulnerabilities;
  if (report?.error || !summary || !report.vulnerabilities || policy?.version !== 1) throw Error('Incomplete audit/policy response');
  for (const level of ['high', 'critical']) {
    const count = Object.values(report.vulnerabilities).filter(v => v.severity === level).length;
    if (count !== summary[level]) throw Error('Inconsistent audit severity counts');
  }
  const leaves = (name, seen = new Set()) => {
    if (seen.has(name) || !report.vulnerabilities[name]) throw Error('Invalid advisory dependency graph');
    const visited = new Set([...seen, name]);
    return report.vulnerabilities[name].via.flatMap(v => typeof v === 'string' ? leaves(v, visited) : [v]);
  };
  const accepted = [], blocked = [];
  let checked = false;
  for (const [name, vulnerability] of Object.entries(report.vulnerabilities)) {
    if (!['high', 'critical'].includes(vulnerability.severity)) continue;
    const decision = policy.exception;
    const advisories = leaves(name);
    const covered = vulnerability.severity === 'high' && decision.packages.includes(name)
      && vulnerability.nodes.every(path => Object.hasOwn(decision.versions, path))
      && advisories.length > 0 && advisories.every(a => a.name === 'zod' && a.severity === 'high'
        && a.url === `https://github.com/advisories/${decision.advisory}`);
    if (!covered) { blocked.push(name); continue; }
    if (!checked) { inspectDecision(realpathSync(root), decision, now); checked = true; }
    accepted.push(name);
  }
  return { summary, accepted, blocked };
}

if (process.argv[1] && fileURLToPath(import.meta.url) === resolve(process.argv[1])) {
  try {
    const root = fileURLToPath(new URL('../../', import.meta.url));
    const policy = JSON.parse(readFileSync(join(root, 'tools/security/npm-audit-policy.json'), 'utf8'));
    const result = spawnSync(process.platform === 'win32' ? 'npm.cmd' : 'npm', ['audit', '--json'], {
      cwd: root, encoding: 'utf8', maxBuffer: 10 * 1024 * 1024, shell: process.platform === 'win32', windowsHide: true,
    });
    if (result.error || ![0, 1].includes(result.status)) throw Error('Registry audit command failed');
    const verdict = evaluateAudit(JSON.parse(result.stdout), { root, policy });
    console.log(JSON.stringify({ registryCounts: verdict.summary, scopedReachabilityDecision: verdict.accepted, blocked: verdict.blocked }));
    if (verdict.accepted.length) console.log(`Retained advisory ${policy.exception.advisory}; reviewed scope only, expires ${policy.exception.expires}. This is not a clean npm audit.`);
    process.exitCode = verdict.blocked.length ? 1 : 0;
  } catch (error) {
    console.error('Audit gate failed:', error.message);
    process.exitCode = 1;
  }
}
