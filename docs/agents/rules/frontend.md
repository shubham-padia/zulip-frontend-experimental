---
paths:
  - "src/**"
  - "tests/**"
---

# Frontend code

Adapted from zulip/zulip `.claude/rules/frontend.md` (Apache-2.0).

- TypeScript only. Use `const` or `let`, never `var`.
- Prefer modern ECMAScript primitives over lodash, keeping in mind
  the supported browsers (`baseline widely available`).
- No inline event handler attributes; use the framework's event
  bindings or delegation.
- Guard DOM access so code also runs in the Node unit-test
  environment. Check that an element exists before using it.
- Use class or ID selectors, not bare tag or attribute selectors. If
  no suitable class exists, add one.
- Validate every server payload (register state, events, REST
  responses) with `zod/mini` schemas at the boundary.
- Stores are updated only from the event dispatcher. UI code reads
  stores; it never patches server data directly, except for local
  echo, which is reconciled with the server's copy.
- Tag every user-facing string for translation with a literal
  `defaultMessage`. Never concatenate translated fragments.
- Escape user-supplied text. Insert raw HTML only for server-rendered
  `rendered_content` and HTML-safe translation helpers.
