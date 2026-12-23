---
paths:
  - "**/*.css"
---

# Writing CSS

Adapted from zulip/zulip `.claude/rules/css.md` (Apache-2.0).

- Use `em` units instead of `px` for values that must scale with the
  user's font size and line height settings.
- Write font sizes, and widths that hold text, from
  `--base-font-size-px`, which is 15px at the default setting:
  `calc(var(--base-font-size-px) - 2px)`. A plain `px` size ignores
  the setting.
- Write the sizes of icons, buttons, fields, avatars and rows as
  `calc(var(--scaled-px) * 26)`. `--scaled-px` is 1px at the default
  setting. The space around and between things stays in `px`.
- For layouts that depend on the window's width, use
  `@container app (width < 51.2em)` instead of `@media`, so that
  larger text gets more room. The `em` there is the app's font size.
- Colors come from named CSS variables, defined with `hsl()`. No hex,
  named or `rgb()` colors outside the palette definition. Dark theme
  overrides colors only.
- What has no surface at rest, such as icon buttons and list rows, takes
  its states from `--color-background-quiet-hover`,
  `--color-background-quiet-pressed` and
  `--color-background-quiet-selected`. Shadows are for what floats, such
  as menus and dialogs.
- Review CSS for redundant rules: rules immediately overridden by a
  more specific selector, duplicated selector lists, or overrides
  that scoping (for example `:not()`) would remove.
- Check change scope: `git grep` every class you touch and check
  every component that uses it. Prefer scoped overrides over editing
  shared rules.
- Use class or ID selectors, not bare tag or attribute selectors.
- Kebab-case class names that are unique and greppable.
- No `style=` attributes except for dynamic values such as channel
  colors.
- Animate only cheap properties (transform, opacity). Load nothing
  from external URLs.
- The shared controls' styles are in `@layer shared`, so a component's
  own class overrides them whatever the order the files load in. Set
  a dialog's width with `--dialog-width`. Override layout, such as
  margins and width, not colors or sizes: those make controls differ
  between parts of the app.
- An overlay with an accent of its own sets `--color-accent` and the
  variables next to it on its root, as `settings_theme.css` does for
  settings. Shared controls inside it then follow, so do not give it
  copies of them.
- Use logical properties (`margin-inline-start`, `inset-inline-end`,
  `text-align: start`), so that right-to-left languages mirror;
  stylelint refuses `left` and `right`. For transforms, multiply by
  `--inline-direction`.
- `src/server_pages/server_pages.css` styles pages that the Zulip
  server renders, with Zulip's own class names. It is a stylesheet of
  its own, so the app's components can't use it.
