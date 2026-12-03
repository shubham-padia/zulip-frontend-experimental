import {createSignal, flush} from "solid-js";
import {afterEach, beforeEach, describe, expect, it, vi} from "vitest";

import {ComposeBox} from "../../src/compose/compose_box.tsx";
import {compose_target_narrow} from "../../src/compose/compose_target.ts";
import type {Narrow} from "../../src/narrow_url.ts";
import {narrow_to_hash} from "../../src/narrow_url.ts";
import {make_narrow_url_context} from "../../src/state/narrow_url_context.ts";
import type {AppState} from "../../src/state/types.ts";
import {make_app_state, make_channel} from "../fixtures/app_state.ts";
import {stub_popover_api} from "../fixtures/popover.ts";
import {render_with_app} from "../fixtures/render_with_app.tsx";

const all_direct_messages: Narrow = {
    kind: "filter",
    terms: [{operator: "is", operand: "dm", negated: false}],
};

describe("compose_target_narrow", () => {
    it("goes to the topic", () => {
        const state = make_app_state();
        expect(
            compose_target_narrow({kind: "channel", channel_id: 9, topic: " lunch "}, state),
        ).toEqual({kind: "topic", channel_id: 9, topic: "lunch"});
    });

    it("goes to the empty topic where it is a topic", () => {
        const state = make_app_state();
        expect(compose_target_narrow({kind: "channel", channel_id: 9, topic: ""}, state)).toEqual({
            kind: "topic",
            channel_id: 9,
            topic: "",
        });
    });

    it("goes to the channel without a topic where topics are required", () => {
        const state = make_app_state();
        state.realm.realm_topics_policy = "disable_empty_topic";
        expect(compose_target_narrow({kind: "channel", channel_id: 9, topic: ""}, state)).toEqual({
            kind: "channel",
            channel_id: 9,
        });
    });

    it("goes to the empty topic of a channel that has only that topic", () => {
        const state = make_app_state();
        state.channels[9] = make_channel({
            stream_id: 9,
            name: "Denmark",
            topics_policy: "empty_topic_only",
        });
        expect(
            compose_target_narrow({kind: "channel", channel_id: 9, topic: "lunch"}, state),
        ).toEqual({kind: "topic", channel_id: 9, topic: ""});
    });

    it("goes nowhere before the user picks a channel", () => {
        const state = make_app_state();
        expect(
            compose_target_narrow({kind: "channel", channel_id: undefined, topic: ""}, state),
        ).toBeUndefined();
    });

    it("goes to the direct message conversation", () => {
        const state = make_app_state();
        expect(compose_target_narrow({kind: "dm", user_ids: [12, 8]}, state)).toEqual({
            kind: "dm",
            user_ids: [8, 12],
        });
        expect(compose_target_narrow({kind: "dm", user_ids: [11, 8]}, state)).toEqual({
            kind: "dm",
            user_ids: [8],
        });
        expect(compose_target_narrow({kind: "dm", user_ids: [11]}, state)).toEqual({
            kind: "dm",
            user_ids: [11],
        });
    });

    it("goes to all direct messages without valid recipients", () => {
        const state = make_app_state();
        expect(compose_target_narrow({kind: "dm", user_ids: []}, state)).toEqual(
            all_direct_messages,
        );
        expect(compose_target_narrow({kind: "dm", user_ids: [8, 99]}, state)).toEqual(
            all_direct_messages,
        );
    });
});

describe("Ctrl+.", () => {
    let cleanup: (() => void) | undefined;

    beforeEach(() => {
        Element.prototype.scrollIntoView = vi.fn();
        stub_popover_api();
    });

    afterEach(() => {
        cleanup?.();
        cleanup = undefined;
        document.body.replaceChildren();
        localStorage.clear();
        window.location.hash = "";
    });

    function mount(
        narrow: Narrow,
        state: AppState,
    ): {container: HTMLElement; set_narrow: (narrow: Narrow) => void} {
        const [current_narrow, set_current_narrow] = createSignal<Narrow>(narrow);
        const app = render_with_app(() => <ComposeBox narrow={current_narrow()} />, {state});
        cleanup = app.dispose;
        return {
            container: app.container,
            set_narrow(next) {
                set_current_narrow(next);
                flush();
            },
        };
    }

    function press(target: EventTarget, key: string, modifiers: KeyboardEventInit = {}): boolean {
        const event = new KeyboardEvent("keydown", {
            key,
            bubbles: true,
            cancelable: true,
            ...modifiers,
        });
        target.dispatchEvent(event);
        flush();
        return event.defaultPrevented;
    }

    function textarea(container: HTMLElement): HTMLTextAreaElement {
        return container.querySelector<HTMLTextAreaElement>(".compose-textarea")!;
    }

    it("goes to the box's conversation and keeps the box open", () => {
        const state = make_app_state();
        state.realm.realm_topics_policy = "disable_empty_topic";
        const {container, set_narrow} = mount(
            {kind: "topic", channel_id: 9, topic: "lunch"},
            state,
        );
        // c starts a new topic in the channel.
        press(document.body, "c");
        expect(container.querySelector(".compose-open")).not.toBe(null);

        expect(press(document.activeElement!, ".", {ctrlKey: true})).toBe(true);
        expect(window.location.hash).toBe(
            narrow_to_hash({kind: "channel", channel_id: 9}, make_narrow_url_context(state)),
        );
        // The channel narrow would otherwise close the empty box.
        set_narrow({kind: "channel", channel_id: 9});
        expect(container.querySelector(".compose-open")).not.toBe(null);
        expect(document.activeElement).toBe(textarea(container));
    });

    it("focuses the message when the narrow is the box's conversation", () => {
        const state = make_app_state();
        const everyone = {direct_members: [8, 11, 12], direct_subgroups: []};
        state.realm.realm_direct_message_permission_group = everyone;
        state.realm.realm_direct_message_initiator_group = everyone;
        const {container} = mount({kind: "dm", user_ids: [8, 12]}, state);
        expect(textarea(container).disabled).toBe(false);
        expect(container.querySelector(".compose-open")).not.toBe(null);
        textarea(container).blur();
        window.location.hash = "#unchanged";
        expect(press(document.body, ".", {ctrlKey: true})).toBe(true);
        expect(window.location.hash).toBe("#unchanged");
        expect(document.activeElement).toBe(textarea(container));
    });

    it("leaves the key alone while the box is closed", () => {
        const state = make_app_state();
        mount({kind: "topic", channel_id: 9, topic: "lunch"}, state);
        expect(press(document.body, ".", {ctrlKey: true})).toBe(false);
        expect(window.location.hash).toBe("");
    });
});
