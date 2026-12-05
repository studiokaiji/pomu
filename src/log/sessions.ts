// Finds the Claude Code sessions that are active now and follows their logs, sub-agents included.
//
// Layout (Claude Code 2.1):
//   <root>/<project>/<session>.jsonl                               the main agent
//   <root>/<project>/<session>/subagents/agent-<id>.jsonl          each sub-agent
//   <root>/<project>/<session>/subagents/agent-<id>.meta.json      its type, description, finished

import { readdirSync, readFileSync, statSync, type Dirent } from "node:fs"
import { homedir } from "node:os"
import { basename, join } from "node:path"
import { createAgentTracker, type AgentTracker, type AgentView } from "./agent.ts"
import { parseLine, parseSubagentMeta, type SubagentMeta } from "./record.ts"
import { createTail } from "./tail.ts"

export interface SessionView {
  id: string
  /** The session's title, or its project's name when it has none. */
  title: string
  /** The folder it works in, when the log says. */
  cwd: string
  /** The last part of `cwd`. */
  project: string
  main: AgentView
  /** Oldest first. */
  subagents: AgentView[]
  /** When any of its logs last changed. */
  updatedAt: number
}

export interface WatcherOptions {
  /** Where the projects are: `~/.claude/projects` by default. */
  root?: string
  /** How recently a log must have changed for its session to count as active. 5 minutes by default. */
  activeMs?: number
  now?: () => number
}

/** A session with a tool still running stays listed this long without a write to its log. */
const LONG_TOOL_MS = 60 * 60_000

export function defaultRoot(env: NodeJS.ProcessEnv = process.env): string {
  return join(env.CLAUDE_CONFIG_DIR || join(homedir(), ".claude"), "projects")
}

interface Followed {
  id: string
  kind: "main" | "sub"
  path: string
  tail: ReturnType<typeof createTail>
  tracker: AgentTracker
}

interface FollowedMain extends Followed {
  title: string
  cwd: string
}

interface Session {
  id: string
  projectDir: string
  main: FollowedMain
  subs: Map<string, Followed>
}

function list(path: string): Dirent[] {
  try {
    return readdirSync(path, { withFileTypes: true })
  } catch {
    return []
  }
}

function mtimeOf(path: string): number {
  try {
    return statSync(path).mtimeMs
  } catch {
    return 0
  }
}

function readMeta(path: string): SubagentMeta | null {
  try {
    return parseSubagentMeta(readFileSync(path, "utf8"))
  } catch {
    return null
  }
}

export function createSessionWatcher(options: WatcherOptions = {}) {
  const root = options.root ?? defaultRoot()
  const activeMs = options.activeMs ?? 5 * 60_000
  const now = options.now ?? Date.now
  const sessions = new Map<string, Session>()

  function follow(entry: Followed, onTitle?: (title: string) => void, onCwd?: (cwd: string) => void) {
    const { lines, reset } = entry.tail.read()
    if (reset) entry.tracker = createAgentTracker(entry.id, entry.kind)
    for (const line of lines) {
      for (const event of parseLine(line)) {
        if (event.kind === "title") onTitle?.(event.title)
        else if (event.kind === "cwd") onCwd?.(event.cwd)
        else entry.tracker.apply(event)
      }
    }
  }

  function open(id: string, projectDir: string, path: string): Session {
    return {
      id,
      projectDir,
      main: { id, kind: "main", path, tail: createTail(path), tracker: createAgentTracker(id, "main"), title: "", cwd: "" },
      subs: new Map(),
    }
  }

  return {
    root,
    /** Reads what changed and returns the active sessions, the most recently changed first. */
    poll(): SessionView[] {
      const at = now()
      const seen = new Set<string>()
      const views: SessionView[] = []
      for (const project of list(root)) {
        if (!project.isDirectory()) continue
        const projectDir = join(root, project.name)
        for (const file of list(projectDir)) {
          if (!file.isFile() || !file.name.endsWith(".jsonl")) continue
          const path = join(projectDir, file.name)
          const id = file.name.slice(0, -".jsonl".length)
          const mainTime = mtimeOf(path)
          if (at - mainTime > LONG_TOOL_MS) continue
          const subDir = join(projectDir, id, "subagents")
          const subFiles = list(subDir)
            .filter((entry) => entry.isFile() && entry.name.startsWith("agent-") && entry.name.endsWith(".jsonl"))
            .map((entry) => {
              const subPath = join(subDir, entry.name)
              const subId = entry.name.slice("agent-".length, -".jsonl".length)
              return { id: subId, path: subPath, mtime: mtimeOf(subPath), meta: readMeta(join(subDir, `agent-${subId}.meta.json`)) }
            })
          const updatedAt = Math.max(mainTime, ...subFiles.map((sub) => sub.mtime))
          const known = sessions.get(path)
          const busy =
            known !== undefined &&
            (known.main.tracker.view("").status === "running" ||
              subFiles.some((sub) => sub.meta !== null && !sub.meta.finished))
          if (at - updatedAt > activeMs && !busy) continue

          const session = known ?? open(id, projectDir, path)
          sessions.set(path, session)
          seen.add(path)
          follow(
            session.main,
            (title) => (session.main.title = title),
            (cwd) => (session.main.cwd = cwd),
          )

          const subagents: AgentView[] = []
          for (const sub of subFiles) {
            const unfinished = sub.meta !== null && !sub.meta.finished
            if (at - sub.mtime > activeMs && !unfinished) {
              session.subs.delete(sub.id)
              continue
            }
            let followed = session.subs.get(sub.id)
            if (!followed) {
              followed = {
                id: sub.id,
                kind: "sub",
                path: sub.path,
                tail: createTail(sub.path),
                tracker: createAgentTracker(sub.id, "sub"),
              }
              session.subs.set(sub.id, followed)
            }
            follow(followed)
            if (sub.meta?.finished) followed.tracker.finish()
            const name = sub.meta?.description || sub.meta?.type || sub.id
            subagents.push(followed.tracker.view(name, sub.meta?.type ?? ""))
          }
          subagents.sort((a, b) => a.startedAt - b.startedAt)

          const projectName = session.main.cwd ? basename(session.main.cwd) : project.name
          views.push({
            id,
            title: session.main.title || projectName,
            cwd: session.main.cwd,
            project: projectName,
            main: session.main.tracker.view("main"),
            subagents,
            updatedAt,
          })
        }
      }
      for (const key of sessions.keys()) if (!seen.has(key)) sessions.delete(key)
      return views.sort((a, b) => b.updatedAt - a.updatedAt)
    },
  }
}

export type SessionWatcher = ReturnType<typeof createSessionWatcher>
