import {flush} from "solid-js";
import {afterEach, expect, it} from "vitest";

import {compose_drafts} from "../../src/compose/compose_drafts.ts";
import {compose_controller} from "../../src/compose/compose_state.ts";
import {ComposeDraftsLink} from "../../src/drafts/compose_drafts_link.tsx";
import type {RenderedApp} from "../fixtures/render_with_app.tsx";
import {render_with_app} from "../fixtures/render_with_app.tsx";

let app: RenderedApp | undefined;

afterEach(() => {
    app?.dispose();
    app = undefined;
    localStorage.clear();
});

it("links to the drafts, with the number to the box's recipient", () => {
    app = render_with_app(() => <ComposeDraftsLink />);
    const link = app.container.querySelector("a");
    expect(link?.getAttribute("href")).toBe("#drafts");
    expect(link?.textContent).toBe("Drafts");

    const drafts = compose_drafts(app.state);
    const lunch = {
        kind: "channel",
        channel_id: 9,
        topic: "lunch",
        content: "Soup?",
        updated_at: 1000,
        is_sending_saving: false,
    } as const;
    for (let index = 0; index < 100; index += 1) {
        drafts.add({...lunch, content: `Soup ${index}?`});
    }
    compose_controller(app.state).start(
        {message_type: "channel", trigger: "reply_button"},
        {kind: "topic", channel_id: 9, topic: "lunch"},
    );
    flush();
    expect(link?.textContent).toBe("Drafts (99+)");

    compose_controller(app.state).start(
        {message_type: "dm", trigger: "reply_button"},
        {kind: "dm", user_ids: [8]},
    );
    drafts.add({
        kind: "dm",
        user_ids: [8],
        content: "Hi",
        updated_at: 1000,
        is_sending_saving: false,
    });
    flush();
    expect(link?.textContent).toBe("Drafts (1)");
});
