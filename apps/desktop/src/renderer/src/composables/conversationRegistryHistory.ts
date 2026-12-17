import type { ConversationHistoryApi } from "@writer/contracts";
import { listConversationHistoryIndex } from "../utils/conversationHistoryIndex";
import type { UseAgentConversationOptions } from "./useAgentConversation";

type Management = NonNullable<UseAgentConversationOptions["historyManagement"]>;
type RecordLoader =
  typeof import("../utils/conversationHistoryRecordLoader").loadConversationHistoryRecord;

export function createConversationRegistryHistory(
  api: ConversationHistoryApi,
  key: string
) {
  // Management and full record hydration are loaded asynchronously so initial
  // shell startup parses only the lightweight index reader.
  let recordLoader: Promise<RecordLoader> | undefined;
  function getRecordLoader(): Promise<RecordLoader> {
    recordLoader ??= import("../utils/conversationHistoryRecordLoader")
      .then((module) => module.loadConversationHistoryRecord)
      .catch((error: unknown) => {
        recordLoader = undefined;
        throw error;
      });
    return recordLoader;
  }

  let management: Promise<Management> | undefined;
  function getManagement(): Promise<Management> {
    management ??= import("./conversationRegistryHistoryManagement")
      .then(({ createRegistryHistoryManagement }) =>
        createRegistryHistoryManagement(api, key)
      )
      .catch((error: unknown) => {
        management = undefined;
        throw error;
      });
    return management;
  }
  const hooks: Pick<
    UseAgentConversationOptions,
    "loadHistoryRecord" | "historyManagement"
  > = {
    loadHistoryRecord: async (sessionId) =>
      (await getRecordLoader())(api, key, sessionId),
    historyManagement: {
      delete: async (sessionId) => (await getManagement()).delete(sessionId),
      restore: async (sessionId) => (await getManagement()).restore(sessionId),
      listDeleted: async () => (await getManagement()).listDeleted()
    }
  };
  async function initialHistory(fallbackSessionId: string) {
    const index = await listConversationHistoryIndex(api, key);
    const activeSessionId = index.items.some(
      (item) => item.sessionId === index.activeSessionId
    )
      ? index.activeSessionId!
      : (index.items[0]?.sessionId ?? fallbackSessionId);
    const active = index.items.length
      ? await (
          await getRecordLoader()
        )(api, key, activeSessionId)
      : undefined;
    return { ...index, activeSessionId, ...(active ? { active } : {}) };
  }
  return { hooks, initialHistory };
}
