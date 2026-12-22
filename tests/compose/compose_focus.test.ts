import {afterEach, beforeEach, describe, expect, it} from "vitest";

import {focus_in_empty_compose} from "../../src/compose/compose_focus.ts";
import type {ComposeSnapshot} from "../../src/compose/compose_state.ts";

describe("focus_in_empty_compose", () => {
    let compose: HTMLElement;
    function field(html: string): Element {
        compose.innerHTML = html;
        return compose.firstElementChild!;
    }
    const channel = (
        fields: Partial<{channel_id: number; topic: string; content: string}>,
    ): ComposeSnapshot => ({
        open: true,
        recipient: {kind: "channel", channel_id: fields.channel_id, topic: fields.topic ?? ""},
        content: fields.content ?? "",
    });

    beforeEach(() => {
        compose = document.createElement("section");
        compose.className = "compose";
        document.body.append(compose);
    });
    afterEach(() => {
        document.body.replaceChildren();
    });

    it("is true in the empty message field", () => {
        const textarea = field(`<textarea class="compose-textarea"></textarea>`);
        expect(focus_in_empty_compose(channel({channel_id: 9, topic: "a"}), textarea)).toBe(true);
        expect(focus_in_empty_compose(channel({content: "hi"}), textarea)).toBe(false);
        expect(focus_in_empty_compose({...channel({}), open: false}, textarea)).toBe(false);
    });

    it("needs an empty recipient field", () => {
        const topic = field(`<input class="topic-input">`);
        expect(focus_in_empty_compose(channel({channel_id: 9}), topic)).toBe(true);
        expect(focus_in_empty_compose(channel({channel_id: 9, topic: "a"}), topic)).toBe(false);
        const picker = field(`<button class="channel-picker-button"></button>`);
        expect(focus_in_empty_compose(channel({}), picker)).toBe(true);
        expect(focus_in_empty_compose(channel({channel_id: 9}), picker)).toBe(false);
        const dm_input = field(`<div class="dm-recipient-pills"><input></div>`).firstElementChild;
        const dm = (user_ids: number[]): ComposeSnapshot => ({
            open: true,
            recipient: {kind: "dm", user_ids},
            content: "",
        });
        expect(focus_in_empty_compose(dm([]), dm_input)).toBe(true);
        expect(focus_in_empty_compose(dm([8]), dm_input)).toBe(false);
    });

    it("is false outside the compose box", () => {
        const outside = document.createElement("textarea");
        outside.className = "compose-textarea";
        document.body.append(outside);
        expect(focus_in_empty_compose(channel({}), outside)).toBe(false);
        expect(focus_in_empty_compose(channel({}), null)).toBe(false);
        expect(focus_in_empty_compose(channel({}), field(`<button></button>`))).toBe(false);
    });
});
