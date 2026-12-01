import {createSignal, flush} from "solid-js";
import {afterEach, describe, expect, it, vi} from "vitest";

import {compose_drafts} from "../../src/compose/compose_drafts.ts";
import {LeftSidebar} from "../../src/left_sidebar/left_sidebar.tsx";
import type {Narrow} from "../../src/narrow_url.ts";
import type {AppState} from "../../src/state/types.ts";
import {add_unread, count_unread_topics, remove_unread} from "../../src/state/unread.ts";
import {
    make_app_state,
    make_channel,
    make_channel_info,
    make_user_group,
} from "../fixtures/app_state.ts";
import {render_with_app} from "../fixtures/render_with_app.tsx";

let dispose: (() => void) | undefined;

afterEach(() => {
    dispose?.();
    dispose = undefined;
    localStorage.clear();
});

function unread(...message_ids: number[]): Record<number, true> {
    return Object.fromEntries(message_ids.map((message_id) => [message_id, true]));
}

function make_state(): AppState {
    return make_app_state({
        channels: {
            9: make_channel({stream_id: 9, name: "Denmark", color: "#76ce90"}),
            10: make_channel({stream_id: 10, name: "Verona", color: "#c2726a", is_muted: true}),
            11: make_channel({stream_id: 11, name: "core team", invite_only: true}),
            12: make_channel({stream_id: 12, name: "announce", is_web_public: true}),
            13: make_channel({stream_id: 13, name: "Scotland", pin_to_top: true}),
        },
        topics: {
            9: [
                {topic: "lunch", max_message_id: 30},
                {topic: "✔ plans", max_message_id: 20},
                {topic: "", max_message_id: 10},
            ],
            10: [{topic: "plays", max_message_id: 40}],
        },
        unread_message_ids: unread(1, 2, 3, 4, 5),
        unread_channel_messages: {
            1: {stream_id: 9, topic: "lunch"},
            2: {stream_id: 9, topic: "lunch"},
            3: {stream_id: 10, topic: "plays"},
            4: {stream_id: 11, topic: "secrets"},
        },
        unread_direct_messages: {5: "8"},
        recent_dm_conversations: {"8": 5, "8,12": 4},
    });
}

function render_sidebar(
    narrow: Narrow | undefined,
    state: AppState = make_state(),
    hash = "",
): {
    container: HTMLElement;
    state: AppState;
    set_state: (update: (draft: AppState) => void) => void;
    set_narrow: (narrow: Narrow | undefined, hash?: string) => void;
} {
    const [current_narrow, set_current_narrow] = createSignal(narrow);
    const [current_hash, set_current_hash] = createSignal(hash);
    const app = render_with_app(
        () => <LeftSidebar narrow={current_narrow()} hash={current_hash()} />,
        {state},
    );
    dispose = app.dispose;
    return {
        container: app.container,
        state: app.state,
        set_state: app.update,
        set_narrow(new_narrow, new_hash = "") {
            set_current_narrow(new_narrow);
            set_current_hash(new_hash);
            flush();
        },
    };
}

function channel_rows(container: HTMLElement): HTMLAnchorElement[] {
    return [...container.querySelectorAll<HTMLAnchorElement>(".channel-row")];
}

function row_text(row: Element): {name: string; count: string} {
    return {
        name: row.querySelector(".row-name, .topic-name")?.textContent ?? "",
        count: row.querySelector(".unread-count")?.textContent ?? "",
    };
}

function view_rows(container: HTMLElement): HTMLAnchorElement[] {
    return [...container.querySelectorAll<HTMLAnchorElement>(".view-row")];
}

function view_row(container: HTMLElement, name: string): HTMLAnchorElement {
    const row = view_rows(container).find((view) => row_text(view).name === name);
    expect(row).toBeDefined();
    return row!;
}

function section_toggle(container: HTMLElement, title: string): HTMLButtonElement {
    const toggle = [
        ...container.querySelectorAll<HTMLButtonElement>(".left-sidebar-section-toggle"),
    ].find((button) => button.querySelector(".left-sidebar-title")?.textContent === title);
    expect(toggle).toBeDefined();
    return toggle!;
}

function hidden_channels_toggle(container: HTMLElement): HTMLButtonElement | null {
    return container.querySelector(".left-sidebar-hidden-channels-toggle");
}

