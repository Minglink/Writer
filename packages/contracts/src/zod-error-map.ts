import { z } from "zod";

let installed = false;

/**
 * Zod v4 marks its package `sideEffects: false`, so bundler tree-shaking drops
 * the default English error locale and surfaces raw `"Invalid input"`. Call
 * this from Renderer/Preload entrypoints to install a compact Chinese fallback.
 */
export function installZodErrorMap(): void {
  if (installed) return;
  installed = true;
  z.config({
    customError: (issue) => {
      switch (issue.code) {
        case "too_small":
          if (issue.origin === "number" || issue.origin === "int") {
            return `数值不能小于 ${String(issue.minimum)}。`;
          }
          if (issue.origin === "array" || issue.origin === "set") {
            return `至少需要 ${String(issue.minimum)} 项。`;
          }
          if (issue.minimum === 1) return "请填写必填内容。";
          return `内容长度不能少于 ${String(issue.minimum)} 个字符。`;
        case "too_big":
          if (issue.origin === "number" || issue.origin === "int") {
            return `数值不能大于 ${String(issue.maximum)}。`;
          }
          if (issue.origin === "array" || issue.origin === "set") {
            return `最多允许 ${String(issue.maximum)} 项。`;
          }
          return `内容长度不能超过 ${String(issue.maximum)} 个字符。`;
        case "invalid_type":
          return issue.input === undefined ||
            issue.input === null ||
            issue.input === "" ||
            Number.isNaN(issue.input)
            ? "请填写有效的参数值。"
            : "输入的数据类型不正确。";
        case "invalid_value":
          return "所选选项不在有效范围内。";
        case "invalid_format":
          return "输入内容格式不符合要求。";
        default:
          return "输入参数不符合要求，请检查后重试。";
      }
    }
  });
}
