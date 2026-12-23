// @vitest-environment jsdom

import {afterEach, beforeEach, describe, expect, it} from "vitest";

import {focus_in_empty_compose, key_leaves_compose} from "../../src/compose/compose_focus.ts";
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
        is_unedited_restored_draft: false,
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
        const dm_input = field(`<div class="dm-recipient-field"><input></div>`).firstElementChild;
        const dm = (user_ids: number[]): ComposeSnapshot => ({
            open: true,
            recipient: {kind: "dm", user_ids},
            content: "",
            is_unedited_restored_draft: false,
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

    describe("key_leaves_compose", () => {
        function textarea(content: string, cursor: number): Element {
            const element = document.createElement("textarea");
            element.className = "compose-textarea";
            element.value = content;
            compose.replaceChildren(element);
            element.setSelectionRange(cursor, cursor);
            return element;
        }

        it("leaves an empty box", () => {
            const focused = textarea("", 0);
            for (const key of ["ArrowDown", "ArrowUp", "PageDown", "PageUp", "Home", "End"]) {
                expect(key_leaves_compose(key, channel({}), focused)).toBe(true);
            }
            expect(key_leaves_compose("ArrowUp", channel({content: "a"}), textarea("a", 0))).toBe(
                false,
            );
        });

        it("goes up from before spaces, but not down past them", () => {
            const snapshot = channel({content: "  "});
            expect(key_leaves_compose("ArrowUp", snapshot, textarea("  ", 0))).toBe(true);
            expect(key_leaves_compose("ArrowUp", snapshot, textarea("  ", 2))).toBe(false);
            expect(key_leaves_compose("ArrowDown", snapshot, textarea("  ", 0))).toBe(false);
        });

        it("leaves an unedited restored draft past its ends", () => {
            const draft = {...channel({content: "draft"}), is_unedited_restored_draft: true};
            expect(key_leaves_compose("ArrowUp", draft, textarea("draft", 0))).toBe(true);
            expect(key_leaves_compose("ArrowUp", draft, textarea("draft", 5))).toBe(false);
            expect(key_leaves_compose("ArrowDown", draft, textarea("draft", 5))).toBe(true);
            expect(key_leaves_compose("ArrowDown", draft, textarea("draft", 0))).toBe(false);
            expect(key_leaves_compose("PageDown", draft, textarea("draft", 5))).toBe(false);
            // The recipient fields have their own arrow keys.
            expect(key_leaves_compose("ArrowUp", draft, field("<input>"))).toBe(false);
        });
    });
});
