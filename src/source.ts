import * as core from '@self-review/core';
import type { ReviewGuide } from '@self-review/types';
import { realpath } from 'node:fs/promises';
import type { LocalGuideSource } from './guide';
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
/** A diff side: a Git ref ('' is the index), the working tree, or no file. */
export type Side =
  { path: string; ref: string } | { path: string; worktree: true } | { path: string; empty: true };
const zero = '0'.repeat(40);
const special: Record<string, (path: string) => Side> = {
  [zero]: (path) => ({ path, worktree: true }),
  [zero + ':']: (path) => ({ path, ref: '' }),
  [zero + '-']: (path) => ({ path, empty: true }),
};
// The authority format is internal to GitLens, so fail closed on any surprise.
// The path stays POSIX-style; callers convert it with Uri.file(path).fsPath.
export function gitlensRef(uri: { scheme: string; authority: string; path: string }): Side | undefined {
  if (uri.scheme !== 'gitlens' || !/^(?:[0-9a-f]{2})+$/i.test(uri.authority)) return;
  try {
    const { ref, uncPath, submoduleSha } = JSON.parse(
      new TextDecoder('utf-8', { fatal: true }).decode(Buffer.from(uri.authority, 'hex')),
    );
    if (typeof ref !== 'string' || submoduleSha !== undefined) return;
    if (uncPath !== undefined && typeof uncPath !== 'string') return;
    const path = (uncPath ?? '') + uri.path;
    if (Object.hasOwn(special, ref)) return special[ref](path);
    if (revision(ref)) return { path, ref };
  } catch {
    /* Not a GitLens authority we understand. */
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

/** Resolve a ref to the full object ID of its commit. */
export async function pin(root: string, ref: string) {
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
export async function resolveSource(root: string, base: string, right?: string) {
  if (right === undefined && (base === 'HEAD' || base === 'index')) return { base, right };
  if (right === '' && base === 'HEAD') return { base, right };
  const [left, target] = await Promise.all([pin(root, base), right ? pin(root, right) : right]);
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

const stagedFlag = (arg: string) => arg === '--staged' || arg === '--cached';

/** The review sides of a guide source. A right side of '' is the index; undefined is the working tree. */
function guideSides(source: LocalGuideSource): { base: string; right?: string } {
  if (source.kind === 'local-committed') return { base: source.baseSha, right: source.headSha };
  return { base: source.baseSha, right: source.diffArgs.some(stagedFlag) ? '' : undefined };
}

/**
 * The same comparison with one staged flag. `--staged` and `--cached` are synonyms,
 * and a recorded source with both is no longer a single comparison when restored.
 */
function oneStagedFlag(source: LocalGuideSource): LocalGuideSource {
  if (source.kind === 'local-committed') return source;
  const first = source.diffArgs.findIndex(stagedFlag);
  return { ...source, diffArgs: source.diffArgs.filter((arg, i) => i === first || !stagedFlag(arg)) };
}

export interface GuideRequest {
  path: string;
  guide: ReviewGuide;
  source: LocalGuideSource;
}

/**
 * Loads exactly the diff a guide pins through core, with the repository's
 * configuration and limits. Diagnostics include the fingerprint drift notice.
 */
export async function loadGuide(
  root: string,
  { path, guide, source }: GuideRequest,
  signal?: AbortSignal,
) {
  const loaded = core.loadConfigWithProvenance({ cwd: root }),
    { maxFiles, maxTotalLines } = loaded.config;
  const output = core.resolveOutputTarget(null, loaded, root).path;
  // The repository hint is untrusted. Search only the workspace repository.
  const result = await core.loadGuidedLocalReview(
    { guide, guidePath: path, source: { ...oneStagedFlag(source), repository: undefined } },
    loaded.config,
    root,
    () => {},
    {
      signal,
      budgets: { maxDiffFiles: maxFiles, maxTotalLines },
      fingerprintExclusions: [path, output],
    },
  );
  if ((await realpath(result.repository)) !== (await realpath(root)))
    throw Error(`Guide ${path} resolves to ${result.repository}, outside ${root}.`);
  const { files, source: diffSource, diagnostics = [] } = result.payload;
  return {
    loaded,
    files,
    source: diffSource,
    identity: result.identity,
    diagnostics,
    ...guideSides(source),
  };
}
