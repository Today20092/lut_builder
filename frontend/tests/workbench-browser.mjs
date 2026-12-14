// Connected acceptance: the real Python server, its committed static build and Chromium.
// Run from anywhere: node frontend/tests/workbench-browser.mjs
import assert from "node:assert/strict"
import { spawn, spawnSync } from "node:child_process"
import { createHash } from "node:crypto"
import { once } from "node:events"
import { readFile } from "node:fs/promises"
import { createInterface } from "node:readline"
import { fileURLToPath } from "node:url"
import { chromium } from "@playwright/test"
import { navigateWorkspace } from "./workspace-navigation.mjs"

// A free port, so a running workspace does not block the check. Closing stdin stops the server.
const server = spawn(
  "uv",
  [
    "run",
    "python",
    "-u",
    "-c",
    `
import sys, threading
from lut_builder.web import create_server
server, url, _ = create_server()
threading.Thread(target=server.serve_forever, daemon=True).start()
print(url)
sys.stdin.read()
server.shutdown()
server.server_close()
`,
  ],
  { cwd: fileURLToPath(new URL("../..", import.meta.url)), stdio: ["pipe", "pipe", "inherit"] },
)
let browser
try {
  const [url] = await Promise.race([
    once(createInterface({ input: server.stdout }), "line"),
    once(server, "exit").then(([code]) => assert.fail(`The server stopped with code ${code}`)),
  ])
  browser = await chromium.launch()
  const page = await browser.newPage({ viewport: { width: 1280, height: 900 } })
  page.setDefaultTimeout(30_000)
  const errors = []
  const posts = []
  page.on("pageerror", (error) => errors.push(error.message))
  page.on("request", (request) => {
    if (request.method() === "POST") posts.push(new URL(request.url()).pathname)
  })
  const button = (name) => page.getByRole("button", { name, exact: true })
  const download = async (name) => {
    const pending = page.waitForEvent("download")
    await button(name).click()
    const result = await pending
    return { name: result.suggestedFilename(), text: await readFile(await result.path(), "utf8") }
  }

  // Python supplies a starting setup, so the workspace opens without the New LUT screen.
  await page.goto(url)
  await button("Add band").waitFor()
  await navigateWorkspace(page, "Camera")
  await page.getByRole("combobox", { name: /^Camera/ }).selectOption("Panasonic V-Log")
  await navigateWorkspace(page, "Export")
  await page.getByRole("group", { name: "Cube size", exact: true }).getByRole("button", { name: "17³" }).click()
  await page.getByLabel("Output filename template", { exact: true }).fill("Connected.cube")
  await navigateWorkspace(page, "Bands")
  const position = page.getByLabel("Band 1 position (stops)", { exact: true })

  const generate = async (stop) => {
    await navigateWorkspace(page, "Bands")
    await position.fill(stop)
    await position.press("Enter")
    await navigateWorkspace(page, "Export")
    const cube = await download("Download LUT")
    assert.equal(cube.name, "Connected.cube")
    assert.match(cube.text, /^LUT_3D_SIZE 17$/m)
    assert.equal(cube.text.split("\n").filter((line) => /^[-+\d.]/.test(line)).length, 17 ** 3)
    return cube.text
  }
  const first = await generate("1.25")
  const edited = await generate("-2")
  assert.notEqual(edited, first, "a band edit reaches the generated LUT")
  assert.equal(posts.filter((path) => path === "/generate").length, 2, "Python generates both LUTs")
  console.log("PASS load, edit, generate and download through Python")

  // An untagged 16-bit PNG: the server needs FFmpeg to decode it.
  const still = spawnSync(
    "ffmpeg",
    "-v error -f lavfi -i color=gray:size=2x2 -frames:v 1 -pix_fmt rgb48be -c:v png -f image2pipe -".split(" "),
  )
  if (still.error?.code === "ENOENT") console.log("SKIP still check: FFmpeg is not installed")
  else {
    assert.equal(still.status, 0, still.stderr.toString())
    await navigateWorkspace(page, "Media")
    await page
      .getByLabel("Choose camera still")
      .setInputFiles({ name: "still.png", mimeType: "image/png", buffer: still.stdout })
    await page.getByRole("combobox", { name: /^Source transfer function/ }).selectOption("V-Log")
    await page.getByRole("combobox", { name: /^Source gamut/ }).selectOption("V-Gamut")
    await page.getByRole("checkbox", { name: "Normalized camera code values", exact: true }).check()
    await page.getByRole("checkbox", { name: /^I confirm unchanged/ }).check()
    await button("Verify still").click()
    await page.getByAltText("Verified LUT result in the declared SDR view").waitFor()
    await button("Inspect pixel").click()
    await page.getByText(/^Cube output RGB:/).waitFor()
    await button("Verification provenance").click()
    const provenance = JSON.parse(await page.locator("pre").innerText())
    const checked = await download("Download checked cube")
    assert.equal(createHash("sha256").update(checked.text).digest("hex"), provenance.cube_sha256)
    console.log("PASS camera still decoded, verified, inspected and its exact cube downloaded")
  }
  assert.deepEqual(errors, [])
} finally {
  await browser?.close()
  if (server.exitCode === null) {
    const exited = once(server, "exit")
    server.stdin.end()
    await exited
  }
}
