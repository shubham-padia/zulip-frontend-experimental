import {createSignal, flush} from "solid-js";
import {afterEach, beforeAll, expect, it, vi} from "vitest";

import {PhoneChannels} from "../../src/left_sidebar/phone_channels.tsx";
import type {PhoneList} from "../../src/left_sidebar/phone_list.ts";
import {create_phone_list} from "../../src/left_sidebar/phone_list.ts";
import {close_popover, open_popover} from "../../src/popovers/popover_state.ts";
import type {AppActions, AppState} from "../../src/state/types.ts";
import {make_app_state} from "../fixtures/app_state.ts";
import {make_channel} from "../fixtures/example_channel.ts";
import {make_channel_message, make_direct_message} from "../fixtures/example_message.ts";
import {make_user_topics} from "../fixtures/example_user_topic.ts";
import {render_with_app} from "../fixtures/render_with_app.tsx";

let dispose: (() => void) | undefined;

beforeAll(() => {
    // jsdom does not lay out, so it has no scrollIntoView.
    Element.prototype.scrollIntoView = vi.fn();
});

afterEach(() => {
    dispose?.();
    dispose = undefined;
    localStorage.clear();
});

const now = Math.floor(Date.now() / 1000);

function make_state(): AppState {
    return make_app_state({
        channels: {9: make_channel({stream_id: 9, name: "Denmark"})},
        messages: {
            30: make_direct_message({
                id: 30,
                sender_id: 12,
                sender_full_name: "Othello, the Moor of Venice",
                recipient_ids: [8, 11, 12],
                content: "<p>Bring the\n<strong>sketches</strong></p>",
                timestamp: now,
            }),
            20: make_direct_message({
                id: 20,
                sender_id: 11,
                sender_full_name: "Iago",
                recipient_ids: [8, 11],
                content: "<p>See you</p>",
                timestamp: now,
            }),
        },
        recent_dm_conversations: {"8,12": 30, "8": 20, "12": 10},
        unread_direct_message_counts: {"8,12": 2},
        unread_direct_messages: {29: "8,12", 30: "8,12"},
        unread_message_ids: {29: true, 30: true},
    });
}

function render_screen({
    state = make_state(),
    actions = {},
}: {state?: AppState; actions?: Partial<AppActions>} = {}): ReturnType<typeof render_with_app> & {
    set_is_open: (is_open: boolean) => void;
} {
    const [list, set_list] = createSignal<PhoneList>("channels");
    const [is_open, set_is_open] = createSignal(true);
    const app = render_with_app(
        () => (
            <PhoneChannels
                narrow={undefined}
                hash="#inbox"
                list={list()}
                is_open={is_open()}
                on_list={set_list}
            />
        ),
        {state, actions},
    );
    dispose = app.dispose;
    return {
        ...app,
        set_is_open(new_is_open) {
            set_is_open(new_is_open);
            flush();
        },
    };
}

// Each channel's name, what its row says of the last message, and its
// unread count.
function channels(container: HTMLElement): (string | null | undefined)[][] {
    return [...container.querySelectorAll(".channel-row")].map((row) => [
        row.querySelector(".phone-row-name")?.textContent,
        row.querySelector(".phone-row-detail")?.textContent,
        row.querySelector(".unread-count")?.textContent,
    ]);
}

function conversations(container: HTMLElement): (string | null | undefined)[][] {
    return [...container.querySelectorAll(".phone-dm")].map((row) => [
        row.querySelector(".phone-row-name")?.textContent,
        row.querySelector(".phone-row-detail")?.textContent,
        row.querySelector(".unread-count")?.textContent,
    ]);
}

it("shows the channels and the direct messages, one tap apart", () => {
    const {container} = render_screen();
    const tabs = [...container.querySelectorAll<HTMLButtonElement>("[role=tab]")];
    expect(tabs.map((tab) => tab.textContent)).toEqual(["Channels", "Direct messages 2"]);
    expect(container.querySelector(".phone-channels-list[hidden]")).toBeNull();
    expect(conversations(container)).toEqual([]);

    tabs[1]!.click();
    flush();
    expect(container.querySelector(".phone-channels-list[hidden]")).not.toBeNull();
    expect(conversations(container)).toEqual([
        [
            "King Hamlet, Othello, the Moor of Venice",
            "Othello, the Moor of Venice: Bring the sketches",
            "2",
        ],
        ["King Hamlet", "You: See you", ""],
        // The app doesn't have its last message.
        ["Othello, the Moor of Venice", undefined, ""],
    ]);
    expect(container.querySelectorAll(".phone-row-time")).toHaveLength(2);
    expect(container.querySelector(".phone-dm")!.getAttribute("href")).toMatch(
        /^#narrow\/dm\/8,12/,
    );
});