function filter(container: HTMLElement, text: string): HTMLInputElement {
    const input = container.querySelector<HTMLInputElement>(".left-sidebar-filter-input")!;
    input.value = text;
    input.dispatchEvent(new InputEvent("input", {bubbles: true}));
    flush();
    return input;
}

it("lists the views in Zulip's order, with their links and counts", () => {
    const state = make_state();
    state.unread_mention_count = 2;
    state.starred_message_count = 7;
    const {container} = render_sidebar({kind: "combined_feed"}, state);
    expect(view_rows(container).map((row) => [row_text(row), row.getAttribute("href")])).toEqual([
        // The home view shows the unreads outside muted channels.
        [{name: "Inbox", count: "4"}, "#inbox"],
        [{name: "Recent conversations", count: ""}, "#recent"],
        [{name: "Combined feed", count: ""}, "#feed"],
        [{name: "Mentions", count: "2"}, "#narrow/is/mentioned"],
        [{name: "Reactions", count: ""}, "#narrow/has/reaction/sender/me"],
        [{name: "Starred messages", count: "7"}, "#narrow/is/starred"],
        [{name: "Drafts", count: ""}, "#drafts"],
    ]);
    expect(
        view_rows(container).map((row) => row.querySelector(".view-icon")?.classList[1]),
    ).toEqual([
        "zulip-icon-inbox",
        "zulip-icon-recent",
        "zulip-icon-all-messages",
        "zulip-icon-at-sign",
        "zulip-icon-smile-bigger",
        "zulip-icon-star",
        "zulip-icon-drafts",
    ]);
    // Starred messages and drafts are not unread, and read quieter.
    expect(
        view_row(container, "Starred messages")
            .querySelector(".unread-count")
            ?.classList.contains("unread-count-quiet"),
    ).toBe(true);
    expect(
        view_row(container, "Mentions")
            .querySelector(".unread-count")
            ?.classList.contains("unread-count-quiet"),
    ).toBe(false);
});

it("puts the unread count on the user's home view", () => {
    const state = make_state();
    state.user_settings.web_home_view = "recent_topics";
    const {container, set_state} = render_sidebar({kind: "combined_feed"}, state);
    expect(row_text(view_row(container, "Recent conversations")).count).toBe("4");
    expect(row_text(view_row(container, "Inbox")).count).toBe("");
    set_state((draft) => {
        draft.user_settings.web_home_view = "all_messages";
    });
    expect(row_text(view_row(container, "Combined feed")).count).toBe("4");
});

it("hides the starred count unless the user shows it", () => {
    const state = make_state();
    state.starred_message_count = 7;
    state.user_settings.starred_message_counts = false;
    const {container} = render_sidebar(undefined, state);
    expect(row_text(view_row(container, "Starred messages")).count).toBe("");
});

it("counts the drafts live", () => {
    const {container, state} = render_sidebar(undefined);
    compose_drafts(state).add({
        kind: "channel",
        channel_id: 9,
        topic: "lunch",
        content: "Pizza?",
        updated_at: 1000,
        is_sending_saving: false,
    });
    flush();
    expect(row_text(view_row(container, "Drafts")).count).toBe("1");
});

it("highlights the current view", () => {
    const {container, set_narrow} = render_sidebar({kind: "combined_feed"});
    const current = (): string[] =>
        [...container.querySelectorAll("[aria-current='page']")].map((row) => row_text(row).name);
    expect(current()).toEqual(["Combined feed"]);
    expect(
        view_row(container, "Combined feed")
            .closest(".left-sidebar-item")
            ?.classList.contains("is-active"),
    ).toBe(true);
    for (const [narrow, name] of [
        [{kind: "mentions"}, "Mentions"],
        [{kind: "starred"}, "Starred messages"],
        [{kind: "my_reactions"}, "Reactions"],
    ] as const) {
        set_narrow(narrow);
        expect(current()).toEqual([name]);
    }
    for (const [hash, name] of [
        ["#inbox", "Inbox"],
        ["#recent", "Recent conversations"],
        ["#recent_topics", "Recent conversations"],
        ["#drafts", "Drafts"],
    ] as const) {
        set_narrow(undefined, hash);
        expect(current()).toEqual([name]);
    }
    set_narrow(undefined, "#settings");
    expect(current()).toEqual([]);
});

