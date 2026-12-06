import { describe, expect, it } from "vitest";
import { Type } from "@earendil-works/pi-ai";
import type { AgentTool } from "@earendil-works/pi-agent-core";
import { withHarnessTools } from "./tools";

function echoTool(seen: unknown[]): AgentTool {
  return {
    name: "echo",
    label: "Echo",
    description: "Echo the text back.",
    parameters: Type.Object({ text: Type.String() }),
    execute: async (callId, params, _signal, onUpdate) => {
      seen.push({ callId, params });
      await onUpdate?.({
        content: [{ type: "text", text: "partial" }],
        details: { step: 1 }
      } as never);
      return {
        content: [
          { type: "text", text: `echo:${(params as { text: string }).text}` }
        ],
        details: { kind: "echo", callId }
      };
    }
  } as AgentTool;
}

describe("harness tool pipeline", () => {
  it("executes a domain tool and keeps its content and details", async () => {
    const seen: unknown[] = [];
    const updates: unknown[] = [];
    const harness = await withHarnessTools([echoTool(seen)]);
    try {
      const result = await harness.tools[0]!.execute(
        "call-1",
        { text: "hi" },
        undefined,
        (partial) => updates.push(partial)
      );

      expect(seen).toEqual([{ callId: "call-1", params: { text: "hi" } }]);
      expect(result.content).toEqual([{ type: "text", text: "echo:hi" }]);
      expect(result.details).toEqual({ kind: "echo", callId: "call-1" });
      expect(updates).toEqual([
        { content: [{ type: "text", text: "partial" }], details: { step: 1 } }
      ]);
    } finally {
      await harness.dispose();
    }
  });

  it("turns a failing tool body into a thrown error", async () => {
    const harness = await withHarnessTools([
      {
        name: "boom",
        label: "Boom",
        description: "Fail.",
        parameters: Type.Object({}),
        execute: async () => {
          throw new Error("坏了");
        }
      } as AgentTool
    ]);
    try {
      await expect(
        harness.tools[0]!.execute("call-2", {}, undefined)
      ).rejects.toThrow("坏了");
    } finally {
      await harness.dispose();
    }
  });

  it("strips null on non-nullable optional fields while preserving explicit nullable unions", async () => {
    const seen: unknown[] = [];
    const harness = await withHarnessTools([
      {
        name: "edit",
        label: "Edit",
        description: "Edit object.",
        parameters: Type.Object(
          {
            id: Type.String({ minLength: 1 }),
            document: Type.Optional(
              Type.Unsafe<string>({
                type: "string",
                enum: ["body", "state"]
              })
            ),
            content: Type.Optional(Type.String()),
            summary: Type.Optional(Type.String({ maxLength: 1000 })),
            replacements: Type.Optional(
              Type.Array(
                Type.Object(
                  {
                    original_text: Type.String(),
                    new_text: Type.String()
                  },
                  { additionalProperties: false }
                ),
                { minItems: 1 }
              )
            ),
            meta: Type.Optional(
              Type.Object(
                {
                  title: Type.Optional(Type.String({ minLength: 1 })),
                  primary_arc_id: Type.Optional(
                    Type.Union([Type.String({ minLength: 1 }), Type.Null()])
                  )
                },
                { additionalProperties: false, minProperties: 1 }
              )
            )
          },
          { additionalProperties: false }
        ),
        execute: async (_callId, params) => {
          seen.push(params);
          return {
            content: [{ type: "text", text: "ok" }],
            details: {}
          };
        }
      } as AgentTool
    ]);

    try {
      const tool = harness.tools[0]!;
      const prepped = tool.prepareArguments!({
        id: "sec_01",
        content: "正式正文",
        summary: null,
        replacements: [],
        meta: { title: null }
      });
      expect(prepped).toEqual({
        id: "sec_01",
        content: "正式正文"
      });
      await tool.execute("call-3", prepped, undefined);

      const preppedNullable = tool.prepareArguments!(
        JSON.stringify({
          id: "ch_01",
          summary: null,
          meta: JSON.stringify({ title: null, primary_arc_id: null })
        })
      );
      expect(preppedNullable).toEqual({
        id: "ch_01",
        meta: { primary_arc_id: null }
      });
      await tool.execute("call-4", preppedNullable, undefined);

      expect(seen).toEqual([
        { id: "sec_01", content: "正式正文" },
        { id: "ch_01", meta: { primary_arc_id: null } }
      ]);

      const preppedAlias = tool.prepareArguments!({
        id: "sec_01",
        replacements: [
          {
            old_text: "旧句",
            replace_text: "新句"
          }
        ]
      });
      expect(preppedAlias).toEqual({
        id: "sec_01",
        replacements: [{ original_text: "旧句", new_text: "新句" }]
      });

      const preppedNestedEnum = tool.prepareArguments!({
        id: "sec_01",
        document: { body: "被误嵌的回显" },
        replacements: [{ original_text: "旧句", new_text: "新句" }]
      });
      expect(preppedNestedEnum).toEqual({
        id: "sec_01",
        document: "body",
        replacements: [{ original_text: "旧句", new_text: "新句" }]
      });
    } finally {
      await harness.dispose();
    }
  });
});
