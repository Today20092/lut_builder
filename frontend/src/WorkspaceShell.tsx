import { ExternalLink } from "./HelpLink"
import { Children, isValidElement, useState, type ReactNode } from "react"
import { Tabs, TabsList, TabsPanel, TabsTab } from "@ui-sdk/react/tabs"
import {
  BookOpen,
  Download,
  Image,
  MessageSquareWarning,
  Settings2,
  SlidersHorizontal,
  WandSparkles,
} from "lucide-react"
import { Button, buttonVariants } from "@/components/ui/button"
import { ToggleGroup, ToggleGroupItem } from "@/components/ui/toggle-group"
import { BrandSymbol } from "./BrandSymbol"
import type { Setup } from "./editor"
import { browserInterpretations } from "./lutEngine"
import { useMobileWorkspace, useWorkspaceLocation } from "./workspaceNavigation"
import { ImportedLookPreview } from "./ImportedLookPreview"
import { WorkspaceSheet } from "./WorkspaceSheet"

const destinations = [
  {
    value: "presets",
    label: "Presets",
    icon: WandSparkles,
    description: "Using a preset replaces your bands and mode. Camera, output and warnings stay the same.",
  },
  {
    value: "bands",
    label: "Edit",
    icon: SlidersHorizontal,
    description: "",
  },
  {
    value: "media",
    label: "Preview",
    icon: Image,
    description: "See the look on a photo, or verify the LUT on camera footage.",
  },
  {
    value: "configuration",
    label: "Settings",
    icon: Settings2,
    description: "Camera, output and saved work.",
  },
] as const

export function WorkspacePanel({ value, children }: { value: string; children: ReactNode }) {
  return (
    <section data-workspace-section={value} className="workspace-panel">
      {children}
    </section>
  )
}

