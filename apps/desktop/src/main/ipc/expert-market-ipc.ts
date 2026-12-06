import { ipcMain, type BrowserWindow } from "electron";
import {
  EXPERT_MARKET_IPC_CHANNEL,
  ExpertMarketIpcRequestSchema
} from "@writer/contracts";
import type { ExpertMarketService } from "../expert-market/expert-market-service";

export function registerExpertMarketIpc(options: {
  getMainWindow: () => BrowserWindow | undefined;
  getExpertMarketService: () => ExpertMarketService | undefined;
}): void {
  ipcMain.handle(
    EXPERT_MARKET_IPC_CHANNEL,
    async (event, rawRequest: unknown): Promise<unknown> => {
      const mainWindow = options.getMainWindow();
      if (
        !mainWindow ||
        mainWindow.isDestroyed() ||
        event.sender !== mainWindow.webContents
      ) {
        throw new Error("专家市场 IPC 请求来源无效。");
      }
      const service = options.getExpertMarketService();
      if (!service) {
        throw new Error("专家市场服务尚未初始化。");
      }
      const request = ExpertMarketIpcRequestSchema.parse(rawRequest);
      switch (request.operation) {
        case "snapshot":
          return service.snapshot(request.filter);
        case "list":
          return service.list(request.filter);
        case "detail":
          return service.detail(request.idOrSlug);
        case "inspectKey":
          return service.inspectKey(request.keyCode);
        case "addKey":
          return service.addKey(request.input);
        case "removeKey":
          return service.removeKey(request.licenseId);
        case "setActiveExpert":
          return service.setActiveExpert(request.expertId);
        case "mountToTeam":
          return service.mountToTeam(request.input);
        case "captcha":
          return service.captcha();
        case "login":
          return service.login(request.input);
        case "register":
          return service.register(request.input);
        case "logout":
          return service.logout();
        case "syncAccount":
          return service.syncAccount();
        case "toggleFavorite":
          return service.toggleFavorite(request.input);
      }
    }
  );
}
