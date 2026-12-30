import {createSignal, flush} from "solid-js";
import {afterEach, beforeEach, describe, expect, it} from "vitest";

import {ApiError} from "../../src/api/client.ts";
import {hotkey_feedback} from "../../src/hotkeys/hotkey_feedback.ts";
import {ChannelCard} from "../../src/popovers/channel_card.tsx";
import type {AppActions, AppState, Channel, ChannelInfo} from "../../src/state/types.ts";
import {ROLE_ADMINISTRATOR, ROLE_GUEST} from "../../src/user_roles.ts";
import {make_app_state} from "../fixtures/app_state.ts";
import {make_channel, make_channel_info} from "../fixtures/example_channel.ts";
import {make_user} from "../fixtures/example_user.ts";
import {stub_popover_api} from "../fixtures/popover.ts";
import type {RenderedApp} from "../fixtures/render_with_app.tsx";
import {render_with_app} from "../fixtures/render_with_app.tsx";

let rendered: RenderedApp | undefined;

beforeEach(() => {
    stub_popover_api();
});

afterEach(() => {
    rendered?.dispose();
    rendered = undefined;
    document.body.replaceChildren();
});

const rome = make_channel_info({
    stream_id: 11,
    name: "Rome",
    subscriber_count: 14,
    rendered_description: "<p>A <em>big</em> city</p>",
});

function make_state(channel: Channel | ChannelInfo, fields: Partial<AppState> = {}): AppState {
    const id = channel.stream_id;
    return make_app_state({
        ...("color" in channel
            ? {channels: {[id]: channel}}
            : channel.is_archived
              ? {archived_channels: {[id]: channel}}
              : {unsubscribed_channels: {[id]: channel}}),
        users: {
            3: make_user({user_id: 3, full_name: "Iago Rossi"}),
            5: make_user({user_id: 5, full_name: "Zoe Park"}),
        },
        channel_subscribers: {[id]: {status: "loaded", subscribed: {3: true, 5: true}}},
        ...fields,
    });
}

async function settle(): Promise<void> {
    await new Promise((resolve) => {
        setTimeout(resolve, 0);
    });
    flush();
}

async function open_card(state: AppState, actions: Partial<AppActions> = {}): Promise<HTMLElement> {
    const anchor = document.createElement("button");
    document.body.append(anchor);
    const [is_open, set_is_open] = createSignal(true);
    rendered = render_with_app(
        () => (
            <>
                {is_open() && (
                    <ChannelCard
                        channel_id={11}
                        anchor={anchor}
                        placement="right-start"
                        on_close={() => {
                            set_is_open(false);
                        }}
                    />
                )}
            </>
        ),
        {state, actions},
    );
    await settle();
    return document.querySelector<HTMLElement>(".channel-card")!;
}

function text(card: HTMLElement, selector: string): string | undefined {
    return card.querySelector(selector)?.textContent;
}

function buttons(card: HTMLElement): string[] {
    return [...card.querySelectorAll(":scope .channel-card-actions > *")].map(
        (button) => button.textContent,
    );
}

function join_button(card: HTMLElement): HTMLButtonElement {
    return card.querySelector<HTMLButtonElement>("button.channel-card-action")!;
}

