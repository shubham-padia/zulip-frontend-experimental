---
name: self-review
description: "Self-review checklist. Use when you believe a branch is complete, before presenting the work or opening a PR."
---

<!-- Adapted from zulip/zulip .claude/skills/self-review (Apache-2.0). -->

# Self-review checklist

Before finalizing, verify:

- [ ] The work addresses every point in the request or issue
- [ ] Lint, type checks and all relevant tests pass locally, in every
      commit
- [ ] Code follows existing patterns and `AGENTS.md` and `docs/agents/rules/`
- [ ] Names (functions, variables, tests) are clear and greppable
- [ ] Commit messages, comments and PR description are well done
- [ ] Each commit is a minimal coherent idea
- [ ] No debugging code or unnecessary comments remain
- [ ] Types are complete and correct, with no type assertions
- [ ] Server payloads are validated with `zod/mini`
- [ ] Only documented API endpoints are used, gated by
      `zulip_feature_level` where needed
- [ ] The UI updates live from events, not only on reload
- [ ] User-facing strings are tagged for translation
- [ ] User-facing error messages are clear and actionable
- [ ] The manual UI checklist (`docs/agents/rules/ui-testing.md`) passes
      for visual changes, with before/after screenshots
- [ ] No secrets or credentials are hardcoded
- [ ] Documentation is updated if behavior changes
- [ ] Refactoring is complete (`git grep` for remaining occurrences)
- [ ] Security audit: check for XSS wherever HTML is inserted
