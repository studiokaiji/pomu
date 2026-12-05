// How a tool call is shown: a short name and one short detail. Only the detail is taken from the
// tool's input, never the prompt or the output, and it is cut short.

const MAX_DETAIL = 48

/** Tools that stop and wait for the person while they're pending. */
const WAITING_TOOLS = new Set(["AskUserQuestion", "ExitPlanMode"])

export function isWaitingTool(name: string): boolean {
  return WAITING_TOOLS.has(name)
}

/** `mcp__server__tool` → `tool`; everything else as it is. */
export function toolLabel(name: string): string {
  if (!name.startsWith("mcp__")) return name
  const parts = name.split("__")
  return parts[parts.length - 1] || name
}

function oneLine(value: string): string {
  const line = value.replace(/\s+/g, " ").trim()
  return line.length > MAX_DETAIL ? `${line.slice(0, MAX_DETAIL - 1)}…` : line
}

function baseName(path: string): string {
  const parts = path.split(/[\\/]/)
  return parts[parts.length - 1] || path
}

function hostOf(url: string): string {
  try {
    return new URL(url).host
  } catch {
    return url
  }
}

function field(input: Record<string, unknown>, key: string): string | undefined {
  const value = input[key]
  return typeof value === "string" && value.trim() ? value : undefined
}

export function toolDetail(name: string, input: unknown): string {
  if (typeof input !== "object" || input === null) return ""
  const args = input as Record<string, unknown>
  const pick = (key: string) => field(args, key)
  switch (name) {
    case "Bash":
      return oneLine(pick("description") ?? pick("command")?.split("\n")[0] ?? "")
    case "Read":
    case "Write":
    case "Edit":
    case "MultiEdit":
      return oneLine(baseName(pick("file_path") ?? ""))
    case "NotebookEdit":
      return oneLine(baseName(pick("notebook_path") ?? ""))
    case "Grep":
    case "Glob":
      return oneLine(pick("pattern") ?? "")
    case "WebFetch":
      return oneLine(hostOf(pick("url") ?? ""))
    case "WebSearch":
      return oneLine(pick("query") ?? "")
    case "Agent":
    case "Task":
      return oneLine(pick("description") ?? pick("subagent_type") ?? "")
    case "Skill":
      return oneLine(pick("skill") ?? "")
  }
  for (const key of ["description", "query", "pattern", "path", "url", "name", "title"]) {
    const value = pick(key)
    if (value) return oneLine(key === "path" ? baseName(value) : key === "url" ? hostOf(value) : value)
  }
  return ""
}
