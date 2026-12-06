import { Context } from "@deepseek-ai/cordis";
import SystemPrompt from "@deepseek-ai/dsh-system-prompt";
import ToolsService, {
  type ToolDefinition,
  type ToolExecutionResult
} from "@deepseek-ai/dsh-tools";
import { apply as applyNativeExecutor } from "@deepseek-ai/dsh-tool-executor-native";
import type { AgentTool, AgentToolResult } from "@earendil-works/pi-agent-core";

type OnUpdate = (partial: AgentToolResult<unknown>) => void;

/** Update sink handed in by the loop for the call currently dispatching. */
const updates = new Map<string, OnUpdate | undefined>();

/**
 * Runs one run's tool calls through the harness tool pipeline: registration,
 * dispatch, ordered settlement and output projection are the harness's; the
 * tool bodies stay this app's domain tools.
 */
export interface HarnessTools {
  readonly tools: AgentTool[];
  dispose(): Promise<void>;
}

function isPlainRecord(value: unknown): value is Record<string, unknown> {
  return Boolean(value) && typeof value === "object" && !Array.isArray(value);
}

function schemaAllowsNull(schema: unknown): boolean {
  if (!isPlainRecord(schema)) return false;
  if (
    schema.type === "null" ||
    (Array.isArray(schema.type) && schema.type.includes("null")) ||
    schema.nullable === true ||
    schema.const === null ||
    (Array.isArray(schema.enum) && schema.enum.includes(null))
  ) {
    return true;
  }
  if (Array.isArray(schema.anyOf) && schema.anyOf.some(schemaAllowsNull)) {
    return true;
  }
  if (Array.isArray(schema.oneOf) && schema.oneOf.some(schemaAllowsNull)) {
    return true;
  }
  if (
    Array.isArray(schema.allOf) &&
    schema.allOf.length > 0 &&
    schema.allOf.every(schemaAllowsNull)
  ) {
    return true;
  }
  return false;
}

function coerceStructuredJsonString(
  schema: Record<string, unknown>,
  value: unknown
): unknown {
  if (typeof value !== "string") return value;
  const trimmed = value.trim();
  if (
    (schema.type === "object" || isPlainRecord(schema.properties)) &&
    trimmed.startsWith("{") &&
    trimmed.endsWith("}")
  ) {
    try {
      const parsed: unknown = JSON.parse(trimmed);
      if (isPlainRecord(parsed)) return parsed;
    } catch {
      return value;
    }
  }
  if (
    (schema.type === "array" || isPlainRecord(schema.items)) &&
    trimmed.startsWith("[") &&
    trimmed.endsWith("]")
  ) {
    try {
      const parsed: unknown = JSON.parse(trimmed);
      if (Array.isArray(parsed)) return parsed;
    } catch {
      return value;
    }
  }
  return value;
}

/**
 * Local and OpenAI-compatible models frequently serialize omitted optional
 * parameters as `null` (e.g. `summary: null`, `meta: null`) or stringify nested
 * objects/arrays. Strip `null` only on optional fields whose schema does not
 * accept `null`, preserving explicit nullable unions like `primary_arc_id: null`.
 */