export function WorkspaceShell({
  setup,
  stageTools,
  stage,
  status,
  illustration,
  feedback,
  shortcuts,
  children,
  busy,
  onNew,
}: {
  setup: Setup
  stageTools: ReactNode
  stage: (editBands: () => void) => ReactNode
  status: ReactNode
  illustration: (showing: boolean) => ReactNode
  feedback: ReactNode
  shortcuts: ReactNode
  children: ReactNode
  busy: boolean
  onNew: () => void
}) {
  const { section, open } = useWorkspaceLocation()
  const [exporting, setExporting] = useState(false)
  const mobile = useMobileWorkspace()
  const destination = section === "palette" ? "bands" : section
  const screen = destinations.find((item) => item.value === destination)!
  const panels = Children.toArray(children)
  const content = (value: string) =>
    panels.filter(
      (child) =>
        isValidElement<{ value: string }>(child) && child.type === WorkspacePanel && child.props.value === value,
    )
  const extras = panels.filter((child) => !isValidElement(child) || child.type !== WorkspacePanel)
  const editBands = () => open("bands")
  // Two frames: opening a section moves focus to its heading first.
  const openSavedSetup = (field: string) => {
    open("configuration")
    requestAnimationFrame(() => requestAnimationFrame(() => document.getElementById(field)?.focus()))
  }

  return (
    <div
      className="workspace"
      data-section={section}
      data-imported={Boolean(setup.imported_lut)}
      onClick={(event) => {
        if (event.target instanceof Element && event.target.closest('[data-workspace-action="review-palette"]')) {
          const state = { ...window.history.state }
          delete state.lutBuilderSheet
          window.history.replaceState(state, "")
          setExporting(false)
          open("palette")
        }
      }}
    >
      <a href="#workspace-adjustments" className="workspace-skip">
        Skip to adjustments
      </a>
      <header className="workspace-header">
        <div className="workspace-brand">
          <BrandSymbol />
          <h1>LUT Builder</h1>
        </div>
        <div className="workspace-file-actions" role="group" aria-label="Setup">
          <Button type="button" variant="ghost" onClick={onNew} disabled={busy}>
            New<span className="sr-only"> LUT</span>
          </Button>
          <Button type="button" variant="ghost" onClick={() => openSavedSetup("saved-setup")} disabled={busy}>
            Open<span className="sr-only"> setup</span>
          </Button>
          <Button type="button" variant="ghost" onClick={() => openSavedSetup("setup-name")} disabled={busy}>
            Save<span className="sr-only"> setup</span>
          </Button>
        </div>
        <div className="workspace-header-actions">
          {shortcuts}
          <Button type="button" onClick={() => setExporting(true)}>
            <Download data-icon="inline-start" aria-hidden="true" />
            Export LUT
          </Button>
        </div>
      </header>
      <Tabs
        value={destination}
        onValueChange={(value) => open(value as typeof destination)}
        activation="manual"
        className="workspace-body"
        render={<main />}
      >
        <nav className="workspace-navigation" aria-label="Workbench sections">
          <TabsList className="workspace-tabs" aria-label="Editing sections">
            {destinations.map(({ value, label, icon: Icon }) => (
              <TabsTab key={value} value={value} disabled={busy} className="workspace-tab">
                <Icon aria-hidden="true" />
                <span>{label}</span>
              </TabsTab>
            ))}
          </TabsList>
        </nav>
        <div className="workspace-canvas">
          <div className="workspace-lead">
            <div className="workspace-interpretation" role="group" aria-label="Active interpretation">
              <p>
                {setup.profile} <span aria-label="to">→</span> {setup.target}
                {setup.imported_lut ? ` / ${setup.imported_lut.output_transfer}` : ""}
              </p>
              <p>
                {browserInterpretations[setup.profile]?.gamut ?? "Profile gamut"} ·{" "}
                {setup.legal_range ? "Legal" : "Full"} range · {setup.cube_size}³
              </p>
            </div>
            <Button type="button" variant="ghost" onClick={() => open("configuration")} disabled={busy}>
              <Settings2 data-icon="inline-start" aria-hidden="true" />
              Change<span className="sr-only"> camera and output</span>
            </Button>
          </div>
          <div className="workspace-stage-tools">{stageTools}</div>
          <section className="workspace-stage" aria-label="Exposure workspace">
            {stage(editBands)}
          </section>
          <ImportedLookPreview setup={setup} />
        </div>
        <aside id="workspace-adjustments" className="workspace-adjustments" aria-label="Workspace adjustments">
          <div className="workspace-screen-title">
            <h2 id="workspace-screen-title" tabIndex={-1} className={destination === "bands" ? "sr-only" : undefined}>
              {screen.label}
            </h2>
            {destination === "bands" ? (
              <ToggleGroup
                className="workspace-edit-tools w-full"
                aria-label="Edit tools"
                value={[section]}
                onValueChange={(values) => {
                  const next = values[0]
                  if (next === "bands" || next === "palette") open(next)
                }}
                disabled={busy}
              >
                {(["bands", "palette"] as const).map((value) => (
                  <ToggleGroupItem key={value} value={value}>
                    {value === "bands" ? "Bands" : "Palette"}
                  </ToggleGroupItem>
                ))}
              </ToggleGroup>
            ) : (
              <p>{screen.description}</p>
            )}
          </div>
          <div id="workspace-panel-content" className="workspace-panel-content">
            {!mobile && feedback}
            {destinations.map(({ value }) => (
              // UI SDK beta.25 can leave a panel inert after a fast switch, so React sets it from the open tab.
              <TabsPanel key={value} value={value} keepMounted tabIndex={0} inert={value !== destination}>
                <fieldset disabled={busy} inert={busy} className="@container workspace-fields">
                  {value === "media" && (
                    <div className="workspace-illustration">{illustration(section === "media")}</div>
                  )}
                  {value === "bands" ? (
                    <>
                      <div hidden={section !== "bands"}>{content("bands")}</div>
                      <div hidden={section !== "palette"}>{content("palette")}</div>
                    </>
                  ) : (
                    content(value)
                  )}
                  {value === "configuration" && (
                    <>
                      <section className="workspace-saved-setups workspace-settings-section" aria-label="Saved setups">
                        <h3 className="text-base font-semibold">Saved setups</h3>
                        {content("files")}
                      </section>
                      <section className="workspace-settings-actions" aria-label="Workspace actions">
                        <Button type="button" variant="outline" onClick={onNew}>
                          <WandSparkles aria-hidden="true" />
                          New LUT
                        </Button>
                        {[
                          {
                            label: "Help / Manual",
                            href: `${import.meta.env.BASE_URL}docs/`,
                            icon: BookOpen,
                          },
                          {
                            label: "Report an issue",
                            href: "https://github.com/Today20092/lut_builder/issues/new/choose",
                            icon: MessageSquareWarning,
                          },
                        ].map(({ label, href, icon: Icon }) => (
                          <ExternalLink key={label} className={buttonVariants({ variant: "ghost" })} href={href}>
                            <Icon data-icon="inline-start" aria-hidden="true" />
                            {label}
                          </ExternalLink>
                        ))}
                      </section>
                    </>
                  )}
                </fieldset>
              </TabsPanel>
            ))}
            {mobile && <div className="workspace-feedback-area">{feedback}</div>}
          </div>
        </aside>
      </Tabs>
      {!mobile && status}
      <nav className="workspace-mobile-navigation" aria-label="Mobile navigation">
        {destinations.map(({ value, label, icon: Icon }) => (
          <Button
            key={value}
            type="button"
            variant="ghost"
            disabled={busy}
            aria-current={destination === value ? "page" : undefined}
            onClick={() => open(value)}
          >
            <Icon aria-hidden="true" />
            <span>{label}</span>
          </Button>
        ))}
      </nav>
      <WorkspaceSheet open={exporting} title="Export LUT" onClose={() => setExporting(false)}>
        <fieldset disabled={busy} inert={busy} className="workspace-fields">
          {content("export")}
        </fieldset>
        {extras}
      </WorkspaceSheet>
    </div>
  )
}
