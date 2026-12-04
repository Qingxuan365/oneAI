import { ipcMain } from 'electron';
import { quotaService } from './quota-service';

/** 额度 IPC：读取、刷新，以及渲染进程同步过来的多账号列表（额度服务按各账号的配置目录单独读取） */
export function setupQuota(): void {
  ipcMain.handle('quota:get', async (_event, cliId?: string) => quotaService.getQuota(cliId));
  ipcMain.handle('quota:get-all', async () => quotaService.getAllQuotas());
  ipcMain.handle('quota:refresh', async (_event, cliId?: string) => quotaService.refreshQuota(cliId));
  ipcMain.handle('quota:set-accounts', async (_event, accounts: Array<{ key: string; cliId: string; configDir: string }>) => {
    quotaService.setAccounts(Array.isArray(accounts) ? accounts : []);
  });
}
