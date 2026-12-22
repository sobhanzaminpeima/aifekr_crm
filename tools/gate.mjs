// Stage gate: runs the real checks and records the result in STATE.json.
// Usage, from the repository root: node tools/gate.mjs 05 [--quick]
import { spawnSync } from 'node:child_process';
import { readFileSync, writeFileSync, existsSync, mkdirSync } from 'node:fs';

const ORDER = ['00','01','01b','02','03','04','05','06','07','08','09','10','10b','11','12','13','14','15','16','17'];
const DIR = 'docs', STATE = `${DIR}/STATE.json`;
const stage = process.argv[2], quick = process.argv.includes('--quick');
const at = ORDER.indexOf(stage);
if (at < 0) { console.error(`Unknown stage. Use one of: ${ORDER.join(' ')}`); process.exit(2); }
if (!existsSync(STATE)) { console.error(`${STATE} is missing. Run the preflight first.`); process.exit(2); }

const state = JSON.parse(readFileSync(STATE, 'utf8'));
const problems = [], notes = [];
const git = (...args) => {
  const r = spawnSync('git', args, { encoding: 'utf8', maxBuffer: 1 << 28 });
  if (r.status !== 0) { problems.push(`git ${args[0]} failed: ${(r.stderr || '').trim().slice(0, 200)}`); return ''; }
  return r.stdout;
};

const branch = git('rev-parse', '--abbrev-ref', 'HEAD').trim();
if (branch !== 'develop') problems.push(`Wrong branch: ${branch}`);
if (git('status', '--porcelain').trim()) problems.push('There is uncommitted work.');
for (const s of ORDER.slice(0, at)) if (state.stages?.[s]?.status !== 'passed') problems.push(`Earlier stage ${s} has not passed.`);
if (git('ls-files', '--', STATE).trim()) problems.push(`${STATE} must not be tracked by Git.`);
if (/^aifekr$|^ai-platform$/i.test(JSON.parse(existsSync('package.json') ? readFileSync('package.json', 'utf8') : '{}').name || '')) problems.push('This is the AIFekr project. The CRM needs its own folder.');
const env = git('ls-files').split('\n').filter((f) => /(^|\/)\.env(\.|$)/.test(f) && !/example|sample|template/i.test(f));
if (env.length) problems.push(`Environment files are tracked: ${env.join(', ')}`);

const TEST = /\.(test|spec)\.[cm]?[jt]sx?$/;
if (!state.base) problems.push('STATE.json has no base commit.');
else {
  const gone = git('diff', '--name-status', '--find-renames', state.base, 'HEAD').split('\n')
    .filter((l) => l.startsWith('D')).map((l) => l.split('\t')[1]).filter((f) => TEST.test(f));
  const allowed = new Set((state.approvedTestRemovals || []).map((x) => x.file));
  const bad = gone.filter((f) => !allowed.has(f));
  if (bad.length) problems.push(`Tests were deleted: ${bad.join(', ')}`);
  let file = '';
  for (const line of git('diff', '-U0', state.base, 'HEAD').split('\n')) {
    if (line.startsWith('+++ ')) file = line.slice(6);
    else if (TEST.test(file) && line.startsWith('+') && /\b(it|test|describe)\.(skip|only|todo|fixme)\b|\b(xit|xdescribe)\(/.test(line))
      problems.push(`Skipped or isolated test in ${file}: ${line.slice(1).trim().slice(0, 100)}`);
  }
}

const runs = [];
if (at >= 1 && !quick) {
  const scripts = JSON.parse(readFileSync('package.json', 'utf8')).scripts || {};
  mkdirSync(`${DIR}/logs`, { recursive: true });
  for (const name of ['verify', 'e2e']) {
    if (!scripts[name]) { problems.push(`package.json has no "${name}" script.`); continue; }
    const t0 = Date.now();
    const r = spawnSync(`npm run ${name}`, { shell: true, encoding: 'utf8', maxBuffer: 1 << 28 });
    const log = `${DIR}/logs/${stage}-${name}.log`;
    writeFileSync(log, `${r.stdout || ''}\n${r.stderr || ''}`);
    runs.push({ name, exit: r.status, seconds: Math.round((Date.now() - t0) / 1000), log });
    if (r.status !== 0) problems.push(`npm run ${name} failed. See ${log}`);
  }
}
if (quick) notes.push('Quick check only: this does not count as a pass.');

const ok = problems.length === 0;
state.stages ??= {};
state.stages[stage] = { ...state.stages[stage],
  gate: { ok: ok && !quick, quick, commit: git('rev-parse', 'HEAD').trim(), at: new Date().toISOString(), runs, problems } };
writeFileSync(STATE, JSON.stringify(state, null, 2) + '\n');
console.log(ok ? (quick ? 'QUICK CHECK OK' : `GATE PASSED for stage ${stage}`) : `GATE FAILED for stage ${stage}`);
for (const p of [...problems, ...notes]) console.log(`- ${p}`);
process.exit(ok ? 0 : 1);