it("leaves out what a muted user wrote", () => {
    const {container, update} = render_screen();
    container.querySelectorAll<HTMLButtonElement>("[role=tab]")[1]!.click();
    update((draft) => {
        draft.muted_users[12] = 1_764_000_000;
    });
    expect(conversations(container)[0]).toEqual(["King Hamlet, Muted user", undefined, "2"]);
});

it("filters the direct messages", () => {
    const {container} = render_screen();
    container.querySelectorAll<HTMLButtonElement>("[role=tab]")[1]!.click();
    flush();
    const filter = container.querySelector<HTMLInputElement>(
        "[aria-label='Filter direct messages']",
    )!;
    filter.focus();
    const type = (text: string): void => {
        filter.value = text;
        filter.dispatchEvent(new InputEvent("input", {bubbles: true}));
        flush();
    };
    type("king");
    expect(conversations(container)).toHaveLength(2);
    expect(container.querySelector(".phone-dm-highlighted")).not.toBeNull();
    type("nobody");
    expect(container.querySelector(".phone-dms-empty")!.textContent).toBe("No matches.");
});

it("has only the channels for a spectator", () => {
    const state = make_state();
    state.is_spectator = true;
    const {container} = render_screen({state});
    expect(container.querySelector("[role=tab]")).toBeNull();
    expect(container.querySelector(".channel-row")).not.toBeNull();
});

it("remembers the list that showed last", () => {
    const [list, set_list] = create_phone_list();
    expect(list()).toBe("channels");
    set_list("direct_messages");
    flush();
    expect(list()).toBe("direct_messages");
    expect(create_phone_list()[0]()).toBe("direct_messages");
});

function state_with_channel_messages(): AppState {
    return make_app_state({
        channels: {
            9: make_channel({stream_id: 9, name: "Denmark"}),
            10: make_channel({stream_id: 10, name: "Verona", is_muted: true}),
            11: make_channel({stream_id: 11, name: "core team"}),
            12: make_channel({stream_id: 12, name: "quiet b"}),
            13: make_channel({stream_id: 13, name: "quiet a"}),
        },
        messages: {
            20: make_channel_message({id: 20, stream_id: 11, sender_id: 8, topic: ""}),
            25: make_channel_message({id: 25, stream_id: 9, sender_id: 12, topic: "dinner"}),
            30: make_channel_message({id: 30, stream_id: 9, sender_id: 11, topic: "lunch"}),
            35: make_direct_message({id: 35}),
            40: make_channel_message({id: 40, stream_id: 9, sender_id: 12, topic: "noise"}),
            50: make_channel_message({id: 50, stream_id: 10, sender_id: 12, topic: "plays"}),
        },
        user_topics: make_user_topics({9: {noise: "muted"}}),
        recent_view_history: {status: "loaded", oldest_message_id: 20, found_oldest: true},
    });
}

it("lists the channels by their last message, and says who wrote where", () => {
    const {container, update} = render_screen({state: state_with_channel_messages()});
    expect(channels(container)).toEqual([
        ["Denmark", "You in lunch", ""],
        ["core team", "King in general chat", ""],
        // Without messages, by name.
        ["quiet a", undefined, ""],
        ["quiet b", undefined, ""],
        // Muted channels come last, however new.
        ["Verona", "Othello in plays", ""],
    ]);
    expect(container.querySelectorAll(".phone-row-time")).toHaveLength(3);

    // A new message moves its channel to the top.
    update((draft) => {
        draft.messages[60] = make_channel_message({
            id: 60,
            stream_id: 12,
            sender_id: 12,
            topic: "soup",
        });
    });
    expect(channels(container)[0]).toEqual(["quiet b", "Othello in soup", ""]);

    // Bots keep their whole name.
    update((draft) => {
        draft.users[12]!.is_bot = true;
    });
    expect(channels(container)[0]).toEqual(["quiet b", "Othello, the Moor of Venice in soup", ""]);

    // A muted user's name is left out.
    update((draft) => {
        draft.muted_users[12] = 1_764_000_000;
    });
    expect(channels(container)[0]).toEqual(["quiet b", "soup", ""]);
});

