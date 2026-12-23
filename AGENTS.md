# AGENTS.md: guidelines for AI contributions

This repository is a new, modern web client for [Zulip](https://zulip.com).
It is **client-only**: it talks to an unmodified Zulip server through
the documented REST API and real-time events system. We make no
server, database or API changes.

We hold this code to the same standards as
[zulip/zulip](https://github.com/zulip/zulip). This file is adapted
from zulip/zulip's own `AGENTS.md` (Apache License 2.0), narrowed to
what applies to a client.

Path-specific rules live in `docs/agents/rules/`. Read the ones that
apply before editing files: each applies to the paths in its `paths:`
header. Reusable workflows (commit messages, self-review) live in
`docs/agents/skills/`. They use Claude Code's rule and skill format,
so they can also be copied into `.claude/` to load automatically.

## Philosophy

Zulip's engineering strategy is to **"move quickly without breaking
things"**, by investing in tests, tooling, code structure and
documentation that catch bugs systematically. The coding philosophy is
to **focus relentlessly on making the code easy to understand and
difficult to make dangerous mistakes in**.

### No detail is too small

If something is broken in any state, size, theme or language a user
could hit, it is not done. If a fix needs a design decision, raise it
as a question instead of shipping the broken state. **What isn't
tested probably doesn't work**, and that includes visual changes.

### Simple first

Choose the simplest design that does the job, even if it is a little
slower. A more complex one needs a measured gain that a user would
notice. As Zulip's
[performance docs](https://zulip.readthedocs.io/en/latest/subsystems/performance.html)
say of an optimization that saves a few invisible milliseconds, it is
rarely worth any cost in readability. When something is slow, first
look for work that a simpler design would not do at all.

Make things clear with, in this order: a clean interface, good names,
comments, and the commit message.

Duplicated code is a huge source of bugs. Remove the duplication in
prep commits of its own, before the change that needs it.

### Understand before coding

Before writing code, know:

1. What the current Zulip web app does here and why. Read the
   relevant code in `zulip/zulip`'s `web/src/`, the developer docs
   at <https://zulip.readthedocs.io>, and the help center.
2. Which API endpoints and events are involved, from
   <https://zulip.com/api/> and `zerver/openapi/zulip.yaml`.
3. What problem you are solving, in full scope.
4. Why your approach is right, and what the alternatives were.
5. How you will verify it and avoid plausible regressions.

## Workflow

**Understand → propose → implement → verify.**

1. Understand: read the docs and the equivalent code in the current
   web app. Use `git grep` liberally.
2. Propose: explain the plan, the design decisions, how it fits
   existing patterns, and what could break.
3. Implement in minimal, coherent commits (below).
4. Verify: lint, type check and test every commit; run the manual UI
   checklist in `docs/agents/rules/ui-testing.md` for any UI change; run
   the self-review skill before calling work done.

## Hard constraints

- **No server changes.** Use only documented API endpoints. If the API
  can't support something, change the design or raise it with the
  user. Never depend on undocumented behavior.
- **One `POST /register` plus the event queue** is the source of
  truth. Every piece of UI must update live from events. Handle
  `BAD_EVENT_QUEUE_ID` by re-initializing.
- **Gate on `zulip_feature_level`**, never on version strings. Check
  error `code`, never the translated `msg`.
- **Validate server payloads** at the boundary with `zod/mini`.
- **Don't make design or UX decisions silently.** Never remove
  features, hide UI, or change interaction patterns, keyboard
  shortcuts or URL formats without asking.

## Code style

- Be consistent with existing code. Fix bad style in a separate commit.
- TypeScript only, under Zulip's strict compiler and ESLint settings
  (see "Tooling" below). No type assertions, no `any`, no enums.
- `snake_case` for functions, variables and file names, as in Zulip's
  `web/src`. Names must be clear and greppable.
- Prefer code that reads without explanation over clever code with
  comments.
- Comments explain _why_, sit on their own line (except CSS px math),
  never describe the diff or the bug being fixed, never cite line
  numbers, and match the comment density of nearby code.
- No debugging code, commented-out code or temporary TODOs in commits.
- Tag every user-facing string for translation. Never concatenate
  translated fragments.
- Escape user-supplied text. Raw HTML only for server-rendered
  `rendered_content` and HTML-safe translation helpers.

## Commit discipline

"Each commit is a minimal coherent idea." This is non-negotiable.

Each commit must:

1. Be coherent: one logical change, done completely.
2. Pass lint, type checks and tests on its own, with its test updates
   in the same commit.
3. Not make the app worse, and be safe to ship on its own.
4. Be minimal and reviewable with `git show --color-moved`. Moving
   code is always its own commit. Use small prep commits for no-op
   refactors.

Never:

- Mix separable changes in one commit.
- Add a commit that fixes an earlier commit in the same branch; rewrite
  history with `git rebase -i` instead.
- Add something in one commit only to move or remove it in the next.
- Leave commits that break if a later commit is dropped.

Commit messages follow the commit-message skill
(`docs/agents/skills/commit-message/SKILL.md`):
`area: Imperative sentence ending in a period.`, summary at most 72
characters, body wrapped at 70. `.gitlint` checks this.

## Pull requests

- Explain the change, differences from the plan, and open questions.
- Any visual change needs precise before/after screenshots (identical
  UI state, identical pixel size) in a side-by-side table.
- Split independently useful fixes into their own PRs.
- Do a pre-mortem: how could this break something that works today,
  and what would make us revert it?

## When to pause and discuss

- Security-sensitive code, including how credentials are stored.
- A change that alters behavior across several areas at once.
- Unclear performance implications, especially for the message feed,
  large organizations (10,000s of users) or presence polling.
- A feature whose design isn't fully specified.
- Tests failing for unclear reasons.

## Testing

- Test against stable interfaces: API payloads in, user-visible
  behavior out. Not internal helper signatures.
- The unit suite runs offline in seconds against API fixtures.
- 100% line coverage for data and logic modules (stores, event
  handlers, narrow and unread logic).
- Browser end-to-end tests only for what needs a browser.
- Flaky tests are priority bugs. Never skip a test to get green.

## Tooling

Copy zulip/zulip's tool settings rather than approximating them, so
the linters catch style instead of reviewers:

- `tsconfig.json`: `strict`, `noUncheckedIndexedAccess`,
  `exactOptionalPropertyTypes`, `noPropertyAccessFromIndexSignature`,
  `noImplicitReturns`, `noImplicitOverride`, `noUnusedLocals`,
  `noUnusedParameters`, `verbatimModuleSyntax`, `erasableSyntaxOnly`.
- ESLint: `typescript-eslint` `strictTypeChecked` and
  `stylisticTypeChecked`, plus `unicorn`, `promise`, `import-x`,
  `formatjs` and `solid`, with Zulip's rule overrides from its `eslint.config.js`
  (no `as` assertions, `type` over `interface`, type-only imports,
  explicit return types, `eqeqeq`, no `++`, `async`/`await` over
  `.then`, alphabetized imports, no import cycles, no `console`,
  `zod/mini` instead of `zod`).
- Prettier: `bracketSpacing: false`, `trailingComma: "all"`, 4-space
  indent.
- stylelint: `stylelint-config-standard` plus Zulip's limits (no hex,
  named or `rgb()` colors; no `thin/medium/thick`; only cheap
  animations; no external URLs).
- Browser support: `baseline widely available` (Zulip's
  `web/.browserslistrc`).
- i18n: FormatJS with ICU MessageFormat; literal `defaultMessage`
  only; sentence-case English strings.

## Common commands

```bash
pnpm install    # Install dependencies
pnpm check      # Type check with tsc
pnpm lint       # Run ESLint, stylelint and Prettier
pnpm format     # Fix what the linters can fix
pnpm test       # Run the unit tests
pnpm test:coverage  # Run them and check that they cover all logic
pnpm test:e2e   # Run the end-to-end tests (needs tools/dev-server start)
pnpm dev        # Serve the app on http://localhost:9900
tools/dev-server start   # Start the local Zulip server
```

## Status

Stage one: a SolidJS 2 client that logs in with dev login, lists
channels, shows channel, topic and DM narrows, updates live and
sends messages.

Research, design explorations and screenshots live in the separate
`zulip-new-frontend-research` repository, not here. This repository
holds only code and the documentation a Zulip client repository
normally has.
