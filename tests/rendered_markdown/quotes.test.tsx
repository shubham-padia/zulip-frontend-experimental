import {flush} from "solid-js";
import {afterEach, expect, it, vi} from "vitest";

import {install_quote_copying} from "../../src/rendered_markdown/quotes.ts";
import {RenderedText} from "../../src/rendered_markdown/rendered_text.tsx";
import {make_app_state} from "../fixtures/app_state.ts";
import {make_channel_message} from "../fixtures/example_message.ts";
import {render_content} from "../fixtures/render_content.tsx";
import {type RenderedApp, render_with_app} from "../fixtures/render_with_app.tsx";

const MENTION = '<span class="user-mention silent" data-user-id="12">Othello</span>';
const said = (message_id: number): string =>
    `<a href="/#narrow/channel/9-Denmark/topic/lunch/near/${message_id}">said</a>`;
const QUOTE = "<blockquote>\n<p>Soup?</p>\n</blockquote>";

const LINE = `<p>${MENTION} ${said(7)}:</p>`;

afterEach(() => {
    vi.useRealTimers();
    document.getSelection()?.removeAllRanges();
});

const lines = (app: RenderedApp): HTMLElement[] => [
    ...app.container.querySelectorAll<HTMLElement>(".quote-source"),
];
const toggle_of = (line: Element): HTMLButtonElement =>
    line.querySelector<HTMLButtonElement>(".quote-toggle")!;
// The text of the quotes that show.
const shown_quotes = (app: RenderedApp): string[] =>
    [...app.container.querySelectorAll(".quoted-message-open")].map((quote) =>
        quote.textContent.trim(),
    );

const noon = Date.UTC(2025, 10, 30, 12) / 1000;

