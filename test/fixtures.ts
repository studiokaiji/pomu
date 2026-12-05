// Log lines shaped like Claude Code 2.1's, trimmed to the fields pomu reads plus a few it must ignore.

const T0 = Date.parse("2026-12-05T10:00:00.000Z")

export function at(seconds: number): string {
  return new Date(T0 + seconds * 1000).toISOString()
}

export function ms(seconds: number): number {
  return T0 + seconds * 1000
}

export const line = {
  prompt: (s: number, text = "fix the tests", cwd = "/work/app") =>
    JSON.stringify({ parentUuid: null, isSidechain: false, type: "user", message: { role: "user", content: text }, timestamp: at(s), cwd }),
  meta: (s: number) =>
    JSON.stringify({ type: "user", isMeta: true, message: { role: "user", content: "<system-reminder>x</system-reminder>" }, timestamp: at(s) }),
  interrupt: (s: number) =>
    JSON.stringify({ type: "user", message: { role: "user", content: [{ type: "text", text: "[Request interrupted by user]" }] }, timestamp: at(s) }),
  thinking: (s: number) =>
    JSON.stringify({ type: "assistant", message: { role: "assistant", content: [{ type: "thinking", thinking: "" }], stop_reason: "tool_use" }, timestamp: at(s) }),
  toolUse: (s: number, id: string, name: string, input: Record<string, unknown> = {}) =>
    JSON.stringify({ type: "assistant", message: { role: "assistant", content: [{ type: "tool_use", id, name, input }], stop_reason: "tool_use" }, timestamp: at(s) }),
  toolResult: (s: number, id: string, isError = false) =>
    JSON.stringify({ type: "user", message: { role: "user", content: [{ type: "tool_result", tool_use_id: id, content: "ok", is_error: isError }] }, timestamp: at(s) }),
  text: (s: number, stop: "end_turn" | null = "end_turn") =>
    JSON.stringify({ type: "assistant", message: { role: "assistant", content: [{ type: "text", text: "Done." }], stop_reason: stop }, timestamp: at(s) }),
  stopHooks: (s: number) => JSON.stringify({ type: "system", subtype: "stop_hook_summary", timestamp: at(s) }),
  title: (title: string) => JSON.stringify({ type: "custom-title", customTitle: title, sessionId: "s" }),
  relocated: (cwd: string) => JSON.stringify({ type: "relocated", relocatedCwd: cwd, sessionId: "s" }),
  blob: () => JSON.stringify({ type: "api-request-blob", hash: "x", message: { role: "user", content: [{ type: "text", text: "huge" }] } }),
}
