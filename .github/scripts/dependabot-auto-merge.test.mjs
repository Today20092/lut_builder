import assert from "node:assert/strict"
import { spawnSync } from "node:child_process"
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs"
import { tmpdir } from "node:os"
import { delimiter, join } from "node:path"
import test from "node:test"

// Runs the workflow's own merge step against a fake `gh`, so the two cannot drift apart.
const workflow = readFileSync(new URL("../workflows/dependabot-auto-merge.yml", import.meta.url), "utf8")
const script = workflow.replaceAll("\r\n", "\n").split("        run: |\n")[1].replace(/^ {10}/gm, "")

// Each response answers one `gh pr checks` call: [exit code, output]. The last one repeats.
function run(...responses) {
  const directory = mkdtempSync(join(tmpdir(), "auto-merge-"))
  try {
    const cases = responses.map(([code, output], index) => `${index === responses.length - 1 ? "*" : index + 1}) echo "${output}" >&2; exit ${code};;`)
    const fakes = {
      gh: `echo "$*" >> calls\ncase "$1 $2" in "pr checks") ;; *) exit 0;; esac\ncase "$(grep -c '^pr checks' calls)" in\n${cases.join("\n")}\nesac\n`,
      sleep: 'echo "sleep $*" >> calls\n',
    }
    for (const [name, body] of Object.entries(fakes)) writeFileSync(join(directory, name), `#!/bin/sh\n${body}`, { mode: 0o755 })
    const result = spawnSync("bash", ["-c", script], {
      cwd: directory,
      encoding: "utf8",
      timeout: 20_000,
      env: { ...process.env, PATH: `${directory}${delimiter}${process.env.PATH}`, PR: "7" },
    })
    assert.equal(result.error, undefined)
    return { status: result.status, output: result.stdout + result.stderr, calls: readFileSync(join(directory, "calls"), "utf8").trim().split("\n") }
  } finally {
    rmSync(directory, { recursive: true, force: true })
  }
}
const notCreated = [1, "no required checks reported on the 'dependabot/x' branch"]
const merge = ["pr merge 7 --merge", "workflow run deploy-pages.yml --ref main"]

test("waits for the required check to be created, then watches it and merges", () => {
  const { status, calls } = run([1, "no checks reported on the 'dependabot/x' branch"], notCreated, [8, "CI checks pending"], [0, "CI checks pass"])
  assert.equal(status, 0)
  assert.equal(calls.filter((call) => call.startsWith("sleep")).length, 2)
  assert.match(calls.at(-3), /^pr checks 7 --required --watch --fail-fast/)
  assert.deepEqual(calls.slice(-2), merge)
})

test("a required check that already passed merges at once", () => {
  const { status, calls } = run([0, "CI checks pass"])
  assert.equal(status, 0)
  assert.deepEqual(calls.slice(-2), merge)
})

test("failed checks and real gh errors stop with their message and never merge", () => {
  for (const responses of [
    [notCreated, [1, "CI checks fail"]],
    [[8, "CI checks pending"], [1, "CI checks fail"]],
    [notCreated, [1, "HTTP 401: Bad credentials"]],
    [[4, "gh auth login"]],
  ]) {
    const { status, output, calls } = run(...responses)
    assert.notEqual(status, 0)
    assert.ok(output.includes(responses.at(-1)[1]))
    assert.ok(!calls.some((call) => call.startsWith("pr merge")))
  }
})