it("lists direct message conversations with presence and unread counts", () => {
    const {container} = render_sidebar({kind: "dm", user_ids: [8]});
    const rows = [...container.querySelectorAll<HTMLAnchorElement>(".dm-row")];
    expect(rows.map((row) => [row_text(row), row.getAttribute("href")])).toEqual([
        [{name: "King Hamlet", count: "1"}, "#narrow/dm/8-King-Hamlet"],
        [{name: "King Hamlet, Othello, the Moor of Venice", count: ""}, "#narrow/dm/8,12-group"],
    ]);
    expect(rows[0]?.getAttribute("aria-current")).toBe("page");
    expect(rows[0]?.querySelector(".dm-presence-offline")).not.toBeNull();
    expect(rows[1]?.querySelector(".dm-group-icon")).not.toBeNull();
    expect(section_toggle(container, "Direct messages")).toBeDefined();
});

it("marks bots in the direct message list", () => {
    const state = make_state();
    state.users[8]!.is_bot = true;
    const {container} = render_sidebar(undefined, state);
    expect(container.querySelectorAll(":scope .dm-row .dm-bot-icon")).toHaveLength(1);
});

it("shows more conversations on request", () => {
    const state = make_state();
    for (let user_id = 20; user_id < 30; user_id += 1) {
        state.users[user_id] = {...state.users[8]!, user_id, full_name: `User ${user_id}`};
        state.recent_dm_conversations[String(user_id)] = 100 - user_id;
    }
    const {container} = render_sidebar(undefined, state);
    // The eight newest, and the older one with unread messages.
    expect(container.querySelectorAll(".dm-row")).toHaveLength(9);
    const more = [...container.querySelectorAll<HTMLButtonElement>(".left-sidebar-more-row")].find(
        (button) => button.textContent.startsWith("More conversations"),
    );
    expect(more?.textContent).toBe("More conversations");
    more?.click();
    flush();
    expect(container.querySelectorAll(".dm-row")).toHaveLength(12);
    expect(more?.textContent).toBe("Show fewer conversations");
    expect(more?.getAttribute("aria-expanded")).toBe("true");
});

it("hides the direct messages section without conversations", () => {
    const state = make_state();
    state.recent_dm_conversations = {};
    const {container} = render_sidebar(undefined, state);
    expect(container.querySelector(".dm-row")).toBeNull();
    expect(
        [...container.querySelectorAll(".left-sidebar-title")].map((title) => title.textContent),
    ).toEqual(["Views", "Pinned channels", "Other"]);
});

it("lists channels in sidebar order, with muted ones on request", () => {
    const {container} = render_sidebar({kind: "combined_feed"});
    expect(channel_rows(container).map((row) => row_text(row))).toEqual([
        {name: "Scotland", count: ""},
        {name: "announce", count: ""},
        {name: "core team", count: "1"},
        {name: "Denmark", count: "2"},
    ]);
    const toggle = hidden_channels_toggle(container);
    expect(toggle?.textContent).toBe("1 muted");
    expect(toggle?.getAttribute("aria-expanded")).toBe("false");
    toggle?.click();
    flush();
    expect(toggle?.getAttribute("aria-expanded")).toBe("true");
    expect(channel_rows(container).map((row) => row_text(row))).toContainEqual({
        name: "Verona",
        count: "1",
    });
    const muted = [...container.querySelectorAll(":scope .channel-item.is-muted .row-name")];
    expect(muted.map((name) => name.textContent)).toEqual(["Verona"]);
});

it("names the channels it keeps behind the toggle", () => {
    const state = make_state();
    state.user_settings.demote_inactive_streams = "always";
    state.channels[12]!.is_recently_active = false;
    const {container, set_state} = render_sidebar(undefined, state);
    expect(hidden_channels_toggle(container)?.textContent).toBe("2 inactive or muted");
    set_state((draft) => {
        draft.channels[10]!.is_muted = false;
        draft.channels[10]!.is_recently_active = true;
    });
    expect(hidden_channels_toggle(container)?.textContent).toBe("1 inactive");
});

