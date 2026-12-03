import {afterEach, beforeEach, describe, expect, it} from "vitest";

import {
    clean_up_feed_environment,
    render_feed,
    row,
    setup_feed_environment,
} from "../fixtures/message_actions_feed.tsx";

beforeEach(setup_feed_environment);
afterEach(clean_up_feed_environment);

describe("MessageEditingIndicator", () => {
    it("shows dots under a message while another user edits it", async () => {
        const app = await render_feed();
        const dots = (id: number): Element | null =>
            row(app, id).querySelector(".message-editing-indicator");
        expect(dots(1)).toBeNull();
        app.update((draft) => {
            draft.typing_user_ids["edit:1"] = [8];
        });
        expect(dots(1)!.querySelectorAll(".message-editing-indicator-dot")).toHaveLength(3);
        expect(dots(1)!.getAttribute("aria-label")).toBe("This message is being edited.");
        expect(dots(2)).toBeNull();
        app.update((draft) => {
            draft.muted_user_ids = {8: true};
        });
        expect(dots(1)).toBeNull();
        app.update((draft) => {
            draft.muted_user_ids = {};
            Reflect.deleteProperty(draft.typing_user_ids, "edit:1");
        });
        expect(dots(1)).toBeNull();
        app.dispose();
    });
});
