// The examples in the Message formatting overlay, as the
// markdown_help_rows of zulip/zulip's web/src/info_overlay.ts
// (Apache-2.0).

import {keys_text} from "../hotkeys/keyboard_shortcuts.tsx";
import {$t, $t_parts} from "../i18n.ts";
import type {MarkdownHelpers} from "../markdown/markdown.ts";
import {parse} from "../markdown/markdown.ts";

import type {HelpSection} from "./help_sections.tsx";

// How a row's example output is drawn: rendered here with the mock
// helpers below, once KaTeX has loaded for math, or drawn as a
// stand-in for what the message feed draws outside the Markdown
// processor. Nothing asks the server, which renders no Markdown for a
// spectator.
export type FormattingOutput =
    "markdown" | "highlighted_code" | "math" | "status" | "poll" | "todo" | "tables_note";

export type FormattingEffect = "channel" | "topic" | "user" | "silent_user" | "group" | "all";

export type FormattingRow = {
    // Empty for a shortcut that only changes what is typed already, and
    // for tables, which have no example, as in Zulip.
    markdown: string;
    output: FormattingOutput;
    // What to find it by, where the Markdown doesn't say.
    name?: string;
    // The compose box shortcut that inserts the syntax.
    keys?: string[];
    // What the shortcut does, in place of the output.
    description?: string;
    // A note on what the syntax does, after the output.
    effect?: FormattingEffect;
};

// The server's HTML for the example of highlighted code, as only the
// server highlights code.
export const HIGHLIGHTED_CODE_EXAMPLE = `<div class="codehilite" data-code-language="Python"><pre><span></span><code><span class="k">def</span><span class="w"> </span><span class="nf">f</span><span class="p">():</span>
    <span class="nb">print</span><span class="p">(</span><span class="s2">"Zulip"</span><span class="p">)</span>
</code></pre></div>`;

// The names the examples use, as Zulip's mock_sub and mock_topic.
export function mock_names(): {user: string; group: string; channel: string; topic: string} {
    return {
        user: $t({defaultMessage: "Joe Smith"}),
        group: $t({defaultMessage: "support team"}),
        channel: $t({defaultMessage: "channel name"}),
        topic: $t({defaultMessage: "topic name"}),
    };
}

// Zulip lists the examples in one table. The sections are our own.
export function formatting_sections(): HelpSection<FormattingRow>[] {
    const names = mock_names();
    const milk = $t({defaultMessage: "Milk"});
    const tea = $t({defaultMessage: "Tea"});
    const coffee = $t({defaultMessage: "Coffee"});
    return [
        {
            title: $t({defaultMessage: "Text"}),
            rows: [
                {
                    markdown: `**${$t({defaultMessage: "bold"})}**`,
                    output: "markdown",
                    keys: ["Ctrl", "B"],
                },
                {
                    markdown: `*${$t({defaultMessage: "italic"})}*`,
                    output: "markdown",
                    keys: ["Ctrl", "I"],
                },
                {markdown: `~~${$t({defaultMessage: "strikethrough"})}~~`, output: "markdown"},
                {markdown: ":heart:", output: "markdown", name: $t({defaultMessage: "Emoji"})},
            ],
        },
        {
            title: $t({defaultMessage: "Links and mentions"}),
            rows: [
                {
                    markdown: `[${$t({defaultMessage: "Zulip website"})}](https://zulip.org)`,
                    output: "markdown",
                    keys: ["Ctrl", "Shift", "L"],
                },
                {markdown: `#**${names.channel}**`, output: "markdown", effect: "channel"},
                {
                    markdown: `#**${names.channel}>${names.topic}**`,
                    output: "markdown",
                    effect: "topic",
                },
                {markdown: `@**${names.user}**`, output: "markdown", effect: "user"},
                {markdown: `@_**${names.user}**`, output: "markdown", effect: "silent_user"},
                {markdown: `@*${names.group}*`, output: "markdown", effect: "group"},
                {markdown: "@**all**", output: "markdown", effect: "all"},
            ],
        },
        {
            title: $t({defaultMessage: "Lists"}),
            rows: [
                {
                    markdown: [
                        `* ${milk}`,
                        `* ${tea}`,
                        `  * ${$t({defaultMessage: "Green tea"})}`,
                        `  * ${$t({defaultMessage: "Black tea"})}`,
                        `* ${coffee}`,
                    ].join("\n"),
                    output: "markdown",
                },
                {
                    markdown: [`1. ${milk}`, `1. ${tea}`, `1. ${coffee}`].join("\n"),
                    output: "markdown",
                },
                {
                    markdown: "",
                    output: "markdown",
                    keys: ["Ctrl", "]"],
                    description: $t({defaultMessage: "Increase list indentation"}),
                },
                {
                    markdown: "",
                    output: "markdown",
                    keys: ["Ctrl", "["],
                    description: $t({defaultMessage: "Reduce list indentation"}),
                },
            ],
        },
        {
            title: $t({defaultMessage: "Quotes and code"}),
            rows: [
                {markdown: `> ${$t({defaultMessage: "Quoted"})}`, output: "markdown"},
                {
                    markdown: ["```quote", $t({defaultMessage: "Quoted block"}), "```"].join("\n"),
                    output: "markdown",
                },
                {
                    markdown: [
                        `\`\`\`spoiler ${$t({defaultMessage: "Always visible heading"})}`,
                        $t({defaultMessage: "This text won't be visible until the user clicks."}),
                        "```",
                    ].join("\n"),
                    output: "markdown",
                },
                {markdown: $t({defaultMessage: "Some inline `code`"}), output: "markdown"},
                // As in Zulip, the code examples have no text to translate.
                {
                    markdown: ["```", "def f():", '    print("Zulip")', "```"].join("\n"),
                    output: "markdown",
                    keys: ["Ctrl", "Shift", "C"],
                },
                {
                    markdown: ["```python", "def f():", '    print("Zulip")', "```"].join("\n"),
                    output: "highlighted_code",
                },
            ],
        },
        {
            title: $t({defaultMessage: "Math"}),
            rows: [
                {
                    markdown: $t(
                        {defaultMessage: "Some inline math {math}"},
                        {math: String.raw`$$ e^{i \pi} + 1 = 0 $$`},
                    ),
                    output: "math",
                },
                {
                    markdown: ["```math", String.raw`\int_{0}^{1} f(x) dx`, "```"].join("\n"),
                    output: "math",
                },
            ],
        },
        {
            title: $t({defaultMessage: "Everything else"}),
            rows: [
                {markdown: `/me ${$t({defaultMessage: "is busy working"})}`, output: "status"},
                {markdown: "<time:2023-05-28T13:30:00+05:30>", output: "markdown"},
                {
                    markdown: [
                        `/poll ${$t({defaultMessage: "What did you drink this morning?"})}`,
                        milk,
                        tea,
                        coffee,
                    ].join("\n"),
                    output: "poll",
                },
                {
                    markdown: [
                        `/todo ${$t({defaultMessage: "Today's tasks"})}`,
                        `${$t({defaultMessage: "Task 1"})}: ${$t({defaultMessage: "This is the first task."})}`,
                        `${$t({defaultMessage: "Task 2"})}: ${$t({defaultMessage: "This is the second task."})}`,
                        $t({defaultMessage: "Last task"}),
                    ].join("\n"),
                    output: "todo",
                },
                {
                    markdown: "---",
                    output: "markdown",
                    name: $t({defaultMessage: "Horizontal line"}),
                },
            ],
        },
        {title: $t({defaultMessage: "Tables"}), rows: [{markdown: "", output: "tables_note"}]},
    ];
}

