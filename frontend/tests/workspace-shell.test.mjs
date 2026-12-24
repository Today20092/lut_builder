import assert from "node:assert/strict"
import { mkdtemp, rm, writeFile } from "node:fs/promises"
import { join } from "node:path"
import test, { after, afterEach, beforeEach } from "node:test"
import { pathToFileURL } from "node:url"
import { build, stop } from "esbuild"
import { JSDOM } from "jsdom"
import { exposeDomClasses } from "./dom-globals.mjs"

const dom = new JSDOM("<!doctype html><html><body></body></html>", { url: "http://localhost/" })
exposeDomClasses(dom.window)
for (const key of ["document", "Element", "HTMLElement", "Node", "MutationObserver", "getComputedStyle", "Image"])
  globalThis[key] = dom.window[key]
globalThis.window = dom.window
Object.defineProperty(globalThis, "navigator", { value: dom.window.navigator })
globalThis.ResizeObserver = class {
  observe() {}
  unobserve() {}
  disconnect() {}
}
globalThis.requestAnimationFrame = (callback) => setTimeout(callback, 0)
globalThis.cancelAnimationFrame = clearTimeout
globalThis.IS_REACT_ACT_ENVIRONMENT = true
window.scrollTo = () => {}
window.Element.prototype.getAnimations ??= () => []
window.HTMLDialogElement.prototype.showModal = function () {
  this.open = true
}
window.HTMLDialogElement.prototype.close = function () {
  this.open = false
}
after(() => dom.window.close())

const bundle = await build({
  bundle: true,
  define: { "import.meta.env.BASE_URL": '"/"' },
  external: ["@ui-sdk/react/*", "lucide-react", "react", "react/jsx-runtime", "react-dom", "react-dom/client"],
  format: "esm",
  jsx: "automatic",
  loader: { ".jpg": "dataurl", ".png": "dataurl" },
  platform: "node",
  stdin: {
    contents: `
      export { App } from "./src/App.tsx";
      export { WorkspaceSheet } from "./src/WorkspaceSheet.tsx";
      export { default as React, act } from "react";
      export { createRoot } from "react-dom/client";
    `,
    resolveDir: process.cwd(),
    sourcefile: "workspace-shell-test.ts",
  },
  write: false,
})
await stop()
const directory = await mkdtemp(join(process.cwd(), "tests", ".shell-"))
await writeFile(join(directory, "shell.mjs"), bundle.outputFiles[0].text)
const { App, WorkspaceSheet, React, act, createRoot } = await import(pathToFileURL(join(directory, "shell.mjs")).href)
await rm(directory, { recursive: true })

const libraryKey = "lut-builder.named-setups.v1"
const sessionKey = "lut-builder.workspace-session.v1"
const setup = {
  profile: "Sony S-Log3",
  target: "Rec.709",
  cube_size: 17,
  bands: [{ stop: 0, width: 0.3, color: "#ffffff" }],
  band_mode: "stops",
  fill_mode: false,
  low_signal_warning: false,
  low_signal_hex: "#000000",
  high_signal_warning: false,
  high_signal_hex: "#ffffff",
  monochrome: true,
  legal_range: false,
  output: "test.cube",
}

const originalFetch = globalThis.fetch
const originalWorker = globalThis.Worker
let container, root
const wait = (milliseconds) => act(() => new Promise((resolve) => setTimeout(resolve, milliseconds)))
async function until(check, message) {
  for (let attempt = 0; attempt < 100; attempt += 1) {
    if (check()) return
    await wait(50)
  }
  assert.fail(message)
}
const button = (text) => [...container.querySelectorAll("button")].find((item) => item.textContent === text)
const click = (element) => act(async () => element.click())
const type = (element, value) =>
  act(() => {
    Object.getOwnPropertyDescriptor(window.HTMLInputElement.prototype, "value").set.call(element, value)
    element.dispatchEvent(new window.Event("input", { bubbles: true }))
  })
const alerts = () => [...container.querySelectorAll('[role="alert"]')].map((item) => item.textContent)
const render = (element) => act(async () => root.render(element))

