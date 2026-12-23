import {flush} from "solid-js";
import {afterEach, beforeEach, describe, expect, it, vi} from "vitest";

import {ApiError} from "../../src/api/client.ts";
import {PopoverLayer} from "../../src/popovers/popover_layer.tsx";
import {close_popover, toggle_popover} from "../../src/popovers/popover_state.ts";
import {
    close_resolve_dialog,
    stop_topic_move,
    stop_topic_summary,
} from "../../src/popovers/topic_actions.ts";
import type {AppActions, AppState} from "../../src/state/types.ts";
import {make_app_state} from "../fixtures/app_state.ts";
import {stub_dialog_api} from "../fixtures/dialog.ts";
import {make_user_group} from "../fixtures/example_group.ts";
import {make_channel_message} from "../fixtures/example_message.ts";
import {make_user} from "../fixtures/example_user.ts";
import {settle} from "../fixtures/message_actions_feed.tsx";
import {stub_popover_api} from "../fixtures/popover.ts";
import type {RenderedApp} from "../fixtures/render_with_app.tsx";
import {render_with_app} from "../fixtures/render_with_app.tsx";

let rendered: RenderedApp | undefined;
let anchor: HTMLButtonElement | undefined;

// Iago (11), the current user, is an administrator.
function make_state(): AppState {
    return make_app_state({
        current_user_id: 11,
        users: {
            8: make_user({user_id: 8, full_name: "King Hamlet"}),
            11: make_user({user_id: 11, full_name: "Iago", role: 200}),
        },
        user_groups: {
            9: make_user_group({id: 9, name: "role:nobody"}),
            11: make_user_group({id: 11, name: "role:administrators", members: [11]}),
            14: make_user_group({
                id: 14,
                name: "role:members",
                members: [8],
                direct_subgroup_ids: [11],
            }),
            15: make_user_group({id: 15, name: "role:everyone", direct_subgroup_ids: [14]}),
        },
    });
}

beforeEach(() => {
    stub_popover_api();
    // The move dialog's topic typeahead scrolls its list.
    Element.prototype.scrollIntoView = vi.fn();
});

afterEach(() => {
    close_popover();
    stop_topic_move();
    stop_topic_summary();
    flush();
    rendered?.dispose();
    rendered = undefined;
    anchor?.remove();
    vi.unstubAllGlobals();
    document.body.replaceChildren();
});

function open_topic(
    options: {topic?: string; state?: AppState; actions?: Partial<AppActions>} = {},
): RenderedApp {
    const topic = options.topic ?? "lunch";
    const state = options.state ?? make_state();
    rendered = render_with_app(() => <PopoverLayer />, {
        state,
        ...(options.actions !== undefined && {actions: options.actions}),
    });
    anchor = document.createElement("button");
    document.body.append(anchor);
    toggle_popover({kind: "topic", channel_id: 9, topic, anchor, placement: "right-start"});
    flush();
    return rendered;
}

function popover(): HTMLElement | null {
    return document.querySelector(".popover-menu");
}

function labels(): string[] {
    return [...document.querySelectorAll(".popover-menu-item-label")].map(
        (label) => label.textContent,
    );
}

function item(label: string): HTMLElement {
    const found = [
        ...document.querySelectorAll<HTMLElement>(".popover-menu-item, .popover-confirm button"),
    ].find((candidate) => candidate.textContent === label);
    if (found === undefined) {
        throw new Error(`No item ${label}`);
    }
    return found;
}

function click(element: HTMLElement): void {
    element.click();
    flush();
}

