// Renders formulas in the client's own rendering of messages, with
// KaTeX as the server does. KaTeX is large, so it loads once the user
// writes a formula.

import type * as katex_module from "katex";
import type {Accessor} from "solid-js";
import {createEffect} from "solid-js";

import {escape_html} from "../util.ts";

let katex: typeof katex_module | undefined;

// Whether the content may hold a formula: $$x$$, or a math block.
function may_contain_tex(content: string): boolean {
    return /\$\$|^[>\s]*(?:~{3,}|`{3,}) *\{?\.?math\b/m.test(content);
}

export async function load_tex_renderer(): Promise<void> {
    katex ??= await import("katex");
}

// Loads KaTeX for the message being written, so that it is there when
// the message is sent.
export function use_tex_renderer(content: Accessor<string>): void {
    createEffect(
        () => may_contain_tex(content()),
        (needed) => {
            if (!needed) {
                return;
            }
            void (async () => {
                try {
                    await load_tex_renderer();
                } catch {
                    // The server renders the formula then.
                }
            })();
        },
    );
}

// As handleTex in Zulip's markdown.ts. Undefined until KaTeX has
// loaded.
export function render_inline_tex(tex: string, full_match: string): string | undefined {
    if (katex === undefined) {
        return undefined;
    }
    try {
        return katex.renderToString(tex);
    } catch (error) {
        if (error instanceof katex.ParseError) {
            return `<span class="tex-error">${escape_html(full_match)}</span>`;
        }
        throw error;
    }
}

// As wrap_tex in Zulip's fenced_code.ts.
export function render_tex_block(tex: string): string | undefined {
    if (katex === undefined) {
        return undefined;
    }
    try {
        return `<p>${katex.renderToString(tex, {displayMode: true})}</p>`;
    } catch (error) {
        if (error instanceof katex.ParseError) {
            return `<p><span class="tex-error">${escape_html(tex)}</span></p>`;
        }
        throw error;
    }
}
