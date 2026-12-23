---
paths:
  - "src/**"
---

# Manual testing for UI changes

Adapted from zulip/zulip `.claude/rules/ui-testing.md` (Apache-2.0).
**This checklist is blocking, not advisory.** Every applicable item
must be verified before a UI change is ready.

## Visual appearance

- Is the new UI consistent with similar elements (alignment, spacing,
  fonts, colors, sizes)? Compare with the closest existing analogues.
- Is alignment correct vertically and horizontally? Measure with
  `getBoundingClientRect()` when in doubt; don't eyeball it.
- Does every state look right: hover, active, disabled, focused,
  selected, empty, overflowing?
- Did the change affect other parts of the UI? `git grep` shared
  selectors and show pixel-precise before/after screenshots.
- Check light and dark themes when colors, contrast or theme-dependent
  imagery could change.

## Responsiveness and internationalization

- Check 1920px, 1280px, tablet and 480px widths, and widths between.
- Would it break if strings were 1.5x longer than English? Half as
  long? Right-to-left?
- Does it scale with the user's font size and line height settings?

## Functionality

- Do live updates from server events work?
- Does keyboard navigation work, including tabbing and shortcuts?
- Do screen readers get sensible labels and roles? Follow level AA of
  [WCAG 2.2](https://www.w3.org/TR/WCAG22/), as Zulip does.
- For the message view, try channel, topic, direct message and
  Combined feed narrows.
- For compose, test channel messages and direct messages.
- If permissions matter, test as a user with and without them.
- Feature interactions: overlapping banners, resolved topics, muted
  or collapsed messages.
- Data edge cases: empty lists, very long names, one item versus
  hundreds, special characters.
