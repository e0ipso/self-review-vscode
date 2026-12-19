import * as core from '@self-review/core';
import { pathOf } from './model';
export const commit = /^[a-f0-9]{7,40}$|^[a-f0-9]{64}$/i;
export function gitRef(query: string) {
  try {
    const { path, ref } = JSON.parse(query);
    if (
      typeof path === 'string' &&
      typeof ref === 'string' &&
      (ref === '~' || ref === '' || revision(ref))
    )
      return { path, ref: ref as string };
  } catch {
    /* Other providers can also own git URIs. */
  }
}
// Resolve names before passing anything to the diff loader. Keep Git options,
// paths and reflog expressions out of review sources.
function revision(ref: string) {
  return (
    !!ref &&
    !ref.startsWith('-') &&
    !ref.includes('..') &&
    !ref.includes(String.fromCharCode(0)) &&
    !/[\s:@]/u.test(ref)
  );
}
export function sourceFor(left: string, right: string | undefined, staged: boolean) {
  if (left === '~' && right === undefined) return staged ? 'index' : 'HEAD';
  if (left === '' && right === undefined) return 'index';
  if (left && left !== '~' && right !== '~') return left;
}

export async function resolveSource(root: string, base: string, right?: string) {
  async function pin(ref: string) {
    if (!revision(ref)) throw Error('Invalid Git revision');
    if (/^(?:[a-f0-9]{40}|[a-f0-9]{64})$/i.test(ref)) return ref;
    const result = await core.defaultGitRunner(
      'git',
      ['rev-parse', '--verify', '--end-of-options', ref + '^{commit}'],
      { cwd: root },
    );
    const sha = result.stdout.trim();
    if (result.exitCode || !commit.test(sha)) throw Error('Cannot resolve Git revision ' + ref);
    return sha;
  }
  if (right === undefined && (base === 'HEAD' || base === 'index')) return { base, right };
  if (right === '' && base === 'HEAD') return { base, right };
  const [left, target] = await Promise.all([pin(base), right ? pin(right) : right]);
  return { base: left, right: target };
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
  const args =
    right === ''
      ? base === 'HEAD'
        ? ['--cached']
        : ['--cached', base]
      : right
        ? [base, right]
        : base === 'index'
          ? []
          : [base];
  const result = await core.loadGitDiffWithUntracked(args, root, {
    signal,
    includeUntracked: right === undefined && extra.size > 0,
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