it("marks pinned channels, at the top, and muted ones, at the end", () => {
    const state = state_with_channel_messages();
    state.channels[11]!.pin_to_top = true;
    const {container} = render_screen({state});
    const rows = [...container.querySelectorAll(".channel-row")];
    expect(rows[0]!.textContent).toMatch(/^core team.*King in general chatPinned$/);
    expect(rows[1]!.textContent).toMatch(/^Denmark.*You in lunch$/);
    expect(rows.at(-1)!.textContent).toMatch(/^Verona.*Othello in playsMuted$/);
});

it("does not take a message from before the loaded history for the last one", () => {
    const state = state_with_channel_messages();
    state.recent_view_history.oldest_message_id = 30;
    state.recent_view_history.found_oldest = false;
    const {container} = render_screen({state});
    expect(channels(container).slice(0, 2)).toEqual([
        ["Denmark", "You in lunch", ""],
        ["core team", undefined, ""],
    ]);
});

it("shows a muted topic of a channel that has no others", () => {
    const state = state_with_channel_messages();
    delete state.messages[25];
    delete state.messages[30];
    const {container} = render_screen({state});
    expect(channels(container)[0]).toEqual(["Denmark", "Othello in noise", ""]);
});

it("follows the messages only while the list shows", () => {
    const {container, update, set_is_open} = render_screen({state: state_with_channel_messages()});
    set_is_open(false);
    update((draft) => {
        draft.messages[60] = make_channel_message({id: 60, stream_id: 12, topic: "soup"});
    });
    expect(channels(container)[0]![0]).toBe("Denmark");
    set_is_open(true);
    expect(channels(container)[0]![0]).toBe("quiet b");
});

it("loads the last messages once the list shows", async () => {
    const state = state_with_channel_messages();
    state.recent_view_history = {
        status: "not_loaded",
        oldest_message_id: undefined,
        found_oldest: false,
    };
    const load_recent_view_history = vi.fn().mockRejectedValue(new Error("offline"));
    const load_more_recent_view_history = vi.fn().mockResolvedValue(undefined);
    const {container, update, set_is_open} = render_screen({
        state,
        actions: {load_recent_view_history, load_more_recent_view_history},
    });
    await Promise.resolve();
    expect(load_recent_view_history).toHaveBeenCalledOnce();
    // The channels show all the same.
    expect(channels(container)).toHaveLength(5);

    // What failed is tried again only when the list is opened again.
    update((draft) => {
        draft.recent_view_history.status = "failed";
    });
    expect(load_recent_view_history).toHaveBeenCalledOnce();
    set_is_open(false);
    set_is_open(true);
    expect(load_recent_view_history).toHaveBeenCalledTimes(2);

    // With a part of the history, it goes on from there.
    update((draft) => {
        draft.recent_view_history.oldest_message_id = 30;
    });
    set_is_open(false);
    set_is_open(true);
    await Promise.resolve();
    expect(load_recent_view_history).toHaveBeenCalledTimes(2);
    expect(load_more_recent_view_history).toHaveBeenCalledOnce();
});

it("filters the channels in the same order, by their names only", () => {
    const state = state_with_channel_messages();
    state.messages[22] = make_channel_message({id: 22, stream_id: 12});
    const {container} = render_screen({state});
    const filter = container.querySelector<HTMLInputElement>(".left-sidebar-filter-input")!;
    function names_for(search: string): (string | null | undefined)[] {
        filter.value = search;
        filter.dispatchEvent(new InputEvent("input", {bubbles: true}));
        flush();
        return channels(container).map(([name]) => name);
    }
    expect(names_for("quiet")).toEqual(["quiet b", "quiet a"]);
    // Not the title "Channels" of the sidebar's section.
    expect(names_for("ch")).toEqual([]);
});

it("has a menu without what is about sections", () => {
    const {container} = render_screen();
    const button = container.querySelector<HTMLButtonElement>(".left-sidebar-filter-menu-button")!;
    expect(button.getAttribute("aria-label")).toBe("Left sidebar options");
    button.click();
    flush();
    const request = open_popover();
    expect(request).toMatchObject({kind: "left_sidebar_menu", set_all_collapsed: undefined});
    close_popover();
});
