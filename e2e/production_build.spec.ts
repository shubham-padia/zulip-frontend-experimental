// The other tests run a build that is not minified, for Solid's
// checks. The minifier rewrites the stylesheet, so this one compares
// what users get with it.

import {execFile} from "node:child_process";
import {promisify} from "node:util";

import type {Page} from "@playwright/test";
import {type PreviewServer, preview} from "vite";

import {CHANNEL, expect, open_topic, test, unique_topic} from "./fixtures.ts";
import {send_channel_message} from "./zulip_api.ts";

test.use({user_email: "shiva@zulip.com", viewport: {width: 1300, height: 800}});

const port = 9951;
const production_url = `http://localhost:${port}/`;
const build_dir = `build/production-${port}`;

// The parts of the app to compare.
const parts = [
    ".app-navbar",
    ".app-left-column",
    ".left-sidebar-row",
    ".left-sidebar-section-toggle",
    ".app-sheet",
    ".app-main-column",
    ".recipient-header",
    ".message-row",
    ".message-content",
    ".compose-bar-field",
    ".compose-new-dm-button",
    ".app-right-column",
    ".user-filter",
    ".buddy-row",
];

type Look = {
    // Each color variable, as pixels over white and over black.
    colors: Record<string, number[]>;
    parts: Record<string, Record<string, string | number[]> | undefined>;
};

let server: PreviewServer;

test.beforeAll(async () => {
    test.setTimeout(120_000);
    await promisify(execFile)("node_modules/.bin/vite", ["build", "--outDir", build_dir], {
        env: {...process.env, NODE_ENV: "production"},
    });
    server = await preview({
        build: {outDir: build_dir},
        preview: {port, strictPort: true},
        logLevel: "error",
    });
});

test.afterAll(async () => {
    await server.close();
});

// Colors compare as pixels, since the minifier writes the same color in
// other words.
async function read_look(page: Page): Promise<Look> {
    return page.evaluate((selectors) => {
        const context = document.createElement("canvas").getContext("2d", {
            willReadFrequently: true,
        })!;
        const pixels = (color: string): number[] =>
            ["white", "black"].flatMap((background) => {
                for (const fill of [background, color]) {
                    context.fillStyle = fill;
                    context.fillRect(0, 0, 1, 1);
                }
                return [...context.getImageData(0, 0, 1, 1).data.slice(0, 3)];
            });

        const names = new Set<string>();
        const add_names = (rules: CSSRuleList): void => {
            for (const rule of rules) {
                if (rule instanceof CSSStyleRule) {
                    for (const name of rule.style) {
                        if (name.startsWith("--color-")) {
                            names.add(name);
                        }
                    }
                }
                if ("cssRules" in rule && rule.cssRules instanceof CSSRuleList) {
                    add_names(rule.cssRules);
                }
            }
        };
        for (const sheet of document.styleSheets) {
            add_names(sheet.cssRules);
        }

        const colors: Look["colors"] = {};
        for (const [place, parent] of [
            ["page", document.body],
            ["frame", document.querySelector(".frame-colors")!],
        ] as const) {
            const probe = document.createElement("span");
            parent.append(probe);
            for (const name of names) {
                probe.style.color = `var(${name})`;
                colors[`${place} ${name}`] = pixels(getComputedStyle(probe).color);
            }
            probe.remove();
        }

        const found: Look["parts"] = {};
        for (const selector of selectors) {
            const element = document.querySelector(selector);
            if (element === null) {
                found[selector] = undefined;
                continue;
            }
            const style = getComputedStyle(element);
            // Not its position: other tests' messages move the sidebar's
            // rows between the two readings.
            const {width, height} = element.getBoundingClientRect();
            found[selector] = {
                color: pixels(style.color),
                background_color: pixels(style.backgroundColor),
                border_color: pixels(style.borderTopColor),
                border_width: style.borderWidth,
                // Its start corner is square where the open channel is
                // the last row in view, which moves with the rows.
                border_radius:
                    selector === ".app-sheet" ? style.borderStartEndRadius : style.borderRadius,
                font: `${style.fontSize} ${style.fontWeight} ${style.fontFamily}`,
                padding: style.padding,
                size: [width, height],
            };
        }
        return {colors, parts: found};
    }, parts);
}

// Rounding differs by a step or two.
function differences(expected: Look, actual: Look): string[] {
    const found: string[] = [];
    const compare = (name: string, a: unknown, b: unknown): void => {
        const is_same =
            Array.isArray(a) && Array.isArray(b)
                ? a.length === b.length &&
                  a.every((value, index) => Math.abs(Number(value) - Number(b[index])) <= 2)
                : a === b;
        if (!is_same) {
            found.push(`${name}: ${JSON.stringify(a)}, in production ${JSON.stringify(b)}`);
        }
    };
    for (const [name, value] of Object.entries(expected.colors)) {
        compare(name, value, actual.colors[name]);
    }
    for (const [selector, part = {}] of Object.entries(expected.parts)) {
        for (const [property, value] of Object.entries(part)) {
            compare(`${selector} ${property}`, value, actual.parts[selector]?.[property]);
        }
    }
    return found;
}

for (const theme of ["light", "dark"] as const) {
    test(`the production build looks as the development one in the ${theme} theme`, async ({
        page,
        context,
        me,
        othello,
    }) => {
        const topic = unique_topic(`production ${theme}`);
        await send_channel_message(othello, {channel: CHANNEL, topic}, "A message.");
        await page.emulateMedia({colorScheme: theme, reducedMotion: "reduce"});
        await open_topic(page, me, topic);
        const production_page = await context.newPage();
        await production_page.emulateMedia({colorScheme: theme, reducedMotion: "reduce"});
        await production_page.goto(production_url + new URL(page.url()).hash);
        const looks: Look[] = [];
        for (const current_page of [page, production_page]) {
            await expect(current_page.getByText("A message.")).toBeVisible();
            await expect(current_page.locator(".buddy-row").first()).toBeVisible();
            looks.push(await read_look(current_page));
        }
        const [development, production] = looks;
        expect(Object.keys(development!.colors).length).toBeGreaterThan(100);
        expect(Object.values(development!.parts)).not.toContain(undefined);
        expect(differences(development!, production!)).toEqual([]);
    });
}
