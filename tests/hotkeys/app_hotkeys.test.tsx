import {flush} from "solid-js";
import {afterEach, beforeEach, describe, expect, it, vi} from "vitest";

import {compose_controller} from "../../src/compose/compose_state.ts";
import {info_overlay} from "../../src/help/info_overlay_state.ts";
import {
    AppHotkeys,
    message_narrow,
    toggle_conversation_narrow,
} from "../../src/hotkeys/app_hotkeys.tsx";
import {
    SHOWN_NOTICES_STORAGE_KEY,
    clear_deprecation_notices_for_testing,
} from "../../src/hotkeys/deprecation_notice.tsx";
import {login_prompt} from "../../src/login/login_prompt.ts";
import {feed_selection} from "../../src/message_feed/message_selection.ts";
import type {Narrow} from "../../src/narrow_url.ts";
import type {AppState} from "../../src/state/types.ts";
import {add_unread} from "../../src/state/unread.ts";
import type {ViewKind} from "../../src/views/view_title.tsx";
import {make_app_state} from "../fixtures/app_state.ts";
import {stub_dialog_api} from "../fixtures/dialog.ts";
import {make_channel_message, make_direct_message} from "../fixtures/example_message.ts";
import type {RenderedApp} from "../fixtures/render_with_app.tsx";
import {render_with_app} from "../fixtures/render_with_app.tsx";

let rendered: RenderedApp | undefined;

beforeEach(() => {
    stub_dialog_api();
});

afterEach(() => {
    rendered?.dispose();
    rendered = undefined;
    window.location.hash = "";
    vi.useRealTimers();
    clear_deprecation_notices_for_testing();
    localStorage.removeItem(SHOWN_NOTICES_STORAGE_KEY);
});

function render(
    narrow: Narrow | undefined,
    state: AppState = make_app_state(),
    view?: ViewKind,
): RenderedApp {
    rendered = render_with_app(() => <AppHotkeys narrow={narrow} view={view} />, {state});
    return rendered;
}

function press(
    key: string,
    init: KeyboardEventInit = {},
    target: Element = document.body,
): KeyboardEvent {
    const event = new KeyboardEvent("keydown", {key, bubbles: true, cancelable: true, ...init});
    target.dispatchEvent(event);
    flush();
    return event;
}

function feedback(): string | undefined {
    return document.querySelector(".hotkey-feedback")?.textContent ?? undefined;
}

describe("message_narrow and toggle_conversation_narrow", () => {
    const channel_message = make_channel_message({id: 1, stream_id: 10, topic: "plays"});
    const group_message = make_direct_message({id: 2, recipient_ids: [8, 11, 12]});
    const self_message = make_direct_message({id: 3, recipient_ids: [11]});

    it("narrows to a message's conversation or channel", () => {
        expect(message_narrow(channel_message, "conversation", 11)).toEqual({
            kind: "topic",
            channel_id: 10,
            topic: "plays",
        });
        expect(message_narrow(channel_message, "channel", 11)).toEqual({
            kind: "channel",
            channel_id: 10,
        });
        expect(message_narrow(group_message, "channel", 11)).toEqual({
            kind: "dm",
            user_ids: [8, 12],
        });
        expect(message_narrow(self_message, "conversation", 11)).toEqual({
            kind: "dm",
            user_ids: [11],
        });
    });

    it("goes from a topic to its channel, and from elsewhere to the conversation", () => {
        const topic: Narrow = {kind: "topic", channel_id: 10, topic: "plays"};
        expect(toggle_conversation_narrow(topic, channel_message, 11)).toEqual({
            kind: "channel",
            channel_id: 10,
        });
        expect(toggle_conversation_narrow({kind: "dm", user_ids: [8]}, group_message, 11)).toBe(
            undefined,
        );
        expect(toggle_conversation_narrow({kind: "combined_feed"}, group_message, 11)).toEqual({
            kind: "dm",
            user_ids: [8, 12],
        });
        expect(toggle_conversation_narrow(undefined, channel_message, 11)).toEqual({
            kind: "topic",
            channel_id: 10,
            topic: "plays",
        });
    });
});

