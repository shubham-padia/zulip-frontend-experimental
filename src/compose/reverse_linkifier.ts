// Reverse linkifiers, as zulip/zulip's web/src/compose_ui.ts and
// linkifiers.ts (Apache-2.0): a pasted URL that a linkifier's URL
// template expands to becomes the linkifier's text for it, such as
// "#1234" for a link to issue 1234.

import {linkifier_regex} from "../markdown/linkifier_regex.ts";
import type {Linkifier} from "../state/types.ts";
import type {TemplateValue, UrlTemplate} from "../url_template.ts";
import {compile_url_template} from "../url_template.ts";

type ReverseLinkifier = {
    // The pattern with the boundaries the server adds around it.
    regex: RegExp;
    templates: UrlTemplate[];
    reverse_template: string;
};

const compiled = new WeakMap<readonly Linkifier[], ReverseLinkifier[]>();

// As compile_linkifier in Zulip's linkifiers.ts, which must match
// prepare_linkifier_pattern in zerver/lib/markdown/__init__.py.
function boundary_regex(pattern: string): RegExp | undefined {
    return linkifier_regex(
        String.raw`(^|\s|\x{0085}|\pZ|['"(,:<])(` + pattern + String.raw`)($|[^\pL\pN])`,
    );
}

function compile(linkifiers: readonly Linkifier[]): ReverseLinkifier[] {
    const cached = compiled.get(linkifiers);
    if (cached !== undefined) {
        return cached;
    }
    const result: ReverseLinkifier[] = [];
    for (const linkifier of linkifiers) {
        const reverse_template = linkifier.reverse_template;
        if (
            reverse_template === undefined ||
            reverse_template === null ||
            reverse_template === ""
        ) {
            continue;
        }
        const regex = boundary_regex(linkifier.pattern);
        if (regex === undefined) {
            continue;
        }
        try {
            const templates = [
                linkifier.url_template,
                ...(linkifier.alternative_url_templates ?? []),
            ].map((template) => compile_url_template(template));
            result.push({regex, templates, reverse_template});
        } catch {
            // A template that does not compile reverses nothing.
        }
    }
    compiled.set(linkifiers, result);
    return result;
}

// As expand_reverse_template in Zulip, and the function of the same
// name on the server: {name} is a value, and {{ and }} are braces.
// Undefined for a template that names a missing value.
export function expand_reverse_template(
    reverse_template: string,
    values: Record<string, TemplateValue>,
): string | undefined {
    const output: string[] = [];
    let index = 0;
    while (index < reverse_template.length) {
        if (reverse_template.startsWith("{{", index)) {
            output.push("{");
            index += 2;
        } else if (reverse_template.startsWith("}}", index)) {
            output.push("}");
            index += 2;
        } else if (reverse_template[index] === "{") {
            const end_index = reverse_template.indexOf("}", index + 1);
            const name = reverse_template.slice(index + 1, end_index);
            const value = end_index === -1 || name === "" ? undefined : values[name];
            if (value === undefined) {
                return undefined;
            }
            output.push(typeof value === "string" ? value : value.join(","));
            index = end_index + 1;
        } else {
            output.push(reverse_template.charAt(index));
            index += 1;
        }
    }
    return output.join("");
}

function reverse_linkify_segment(
    segment: string,
    reverse_linkifiers: readonly ReverseLinkifier[],
): string | null {
    for (const {regex, templates, reverse_template} of reverse_linkifiers) {
        for (const template of templates) {
            const values = template.match(segment);
            if (values === null) {
                continue;
            }
            const reversed_text = expand_reverse_template(reverse_template, values);
            if (reversed_text === undefined) {
                continue;
            }
            // The text must be what the linkifier links, and link
            // back to the same URL.
            const match = regex.exec(reversed_text);
            if (match === null) {
                continue;
            }
            const groups: Record<string, string> = {};
            const matched_groups = Object.entries(match.groups ?? {});
            for (const [name, value] of matched_groups) {
                if (value !== undefined) {
                    groups[name] = value;
                }
            }
            if (template.expand(groups) !== segment) {
                continue;
            }
            return reversed_text;
        }
    }
    return null;
}

// The text with each URL that a linkifier reverses replaced by the
// linkifier's text for it, or null if there is no such URL.
export function reverse_linkify_text(
    text: string,
    linkifiers: readonly Linkifier[],
): string | null {
    const reverse_linkifiers = compile(linkifiers);
    if (reverse_linkifiers.length === 0) {
        return null;
    }
    // The whitespace stays in the list, to join it back.
    const segments = text.split(/(\s+)/);
    let changed = false;
    for (const [index, segment] of segments.entries()) {
        if (segment.trim() === "") {
            continue;
        }
        const replacement = reverse_linkify_segment(segment, reverse_linkifiers);
        if (replacement !== null && replacement !== segment) {
            changed = true;
            segments[index] = replacement;
        }
    }
    return changed ? segments.join("") : null;
}