describe("TopicPopover actions", () => {
    it("offers an administrator every action of the web app", () => {
        open_topic();
        expect(labels()).toEqual([
            "Mark all messages as unread",
            "Copy link to topic",
            "Move topic",
            "Mark as resolved",
            "Delete topic",
        ]);
    });

    it("keeps the focused item when the topic changes", () => {
        const app = open_topic();
        const focused = item("Move topic");
        focused.focus();
        expect(document.activeElement).toBe(focused);
        app.update((draft) => {
            draft.messages[70] = make_channel_message({id: 70, stream_id: 9, topic: "lunch"});
            draft.starred_message_ids[70] = true;
        });
        expect(document.activeElement).toBe(focused);
    });

    it("offers an archived channel's topic no visibility or changes", () => {
        const state = make_state();
        const channel = state.channels[9]!;
        channel.is_archived = true;
        state.archived_channels[9] = channel;
        Reflect.deleteProperty(state.channels, 9);
        open_topic({state});
        expect(document.querySelector(".topic-visibility-picker")).toBeNull();
        expect(labels()).toEqual(["Mark all messages as unread", "Copy link to topic"]);
        // One separator, between the header and the items.
        expect(popover()!.querySelectorAll("[role=separator]")).toHaveLength(1);
    });

    it("marks the topic as unread", () => {
        const app = open_topic();
        click(item("Mark all messages as unread"));
        expect(app.actions.calls).toEqual([
            ["mark_narrow_as_unread", {kind: "topic", channel_id: 9, topic: "lunch"}],
        ]);
        expect(popover()).toBeNull();
    });

    it("resolves the topic through its newest message", async () => {
        const app = open_topic();
        click(item("Mark as resolved"));
        expect(popover()).toBeNull();
        await settle();
        expect(app.actions.calls).toEqual([
            ["get_topic_message_id", 9, "lunch"],
            ["toggle_topic_resolved", 1, "lunch"],
        ]);
    });

    describe("resolving for the first time", () => {
        const dialog = (): HTMLDialogElement | null =>
            document.querySelector<HTMLDialogElement>(".resolve-topic-dialog");

        function dialog_button(label: string): HTMLButtonElement {
            return [...dialog()!.querySelectorAll("button")].find(
                (button) => button.textContent === label,
            )!;
        }

        function first_time_state(): AppState {
            const state = make_state();
            state.one_time_notices = {intro_resolve_topic: true};
            return state;
        }

        beforeEach(() => {
            stub_dialog_api();
        });

        afterEach(() => {
            close_resolve_dialog();
        });

        it("explains it, once, and resolves on confirming", async () => {
            const app = open_topic({state: first_time_state()});
            click(item("Mark as resolved"));
            await settle();
            expect(app.actions.calls).toEqual([
                ["mark_one_time_notice_as_read", "intro_resolve_topic"],
            ]);
            expect(dialog()!.querySelector("p")!.textContent).toBe(
                "You're marking the topic lunch as resolved. This adds a ✔ at the beginning of the topic name to let everyone know that this conversation is done. Learn more",
            );
            click(dialog_button("Got it — Confirm"));
            await settle();
            expect(app.actions.calls).toContainEqual(["toggle_topic_resolved", 1, "lunch"]);
            expect(dialog()).toBeNull();
        });

        it("resolves nothing on cancelling", async () => {
            const app = open_topic({state: first_time_state()});
            click(item("Mark as resolved"));
            await settle();
            click(dialog_button("Got it — Cancel"));
            await settle();
            expect(dialog()).toBeNull();
            expect(app.actions.calls).toHaveLength(1);
        });

        it("says that the topic is too old to resolve", async () => {
            const state = make_state();
            state.realm.realm_move_messages_within_stream_limit_seconds = 7 * 24 * 60 * 60;
            open_topic({
                state,
                actions: {
                    async toggle_topic_resolved() {
                        await Promise.resolve();
                        throw new ApiError({
                            msg: "",
                            code: "MOVE_MESSAGES_TIME_LIMIT_EXCEEDED",
                            http_status: 400,
                            body: {
                                first_message_id_allowed_to_move: 5,
                                total_messages_allowed_to_move: 1,
                                total_messages_in_topic: 3,
                            },
                        });
                    },
                },
            });
            click(item("Mark as resolved"));
            await settle();
            expect(dialog()!.querySelector("h2")!.textContent).toBe("Could not resolve topic");
            expect(dialog()!.querySelector("p")!.textContent).toBe(
                "You do not have permission to resolve topics with messages older than 7 days in this organization. Contact a moderator to resolve this topic.",
            );
            click(dialog_button("Close"));
            expect(dialog()).toBeNull();
        });
    });

    it("unresolves a resolved topic", async () => {
        const app = open_topic({topic: "✔ lunch"});
        click(item("Mark as unresolved"));
        await settle();
        expect(app.actions.calls).toContainEqual(["toggle_topic_resolved", 1, "✔ lunch"]);
    });

    it("asks before deleting the topic", async () => {
        const app = open_topic();
        click(item("Delete topic"));
        expect(popover()?.querySelector(".popover-confirm-question")?.textContent).toBe(
            "Are you sure you want to permanently delete lunch?",
        );
        expect(popover()?.querySelector(".help-link")?.getAttribute("href")).toBe(
            "/help/delete-a-topic",
        );
        expect(app.actions.calls).toEqual([]);
        click(item("Cancel"));
        expect(labels()).toContain("Delete topic");
        click(item("Delete topic"));
        click(item("Delete"));
        await settle();
        expect(popover()).toBeNull();
        expect(app.actions.calls).toEqual([["delete_topic", 9, "lunch"]]);
    });

    it("moves the whole topic from a dialog", async () => {
        const app = open_topic();
        click(item("Move topic"));
        expect(popover()).toBeNull();
        const dialog = document.querySelector(".message-move-dialog")!;
        expect(dialog.querySelector(".dialog-title")?.textContent).toBe("Move #Denmark › lunch");
        expect(dialog.querySelector(".message-move-select")).toBeNull();
        const input = dialog.querySelector<HTMLInputElement>(":scope input")!;
        input.value = "dinner";
        input.dispatchEvent(new Event("input", {bubbles: true}));
        await settle();
        click(dialog.querySelector<HTMLButtonElement>(".dialog-submit")!);
        await settle();
        expect(app.actions.calls).toEqual([
            // The dialog, and its topic typeahead, load the channel's
            // topics.
            ["load_channel_topics", 9],
            ["load_channel_topics", 9],
            ["get_topic_message_id", 9, "lunch"],
            [
                "move_messages",
                1,
                {
                    topic: "dinner",
                    stream_id: undefined,
                    propagate_mode: "change_all",
                    send_notification_to_old_thread: false,
                    send_notification_to_new_thread: true,
                },
            ],
        ]);
        expect(document.querySelector(".message-move-dialog")).toBeNull();
    });

    it("asks before unstarring the topic's starred messages, and updates live", async () => {
        const state = make_state();
        state.messages = {30: make_channel_message({id: 30, stream_id: 9, topic: "lunch"})};
        state.starred_message_ids = {30: true};
        const app = open_topic({state});
        expect(labels()[0]).toBe("Unstar all messages in topic");
        click(item("Unstar all messages in topic"));
        expect(popover()?.querySelector(".popover-confirm-question")?.textContent).toBe(
            "Are you sure you want to unstar all messages in #Denmark > lunch?",
        );
        expect(popover()?.querySelector(".popover-confirm-detail")?.textContent).toBe(
            "This action cannot be undone.",
        );
        expect(app.actions.calls).toEqual([]);
        click(item("Cancel"));
        click(item("Unstar all messages in topic"));
        click(item("Confirm"));
        await settle();
        expect(popover()).toBeNull();
        expect(app.actions.calls).toEqual([["unstar_all_messages_in_topic", 9, "lunch"]]);

        toggle_popover({
            kind: "topic",
            channel_id: 9,
            topic: "lunch",
            anchor: anchor!,
            placement: "right-start",
        });
        flush();
        expect(labels()).toContain("Unstar all messages in topic");
        app.update((draft) => {
            draft.starred_message_ids = {};
        });
        expect(labels()).not.toContain("Unstar all messages in topic");
    });

    it("summarizes the topic's recent messages", async () => {
        const state = make_state();
        state.settings_data = {
            server_can_summarize_topics: true,
            realm_can_summarize_topics_group: 15,
        };
        state.unread_topic_counts = {9: {lunch: 2}};
        const app = open_topic({state});
        item("Summarize recent messages").click();
        flush();
        const dialog = document.querySelector(".dialog")!;
        expect(dialog.querySelector(".dialog-title")?.textContent).toBe("lunch");
        expect(dialog.querySelector("[role='status']")?.textContent).toBe("Loading…");
        await settle();
        expect(dialog.querySelector(".message-content")?.textContent).toBe("They chose tacos.");
        expect(dialog.textContent).toContain("AI summaries may have errors.");
        dialog.querySelector<HTMLElement>("button[type='submit']")!.click();
        await settle();
        expect(app.actions.calls).toEqual([
            ["get_topic_summary", 9, "lunch"],
            ["mark_narrow_as_read", {kind: "topic", channel_id: 9, topic: "lunch"}],
        ]);
        expect(document.querySelector(".dialog")).toBeNull();
    });

    it("says why a topic cannot be summarized", async () => {
        const state = make_state();
        state.settings_data = {
            server_can_summarize_topics: true,
            realm_can_summarize_topics_group: 15,
        };
        open_topic({
            state,
            actions: {
                async get_topic_summary() {
                    await Promise.resolve();
                    throw new ApiError({
                        code: "BAD_REQUEST",
                        msg: "Reached monthly limit for AI credits.",
                        http_status: 400,
                    });
                },
            },
        });
        item("Summarize recent messages").click();
        await settle();
        const dialog = document.querySelector(".dialog")!;
        expect(dialog.querySelector("[role='alert']")?.textContent).toBe(
            "Reached monthly limit for AI credits.",
        );
        // Nothing is unread, so the dialog can only be closed.
        expect(
            [...dialog.querySelectorAll(":scope .dialog-footer button")].map(
                (button) => button.textContent,
            ),
        ).toEqual(["Close"]);
    });

    it("says so in the view of a topic known to be empty", () => {
        vi.stubGlobal("location", {
            ...window.location,
            hash: "#narrow/channel/9-Denmark/topic/lunch",
        });
        const state = make_state();
        state.narrows["topic:9:lunch"] = {
            message_ids: [],
            found_oldest: true,
            found_newest: true,
            loading: false,
            failed: false,
        };
        open_topic({state});
        expect(labels()).toEqual([]);
        expect(popover()?.querySelector(".topic-popover-empty")?.textContent).toBe(
            "There are no messages in this topic.",
        );
        expect(popover()?.querySelectorAll(".topic-visibility-option")).toHaveLength(3);
        // The current choice has its name beside its icon.
        expect(popover()?.querySelector(".topic-visibility-state")?.textContent).toBe("Default");
    });

    it("closes once the topic's messages are moved away", () => {
        const state = make_state();
        state.topics[9] = [
            {topic: "lunch", max_message_id: 30},
            {topic: "dinner", max_message_id: 20},
        ];
        const app = open_topic({state});
        app.update((draft) => {
            draft.topics[9] = [
                {topic: "✔ lunch", max_message_id: 30},
                {topic: "lunch", max_message_id: 10},
            ];
        });
        expect(popover()).not.toBeNull();
        app.update((draft) => {
            draft.topics[9] = [{topic: "✔ lunch", max_message_id: 30}];
        });
        expect(popover()).toBeNull();
    });
});