// As info_overlay.ts's helper_config: every name is a mock user,
// group or channel, so the examples render the same in any
// organization.
function mock_helpers(): MarkdownHelpers {
    const names = mock_names();
    return {
        get_actual_name_from_user_id: () => names.user,
        get_user_id_from_name: () => 0,
        is_valid_full_name_and_user_id: () => true,
        my_user_id: () => -1,
        is_valid_user_id: () => true,
        get_user_group_from_name: (name) => ({id: 0, name}),
        is_member_of_user_group: () => false,
        get_stream_by_name: (name) => ({stream_id: 0, name}),
        is_empty_topic_only_channel: () => false,
        stream_hash: () => "",
        stream_topic_hash: () => "",
        get_topic_display_name: (topic) => topic,
        get_linkifiers: () => [],
        should_translate_emoticons: () => false,
        // The one emoji the examples use, :heart:.
        get_emoji_name: (codepoint) => (codepoint === "2764" ? "heart" : undefined),
        get_emoji_codepoint: (emoji_name) => (emoji_name === "heart" ? "2764" : undefined),
        get_realm_emoji_url: () => undefined,
    };
}

// The HTML of a "markdown" row's example. As in Zulip, the mock
// channel's links become plain links, since the channel does not
// exist, and mentions lose the mock ids.
export function render_example(markdown: string): string {
    const result = parse(markdown, mock_helpers());
    if (result === undefined) {
        return "";
    }
    const template = document.createElement("template");
    template.innerHTML = result.content;
    for (const link of template.content.querySelectorAll("a[data-stream-id]")) {
        const plain_link = document.createElement("a");
        plain_link.append(...link.childNodes);
        link.replaceWith(plain_link);
    }
    for (const mention of template.content.querySelectorAll<HTMLElement>(
        ".user-mention[data-user-id='0'], .user-group-mention",
    )) {
        delete mention.dataset["userId"];
        delete mention.dataset["userGroupId"];
    }
    return template.innerHTML;
}

// What a syntax does, for the note after its output.
export function effect_parts(effect: FormattingEffect): (string | {group: string})[] {
    const names = mock_names();
    switch (effect) {
        case "channel":
            return [$t({defaultMessage: "(links to a channel)"})];
        case "topic":
            return [$t({defaultMessage: "(links to topic)"})];
        case "user":
            return [$t({defaultMessage: "(notifies {user})"}, {user: names.user})];
        case "silent_user":
            return [
                $t(
                    {defaultMessage: "(links to profile but doesn't notify {user})"},
                    {user: names.user},
                ),
            ];
        case "group":
            return $t_parts<{group: string}>(
                {defaultMessage: "(notifies <z-user-group></z-user-group> group)"},
                {"z-user-group": () => ({group: names.group})},
            );
    }
    return [$t({defaultMessage: "(notifies all recipients)"})];
}

export function formatting_text(row: FormattingRow): string {
    const effect = row.effect === undefined ? [] : effect_parts(row.effect);
    return [
        row.markdown,
        row.name,
        row.description,
        ...effect.map((part) => (typeof part === "string" ? part : part.group)),
        keys_text(row.keys ?? []),
    ].join(" ");
}
