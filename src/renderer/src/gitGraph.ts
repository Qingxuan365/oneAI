import type { GitBrowseResult } from '../../shared/types';

type Commit = NonNullable<GitBrowseResult['commits']>[number];

// Each lane ends at the next expected parent. Keep pending lanes across page boundaries.
export function gitGraph(commits: Commit[], initial: string[] = []) {
  let lanes = initial.slice();
  const rows = commits.map(commit => {
    const incoming = lanes;
    const found = incoming.indexOf(commit.hash);
    const node = found < 0 ? incoming.length : found;
    const next = incoming.filter(hash => hash !== commit.hash);
    let insert = node;
    for (const parent of commit.parents) {
      if (!next.includes(parent)) next.splice(insert++, 0, parent);
    }
    const through = incoming.flatMap((hash, from) =>
      hash === commit.hash ? [] : [{ from, to: next.indexOf(hash) }]);
    const parents = commit.parents.map(hash => next.indexOf(hash));
    lanes = next;
    return { commit, node, connected: found >= 0, through, parents, width: Math.max(incoming.length, next.length, node + 1) };
  });
  return { rows, lanes };
}