it("shows a hidden channel while it is the current one", () => {
    const {container} = render_sidebar({kind: "channel", channel_id: 10});
    expect(hidden_channels_toggle(container)?.getAttribute("aria-expanded")).toBe("false");
    expect(channel_rows(container).map((row) => row_text(row).name)).toContain("Verona");
    expect(container.querySelector(".topic-row")?.textContent).toBe("plays1");
});

it("counts channels as Zulip does, and masks counts as the setting says", () => {
    // In the muted channel, which shows it although it is muted.
    const {container, set_state} = render_sidebar({kind: "channel", channel_id: 10});
    const counts = (): Record<string, string> =>
        Object.fromEntries(
            channel_rows(container).map((row) => [
                row_text(row).name,
                `${row_text(row).count}${row.querySelector(".unread-count-masked") === null ? "" : " masked"}`,
            ]),
        );
    // The muted channel's count is a dot.
    expect(counts()).toMatchObject({"core team": "1", Denmark: "2", Verona: "1 masked"});
    set_state((draft) => {
        draft.user_settings.web_stream_unreads_count_display_policy = "no_channels";
    });
    expect(counts()).toMatchObject({
        "core team": "1 masked",
        Denmark: "2 masked",
        Verona: "1 masked",
    });
    set_state((draft) => {
        draft.user_settings.web_stream_unreads_count_display_policy = "all_channels";
        // A muted topic's unread messages leave the channel's count.
        draft.user_topics[9] = {lunch: "muted"};
    });
    expect(counts()).toMatchObject({"core team": "1", Denmark: "", Verona: "1"});
});

it("links channels to their narrows", () => {
    const {container} = render_sidebar({kind: "combined_feed"});
    expect(channel_rows(container).map((row) => row.getAttribute("href"))).toEqual([
        "#narrow/channel/13-Scotland",
        "#narrow/channel/12-announce",
        "#narrow/channel/11-core-team",
        "#narrow/channel/9-Denmark",
    ]);
});

it("shows each channel's privacy icon in its color", () => {
    const {container} = render_sidebar({kind: "combined_feed"});
    const icons = channel_rows(container).map(
        (row) => row.querySelector(".channel-icon")?.classList[1],
    );
    expect(icons).toEqual([
        "zulip-icon-hashtag",
        "zulip-icon-globe",
        "zulip-icon-lock",
        "zulip-icon-hashtag",
    ]);
    const denmark = channel_rows(container)[3]?.closest<HTMLElement>(".channel-item");
    expect(denmark?.style.getPropertyValue("--color-sidebar-channel")).toBe("#42c071");
});

it("highlights the current channel and shows its topics", () => {
    const {container} = render_sidebar({kind: "channel", channel_id: 9});
    expect(container.querySelectorAll(".view-row[aria-current]")).toHaveLength(0);

    const active = container.querySelectorAll(".channel-item.is-active");
    expect(active).toHaveLength(1);
    expect(active[0]?.querySelector(".row-name")?.textContent).toBe("Denmark");
    expect(active[0]?.querySelector(".channel-row")?.getAttribute("aria-current")).toBe("page");

    const topic_rows = [...container.querySelectorAll(".topic-row")];
    expect(topic_rows.map((row) => [row_text(row), row.getAttribute("href")])).toEqual([
        [{name: "lunch", count: "2"}, "#narrow/channel/9-Denmark/topic/lunch"],
        [{name: "✔ plans", count: ""}, "#narrow/channel/9-Denmark/topic/.E2.9C.94.20plans"],
        [{name: "general chat", count: ""}, "#narrow/channel/9-Denmark/topic/"],
    ]);
    expect(topic_rows[1]?.querySelector(".topic-resolved-check")).not.toBeNull();
    expect(topic_rows[2]?.querySelector(".topic-name-empty")).not.toBeNull();
    expect(container.querySelectorAll(".topic-item.is-active")).toHaveLength(0);
});

it("names the empty topic as the realm does", () => {
    const state = make_state();
    state.realm.realm_empty_topic_display_name = "misc";
    const {container} = render_sidebar({kind: "channel", channel_id: 9}, state);
    expect(container.querySelector(".topic-name-empty")?.textContent).toBe("misc");
});

it("highlights the current topic, not its channel", () => {
    const {container} = render_sidebar({kind: "topic", channel_id: 9, topic: "LUNCH"});
    expect(container.querySelectorAll(".channel-item.is-active")).toHaveLength(0);
    const active = container.querySelectorAll(":scope .topic-item.is-active .topic-row");
    expect(active).toHaveLength(1);
    expect(active[0]?.textContent).toBe("lunch2");
    expect(active[0]?.getAttribute("aria-current")).toBe("page");
});

