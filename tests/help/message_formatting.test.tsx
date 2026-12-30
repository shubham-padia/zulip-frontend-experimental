import {flush} from "solid-js";
import {afterEach, describe, expect, it, vi} from "vitest";

import {MessageFormattingHelp} from "../../src/help/message_formatting.tsx";
import {formatting_sections} from "../../src/help/message_formatting_rows.ts";
import {load_tex_renderer} from "../../src/markdown/tex_renderer.ts";
import {make_app_state} from "../fixtures/app_state.ts";
import type {RenderedApp} from "../fixtures/render_with_app.tsx";
import {render_with_app} from "../fixtures/render_with_app.tsx";

vi.mock(import("../../src/markdown/tex_renderer.ts"), {spy: true});

let rendered: RenderedApp | undefined;

afterEach(() => {
    rendered?.dispose();
    rendered = undefined;
});

function render_help(): RenderedApp {
    rendered = render_with_app(() => <MessageFormattingHelp sections={formatting_sections()} />);
    return rendered;
}

// The row whose Markdown is this.
function row(app: RenderedApp, markdown: string): HTMLTableRowElement {
    const rows = [...app.container.querySelectorAll<HTMLTableRowElement>(".help-table-row")];
    const found = rows.find(
        (element) => element.querySelector(".message-formatting-source")?.textContent === markdown,
    );
    expect(found, markdown).toBeDefined();
    return found!;
}

function output(app: RenderedApp, markdown: string): HTMLElement {
    return row(app, markdown).querySelector<HTMLElement>(".message-formatting-output")!;
}

async function settle(): Promise<void> {
    await Promise.resolve();
    await Promise.resolve();
    flush();
}

