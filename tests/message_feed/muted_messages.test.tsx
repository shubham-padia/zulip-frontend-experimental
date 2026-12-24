import type {JSX} from "@solidjs/web";
import {flush} from "solid-js";
import {afterEach, beforeEach, expect, it, vi} from "vitest";

import {MessageFeed} from "../../src/message_feed/message_feed.tsx";
import {MessageRow} from "../../src/message_feed/message_row.tsx";
import {create_revealed_messages} from "../../src/message_feed/muted_messages.tsx";
import type {Narrow} from "../../src/narrow_url.ts";
import {use_app} from "../../src/state/app_context.ts";
import type {Message} from "../../src/state/types.ts";
import {make_app_state} from "../fixtures/app_state.ts";
import {make_channel_message, make_direct_message} from "../fixtures/example_message.ts";
import {install_fake_layout} from "../fixtures/fake_layout.ts";
import {make_feed_state} from "../fixtures/feed_state.ts";
import {render_with_app} from "../fixtures/render_with_app.tsx";

beforeEach(() => {
    install_fake_layout();
});

afterEach(() => {
    vi.unstubAllGlobals();
    document.body.replaceChildren();
});

async function settle(): Promise<void> {
    await new Promise((resolve) => setTimeout(resolve, 0));
    flush();
}

function render_row(message: Message, include_sender = true): ReturnType<typeof render_with_app> {
    function Row(): JSX.Element {
        const {state} = use_app();
        const revealed_messages = create_revealed_messages(state);
        return (
            <MessageRow
                message={state.messages[message.id]!}
                include_sender={include_sender}
                revealed_messages={revealed_messages}
            />
        );
    }
    return render_with_app(() => <Row />, {
        state: {
            ...make_app_state({muted_users: {8: 1_764_000_000}}),
            messages: {[message.id]: message},
        },
    });
}

function button(row: Element, name: string): HTMLButtonElement {
    const found = [...row.querySelectorAll("button")].find(
        (element) => element.textContent === name,
    );
    if (found === undefined) {
        throw new Error(`No ${name} button`);
    }
    return found;
}

it("hides a muted sender's message behind a notice, as Zulip", () => {
    const app = render_row(
        make_channel_message({
            id: 1,
            content: "<p>Secret</p>",
            reactions: [
                {
                    emoji_name: "+1",
                    emoji_code: "1f44d",
                    reaction_type: "unicode_emoji",
                    user_id: 11,
                },
            ],
            is_mentioned: true,
            last_edit_timestamp: 5,
        }),
    );
    const row = app.container.querySelector(".message-row")!;
    expect(row.classList.contains("message-row-muted-sender")).toBe(true);
    expect(row.classList.contains("message-row-direct-mention")).toBe(false);
    expect(row.classList.contains("message-row-group-mention")).toBe(false);
    expect(row.querySelector("img.message-avatar")).toBeNull();
    expect(row.querySelector(".message-avatar.muted-sender-avatar")).not.toBeNull();
    expect(row.querySelector(".message-sender-name")!.textContent).toBe("Muted user");
    expect(row.querySelector(".message-edited-notice")).toBeNull();
    expect(row.textContent).not.toContain("Secret");
    expect(row.textContent).not.toContain("King Hamlet");
    expect(row.querySelector(".muted-message-notice")!.textContent).toBe(
        "Message from a muted user.",
    );
    expect(button(row, "Reveal").getAttribute("aria-label")).toBe("Reveal message from muted user");
    app.dispose();
});

it("reveals a message, with its sender, and hides it again", () => {
    const app = render_row(make_channel_message({id: 1, content: "<p>Secret</p>"}), false);
    const row = (): Element => app.container.querySelector(".message-row")!;
    expect(row().classList.contains("message-row-includes-sender")).toBe(false);

    button(row(), "Reveal").click();
    flush();
    expect(row().classList.contains("message-row-muted-sender")).toBe(false);
    expect(row().classList.contains("message-row-includes-sender")).toBe(true);
    expect(row().querySelector(".message-sender-name")!.textContent).toBe("King Hamlet");
    expect(row().querySelector(".message-body")!.textContent).toContain("Secret");
    expect(button(row(), "Hide").getAttribute("aria-label")).toBe("Hide message from muted user");

    button(row(), "Hide").click();
    flush();
    expect(row().classList.contains("message-row-muted-sender")).toBe(true);
    expect(row().textContent).not.toContain("Secret");
    app.dispose();
});

it("follows mutes from events, hiding revealed messages again", () => {
    const app = render_row(make_channel_message({id: 1, content: "<p>Secret</p>"}));
    const row = (): Element => app.container.querySelector(".message-row")!;
    button(row(), "Reveal").click();
    flush();
    expect(row().textContent).toContain("Secret");

    app.update((draft) => {
        draft.muted_users[12] = 1_764_000_000;
    });
    expect(row().textContent).not.toContain("Secret");

    app.update((draft) => {
        Reflect.deleteProperty(draft.muted_users, 8);
    });
    expect(row().classList.contains("message-row-muted-sender")).toBe(false);
    expect(row().textContent).toContain("Secret");
    expect(row().querySelector("img.message-avatar")).not.toBeNull();
    expect(row().textContent).not.toContain("Hide");
    app.dispose();
});

it("shows a muted sender's /me message as hidden", () => {
    const app = render_row(
        make_channel_message({id: 1, content: "<p>/me waves</p>", is_me_message: true}),
    );
    const row = app.container.querySelector(".message-row")!;
    expect(row.classList.contains("message-row-status")).toBe(false);
    expect(row.textContent).not.toContain("waves");
    app.dispose();
});

it("leaves direct messages with only muted users out of views of many conversations", async () => {
    const messages = [
        make_channel_message({id: 1, content: "<p>channel</p>"}),
        make_direct_message({id: 2, content: "<p>muted dm</p>", recipient_ids: [8, 11]}),
        make_direct_message({id: 3, content: "<p>group</p>", recipient_ids: [8, 11, 12]}),
    ];
    const combined: Narrow = {kind: "combined_feed"};
    const app = render_with_app(() => <MessageFeed narrow={combined} />, {
        state: make_feed_state(combined, messages),
    });
    await settle();
    const ids = (): string[] =>
        [...app.container.querySelectorAll<HTMLElement>(".message-row")].map(
            (row) => row.dataset["messageId"]!,
        );
    expect(ids()).toEqual(["1", "2", "3"]);

    app.update((draft) => {
        draft.muted_users[8] = 1_764_000_000;
    });
    expect(ids()).toEqual(["1", "3"]);
    app.dispose();

    const dm: Narrow = {kind: "dm", user_ids: [8]};
    const dm_app = render_with_app(() => <MessageFeed narrow={dm} />, {
        state: make_feed_state(dm, [messages[1]!], {
            state: make_app_state({muted_users: {8: 1_764_000_000}}),
        }),
    });
    await settle();
    const row = dm_app.container.querySelector(".message-row")!;
    expect(row.classList.contains("message-row-muted-sender")).toBe(true);
    dm_app.dispose();
});
