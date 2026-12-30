import {Show, createSignal, flush} from "solid-js";
import {afterEach, beforeEach, expect, it, vi} from "vitest";

import type {ComposeRequest} from "../../src/compose/compose_state.ts";
import {compose_controller} from "../../src/compose/compose_state.ts";
import {hotkey_feedback} from "../../src/hotkeys/hotkey_feedback.ts";
import {MessageFeed} from "../../src/message_feed/message_feed.tsx";
import {format_recipient_date} from "../../src/message_feed/time_format.ts";
import type {Narrow} from "../../src/narrow_url.ts";
import {close_popover, open_popover} from "../../src/popovers/popover_state.ts";
import {narrow_key} from "../../src/state/narrow_key.ts";
import type {AppState, MarkReadOnScrollPolicy, NarrowMessages} from "../../src/state/types.ts";
import {add_unread, remove_unread} from "../../src/state/unread.ts";
import {make_app_state} from "../fixtures/app_state.ts";
import {make_channel} from "../fixtures/example_channel.ts";
import {make_user_group} from "../fixtures/example_group.ts";
import {make_channel_message, make_direct_message} from "../fixtures/example_message.ts";
import {make_user_topics} from "../fixtures/example_user_topic.ts";
import {set_visibility} from "../fixtures/fake_intersection.ts";
import {VIEWPORT_HEIGHT, install_fake_layout, report_resize} from "../fixtures/fake_layout.ts";
import {make_feed_state, make_narrow_messages} from "../fixtures/feed_state.ts";
import {stub_popover_api} from "../fixtures/popover.ts";
import {render_with_app} from "../fixtures/render_with_app.tsx";
import type {RenderedApp} from "../fixtures/render_with_app.tsx";

beforeEach(() => {
    stub_popover_api();
    install_fake_layout();
});

afterEach(() => {
    vi.unstubAllGlobals();
    document.body.replaceChildren();
    window.history.replaceState(null, "");
});

const combined_feed: Narrow = {kind: "combined_feed"};
const channel_feed: Narrow = {kind: "channel", channel_id: 9};
const lunch: Narrow = {kind: "topic", channel_id: 9, topic: "lunch"};

async function next_frame(): Promise<void> {
    await new Promise((resolve) => requestAnimationFrame(resolve));
    flush();
}

async function settle(): Promise<void> {
    await new Promise((resolve) => setTimeout(resolve, 0));
    flush();
}

it("loads the narrow when shown", async () => {
    const app = render_with_app(() => <MessageFeed narrow={combined_feed} />);
    await settle();
    expect(app.actions.calls).toContainEqual(["load_narrow", combined_feed]);
    expect(app.container.querySelector(".message-feed-loading")!.textContent).toBe("Loading…");
    app.dispose();
});

it("shows recipient blocks of messages", async () => {
    const app = render_with_app(() => <MessageFeed narrow={combined_feed} />, {
        state: make_feed_state(combined_feed, [
            make_channel_message({id: 1, content: "<p>one</p>"}),
            make_channel_message({id: 2, content: "<p>two</p>"}),
            make_direct_message({id: 3, content: "<p>three</p>"}),
        ]),
    });
    await settle();
    const blocks = app.container.querySelectorAll(".recipient-block");
    expect(blocks).toHaveLength(2);
    expect(blocks[0]!.querySelector(".recipient-header-topic")!.textContent).toBe("lunch");
    expect(
        [...blocks[0]!.querySelectorAll(".message-row")].map((row) => [
            row.textContent.includes("King Hamlet"),
            row.querySelector(".message-body")!.textContent,
        ]),
    ).toEqual([
        [true, "one"],
        [false, "two"],
    ]);
    expect(blocks[1]!.classList.contains("recipient-block-dm")).toBe(true);
    expect([...blocks].map((block) => block.classList.contains("recipient-block-first"))).toEqual([
        true,
        false,
    ]);
    app.dispose();
});

it("shows the server's search highlights", async () => {
    const search: Narrow = {
        kind: "filter",
        terms: [{operator: "search", operand: "lunch", negated: false}],
    };
    const app = render_with_app(() => <MessageFeed narrow={search} />, {
        state: make_feed_state(
            search,
            [
                make_channel_message({id: 1, content: "<p>lunch time</p>"}),
                make_channel_message({id: 2, content: "<p>other</p>"}),
            ],
            {
                fields: {
                    search_matches: {
                        1: {
                            match_content: '<p><span class="highlight">lunch</span> time</p>',
                            match_subject: '<span class="highlight">lunch</span>',
                        },
                    },
                },
            },
        ),
    });
    await settle();
    const block = app.container.querySelector(".recipient-block")!;
    expect(block.querySelector(":scope .recipient-header-topic .highlight")!.textContent).toBe(
        "lunch",
    );
    // Each result has a header of its own, since a search may lack the
    // messages between two of the same topic.
    expect(app.container.querySelectorAll(".recipient-block")).toHaveLength(2);
    const rows = app.container.querySelectorAll(".message-row");
    expect(rows[0]!.querySelector(":scope .message-body .highlight")!.textContent).toBe("lunch");
    expect(rows[1]!.querySelector(".message-body")!.textContent).toBe("other");
    expect(rows[1]!.querySelector(".highlight")).toBeNull();
    app.dispose();
});

// One long topic, which the feed cuts into blocks at ids 8 and 16.
function long_topic_state(
    fields: Partial<Parameters<typeof make_channel_message>[0]> = {},
): ReturnType<typeof make_feed_state> {
    return make_feed_state(
        channel_feed,
        Array.from({length: 20}, (_value, index) =>
            make_channel_message({...fields, id: index + 1}),
        ),
    );
}

// The list measures only items it finds laid out, which jsdom's never
// are.
function lay_out_items(): void {
    vi.spyOn(HTMLElement.prototype, "offsetParent", "get").mockImplementation(() => document.body);
}

it("draws only the part of a long topic near the screen", async () => {
    lay_out_items();
    const app = render_with_app(() => <MessageFeed narrow={channel_feed} />, {
        state: long_topic_state(),
    });
    await settle();
    await next_frame();
    const list = app.container.querySelector(".message-feed-list")!;
    list.scrollTop = 2 * VIEWPORT_HEIGHT;
    list.dispatchEvent(new Event("scroll"));
    await settle();
    const drawn = [...app.container.querySelectorAll<HTMLElement>(".message-row")].map((row) =>
        Number(row.dataset["messageId"]),
    );
    expect(drawn).toContain(20);
    expect(drawn).not.toContain(1);
    app.dispose();
    vi.restoreAllMocks();
});

it("keeps the messages that would forget what the user did in them", async () => {
    lay_out_items();
    const state = long_topic_state();
    for (const [message_id, content] of [
        [1, '<div class="spoiler-block"><div class="spoiler-header"></div></div>'],
        [
            2,
            '<p><span class="user-mention silent" data-user-id="12">Othello</span> <a href="/#narrow/channel/9-Denmark/topic/lunch/near/1">said</a>:</p><blockquote><p>Soup?</p></blockquote>',
        ],
        [9, '<audio src="/user_uploads/2/ab/song.mp3"></audio>'],
    ] as const) {
        state.messages[message_id]!.content = content;
    }
    const app = render_with_app(() => <MessageFeed narrow={channel_feed} />, {state});
    await settle();
    await next_frame();
    const list = app.container.querySelector(".message-feed-list")!;
    async function scroll_to(offset: number): Promise<number[]> {
        list.scrollTop = offset;
        list.dispatchEvent(new Event("scroll"));
        await settle();
        return [...list.querySelectorAll<HTMLElement>(".message-row")].map((row) =>
            Number(row.dataset["messageId"]),
        );
    }
    const row = (message_id: number): Element =>
        list.querySelector(`[data-message-id="${CSS.escape(String(message_id))}"]`)!;

    await scroll_to(0);
    // Clicking the rest of a message is no such use.
    row(1).querySelector<HTMLElement>(".message-body")!.click();
    expect(await scroll_to(2 * VIEWPORT_HEIGHT)).not.toContain(1);

    await scroll_to(0);
    row(1).querySelector<HTMLElement>(".spoiler-header")!.click();
    expect(await scroll_to(2 * VIEWPORT_HEIGHT)).toContain(1);

    await scroll_to(0);
    row(2).querySelector<HTMLElement>(".quote-toggle")!.click();
    expect(await scroll_to(2 * VIEWPORT_HEIGHT)).toContain(2);

    row(9).querySelector("audio")!.dispatchEvent(new Event("play"));
    const drawn = await scroll_to(0);
    expect(drawn).toContain(9);
    expect(drawn).not.toContain(20);
    app.dispose();
    vi.restoreAllMocks();
});

it("sticks the recipient header to the top through a long topic", async () => {
    lay_out_items();
    const app = render_with_app(() => <MessageFeed narrow={channel_feed} />, {
        state: long_topic_state(),
    });
    await settle();
    await next_frame();
    const list = app.container.querySelector(".message-feed-list")!;
    const stuck_block_ids = (): (string | undefined)[] =>
        [...list.querySelectorAll(".recipient-block:has(> .recipient-block-stuck-header)")].map(
            (block) => block.querySelector<HTMLElement>(".message-row")!.dataset["messageId"],
        );
    // Each block is as tall as the screen in this layout.
    for (const [offset, block_ids] of [
        [2 * VIEWPORT_HEIGHT, ["16"]],
        [VIEWPORT_HEIGHT + 100, ["8"]],
        // The next block's header takes over where this one's would
        // start to scroll away.
        [2 * VIEWPORT_HEIGHT - 10, ["16"]],
        // The first block's own header is there.
        [0, []],
    ] as const) {
        list.scrollTop = offset;
        list.dispatchEvent(new Event("scroll"));
        await settle();
        expect(stuck_block_ids()).toEqual(block_ids);
        expect(list.querySelector(".recipient-header-topic")!.textContent).toBe("lunch");
    }
    app.dispose();
    vi.restoreAllMocks();
});