it("shows a current topic with no messages", () => {
    const {container} = render_sidebar({kind: "topic", channel_id: 12, topic: "new topic"});
    const rows = [...container.querySelectorAll(".topic-row")];
    expect(rows.map((row) => row.textContent)).toEqual(["new topic"]);
});

it("shows no topic list for a channel without topics", () => {
    const {container} = render_sidebar({kind: "channel", channel_id: 12});
    expect(container.querySelectorAll(".topic-list")).toHaveLength(0);
});

it("shows all topics on request, until the channel changes", () => {
    const state = make_state();
    state.topics[9] = Array.from({length: 8}, (_, i) => ({
        topic: `topic ${i}`,
        max_message_id: 100 - i,
    }));
    state.unread_channel_messages = {1: {stream_id: 9, topic: "topic 7"}};
    state.unread_topic_counts = count_unread_topics(state.unread_channel_messages);
    const {container, set_narrow} = render_sidebar({kind: "channel", channel_id: 9}, state);
    const more = (): HTMLButtonElement | null =>
        container.querySelector(":scope .topic-list .left-sidebar-more-row");
    // The unread topic 7 is shown with the six newest.
    expect(container.querySelectorAll(".topic-row:not(.left-sidebar-more-row)")).toHaveLength(7);
    expect(more()?.textContent).toBe("Show all topics");
    more()?.click();
    flush();
    expect(container.querySelectorAll(".topic-row:not(.left-sidebar-more-row)")).toHaveLength(8);
    expect(more()?.textContent).toBe("Show fewer topics");

    set_narrow({kind: "channel", channel_id: 10});
    set_narrow({kind: "channel", channel_id: 9});
    expect(more()?.textContent).toBe("Show all topics");
});

it("collapses and expands sections", () => {
    const {container} = render_sidebar({kind: "channel", channel_id: 9});
    const views = section_toggle(container, "Views");
    const views_list = document.querySelector<HTMLElement>(
        `#${views.getAttribute("aria-controls")}`,
    );
    expect(views.getAttribute("aria-expanded")).toBe("true");
    expect(views_list?.hidden).toBe(false);

    views.click();
    flush();
    expect(views.getAttribute("aria-expanded")).toBe("false");
    expect(views_list?.hidden).toBe(true);

    views.click();
    flush();
    expect(views.getAttribute("aria-expanded")).toBe("true");
    expect(views_list?.hidden).toBe(false);

    // A collapsed channel section keeps the current channel, and
    // shows its unread count.
    const channels = section_toggle(container, "Other");
    expect(channels.querySelector(".left-sidebar-section-count")).toBeNull();
    channels.click();
    flush();
    expect(channels.getAttribute("aria-expanded")).toBe("false");
    expect(channels.querySelector(".left-sidebar-section-count")?.textContent).toBe("3");
    const shown = channel_rows(container).filter((row) => row.closest("[hidden]") === null);
    expect(shown.map((row) => row_text(row).name)).toEqual(["Scotland", "Denmark"]);
    expect(
        [...container.querySelectorAll(".topic-row")].filter(
            (row) => row.closest("[hidden]") === null,
        ),
    ).toHaveLength(3);

    channels.click();
    flush();
    expect(channel_rows(container).filter((row) => row.closest("[hidden]") === null)).toHaveLength(
        4,
    );
});

it("keeps the current conversation in collapsed direct messages", () => {
    const {container} = render_sidebar({kind: "dm", user_ids: [8, 12]});
    const toggle = section_toggle(container, "Direct messages");
    toggle.click();
    flush();
    expect(toggle.querySelector(".left-sidebar-section-count")?.textContent).toBe("1");
    const shown = [...container.querySelectorAll(".dm-row")].filter(
        (row) => row.closest("[hidden]") === null,
    );
    expect(shown.map((row) => row_text(row).name)).toEqual([
        "King Hamlet, Othello, the Moor of Venice",
    ]);
});

