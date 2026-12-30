// @ts-check

import js from "@eslint/js";
import confusingBrowserGlobals from "confusing-browser-globals";
import {defineConfig} from "eslint/config";
import prettier from "eslint-config-prettier";
import formatjs from "eslint-plugin-formatjs";
import * as importX from "eslint-plugin-import-x";
import promise from "eslint-plugin-promise";
import solid from "eslint-plugin-solid/configs/v2";
import unicorn from "eslint-plugin-unicorn";
import globals from "globals";
import tseslint from "typescript-eslint";

// Adapted from zulip/zulip's eslint.config.js (Apache-2.0). Keep the
// shared rules in sync with it; only rules for tools this repository
// does not use (jQuery, Astro, MDX) are left out.
export default defineConfig(
    {
        // This is intended for generated files and local checkouts.
        // For our source code, instead of adding files here, consider
        // using specific eslint-disable comments in the files themselves.
        ignores: [
            "**/.pnpm-store",
            "build",
            "coverage",
            "dist",
            "playwright-report",
            "restyle-tools",
            "test-results",
            "third",
            "wt",
            "zulip-restyle",
        ],
    },
    js.configs.recommended,
    importX.flatConfigs.recommended,
    unicorn.configs.recommended,
    promise.configs["flat/recommended"],
    prettier,
    tseslint.configs.strictTypeChecked,
    tseslint.configs.stylisticTypeChecked,
    {
        files: ["**/*.{,[cm]}ts{,x}"],
        extends: [importX.flatConfigs.typescript],
        rules: {
            "unicorn/no-useless-template-literals": "off",
            "@typescript-eslint/no-unnecessary-template-expression": "error",
            "unicorn/require-array-sort-compare": "off",
            "@typescript-eslint/require-array-sort-compare": "error",
        },
    },
    {
        plugins: {
            formatjs,
        },
        linterOptions: {
            reportUnusedDisableDirectives: true,
        },
        languageOptions: {
            ecmaVersion: "latest",
            parserOptions: {
                projectService: true,
                tsConfigRootDir: import.meta.dirname,
                warnOnUnsupportedTypeScriptVersion: false,
            },
        },
        settings: {
            formatjs: {
                additionalFunctionNames: ["$t", "$t_html", "$t_parts", "$t_jsx"],
            },
        },
        rules: {
            "@typescript-eslint/consistent-return": "error",
            "@typescript-eslint/consistent-type-assertions": ["error", {assertionStyle: "never"}],
            "@typescript-eslint/consistent-type-definitions": ["error", "type"],
            "@typescript-eslint/consistent-type-imports": "error",
            "@typescript-eslint/explicit-function-return-type": ["error", {allowExpressions: true}],
            "@typescript-eslint/member-ordering": "error",
            "@typescript-eslint/method-signature-style": "error",
            "@typescript-eslint/no-loop-func": "error",
            "@typescript-eslint/no-misused-spread": "off",
            "@typescript-eslint/no-non-null-assertion": "off",
            "@typescript-eslint/no-restricted-imports": [
                "error",
                {paths: [{name: "zod", message: "Use zod/mini."}]},
            ],
            "@typescript-eslint/no-unnecessary-condition": "off",
            "@typescript-eslint/no-unnecessary-qualifier": "error",
            "@typescript-eslint/no-unused-vars": [
                "error",
                {args: "all", argsIgnorePattern: "^_", ignoreRestSiblings: true},
            ],
            "@typescript-eslint/no-use-before-define": [
                "error",
                {functions: false, variables: false},
            ],
            "@typescript-eslint/parameter-properties": "error",
            "@typescript-eslint/prefer-optional-chain": "off", // https://github.com/typescript-eslint/typescript-eslint/issues/11840
            "@typescript-eslint/promise-function-async": "error",
            "@typescript-eslint/restrict-plus-operands": ["error", {}],
            "@typescript-eslint/restrict-template-expressions": ["error", {}],
            "array-callback-return": "error",
            "arrow-body-style": "error",
            curly: "error",
            eqeqeq: "error",
            "formatjs/enforce-default-message": ["error", "literal"],
            "formatjs/enforce-placeholders": [
                "error",
                {ignoreList: ["b", "code", "em", "i", "kbd", "p", "strong"]},
            ],
            "formatjs/no-id": "error",
            "guard-for-in": "error",
            "import-x/extensions": ["error", "ignorePackages"],
            "import-x/first": "error",
            "import-x/newline-after-import": "error",
            "import-x/no-cycle": ["error", {ignoreExternal: true}],
            "import-x/no-duplicates": "error",
            "import-x/no-self-import": "error",
            "import-x/no-unresolved": "off",
            "import-x/no-useless-path-segments": "error",
            "import-x/order": [
                "error",
                {alphabetize: {order: "asc"}, "newlines-between": "always"},
            ],
            "import-x/unambiguous": "error",
            "lines-around-directive": "error",
            "new-cap": "error",
            "no-alert": "error",
            "no-bitwise": "error",
            "no-caller": "error",
            "no-constant-condition": ["error", {checkLoops: false}],
            "no-else-return": "error",
            "no-eval": "error",
            "no-implicit-coercion": "error",
            "no-label-var": "error",
            "no-labels": "error",
            "no-multi-str": "error",
            "no-new-func": "error",
            "no-new-wrappers": "error",
            "no-object-constructor": "error",
            "no-octal-escape": "error",
            "no-plusplus": "error",
            "no-proto": "error",
            "no-restricted-globals": ["error", ...confusingBrowserGlobals],
            "no-restricted-properties": [
                "error",
                {
                    object: "URL",
                    property: "parse",
                    message: "Our oldest supported browsers have only URL.canParse.",
                },
            ],
            "no-return-assign": "error",
            "no-script-url": "error",
            "no-self-compare": "error",
            "no-undef": "error",
            "no-undef-init": "error",
            "no-unneeded-ternary": ["error", {defaultAssignment: false}],
            "no-useless-concat": "error",
            "no-var": "error",
            "object-shorthand": ["error", "always", {avoidExplicitReturnArrows: true}],
            "one-var": ["error", "never"],
            "prefer-arrow-callback": "error",
            "prefer-const": ["error", {ignoreReadBeforeAssign: true}],
            "promise/no-promise-in-callback": "off",
            "promise/prefer-await-to-then": ["error", {strict: true}],
            radix: "error",
            "sort-imports": ["error", {ignoreDeclarationSort: true}],
            "spaced-comment": ["error", "always", {markers: ["/"]}],
            strict: "error",
            "unicorn/consistent-boolean-name": "off",
            "unicorn/consistent-class-member-order": "off",
            "unicorn/consistent-function-scoping": "off",
            "unicorn/dom-node-dataset": "off",
            "unicorn/filename-case": "off",
            "unicorn/max-nested-calls": "off",
            "unicorn/name-replacements": "off",
            "unicorn/no-asterisk-prefix-in-documentation-comments": "off",
            "unicorn/no-await-expression-member": "off",
            "unicorn/no-break-in-nested-loop": "off",
            "unicorn/no-declarations-before-early-exit": "off",
            "unicorn/no-duplicate-if-branches": "off",
            "unicorn/no-negated-condition": "off",
            "unicorn/no-null": "off",
            "unicorn/no-process-exit": "off",
            "unicorn/no-this-outside-of-class": "off",
            "unicorn/no-top-level-assignment-in-function": "off",
            "unicorn/no-top-level-side-effects": "off",
            "unicorn/no-unnecessary-parameters": "off",
            "unicorn/no-useless-undefined": "off",
            "unicorn/numeric-separators-style": "off",
            "unicorn/prefer-boolean-return": "off",
            "unicorn/prefer-combined-guards": "off",
            "unicorn/prefer-continue": "off",
            "unicorn/prefer-dom-node-html-methods": "off",
            "unicorn/prefer-early-return": "off",
            "unicorn/prefer-includes-over-repeated-comparisons": "off",
            "unicorn/prefer-global-this": "off",
            "unicorn/prefer-https": "off",
            // Our oldest supported browsers have no helpers of
            // iterators. The "lib" of tsconfig.json leaves them out,
            // so that no-unsafe-call reports their use.
            "unicorn/prefer-iterator-concat": "off",
            "unicorn/prefer-iterator-helpers": "off",
            "unicorn/prefer-iterator-to-array": "off",
            "unicorn/prefer-iterator-to-array-at-end": "off",
            "unicorn/prefer-iterator-zip": "off",
            "unicorn/prefer-minimal-ternary": "off",
            "unicorn/prefer-number-coercion": "off",
            "unicorn/prefer-private-class-fields": "off",
            "unicorn/prefer-simple-condition-first": "off",
            "unicorn/prefer-smaller-scope": "off", // https://github.com/sindresorhus/eslint-plugin-unicorn/issues/3954
            "unicorn/prefer-string-raw": "off",
            "unicorn/prefer-ternary": "off",
            "unicorn/prefer-top-level-await": "off",
            "unicorn/prevent-abbreviations": "off",
            "unicorn/single-line-block-comment-style": "off",
            "unicorn/switch-case-braces": "off",
            "valid-typeof": ["error", {requireStringLiterals: true}],
            yoda: "error",
        },
    },
    {
        ignores: ["**/*.cts", "**/*.mts", "**/*.ts", "**/*.tsx"],
        extends: [tseslint.configs.disableTypeChecked],
        rules: {
            "@typescript-eslint/consistent-type-imports": "off",
            "@typescript-eslint/explicit-function-return-type": "off",
            "@typescript-eslint/no-require-imports": "off",
            "consistent-return": "error",
            "dot-notation": "error",
            "no-implied-eval": "error",
            "no-throw-literal": "error",
        },
    },
    {
        files: ["**/*.d.ts"],
        rules: {
            "import-x/unambiguous": "off",
        },
    },
    {
        ignores: ["src/**", "tests/**"],
        languageOptions: {
            globals: globals.node,
        },
    },
    {
        // End-to-end tests run in Node, and pass functions to the page.
        files: ["e2e/**"],
        languageOptions: {
            globals: {...globals.node, ...globals.browser},
        },
    },
    {
        files: ["tests/**"],
        languageOptions: {
            globals: globals.browser,
        },
    },
    {
        files: ["src/**"],
        languageOptions: {
            globals: globals.browser,
        },
        rules: {
            "no-console": "error",
        },
    },
    {
        files: ["src/**"],
        // @ts-expect-error -- The plugin's rule types are narrower than
        // ESLint's, though its rules are plain ESLint rules.
        extends: [solid],
        rules: {
            // Off as it reports async event handlers and our own
            // hooks. The unit tests fail on Solid's own report of a
            // read that is not tracked instead, which is exact: see
            // tests/support/solid_diagnostics.ts.
            "solid/reactivity": "off",
            "solid/components-return-once": "error",
            "solid/no-boolean-enumerated-attribute": "error",
            "solid/prefer-for": "error",
            "solid/prefer-onSettled-for-side-effects": "error",
            "solid/prefer-structured-class": "error",
        },
    },
);