it("shows who wrote a quoted message, and when, as the quote's first row", async () => {
    const app = render_content(`<p>${MENTION} ${said(7)}:</p>\n${QUOTE}`, {
        state: make_app_state(),
        message: {timestamp: noon + 600},
    });
    const source = app.container.querySelector<HTMLElement>(".quote-source")!;
    await vi.waitFor(() => {
        expect(source.style.getPropertyValue("--quote-picture")).toMatch(/^url\("/);
    });
    // The text stays, for copying and quoting.
    expect(source.textContent).toBe("Othello, the Moor of Venice said:");
    const link = source.querySelector<HTMLElement>(".quote-link")!;
    // The app does not have the message yet.
    expect(link.dataset["time"]).toBeUndefined();

    app.update((state) => {
        state.messages[7] = make_channel_message({id: 7, timestamp: noon});
    });
    flush();
    expect(app.container.querySelector(".quote-link")).toBe(link);
    expect(link.dataset["time"]).toMatch(/^\d+:00\s[AP]M$/);
    expect(link.getAttribute("aria-label")).toBe(link.dataset["time"]);

    app.update((state) => {
        state.messages[7]!.timestamp = noon - 10 * 86400;
    });
    flush();
    expect(link.dataset["time"]).toMatch(/^Nov (?:19|20|21), \d+:00\s[AP]M$/);
    app.dispose();
});

it("shows a quoted person without a picture of their own by their initials", async () => {
    const state = make_app_state();
    state.users[12]!.avatar_url = "https://secure.gravatar.com/avatar/1?d=identicon";
    // The picture does not load, as Gravatar has none.
    const app = render_content(`<p>${MENTION} ${said(7)}:</p>\n${QUOTE}`, {state});
    const source = app.container.querySelector<HTMLElement>(".quote-source")!;
    await vi.waitFor(() => {
        expect(source.classList).toContain("quote-source-initials");
    });
    expect(source.dataset["initials"]).toBe("OV");
    expect(source.textContent).toBe("Othello, the Moor of Venice said:");
    app.dispose();
});

it("keeps the newest picture when an older one loads late", async () => {
    const loads: {src: string; finish: () => void}[] = [];
    vi.stubGlobal(
        "Image",
        class {
            src = "";
            async decode(): Promise<void> {
                await new Promise<void>((resolve) => {
                    loads.push({src: this.src, finish: resolve});
                });
            }
        },
    );
    vi.stubGlobal("fetch", vi.fn().mockResolvedValue(new Response("")));
    const state = make_app_state();
    state.users[12]!.avatar_url = "/user_avatars/old.png";
    const app = render_content(`<p>${MENTION} ${said(7)}:</p>\n${QUOTE}`, {state});
    app.update((draft) => {
        draft.users[12]!.avatar_url = "/user_avatars/new.png";
    });
    flush();
    expect(loads.map(({src}) => src)).toEqual(["/user_avatars/old.png", "/user_avatars/new.png"]);

    const picture = (): string =>
        app.container
            .querySelector<HTMLElement>(".quote-source")!
            .style.getPropertyValue("--quote-picture");
    loads[1]!.finish();
    await vi.waitFor(() => {
        expect(picture()).toBe('url("/user_avatars/new.png")');
    });
    loads[0]!.finish();
    await new Promise((resolve) => setTimeout(resolve, 20));
    expect(picture()).toBe('url("/user_avatars/new.png")');
    app.dispose();
    vi.unstubAllGlobals();
});

it("leaves other lines before quotes as written", () => {
    for (const line of [
        `${MENTION} once ${said(7)}:`,
        `${MENTION} ${said(7)} so.`,
        `${MENTION} ${said(7)} this, which is wrong:`,
        `${MENTION} ${said(7)} this, which is <strong>wrong</strong>:`,
        `${MENTION} <a href="https://example.com">said</a>:`,
        `<strong>Othello</strong> ${said(7)}:`,
        "Othello said:",
    ]) {
        const app = render_content(`<p>${line}</p>${QUOTE}`);
        expect(app.container.querySelector(".quote-source")).toBeNull();
        app.dispose();
    }
    const app = render_content(`<p>${MENTION} ${said(7)}:</p><p>Soup?</p>`);
    expect(app.container.querySelector(".quote-source")).toBeNull();
    app.dispose();
});

it("shows quotes whole in texts that are not messages", () => {
    const app = render_with_app(() => <RenderedText html={`${LINE}${QUOTE}`} class="about" />, {
        state: make_app_state(),
    });
    expect(app.container.querySelector("blockquote")!.className).toBe("");
    expect(app.container.querySelector("button")).toBeNull();
    app.dispose();
});

it("shows a quote as one line, which opens in place", () => {
    const app = render_content(`${LINE}\n${QUOTE}\n<p>Yes.</p>`);
    const [line] = lines(app);
    expect(line!.dataset["preview"]).toBe("Soup?");
    expect(toggle_of(line!).getAttribute("aria-label")).toBe(
        "Quoted message from Othello, the Moor of Venice",
    );
    expect(toggle_of(line!).getAttribute("aria-expanded")).toBe("false");
    expect(shown_quotes(app)).toEqual([]);

    line!.click();
    expect(shown_quotes(app)).toEqual(["Soup?"]);
    expect(toggle_of(line!).getAttribute("aria-expanded")).toBe("true");
    toggle_of(line!).click();
    expect(shown_quotes(app)).toEqual([]);

    // The name and the time have uses of their own.
    line!.querySelector<HTMLElement>(".quote-link")!.click();
    line!.querySelector<HTMLElement>(".quote-author")!.click();
    expect(shown_quotes(app)).toEqual([]);

    // A click that ends a selection is not for the quote, but its
    // button works while something is selected.
    document.getSelection()!.selectAllChildren(line!);
    line!.click();
    expect(shown_quotes(app)).toEqual([]);
    toggle_of(line!).click();
    expect(shown_quotes(app)).toEqual(["Soup?"]);
    app.dispose();
});

it("opens each quote alone, with those of the same person after it", () => {
    const second = QUOTE.replace("Soup?", "Or salad?");
    const other = QUOTE.replace("Soup?", "Bread!");
    const app = render_content(`${LINE}${QUOTE}${second}<p>${MENTION} ${said(8)}:</p>${other}`);
    expect(lines(app).map((line) => line.dataset["preview"])).toEqual([
        "Soup? Or salad?",
        "Bread!",
    ]);
    lines(app)[0]!.click();
    expect(shown_quotes(app)).toEqual(["Soup?", "Or salad?"]);
    app.dispose();
});

it("previews the person's own words, not what they quoted", () => {
    const inner = `<p>${MENTION} ${said(6)}:</p>\n<blockquote><p>First</p></blockquote>`;
    const app = render_content(
        `${LINE}<blockquote>${inner}<p>Then\n<span aria-label="smile" class="emoji emoji-1f642" role="img" title="smile">:smile:</span></p></blockquote>`,
    );
    const [outer, nested] = lines(app);
    expect(outer!.dataset["preview"]).toBe("Then 🙂");
    expect(nested!.dataset["preview"]).toBe("First");
    app.dispose();

    const nothing_else = render_content(`${LINE}<blockquote>${inner}</blockquote>`);
    expect(lines(nothing_else)[0]!.dataset["preview"]).toBe(
        "Othello, the Moor of Venice said: First",
    );
    nothing_else.dispose();
});

it("keeps the conversation that a quote is from", () => {
    const app = render_content(
        `<p>${MENTION} ${said(7)} in <a href="/#narrow/channel/9-Denmark/topic/lunch">#Denmark &gt; lunch</a>:</p>${QUOTE}`,
    );
    const [line] = lines(app);
    expect(line!.textContent).toContain("said in #Denmark > lunch:");
    expect(line!.querySelector(".quote-colon")!.textContent).toBe(":");
    app.dispose();
});

it("opens a quote in which a search found something", () => {
    const app = render_content(
        `${LINE}${QUOTE.replace("Soup", '<span class="highlight">Soup</span>')}`,
    );
    expect(shown_quotes(app)).toEqual(["Soup?"]);
    app.dispose();
});

it("keeps a quote open when the message changes", () => {
    const app = render_content(`${LINE}${QUOTE}`);
    lines(app)[0]!.click();
    app.update((state) => {
        state.messages[1]!.content = `${LINE}${QUOTE}<p>${MENTION} ${said(8)}:</p>${QUOTE}`;
    });
    flush();
    expect(lines(app).map((line) => line.classList.contains("quote-source-open"))).toEqual([
        true,
        false,
    ]);
    app.dispose();
});

it("keeps each of several quotes of one message as it was", () => {
    const quotes = `${LINE}${QUOTE}${LINE}${QUOTE}${LINE}${QUOTE}`;
    const found = quotes.replace("Soup", '<span class="highlight">Soup</span>');
    const app = render_content(quotes);
    const open = (): boolean[] =>
        lines(app).map((line) => line.classList.contains("quote-source-open"));
    lines(app)[1]!.click();
    const show = (content: string): void => {
        app.update((state) => {
            state.messages[1]!.content = content;
        });
        flush();
    };
    show(`${quotes}<p>Yes.</p>`);
    expect(open()).toEqual([false, true, false]);

    // What a search finds opens once, until the user closes it.
    show(found);
    expect(open()).toEqual([true, true, false]);
    lines(app)[0]!.click();
    show(`${found}<p>No.</p>`);
    expect(open()).toEqual([false, true, false]);
    app.dispose();
});

install_quote_copying(document);

it("shows the closed quotes in the selection while the browser copies", () => {
    vi.useFakeTimers();
    const app = render_content(`${LINE}${QUOTE}<p>Yes.</p>${LINE}${QUOTE}`);
    const [first, second] = app.container.querySelectorAll(".quoted-message");
    const range = document.createRange();
    range.setStartBefore(lines(app)[0]!);
    range.setEndAfter(app.container.querySelector(":scope .quoted-message + p")!);
    const selection = document.getSelection()!;
    selection.removeAllRanges();
    selection.addRange(range);
    document.dispatchEvent(new Event("copy"));
    expect(first!.classList).toContain("quoted-message-copied");
    expect(second!.classList).not.toContain("quoted-message-copied");
    vi.runAllTimers();
    expect(first!.classList).not.toContain("quoted-message-copied");
    app.dispose();
});
