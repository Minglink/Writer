import { builtinEnvironments, type Environment } from "vitest/runtime";

export default {
  ...builtinEnvironments.node,
  name: "e2e-client",
  viteEnvironment: "client"
} satisfies Environment;
