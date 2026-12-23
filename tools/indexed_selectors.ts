// Browsers look up the style rules for an element by the class, id or
// tag in the last part of each selector. A selector that ends in a
// list, as in `:is(.a, .b):hover`, has none, so that the browser tries
// it on every element of the page. This is how the minifier writes
// rules nested in `.a, .b {}`, so the build writes such lists out, as
// `.a:hover, .b:hover`.

import {selectorSpecificity} from "@csstools/selector-specificity";
import postcss from "postcss";
import type {Node, Selector} from "postcss-selector-parser";
import selector_parser from "postcss-selector-parser";
import type {Plugin} from "vite";

function parse_selector(text: string): Selector {
    return selector_parser().astSync(text).first;
}

function has_combinator(nodes: readonly Node[]): boolean {
    return nodes.some((node) => node.type === "combinator");
}

function specificity_key(selector: Selector): string {
    const {a, b, c} = selectorSpecificity(selector);
    return [a, b, c].join(",");
}

// The selectors that together mean the same as this one. Selectors
// that have no such list, or whose parts differ in specificity, which
// :is() would raise to the highest, stay as they are.
function write_out_list(selector: Selector): string[] {
    const {nodes} = selector;
    const unchanged = [selector.toString().trim()];
    const last_part = nodes.slice(nodes.findLastIndex((node) => node.type === "combinator") + 1);
    const before = nodes.slice(0, nodes.length - last_part.length);
    if (last_part.some((node) => ["class", "id", "tag"].includes(node.type))) {
        return unchanged;
    }
    const list_index = last_part.findIndex(
        (node) => node.type === "pseudo" && node.value === ":is",
    );
    const list = last_part[list_index];
    if (list?.type !== "pseudo") {
        return unchanged;
    }
    const conditions_before = last_part.slice(0, list_index);
    // `.a :is(.b .c)` also finds a .c in an .a in a .b.
    const is_whole_start = before.length === 0 && conditions_before.length === 0;
    if (
        new Set(list.nodes.map((option) => specificity_key(option))).size !== 1 ||
        (!is_whole_start && list.nodes.some((option) => has_combinator(option.nodes))) ||
        // A tag goes first.
        (conditions_before.length > 0 &&
            list.nodes.some((option) => option.nodes.some((node) => node.type === "tag"))) ||
        // An unknown pseudo-class would make the whole rule invalid,
        // where :is() leaves it out.
        /:-|::/.test(list.toString())
    ) {
        return unchanged;
    }
    const after = last_part.slice(list_index + 1).join("");
    return list.nodes.flatMap((option) =>
        write_out_list(
            parse_selector(
                [...before, ...conditions_before, option.toString().trim(), after].join(""),
            ),
        ),
    );
}

export function index_selectors(css: string): string {
    const root = postcss.parse(css);
    root.walkRules(/:is\(/, (rule) => {
        const selectors = selector_parser().astSync(rule.selector).nodes;
        const written_out = selectors.flatMap((selector) => write_out_list(selector));
        if (written_out.length > selectors.length) {
            rule.selector = written_out.join(",");
        }
    });
    return root.toString();
}

export function indexed_selectors(): Plugin {
    return {
        name: "indexed-selectors",
        apply: "build",
        enforce: "post",
        generateBundle(_options, bundle) {
            for (const file of Object.values(bundle)) {
                if (file.type === "asset" && file.fileName.endsWith(".css")) {
                    file.source = index_selectors(file.source.toString());
                }
            }
        },
    };
}