beforeEach(() => {
  window.localStorage.clear()
  window.LUT_BUILDER_SETUP = setup
  container = document.body.appendChild(document.createElement("div"))
  root = createRoot(container)
})
afterEach(async () => {
  await act(async () => root.unmount())
  container.remove()
  delete window.LUT_BUILDER_TOKEN
  delete window.LUT_BUILDER_SETUP
  globalThis.fetch = originalFetch
  globalThis.Worker = originalWorker
})

test("a failed preview request explains itself in Export and leaves the download available", async () => {
  window.LUT_BUILDER_TOKEN = "token"
  globalThis.fetch = async () => {
    throw new TypeError("Failed to fetch")
  }
  await render(React.createElement(App))
  const output = container.querySelector('[aria-label="LUT output"]')
  await until(() => /Failed to fetch/.test(output.textContent), "Export shows the failure")
  assert.match(output.textContent, /You can still download/)
  assert.equal(button("Download LUT").disabled, false)
})

test("an invalid setup disables the download and gives the reason beside it", async () => {
  window.LUT_BUILDER_TOKEN = "token"
  window.LUT_BUILDER_SETUP = { ...setup, bands: [{ stop: 0, width: 0.3, color: "#12" }] }
  globalThis.fetch = async () => Response.json({ error: "invalid band color" }, { status: 400 })
  await render(React.createElement(App))
  await until(() => button("Download LUT").disabled, "an invalid setup blocks the download")
  const reason = document.getElementById(button("Download LUT").getAttribute("aria-describedby"))
  assert.match(reason.textContent, /Correct this before downloading.*invalid band color/)
})

test("restoring a session keeps the damaged-library message visible", async () => {
  window.localStorage.setItem(libraryKey, "{damaged")
  window.localStorage.setItem(sessionKey, JSON.stringify({ version: 1, ...setup }))
  await render(React.createElement(App))
  await until(() => /Last session restored\. Reselect/.test(container.textContent), "the session is restored")
  await until(() => alerts().some((text) => /Could not read saved setups/.test(text)), "the damage is reported")
})

test("saving keeps setups another tab stored and refuses invalid values where the user saved", async () => {
  const stored = (name) => JSON.stringify({ version: 2, presets: [{ name, setup: { version: 1, ...setup } }] })
  await render(React.createElement(App))
  await until(() => !button("Save current setup").disabled, "the library is ready")
  window.localStorage.setItem(libraryKey, stored("From another tab"))
  await type(container.querySelector("#setup-name"), "Mine")
  await click(button("Save current setup"))
  await until(() => /Named LUT setup saved/.test(container.textContent), "the save is confirmed")
  const names = () => JSON.parse(window.localStorage.getItem(libraryKey)).presets.map((preset) => preset.name)
  assert.deepEqual(names(), ["From another tab", "Mine"])
  assert.ok(container.querySelector('#saved-setup option[value="From another tab"]'))

  await act(async () => root.unmount())
  root = createRoot(container)
  window.localStorage.removeItem(sessionKey)
  window.LUT_BUILDER_SETUP = { ...setup, bands: [{ stop: 0, width: 0.3, color: "#12" }] }
  await render(React.createElement(App))
  await until(() => !button("Save current setup").disabled, "the library is ready again")
  await type(container.querySelector("#setup-name"), "Broken")
  await click(button("Save current setup"))
  const card = container.querySelector("#setup-name").closest('[data-workspace-section="files"]')
  await until(() => card.querySelector('[role="alert"]'), "the refusal appears in the Save card")
  assert.deepEqual(names(), ["From another tab", "Mine"])
  assert.equal(container.querySelector("#setup-name").value, "Broken")
})

test("a library damaged by another tab offers repair when a save fails", async () => {
  await render(React.createElement(App))
  await until(() => !button("Save current setup").disabled, "the library is ready")
  window.localStorage.setItem(libraryKey, "{damaged")
  await type(container.querySelector("#setup-name"), "Mine")
  await click(button("Save current setup"))
  await until(() => button("Download saved library backup"), "repair is offered")
  assert.equal(window.localStorage.getItem(libraryKey), "{damaged")
})