it("groups channels into folders when the user shows them", () => {
    const state = make_state();
    state.channel_folders = {1: {id: 1, name: "Engineering", order: 1, is_archived: false}};
    state.channels[11]!.folder_id = 1;
    const {container, set_state} = render_sidebar(undefined, state);
    const titles = (): string[] =>
        [...container.querySelectorAll(".left-sidebar-title")].map((title) => title.textContent);
    expect(titles()).toEqual([
        "Views",
        "Direct messages",
        "Pinned channels",
        "Engineering",
        "Other",
    ]);
    set_state((draft) => {
        draft.user_settings.web_left_sidebar_show_channel_folders = false;
    });
    expect(titles()).toEqual(["Views", "Direct messages", "Pinned channels", "Other"]);
});

it("filters views, conversations, channels and topics", () => {
    const {container} = render_sidebar({kind: "channel", channel_id: 9});
    const shown_names = (): string[] =>
        [...container.querySelectorAll(".left-sidebar-row")].map((row) => row_text(row).name);

    const input = filter(container, "den");
    expect(shown_names()).toEqual(["Denmark", "lunch", "✔ plans", "general chat"]);

    filter(container, "lunch");
    expect(shown_names()).toEqual(["Denmark", "lunch"]);

    filter(container, "hamlet");
    expect(shown_names()).toEqual(["King Hamlet", "King Hamlet, Othello, the Moor of Venice"]);

    filter(container, "star");
    expect(shown_names()).toEqual(["Starred messages"]);

    // Muted channels are found too, without the toggle.
    filter(container, "ver");
    expect(shown_names()).toEqual(["Verona"]);
    expect(hidden_channels_toggle(container)).toBeNull();

    filter(container, "zzz");
    expect(shown_names()).toEqual([]);
    expect(container.querySelector(".left-sidebar-empty")?.textContent).toBe("No matches.");

    // Esc clears the filter.
    input.dispatchEvent(new KeyboardEvent("keydown", {key: "Escape", bubbles: true}));
    flush();
    expect(input.value).toBe("");
    expect(container.querySelector(".left-sidebar-empty")).toBeNull();
    expect(shown_names()).toContain("Scotland");
});

it("shows collapsed sections while filtering", () => {
    const {container} = render_sidebar(undefined);
    section_toggle(container, "Other").click();
    flush();
    filter(container, "den");
    expect(section_toggle(container, "Other").getAttribute("aria-expanded")).toBe("true");
    filter(container, "");
    expect(section_toggle(container, "Other").getAttribute("aria-expanded")).toBe("false");
});

it("renders no landmark of its own", () => {
    const {container} = render_sidebar({kind: "combined_feed"});
    expect(container.querySelector("nav, [role]")).toBeNull();
    expect([...container.querySelectorAll("h2")].map((heading) => heading.textContent)).toEqual([
        "Views",
        "Direct messages",
        "Pinned channels",
        "Other",
    ]);
});

it("updates counts live and pops changed counts", () => {
    const {container, set_state} = render_sidebar({kind: "channel", channel_id: 9});
    const denmark_count = (): Element | null =>
        container.querySelector(":scope .channel-item.is-active .channel-row .unread-count");
    expect(denmark_count()?.classList.contains("unread-count-pop")).toBe(false);

    set_state((draft) => {
        add_unread(draft, 6, {stream_id: 9, topic: "plans"});
    });
    expect(denmark_count()?.textContent).toBe("3");
    expect(denmark_count()?.classList.contains("unread-count-pop")).toBe(true);
    expect(row_text(view_row(container, "Inbox")).count).toBe("5");
    // Counts that did not change do not pop.
    const core_count = channel_rows(container)[2]?.querySelector(".unread-count");
    expect(core_count?.textContent).toBe("1");
    expect(core_count?.classList.contains("unread-count-pop")).toBe(false);

    denmark_count()?.dispatchEvent(new Event("animationend"));
    expect(denmark_count()?.classList.contains("unread-count-pop")).toBe(false);

    // Counts that drop to zero clear without a pop.
    set_state((draft) => {
        for (const message_id of [1, 2, 6]) {
            remove_unread(draft, message_id);
        }
    });
    expect(denmark_count()?.textContent).toBe("");
    expect(denmark_count()?.classList.contains("unread-count-pop")).toBe(false);
});

