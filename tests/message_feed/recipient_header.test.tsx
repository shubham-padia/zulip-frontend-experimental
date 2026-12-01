import {afterEach, expect, it} from "vitest";

import {RecipientHeader} from "../../src/message_feed/recipient_header.tsx";
import type {Narrow} from "../../src/narrow_url.ts";
import type {Message} from "../../src/state/types.ts";
import {make_channel_message, make_direct_message} from "../fixtures/app_state.ts";
import {render_with_app} from "../fixtures/render_with_app.tsx";

afterEach(() => {
    document.body.replaceChildren();
});

const combined_feed: Narrow = {kind: "combined_feed"};
const now = new Date(2026, 10, 30, 12);
const today = new Date(2026, 10, 30, 9).getTime() / 1000;

function render_header(
    message: Message,
    narrow: Narrow = combined_feed,
    date_unchanged = false,
): HTMLElement {
    const app = render_with_app(() => (
        <RecipientHeader
            message={message}
            narrow={narrow}
            date_unchanged={date_unchanged}
            year_changed={false}
            now={now}
        />
    ));
    return app.container.querySelector(".recipient-header")!;
}

it("names the channel and topic in the combined feed", () => {
    const header = render_header(
        make_channel_message({id: 1, stream_id: 9, topic: "lunch", timestamp: today}),
    );
    const channel = header.querySelector("a.recipient-header-channel-name")!;
    expect(channel.textContent).toBe("Denmark");
    expect(channel.getAttribute("href")).toBe("#narrow/channel/9-Denmark");
    const topic = header.querySelector("a.recipient-header-topic")!;
    expect(topic.textContent).toBe("lunch");
    expect(topic.getAttribute("href")).toBe("#narrow/channel/9-Denmark/topic/lunch");
    expect(header.style.getPropertyValue("--color-recipient-channel")).toBe("#76ce90");
    expect(header.querySelector(".recipient-header-date")!.textContent).toBe("Today");
});

it("names the channel in the other views that mix channels", () => {
    for (const narrow of [
        {kind: "mentions"},
        {kind: "starred"},
        {kind: "my_reactions"},
    ] satisfies Narrow[]) {
        const header = render_header(make_channel_message({id: 1}), narrow);
        expect(header.querySelector(".recipient-header-channel-name")?.textContent).toBe("Denmark");
    }
});

it("shows only the topic in a channel or topic view", () => {
    for (const narrow of [
        {kind: "channel", channel_id: 9},
        {kind: "topic", channel_id: 9, topic: "lunch"},
    ] satisfies Narrow[]) {
        const header = render_header(make_channel_message({id: 1}), narrow);
        expect(header.querySelector(".recipient-header-channel-name")).toBeNull();
        expect(header.querySelector(".recipient-header-topic")!.textContent).toBe("lunch");
    }
});

it("handles the empty topic and unknown channels", () => {
    const header = render_header(make_channel_message({id: 1, stream_id: 99, topic: ""}));
    expect(header.querySelector(".recipient-header-channel-name")!.textContent).toBe(
        "Unknown channel",
    );
    const topic = header.querySelector(".recipient-header-topic")!;
    expect(topic.textContent).toBe("general chat");
    expect(topic.classList.contains("recipient-header-topic-empty")).toBe(true);
    expect(header.style.getPropertyValue("--color-recipient-channel")).toBe("");
});

it("names the empty topic as the realm does", () => {
    const app = render_with_app(() => (
        <RecipientHeader
            message={make_channel_message({id: 1, topic: ""})}
            narrow={combined_feed}
            date_unchanged={false}
            year_changed={false}
            now={now}
        />
    ));
    app.update((draft) => {
        draft.realm.realm_empty_topic_display_name = "misc";
    });
    expect(app.container.querySelector(".recipient-header-topic")!.textContent).toBe("misc");
});

it("names the other people in a direct message conversation", () => {
    const header = render_header(
        make_direct_message({id: 1, recipient_ids: [8, 11, 12, 99], timestamp: today}),
        {kind: "dm", user_ids: [8, 12, 99]},
    );
    expect(header.classList.contains("recipient-header-dm")).toBe(true);
    const link = header.querySelector("a")!;
    expect(link.textContent).toBe("You and King Hamlet, Othello, the Moor of Venice, Unknown user");
    expect(link.getAttribute("href")).toBe("#narrow/dm/8,12,99-group");
});

it("says when the conversation is with yourself", () => {
    const header = render_header(make_direct_message({id: 1, recipient_ids: [11]}));
    expect(header.querySelector("a")!.textContent).toBe("Messages with yourself");
    expect(header.querySelector("a")!.getAttribute("href")).toBe("#narrow/dm/11-Iago");
});

it("hides the date when the previous block ends on the same day", () => {
    const header = render_header(make_channel_message({id: 1}), {kind: "combined_feed"}, true);
    expect(
        header
            .querySelector(".recipient-header-date")!
            .classList.contains("recipient-header-date-unchanged"),
    ).toBe(true);
});
