import { ipcRenderer } from "electron";
import * as C from "@writer/contracts";

const invokeExpertMarket = (
  request: C.ExpertMarketIpcRequest
): Promise<unknown> =>
  ipcRenderer.invoke(
    C.EXPERT_MARKET_IPC_CHANNEL,
    C.ExpertMarketIpcRequestSchema.parse(request)
  );

export const expertMarket: C.WriterApi["expertMarket"] = {
  async snapshot(filter = {}) {
    return C.ExpertMarketSnapshotSchema.parse(
      await invokeExpertMarket({
        operation: "snapshot",
        filter: C.ExpertMarketListFilterSchema.parse(filter)
      })
    );
  },
  async list(filter = {}) {
    return C.ExpertMarketListResultSchema.parse(
      await invokeExpertMarket({
        operation: "list",
        filter: C.ExpertMarketListFilterSchema.parse(filter)
      })
    );
  },
  async detail(idOrSlug) {
    return C.ExpertMarketDetailSchema.parse(
      await invokeExpertMarket({
        operation: "detail",
        idOrSlug
      })
    );
  },
  async inspectKey(keyCode) {
    return C.ExpertMarketInspectResultSchema.parse(
      await invokeExpertMarket({
        operation: "inspectKey",
        keyCode
      })
    );
  },
  async addKey(input) {
    return C.ExpertMarketSnapshotSchema.parse(
      await invokeExpertMarket({
        operation: "addKey",
        input: C.ExpertMarketAddKeyInputSchema.parse(input)
      })
    );
  },
  async removeKey(licenseId) {
    return C.ExpertMarketSnapshotSchema.parse(
      await invokeExpertMarket({
        operation: "removeKey",
        licenseId
      })
    );
  },
  async setActiveExpert(expertId) {
    return C.ExpertMarketSnapshotSchema.parse(
      await invokeExpertMarket({
        operation: "setActiveExpert",
        expertId
      })
    );
  },
  async mountToTeam(input) {
    return C.ExpertMarketMountToTeamResultSchema.parse(
      await invokeExpertMarket({
        operation: "mountToTeam",
        input: C.ExpertMarketMountToTeamInputSchema.parse(input)
      })
    );
  },
  async captcha() {
    return C.ExpertMarketCaptchaSchema.parse(
      await invokeExpertMarket({ operation: "captcha" })
    );
  },
  async login(input) {
    return C.ExpertMarketAuthResultSchema.parse(
      await invokeExpertMarket({
        operation: "login",
        input: C.ExpertMarketLoginInputSchema.parse(input)
      })
    );
  },
  async register(input) {
    return C.ExpertMarketAuthResultSchema.parse(
      await invokeExpertMarket({
        operation: "register",
        input: C.ExpertMarketRegisterInputSchema.parse(input)
      })
    );
  },
  async logout() {
    return C.ExpertMarketSnapshotSchema.parse(
      await invokeExpertMarket({ operation: "logout" })
    );
  },
  async syncAccount() {
    return C.ExpertMarketSnapshotSchema.parse(
      await invokeExpertMarket({ operation: "syncAccount" })
    );
  },
  async toggleFavorite(input) {
    return C.ExpertMarketSnapshotSchema.parse(
      await invokeExpertMarket({
        operation: "toggleFavorite",
        input: C.ExpertMarketToggleFavoriteInputSchema.parse(input)
      })
    );
  }
};
