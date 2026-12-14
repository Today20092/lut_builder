import { ExternalLink } from "./HelpLink"
import { Children, isValidElement, useState, type ReactNode } from "react"
import { Tabs, TabsList, TabsTab } from "@ui-sdk/react/tabs"
import {
  ArrowRight,
  BookOpen,
  Camera,
  Download,
  Image,
  Menu,
  MessageSquareWarning,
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

/** The order someone makes a LUT in. Navigation and the Next button both follow it. */
const destinations = [
  {
    value: "camera",
    label: "Camera",
    icon: Camera,
    description: "What you record with, and the display you watch on.",
  },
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
    value: "export",
    label: "Export",
    icon: Download,
    description: "Choose where the LUT will be used, check the summary, then download it.",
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
  const [showingSetups, setShowingSetups] = useState(false)
  const mobile = useMobileWorkspace()
  const destination = section === "palette" ? "bands" : section
  const step = destinations.findIndex((item) => item.value === destination)
  const screen = destinations[step]!
  const next = destinations[step + 1]
  const panels = Children.toArray(children)
  const content = (value: string) =>
    panels.filter(
      (child) =>
        isValidElement<{ value: string }>(child) && child.type === WorkspacePanel && child.props.value === value,
    )
  const extras = panels.filter((child) => !isValidElement(child) || child.type !== WorkspacePanel)
  const editBands = () => open("bands")
  // Two frames: the sheet moves focus first, both when it opens and when it closes.
  const afterSheet = (run: () => void) => requestAnimationFrame(() => requestAnimationFrame(run))
  const openSetups = (field: string) => {
    setShowingSetups(true)
    afterSheet(() => document.getElementById(field)?.focus())
  }

  return (
    <div
      className="workspace"
      data-section={section}
      data-imported={Boolean(setup.imported_lut)}
      onClick={(event) => {
        if (event.target instanceof Element && event.target.closest('[data-workspace-action="review-palette"]')) {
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
          <Button type="button" variant="ghost" onClick={() => openSetups("saved-setup")} disabled={busy}>
            Open<span className="sr-only"> setup</span>
          </Button>
          <Button type="button" variant="ghost" onClick={() => openSetups("setup-name")} disabled={busy}>
            Save<span className="sr-only"> setup</span>
          </Button>
        </div>
        <div className="workspace-header-actions">
          {shortcuts}
          <Button
            type="button"
            variant="ghost"
            size="icon"
            aria-haspopup="dialog"
            aria-label="Setups and help"
            title="Setups and help"
            onClick={() => setShowingSetups(true)}
          >
            <Menu aria-hidden="true" />
          </Button>
          {next && (
            <Button
              type="button"
              className="workspace-next"
              aria-label={`Next: ${next.label}`}
              onClick={() => open(next.value)}
              disabled={busy}
            >
              <span>
                Next<span className="workspace-next-name">: {next.label}</span>
              </span>
              <ArrowRight data-icon="inline-end" aria-hidden="true" />
            </Button>
          )}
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
              <TabsTab
                key={value}
                id={`workspace-tab-${value}`}
                aria-controls={`workspace-panel-${value}`}
                value={value}
                disabled={busy}
                className="workspace-tab"
              >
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
            {!showingSetups && <div className="workspace-feedback-area">{feedback}</div>}
            {destinations.map(({ value }) => (
              // Not UI SDK's TabsPanel: beta.25 can leave it inert after a switch, and the whole screen ignores clicks.
              <div
                key={value}
                role="tabpanel"
                id={`workspace-panel-${value}`}
                aria-labelledby={`workspace-tab-${value}`}
                tabIndex={0}
                hidden={value !== destination}
              >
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
                </fieldset>
              </div>
            ))}
            {extras}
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
      <WorkspaceSheet open={showingSetups} title="Setups and help" onClose={() => setShowingSetups(false)}>
        {/* The page behind is out of reach while the sheet is open, so storage problems move here. */}
        {showingSetups && <div className="workspace-feedback-area">{feedback}</div>}
        <fieldset disabled={busy} inert={busy} className="workspace-fields">
          <section className="workspace-settings-section" aria-label="Saved setups">
            <h3 className="text-base font-semibold">Saved setups</h3>
            {content("files")}
          </section>
          <section className="workspace-settings-actions" aria-label="Workspace actions">
            <Button
              type="button"
              variant="outline"
              onClick={() => {
                setShowingSetups(false)
                afterSheet(onNew)
              }}
            >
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
        </fieldset>
      </WorkspaceSheet>
    </div>
  )
}
