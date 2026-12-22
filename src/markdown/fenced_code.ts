// Code blocks, quotes and spoilers in fences, as zulip/zulip's
// web/src/fenced_code.ts (Apache-2.0). This supports arbitrarily
// nested blocks, and closes blocks that miss a closing fence.

import pygments_data from "../typeahead/pygments_data.json";
import {escape_html} from "../util.ts";

type Handler = {
    handle_line: (line: string) => void;
    done: () => void;
};

export type FencedCodeOptions = {
    // Stores safe HTML, returning a placeholder for it that the
    // Markdown parser passes through.
    stash: (html: string) => string;
    // The HTML of a math block. Throws where only the server can render
    // it.
    render_tex: (tex: string) => string;
};

const languages: Record<string, {priority: number; pretty_name: string} | undefined> =
    pygments_data.langs;

// See the backend's fenced_code.py for the associated regex.
export const fence_re = new RegExp(
    "^(~{3,}|`{3,})" + // Opening fence
        "[ ]*" + // Spaces
        "(" +
        "\\{?\\.?" +
        "([a-zA-Z0-9_+-./#]*)" + // Language
        "\\}?" +
        ")" +
        "[ ]*" + // Spaces
        "(" +
        "\\{?\\.?" +
        "([^~`]*)" + // Header (see fenced_code.py)
        "\\}?" +
        ")" +
        "$",
);

export function wrap_code(code: string, lang?: string): string {
    let header = '<div class="codehilite"><pre><span></span><code>';
    // Mimics the backend logic of adding a data-attribute
    // (data-code-language) to know what Pygments language was used
    // to highlight this code block.
    if (lang !== undefined && lang !== "") {
        const code_language = languages[lang]?.pretty_name ?? lang;
        header = `<div class="codehilite" data-code-language="${escape_html(
            code_language,
        )}"><pre><span></span><code>`;
    }
    // Trim trailing \n until there's just one left. This mirrors how
    // Pygments handles code input.
    return header + escape_html(code.replaceAll(/^\n+|\n+$/g, "")) + "\n</code></pre></div>";
}

function wrap_quote(text: string): string {
    // Prefix each quoted line with >.
    return text
        .split("\n")
        .map((line) => "> " + line)
        .join("\n");
}

function wrap_spoiler(header: string, text: string, stash: (html: string) => string): string {
    const header_div_open_html = '<div class="spoiler-block"><div class="spoiler-header">';
    const end_header_start_content_html = '</div><div class="spoiler-content" aria-hidden="true">';
    const footer_html = "</div></div>";

    const output = [
        stash(header_div_open_html),
        header,
        stash(end_header_start_content_html),
        text,
        stash(footer_html),
    ];
    return output.join("\n\n");
}

export function process_fenced_code(content: string, options: FencedCodeOptions): string {
    const input = content.split("\n");
    const output: string[] = [];
    const handler_stack: Handler[] = [];

    function consume_line(output_lines: string[], line: string): void {
        const match = fence_re.exec(line);
        if (match) {
            const fence = match[1]!;
            const lang = match[3]!;
            const header = match[5]!;
            handler_stack.push(handler_for_fence(output_lines, fence, lang, header));
        } else {
            output_lines.push(line);
        }
    }

    function handler_for_fence(
        output_lines: string[],
        fence: string,
        lang: string,
        header: string,
    ): Handler {
        // The language is ignored except for quote, math and spoiler,
        // as we don't do syntax highlighting.
        const lines: string[] = [];
        function handle_line(line: string, add: () => void): void {
            if (line === fence) {
                handler.done();
            } else {
                add();
            }
        }
        function finish(...new_lines: string[]): void {
            output_lines.push("", ...new_lines, "");
            handler_stack.pop();
        }

        let handler: Handler;
        switch (lang) {
            case "quote": {
                handler = {
                    handle_line(line) {
                        handle_line(line, () => {
                            consume_line(lines, line);
                        });
                    },
                    done() {
                        finish(wrap_quote(lines.join("\n")));
                    },
                };

                break;
            }
            case "math": {
                handler = {
                    handle_line(line) {
                        handle_line(line, () => {
                            lines.push(line);
                        });
                    },
                    done() {
                        finish(options.stash(options.render_tex(lines.join("\n"))));
                    },
                };

                break;
            }
            case "spoiler": {
                handler = {
                    handle_line(line) {
                        handle_line(line, () => {
                            lines.push(line);
                        });
                    },
                    done() {
                        finish(wrap_spoiler(header, lines.join("\n"), options.stash));
                    },
                };

                break;
            }
            default: {
                handler = {
                    handle_line(line) {
                        handle_line(line, () => {
                            lines.push(line.trimEnd());
                        });
                    },
                    done() {
                        // Insert safe HTML that is passed through the
                        // parsing.
                        finish(options.stash(wrap_code(lines.join("\n"), lang)));
                    },
                };
            }
        }
        return handler;
    }

    handler_stack.push({
        handle_line(line) {
            consume_line(output, line);
        },
        done() {
            handler_stack.pop();
        },
    });

    for (const line of input) {
        handler_stack.at(-1)!.handle_line(line);
    }

    // Clean up all trailing blocks by letting them insert closing
    // fences.
    for (
        let handler = handler_stack.at(-1);
        handler !== undefined;
        handler = handler_stack.at(-1)
    ) {
        handler.done();
    }

    if (output.length > 2 && output.at(-2) !== "") {
        output.push("");
    }

    return output.join("\n");
}
