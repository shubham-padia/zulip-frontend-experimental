import {createSignal, flush} from "solid-js";
import {afterEach, describe, expect, it} from "vitest";

import {hotkey_feedback} from "../../src/hotkeys/hotkey_feedback.ts";
import {trailing_bookend} from "../../src/message_feed/trailing_bookend.ts";
import {TrailingBookend} from "../../src/message_feed/trailing_bookend.tsx";
import {make_app_state} from "../fixtures/app_state.ts";
import {make_channel, make_channel_info} from "../fixtures/example_channel.ts";
import {make_channel_message} from "../fixtures/example_message.ts";
import {make_user} from "../fixtures/example_user.ts";
import type {RenderedApp} from "../fixtures/render_with_app.tsx";
import {render_with_app} from "../fixtures/render_with_app.tsx";

let rendered: RenderedApp | undefined;

afterEach(() => {
    rendered?.dispose();
    rendered = undefined;
});

// Iago (11) is subscribed to Denmark (9), and not to Rome (20) or
// the private Scotland (21).
function state_with_channels(): ReturnType<typeof make_app_state> {
    return make_app_state({
        unsubscribed_channels: {
            20: make_channel_info({stream_id: 20, name: "Rome"}),
            21: make_channel_info({stream_id: 21, name: "Scotland", invite_only: true}),
        },
    });
}

describe("trailing_bookend", () => {
    it("says nothing in a channel the user is subscribed to", () => {
        expect(trailing_bookend(state_with_channels(), 9, false)).toBeUndefined();
    });

    it("notes a subscription made while viewing the channel", () => {
        expect(trailing_bookend(state_with_channels(), 9, true)).toMatchObject({
            kind: "subscribed",
            channel: {name: "Denmark"},
        });
    });

    it("offers to subscribe to a channel the user may subscribe to", () => {
        expect(trailing_bookend(state_with_channels(), 20, false)).toMatchObject({
            kind: "not_subscribed",
            channel: {name: "Rome"},
        });
    });

    it("says nothing in a channel the user may not subscribe to", () => {
        expect(trailing_bookend(state_with_channels(), 21, false)).toBeUndefined();
        const guest_state = state_with_channels();
        guest_state.users[11] = make_user({user_id: 11, full_name: "Iago", is_guest: true});
        expect(trailing_bookend(guest_state, 20, false)).toBeUndefined();
    });

    it("says that a channel the user cannot see is archived", () => {
        expect(trailing_bookend(state_with_channels(), 99, false)).toEqual({kind: "archived"});
    });
});

let set_message_ids: (message_ids: number[]) => void;

function render_bookend(channel_id: number, is_historical = false): RenderedApp {
    const state = state_with_channels();
    state.messages[1] = make_channel_message({id: 1, stream_id: channel_id, is_historical});
    const [message_ids, set_ids] = createSignal([1]);
    set_message_ids = set_ids;
    return render_with_app(
        () => (
            <TrailingBookend
                narrow={{kind: "channel", channel_id}}
                channel_id={channel_id}
                message_ids={message_ids()}
                beside_button={false}
                observe_size={() => () => undefined}
            />
        ),
        {state},
    );
}

async function next_task(): Promise<void> {
    await new Promise((resolve) => {
        setTimeout(resolve, 0);
    });
}

describe("TrailingBookend", () => {
    it("shows nothing in a subscribed channel", () => {
        rendered = render_bookend(9);
        expect(rendered.container.querySelector(".trailing-bookend")!.textContent).toBe("");
    });

    it("leads spectators to the recent conversations", () => {
        rendered = render_with_app(
            () => (
                <TrailingBookend
                    narrow={{kind: "channel", channel_id: 20}}
                    channel_id={20}
                    message_ids={[1]}
                    beside_button={false}
                    observe_size={() => () => undefined}
                />
            ),
            {state: {...state_with_channels(), is_spectator: true}},
        );
        expect(rendered.container.querySelector(".not-subscribed-banner")).toBeNull();
        const link = rendered.container.querySelector(".trailing-bookend-recent-link")!;
        expect(link.textContent).toBe("Browse recent conversations");
        expect(link.getAttribute("href")).toBe("#recent");
    });

    it("offers to load updates or subscribe, then notes the subscription", async () => {
        rendered = render_bookend(20);
        const banner = rendered.container.querySelector(".not-subscribed-banner")!;
        expect(banner.textContent).toContain(
            "Because you aren't subscribed to Rome, you won't see new messages, reactions, and other updates.",
        );
        expect(banner.querySelector(".zulip-icon-hashtag")).not.toBeNull();
        const load = banner.querySelector<HTMLButtonElement>(".trailing-bookend-load-updates")!;
        const subscribe = banner.querySelector<HTMLButtonElement>(".trailing-bookend-subscribe")!;
        expect(load.textContent).toBe("Load updates");
        expect(subscribe.textContent).toBe("Subscribe");
        load.click();
        flush();
        expect(subscribe.disabled).toBe(true);
        await next_task();
        flush();
        expect(subscribe.disabled).toBe(false);
        subscribe.click();
        expect(rendered.actions.calls).toEqual([
            ["load_narrow_updates", {kind: "channel", channel_id: 20}],
            ["subscribe_to_channel", 20],
        ]);

        // The subscription event arrives.
        rendered.update((draft) => {
            draft.channels[20] = make_channel({stream_id: 20, name: "Rome"});
            Reflect.deleteProperty(draft.unsubscribed_channels, 20);
        });
        expect(rendered.container.querySelector(".not-subscribed-banner")).toBeNull();
        expect(rendered.container.querySelector(".subscription-note")!.textContent).toBe(
            "You subscribed to Rome. Manage channel settings",
        );
        expect(
            rendered.container
                .querySelector(":scope .subscription-note .text-link")!
                .getAttribute("href"),
        ).toBe("#channels/20/Rome/personal");

        // A newer message has the note above it instead.
        rendered.update((draft) => {
            draft.messages[2] = make_channel_message({id: 2, stream_id: 20});
        });
        set_message_ids([1, 2]);
        flush();
        expect(rendered.container.querySelector(".subscription-note")).toBeNull();
    });

    it("notes a subscription after the last message", () => {
        rendered = render_bookend(9, true);
        expect(rendered.container.querySelector(".subscription-note")!.textContent).toContain(
            "You subscribed to Denmark.",
        );
    });

    it("keeps the banner after a failed subscribe, and says why", async () => {
        rendered = render_with_app(
            () => (
                <TrailingBookend
                    narrow={{kind: "topic", channel_id: 20, topic: "lunch"}}
                    channel_id={20}
                    message_ids={[]}
                    beside_button={false}
                    observe_size={() => () => undefined}
                />
            ),
            {
                state: state_with_channels(),
                actions: {
                    async subscribe_to_channel() {
                        await Promise.resolve();
                        throw new Error("offline");
                    },
                },
            },
        );
        const subscribe = rendered.container.querySelector<HTMLButtonElement>(
            ".trailing-bookend-subscribe",
        )!;
        subscribe.click();
        await next_task();
        flush();
        expect(subscribe.disabled).toBe(false);
        expect(hotkey_feedback(rendered.state).current()?.text).toBe(
            "Could not reach the Zulip server.",
        );
    });

    it("says that an archived channel is archived", () => {
        rendered = render_bookend(99);
        expect(rendered.container.textContent).toBe("This channel has been archived.");
    });
});