export function sanitizeModelToolArguments(
  schema: unknown,
  rawValue: unknown
): unknown {
  if (!isPlainRecord(schema)) return rawValue;
  const value = coerceStructuredJsonString(schema, rawValue);
  if (Array.isArray(value)) {
    return isPlainRecord(schema.items)
      ? value.map((item) => sanitizeModelToolArguments(schema.items, item))
      : value;
  }
  if (!isPlainRecord(value)) return value;
  const properties = isPlainRecord(schema.properties)
    ? schema.properties
    : undefined;
  if (!properties) return value;

  const required = new Set(
    Array.isArray(schema.required)
      ? schema.required.filter((key): key is string => typeof key === "string")
      : []
  );
  const normalizedInput: Record<string, unknown> = { ...value };
  if ("original_text" in properties && !("old_text" in properties)) {
    for (const alias of ["old_text", "old_str", "oldText"] as const) {
      if (alias in normalizedInput) {
        if (
          normalizedInput.original_text === undefined ||
          normalizedInput.original_text === null
        ) {
          normalizedInput.original_text = normalizedInput[alias];
        }
        delete normalizedInput[alias];
      }
    }
  }
  if ("new_text" in properties && !("replace_text" in properties)) {
    for (const alias of ["replace_text", "new_str", "newText"] as const) {
      if (alias in normalizedInput) {
        if (
          normalizedInput.new_text === undefined ||
          normalizedInput.new_text === null
        ) {
          normalizedInput.new_text = normalizedInput[alias];
        }
        delete normalizedInput[alias];
      }
    }
  }
  const entries = Object.entries(normalizedInput);
  const output: Record<string, unknown> = {};
  for (const [key, childRaw] of entries) {
    const propSchema = properties[key];
    const isOptional = !required.has(key);
    if (!isPlainRecord(propSchema)) {
      if (childRaw === null && isOptional) continue;
      output[key] = childRaw;
      continue;
    }
    if (childRaw === null) {
      if (isOptional && !schemaAllowsNull(propSchema)) continue;
      output[key] = null;
      continue;
    }
    const enumValues = Array.isArray(propSchema.enum)
      ? propSchema.enum
      : undefined;
    if (
      isOptional &&
      childRaw === "" &&
      enumValues &&
      !enumValues.includes("")
    ) {
      continue;
    }
    let effectiveChildRaw: unknown = childRaw;
    if (
      typeof childRaw === "boolean" &&
      enumValues?.includes(String(childRaw))
    ) {
      effectiveChildRaw = String(childRaw);
    } else if (isPlainRecord(childRaw) && enumValues) {
      const childKeys = Object.keys(childRaw);
      if (childKeys.length === 1 && enumValues.includes(childKeys[0])) {
        const enumKey = childKeys[0]!;
        const nestedVal = childRaw[enumKey];
        if (
          typeof nestedVal === "string" &&
          "content" in properties &&
          normalizedInput.content === undefined &&
          normalizedInput.replacements === undefined &&
          normalizedInput.append === undefined &&
          normalizedInput.insert === undefined
        ) {
          output.content = nestedVal;
        }
        effectiveChildRaw = enumKey;
      }
    }
    const cleanedChild = sanitizeModelToolArguments(
      propSchema,
      effectiveChildRaw
    );
    if (isOptional) {
      if (
        isPlainRecord(cleanedChild) &&
        Object.keys(cleanedChild).length === 0
      ) {
        const minProps =
          typeof propSchema.minProperties === "number"
            ? propSchema.minProperties
            : 0;
        const hadNullOnlyKeys =
          isPlainRecord(childRaw) && Object.keys(childRaw).length > 0;
        if (minProps >= 1 || hadNullOnlyKeys) continue;
      }
      if (Array.isArray(cleanedChild) && cleanedChild.length === 0) {
        const minItems =
          typeof propSchema.minItems === "number" ? propSchema.minItems : 0;
        if (minItems >= 1 && entries.length > 1) continue;
      }
    }
    output[key] = cleanedChild;
  }
  return output;
}

export async function withHarnessTools(
  tools: readonly AgentTool[]
): Promise<HarnessTools> {
  const ctx = new Context();
  await ctx.plugin(SystemPrompt);
  await ctx.plugin(ToolsService);
  await ctx.plugin({
    name: "writer-native-tool-executor",
    inject: ["tools"],
    apply: applyNativeExecutor
  });

  for (const tool of tools) ctx.tools.register(defineHarnessTool(tool));

  const wrapped = tools.map((tool) => {
    const prepare = (rawArgs: unknown): unknown => {
      const preCleaned = sanitizeModelToolArguments(tool.parameters, rawArgs);
      if (!tool.prepareArguments) return preCleaned;
      const customPrepared = tool.prepareArguments(preCleaned);
      return customPrepared === preCleaned
        ? preCleaned
        : sanitizeModelToolArguments(tool.parameters, customPrepared);
    };
    return {
      ...tool,
      prepareArguments: prepare as NonNullable<AgentTool["prepareArguments"]>,
      execute: async (
        callId: string,
        params: unknown,
        signal?: AbortSignal,
        onUpdate?: OnUpdate
      ) => {
        const normalizedParams = sanitizeModelToolArguments(
          tool.parameters,
          params
        );
        updates.set(callId, onUpdate);
        try {
          const signalToUse = signal ?? new AbortController().signal;
          const batch = await ctx.tools.execute({
            calls: [
              {
                type: "tool-call" as const,
                id: callId as never,
                name: tool.name,
                arguments: JSON.stringify(normalizedParams ?? {})
              }
            ],
            signal: signalToUse
          });
          const result = batch.results[0]?.result;
          if (!result) throw new Error(`工具 ${tool.name} 没有返回结果。`);
          if (result.isError) throw new Error(result.error.message);
          return {
            content:
              result.content as unknown as AgentToolResult<unknown>["content"],
            details: (result.value as { details?: unknown } | undefined)
              ?.details
          };
        } finally {
          updates.delete(callId);
        }
      }
    };
  }) as AgentTool[];

  return {
    tools: wrapped,
    dispose: async () => {
      await ctx.fiber.dispose();
    }
  };
}

function defineHarnessTool(tool: AgentTool): ToolDefinition {
  return {
    name: tool.name,
    description: tool.description,
    parameters: tool.parameters as unknown as Record<string, unknown>,
    output: {
      schema: { type: "object", additionalProperties: true },
      render: (_args, value) => {
        const content = (value as { content?: unknown }).content;
        return Array.isArray(content) ? (content as never) : [];
      }
    },
    async execute(args, exec): Promise<unknown> {
      const result = await tool.execute(
        String(exec.callId),
        args,
        exec.signal,
        updates.get(String(exec.callId)) as never
      );
      return { content: result.content, details: result.details };
    }
  };
}

export type { ToolExecutionResult };
