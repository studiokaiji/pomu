// The only module that knows the shape of Claude Code's session logs. The format is not a public
// contract and changes between versions, so everything here is defensive: a line that doesn't
// parse, or a record of a kind we don't know, yields no events instead of throwing.

import { toolDetail } from "./tools.ts"

export type LogEvent =
  /** A person (or a queued message) started a turn: the agent starts working. */
  | { kind: "prompt"; at: number }
  /** The person stopped the turn. */
  | { kind: "interrupt"; at: number }
  | { kind: "tool-start"; at: number; id: string; name: string; detail: string }
  | { kind: "tool-end"; at: number; id: string; isError: boolean }
  /** The model wrote something. `endTurn` is true when it stopped without asking for a tool. */
  | { kind: "assistant"; at: number; endTurn: boolean }
  /** The harness closed the turn (stop hooks ran). */
  | { kind: "turn-end"; at: number }
  | { kind: "title"; title: string }
  | { kind: "cwd"; cwd: string }

/** Record types that carry nothing pomu needs, recognised without parsing the (often huge) line. */
const SKIPPED = new Set([
  "api-request",
  "api-request-blob",
  "api-request-shape",
  "data-flow-records",
  "file-history-snapshot",
  "file-history-delta",
  "queue-operation",
  "atis-latch",
  "tools-used",
  "last-prompt",
])

const LEADING_TYPE = /^\{\s*"type"\s*:\s*"([^"]+)"/

type Json = Record<string, unknown>

function isObject(value: unknown): value is Json {
  return typeof value === "object" && value !== null && !Array.isArray(value)
}

function str(value: unknown): string | undefined {
  return typeof value === "string" ? value : undefined
}

function timeOf(record: Json): number {
  const at = Date.parse(str(record.timestamp) ?? "")
  return Number.isNaN(at) ? 0 : at
}

function textOf(content: unknown): string {
  if (typeof content === "string") return content
  if (!Array.isArray(content)) return ""
  return content
    .filter((block): block is Json => isObject(block) && block.type === "text")
    .map((block) => str(block.text) ?? "")
    .join("\n")
}

function userEvents(record: Json, at: number): LogEvent[] {
  const message = record.message
  if (!isObject(message)) return []
  const content = message.content
  const events: LogEvent[] = []
  if (Array.isArray(content)) {
    for (const block of content) {
      if (isObject(block) && block.type === "tool_result") {
        const id = str(block.tool_use_id)
        if (id) events.push({ kind: "tool-end", at, id, isError: block.is_error === true })
      }
    }
  }
  if (events.length > 0 || record.isMeta === true) return events
  const text = textOf(content).trimStart()
  if (!text) return events
  if (text.startsWith("[Request interrupted")) return [{ kind: "interrupt", at }]
  return [{ kind: "prompt", at }]
}

function assistantEvents(record: Json, at: number): LogEvent[] {
  const message = record.message
  if (!isObject(message) || !Array.isArray(message.content)) return []
  const events: LogEvent[] = []
  for (const block of message.content) {
    if (!isObject(block) || block.type !== "tool_use") continue
    const id = str(block.id)
    const name = str(block.name)
    if (!id || !name) continue
    events.push({ kind: "tool-start", at, id, name, detail: toolDetail(name, block.input) })
  }
  events.push({ kind: "assistant", at, endTurn: message.stop_reason === "end_turn" })
  return events
}

/** Turns one line of a session log into the events pomu cares about. */
export function parseLine(line: string): LogEvent[] {
  const leading = LEADING_TYPE.exec(line)
  if (leading && SKIPPED.has(leading[1] ?? "")) return []
  let record: unknown
  try {
    record = JSON.parse(line)
  } catch {
    return []
  }
  if (!isObject(record)) return []
  const at = timeOf(record)
  const events: LogEvent[] = []
  const cwd = str(record.cwd)
  if (cwd) events.push({ kind: "cwd", cwd })
  switch (record.type) {
    case "user":
      events.push(...userEvents(record, at))
      break
    case "assistant":
      events.push(...assistantEvents(record, at))
      break
    case "system":
      if (record.subtype === "stop_hook_summary") events.push({ kind: "turn-end", at })
      break
    case "custom-title": {
      const title = str(record.customTitle)
      if (title) events.push({ kind: "title", title })
      break
    }
    case "relocated": {
      const moved = str(record.relocatedCwd)
      if (moved) events.push({ kind: "cwd", cwd: moved })
      break
    }
  }
  return events
}

/** What a sub-agent's `agent-<id>.meta.json` says about it. */
export interface SubagentMeta {
  type: string
  description: string
  finished: boolean
}

export function parseSubagentMeta(text: string): SubagentMeta | null {
  let meta: unknown
  try {
    meta = JSON.parse(text)
  } catch {
    return null
  }
  if (!isObject(meta)) return null
  return {
    type: str(meta.agentType) ?? "",
    description: str(meta.description) ?? "",
    finished: meta.finished === true,
  }
}
