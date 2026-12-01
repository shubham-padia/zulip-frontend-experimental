import {createSignal, flush} from "solid-js";
import {afterEach, expect, it} from "vitest";

import {LeftSidebar} from "../../src/left_sidebar/left_sidebar.tsx";
import type {Narrow} from "../../src/narrow_url.ts";
import type {AppState} from "../../src/state/types.ts";
import {add_unread, remove_unread} from "../../src/state/unread.ts";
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
    });
}

function render_sidebar(
    narrow: Narrow | undefined,
    state: AppState = make_state(),
): {
    container: HTMLElement;
    set_state: (update: (draft: AppState) => void) => void;
    set_narrow: (narrow: Narrow | undefined) => void;
} {
    const [current_narrow, set_current_narrow] = createSignal(narrow);
    const app = render_with_app(() => <LeftSidebar narrow={current_narrow()} />, {state});
    dispose = app.dispose;
    return {
        container: app.container,
        set_state: app.update,
        set_narrow(new_narrow) {
            set_current_narrow(new_narrow);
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

function section_toggle(container: HTMLElement, title: string): HTMLButtonElement {
    const toggle = [
        ...container.querySelectorAll<HTMLButtonElement>(".left-sidebar-section-toggle"),
    ].find((button) => button.textContent === title);
    expect(toggle).toBeDefined();
    return toggle!;
}

it("lists channels in sidebar order with their unread counts", () => {
    const {container} = render_sidebar({kind: "combined_feed"});
    expect(channel_rows(container).map((row) => row_text(row))).toEqual([
        {name: "Scotland", count: ""},
        {name: "announce", count: ""},
        {name: "core team", count: "1"},
        {name: "Denmark", count: "2"},
        {name: "Verona", count: "1"},
    ]);
});

it("links channels to their narrows", () => {
    const {container} = render_sidebar({kind: "combined_feed"});
    expect(channel_rows(container).map((row) => row.getAttribute("href"))).toEqual([
        "#narrow/channel/13-Scotland",
        "#narrow/channel/12-announce",
        "#narrow/channel/11-core-team",
        "#narrow/channel/9-Denmark",
        "#narrow/channel/10-Verona",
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
        "zulip-icon-hashtag",
    ]);
    const denmark = channel_rows(container)[3]?.closest<HTMLElement>(".channel-item");
    expect(denmark?.style.getPropertyValue("--color-sidebar-channel")).toBe("#76ce90");
});

it("marks muted channels", () => {
    const {container} = render_sidebar({kind: "combined_feed"});
    const muted = [...container.querySelectorAll(":scope .channel-item.is-muted .row-name")];
    expect(muted.map((name) => name.textContent)).toEqual(["Verona"]);
});

it("shows Combined feed with unreads outside muted channels", () => {
    const {container} = render_sidebar({kind: "combined_feed"});
    const row = container.querySelector(".view-row");
    expect(row?.getAttribute("href")).toBe("#feed");
    expect(row?.getAttribute("aria-current")).toBe("page");
    expect(row?.textContent).toBe("Combined feed4");
    expect(row?.closest(".left-sidebar-item")?.classList.contains("is-active")).toBe(true);
    expect(container.querySelectorAll(".topic-list")).toHaveLength(0);
});

it("highlights the current channel and shows its topics", () => {
    const {container} = render_sidebar({kind: "channel", channel_id: 9});
    const view_row = container.querySelector(".view-row");
    expect(view_row?.hasAttribute("aria-current")).toBe(false);

    const active = container.querySelectorAll(".channel-item.is-active");
    expect(active).toHaveLength(1);
    expect(active[0]?.querySelector(".row-name")?.textContent).toBe("Denmark");
    expect(active[0]?.querySelector(".channel-row")?.getAttribute("aria-current")).toBe("page");

    const topic_rows = [...container.querySelectorAll(".topic-row")];
    expect(topic_rows.map((row) => [row_text(row), row.getAttribute("href")])).toEqual([
        [{name: "lunch", count: "2"}, "#narrow/channel/9-Denmark/topic/lunch"],
        [{name: "plans", count: ""}, "#narrow/channel/9-Denmark/topic/.E2.9C.94.20plans"],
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

    // A collapsed channel section keeps the current channel.
    const channels = section_toggle(container, "Other");
    expect(container.querySelector(`#${channels.getAttribute("aria-controls")}`)).not.toBeNull();
    channels.click();
    flush();
    expect(channels.getAttribute("aria-expanded")).toBe("false");
    expect(channel_rows(container).map((row) => row_text(row).name)).toEqual([
        "Scotland",
        "Denmark",
    ]);
    expect(container.querySelectorAll(".topic-row")).toHaveLength(3);

    channels.click();
    flush();
    expect(channel_rows(container)).toHaveLength(5);
});

it("collapses channel sections entirely outside a channel", () => {
    const {container} = render_sidebar({kind: "combined_feed"});
    section_toggle(container, "Pinned channels").click();
    section_toggle(container, "Other").click();
    flush();
    expect(channel_rows(container)).toHaveLength(0);
});

it("puts pinned channels in their own section, as Zulip does", () => {
    const {container, set_state} = render_sidebar({kind: "combined_feed"});
    function section_names(): string[][] {
        return [...container.querySelectorAll(".left-sidebar-section")].map((section) => [
            section.querySelector(".left-sidebar-title")?.textContent ?? "",
            ...[...section.querySelectorAll(":scope .channel-row .row-name")].map(
                (name) => name.textContent,
            ),
        ]);
    }
    expect(section_names()).toEqual([
        ["Views"],
        ["Pinned channels", "Scotland"],
        ["Other", "announce", "core team", "Denmark", "Verona"],
    ]);

    // Without pinned channels, the other channels are just "Channels".
    set_state((draft) => {
        draft.channels[13]!.pin_to_top = false;
    });
    expect(section_names()).toEqual([
        ["Views"],
        ["Channels", "announce", "core team", "Denmark", "Scotland", "Verona"],
    ]);

    // An empty section is not shown.
    set_state((draft) => {
        draft.channels = {};
    });
    expect(section_names()).toEqual([["Views"]]);
});

it("highlights nothing in a view that is not a narrow", () => {
    const {container} = render_sidebar(undefined);
    expect(container.querySelectorAll(".is-active, [aria-current]")).toHaveLength(0);
    expect(container.querySelectorAll(".topic-list")).toHaveLength(0);
    expect(channel_rows(container)).toHaveLength(5);
});

it("renders no landmark of its own", () => {
    const {container} = render_sidebar({kind: "combined_feed"});
    expect(container.querySelector("nav, [role]")).toBeNull();
    expect([...container.querySelectorAll("h2")].map((heading) => heading.textContent)).toEqual([
        "Views",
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
    expect(container.querySelector(":scope .view-row .unread-count")?.textContent).toBe("5");
    // Counts that did not change do not pop.
    const verona_count = channel_rows(container)[4]?.querySelector(".unread-count");
    expect(verona_count?.textContent).toBe("1");
    expect(verona_count?.classList.contains("unread-count-pop")).toBe(false);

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
    set_narrow({kind: "channel", channel_id: 10});
    expect(container.querySelector(":scope .channel-item.is-active .row-name")?.textContent).toBe(
        "Verona",
    );
    expect(container.querySelector(".topic-row")?.textContent).toBe("plays1");

    set_state((draft) => {
        draft.channels[10]!.name = "Agincourt";
    });
    expect(channel_rows(container).map((row) => row_text(row).name)).toEqual([
        "Scotland",
        "announce",
        "core team",
        "Denmark",
        "Agincourt",
    ]);
    expect(container.querySelector(".topic-row")?.getAttribute("href")).toBe(
        "#narrow/channel/10-Agincourt/topic/plays",
    );
});

it("leads to the Channels overlay", () => {
    const {container, set_state} = render_sidebar({kind: "combined_feed"});
    const buttons = [...container.querySelectorAll(".browse-channels-button")];
    // Beside the last channels heading only.
    expect(buttons.map((button) => button.closest("h2")?.textContent)).toEqual(["Other"]);
    expect(buttons[0]?.getAttribute("href")).toBe("#channels/all");
    expect(buttons[0]?.getAttribute("aria-label")).toBe("Browse channels");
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

    // Without other channels, it is beside the pinned channels.
    set_state((draft) => {
        for (const channel_id of [9, 10, 11, 12]) {
            Reflect.deleteProperty(draft.channels, channel_id);
        }
    });
    expect(
        [...container.querySelectorAll(".browse-channels-button")].map(
            (button) => button.closest("h2")?.textContent,
        ),
    ).toEqual(["Pinned channels"]);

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
