# Repository guidance

LUT Builder generates diagnostic false-color scene-exposure LUTs through a Python
CLI and a local browser workspace. Python implementation and bundled browser assets
live in `src/lut_builder/`; editable browser source lives in `frontend/`.

Before exploring code or changing domain behavior, read
[domain guidance](docs/agents/domain.md), including `GLOSSARY.md` and relevant ADRs
when present.

### Maintainability

Prioritize ease of future changes over implementation speed or the smallest diff.
This takes priority over minimal-diff modes or plugins.
Choose the simplest design that keeps the affected code easy to understand, test,
and extend for documented workflows and planned work.

- Before editing, identify affected callers, tests, and module boundaries. Keep
  related behavior together, responsibilities clear, and dependencies explicit.
- Reuse existing components and domain logic. When existing structure obstructs
  the change, include a focused refactor that improves that structure and preserves
  behavior; keep unrelated cleanup separate.
- Introduce abstractions when current requirements or concrete planned work justify
  them. Keep speculative frameworks and configuration out of the implementation.
- Verify observable behavior and affected contracts. Explain meaningful design
  tradeoffs and any remaining maintenance debt in the handoff.

### Single check command

Run `scripts/check.sh` (format, lint, types for Python and frontend; about a minute) before every commit; `scripts/check.sh --full` adds pytest, frontend tests, the build and the browser/Python LUT comparison. `git config core.hooksPath .githooks` (set once per clone) runs it as a pre-commit hook. Fix formatting with `uv run ruff format .` and `pnpm format` (Oxfmt) in `frontend/`. Frontend lint is type-aware Oxlint and types are checked by `tsrs`, the Rust port of TypeScript. `frontend/src/components/ui` is shadcn-owned and excluded from Oxfmt. `pnpm typecheck:strict-index` enforces `noUncheckedIndexedAccess` for the LUT engine, editor state, cube sampling and imported-look modules (`tsconfig.strict-index.json`); add files to its `include` as they are fixed.

### Python workflow

Use the complete Astral Python workflow for this repository:

- Use `uv` for Python versions, environments, dependencies, and commands.
- Run project commands through `uv run` and keep `uv.lock` in sync with dependency changes.
- Run `uv run ruff format --check .`, `uv run ruff check .`, and `uv run ty check` before handing off Python changes.
- Use `uv run ruff format .` to apply formatting when needed.

### Setup and verification

Install locked dependencies with `uv sync --locked` in the root and
`pnpm install --frozen-lockfile` in `frontend/`. Before handing off, run the check for
each kind of change you made:

| Change | Proof |
| --- | --- |
| Anything | `scripts/check.sh` |
| Python, or frontend logic | `scripts/check.sh --full`; `uv run pytest -q tests/test_setup.py` for one file while working |
| LUT calculation or camera profiles, in either language | The browser/Python comparison. `--full` runs it, `pnpm test` does not: `node --experimental-strip-types --test frontend/tests/python-parity.mjs frontend/tests/imported-lut-parity.mjs` |
| Layout, styling or controls | The unit tests, then hand the user a running dev server. Details: [UI quality checks](docs/testing/ui-quality.md) |
| Markup, control or accessible names | Also `pnpm check:browser`, the Pages build in a real browser |
| Local server or workspace launch | [Local workspace checks](docs/testing/integration.md) |
| Still or video verification | [Still](docs/still-verification.md), [video](docs/testing/video-verification.md). Both need local FFmpeg/FFprobe |
| CI workflows or check selection | `node --test .github/scripts/*.test.mjs`; rules in [CI selection](docs/testing/ci.md) |

The user tests the app. For UI work, start or reuse the dev server
(`pnpm exec vite --host 0.0.0.0`), check that its Tailscale URL responds, and give
them that URL. Do not take or review screenshots unless the user asks. For one
specific doubt, use the `browse` MCP server. CI runs the browser behaviour tests.

UI components come from shadcn's UI SDK base (beta, exact version pinned). Before
using or changing one, read `frontend/node_modules/@ui-sdk/react/docs/llms.txt`.

Report unavailable tools and skipped checks. Dated reports in `docs/testing/archive/`
record past results, not current instructions.

Edit browser source in `frontend/`. The build regenerates `src/lut_builder/static/`;
commit the rebuilt assets with frontend changes.

For maintained TypeScript changes in `frontend/src/`, read the
[TypeScript and Effect conventions](docs/agents/typescript.md).

### LUT behavior and contributions

Before changing camera profiles, diagnostic outputs, or LUT semantics, read
[Contributing.md](Contributing.md) for source evidence, numerical coverage, range
conventions, and PR requirements. Keep generated LUTs and saved setup files out of
commits, as specified by `.gitignore`.

### Git and releases

For branches, worktrees, pull requests or merging, read the
[Git workflow](docs/branch-workflow.md).

For version selection, release-status wording or release preparation, read the
[versioning policy](docs/releasing.md).

### Issue tracker

For issue or PRD operations, follow [issue-tracker guidance](docs/agents/issue-tracker.md).
Issues are tracked in GitHub Issues; external pull requests are not a triage surface.

### Triage labels

When triaging or applying canonical role labels, use
[triage labels](docs/agents/triage-labels.md).
