// The first browsers with light-dark(). For older ones, the minifier
// would replace it with variables that need each color-scheme to be
// written out, and ours is a variable.
export const css_target = ["chrome123", "edge123", "firefox120", "safari17.5", "ios17.5"];

// Browsers find the elements of nested rules more slowly, so the
// minifier writes them as plain ones, whatever the target. The number
// is Features.Nesting of lightningcss, which Vite does not export.
export const css_minifier_options = {include: 1};
