import {flush} from "solid-js";
import {afterEach, beforeEach, expect, it, vi} from "vitest";

import {ApiError} from "../../src/api/client.ts";
import {compose_drafts} from "../../src/compose/compose_drafts.ts";
import {FailedMessageCard} from "../../src/message_feed/failed_message_card.tsx";
import {MessageFeed} from "../../src/message_feed/message_feed.tsx";
import type {Narrow} from "../../src/narrow_url.ts";
import type {AppActions, Message} from "../../src/state/types.ts";
import {make_app_state} from "../fixtures/app_state.ts";
import {make_channel_message, make_direct_message} from "../fixtures/example_message.ts";
import {install_fake_layout} from "../fixtures/fake_layout.ts";
import {make_feed_state} from "../fixtures/feed_state.ts";
import {chip_texts, field_with_files} from "../fixtures/message_files.ts";
import type {RenderedApp} from "../fixtures/render_with_app.tsx";
import {render_with_app} from "../fixtures/render_with_app.tsx";

// jsdom has none.
const scrolled = vi.fn();
beforeEach(() => {
    Element.prototype.scrollIntoView = scrolled;
});

afterEach(() => {
    scrolled.mockClear();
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

it("fits its field to the text again once the font has loaded", () => {
    const fonts = new EventTarget();
    Object.defineProperty(document, "fonts", {value: fonts, configurable: true});
    const disconnect = vi.fn();
    vi.stubGlobal(
        "ResizeObserver",
        class {
            observe = vi.fn();
            disconnect = disconnect;
        },
    );
    const {field, dispose} = render_card();
    let text_height = 80;
    vi.spyOn(field, "scrollHeight", "get").mockImplementation(() => text_height);
    fonts.dispatchEvent(new Event("loadingdone"));
    expect(field.style.height).toBe("82px");
    disconnect.mockClear();
    dispose();
    expect(disconnect).toHaveBeenCalled();
    text_height = 100;
    fonts.dispatchEvent(new Event("loadingdone"));
    expect(field.style.height).toBe("82px");
    Reflect.deleteProperty(document, "fonts");
    vi.unstubAllGlobals();
});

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

it("shows the files of the message as chips", () => {
    const {container, field, type, drafts, draft_id, dispose} = render_card();
    const content = "See [a.pdf](/user_uploads/2/ab/a.pdf)";
    drafts.edit(draft_id, {...drafts.get(draft_id)!, content});
    flush();
    expect(field_with_files(container)).toBe("See ‹a.pdf›");
    expect(chip_texts(container)).toEqual(["a.pdf"]);
    type(`${field.value}!`);
    expect(field_with_files(container)).toBe("See ‹a.pdf›!");
    expect(drafts.get(draft_id)?.content).toBe(`${content}!`);
    container.querySelector<HTMLButtonElement>(".compose-file-chip-remove")!.click();
    flush();
    expect(chip_texts(container)).toEqual([]);
    expect(drafts.get(draft_id)?.content).toBe("See !");
    dispose();
});

it("says when the message may have been sent", () => {
    const {container, drafts, draft_id, dispose} = render_card();
    drafts.edit(draft_id, {...drafts.get(draft_id)!, is_maybe_sent: true});
    flush();
    expect(container.querySelector(".failed-message-text")!.textContent).toBe(
        "This may have been sent. Check before you send it again.",
    );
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

it("leaves the focus alone once the user has gone on", async () => {
    const answer = Promise.withResolvers<undefined>();
    const {field, send_button, dispose} = render_card({
        message: make_direct_message({id: 1.01, is_local_echo: true, failed_request: true}),
        actions: {
            async send_message() {
                field.blur();
                await answer.promise;
                throw new Error("offline");
            },
        },
    });
    field.focus();
    field.form!.requestSubmit();
    await vi.waitFor(() => {
        expect(document.activeElement).toBe(document.body);
    });
    document.body.dispatchEvent(new KeyboardEvent("keydown", {key: "j", bubbles: true}));
    answer.resolve(undefined);
    await new Promise((resolve) => {
        setTimeout(resolve, 0);
    });
    expect(send_button.isConnected).toBe(true);
    expect(document.activeElement).toBe(document.body);
    dispose();
});

it("goes on in the open message box while the message is sent", async () => {
    const answer = Promise.withResolvers<undefined>();
    const send_message = vi.fn(async () => {
        // The card goes while the message is sent.
        field.closest(".message-row")!.remove();
        await answer.promise;
    });
    const {field, dispose} = render_card({
        message: make_direct_message({id: 1.01, is_local_echo: true, failed_request: true}),
        actions: {send_message},
    });
    const box = document.createElement("textarea");
    box.className = "compose-textarea";
    document.body.append(box);
    field.focus();
    field.form!.requestSubmit();
    expect(document.activeElement).toBe(box);
    await vi.waitFor(() => {
        expect(send_message).toHaveBeenCalledOnce();
    });
    // The user leaves the box before the server answers.
    box.blur();
    answer.resolve(undefined);
    await new Promise((resolve) => {
        setTimeout(resolve, 0);
    });
    expect(document.activeElement).toBe(document.body);
    dispose();
});

it("says why the server refused the message", async () => {
    const send_message = vi
        .fn<AppActions["send_message"]>()
        .mockRejectedValueOnce(
            new ApiError({code: "BAD_REQUEST", msg: "Topics are required.", http_status: 400}),
        )
        .mockRejectedValueOnce(new TypeError("Failed to fetch"));
    const {container, send_button, type, drafts, draft_id, dispose} = render_card({
        message: make_direct_message({id: 1.01, is_local_echo: true, failed_request: true}),
        actions: {send_message},
    });
    const reason = (): string => {
        flush();
        return container.querySelector(".failed-message-text")!.textContent;
    };
    send_button.click();
    await vi.waitFor(() => {
        expect(reason()).toBe("Not sent. Only you can see this. Topics are required.");
    });
    type("");
    expect(reason()).toBe("You have nothing to send!");
    type("Pizza!");

    // The next failure may have another reason.
    drafts.edit(draft_id, {...drafts.get(draft_id)!, failed_to_send: true});
    send_button.click();
    await vi.waitFor(() => {
        expect(send_message).toHaveBeenCalledTimes(2);
    });
    expect(reason()).toBe("Not sent. Only you can see this.");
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

it("lets the user go on writing when the message above it goes", async () => {
    install_fake_layout();
    const narrow: Narrow = {kind: "topic", channel_id: 9, topic: "lunch"};
    const mine = {sender_id: 11, is_local_echo: true};
    const state = make_feed_state(narrow, [
        make_channel_message({...mine, id: 1.01}),
        make_channel_message({...mine, id: 1.02, failed_request: true, draft_id: "a"}),
    ]);
    compose_drafts(state).undelete({
        a: {
            kind: "channel",
            channel_id: 9,
            topic: "lunch",
            content: "Pizza?",
            updated_at: 1000,
            is_sending_saving: false,
            failed_to_send: true,
        },
    });
    const app = render_with_app(() => <MessageFeed narrow={narrow} />, {state});
    const find_field = (): HTMLTextAreaElement => app.container.querySelector("textarea")!;
    await new Promise((resolve) => {
        setTimeout(resolve, 0);
    });
    flush();
    const old_field = find_field();
    old_field.focus();
    old_field.setSelectionRange(2, 4);
    app.update((draft) => {
        draft.narrows["topic:9:lunch"]!.message_ids = [1.02];
    });
    flush();
    expect(find_field()).not.toBe(old_field);
    expect(document.activeElement).toBe(find_field());
    expect(find_field().selectionStart).toBe(2);
    expect(find_field().selectionEnd).toBe(4);
    app.dispose();
});

it("keeps the buttons in view as the field grows or the window shrinks", async () => {
    const {field, type, dispose} = render_card();
    type("Soup?");
    expect(scrolled).not.toHaveBeenCalled();
    field.focus();
    type("Soup?\nPie?");
    expect(scrolled).toHaveBeenCalledTimes(1);
    window.dispatchEvent(new Event("resize"));
    await vi.waitFor(() => {
        expect(scrolled).toHaveBeenCalledTimes(2);
    });
    dispose();
});

it("formats the text with the message box's shortcuts", () => {
    const insert = vi.fn(() => true);
    Object.defineProperty(document, "execCommand", {value: insert, configurable: true});
    const {field, dispose} = render_card();
    field.focus();
    field.select();
    field.dispatchEvent(
        new KeyboardEvent("keydown", {key: "b", ctrlKey: true, bubbles: true, cancelable: true}),
    );
    expect(insert).toHaveBeenCalledWith("insertText", false, "**Pizza?**");
    dispose();
});

it("suggests names, and sends no message that is too long", async () => {
    const send_message = vi.fn(async () => {
        await Promise.resolve();
    });
    const {container, field, type, dispose} = render_card({
        message: make_direct_message({id: 1.01, is_local_echo: true, failed_request: true}),
        actions: {send_message},
    });
    const press = (key: string): void => {
        field.dispatchEvent(new KeyboardEvent("keydown", {key, bubbles: true, cancelable: true}));
        flush();
    };
    const submit = (): void => {
        container.querySelector("form")!.requestSubmit();
    };
    field.focus();
    field.value = "@ham";
    field.setSelectionRange(4, 4);
    type("@ham");
    await vi.waitFor(() => {
        flush();
        expect(container.querySelector(".typeahead-menu")).not.toBeNull();
    });
    press("Enter");
    expect(field.value).toBe("@_**King Hamlet** ");
    type("@ham");
    await vi.waitFor(() => {
        flush();
        expect(container.querySelector(".typeahead-menu")).not.toBeNull();
    });
    press("Escape");
    expect(container.querySelector(".typeahead-menu")).toBeNull();
    expect(document.activeElement).toBe(field);
    type("Much too long to be sent");
    submit();
    expect(send_message).not.toHaveBeenCalled();
    type("Pizza!");
    submit();
    await vi.waitFor(() => {
        expect(send_message).toHaveBeenCalledTimes(1);
    });
    dispose();
});

it("deletes the message", () => {
    const {container, drafts, dispose} = render_card();
    container.querySelector<HTMLButtonElement>(".failed-message-delete")!.click();
    expect(drafts.get_all()).toEqual({});
    dispose();
});
