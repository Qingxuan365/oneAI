// 安装 CLI 前需要先装好的运行环境（Git for Windows、Node.js）：主进程据此把缺少的依赖排在安装队列最前面，
// 安装窗口据此提示「会先自动安装」。纯函数，不依赖 Electron / Node。
import type { CliEnvironmentInfo, CliInstallerMeta } from './types';

export type CliPrerequisiteId = 'git' | 'node';

export interface CliPrerequisitePlan {
  id: CliPrerequisiteId;
  /** 需要这个依赖的 CLI 名称 */
  neededBy: string[];
  /** 已安装但版本过低时是 true（只针对 Node.js） */
  outdated: boolean;
  /** 所选 CLI 要求的最低 Node.js 版本里最高的那个 */
  minVersion?: string;
}

/** 通过 Windows 自带的 winget 安装，包名已在 winget 官方源核实 */
export const CLI_PREREQUISITES: Record<CliPrerequisiteId, { name: string; wingetId: string; command: string }> = {
  git: {
    name: 'Git',
    wingetId: 'Git.Git',
    command: 'winget install --id Git.Git -e --source winget --silent --accept-package-agreements --accept-source-agreements',
  },
  node: {
    name: 'Node.js',
    wingetId: 'OpenJS.NodeJS.LTS',
    command: 'winget install --id OpenJS.NodeJS.LTS -e --source winget --silent --accept-package-agreements --accept-source-agreements',
  },
};

function parseVersion(version: string | undefined): [number, number, number] | null {
  const match = /^v?(\d+)\.(\d+)\.(\d+)/i.exec((version ?? '').trim());
  return match ? [Number(match[1]), Number(match[2]), Number(match[3])] : null;
}

function compare(a: [number, number, number], b: [number, number, number]): number {
  for (let i = 0; i < 3; i++) if (a[i] !== b[i]) return a[i] - b[i];
  return 0;
}

/**
 * 根据要安装的 CLI 与本机环境，算出需要先安装的依赖（按 Git、Node.js 的顺序）。
 * 只在 Windows 上自动安装；Node.js 未安装或低于所选 CLI 要求的最低版本时都会列出。
 */
export function planCliPrerequisites(
  clis: ReadonlyArray<{ name: string; installer?: Pick<CliInstallerMeta, 'requiresGit' | 'requiresNode' | 'minNodeVersion'> }>,
  env: Pick<CliEnvironmentInfo, 'hasGit' | 'hasNode' | 'nodeVersion' | 'platform'> | null,
): CliPrerequisitePlan[] {
  if (!env || env.platform !== 'win32') return [];
  const plan: CliPrerequisitePlan[] = [];

  const needGit = clis.filter((cli) => cli.installer?.requiresGit);
  if (needGit.length > 0 && !env.hasGit) {
    plan.push({ id: 'git', neededBy: needGit.map((cli) => cli.name), outdated: false });
  }

  const needNode = clis.filter((cli) => cli.installer?.requiresNode);
  if (needNode.length > 0) {
    const minimums = needNode.map((cli) => parseVersion(cli.installer?.minNodeVersion)).filter((v): v is [number, number, number] => v !== null);
    const highest = minimums.sort(compare).at(-1);
    const minVersion = highest ? highest.join('.') : undefined;
    const current = parseVersion(env.nodeVersion);
    if (!env.hasNode) {
      plan.push({ id: 'node', neededBy: needNode.map((cli) => cli.name), outdated: false, ...(minVersion ? { minVersion } : {}) });
    } else if (current) {
      // 已安装 Node.js：只列出版本不够的 CLI
      const tooOld = needNode.filter((cli) => {
        const min = parseVersion(cli.installer?.minNodeVersion);
        return min !== null && compare(current, min) < 0;
      });
      if (tooOld.length > 0) {
        const tooOldMin = tooOld.map((cli) => parseVersion(cli.installer?.minNodeVersion)!).sort(compare).at(-1)!.join('.');
        plan.push({ id: 'node', neededBy: tooOld.map((cli) => cli.name), outdated: true, minVersion: tooOldMin });
      }
    }
  }
  return plan;
}
