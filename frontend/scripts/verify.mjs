import { execFileSync, spawn } from "node:child_process"
import { existsSync, mkdirSync, writeFileSync } from "node:fs"
import { availableParallelism } from "node:os"
import { resolve } from "node:path"

const [, , mode, ...filters] = process.argv
const fast = mode === "fast"
if (!fast && (mode !== "full" || filters.length))
  throw new Error("Use pnpm verify:fast [test title regex] or pnpm verify:full")
const pnpm = process.env.npm_execpath
if (!pnpm) throw new Error("Run verification through pnpm")
const started = performance.now()
const seconds = (start) => Number(((performance.now() - start) / 1000).toFixed(1))
const jobs = []
const runner = /\.exe$/i.test(pnpm) ? [pnpm] : [process.execPath, pnpm]
function add(name, args, env = {}, command = runner) {
  jobs.push({ name, args: [...command, ...args], env, status: "queued" })
}

function changedFiles() {
  const git = (...args) => execFileSync("git", args, { encoding: "utf8" }).split("\0").filter(Boolean)
  return [
    ...new Set([
      ...git("diff", "--relative", "--name-only", "-z", "HEAD", "--", "."),
      ...git("ls-files", "-z", "--others", "--exclude-standard", "--", "."),
    ]),
  ].filter((file) => existsSync(file))
}

if (fast) {
  const files = changedFiles()
  const units = files.filter((file) => /^tests\/[^/]+\.test\.mjs$/.test(file))
  if (units.length) add("unit", ["exec", "node", "--experimental-strip-types", "--test", ...units])
  else add("unit", ["test"])
  const code = files.filter((file) => /\.[cm]?[jt]sx?$/.test(file))
  const formatted = files.filter(
    (file) =>
      (/^(src|tests|scripts)\//.test(file) && /\.(?:[cm]?[jt]sx?|css|json)$/.test(file)) ||
      /^(vite|eslint|playwright)\.config\.[jt]s$/.test(file),
  )
  if (formatted.length) add("format", ["exec", "oxfmt", "--check", ...formatted])
  else add("format", ["format:check"])
  if (code.length) {
    add("oxlint", ["exec", "oxlint", ...code])
    add("eslint", ["exec", "eslint", ...code])
  } else add("lint", ["lint"])
  add("types", ["exec", "tsc", "-b"])
  add("strict", ["typecheck:strict-index"])
  add("UI types", ["typecheck:ui"])
  const pattern = filters.join(" ") || "inspector edits|settings sections|reference photos"
  add("Playwright", [
    "test:ui",
    "--project=390-light",
    "--project=1280-dark",
    "--reporter=list",
    "--output=test-results/quick-playwright",
    "--grep",
    pattern,
  ])
} else {
  // Windows' system bash may launch WSL. Use the shell shipped with Git for Windows.
  const shell =
    process.platform === "win32"
      ? resolve(execFileSync("git", ["--exec-path"], { encoding: "utf8" }).trim(), "../../../bin/sh.exe")
      : "sh"
  add("repository", ["../scripts/check.sh", "--full"], { LUT_BUILDER_PAGES: "false" }, [shell])
  // Start the longest two stages first. Playwright serves source, never the bundle being rebuilt.
  add("Playwright", ["test:ui"])
  add("acceptance", ["check:browser"], { SKIP_BUILD: "", CHECK_BROWSER: "true" })
  add("UI types", ["typecheck:ui"])
}
add("screenshots", ["ui:shots"], {
  UI_WIDTHS: fast ? "390,1280" : "320,390,768,1280",
  UI_SMOKE: fast ? "1" : "",
  UI_URL: "",
  LUT_BUILDER_PAGES: "false",
})

mkdirSync("test-results", { recursive: true })
function report() {
  const stages = jobs.map(({ name, status, duration }) => ({ name, status, duration }))
  writeFileSync(`test-results/verify-${mode}.json`, JSON.stringify({ seconds: seconds(started), stages }, null, 2))
}
async function worker() {
  for (;;) {
    const job = jobs.find((j) => j.status === "queued")
    if (!job) return
    job.status = "running"
    const start = performance.now()
    console.log(`[start] ${job.name}`)
    report()
    const [command, ...args] = job.args
    const exit = await new Promise((resolve) => {
      const child = spawn(command, args, {
        stdio: "inherit",
        env: { ...process.env, ...job.env },
      })
      child.on("error", (error) => {
        console.error(error)
        resolve(1)
      })
      child.on("close", resolve)
    })
    job.duration = seconds(start)
    job.status = exit === 0 ? "passed" : "failed"
    if (exit !== 0) process.exitCode = 1
    const remaining = jobs.filter((j) => ["queued", "running"].includes(j.status)).length
    console.log(`[${job.status}] ${job.name} ${job.duration}s · ${remaining} remaining`)
    report()
  }
}
await Promise.all(Array.from({ length: Math.min(fast ? 3 : 2, availableParallelism()) }, worker))
console.table(jobs.map(({ name, status, duration }) => ({ name, status, seconds: duration })))
console.log(`Verification took ${seconds(started)}s`)