it("keeps an unsaved topic name when its header scrolls away", async () => {
    lay_out_items();
    // A topic can be renamed only while its messages are recent.
    const timestamp = Math.floor(Date.now() / 1000);
    const state = long_topic_state({timestamp});
    state.user_groups[15] = make_user_group({
        id: 15,
        name: "role:everyone",
        is_system_group: true,
        members: [11],
    });
    const app = render_with_app(() => <MessageFeed narrow={channel_feed} />, {state});
    document.body.append(app.container);
    await settle();
    await next_frame();
    const list = app.container.querySelector(".message-feed-list")!;
    const scroll_to = async (offset: number): Promise<void> => {
        list.scrollTop = offset;
        list.dispatchEvent(new Event("scroll"));
        await settle();
    };
    const inputs = (): HTMLInputElement[] => [
        ...list.querySelectorAll<HTMLInputElement>(
            ":scope .recipient-header-topic-edit .topic-input",
        ),
    ];
    await scroll_to(2 * VIEWPORT_HEIGHT);
    list.querySelector<HTMLElement>(
        ":scope .recipient-block-stuck-header .recipient-header-edit-topic",
    )!.click();
    await settle();
    const first_input = inputs().at(-1)!;
    expect(document.activeElement).toBe(first_input);
    first_input.value = "brunch";
    first_input.dispatchEvent(new InputEvent("input", {bubbles: true}));
    first_input.setSelectionRange(2, 4);
    flush();

    await scroll_to(VIEWPORT_HEIGHT + 100);
    expect(first_input.isConnected).toBe(false);
    const second_input = list.querySelector<HTMLInputElement>(
        ":scope .recipient-block-stuck-header .topic-input",
    )!;
    expect(second_input.value).toBe("brunch");
    expect(document.activeElement).toBe(second_input);
    expect([second_input.selectionStart, second_input.selectionEnd]).toEqual([2, 4]);

    // At the top, the first block's own header has it.
    await scroll_to(0);
    expect(inputs().map((input) => input.value)).toEqual(["brunch"]);
    expect(document.activeElement).toBe(inputs()[0]);

    list.querySelector<HTMLElement>(".topic-edit-cancel")!.click();
    await settle();
    expect(inputs()).toEqual([]);
    app.dispose();
    vi.restoreAllMocks();
});

it("shows who is typing after the last block, and in an empty narrow", async () => {
    const app = render_with_app(() => <MessageFeed narrow={lunch} />, {
        state: make_feed_state(lunch, [make_channel_message({id: 1, content: "<p>one</p>"})]),
    });
    await settle();
    app.update((draft) => {
        draft.typing_user_ids["topic:9:lunch"] = [8];
    });
    const list = app.container.querySelector(".message-feed-list")!;
    const items = [...list.querySelectorAll(".recipient-block, .typing-notifications")];
    expect(items.map((item) => item.className)).toEqual([
        "recipient-block recipient-block-first",
        "typing-notifications typing-notifications-shown",
    ]);
    expect(items[1]!.textContent).toBe("King Hamlet is typing");
    app.dispose();

    const dm: Narrow = {kind: "dm", user_ids: [8]};
    const empty = render_with_app(() => <MessageFeed narrow={dm} />, {
        state: make_feed_state(dm, []),
    });
    await settle();
    empty.update((draft) => {
        draft.typing_user_ids["dm:8"] = [8];
    });
    expect(empty.container.querySelector(".centered-page")).not.toBeNull();
    expect(empty.container.querySelector(".typing-notifications")!.textContent).toBe(
        "King Hamlet is typing",
    );
    empty.dispose();
});

it("ends an unsubscribed channel's feed with the not-subscribed banner", async () => {
    const state = make_feed_state(lunch, [make_channel_message({id: 1, content: "<p>one</p>"})]);
    const app = render_with_app(() => <MessageFeed narrow={lunch} />, {state});
    await settle();
    const list = app.container.querySelector(".message-feed-list")!;
    const items = (): string[] =>
        [
            ...list.querySelectorAll(".recipient-block, .trailing-bookend, .typing-notifications"),
        ].map((item) => item.classList[0]!);
    expect(items()).toEqual(["recipient-block", "trailing-bookend", "typing-notifications"]);
    expect(list.querySelector(".not-subscribed-banner")).toBeNull();
    app.update((draft) => {
        draft.unsubscribed_channels[9] = draft.channels[9]!;
        Reflect.deleteProperty(draft.channels, 9);
    });
    expect(list.querySelector(".not-subscribed-banner")).not.toBeNull();
    app.dispose();

    // A feed without the newest messages, or of no channel, has no
    // bookend.
    for (const narrow of [combined_feed, lunch]) {
        const other = render_with_app(() => <MessageFeed narrow={narrow} />, {
            state: make_feed_state(narrow, [make_channel_message({id: 1})], {
                fields: {found_newest: narrow.kind === "combined_feed"},
            }),
        });
        await settle();
        expect(other.container.querySelector(".trailing-bookend")).toBeNull();
        other.dispose();
    }
});

it("ends a search in an unsubscribed channel with the banner too", async () => {
    const search: Narrow = {
        kind: "filter",
        terms: [
            {operator: "channel", operand: 9, negated: false},
            {operator: "sender", operand: 8, negated: false},
        ],
    };
    const state = make_feed_state(search, [make_channel_message({id: 1})]);
    state.unsubscribed_channels[9] = state.channels[9]!;
    Reflect.deleteProperty(state.channels, 9);
    const app = render_with_app(() => <MessageFeed narrow={search} />, {state});
    await settle();
    expect(app.container.querySelector(".not-subscribed-banner")).not.toBeNull();
    app.dispose();
});

it("shows Zulip's message for an empty narrow", async () => {
    const app = render_with_app(() => <MessageFeed narrow={{kind: "dm", user_ids: [11]}} />, {
        state: make_feed_state({kind: "dm", user_ids: [11]}, []),
    });
    await settle();
    expect(app.container.querySelector(".centered-page-description")!.textContent).toBe(
        "You haven't sent yourself any notes yet!Use this space for personal notes, or to test out Zulip features.",
    );
    app.dispose();
});

it("explains how to star messages in an empty Starred messages view", async () => {
    const starred: Narrow = {kind: "starred"};
    const app = render_with_app(() => <MessageFeed narrow={starred} />, {
        state: make_feed_state(starred, []),
    });
    await settle();
    const empty = app.container.querySelector(".centered-page")!;
    expect(empty.querySelector(".centered-page-title")!.textContent).toBe(
        "You have no starred messages.",
    );
    const help = empty.querySelector(".centered-page-description")!;
    expect(help.textContent).toBe(
        "Starring messages is a good way to keep track of important messages, such as tasks you need to go back to, or useful references. To star a message, hover over a message and click the .",
    );
    expect(help.querySelector(".zulip-icon-star")).not.toBeNull();
    const link = empty.querySelector<HTMLAnchorElement>("a.next-step")!;
    expect(link.textContent).toBe("Learn more");
    expect(link.href).toBe("http://localhost:9991/help/star-a-message");
    expect(link.target).toBe("_blank");
    expect(link.rel).toBe("noopener noreferrer");
    app.dispose();
});

it("explains mentions in an empty Mentions view", async () => {
    const mentions: Narrow = {kind: "mentions"};
    const app = render_with_app(() => <MessageFeed narrow={mentions} />, {
        state: make_feed_state(mentions, []),
    });
    await settle();
    const empty = app.container.querySelector(".centered-page")!;
    expect(empty.querySelector(".centered-page-title")!.textContent).toBe(
        "This view will show messages where you are mentioned.",
    );
    expect(empty.querySelector(".centered-page-description")!.textContent).toContain(
        "Type @ in the compose box",
    );
    expect(empty.querySelector("a")!.href).toBe(
        "http://localhost:9991/help/mention-a-user-or-group",
    );
    app.dispose();
});

it("offers to retry when loading fails", async () => {
    const app = render_with_app(() => <MessageFeed narrow={combined_feed} />, {
        state: make_feed_state(combined_feed, [], {
            fields: {found_oldest: false, found_newest: false, failed: true},
        }),
    });
    await settle();
    expect(app.container.querySelector("[role=alert]")!.textContent).toContain(
        "Messages could not be loaded.",
    );
    app.actions.calls.length = 0;
    app.container.querySelector<HTMLButtonElement>(".message-feed-retry")!.click();
    await settle();
    expect(app.actions.calls).toEqual([["load_narrow", combined_feed]]);
    app.update((draft) => {
        draft.narrows["combined_feed"]!.failed = false;
        draft.narrows["combined_feed"]!.found_oldest = true;
        draft.narrows["combined_feed"]!.found_newest = true;
    });
    expect(app.container.querySelector(".message-feed-retry")).toBeNull();
    app.dispose();
});

it("shows a failure of a load that another feed started", async () => {
    // The narrow is already loading, as when the user leaves a narrow
    // and comes back before its messages arrive, so this feed's
    // load_narrow returns at once.
    const app = render_with_app(() => <MessageFeed narrow={combined_feed} />, {
        state: make_feed_state(combined_feed, [], {
            fields: {found_oldest: false, found_newest: false, loading: true},
        }),
    });
    await settle();
    expect(app.container.querySelector("[role=status]")!.textContent).toBe("Loading…");
    app.update((draft) => {
        draft.narrows["combined_feed"]!.loading = false;
        draft.narrows["combined_feed"]!.failed = true;
    });
    expect(app.container.querySelector(".message-feed-retry")).not.toBeNull();
    app.dispose();
});

