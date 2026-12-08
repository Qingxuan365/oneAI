// 安装源选择：官方脚本不可达时改用 npm 镜像。纯函数，主进程与测试共用，不依赖 Electron / Node。
import type { CliInstallProbe, CliInstallerMeta } from './types';

/** 国内可达的 npm 镜像（阿里云 CDN），只在本机官方源探测失败时临时使用 */
export const NPM_MIRROR_REGISTRY = 'https://registry.npmmirror.com';

export interface InstallSourceChoice {
  source: 'official' | 'mirror';
  command: string;
  /** npm 镜像需要 Node.js：主进程据此把 Node.js 排在安装队列最前面 */
  requiresNode: boolean;
}

/** 官方安装源地址：优先取登记值，其次取安装命令里的第一个 https 地址 */
export function officialProbeUrlOf(
  installer: Pick<CliInstallerMeta, 'powershellCommand' | 'probeUrl'>,
): string | null {
  if (installer.probeUrl) return installer.probeUrl;
  const match = /https:\/\/[^\s'"|]+/.exec(installer.powershellCommand);
  return match ? match[0] : null;
}

/** 从地址取域名，用于提示「哪个域名连不上」 */
export function hostOfUrl(url: string): string {
  try {
    return new URL(url).host;
  } catch {
    return url;
  }
}

/** npm 包元数据地址：探测镜像是否收录了这个包 */
export function npmMirrorUrlOf(packageName: string): string {
  return `${NPM_MIRROR_REGISTRY}/${packageName.replace('/', '%2F')}/latest`;
}

/** 用 npm 镜像安装一条命令；只改本次命令的 registry，不动用户的 npm 配置 */
export function npmMirrorCommandOf(packageName: string): string {
  return `npm install -g ${packageName} --registry=${NPM_MIRROR_REGISTRY} --no-fund --no-audit`;
}

/**
 * 官方源可达、未登记镜像包、或镜像也不可达时都走官方脚本；
 * 只有「官方不可达 + 镜像可达 + 有镜像包名」才切换，避免在能成功的机器上多装 Node.js。
 */
export function chooseInstallSource(
  installer: Pick<CliInstallerMeta, 'powershellCommand' | 'probeUrl' | 'npmMirrorPackage' | 'requiresNode'>,
  probe: CliInstallProbe | undefined,
): InstallSourceChoice {
  const mirrorPackage = installer.npmMirrorPackage;
  const useMirror = Boolean(probe && !probe.official && probe.mirror === true && mirrorPackage);
  if (useMirror && mirrorPackage) {
    return { source: 'mirror', command: npmMirrorCommandOf(mirrorPackage), requiresNode: true };
  }
  return {
    source: 'official',
    command: installer.powershellCommand,
    requiresNode: Boolean(installer.requiresNode),
  };
}