it("keeps topic rows across updates, so their counts pop", () => {
    const {container, set_state} = render_sidebar({kind: "channel", channel_id: 9});
    const plans_row = container.querySelectorAll(".topic-row")[1];
    set_state((draft) => {
        add_unread(draft, 6, {stream_id: 9, topic: "✔ plans"});
    });
    const rows = container.querySelectorAll(".topic-row");
    expect(rows[1]).toBe(plans_row);
    const count = plans_row?.querySelector(".unread-count");
    expect(count?.textContent).toBe("1");
    expect(count?.classList.contains("unread-count-pop")).toBe(true);
    expect(rows[0]?.querySelector(".unread-count")?.classList.contains("unread-count-pop")).toBe(
        false,
    );
});

it("follows narrow and channel changes", () => {
    const {container, set_state, set_narrow} = render_sidebar({kind: "combined_feed"});
    set_narrow({kind: "channel", channel_id: 9});
    expect(container.querySelector(":scope .channel-item.is-active .row-name")?.textContent).toBe(
        "Denmark",
    );

    set_state((draft) => {
        draft.channels[9]!.name = "Agincourt";
    });
    expect(channel_rows(container).map((row) => row_text(row).name)).toEqual([
        "Scotland",
        "Agincourt",
        "announce",
        "core team",
    ]);
    expect(container.querySelector(".topic-row")?.getAttribute("href")).toBe(
        "#narrow/channel/9-Agincourt/topic/lunch",
    );
});

it("leads to the Channels overlay", () => {
    const state = make_state();
    state.channel_folders = {1: {id: 1, name: "Engineering", order: 1, is_archived: false}};
    state.channels[11]!.folder_id = 1;
    const {container, set_state} = render_sidebar({kind: "combined_feed"}, state);
    const button_headings = (): (string | undefined)[] =>
        [...container.querySelectorAll(".browse-channels-button")].map(
            (button) => button.closest("h2")?.querySelector(".left-sidebar-title")?.textContent,
        );
    // Beside the last channels heading only.
    expect(button_headings()).toEqual(["Other"]);
    const button = container.querySelector(".browse-channels-button");
    expect(button?.getAttribute("href")).toBe("#channels/all");
    expect(button?.getAttribute("aria-label")).toBe("Browse channels");
    expect(container.querySelector(".browse-channels-link")).toBeNull();

    set_state((draft) => {
        draft.unsubscribed_channels[20] = make_channel_info({stream_id: 20});
    });
    const link = container.querySelector(".browse-channels-link");
    expect(link?.textContent).toBe("Browse 1 more channel");
    expect(link?.getAttribute("href")).toBe("#channels/available");
    set_state((draft) => {
        draft.unsubscribed_channels[21] = make_channel_info({stream_id: 21});
        // A private channel the user may not join is not counted.
        draft.unsubscribed_channels[22] = make_channel_info({stream_id: 22, invite_only: true});
    });
    expect(container.querySelector(".browse-channels-link")?.textContent).toBe(
        "Browse 2 more channels",
    );

    // Without other channels, it is beside the last folder.
    set_state((draft) => {
        for (const channel_id of [9, 10, 12]) {
            Reflect.deleteProperty(draft.channels, channel_id);
        }
    });
    expect(button_headings()).toEqual(["Engineering"]);

    // Users who may create channels are offered that instead.
    set_state((draft) => {
        draft.user_groups[14] = make_user_group({id: 14, name: "role:members", members: [11]});
        draft.unsubscribed_channels = {};
    });
    const create_button = container.querySelector(".browse-channels-button");
    expect(create_button?.getAttribute("href")).toBe("#channels/new");
    expect(create_button?.getAttribute("aria-label")).toBe("Create a channel");
    expect(container.querySelector(".browse-channels-link")?.textContent).toBe("Create a channel");
    expect(container.querySelector(".browse-channels-link")?.getAttribute("href")).toBe(
        "#channels/new",
    );
});

