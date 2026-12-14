// Shared by the deployed-browser checks; keep navigation aligned with the app.
export async function enterWorkspace(page) {
  await page.getByRole("button", { name: "Skip setup", exact: true }).click()
  await page.getByRole("button", { name: "Add band", exact: true }).waitFor()
}

export async function navigateWorkspace(page, name, activate = (locator) => locator.click()) {
  const sheet = page.getByRole("dialog", { name: "Setups and help", exact: true })
  if (await sheet.isVisible()) {
    if (name === "Setups") return
    await activate(page.getByRole("button", { name: "Close Setups and help", exact: true }))
    await sheet.waitFor({ state: "hidden" })
  }
  if (name === "Setups") {
    await activate(page.getByRole("button", { name: "Setups and help", exact: true }))
    return
  }
  const destination = ["Bands", "Palette"].includes(name) ? "Edit" : name === "Media" ? "Preview" : name
  const control =
    page.viewportSize().width < 960
      ? page
          .getByRole("navigation", { name: "Mobile navigation" })
          .getByRole("button", { name: destination, exact: true })
      : page.getByRole("tab", { name: destination, exact: true })
  await activate(control)
  if (["Bands", "Palette"].includes(name))
    await activate(page.getByRole("group", { name: "Edit tools" }).getByRole("button", { name, exact: true }))
}