it("shows messages that arrive, and adds rows without replacing those shown", async () => {
    const app = render_with_app(() => <MessageFeed narrow={combined_feed} />, {
        state: make_feed_state(combined_feed, [make_channel_message({id: 1})]),
    });
    await settle();
    const first_row = app.container.querySelector(".message-row");
    app.update((state) => {
        state.messages[2] = make_channel_message({id: 2, content: "<p>new</p>"});
        state.narrows["combined_feed"]!.message_ids.push(2);
    });
    await settle();
    const rows = app.container.querySelectorAll(".message-row");
    expect(rows).toHaveLength(2);
    expect(rows[0]).toBe(first_row);
    expect(rows[1]!.textContent).toContain("new");
    app.dispose();
});

it("leaves out muted topics in a channel view, live, as Zulip", async () => {
    const channel: Narrow = {kind: "channel", channel_id: 9};
    const app = render_with_app(() => <MessageFeed narrow={channel} />, {
        state: make_feed_state(channel, [
            make_channel_message({id: 1, topic: "lunch"}),
            make_channel_message({id: 2, topic: "dinner"}),
        ]),
    });
    await settle();
    const topics = (): string[] =>
        [...app.container.querySelectorAll(".recipient-header-topic")].map(
            (topic) => topic.textContent,
        );
    expect(topics()).toEqual(["lunch", "dinner"]);
    app.update((state) => {
        state.user_topics = make_user_topics({9: {lunch: "muted"}});
    });
    await settle();
    expect(topics()).toEqual(["dinner"]);
    app.update((state) => {
        state.user_topics[9] = {};
    });
    await settle();
    expect(topics()).toEqual(["lunch", "dinner"]);
    app.dispose();
});

it("loads older messages while the top of a short feed is in view", async () => {
    const app = render_with_app(() => <MessageFeed narrow={combined_feed} />, {
        state: make_feed_state(combined_feed, [make_channel_message({id: 5})], {
            fields: {found_oldest: false},
        }),
    });
    await settle();
    expect(app.actions.calls).toContainEqual(["load_older", combined_feed]);
    // The load is over, but its notice stays long enough to be read.
    expect(app.container.querySelector(".message-feed-loading-older")).not.toBeNull();

    const load_count = (): number =>
        app.actions.calls.filter(([name]) => name === "load_older").length;
    const set_found_oldest = async (found_oldest: boolean): Promise<void> => {
        app.update((state) => {
            state.narrows[narrow_key(combined_feed)]!.found_oldest = found_oldest;
        });
        await vi.waitFor(() => {
            expect(app.container.querySelector(".message-feed-loading-older")).toBeNull();
        });
        await settle();
    };
    await set_found_oldest(true);
    expect(load_count()).toBe(1);
    // Older ones may have come, such as by a move.
    await set_found_oldest(false);
    expect(load_count()).toBe(2);
    app.dispose();
});

it("opens at the message a link names, selected", async () => {
    const topic: Narrow = {kind: "topic", channel_id: 9, topic: "lunch"};
    const app = render_with_app(
        // The app passes a narrow that a Show gives it.
        () => (
            <Show when={topic}>
                {(narrow) => <MessageFeed narrow={narrow()} anchor_message_id={6} />}
            </Show>
        ),
        {
            state: make_feed_state(
                topic,
                [5, 7, 9].map((id) => make_channel_message({id})),
                {fields: {found_newest: false}},
            ),
        },
    );
    await settle();
    expect(app.actions.calls).toContainEqual(["load_narrow", topic, 6]);
    await next_frame();
    // Message 6 is not in the view, so the next one is selected.
    const selected = app.container.querySelectorAll(".message-row-selected");
    expect([...selected].map((row) => row.getAttribute("data-message-id"))).toEqual(["7"]);
    // A short feed below an older message loads the newer ones,
    // once the feed is at the message.
    expect(app.actions.calls.filter(([name]) => name === "load_newer")).toEqual([]);
    for (let frame = 0; frame < 70; frame += 1) {
        await next_frame();
    }
    expect(app.actions.calls).toContainEqual(["load_newer", topic]);
    app.dispose();
});

it("loses its last message while it moves to it", async () => {
    // The feed takes a few frames to move, and the message can be
    // deleted in any of them.
    for (let frames = 1; frames <= 15; frames += 1) {
        const app = render_with_app(() => <MessageFeed narrow={lunch} anchor_message_id={5} />, {
            state: make_feed_state(lunch, [make_channel_message({id: 5})]),
        });
        await settle();
        for (let frame = 0; frame < frames; frame += 1) {
            await next_frame();
        }
        app.update((state) => {
            delete state.messages[5];
            state.narrows[narrow_key(lunch)]!.message_ids = [];
        });
        await next_frame();
        await next_frame();
        expect(app.container.querySelector(".message-row")).toBeNull();
        app.dispose();
    }
});

it("opens anew at the next linked message", async () => {
    const [linked_id, set_linked_id] = createSignal<number | undefined>(5);
    const app = render_with_app(
        () => <MessageFeed narrow={lunch} anchor_message_id={linked_id()} />,
        {
            state: make_feed_state(
                lunch,
                [5, 7, 9].map((id) => make_channel_message({id})),
            ),
        },
    );
    const selected_id = (): string | null | undefined =>
        app.container.querySelector(".message-row-selected")?.getAttribute("data-message-id");
    await settle();
    expect(selected_id()).toBe("5");
    set_linked_id(7);
    flush();
    await settle();
    expect(selected_id()).toBe("7");
    app.dispose();
});

it("stops moving to a linked message once the user moves", async () => {
    const topic: Narrow = {kind: "topic", channel_id: 9, topic: "lunch"};
    const app = render_with_app(() => <MessageFeed narrow={topic} anchor_message_id={5} />, {
        state: make_feed_state(
            topic,
            [5, 7, 9].map((id) => make_channel_message({id})),
            {fields: {found_newest: false}},
        ),
    });
    await settle();
    await next_frame();
    expect(app.actions.calls.filter(([name]) => name === "load_newer")).toEqual([]);
    // The feed is where the user moved it, and loads what is near.
    press("j");
    expect(app.actions.calls).toContainEqual(["load_newer", topic]);
    app.dispose();
});

it("waits for the messages around the anchor before selecting", async () => {
    const topic: Narrow = {kind: "topic", channel_id: 9, topic: "lunch"};
    const app = render_with_app(() => <MessageFeed narrow={topic} anchor_message_id={30} />, {
        state: make_feed_state(topic, [make_channel_message({id: 5})], {
            fields: {loading: true},
        }),
    });
    await settle();
    // Until then, the newest message shown is selected.
    expect(selected_ids(app.container)).toEqual([5]);
    app.update((draft) => {
        const narrow_messages = draft.narrows["topic:9:lunch"]!;
        narrow_messages.message_ids.splice(0, 1, 29, 30, 31);
        draft.messages[29] = make_channel_message({id: 29});
        draft.messages[30] = make_channel_message({id: 30});
        draft.messages[31] = make_channel_message({id: 31});
        narrow_messages.loading = false;
    });
    await settle();
    expect(
        app.container.querySelector(".message-row-selected")!.getAttribute("data-message-id"),
    ).toBe("30");
    app.dispose();
});

it("selects the message it opens at while loading, if it has it", async () => {
    const topic: Narrow = {kind: "topic", channel_id: 9, topic: "lunch"};
    const messages = [30, 31, 32].map((id) => make_channel_message({id}));
    const app = render_with_app(() => <MessageFeed narrow={topic} anchor_message_id={31} />, {
        state: make_feed_state(topic, messages, {fields: {loading: true}}),
    });
    await settle();
    expect(selected_ids(app.container)).toEqual([31]);
    app.dispose();
});

it("opens a date narrow at the day's first message, selected", async () => {
    const dated: Narrow = {
        kind: "filter",
        terms: [
            {operator: "channel", operand: 9, negated: false},
            {operator: "date", operand: "2025-11-30", negated: false},
        ],
    };
    const seconds = new Date(2025, 10, 30).getTime() / 1000;
    const app = render_with_app(() => <MessageFeed narrow={dated} />, {
        state: make_feed_state(
            dated,
            [
                make_channel_message({id: 5, timestamp: seconds - 60}),
                make_channel_message({id: 7, timestamp: seconds + 60}),
                make_channel_message({id: 9, timestamp: seconds + 120}),
            ],
            {fields: {found_newest: false}},
        ),
    });
    await settle();
    expect(app.actions.calls).toContainEqual(["load_narrow", dated]);
    await next_frame();
    expect(selected_ids(app.container)).toEqual([7]);
    app.dispose();
});

it("does not load newer messages when it has the newest", async () => {
    const app = render_with_app(() => <MessageFeed narrow={combined_feed} />, {
        state: make_feed_state(combined_feed, [make_channel_message({id: 5})]),
    });
    await settle();
    expect(app.actions.calls.filter(([name]) => name === "load_newer")).toEqual([]);
    app.dispose();
});

it("does not load older messages when it has the oldest", async () => {
    const app = render_with_app(() => <MessageFeed narrow={combined_feed} />, {
        state: make_feed_state(combined_feed, [make_channel_message({id: 5})]),
    });
    await settle();
    expect(app.actions.calls.filter(([name]) => name === "load_older")).toEqual([]);
    app.dispose();
});

