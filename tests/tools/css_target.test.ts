// @vitest-environment node

import {build} from "vite";
import {expect, test} from "vitest";

import {css_minifier_options, css_target} from "../../tools/css_target.ts";

test("a build keeps light-dark(), which our color-scheme variable needs, without nesting", async () => {
    const result = await build({
        configFile: false,
        logLevel: "silent",
        css: {lightningcss: css_minifier_options},
        build: {
            write: false,
            cssTarget: css_target,
            rolldownOptions: {input: "tests/tools/nested_styles.css"},
        },
    });
    const styles = JSON.stringify(result);
    expect(styles).toContain("light-dark(");
    expect(styles).not.toContain("--lightningcss-");
    expect(styles).toContain(".outer .inner");
    expect(styles).not.toContain("&");
});
