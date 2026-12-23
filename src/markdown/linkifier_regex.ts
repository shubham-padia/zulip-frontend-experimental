// Linkifier patterns, which are written for the server's re2. As
// Zulip's web app, the client runs them with re2js: unlike the
// browser's own regular expressions, it never takes exponential time.
// With those, a pattern that is fine on the server, such as
// "([a-z]+-?)+[0-9]+", would let the text of a message or topic freeze
// the page. re2js is large, so it loads once there is a linkifier.

import type {Matcher, RE2JS} from "re2js";
import {createEffect} from "solid-js";

import {use_app} from "../state/app_context.ts";

let engine: typeof RE2JS | undefined;

export async function load_linkifier_engine(): Promise<void> {
    engine ??= (await import("re2js")).RE2JS;
}

// Loads re2js if the organization has linkifiers, for what the user is
// about to write or paste.
export function use_linkifier_engine(): void {
    const {state} = use_app();
    createEffect(
        () => state.realm_linkifiers.length > 0,
        (needed) => {
            if (!needed) {
                return;
            }
            void (async () => {
                try {
                    await load_linkifier_engine();
                } catch {
                    // The server links the text then.
                }
            })();
        },
    );
}

// By pattern. An organization has few, and compiling them takes long
// next to matching them. Undefined for one that re2js cannot read.
const compiled = new Map<string, RE2JS | undefined>();

// The pattern with the boundaries that the server adds around it: its
// first group is what comes before the text to link, its second the
// text, and its last what comes after. As compile_linkifier in Zulip's
// linkifiers.ts, which must match prepare_linkifier_pattern in
// zerver/lib/markdown/__init__.py. Undefined if re2js cannot read the
// pattern, or has not loaded.
export function bounded_linkifier_regex(pattern: string): RE2JS | undefined {
    if (engine === undefined) {
        return undefined;
    }
    if (!compiled.has(pattern)) {
        let regex: RE2JS | undefined;
        try {
            regex = engine.compile(
                String.raw`(^|\s|\x{0085}|\pZ|['"(,:<])(${pattern})($|[^\pL\pN])`,
            );
        } catch {
            // Only the server knows what it matches.
        }
        compiled.set(pattern, regex);
    }
    return compiled.get(pattern);
}

// The text of each named group that took part in the match.
export function named_groups(matcher: Matcher): Record<string, string> {
    const groups: Record<string, string> = {};
    for (const [name, text] of Object.entries(matcher.getNamedGroups())) {
        if (text !== null) {
            groups[name] = text;
        }
    }
    return groups;
}