it("starts over when the narrow changes", async () => {
    const channel: Narrow = {kind: "channel", channel_id: 9};
    const [narrow, set_narrow] = createSignal<Narrow>(combined_feed);
    const app = render_with_app(() => <MessageFeed narrow={narrow()} />, {
        state: make_app_state({
            narrows: {combined_feed: make_narrow_messages(), "channel:9": make_narrow_messages()},
        }),
    });
    await settle();
    const feed = app.container.querySelector(".message-feed");
    expect(feed!.getAttribute("data-narrow-kind")).toBe("combined_feed");

    set_narrow(channel);
    await settle();
    expect(app.container.querySelector(".message-feed")).not.toBe(feed);
    expect(app.container.querySelector(".message-feed")!.getAttribute("data-narrow-kind")).toBe(
        "channel",
    );
    expect(app.actions.calls).toContainEqual(["load_narrow", channel]);
    app.dispose();
});

it("stays at the bottom when the last rows grow, unless scrolled up", async () => {
    const app = render_with_app(() => <MessageFeed narrow={combined_feed} />, {
        // Alternating recipients, so that each message is a block,
        // and the blocks overflow the viewport.
        state: make_feed_state(
            combined_feed,
            Array.from({length: 40}, (_, index) =>
                index % 2 === 0
                    ? make_channel_message({id: index + 1})
                    : make_direct_message({id: index + 1}),
            ),
        ),
    });
    await settle();
    await next_frame();
    const scroll_to = vi.spyOn(Element.prototype, "scrollTo");
    const list = app.container.querySelector(".message-feed-list")!;
    const last_block = [...list.querySelectorAll(".recipient-block")].at(-1)!;
    report_resize(last_block, 900);
    // The feed scrolls in the next frame, not in the resize callback.
    expect(scroll_to).not.toHaveBeenCalled();
    await next_frame();
    expect(scroll_to).toHaveBeenCalled();

    // The list moves its end while it measures the blocks there.
    scroll_to.mockClear();
    list.scrollTop = 0;
    list.dispatchEvent(new Event("scroll"));
    report_resize(last_block, 950);
    await next_frame();
    expect(scroll_to).toHaveBeenCalled();

    // Scrolled up, the feed stays where the user put it.
    list.dispatchEvent(new WheelEvent("wheel", {bubbles: true, deltaY: -100}));
    list.scrollTop = 0;
    list.dispatchEvent(new Event("scroll"));
    await settle();
    scroll_to.mockClear();
    report_resize(last_block, 1000);
    await next_frame();
    expect(scroll_to).not.toHaveBeenCalled();
    app.dispose();
    vi.restoreAllMocks();
});

it("lets the user scroll up while the list measures shorter blocks", async () => {
    const app = render_with_app(() => <MessageFeed narrow={combined_feed} />, {
        state: make_feed_state(
            combined_feed,
            Array.from({length: 40}, (_, index) =>
                index % 2 === 0
                    ? make_channel_message({id: index + 1})
                    : make_direct_message({id: index + 1}),
            ),
        ),
    });
    await settle();
    await next_frame();
    const list = app.container.querySelector(".message-feed-list")!;
    // The list watches an element around the block, and passes over
    // those without this, which jsdom lacks.
    vi.spyOn(HTMLElement.prototype, "offsetParent", "get").mockReturnValue(list);
    const resize_block = (height: number): void => {
        let element = list.querySelector('[data-message-id="2"]');
        for (; element !== null && element !== list; element = element.parentElement) {
            report_resize(element, height);
        }
    };
    const scroll_list = async (offset: number): Promise<void> => {
        list.scrollTop = offset;
        list.dispatchEvent(new Event("scroll"));
        await settle();
    };
    resize_block(100_000);
    await next_frame();
    list.dispatchEvent(new WheelEvent("wheel", {bubbles: true, deltaY: -100}));
    await scroll_list(50_000);

    // The browser moves the feed to where the shorter list ends.
    const scroll_to = vi.spyOn(Element.prototype, "scrollTo");
    resize_block(100);
    await scroll_list(40_000);
    await next_frame();
    expect(scroll_to).not.toHaveBeenCalled();
    app.dispose();
    vi.restoreAllMocks();
});

it("offers to scroll to the bottom after the user scrolls up", async () => {
    const app = render_with_app(() => <MessageFeed narrow={combined_feed} />, {
        state: make_feed_state(
            combined_feed,
            Array.from({length: 40}, (_, index) =>
                index % 2 === 0
                    ? make_channel_message({id: index + 1})
                    : make_direct_message({id: index + 1}),
            ),
        ),
    });
    await settle();
    await next_frame();
    const list = app.container.querySelector(".message-feed-list")!;
    const button = app.container.querySelector<HTMLButtonElement>(".scroll-to-bottom-button")!;
    expect(button.getAttribute("aria-hidden")).toBe("true");
    let offset = 100;
    const scroll_up = async (): Promise<void> => {
        list.dispatchEvent(new Event("wheel", {bubbles: true}));
        offset -= 10;
        list.scrollTop = offset;
        list.dispatchEvent(new Event("scroll"));
        await settle();
    };
    // A scroll the user did not make, such as by the keyboard, shows
    // nothing.
    list.scrollTop = 200;
    list.dispatchEvent(new Event("scroll"));
    await settle();
    expect(button.classList.contains("scroll-to-bottom-button-shown")).toBe(false);

    await scroll_up();
    expect(button.classList.contains("scroll-to-bottom-button-shown")).toBe(true);
    // Its tooltip names the End shortcut, as Zulip's.
    expect(button.dataset["tooltip"]).toBe("Scroll to bottom");
    expect(button.dataset["tooltipHotkey"]).toBe("End");
    document.dispatchEvent(new KeyboardEvent("keydown", {key: "Shift", shiftKey: true}));
    flush();
    expect(button.classList.contains("scroll-to-bottom-button-shown")).toBe(true);
    document.dispatchEvent(new KeyboardEvent("keydown", {key: "j"}));
    flush();
    expect(button.classList.contains("scroll-to-bottom-button-shown")).toBe(false);

    await scroll_up();
    button.click();
    flush();
    expect(button.classList.contains("scroll-to-bottom-button-shown")).toBe(false);
    await settle();
    expect(list.scrollTop).toBeGreaterThan(offset);
    app.dispose();
    vi.restoreAllMocks();
});

it("offers the next unread conversation at the end of one", async () => {
    window.location.hash = "";
    const topic: Narrow = {kind: "topic", channel_id: 1, topic: "lunch"};
    const state = make_feed_state(topic, [make_channel_message({id: 1})]);
    state.channels[1] = make_channel({stream_id: 1, name: "Denmark"});
    state.topics = {
        1: [
            {topic: "lunch", max_message_id: 1},
            {topic: "dinner", max_message_id: 50},
        ],
    };
    const app = render_with_app(() => <MessageFeed narrow={topic} />, {state});
    await settle();
    const button = app.container.querySelector<HTMLButtonElement>(".scroll-to-bottom-button")!;
    const is_shown = (): boolean => button.classList.contains("scroll-to-bottom-button-shown");
    expect(is_shown()).toBe(false);

    app.update((draft) => {
        add_unread(draft, 50, {stream_id: 1, topic: "dinner"});
    });
    expect(is_shown()).toBe(true);
    expect(button.dataset["tooltip"]).toBe("Go to next unread topic");
    expect(button.dataset["tooltipHotkey"]).toBe("N");
    button.click();
    expect(window.location.hash).toBe("#narrow/channel/1-Denmark/topic/dinner");
    app.dispose();
    window.location.hash = "";
});

it("does not offer the next conversation above messages that the user missed", async () => {
    const topic: Narrow = {kind: "topic", channel_id: 1, topic: "lunch"};
    const state = make_feed_state(topic, [make_channel_message({id: 1})]);
    state.channels[1] = make_channel({stream_id: 1, name: "Denmark"});
    state.topics = {
        1: [
            {topic: "lunch", max_message_id: 1},
            {topic: "dinner", max_message_id: 50},
        ],
    };
    add_unread(state, 50, {stream_id: 1, topic: "dinner"});
    const app = render_with_app(() => <MessageFeed narrow={topic} />, {state});
    await settle();
    const is_shown = (): boolean =>
        app.container.querySelector(".scroll-to-bottom-button-shown") !== null;
    expect(is_shown()).toBe(true);

    // The computer slept, and the client registered again.
    app.update((draft) => {
        draft.messages[2] = make_channel_message({id: 2});
        const narrow_messages = draft.narrows[narrow_key(topic)]!;
        narrow_messages.message_ids.push(2);
        narrow_messages.caught_up_from_id = 1;
        narrow_messages.caught_up_to_id = 2;
    });
    await settle();
    expect(is_shown()).toBe(false);
    app.dispose();
});

it("keeps the arrow to the next conversation while a conversation loads", async () => {
    window.location.hash = "";
    const lunch: Narrow = {kind: "topic", channel_id: 1, topic: "lunch"};
    const dinner: Narrow = {kind: "topic", channel_id: 1, topic: "dinner"};
    const state = make_feed_state(lunch, [make_channel_message({id: 1})], {
        state: make_feed_state(dinner, [], {
            fields: {found_oldest: false, found_newest: false, loading: true},
        }),
    });
    state.channels[1] = make_channel({stream_id: 1, name: "Denmark"});
    state.topics = {
        1: [
            {topic: "lunch", max_message_id: 1},
            {topic: "dinner", max_message_id: 50},
            {topic: "tea", max_message_id: 60},
        ],
    };
    add_unread(state, 60, {stream_id: 1, topic: "tea"});
    const [narrow, set_narrow] = createSignal<Narrow>(lunch);
    const app = render_with_app(() => <MessageFeed narrow={narrow()} />, {state});
    const is_shown = (): boolean =>
        app.container.querySelector(".scroll-to-bottom-button-shown") !== null;
    await settle();
    expect(is_shown()).toBe(true);
    set_narrow(dinner);
    flush();
    expect(is_shown()).toBe(true);
    await settle();
    expect(is_shown()).toBe(true);
    // The messages of a failed load never arrive.
    app.update((draft) => {
        draft.narrows[narrow_key(dinner)]!.loading = false;
        draft.narrows[narrow_key(dinner)]!.failed = true;
    });
    expect(is_shown()).toBe(false);
    // The arrow does not come back before the messages do.
    app.update((draft) => {
        draft.narrows[narrow_key(dinner)]!.loading = true;
        draft.narrows[narrow_key(dinner)]!.failed = false;
    });
    expect(is_shown()).toBe(false);
    app.dispose();
});

