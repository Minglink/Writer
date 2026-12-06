export async function loadDefaultImitationWritingMethod(): Promise<string> {
  const { DEFAULT_IMITATION_WRITING_METHOD } =
    await import("./imitation-writing-method");
  return DEFAULT_IMITATION_WRITING_METHOD;
}