describe("ChannelCard", () => {
    it("tells what the channel is and who is in it", async () => {
        const card = await open_card(make_state(rome));
        expect(card.getAttribute("aria-label")).toBe("Rome");
        expect(text(card, ".channel-card-name")).toBe("Rome");
        expect(text(card, ".channel-card-description")).toBe("A big city");
        expect(text(card, ".channel-card-people")).toBe("Iago, Zoe and 12 others");
        expect(card.querySelectorAll(".channel-card-picture")).toHaveLength(2);
        expect(rendered!.actions.calls).toEqual([["load_channel_subscribers", 11]]);
    });

    it("counts people while their names load, or when they fail to", async () => {
        const card = await open_card(make_state(rome, {channel_subscribers: {}}));
        const people = card.querySelector(".channel-card-people")!;
        expect(people.textContent).toBe("14 subscribers");
        expect(people.classList.contains("is-loading")).toBe(true);
        rendered!.update((draft) => {
            draft.channel_subscribers[11] = {status: "failed", subscribed: {}};
        });
        expect(people.textContent).toBe("14 subscribers");
        expect(people.classList.contains("is-loading")).toBe(false);
        // Asked for again, it stays.
        rendered!.update((draft) => {
            draft.channel_subscribers[11]!.status = "loading";
        });
        expect(people.classList.contains("is-loading")).toBe(false);
    });

    it("tells that a channel has no description", async () => {
        const card = await open_card(make_state({...rome, rendered_description: ""}));
        expect(text(card, ".channel-card-description")).toBe("No description.");
    });

    it("opens a channel the user is in, and closes", async () => {
        const channel = make_channel({stream_id: 11, name: "Rome"});
        const card = await open_card(make_state(channel));
        expect(buttons(card)).toEqual(["Open channel"]);
        const link = card.querySelector<HTMLAnchorElement>("a.action-button-primary")!;
        expect(link.getAttribute("href")).toBe("#narrow/channel/11-Rome");
        expect(document.activeElement).toBe(link);
        // Also where the link leads to what shows already, so that the
        // URL stays as it is.
        link.addEventListener("click", (event) => {
            event.preventDefault();
        });
        link.click();
        flush();
        expect(document.querySelector(".channel-card")).toBeNull();
    });

    it("joins a channel, and then offers to open it", async () => {
        const {promise, resolve: finish} = Promise.withResolvers<undefined>();
        let joins = 0;
        const card = await open_card(make_state(rome), {
            async subscribe_to_channel() {
                joins += 1;
                await promise;
            },
        });
        expect(buttons(card)).toEqual(["Look inside", "Join channel"]);
        const button = join_button(card);
        button.click();
        flush();
        expect(button.getAttribute("aria-busy")).toBe("true");
        button.click();
        expect(joins).toBe(1);
        finish(undefined);
        await settle();
        expect(button.getAttribute("aria-busy")).toBeNull();
        rendered!.update((draft) => {
            delete draft.unsubscribed_channels[11];
            draft.channels[11] = make_channel({...rome});
        });
        expect(buttons(card)).toEqual(["Open channel"]);
    });

    it("tells why joining failed", async () => {
        const card = await open_card(make_state(rome), {
            async subscribe_to_channel() {
                await Promise.resolve();
                throw new ApiError({msg: "Not allowed", code: "BAD_REQUEST", http_status: 400});
            },
        });
        join_button(card).click();
        await settle();
        expect(text(card, "[role='alert']")).toBe("Not allowed");
        expect(buttons(card)).toEqual(["Look inside", "Join channel"]);
        // Someone else subscribes the user.
        rendered!.update((draft) => {
            delete draft.unsubscribed_channels[11];
            draft.channels[11] = make_channel({...rome});
        });
        expect(card.querySelector("[role='alert']")).toBeNull();
    });

    it("tells that joining failed after it closed", async () => {
        const {promise, reject} = Promise.withResolvers<undefined>();
        const card = await open_card(make_state(rome), {
            async subscribe_to_channel() {
                await promise;
            },
        });
        join_button(card).click();
        card.dispatchEvent(new KeyboardEvent("keydown", {key: "Escape", bubbles: true}));
        flush();
        expect(document.querySelector(".channel-card")).toBeNull();
        reject(new ApiError({msg: "Not allowed", code: "BAD_REQUEST", http_status: 400}));
        await settle();
        expect(hotkey_feedback(rendered!.state).current()?.text).toBe("Not allowed");
    });

    it("offers only to join where the messages can't be seen before", async () => {
        const card = await open_card(make_state({...rome, history_public_to_subscribers: false}));
        expect(buttons(card)).toEqual(["Join channel"]);
    });

    it("tells that the user may not join", async () => {
        const card = await open_card(make_state({...rome, invite_only: true}));
        expect(buttons(card)).toEqual([]);
        expect(text(card, ".channel-card-no-access")).toBe(
            "You do not have permission to subscribe to this channel.",
        );
        expect(card.querySelector(".channel-card-people")).toBeNull();
    });

    it("leads an administrator who may not join to the settings", async () => {
        const state = make_state({...rome, invite_only: true});
        const card = await open_card({
            ...state,
            users: {
                ...state.users,
                [state.current_user_id]: make_user({
                    user_id: state.current_user_id,
                    role: ROLE_ADMINISTRATOR,
                }),
            },
        });
        expect(buttons(card)).toEqual(["Channel settings"]);
        expect(card.querySelector(".channel-card-action")?.getAttribute("href")).toBe(
            "#channels/11/Rome/general",
        );
    });

    it("opens an archived channel, but does not offer to join it", async () => {
        const card = await open_card(make_state({...rome, is_archived: true}));
        expect(text(card, ".channel-card-title")).toBe("Rome Archived");
        expect(buttons(card)).toEqual(["Open channel"]);
        expect(card.querySelector(".action-button-secondary")).not.toBeNull();
    });

    it("does not offer a guest to join", async () => {
        const state = make_state({...rome, is_web_public: true});
        const card = await open_card({
            ...state,
            users: {
                ...state.users,
                [state.current_user_id]: make_user({
                    user_id: state.current_user_id,
                    role: ROLE_GUEST,
                }),
            },
        });
        expect(buttons(card)).toEqual(["Open channel"]);
    });

    it("lets a visitor without an account only open the channel", async () => {
        const card = await open_card(
            make_state({...rome, is_web_public: true}, {is_spectator: true}),
        );
        expect(buttons(card)).toEqual(["Open channel"]);
        expect(card.querySelector(".channel-card-people")).toBeNull();
    });
});