describe("a click on a channel", () => {
    afterEach(() => {
        window.location.hash = "";
    });

    function click_channel(
        container: HTMLElement,
        name: string,
        init: MouseEventInit = {},
    ): boolean {
        const row = channel_rows(container).find((channel) => row_text(channel).name === name);
        expect(row).toBeDefined();
        return row!.dispatchEvent(
            new MouseEvent("click", {bubbles: true, cancelable: true, ...init}),
        );
    }

    function with_default_view(value: number): AppState {
        const state = make_state();
        state.settings_data = {user_settings: {web_channel_default_view: value}};
        return state;
    }

    it("opens the top topic, and from it the channel feed", async () => {
        const {container, set_narrow} = render_sidebar({kind: "combined_feed"});
        click_channel(container, "Denmark");
        await vi.waitFor(() => {
            expect(window.location.hash).toBe("#narrow/channel/9-Denmark/topic/lunch");
        });
        set_narrow({kind: "topic", channel_id: 9, topic: "lunch"});
        click_channel(container, "Denmark");
        await vi.waitFor(() => {
            expect(window.location.hash).toBe("#narrow/channel/9-Denmark");
        });
    });

    it("follows the user's setting live", async () => {
        const {container, set_state} = render_sidebar(
            {kind: "combined_feed"},
            with_default_view(2),
        );
        click_channel(container, "Denmark");
        await vi.waitFor(() => {
            expect(window.location.hash).toBe("#narrow/channel/9-Denmark");
        });
        set_state((draft) => {
            draft.settings_data = {user_settings: {web_channel_default_view: 1}};
        });
        click_channel(container, "Denmark");
        await vi.waitFor(() => {
            expect(window.location.hash).toBe("#narrow/channel/9-Denmark/topic/lunch");
        });
    });

    it("keeps modified clicks for the browser", async () => {
        const {container} = render_sidebar({kind: "combined_feed"});
        const prevented: boolean[] = [];
        // Records whether the sidebar took the click, and keeps the
        // test environment from following the link.
        container.addEventListener("click", (event) => {
            prevented.push(event.defaultPrevented);
            event.preventDefault();
        });
        click_channel(container, "Denmark", {metaKey: true});
        click_channel(container, "Denmark", {ctrlKey: true});
        click_channel(container, "Denmark", {shiftKey: true});
        expect(prevented).toEqual([false, false, false]);
        await Promise.resolve();
        expect(window.location.hash).toBe("");
        click_channel(container, "Denmark");
        expect(prevented).toEqual([false, false, false, true]);
        await vi.waitFor(() => {
            expect(window.location.hash).toBe("#narrow/channel/9-Denmark/topic/lunch");
        });
    });

    it("fetches the topics of a channel without known topics", async () => {
        const state = make_state();
        state.settings_data = {user_settings: {web_channel_default_view: 4}};
        const app: ReturnType<typeof render_with_app> = render_with_app(
            () => <LeftSidebar narrow={{kind: "combined_feed"}} hash="" />,
            {
                state,
                actions: {
                    async refresh_topics(channel_id) {
                        await Promise.resolve();
                        app.update((draft) => {
                            draft.topics[channel_id] = [
                                {topic: "lunch", max_message_id: 50},
                                {topic: "secrets", max_message_id: 40},
                            ];
                        });
                    },
                },
            },
        );
        dispose = app.dispose;
        click_channel(app.container, "core team");
        await vi.waitFor(() => {
            expect(window.location.hash).toBe("#narrow/channel/11-core-team/topic/secrets");
        });
    });

    it("opens a channel's feed when its topics fail to load", async () => {
        const app = render_with_app(
            () => <LeftSidebar narrow={{kind: "combined_feed"}} hash="" />,
            {
                state: make_state(),
                actions: {
                    async refresh_topics() {
                        await Promise.reject(new Error("offline"));
                    },
                },
            },
        );
        dispose = app.dispose;
        click_channel(app.container, "core team");
        await vi.waitFor(() => {
            expect(window.location.hash).toBe("#narrow/channel/11-core-team");
        });
    });

    it("clears the filter and opens a collapsed section", async () => {
        const {container} = render_sidebar({kind: "channel", channel_id: 9});
        section_toggle(container, "Other").click();
        flush();
        expect(section_toggle(container, "Other").getAttribute("aria-expanded")).toBe("false");
        const input = filter(container, "den");
        click_channel(container, "Denmark");
        flush();
        expect(input.value).toBe("");
        expect(section_toggle(container, "Other").getAttribute("aria-expanded")).toBe("true");
        await vi.waitFor(() => {
            expect(window.location.hash).toBe("#narrow/channel/9-Denmark/topic/lunch");
        });
    });
});
