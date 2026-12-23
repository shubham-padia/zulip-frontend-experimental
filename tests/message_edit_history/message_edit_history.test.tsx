import type {JSX} from "@solidjs/web";
import {Show, flush} from "solid-js";
import {afterEach, describe, expect, it, vi} from "vitest";

import {ApiError} from "../../src/api/client.ts";
import type {MessageHistoryEntry} from "../../src/api/messages.ts";
import {
    close_edit_history,
    edit_history_message_id,
    open_edit_history,
} from "../../src/message_edit_history/edit_history_overlay.ts";
import {MessageEditHistory} from "../../src/message_edit_history/message_edit_history.tsx";
import {
    MessageEditNotice,
    tooltip_position,
} from "../../src/message_edit_history/message_edit_notice.tsx";
import {use_app} from "../../src/state/app_context.ts";
import type {AppState, Message} from "../../src/state/types.ts";
import {make_app_state} from "../fixtures/app_state.ts";
import {make_channel} from "../fixtures/example_channel.ts";
import {make_channel_message} from "../fixtures/example_message.ts";
import {make_user} from "../fixtures/example_user.ts";
import {render_with_app} from "../fixtures/render_with_app.tsx";

afterEach(() => {
    close_edit_history();
    flush();
    vi.useRealTimers();
    document.body.replaceChildren();
});

const history: MessageHistoryEntry[] = [
    {timestamp: 1_764_500_000, user_id: 8, topic: "lunch", rendered_content: "<p>Hello</p>"},
    {
        timestamp: 1_764_500_100,
        user_id: 8,
        topic: "lunch",
        prev_content: "Hello",
        content_html_diff:
            '<p><span class="highlight_text_inserted">Howdy</span> <span class="highlight_text_deleted">Hello</span></p>',
    },
    {timestamp: 1_764_500_200, user_id: 11, topic: "dinner", prev_topic: "lunch"},
];

function make_state(message: Message): AppState {
    return make_app_state({
        users: {
            8: make_user({user_id: 8, full_name: "King Hamlet"}),
            11: make_user({user_id: 11, full_name: "Iago"}),
        },
        channels: {9: make_channel({stream_id: 9, name: "Denmark"})},
        messages: {[message.id]: message},
    });
}

function render_overlay(
    message: Message,
    get_message_history: (message_id: number) => Promise<MessageHistoryEntry[]>,
): ReturnType<typeof render_with_app> {
    function Notice(): JSX.Element {
        const {state} = use_app();
        return (
            <Show when={state.messages[message.id]} keyed>
                {(current) => <MessageEditNotice message={current} />}
            </Show>
        );
    }
    return render_with_app(
        () => (
            <>
                <Notice />
                <MessageEditHistory />
            </>
        ),
        {state: make_state(message), actions: {get_message_history}},
    );
}

// A fake get_message_history that answers with the entries, and
// records the messages it was asked for.
function history_of(
    entries: MessageHistoryEntry[],
    calls: number[] = [],
): (message_id: number) => Promise<MessageHistoryEntry[]> {
    return async (message_id) => {
        calls.push(message_id);
        await Promise.resolve();
        return entries;
    };
}

async function settle(): Promise<void> {
    for (let index = 0; index < 5; index += 1) {
        await Promise.resolve();
        flush();
    }
}

const message = make_channel_message({
    id: 5,
    topic: "dinner",
    last_edit_timestamp: 1_764_500_100,
    last_moved_timestamp: 1_764_500_200,
});

describe("MessageEditNotice", () => {
    it("opens the history where the organization shows it", () => {
        const app = render_overlay(message, history_of([]));
        const notice = app.container.querySelector<HTMLButtonElement>(
            "button.message-edited-notice",
        )!;
        expect(notice.textContent).toBe("(edited)");
        notice.click();
        flush();
        expect(edit_history_message_id()).toBe(5);
        close_edit_history();

        app.update((draft) => {
            draft.realm.realm_message_edit_history_visibility_policy = "none";
        });
        expect(app.container.querySelector("button.message-edited-notice")).toBeNull();
        expect(app.container.querySelector("span.message-edited-notice")!.textContent).toBe(
            "(edited)",
        );
        app.dispose();
    });

    it("says moved for a message that was only moved", () => {
        const app = render_overlay({...message, last_edit_timestamp: undefined}, history_of([]));
        expect(app.container.querySelector(".message-edited-notice")!.textContent).toBe("(moved)");
        app.update((draft) => {
            draft.realm.realm_message_edit_history_visibility_policy = "moves";
        });
        expect(app.container.querySelector("button.message-edited-notice")).not.toBeNull();
        app.dispose();
    });

    it("shows a tooltip after a short hover", () => {
        vi.useFakeTimers();
        const app = render_overlay(message, history_of([]));
        const notice = app.container.querySelector(".message-edited-notice")!;
        notice.dispatchEvent(new PointerEvent("pointerenter"));
        flush();
        expect(document.querySelector(".message-edited-tooltip")).toBeNull();
        vi.advanceTimersByTime(400);
        flush();
        const tooltip = document.querySelector(".message-edited-tooltip")!;
        expect(tooltip.getAttribute("role")).toBe("tooltip");
        const lines = [...tooltip.querySelectorAll(".message-edited-tooltip-line")].map(
            (line) => line.textContent,
        );
        expect(lines[0]).toBe("View edit and move history");
        expect(lines[1]).toMatch(/^Last edited .+ at .+\.$/);
        expect(lines[2]).toMatch(/^Last moved .+ at .+\.$/);
        notice.dispatchEvent(new PointerEvent("pointerleave"));
        flush();
        expect(document.querySelector(".message-edited-tooltip")).toBeNull();
        app.dispose();
    });
});

