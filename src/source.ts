import * as core from '@self-review/core';
import { pathOf } from './model';
export const commit = /^[a-f0-9]{7,40}$|^[a-f0-9]{64}$/i;
export function gitRef(query: string) {
  try {
    const { path, ref } = JSON.parse(query);
    if (
      typeof path === 'string' &&
      typeof ref === 'string' &&
      (['HEAD', '~', ''].includes(ref) || commit.test(ref))
    )
      return { path, ref: ref as string };
  } catch {
    /* Other providers can also own git URIs. */
  }
}
export function sourceFor(left: string, right: string | undefined, staged: boolean) {
  if (left === '~' && right === undefined) return staged ? 'index' : 'HEAD';
  if (left === 'HEAD' && (right === '' || right === undefined)) return 'HEAD';
  if (left === '' && right === undefined) return 'index';
  if (commit.test(left) && (!right || right === 'HEAD' || commit.test(right))) return left;
}
export async function widen(
  root: string,
  current: string | undefined,
  incoming: string,
  right?: string,
) {
  const run = (args: string[]) => core.defaultGitRunner('git', args, { cwd: root });
  const refuse = () => {
    throw Error(
      'Cannot combine ' +
        (current ?? 'working tree') +
        ' with ' +
        incoming +
        ' → ' +
        (right || 'working tree'),
    );
  };
  if (!['HEAD', 'index'].includes(incoming) && !commit.test(incoming)) return refuse();
  if (
    right &&
    right !== 'HEAD' &&
    (!commit.test(right) || !(await run(['rev-parse', 'HEAD'])).stdout.trim().startsWith(right))
  )
    return refuse();
  if (current === incoming) return current;
  if (!current && ['HEAD', 'index'].includes(incoming)) return incoming;
  const a = !current || current === 'index' ? 'HEAD' : current,
    b = incoming === 'index' ? 'HEAD' : incoming;
  if (a === b) return a;
  const ancestor = async (x: string, y: string) =>
    (await run(['merge-base', '--is-ancestor', x, y])).exitCode === 0;
  if (await ancestor(b, a)) return b;
  if (current && (await ancestor(a, b))) return a;
  return refuse();
}
export async function load(
  root: string,
  base: string,
  extra: Set<string>,
  signal?: AbortSignal,
  right?: string,
) {
  const loaded = core.loadConfigWithProvenance({ cwd: root }),
    { ignore, maxFiles, maxTotalLines } = loaded.config;
  const keep = core.createIgnoreFilter(ignore);
  const args = right === '' ? ['--cached'] : right ? [base, right] : base === 'index' ? [] : [base];
  const result = await core.loadGitDiffWithUntracked(args, root, {
    signal,
    includeUntracked: extra.size > 0,
    shouldKeep: (p) => extra.has(p) && keep(p),
    budgets: { maxDiffFiles: maxFiles, maxTotalLines },
  });
  const files = result.files.filter((f) => keep(pathOf(f)));
  const source = {
    type: 'git' as const,
    gitDiffArgs: core.formatGitDiffArgs(args),
    repository: result.repository,
  };
  return { loaded, files, source, identity: result.identity, diagnostics: result.diagnostics };
}
