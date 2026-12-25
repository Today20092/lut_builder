import assert from "node:assert/strict"
import { mkdtemp, rm, writeFile } from "node:fs/promises"
import { join } from "node:path"
import test, { after } from "node:test"
import { pathToFileURL } from "node:url"
import { build, stop } from "esbuild"
import { JSDOM } from "jsdom"
import { exposeDomClasses } from "./dom-globals.mjs"
import React, { act } from "react"
import { cameraInputFromSrgb } from "../src/sampleMath.ts"
import { logDecodeAtGrid, sourceToTargetMatrices } from "../src/lutColorData.ts"

const dom = new JSDOM("<!doctype html><html><body></body></html>", { url: "http://localhost/" })
exposeDomClasses(dom.window)
for (const key of ["document", "Element", "HTMLElement", "Node"]) globalThis[key] = dom.window[key]
globalThis.window = dom.window
globalThis.IS_REACT_ACT_ENVIRONMENT = true
after(() => dom.window.close())

// React DOM reads the globals above when it loads.
const { createRoot } = await import("react-dom/client")
const bundle = await build({
  entryPoints: ["src/ReferencePreview.tsx"],
  bundle: true,
  define: { "import.meta.env.BASE_URL": JSON.stringify("/lut_builder/") },
  external: ["@ui-sdk/react/*", "lucide-react", "react", "react/jsx-runtime", "react-dom", "react-dom/client"],
  format: "esm",
  jsx: "automatic",
  loader: { ".png": "empty", ".jpg": "empty" },
  platform: "node",
  write: false,
})
await stop()
const directory = await mkdtemp(join(process.cwd(), "tests", ".reference-"))
const path = join(directory, "reference.mjs")
await writeFile(path, bundle.outputFiles[0].text)
const { ReferencePreview } = await import(pathToFileURL(path).href)
await rm(directory, { recursive: true })

test("display samples are linearized and converted to each camera gamut before LUT input", () => {
  for (const profile of Object.keys(logDecodeAtGrid)) {
    const input = cameraInputFromSrgb([0.5, 0.5, 0.5], profile)
    assert.ok(input.every((value) => value >= 0 && value <= 1))
    const grid = logDecodeAtGrid[profile]
    const linear = input.map((value) => {
      const x = value * 64,
        low = Math.min(63, Math.floor(x))
      return grid[low] + (grid[low + 1] - grid[low]) * (x - low)
    })
    const matrix = sourceToTargetMatrices[profile]["Rec.709"]
    const rgb = [0, 1, 2].map((row) => [0, 1, 2].reduce((sum, i) => sum + matrix[row * 3 + i] * linear[i], 0))
    for (const channel of rgb) assert.ok(Math.abs(channel - 0.21404114) < 1e-6, `${profile}: ${channel}`)
    assert.notDeepEqual(input, [0.5, 0.5, 0.5])
  }
})

test("a hidden photo preview does no work and runs once when it becomes active", async () => {
  const original = { Image: globalThis.Image, Worker: globalThis.Worker }
  const cube = "LUT_3D_SIZE 17\n" + "0.5 0.5 0.5\n".repeat(17 ** 3)
  let workers = 0
  globalThis.Image = class {
    naturalWidth = 1
    naturalHeight = 1
    async decode() {}
  }
  globalThis.Worker = class {
    constructor() {
      workers++
    }
    postMessage({ type, id }) {
      if (type === "generate")
        this.onmessage({ data: { type: "complete", id, bytes: new TextEncoder().encode(cube).buffer } })
    }
    terminate() {}
  }
  window.HTMLCanvasElement.prototype.getContext = () => ({
    drawImage() {},
    getImageData: () => ({ data: new Uint8ClampedArray(4) }),
    putImageData() {},
  })
  window.HTMLCanvasElement.prototype.toDataURL = () => "data:image/png;base64,result"
  const container = document.createElement("div")
  const root = createRoot(container)
  const show = async (stop, active) => {
    const setup = { profile: "Sony S-Log3", target: "Rec.709", bands: [{ stop, width: 0.3, color: "#22c55e" }] }
    await act(() => root.render(React.createElement(ReferencePreview, { setup, draft: false, active })))
    await act(() => new Promise((resolve) => setTimeout(resolve, 300)))
  }
  try {
    await show(0, false)
    await show(1, false)
    assert.equal(workers, 0)
    await show(1, true)
    assert.equal(workers, 1)
    assert.ok(container.querySelector('img[alt="Illustrative LUT result"]'))
    await show(1, false)
    await show(1, true)
    assert.equal(workers, 1, "returning to an unchanged preview reuses its result")
    await show(2, true)
    assert.equal(workers, 2)
  } finally {
    await act(() => root.unmount())
    Object.assign(globalThis, original)
  }
})
