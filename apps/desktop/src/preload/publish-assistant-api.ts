import { ipcRenderer } from "electron";
import {
  PUBLISH_ASSISTANT_IPC_CHANNEL,
  PublishAssistantIpcResultSchema,
  PublishAssistantRequestEnvelopeSchema,
  PublishRequestSchema,
  createEnvelope,
  type PublishRequest,
  type PublishResponse
} from "@writer/contracts";
import { browserId } from "./invoke";

export const publishAssistant = {
  async request(input: PublishRequest): Promise<PublishResponse> {
    const parsed = PublishRequestSchema.parse(input);
    const id = browserId("cmd_publish_assistant");
    const envelope = PublishAssistantRequestEnvelopeSchema.parse(
      createEnvelope("publishAssistant.request", parsed, {
        id,
        correlationId: id
      })
    );
    const result = PublishAssistantIpcResultSchema.parse(
      await ipcRenderer.invoke(PUBLISH_ASSISTANT_IPC_CHANNEL, envelope)
    );
    if (!result.ok) {
      throw new Error(result.error.message);
    }
    return result.data;
  }
};
