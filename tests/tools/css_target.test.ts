// @vitest-environment node

import {build} from "vite";
import {expect, test} from "vitest";

import {css_target} from "../../tools/css_target.ts";

test("a build keeps light-dark(), which our color-scheme variable needs", async () => {
    const result = await build({
        configFile: false,
        logLevel: "silent",
        build: {
            write: false,
            cssTarget: css_target,
            rolldownOptions: {input: "src/styles/app_variables.css"},
        },
    });
    const styles = JSON.stringify(result);
    expect(styles).toContain("light-dark(");
    expect(styles).not.toContain("--lightningcss-");
});
