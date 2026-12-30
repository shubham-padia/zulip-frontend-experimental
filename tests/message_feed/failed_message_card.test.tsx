import {flush} from "solid-js";
import {afterEach, expect, it} from "vitest";

import {compose_drafts} from "../../src/compose/compose_drafts.ts";
import {FailedMessageCard} from "../../src/message_feed/failed_message_card.tsx";
import type {AppActions, Message} from "../../src/state/types.ts";
import {make_app_state} from "../fixtures/app_state.ts";
import {make_channel_message, make_direct_message} from "../fixtures/example_message.ts";
import type {RenderedApp} from "../fixtures/render_with_app.tsx";
import {render_with_app} from "../fixtures/render_with_app.tsx";

afterEach(() => {
    document.body.replaceChildren();
    localStorage.clear();
});

function render_card({
    message = make_channel_message({id: 1.01, is_local_echo: true, failed_request: true}),
    actions = {},
}: {message?: Message; actions?: Partial<AppActions>} = {}): RenderedApp & {
    drafts: ReturnType<typeof compose_drafts>;
    draft_id: string;
    field: HTMLTextAreaElement;
    send_button: HTMLButtonElement;
    type: (text: string) => void;
} {
    const base = make_app_state();
    const state = make_app_state({realm: {...base.realm, max_message_length: 20}});
    // Saved before, as by another tab.
    const draft_id = compose_drafts(state).add({
        kind: "channel",
        channel_id: 9,
        topic: "lunch",
        content: "Pizza?",
        updated_at: 1000,
        is_sending_saving: false,
        failed_to_send: true,
    });
    const app = render_with_app(
        () => (
            <div class="message-row" data-message-id={message.id}>
                <FailedMessageCard message={message} draft_id={draft_id} />
            </div>
        ),
        {state, actions},
    );
    const field = app.container.querySelector("textarea")!;
    return {
        ...app,
        drafts: compose_drafts(app.state),
        draft_id,
        field,
        send_button: app.container.querySelector<HTMLButtonElement>(".failed-message-send")!,
        type(text) {
            field.value = text;
            field.dispatchEvent(new InputEvent("input", {bubbles: true}));
            flush();
        },
    };
}

it("saves what the user makes of the message in its draft", () => {
    const {container, field, send_button, type, drafts, draft_id, dispose} = render_card();
    const reason = (): string | null =>
        container.querySelector(".failed-message-text")!.textContent;
    expect(reason()).toBe("Not sent. Only you can see this.");
    expect(field.value).toBe("Pizza?");
    type("Soup?");
    expect(drafts.get(draft_id)).toMatchObject({content: "Soup?", failed_to_send: true});

    // An empty message can't be sent, and the draft keeps the last text.
    type(" ");
    expect(reason()).toBe("You have nothing to send!");
    expect(field.value).toBe(" ");
    expect(send_button.getAttribute("aria-disabled")).toBe("true");
    expect(drafts.get(draft_id)?.content).toBe("Soup?");
    type("");
    expect(field.value).toBe("");

    type("Much too long to be sent");
    expect(send_button.getAttribute("aria-disabled")).toBe("true");
    expect(reason()).toBe("Message length shouldn't be greater than 20 characters.");
    type("Salad?");
    expect(send_button.hasAttribute("aria-disabled")).toBe(false);
    dispose();
});

it("follows its draft in another tab", () => {
    const {field, drafts, draft_id, dispose} = render_card();
    drafts.edit(draft_id, {...drafts.get(draft_id)!, content: "From there"});
    flush();
    expect(field.value).toBe("From there");
    dispose();
});

it("sends the message again, and keeps the focus when that fails", async () => {
    const {actions, field, send_button, drafts, draft_id, dispose} = render_card({
        message: make_direct_message({id: 1.01, is_local_echo: true, failed_request: true}),
        actions: {
            async send_message(_to, content) {
                expect(content).toBe("Pizza?");
                // The card goes while the message is sent.
                field.blur();
                await Promise.resolve();
                throw new Error("offline");
            },
        },
    });
    field.focus();
    field.dispatchEvent(
        new KeyboardEvent("keydown", {
            key: "Enter",
            ctrlKey: true,
            bubbles: true,
            cancelable: true,
        }),
    );
    await new Promise((resolve) => {
        setTimeout(resolve, 0);
    });
    expect(drafts.get(draft_id)).toMatchObject({is_sending_saving: true, failed_to_send: false});
    expect(document.activeElement).toBe(send_button);
    expect(actions.calls).toEqual([]);
    dispose();
});

it("leaves the field with Escape, without leaving the conversation", () => {
    const {field, dispose} = render_card();
    field.focus();
    const escape = new KeyboardEvent("keydown", {key: "Escape", bubbles: true, cancelable: true});
    field.dispatchEvent(escape);
    expect(document.activeElement).toBe(document.body);
    // So the feed does not take it too.
    expect(escape.defaultPrevented).toBe(true);
    dispose();
});

it("deletes the message", () => {
    const {container, drafts, dispose} = render_card();
    container.querySelector<HTMLButtonElement>(".failed-message-delete")!.click();
    expect(drafts.get_all()).toEqual({});
    dispose();
});
