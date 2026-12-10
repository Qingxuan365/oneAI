// 安装前网络预检：并发探测官方安装源与 npm 镜像是否可达。
// 检查 HTTP 成功状态；不支持 HEAD 时回退 GET，并立即取消响应体。
import { net } from 'electron';
import type { CliInstallProbe, CliInstallProbeReport, KnownCliInfo } from '../shared/types';
import { hostOfUrl, npmMirrorUrlOf, officialProbeUrlOf } from '../shared/cliInstallSource';

const PROBE_TIMEOUT_MS = 6000;
/** 同一 CLI 的探测结果缓存 2 分钟，避免反复打开安装弹窗时刷请求 */
const PROBE_CACHE_TTL_MS = 2 * 60 * 1000;

const probeCache = new Map<string, { checkedAt: number; probe: CliInstallProbe }>();

type Reachability = { ok: boolean; error?: string };

async function probeReachable(url: string): Promise<Reachability> {
  try {
    const signal = AbortSignal.timeout(PROBE_TIMEOUT_MS);
    let response = await net.fetch(url, {
      method: 'HEAD', redirect: 'follow', signal,
      headers: { 'cache-control': 'no-cache' },
    });
    if (response.status === 405 || response.status === 501) {
      await response.body?.cancel();
      response = await net.fetch(url, {
        method: 'GET', redirect: 'follow', signal,
        headers: { 'cache-control': 'no-cache', Range: 'bytes=0-0' },
      });
    }
    await response.body?.cancel();
    return response.ok ? { ok: true } : { ok: false, error: `HTTP ${response.status}` };
  } catch (error) {
    return { ok: false, error: error instanceof Error ? error.message : String(error) };
  }
}

async function probeCli(cli: KnownCliInfo): Promise<CliInstallProbe> {
  const installer = cli.installer;
  const url = installer ? officialProbeUrlOf(installer) : null;
  if (!url) return { cliId: cli.id, url: '', host: '', official: true, mirror: null };

  const mirrorUrl = installer?.npmMirrorPackage ? npmMirrorUrlOf(installer.npmMirrorPackage) : null;
  const [official, mirror] = await Promise.all([
    probeReachable(url),
    mirrorUrl ? probeReachable(mirrorUrl) : Promise.resolve(null),
  ]);

  const probe: CliInstallProbe = {
    cliId: cli.id,
    url,
    host: hostOfUrl(url),
    official: official.ok,
    mirror: mirror ? mirror.ok : null,
    ...(official.error ? { error: official.error } : {}),
  };
  return probe;
}

/**
 * 预检所选 CLI 的下载源；单个 CLI 探测失败不影响其它项。
 * force 为 true 时忽略缓存（真正开始安装前用，保证用户刚开好的代理能被用上）。
 */
export async function probeCliInstallSources(
  clis: ReadonlyArray<Pick<KnownCliInfo, 'id' | 'installer'>>,
  options: { force?: boolean } = {},
): Promise<CliInstallProbeReport> {
  const checkedAt = Date.now();
  const probes = await Promise.all(clis.map(async (cli): Promise<CliInstallProbe> => {
    const cached = probeCache.get(cli.id);
    if (!options.force && cached && checkedAt - cached.checkedAt < PROBE_CACHE_TTL_MS) return cached.probe;
    const probe = await probeCli(cli as KnownCliInfo);
    probeCache.set(cli.id, { checkedAt, probe });
    return probe;
  }));
  return { checkedAt, probes };
}