describe("MessageEditHistory", () => {
    it("shows each version, with the diff and the topic change", async () => {
        const calls: number[] = [];
        const app = render_overlay(message, history_of(history, calls));
        open_edit_history({is_spectator: false}, 5);
        flush();
        const dialog = document.querySelector<HTMLDialogElement>("dialog.edit-history")!;
        expect(dialog.open).toBe(true);
        expect(dialog.querySelector(".dialog-title")!.textContent).toBe(
            "Message edit and move history",
        );
        expect(dialog.querySelector("[role=status]")!.textContent).toBe("Loading…");
        await settle();
        expect(calls).toEqual([5]);
        const versions = [...dialog.querySelectorAll(".edit-history-version")];
        expect(
            versions.map(
                (version) => version.querySelector(".edit-history-version-notice")!.textContent,
            ),
        ).toEqual(["Posted by King Hamlet", "Edited by King Hamlet", "Moved by Iago"]);
        expect(versions[0]!.querySelector(".edit-history-version-body")!.textContent).toBe("Hello");
        expect(versions[1]!.querySelector(".highlight_text_inserted")!.textContent).toBe("Howdy");
        expect(versions[1]!.querySelector(".highlight_text_deleted")!.textContent).toBe("Hello");
        expect(versions[2]!.querySelector(".edit-history-change")!.textContent).toBe(
            "Topic: dinner lunch",
        );
        expect(versions[2]!.querySelector("ins")!.textContent).toBe("dinner");
        expect(versions[2]!.querySelector("del")!.textContent).toBe("lunch");

        // Up and Down move between the versions.
        Element.prototype.scrollIntoView = vi.fn();
        const first = dialog.querySelector<HTMLElement>(".edit-history-version")!;
        first.focus();
        first.dispatchEvent(new KeyboardEvent("keydown", {key: "ArrowDown", bubbles: true}));
        expect(document.activeElement).toBe(versions[1]);

        // A new edit fetches the history again.
        app.update((draft) => {
            draft.messages[5]!.last_edit_timestamp = 1_764_500_300;
        });
        await settle();
        expect(calls).toEqual([5, 5]);

        dialog.querySelector<HTMLButtonElement>(".dialog-close")!.click();
        flush();
        expect(document.querySelector("dialog.edit-history")).toBeNull();
        app.dispose();
    });

    it("says when the history cannot be fetched", async () => {
        const app = render_overlay(message, async () => {
            await Promise.resolve();
            throw new ApiError({http_status: 400, code: "BAD_REQUEST", msg: ""});
        });
        open_edit_history({is_spectator: false}, 5);
        flush();
        await settle();
        expect(document.querySelector("[role=alert]")!.textContent).toBe(
            "Error fetching message edit history.",
        );
        app.dispose();
    });

    it("closes when the organization hides the history or the message goes", () => {
        const app = render_overlay(message, history_of(history));
        open_edit_history({is_spectator: false}, 5);
        flush();
        expect(document.querySelector("dialog.edit-history")).not.toBeNull();
        app.update((draft) => {
            draft.realm.realm_message_edit_history_visibility_policy = "none";
        });
        expect(document.querySelector("dialog.edit-history")).toBeNull();
        app.update((draft) => {
            draft.realm.realm_message_edit_history_visibility_policy = "all";
        });
        expect(document.querySelector("dialog.edit-history")).not.toBeNull();
        app.update((draft) => {
            Reflect.deleteProperty(draft.messages, 5);
        });
        expect(document.querySelector("dialog.edit-history")).toBeNull();
        app.dispose();
    });
});

describe("tooltip_position", () => {
    const viewport = {width: 1000, height: 800};
    const size = {width: 100, height: 30};

    it("centers the tooltip under the notice, inside the window", () => {
        expect(
            tooltip_position({left: 400, top: 100, right: 440, bottom: 120}, size, viewport),
        ).toEqual({left: 370, top: 126});
        expect(
            tooltip_position({left: 0, top: 100, right: 20, bottom: 120}, size, viewport),
        ).toEqual({left: 6, top: 126});
        expect(
            tooltip_position({left: 980, top: 100, right: 1000, bottom: 120}, size, viewport),
        ).toEqual({left: 894, top: 126});
    });

    it("goes over the notice where there is no room below", () => {
        expect(
            tooltip_position({left: 400, top: 770, right: 440, bottom: 790}, size, viewport),
        ).toEqual({left: 370, top: 734});
    });
});