describe("MessageFormattingHelp", () => {
    it("renders each syntax beside its Markdown", () => {
        const app = render_help();
        expect(output(app, "**bold**").querySelector("strong")?.textContent).toBe("bold");
        expect(output(app, "~~strikethrough~~").querySelector("del")?.textContent).toBe(
            "strikethrough",
        );
        expect(output(app, ":heart:").querySelector(".emoji-2764")).not.toBeNull();
        expect(output(app, "> Quoted").querySelector("blockquote")).not.toBeNull();
        expect(output(app, "---").querySelector("hr")).not.toBeNull();
        const time = output(app, "<time:2023-05-28T13:30:00+05:30>").querySelector("time");
        expect(time?.getAttribute("datetime")).toBe("2023-05-28T08:00:00Z");
    });

    it("names each group of examples", () => {
        const app = render_help();
        expect(
            [...app.container.querySelectorAll("caption")].map((title) => title.textContent),
        ).toEqual([
            "Text",
            "Links and mentions",
            "Lists",
            "Quotes and code",
            "Math",
            "Everything else",
            "Tables",
        ]);
    });

    it("shows the compose box shortcut for a syntax", () => {
        const app = render_help();
        const keys = (markdown: string): string[] =>
            [...row(app, markdown).querySelectorAll("kbd")].map((key) => key.textContent);
        expect(keys("**bold**")).toEqual(["Ctrl", "B"]);
        expect(keys("[Zulip website](https://zulip.org)")).toEqual(["Ctrl", "Shift", "L"]);
        expect(keys("~~strikethrough~~")).toEqual([]);
    });

    it("shows the shortcuts that change a list's indentation", () => {
        const app = render_help();
        const increase = [...app.container.querySelectorAll<HTMLElement>(".help-table-row")].find(
            (element) =>
                element.querySelector(".message-formatting-output")?.textContent ===
                "Increase list indentation",
        );
        expect([...increase!.querySelectorAll("kbd")].map((key) => key.textContent)).toEqual([
            "Ctrl",
            "]",
        ]);
    });

    it("links the mock channel and mentions nobody real", () => {
        const app = render_help();
        const channel = output(app, "#**channel name**");
        const link = channel.querySelector("a")!;
        expect(link.textContent).toBe("#channel name");
        expect(link.hasAttribute("data-stream-id")).toBe(false);
        expect(link.hasAttribute("href")).toBe(false);
        expect(channel.textContent).toContain("(links to a channel)");

        const mention = output(app, "@**Joe Smith**");
        expect(mention.querySelector(".user-mention")?.textContent).toBe("@Joe Smith");
        expect(mention.querySelector("[data-user-id]")).toBeNull();
        expect(mention.textContent).toContain("(notifies Joe Smith)");

        const group = output(app, "@*support team*");
        expect(group.querySelector(".user-group-mention")?.textContent).toBe("@support team");
        expect(group.querySelector(":scope .message-formatting-effect b")?.textContent).toBe(
            "support team",
        );
    });

    it("renders math and highlighted code without the server", async () => {
        const app = render_help();
        expect(
            output(app, '```python\ndef f():\n    print("Zulip")\n```').querySelector(".k")
                ?.textContent,
        ).toBe("def");
        await load_tex_renderer();
        await settle();
        const math = output(app, "```math\n\\int_{0}^{1} f(x) dx\n```");
        expect(math.querySelector(".katex-display")).not.toBeNull();
        const inline_math = output(app, "Some inline math $$ e^{i \\pi} + 1 = 0 $$");
        expect(inline_math.querySelector(".katex")).not.toBeNull();
    });

    it("keeps the Markdown if KaTeX can't load", async () => {
        vi.mocked(load_tex_renderer).mockRejectedValueOnce(new Error("offline"));
        const app = render_help();
        await settle();
        const math = "```math\n\\int_{0}^{1} f(x) dx\n```";
        expect(output(app, math).textContent).toContain("\\int_{0}^{1} f(x) dx");
    });

    it("has a name for a spectator's status", () => {
        rendered = render_with_app(
            () => <MessageFormattingHelp sections={formatting_sections()} />,
            {
                state: make_app_state({current_user_id: -1}),
            },
        );
        expect(output(rendered, "/me is busy working").textContent).toBe(
            "Joe Smith is busy working",
        );
    });

    it("draws the examples the feed draws outside Markdown", () => {
        const app = render_help();
        expect(output(app, "/me is busy working").textContent).toBe("Iago is busy working");

        const poll = output(
            app,
            "/poll What did you drink this morning?\nMilk\nTea\nCoffee",
        ).querySelector<HTMLElement>(".poll-widget")!;
        expect(poll.hasAttribute("inert")).toBe(true);
        expect(poll.querySelector(".widget-title")?.textContent).toBe(
            "What did you drink this morning?",
        );
        expect(
            [...poll.querySelectorAll(".poll-option-text")].map((option) => option.textContent),
        ).toEqual(["Milk", "Tea", "Coffee"]);

        const todo = output(
            app,
            "/todo Today's tasks\nTask 1: This is the first task.\nTask 2: This is the second task.\nLast task",
        );
        const tasks = [...todo.querySelectorAll(".todo-task-label")].map((task) => ({
            text: task.textContent,
            completed: task.classList.contains("todo-task-completed"),
        }));
        expect(tasks).toEqual([
            {text: "Task 1: This is the first task.", completed: true},
            {text: "Task 2: This is the second task.", completed: false},
            {text: "Last task", completed: false},
        ]);
    });

    it("links to the help center", () => {
        const app = render_help();
        const link = app.container.querySelector<HTMLAnchorElement>(".info-overlay-docs-link")!;
        expect(link.href).toBe("http://localhost:9991/help/format-your-message-using-markdown");
        expect(link.target).toBe("_blank");
        const note = app.container.querySelector(".message-formatting-note")!;
        expect(note.textContent).toBe(
            "You can also make tables with this Markdown-ish table syntax.",
        );
        expect(note.querySelectorAll("a")).toHaveLength(2);
    });
});