test("a failed session save offers a retry that works", async () => {
  const original = window.Storage.prototype.setItem
  window.Storage.prototype.setItem = () => {
    throw new Error("quota")
  }
  try {
    await render(React.createElement(App))
    await until(() => button("Retry session save"), "a retry is offered")
  } finally {
    window.Storage.prototype.setItem = original
  }
  await click(button("Retry session save"))
  await until(() => /Session saved on this device/.test(container.textContent), "the retry saves")
  assert.equal(button("Retry session save"), undefined)
})

test("photo previews are generated only while the Preview section is showing", async () => {
  let generations = 0
  globalThis.Worker = class {
    postMessage(message) {
      if (message.type === "generate") generations += 1
    }
    terminate() {}
  }
  const decode = window.HTMLImageElement.prototype.decode
  window.HTMLImageElement.prototype.decode = async () => {}
  try {
    await render(React.createElement(App))
    await wait(400)
    assert.equal(generations, 0)
    await click([...container.querySelectorAll('[role="tab"]')].find((tab) => tab.textContent === "Preview"))
    await until(() => generations === 1, "opening Preview generates once")
  } finally {
    window.HTMLImageElement.prototype.decode = decode
  }
})

test("one close dismisses a sheet opened over a history entry left by an earlier opening", async () => {
  function Host() {
    const [open, setOpen] = React.useState(false)
    return React.createElement(
      React.Fragment,
      null,
      React.createElement("button", { onClick: () => setOpen(true) }, "Open"),
      React.createElement(WorkspaceSheet, { open, title: "Export", onClose: () => setOpen(false) }, "content"),
    )
  }
  await render(React.createElement(Host))
  const dialog = container.querySelector("dialog")
  const close = container.querySelector('[aria-label="Close Export"]')
  await click(button("Open"))
  const leftover = window.history.state
  assert.ok(leftover.lutBuilderSheet)
  await click(close)
  await until(() => !dialog.open, "the first opening closes")
  // A reload, or Forward after closing, leaves this entry current with no sheet open.
  window.history.replaceState(leftover, "")
  await click(button("Open"))
  assert.equal(dialog.open, true)
  await click(close)
  await until(() => !dialog.open, "one close is enough")
})

test("choosing a band from another section leaves focus on the graph for the arrow keys", async () => {
  await render(React.createElement(App))
  const handle = container.querySelector('[data-band-center="0"]')
  await until(() => !handle.matches(":disabled"), "the workspace is ready")
  await click([...container.querySelectorAll('[role="tab"]')].find((tab) => tab.textContent === "Camera"))
  await until(() => document.activeElement.id === "workspace-screen-title", "opening a section focuses its heading")
  await act(() => handle.focus())
  await click(handle)
  await wait(50)
  assert.equal(container.querySelector(".workspace").dataset.section, "bands")
  assert.ok(document.activeElement === handle, "the band keeps focus")
})

test("the screens follow the order a LUT is made in and Next walks through them", async () => {
  await render(React.createElement(App))
  const next = () => container.querySelector(".workspace-next")
  await until(() => next() && !next().disabled, "the workspace is ready")
  const tabs = [...container.querySelectorAll('[role="tab"]')]
  const order = tabs.map((tab) => tab.textContent)
  assert.deepEqual(order, ["Camera", "Presets", "Edit", "Preview", "Export"])
  await click(tabs[0])
  for (const name of order.slice(1)) {
    assert.equal(next().textContent, `Next: ${name}`)
    await click(next())
    assert.equal(container.querySelector('[role="tab"][aria-selected="true"]').textContent, name)
    await until(() => document.activeElement.id === "workspace-screen-title", `${name} announces its heading`)
  }
  assert.equal(next(), null, "Export is the last step")
})

test("New LUT from Setups and help returns focus to its button when cancelled", async () => {
  await render(React.createElement(App))
  const menu = container.querySelector('[aria-label="Setups and help"]')
  await until(() => !container.querySelector(".workspace-next").disabled, "the workspace is ready")
  menu.focus()
  await click(menu)
  const actions = container.querySelector('[aria-label="Workspace actions"]')
  await click([...actions.querySelectorAll("button")].find((item) => item.textContent === "New LUT"))
  const cancel = () => container.querySelector(".new-lut-header button")
  await until(cancel, "the start screen opens")
  assert.equal(actions.closest("dialog").open, false)
  await click(cancel())
  await until(() => document.activeElement === menu, "focus returns to the menu button")
})
