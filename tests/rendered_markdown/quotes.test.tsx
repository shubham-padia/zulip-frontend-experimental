import {flush} from "solid-js";
import {expect, it, vi} from "vitest";

import {make_app_state} from "../fixtures/app_state.ts";
import {make_channel_message} from "../fixtures/example_message.ts";
import {render_content} from "../fixtures/render_content.tsx";

const MENTION = '<span class="user-mention silent" data-user-id="12">Othello</span>';
const said = (message_id: number): string =>
    `<a href="/#narrow/channel/9-Denmark/topic/lunch/near/${message_id}">said</a>`;
const QUOTE = "<blockquote>\n<p>Soup?</p>\n</blockquote>";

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
        `${MENTION} ${said(7)} in <a href="/#narrow/channel/9-Denmark/topic/lunch">#Denmark &gt; lunch</a>:`,
        `${MENTION} once ${said(7)}:`,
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
