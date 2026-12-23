---
paths:
  - "**/*.css"
---

# Writing CSS

Adapted from zulip/zulip `.claude/rules/css.md` (Apache-2.0).

- Use `em` units instead of `px` for values that must scale with the
  user's font size and line height settings.
- Write font sizes, and the sizes of icons, buttons, fields, avatars
  and rows, as `calc(var(--scaled-px) * 13)`. `--scaled-px` is 1px at
  the default setting. A plain `px` size ignores the setting, and a
  fixed step from the text's size, or a minimum in `px`, makes small
  text too small beside the rest, or too big. The space around and
  between things stays in `px`.
- `--base-font-size-px` is the size of the text itself, 15px at the
  default setting. Only the navbar and the server's own pages, whose
  text does not follow `--scaled-px` or the setting, step from it.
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
- Style sheets load in the order that the code first imports them, so
  moving a component can change which of two equal rules wins. A
  component that restyles another part's classes imports that part's
  style sheet before its own.
- Use logical properties (`margin-inline-start`, `inset-inline-end`,
  `text-align: start`), so that right-to-left languages mirror;
  stylelint refuses `left` and `right`. For transforms, multiply by
  `--inline-direction`.
- `src/server_pages/server_pages.css` styles pages that the Zulip
  server renders, with Zulip's own class names. It is a stylesheet of
  its own, so the app's components can't use it.
