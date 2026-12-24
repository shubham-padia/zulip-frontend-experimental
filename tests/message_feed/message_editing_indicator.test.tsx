import {afterEach, beforeEach, describe, expect, it} from "vitest";

import {MessageRow} from "../../src/message_feed/message_row.tsx";
import {make_app_state} from "../fixtures/app_state.ts";
import {make_channel_message} from "../fixtures/example_message.ts";
import {
    clean_up_feed_environment,
    render_feed,
    row,
    setup_feed_environment,
} from "../fixtures/message_actions_feed.tsx";
import {render_with_app} from "../fixtures/render_with_app.tsx";

beforeEach(setup_feed_environment);
afterEach(clean_up_feed_environment);

describe("MessageEditingIndicator", () => {
    it("shows dots in the edited notice's place while another user edits", async () => {
        const app = await render_feed();
        const dots = (id: number): Element | null =>
            row(app, id).querySelector(".message-editing-indicator");
        const notice = (id: number): Element | null =>
            row(app, id).querySelector(".message-edited-notice");
        app.update((draft) => {
            draft.messages[1]!.last_edit_timestamp = draft.messages[1]!.timestamp;
        });
        expect(dots(1)).toBeNull();
        expect(notice(1)!.textContent).toBe("(edited)");

        app.update((draft) => {
            draft.typing_user_ids["edit:1"] = [8];
            draft.typing_user_ids["edit:2"] = [11];
        });
        expect(dots(1)!.querySelectorAll(".message-editing-indicator-dot")).toHaveLength(3);
        expect(dots(1)!.getAttribute("aria-label")).toBe("This message is being edited.");
        expect(notice(1)).toBeNull();
        expect(dots(1)!.closest(".message-sender")).not.toBeNull();
        expect(dots(2)).not.toBeNull();

        // A hidden message from a muted sender shows neither.
        app.update((draft) => {
            draft.muted_users = {8: 1_764_000_000};
        });
        expect(dots(1)).toBeNull();
        expect(notice(1)).toBeNull();

        app.update((draft) => {
            draft.muted_users = {};
            draft.typing_user_ids = {};
        });
        expect(dots(1)).toBeNull();
        expect(dots(2)).toBeNull();
        expect(notice(1)!.textContent).toBe("(edited)");
        expect(notice(2)).toBeNull();
        app.dispose();
    });
});

describe("MessageEditingIndicator without a sender line", () => {
    it("shows the dots in the left column, where the notice goes", () => {
        const message = make_channel_message({id: 5, sender_id: 8});
        const app = render_with_app(() => <MessageRow message={message} include_sender={false} />, {
            state: {...make_app_state(), messages: {5: message}, typing_user_ids: {"edit:5": [8]}},
        });
        const dots = app.container.querySelector(".message-editing-indicator");
        expect(dots?.parentElement?.classList.contains("message-left-column")).toBe(true);
        app.update((draft) => {
            draft.typing_user_ids = {};
        });
        expect(app.container.querySelector(".message-editing-indicator")).toBeNull();
        app.dispose();
    });
});