describe("AppHotkeys", () => {
    it("goes to the next unread topic with n", () => {
        const state = make_app_state();
        state.topics = {9: [{topic: "lunch", max_message_id: 5}]};
        add_unread(state, 5, {stream_id: 9, topic: "lunch"});
        render({kind: "combined_feed"}, state);
        expect(press("n").defaultPrevented).toBe(true);
        expect(window.location.hash).toBe("#narrow/channel/9-Denmark/topic/lunch");
    });

    it("says when there is no unread topic or direct message left", () => {
        vi.useFakeTimers();
        render({kind: "combined_feed"});
        press("n");
        expect(feedback()).toBe("You're done!You have no more unread topics.");
        press("N", {shiftKey: true});
        expect(feedback()).toBe("You're done!You have no unread messages in followed topics.");
        press("p");
        expect(feedback()).toBe("You're done!You have no more unread direct messages.");
        vi.advanceTimersByTime(4000);
        flush();
        expect(feedback()).toBeUndefined();
        expect(window.location.hash).toBe("");
    });

    it("tells a spectator that nothing is unread, as they have no unread messages", () => {
        render({kind: "combined_feed"}, make_app_state({is_spectator: true}));
        press("n");
        expect(feedback()).toBe("You're done!You have no more unread topics.");
        press("p");
        expect(feedback()).toBe("You're done!You have no more unread direct messages.");
        expect(login_prompt()).toBeUndefined();
    });

    it("goes to the next unread direct message with p, closing the compose box", () => {
        const state = make_app_state();
        state.recent_dm_conversations = {"8": 7};
        add_unread(state, 7, {conversation: "8"});
        const app = render({kind: "combined_feed"}, state);
        const compose = compose_controller(app.state);
        compose.start({message_type: "channel", trigger: "reply_button"}, {kind: "combined_feed"});
        press("p");
        expect(window.location.hash).toBe("#narrow/dm/8-King-Hamlet");
        // The compose box stays closed for the new narrow.
        expect(compose.on_narrow({kind: "dm", user_ids: [8]})).toBeUndefined();
        expect(compose.is_open()).toBe(false);
    });

    it("narrows to the selected message's conversation with s", () => {
        const state = make_app_state();
        state.messages[4] = make_channel_message({id: 4, stream_id: 10, topic: "plays"});
        const app = render({kind: "combined_feed"}, state);
        expect(press("s").defaultPrevented).toBe(false);
        feed_selection(app.state).set_selected_id(4);
        press("s");
        expect(window.location.hash).toBe("#narrow/channel/10-Verona/topic/plays");
    });

    it("says which keys replaced Shift+C and Shift+S, once each", () => {
        const state = make_app_state();
        state.messages[4] = make_channel_message({id: 4, stream_id: 10, topic: "plays"});
        const app = render({kind: "combined_feed"}, state);
        const notice = (): string | null | undefined =>
            document.querySelector(".deprecation-notice-dialog .dialog-body")?.textContent;
        const got_it = (): void => {
            document
                .querySelector<HTMLButtonElement>(".deprecation-notice-dialog .dialog-submit")!
                .click();
            flush();
        };
        expect(press("C", {shiftKey: true}).defaultPrevented).toBe(true);
        expect(notice()).toBe(
            'We\'ve replaced the "Shift + C" hotkey with "X" to make this common shortcut easier to trigger.',
        );
        got_it();
        expect(notice()).toBeUndefined();
        press("C", {shiftKey: true});
        expect(notice()).toBeUndefined();
        // Shift+S needs a selected message.
        expect(press("S", {shiftKey: true}).defaultPrevented).toBe(false);
        feed_selection(app.state).set_selected_id(4);
        press("S", {shiftKey: true});
        expect(notice()).toContain('"Shift + S" hotkey with "S"');
        got_it();
        expect(JSON.parse(localStorage.getItem(SHOWN_NOTICES_STORAGE_KEY)!)).toEqual([
            "Shift + C",
            "Shift + S",
        ]);
    });

    it("goes to the list of topics of the current channel with y", () => {
        const state = make_app_state();
        state.messages[4] = make_channel_message({id: 4, stream_id: 10, topic: "plays"});
        state.messages[5] = make_direct_message({id: 5, recipient_ids: [8, 11]});
        expect(render(undefined, state) && press("y").defaultPrevented).toBe(false);
        rendered?.dispose();
        const app = render({kind: "topic", channel_id: 9, topic: "lunch"}, state);
        press("y");
        expect(window.location.hash).toBe("#topics/channel/9-Denmark");
        feed_selection(app.state).set_selected_id(4);
        press("y");
        expect(window.location.hash).toBe("#topics/channel/10-Verona");
        feed_selection(app.state).set_selected_id(5);
        expect(press("y").defaultPrevented).toBe(false);
        rendered?.dispose();
        render({kind: "combined_feed"}, state);
        expect(press("y").defaultPrevented).toBe(false);
    });

    it("goes to the direct message feed with Shift+P", () => {
        render({kind: "channel", channel_id: 9});
        press("P", {shiftKey: true, code: "KeyP"});
        expect(window.location.hash).toBe("#narrow/is/dm");
    });

    it("zooms to the selected message in its conversation with z", () => {
        const state = make_app_state();
        state.messages[4] = make_channel_message({id: 4, stream_id: 10, topic: "plays"});
        state.messages[5] = make_channel_message({id: 5, is_local_echo: true});
        const app = render({kind: "channel", channel_id: 10}, state);
        expect(press("z").defaultPrevented).toBe(false);
        feed_selection(app.state).set_selected_id(5);
        expect(press("z").defaultPrevented).toBe(false);
        feed_selection(app.state).set_selected_id(4);
        press("z");
        expect(window.location.hash).toBe("#narrow/channel/10-Verona/topic/plays/near/4");
    });

    it("goes to the combined feed with a", () => {
        render({kind: "channel", channel_id: 9});
        press("a");
        expect(window.location.hash).toBe("#feed");
    });

    it("opens the drafts with d", () => {
        render({kind: "channel", channel_id: 9});
        press("d");
        expect(window.location.hash).toBe("#drafts");
    });

    it("goes to the views with t, Shift+I, *, Shift+P and Ctrl+@", () => {
        render({kind: "channel", channel_id: 9});
        press("t");
        expect(window.location.hash).toBe("#recent");
        press("I", {shiftKey: true});
        expect(window.location.hash).toBe("#inbox");
        press("*", {shiftKey: true});
        expect(window.location.hash).toBe("#narrow/is/starred");
        press("P", {shiftKey: true});
        expect(window.location.hash).toBe("#narrow/is/dm");
        // Ctrl+@ works while typing, unlike the letters.
        const input = document.createElement("input");
        document.body.append(input);
        input.focus();
        expect(press("t", {}, input).defaultPrevented).toBe(false);
        expect(press("@", {ctrlKey: true, shiftKey: true}, input).defaultPrevented).toBe(true);
        expect(window.location.hash).toBe("#narrow/is/mentioned");
        input.remove();
    });

    it("goes to the previous and next channel with Shift+A and Shift+D", () => {
        render({kind: "topic", channel_id: 9, topic: "lunch"});
        expect(press("D", {shiftKey: true}).defaultPrevented).toBe(true);
        expect(window.location.hash).toBe("#narrow/channel/10-Verona");
        rendered?.dispose();
        render({kind: "channel", channel_id: 9});
        press("A", {shiftKey: true});
        expect(window.location.hash).toBe("#narrow/channel/10-Verona");
        rendered?.dispose();
        window.location.hash = "";
        // Outside a channel, they do nothing.
        render({kind: "combined_feed"});
        expect(press("D", {shiftKey: true}).defaultPrevented).toBe(true);
        expect(window.location.hash).toBe("");
    });

    it("goes to the inbox's search with Shift+I in the inbox", () => {
        render(undefined, make_app_state(), "inbox");
        const main = document.createElement("main");
        main.className = "app-main-column";
        const search = document.createElement("input");
        search.className = "filter-field-input";
        main.append(search);
        document.body.append(main);
        press("I", {shiftKey: true});
        expect(document.activeElement).toBe(search);
        expect(window.location.hash).toBe("");
        main.remove();
    });

    it("goes to Recent's search with t in Recent", () => {
        render(undefined, make_app_state(), "recent");
        const main = document.createElement("main");
        main.className = "app-main-column";
        const search = document.createElement("input");
        search.className = "filter-field-input";
        main.append(search);
        document.body.append(main);
        press("t");
        expect(document.activeElement).toBe(search);
        expect(window.location.hash).toBe("");
        main.remove();
    });

    it("leaves a text field on Esc, and then goes home", () => {
        render({kind: "channel", channel_id: 9});
        const input = document.createElement("input");
        document.body.append(input);
        input.focus();
        expect(press("Escape", {}, input).defaultPrevented).toBe(true);
        expect(document.activeElement).not.toBe(input);
        expect(window.location.hash).toBe("");
        // The user's home view is Inbox.
        press("Escape");
        expect(window.location.hash).toBe("#inbox");
        input.remove();
    });

    it("goes to the user's home view, whichever it is", () => {
        const state = make_app_state();
        state.user_settings.web_home_view = "recent_topics";
        render({kind: "combined_feed"}, state);
        press("Escape");
        expect(window.location.hash).toBe("#recent");
        rendered?.dispose();
        window.location.hash = "";
        state.user_settings.web_home_view = "all_messages";
        render({kind: "channel", channel_id: 9}, state);
        press("Escape");
        expect(window.location.hash).toBe("#feed");
    });

    it("leaves Esc alone in the home view, or when the setting is off", () => {
        expect(
            render(undefined, make_app_state(), "inbox") && press("Escape").defaultPrevented,
        ).toBe(false);
        rendered?.dispose();
        const feed_home = make_app_state();
        feed_home.user_settings.web_home_view = "all_messages";
        expect(render({kind: "combined_feed"}, feed_home) && press("Escape").defaultPrevented).toBe(
            false,
        );
        rendered?.dispose();
        const state = make_app_state();
        state.user_settings.web_escape_navigates_to_home_view = false;
        render({kind: "channel", channel_id: 9}, state);
        expect(press("Escape").defaultPrevented).toBe(false);
        expect(window.location.hash).toBe("");
        // Ctrl+[ goes home even then, as in Zulip.
        expect(press("[", {ctrlKey: true, code: "BracketLeft"}).defaultPrevented).toBe(true);
        expect(window.location.hash).toBe("#inbox");
    });

    it("opens the keyboard shortcuts with ?", () => {
        const {state} = render({kind: "combined_feed"});
        const {tab} = info_overlay(state);
        expect(tab()).toBeUndefined();
        press("?", {shiftKey: true});
        expect(tab()).toBe("keyboard-shortcuts");
    });
});