it("offers the next unread conversation at the end of the direct message feed", async () => {
    window.location.hash = "";
    const dm_feed: Narrow = {
        kind: "filter",
        terms: [{operator: "is", operand: "dm", negated: false}],
    };
    const state = make_feed_state(dm_feed, [make_direct_message({id: 1})]);
    state.recent_dm_conversations = {"8": 50};
    state.unread_direct_message_counts = {"8": 1};
    const app = render_with_app(() => <MessageFeed narrow={dm_feed} />, {state});
    await settle();
    const button = app.container.querySelector<HTMLButtonElement>(".scroll-to-bottom-button")!;
    expect(button.classList.contains("scroll-to-bottom-button-shown")).toBe(true);
    button.click();
    expect(window.location.hash).toMatch(/^#narrow\/dm\/8-/);
    app.dispose();
    window.location.hash = "";
});

it("marks unread messages as read, but not local echoes", async () => {
    vi.spyOn(document, "hasFocus").mockReturnValue(true);
    const narrow: Narrow = {kind: "channel", channel_id: 1};
    const messages = [
        make_channel_message({id: 1}),
        make_channel_message({id: 2}),
        make_channel_message({id: 3, is_local_echo: true}),
    ];
    const app = render_with_app(() => <MessageFeed narrow={narrow} />, {
        state: {
            ...make_feed_state(narrow, messages),
            unread_message_ids: {1: true, 3: true},
        },
    });
    await settle();
    const rows = [...app.container.querySelectorAll(".message-row")];
    expect(rows).toHaveLength(3);
    set_visibility(rows.map((row) => [row, 1]));
    await new Promise((resolve) => setTimeout(resolve, 250));
    expect(app.actions.calls.filter(([name]) => name === "mark_as_read")).toEqual([
        ["mark_as_read", [1]],
    ]);
    app.dispose();
    vi.restoreAllMocks();
});

function read_feed(
    narrow: Narrow,
    options: {
        policy?: MarkReadOnScrollPolicy;
        anchor_message_id?: number;
        unread?: number[];
        fields?: Partial<NarrowMessages>;
    } = {},
): ReturnType<typeof render_with_app> {
    vi.spyOn(document, "hasFocus").mockReturnValue(true);
    const messages = [1, 2, 3].map((id) =>
        narrow.kind === "dm" ? make_direct_message({id}) : make_channel_message({id}),
    );
    const state = make_feed_state(narrow, messages, {fields: options.fields ?? {}});
    const unread = options.unread ?? [1, 2, 3];
    for (const id of unread) {
        add_unread(
            state,
            id,
            narrow.kind === "dm" ? {conversation: "8"} : {stream_id: 9, topic: "lunch"},
        );
    }
    state.user_settings.web_mark_read_on_scroll_policy = options.policy ?? "always";
    return render_with_app(
        () => <MessageFeed narrow={narrow} anchor_message_id={options.anchor_message_id} />,
        {state},
    );
}

async function see_rows(app: ReturnType<typeof render_with_app>, ids: number[]): Promise<void> {
    const rows = [...app.container.querySelectorAll<HTMLElement>(".message-row")];
    set_visibility(
        rows.map((row) => [row, ids.includes(Number(row.dataset["messageId"])) ? 1 : 0]),
    );
    await new Promise((resolve) => setTimeout(resolve, 250));
    flush();
}

function read_calls(app: ReturnType<typeof render_with_app>): unknown[] {
    return app.actions.calls.filter(
        ([name]) => name === "mark_as_read" || name === "mark_narrow_as_read",
    );
}

function banner_text(app: ReturnType<typeof render_with_app>): string | undefined {
    return app.container.querySelector(".mark-read-banner-text")?.textContent;
}

// Why the feed marks nothing as read, which the banner's button shows.
function reason_text(app: ReturnType<typeof render_with_app>): string | undefined {
    return app.container.querySelector(".mark-read-banner-reason")?.textContent;
}

function click(app: ReturnType<typeof render_with_app>, selector: string): void {
    app.container.querySelector<HTMLElement>(selector)!.click();
    flush();
}

const topic: Narrow = {kind: "topic", channel_id: 9, topic: "lunch"};
const channel: Narrow = {kind: "channel", channel_id: 9};

it("marks the whole feed as read once its newest message is on screen", async () => {
    const app = read_feed(channel);
    await settle();
    await see_rows(app, [3]);
    expect(read_calls(app)).toEqual([["mark_as_read", [1, 2, 3]]]);
    app.dispose();
    vi.restoreAllMocks();
});

it("leaves what is on screen unread while newer messages are not loaded", async () => {
    const app = read_feed(channel, {fields: {found_newest: false}});
    await settle();
    await see_rows(app, [3]);
    expect(read_calls(app)).toEqual([]);
    app.dispose();
    vi.restoreAllMocks();
});

it("marks the feed as read once it learns that no newer messages follow", async () => {
    const app = read_feed(channel, {fields: {found_newest: false}});
    await settle();
    await see_rows(app, [3]);
    app.update((draft) => {
        draft.narrows["channel:9"]!.found_newest = true;
    });
    await new Promise((resolve) => setTimeout(resolve, 150));
    expect(read_calls(app)).toEqual([["mark_as_read", [1, 2, 3]]]);
    app.dispose();
    vi.restoreAllMocks();
});

it("marks nothing as read with the setting at never, and says so", async () => {
    const app = read_feed(topic, {policy: "never"});
    await settle();
    expect(banner_text(app)).toBeUndefined();
    await see_rows(app, [1, 2, 3]);
    expect(read_calls(app)).toEqual([]);
    expect(banner_text(app)).toBe("3 unread. They stay unread until you mark them.");
    click(app, ".mark-read-banner-details-button");
    expect(reason_text(app)).toBe(
        "Messages will not be automatically marked as read. Change setting",
    );
    expect(
        app.container.querySelector(":scope .mark-read-banner-reason a")?.getAttribute("href"),
    ).toBe("#settings/preferences");

    // Its button marks the whole view as read on the server.
    click(app, ".mark-read-banner-button");
    expect(read_calls(app)).toEqual([["mark_narrow_as_read", topic]]);
    expect(banner_text(app)).toBe("All 3 messages marked as read");
    app.dispose();
    vi.restoreAllMocks();
});

it("makes the messages unread again after Undo, and leaves them so", async () => {
    const app = read_feed(channel, {unread: []});
    await settle();
    await next_frame();
    press("U", {shiftKey: true});
    app.update((draft) => {
        add_unread(draft, 2, {stream_id: 9, topic: "lunch"});
        add_unread(draft, 3, {stream_id: 9, topic: "lunch"});
    });
    await see_rows(app, [1, 2, 3]);
    expect(banner_text(app)).toBe("2 unread. They stay unread until you mark them.");
    app.container.querySelector<HTMLElement>(".mark-read-banner-button")!.focus();
    click(app, ".mark-read-banner-button");
    app.update((draft) => {
        remove_unread(draft, 2);
        remove_unread(draft, 3);
    });
    const undo = app.container.querySelector(".mark-read-banner-undo");
    expect(undo).not.toBeNull();
    expect(document.activeElement).toBe(undo);
    click(app, ".mark-read-banner-undo");
    await settle();
    expect(app.actions.calls.at(-1)?.[0]).toBe("undo_mark_as_read");
    app.update((draft) => {
        add_unread(draft, 2, {stream_id: 9, topic: "lunch"});
        add_unread(draft, 3, {stream_id: 9, topic: "lunch"});
    });
    await see_rows(app, [1, 2, 3]);
    expect(banner_text(app)).toBe("2 unread. They stay unread until you mark them.");
    expect(read_calls(app)).toEqual([["mark_narrow_as_read", channel]]);
    app.dispose();
    vi.restoreAllMocks();
});

it("keeps the keyboard's focus in the strip after Undo", async () => {
    const app = read_feed(topic, {policy: "never"});
    await settle();
    await see_rows(app, [1, 2, 3]);
    app.container.querySelector<HTMLElement>(".mark-read-banner-button")!.focus();
    click(app, ".mark-read-banner-button");
    // The last one arrived after the click.
    app.update((draft) => {
        draft.unread_message_ids = {3: true};
    });
    click(app, ".mark-read-banner-undo");
    await settle();
    const button = app.container.querySelector(".mark-read-banner-button");
    expect(button).not.toBeNull();
    expect(document.activeElement).toBe(button);
    app.dispose();
    vi.restoreAllMocks();
});

it("moves the keyboard's focus to the messages when the strip is dismissed", async () => {
    const app = read_feed(topic, {policy: "never"});
    await settle();
    await see_rows(app, [1, 2, 3]);
    click(app, ".mark-read-banner-details-button");
    app.container.querySelector<HTMLElement>(".mark-read-banner-dismiss")!.focus();
    click(app, ".mark-read-banner-dismiss");
    expect(app.container.querySelector(".mark-read-banner")).toBeNull();
    expect(document.activeElement).toBe(app.container.querySelector(".message-feed-list"));
    app.dispose();
    vi.restoreAllMocks();
});

it("says why the view could not be marked as read, and offers it again", async () => {
    const app = read_feed(topic, {policy: "never"});
    app.actions.mark_narrow_as_read = async () => {
        await Promise.resolve();
        throw new TypeError("Failed to fetch");
    };
    await settle();
    await see_rows(app, [1, 2, 3]);
    click(app, ".mark-read-banner-button");
    await settle();
    expect(hotkey_feedback(app.state).current()?.text).toMatch(
        /Could not mark the messages as read|connection/i,
    );
    expect(banner_text(app)).toBe("3 unread. They stay unread until you mark them.");
    app.dispose();
    vi.restoreAllMocks();
});

it("marks as read again when the setting changes", async () => {
    const app = read_feed(topic, {policy: "never"});
    await settle();
    await see_rows(app, [3]);
    expect(read_calls(app)).toEqual([]);
    app.update((draft) => {
        draft.user_settings.web_mark_read_on_scroll_policy = "always";
    });
    await new Promise((resolve) => setTimeout(resolve, 250));
    expect(read_calls(app)).toEqual([["mark_as_read", [1, 2, 3]]]);
    expect(banner_text(app)).toBeUndefined();
    app.dispose();
    vi.restoreAllMocks();
});

it("marks as read only in conversation views with that setting", async () => {
    const app = read_feed(channel, {policy: "conversation_only"});
    await settle();
    await see_rows(app, [3]);
    expect(read_calls(app)).toEqual([]);
    expect(banner_text(app)).toBe("3 unread. They stay unread until you mark them.");
    click(app, ".mark-read-banner-details-button");
    expect(reason_text(app)).toBe(
        "Messages will not be automatically marked as read because this is not a conversation view. Change setting",
    );
    // A dismissed banner stays away.
    click(app, ".mark-read-banner-dismiss");
    await see_rows(app, [2, 3]);
    expect(banner_text(app)).toBeUndefined();
    app.dispose();

    const topic_app = read_feed(topic, {policy: "conversation_only"});
    await settle();
    await see_rows(topic_app, [3]);
    expect(read_calls(topic_app)).toEqual([["mark_as_read", [1, 2, 3]]]);
    topic_app.dispose();
    vi.restoreAllMocks();
});

it("does not mark search results as read", async () => {
    const search: Narrow = {
        kind: "filter",
        terms: [{operator: "search", operand: "lunch", negated: false}],
    };
    const app = read_feed(search);
    await settle();
    await see_rows(app, [3]);
    expect(read_calls(app)).toEqual([]);
    expect(banner_text(app)).toMatch(/^\d unread\./);
    click(app, ".mark-read-banner-details-button");
    expect(reason_text(app)).toBe(
        "To preserve your reading state, this view does not mark messages as read.",
    );
    app.dispose();
    vi.restoreAllMocks();
});

it("opened at a message, waits until the first unread message is seen", async () => {
    const app = read_feed(topic, {anchor_message_id: 3, unread: [2, 3]});
    await settle();
    await see_rows(app, [3]);
    expect(read_calls(app)).toEqual([]);
    await see_rows(app, [2, 3]);
    expect(read_calls(app)[0]).toEqual(["mark_as_read", [2, 3]]);
    app.dispose();
    vi.restoreAllMocks();
});

it("opened at a message above the first unread one, reads what the user passes", async () => {
    const app = read_feed(topic, {anchor_message_id: 1, unread: [2, 3]});
    await settle();
    await see_rows(app, [1]);
    press("j");
    press("j");
    expect(read_calls(app)).toEqual([["mark_as_read", [2, 3]]]);
    app.dispose();
    vi.restoreAllMocks();
});

it("reads the message that the user replies to, where the feed reads messages", async () => {
    for (const {policy, calls} of [
        {policy: "always", calls: [["mark_as_read", [2]]]},
        {policy: "never", calls: []},
    ] satisfies {policy: MarkReadOnScrollPolicy; calls: unknown[]}[]) {
        const app = read_feed(topic, {policy, unread: [2, 3]});
        await settle();
        const body = app.container.querySelector<HTMLElement>(
            ':scope [data-message-id="2"] .message-content p',
        )!;
        body.dispatchEvent(new PointerEvent("pointerdown", {bubbles: true}));
        body.click();
        expect(read_calls(app)).toEqual(calls);
        app.dispose();
    }
    vi.restoreAllMocks();
});

it("says that messages stay unread once the user marked them so", async () => {
    const app = read_feed(topic, {unread: []});
    await settle();
    await next_frame();
    press("U", {shiftKey: true});
    app.update((draft) => {
        add_unread(draft, 3, {stream_id: 9, topic: "lunch"});
    });
    expect(banner_text(app)).toMatch(/^\d unread\./);
    click(app, ".mark-read-banner-details-button");
    expect(reason_text(app)).toBe(
        "To preserve your reading state, this view does not mark messages as read.",
    );
    await see_rows(app, [3]);
    expect(read_calls(app)).toEqual([]);
    app.dispose();
    vi.restoreAllMocks();
});

it("opened at a message, reads nothing at the end while unread messages are above", async () => {
    const app = read_feed(topic, {anchor_message_id: 2, unread: [1, 2, 3]});
    await settle();
    await next_frame();
    press("End");
    await settle();
    expect(selected_ids(app.container)).toEqual([3]);
    expect(read_calls(app)).toEqual([]);
    app.dispose();
    vi.restoreAllMocks();
});

it("opened at a message with nothing unread, reads messages that arrive", async () => {
    const app = read_feed(topic, {anchor_message_id: 3, unread: []});
    await settle();
    app.update((draft) => {
        for (const id of [2, 3]) {
            add_unread(draft, id, {stream_id: 9, topic: "lunch"});
        }
    });
    await see_rows(app, [3]);
    expect(read_calls(app)).toEqual([["mark_as_read", [2, 3]]]);
    app.dispose();
    vi.restoreAllMocks();
});

it("opened at a message, does not trust unread data that misses messages", async () => {
    const app = read_feed(topic, {
        anchor_message_id: 3,
        unread: [2, 3],
        fields: {found_oldest: false},
    });
    app.update((draft) => {
        draft.old_unreads_missing = true;
    });
    await settle();
    await see_rows(app, [2, 3]);
    expect(read_calls(app)).toEqual([]);
    app.dispose();
    vi.restoreAllMocks();
});

it("opened at a message in a channel, does not mark messages as read", async () => {
    const app = read_feed(channel, {anchor_message_id: 2});
    await settle();
    await see_rows(app, [1, 2, 3]);
    expect(read_calls(app)).toEqual([]);
    app.dispose();
    vi.restoreAllMocks();
});

it("shows the date in the header and where the day changes", async () => {
    const day_one = new Date(2025, 0, 1, 23).getTime() / 1000;
    const day_two = new Date(2025, 0, 2, 1).getTime() / 1000;
    const app = render_with_app(() => <MessageFeed narrow={combined_feed} />, {
        state: make_feed_state(combined_feed, [
            make_channel_message({id: 1, timestamp: day_one}),
            make_channel_message({id: 2, timestamp: day_two}),
        ]),
    });
    await settle();
    const block = app.container.querySelector(".recipient-block-messages")!;
    expect([...block.children].map((child) => child.className)).toEqual([
        "message-row message-row-includes-sender",
        "date-divider",
        // The newest message starts selected.
        "message-row message-row-includes-sender message-row-selected",
    ]);
    expect(
        [...app.container.querySelectorAll(".recipient-header-date, .date-divider")].map(
            (date) => date.textContent,
        ),
    ).toEqual([day_one, day_two].map((day) => format_recipient_date(day, new Date(), false).text));
    app.dispose();
});

it("says where a conversation begins, in place of its first date", async () => {
    const lunch: Narrow = {kind: "topic", channel_id: 9, topic: "lunch"};
    const day = (date: number): number => new Date(2025, 0, date, 12).getTime() / 1000;
    const state = make_feed_state(
        lunch,
        [1, 2].map((id) => make_channel_message({id, topic: "lunch", timestamp: day(id)})),
        {fields: {found_oldest: false}},
    );
    state.channels[9]!.history_public_to_subscribers = true;
    state.unread_message_ids = {1: true, 2: true};
    const app = render_with_app(() => <MessageFeed narrow={lunch} />, {state});
    await settle();
    const lines = (): (string | null)[] =>
        [...app.container.querySelectorAll(".date-divider, .conversation-start-line")].map(
            (line) => line.textContent,
        );
    expect(lines()).toEqual(["Jan 1, 20252 new", "Jan 2, 2025"]);
    app.update((draft) => {
        draft.narrows["topic:9:lunch"]!.found_oldest = true;
    });
    expect(lines()).toEqual(["Start of topic Wednesday, January 1, 20252 new", "Jan 2, 2025"]);
    // The channel hides its history from new subscribers.
    app.update((draft) => {
        draft.channels[9]!.history_public_to_subscribers = false;
    });
    expect(lines()[0]).toBe("First message you can see Wednesday, January 1, 20252 new");
    app.container.querySelector<HTMLButtonElement>(".conversation-start-date")!.click();
    flush();
    expect(open_popover()).toMatchObject({kind: "scroll_to_time", narrow: lunch});
    close_popover();
    flush();
    app.dispose();

    const direct_messages: Narrow = {kind: "dm", user_ids: [11]};
    const dm_app = render_with_app(() => <MessageFeed narrow={direct_messages} />, {
        state: make_feed_state(direct_messages, [make_direct_message({id: 1, timestamp: day(1)})]),
    });
    await settle();
    expect(dm_app.container.querySelector(".conversation-start-label")!.textContent).toBe(
        "Start of conversation",
    );
    dm_app.dispose();
});

it("notes where the user subscribed or unsubscribed in a channel's feed", async () => {
    const messages = [
        make_channel_message({id: 1, topic: "tea", is_historical: true}),
        make_channel_message({id: 2}),
        make_channel_message({id: 3, is_historical: true}),
        make_channel_message({id: 4}),
    ];
    const app = render_with_app(() => <MessageFeed narrow={channel} />, {
        state: make_feed_state(channel, messages),
    });
    await settle();
    expect(app.container.querySelector(".subscription-note")!.textContent).toBe(
        "You subscribed to Denmark. Manage channel settings",
    );
    expect(
        [...app.container.querySelectorAll(".subscription-divider")].map(
            (note) => note.textContent,
        ),
    ).toEqual(["You unsubscribed from Denmark.", "You subscribed to Denmark."]);
    app.dispose();
});

// A feed of messages in Denmark > lunch.
function make_unread_feed_state(
    narrow: Narrow,
    message_ids: number[],
    unread_ids: number[],
): AppState {
    const state = make_feed_state(
        narrow,
        message_ids.map((id) => make_channel_message({id})),
    );
    for (const id of unread_ids) {
        add_unread(state, id, {stream_id: 9, topic: "lunch"});
    }
    return state;
}

function selected_ids(container: HTMLElement): number[] {
    return [...container.querySelectorAll<HTMLElement>(".message-row-selected")].map((row) =>
        Number(row.dataset["messageId"]),
    );
}

function press(key: string, init: KeyboardEventInit = {}): KeyboardEvent {
    const event = new KeyboardEvent("keydown", {key, bubbles: true, cancelable: true, ...init});
    document.body.dispatchEvent(event);
    flush();
    return event;
}

it("selects the newest message, and moves the selection with the keyboard", async () => {
    const app = render_with_app(() => <MessageFeed narrow={combined_feed} />, {
        state: make_feed_state(combined_feed, [
            make_channel_message({id: 1}),
            make_channel_message({id: 2}),
            make_direct_message({id: 3}),
        ]),
    });
    await settle();
    expect(selected_ids(app.container)).toEqual([3]);
    expect(press("k").defaultPrevented).toBe(true);
    expect(selected_ids(app.container)).toEqual([2]);
    press("ArrowUp");
    press("ArrowUp");
    expect(selected_ids(app.container)).toEqual([1]);
    press("j");
    press("ArrowDown");
    expect(selected_ids(app.container)).toEqual([3]);
    press("Home");
    expect(selected_ids(app.container)).toEqual([1]);
    press("G", {shiftKey: true});
    expect(selected_ids(app.container)).toEqual([3]);
    app.dispose();
});

it("loads the oldest or newest messages for Home and End", async () => {
    const topic: Narrow = {kind: "topic", channel_id: 9, topic: "lunch"};
    const edges: string[] = [];
    const app: RenderedApp = render_with_app(() => <MessageFeed narrow={topic} />, {
        state: make_feed_state(
            topic,
            [5, 6].map((id) => make_channel_message({id})),
            {fields: {found_oldest: false, found_newest: false}},
        ),
        actions: {
            async load_narrow_edge(narrow, edge) {
                expect(narrow).toEqual(topic);
                edges.push(edge);
                await Promise.resolve();
                app.update((draft) => {
                    const narrow_messages = draft.narrows["topic:9:lunch"]!;
                    if (edge === "oldest") {
                        draft.messages[1] = make_channel_message({id: 1});
                        narrow_messages.message_ids.splice(0, 2, 1, 5);
                        narrow_messages.found_oldest = true;
                    } else {
                        draft.messages[9] = make_channel_message({id: 9});
                        narrow_messages.message_ids.splice(0, 2, 6, 9);
                        narrow_messages.found_newest = true;
                    }
                });
            },
        },
    });
    await settle();
    press("Home");
    await settle();
    await next_frame();
    expect(edges).toEqual(["oldest"]);
    expect(selected_ids(app.container)).toEqual([1]);
    press("End");
    await settle();
    await next_frame();
    expect(edges).toEqual(["oldest", "newest"]);
    expect(selected_ids(app.container)).toEqual([9]);
    // With the newest message loaded, End loads nothing.
    press("k");
    press("End");
    await settle();
    expect(edges).toEqual(["oldest", "newest"]);
    expect(selected_ids(app.container)).toEqual([9]);
    app.dispose();
});

it("opens at the first unread message, selected", async () => {
    const topic: Narrow = {kind: "topic", channel_id: 9, topic: "lunch"};
    const app = render_with_app(() => <MessageFeed narrow={topic} />, {
        state: make_unread_feed_state(topic, [1, 2, 3], [2, 3]),
    });
    await settle();
    expect(app.actions.calls).toContainEqual(["load_narrow", topic, 2]);
    await next_frame();
    expect(selected_ids(app.container)).toEqual([2]);
    app.dispose();
});

it("reads the messages the selection moves past, and all of them at the end", async () => {
    vi.spyOn(document, "hasFocus").mockReturnValue(true);
    const topic: Narrow = {kind: "topic", channel_id: 9, topic: "lunch"};
    const app = render_with_app(() => <MessageFeed narrow={topic} anchor_message_id={1} />, {
        state: make_unread_feed_state(topic, [1, 2, 3, 4], [1, 2, 3, 4]),
    });
    await settle();
    await next_frame();
    expect(selected_ids(app.container)).toEqual([1]);
    const read_calls = (): unknown[][] =>
        app.actions.calls.filter(([name]) => name === "mark_as_read");
    // Going up reads nothing; going down reads what the selection
    // moved past, but not the message it reached.
    press("k");
    expect(read_calls()).toEqual([]);
    press("j");
    expect(read_calls()).toEqual([["mark_as_read", [1]]]);
    press("End");
    await settle();
    expect(selected_ids(app.container)).toEqual([4]);
    expect(read_calls()).toContainEqual(["mark_as_read", [2, 3, 4]]);
    app.dispose();
    vi.restoreAllMocks();
});

it("says how many messages are new, above the first one or on its day's line", async () => {
    const some_new = read_feed(lunch, {unread: [2, 3]});
    await settle();
    const tag = some_new.container.querySelector(".new-messages-tag")!;
    expect(tag.textContent).toBe("2 new");
    expect(tag.nextElementSibling?.getAttribute("data-message-id")).toBe("2");
    some_new.update((draft) => {
        draft.unread_message_ids = {};
    });
    expect(tag.textContent).toBe("2 new");
    some_new.dispose();

    const all_new = read_feed(lunch);
    await settle();
    expect(all_new.container.querySelector(".new-messages-tag")).toBeNull();
    const day_line = all_new.container.querySelector(".conversation-start-line")!;
    expect(day_line.querySelector(".new-messages-label")!.textContent).toBe("3 new");
    all_new.dispose();
    vi.restoreAllMocks();
});

it("counts what the user missed as new, also after a message of a muted topic", async () => {
    vi.spyOn(document, "hasFocus").mockReturnValue(true);
    const state = make_feed_state(combined_feed, [
        make_channel_message({id: 1, topic: "lunch"}),
        make_channel_message({id: 2, topic: "tea"}),
    ]);
    state.user_topics = make_user_topics({9: {tea: "muted"}});
    const app = render_with_app(() => <MessageFeed narrow={combined_feed} />, {state});
    await settle();
    app.update((draft) => {
        draft.messages[3] = make_channel_message({id: 3, topic: "lunch"});
        const narrow_messages = draft.narrows[narrow_key(combined_feed)]!;
        narrow_messages.message_ids.push(3);
        narrow_messages.caught_up_from_id = 2;
        narrow_messages.caught_up_to_id = 3;
        add_unread(draft, 3, {stream_id: 9, topic: "lunch"});
    });
    await settle();
    expect(app.container.querySelector(".new-messages-label")?.textContent).toBe("1 new");
    app.dispose();
    vi.restoreAllMocks();
});

it("counts no message as new that arrives while the user watches", async () => {
    vi.spyOn(document, "hasFocus").mockReturnValue(true);
    const state = make_feed_state(combined_feed, [make_channel_message({id: 1, topic: "lunch"})], {
        fields: {found_oldest: false},
    });
    state.user_topics = make_user_topics({9: {tea: "muted"}});
    const app = render_with_app(() => <MessageFeed narrow={combined_feed} />, {state});
    await settle();
    const receive = async (id: number, topic: string): Promise<void> => {
        app.update((draft) => {
            draft.messages[id] = make_channel_message({id, topic});
            draft.narrows[narrow_key(combined_feed)]!.message_ids.push(id);
            add_unread(draft, id, {stream_id: 9, topic});
        });
        await settle();
    };
    const label = (): Element | null => app.container.querySelector(".new-messages-label");

    // While older messages load.
    app.update((draft) => {
        draft.narrows[narrow_key(combined_feed)]!.loading = true;
    });
    await receive(2, "lunch");
    expect(label()).toBeNull();
    app.update((draft) => {
        draft.narrows[narrow_key(combined_feed)]!.loading = false;
        draft.unread_message_ids = {};
    });

    // After the user only missed a message that the feed hides.
    await receive(3, "tea");
    app.update((draft) => {
        const narrow_messages = draft.narrows[narrow_key(combined_feed)]!;
        narrow_messages.caught_up_from_id = 2;
        narrow_messages.caught_up_to_id = 3;
    });
    await receive(4, "lunch");
    expect(label()).toBeNull();
    app.dispose();
    vi.restoreAllMocks();
});

it("counts what arrives after Mark as read as new, and all of it after Undo", async () => {
    const app = read_feed(lunch, {policy: "never"});
    await settle();
    await see_rows(app, [1, 2, 3]);
    const label = (): string | undefined =>
        app.container.querySelector(".new-messages-label")?.textContent;
    expect(label()).toBe("3 new");
    press("End");
    await settle();
    click(app, ".mark-read-banner-button");
    app.update((draft) => {
        draft.unread_message_ids = {};
    });
    app.update((draft) => {
        draft.messages[4] = make_channel_message({id: 4, topic: "lunch"});
        draft.narrows[narrow_key(lunch)]!.message_ids.push(4);
        add_unread(draft, 4, {stream_id: 9, topic: "lunch"});
    });
    await settle();
    expect(label()).toBe("1 new");
    click(app, ".mark-read-banner-undo");
    await settle();
    expect(label()).toBe("4 new");
    app.dispose();
    vi.restoreAllMocks();
});

it("joins the bar of unread messages where a long conversation is cut, but not at its end", async () => {
    const ids = [4, 5, 6, 7, 8, 9, 10];
    const app = render_with_app(() => <MessageFeed narrow={lunch} />, {
        state: make_unread_feed_state(lunch, ids, [6, 7, 8, 9, 10]),
    });
    await settle();
    const joins = [...app.container.querySelectorAll(".recipient-block")].map((block) => [
        block.classList.contains("recipient-block-bar-from-above"),
        block.classList.contains("recipient-block-bar-goes-below"),
    ]);
    expect(joins).toEqual([
        [false, true],
        [true, false],
    ]);
    app.dispose();
});

it("leaves messages unread in a search when the selection moves", async () => {
    const search: Narrow = {
        kind: "filter",
        terms: [{operator: "search", operand: "lunch", negated: false}],
    };
    const app = render_with_app(() => <MessageFeed narrow={search} anchor_message_id={1} />, {
        state: {
            ...make_feed_state(
                search,
                [1, 2].map((id) => make_channel_message({id})),
            ),
            unread_message_ids: {1: true, 2: true},
        },
    });
    await settle();
    await next_frame();
    press("j");
    press("End");
    await settle();
    expect(selected_ids(app.container)).toEqual([2]);
    expect(app.actions.calls.filter(([name]) => name === "mark_as_read")).toEqual([]);
    app.dispose();
});

it("selects a clicked message, but not for clicks on controls", async () => {
    const app = render_with_app(() => <MessageFeed narrow={combined_feed} />, {
        state: make_feed_state(combined_feed, [
            make_channel_message({id: 1, content: '<p><a href="https://example.com">link</a></p>'}),
            make_channel_message({id: 2}),
        ]),
    });
    await settle();
    const first = app.container.querySelector<HTMLElement>('[data-message-id="1"]')!;
    first.querySelector("a")!.addEventListener("click", (event) => {
        event.preventDefault();
    });
    first.querySelector("a")!.click();
    flush();
    expect(selected_ids(app.container)).toEqual([2]);
    first.querySelector<HTMLElement>(".message-body")!.click();
    flush();
    expect(selected_ids(app.container)).toEqual([1]);
    app.dispose();
});

it("replies to a clicked message, but not to one touched or dragged over", async () => {
    const app = render_with_app(() => <MessageFeed narrow={combined_feed} />, {
        state: make_feed_state(combined_feed, [
            make_channel_message({id: 1, content: "<p>one</p>", topic: "dinner"}),
            make_direct_message({id: 2, content: "<p>two</p>"}),
        ]),
    });
    const requests: ComposeRequest[] = [];
    compose_controller(app.state).handle_requests((request) => {
        requests.push(request);
    });
    await settle();
    const body = app.container.querySelector<HTMLElement>(
        ':scope [data-message-id="1"] .message-content p',
    )!;

    // A tap selects the message without opening the compose box.
    body.dispatchEvent(new PointerEvent("pointerdown", {bubbles: true, pointerType: "touch"}));
    body.click();
    expect(requests).toEqual([]);

    // Dragging across the message is not a click.
    body.dispatchEvent(new PointerEvent("pointerdown", {bubbles: true, clientX: 200}));
    body.click();
    expect(requests).toEqual([]);

    body.dispatchEvent(new PointerEvent("pointerdown", {bubbles: true}));
    body.click();
    expect(requests).toEqual([
        {
            kind: "start",
            options: {
                message_type: "channel",
                trigger: "message_reply",
                channel_id: 9,
                topic: "dinner",
            },
        },
    ]);

    // The avatar opens the sender's card.
    app.container.querySelector<HTMLElement>("img.message-avatar")!.click();
    expect(requests).toHaveLength(1);

    app.update((draft) => {
        draft.is_spectator = true;
    });
    body.click();
    expect(requests).toHaveLength(1);
    app.dispose();
});

it("goes from a search to the clicked message in its conversation", async () => {
    const search: Narrow = {
        kind: "filter",
        terms: [{operator: "search", operand: "lunch", negated: false}],
    };
    const app = render_with_app(() => <MessageFeed narrow={search} />, {
        state: make_feed_state(search, [
            make_channel_message({id: 5, content: "<p>lunch time</p>", topic: "lunch"}),
        ]),
    });
    await settle();
    app.container.querySelector<HTMLElement>(":scope .message-content p")!.click();
    expect(window.location.hash).toMatch(/^#narrow\/channel\/9-.*\/topic\/lunch\/near\/5$/);
    window.location.hash = "";
    app.dispose();
});

it("moves the selection to the closest message when it goes", async () => {
    const app = render_with_app(() => <MessageFeed narrow={combined_feed} />, {
        state: make_feed_state(combined_feed, [
            make_channel_message({id: 1}),
            make_channel_message({id: 2}),
            make_channel_message({id: 5}),
        ]),
    });
    await settle();
    press("k");
    app.update((draft) => {
        draft.narrows["combined_feed"]!.message_ids = [1, 5];
    });
    await settle();
    expect(selected_ids(app.container)).toEqual([1]);
    app.dispose();
});

it("selects the newest message once a narrow's messages arrive", async () => {
    const app = render_with_app(() => <MessageFeed narrow={combined_feed} />, {
        state: make_app_state({narrows: {combined_feed: make_narrow_messages()}}),
    });
    await settle();
    app.update((state) => {
        state.messages[4] = make_channel_message({id: 4});
        state.narrows["combined_feed"]!.message_ids.push(4);
    });
    await settle();
    expect(selected_ids(app.container)).toEqual([4]);
    app.dispose();
});

it("starts the selection afresh in a new narrow", async () => {
    const channel: Narrow = {kind: "channel", channel_id: 9};
    const [narrow, set_narrow] = createSignal<Narrow>(combined_feed);
    const state = make_feed_state(combined_feed, [
        make_channel_message({id: 1, stream_id: 9}),
        make_channel_message({id: 2, stream_id: 9}),
        make_channel_message({id: 3}),
    ]);
    state.narrows["channel:9"] = make_narrow_messages({message_ids: [1, 2]});
    const app = render_with_app(() => <MessageFeed narrow={narrow()} />, {state});
    await settle();
    press("Home");
    expect(selected_ids(app.container)).toEqual([1]);
    set_narrow(channel);
    await settle();
    expect(selected_ids(app.container)).toEqual([2]);
    app.dispose();
});

it("leaves keys alone in an empty feed, and while typing", async () => {
    const app = render_with_app(() => <MessageFeed narrow={combined_feed} />, {
        state: make_feed_state(combined_feed, [
            make_channel_message({id: 1}),
            make_channel_message({id: 2}),
        ]),
    });
    await settle();
    const input = document.createElement("input");
    document.body.append(input);
    input.focus();
    const event = new KeyboardEvent("keydown", {key: "k", bubbles: true, cancelable: true});
    input.dispatchEvent(event);
    flush();
    expect(event.defaultPrevented).toBe(false);
    expect(selected_ids(app.container)).toEqual([2]);
    input.remove();
    app.dispose();

    const empty = render_with_app(() => <MessageFeed narrow={combined_feed} />, {
        state: make_feed_state(combined_feed, []),
    });
    await settle();
    expect(press("j").defaultPrevented).toBe(false);
    empty.dispose();
});

it("opens the compose box from an empty narrow", async () => {
    const topic: Narrow = {kind: "topic", channel_id: 9, topic: "lunch"};
    const app = render_with_app(() => <MessageFeed narrow={topic} />, {
        state: make_feed_state(topic, []),
    });
    await settle();
    const requests: ComposeRequest[] = [];
    const stop = compose_controller(app.state).handle_requests((request) => {
        requests.push(request);
    });
    const page = app.container.querySelector(".centered-page")!;
    expect(page.textContent).toBe("There are no messages here.Why not start the conversation?");
    page.querySelector("a")!.click();
    expect(requests).toEqual([
        {kind: "start", options: {message_type: "channel", trigger: "empty_feed_message"}},
    ]);
    stop();
    app.dispose();
});

it("fades the conversations that the user is not composing to", async () => {
    const app = render_with_app(() => <MessageFeed narrow={combined_feed} />, {
        state: make_feed_state(combined_feed, [
            make_channel_message({id: 1, topic: "lunch"}),
            make_channel_message({id: 2, topic: "dinner"}),
            make_direct_message({id: 3, sender_id: 8, recipient_ids: [8, 11]}),
        ]),
    });
    await settle();
    const faded = (): boolean[] =>
        [...app.container.querySelectorAll(".recipient-block")].map((block) =>
            block.classList.contains("recipient-block-faded"),
        );
    expect(faded()).toEqual([false, false, false]);
    const compose = compose_controller(app.state);
    compose.start(
        {message_type: "channel", trigger: "message_reply", channel_id: 9, topic: "Lunch"},
        combined_feed,
    );
    flush();
    expect(faded()).toEqual([false, true, true]);
    compose.set_recipient({kind: "dm", user_ids: [8]});
    flush();
    expect(faded()).toEqual([true, true, false]);
    compose.cancel();
    flush();
    expect(faded()).toEqual([false, false, false]);
    app.dispose();
});
