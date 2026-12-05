#!/usr/bin/env node
import { parseArgs } from "node:util"
import { formatSessions } from "./dump.ts"
import { createSessionWatcher } from "./log/sessions.ts"

const HELP = `pomu — a pixel buddy that watches your Claude Code agents

Usage
  pomu dump [--follow] [--active <minutes>] [--root <dir>]

  dump        Print the active sessions and their agents as text
  --follow    Keep printing every second (Ctrl+C to stop)
  --active    How recently a session must have changed to count as active (default 5)
  --root      Where Claude Code keeps its projects (default ~/.claude/projects)

The full screen comes next; for now pomu runs \`dump --follow\` when given no command.`

const { values, positionals } = parseArgs({
  allowPositionals: true,
  options: {
    follow: { type: "boolean", short: "f" },
    active: { type: "string" },
    root: { type: "string" },
    help: { type: "boolean", short: "h" },
  },
})

const command = positionals[0] ?? "dump"
if (values.help || command !== "dump") {
  console.log(HELP)
  process.exit(values.help ? 0 : 1)
}

const minutes = values.active === undefined ? 5 : Number(values.active)
if (!Number.isFinite(minutes) || minutes <= 0) {
  console.error("--active takes a number of minutes, such as 5")
  process.exit(1)
}

const watcher = createSessionWatcher({ root: values.root, activeMs: minutes * 60_000 })
const color = process.stdout.isTTY === true
const follow = values.follow === true || positionals.length === 0

function print() {
  const text = formatSessions(watcher.poll(), Date.now(), color)
  process.stdout.write(follow ? `\x1b[H\x1b[2J${text}\n` : `${text}\n`)
}

print()
if (follow) {
  const timer = setInterval(print, 1000)
  process.on("SIGINT", () => {
    clearInterval(timer)
    process.stdout.write("\n")
    process.exit(0)
  })
}
