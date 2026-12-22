// @ts-check

/** @type {import("stylelint").Config} */
export default {
    extends: ["stylelint-config-standard"],
    plugins: ["stylelint-high-performance-animation"],
    rules: {
        // Disable standard rules we don't comply with
        "comment-empty-line-before": null,
        "declaration-empty-line-before": null,

        // Limit language features
        "color-no-hex": true,
        "color-named": "never",
        "declaration-property-value-disallowed-list": {
            // thin/medium/thick is under-specified, please use pixels
            "/^(border(-top|-right|-bottom|-left)?|outline)(-width)?$/": [
                /\b(thin|medium|thick)\b/,
            ],
            // no quotation marks around grid-area; use
            // `grid-area: my_area`, not `grid-area: "my_area"`
            "grid-area": [/".*"/],
            // Only to center; see property-disallowed-list.
            "/^(left|right)$/": [/^(?!50%$)/],
            "text-align": ["left", "right"],
        },
        // Logical properties, such as margin-inline-start, mirror in
        // right-to-left languages.
        "property-disallowed-list": [
            /^(scroll-)?(margin|padding)-(left|right)$/,
            /^border-(left|right)/,
            /^border-(top|bottom)-(left|right)-radius$/,
        ],
        "function-disallowed-list": [
            // We use hsl instead of rgb
            "rgb",
        ],
        "plugin/no-low-performance-animation-properties": [true, {ignore: "paint-properties"}],

        // CSS should have no dependencies on external resources
        "function-url-no-scheme-relative": true,
        "function-url-scheme-allowed-list": [
            "data", // Allow data URLs
        ],
    },
};
