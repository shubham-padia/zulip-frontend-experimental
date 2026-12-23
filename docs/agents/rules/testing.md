---
paths:
  - "tests/**"
---

# Testing philosophy

Adapted from zulip/zulip's testing docs and `.claude/rules/testing.md`
(Apache-2.0).

- Test against stable interfaces: Zulip API payloads in (register
  state, events, REST responses), user-visible behavior out. Avoid
  tests of internal helper signatures.
- `*.test.ts` runs without a page, which is much faster. A test there
  that needs one starts with `// @vitest-environment jsdom`, and
  `*.test.tsx`, for components, always has one.
- The suite must stay fast, or people stop running it. Each test file
  runs in a context of its own, where `window.location` cannot be
  replaced: mock `src/leave_page.ts` to see where the app went, and
  read `window.location.hash` for links within the app.
- Tests run offline. Build fixtures from the documented API
  (`zerver/openapi/zulip.yaml` examples), never a live server.
- Mock time explicitly; tests must be deterministic.
- Write a failing test first when fixing a bug, so test and code
  verify each other.
- Assert that state actually changed, not just that a call succeeded.
- Share the setup between a test of what works and the test of what
  must fail, best in one test that calls the function for each case.
  Otherwise the second may fail for another reason than the one it
  names.
- Cover error conditions, including `BAD_EVENT_QUEUE_ID`, rate limits
  and failed sends.
- Data and logic modules need 100% line coverage. `pnpm test:coverage`
  fails when a module that is not in `tools/coverage_exempt_files.ts`
  has a line that no test runs, or when one in it no longer needs to
  be there. Components may be listed there; test them for what they
  do, not for their lines.
- Keep the suite fast, so that nobody avoids running it.
- Flaky tests are priority bugs. Never skip a test to get green.
