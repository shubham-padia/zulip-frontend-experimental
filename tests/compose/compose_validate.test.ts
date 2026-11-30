import {describe, expect, it} from "vitest";

import {
    content_to_send,
    topic_to_send,
    validate_compose,
} from "../../src/compose/compose_validate.ts";
import type {Realm} from "../../src/state/types.ts";
import {make_app_state} from "../fixtures/app_state.ts";

function realm(fields: Partial<Realm> = {}): Realm {
    return {...make_app_state().realm, ...fields};
}

describe("content_to_send", () => {
    it("drops trailing whitespace and leading blank lines", () => {
        expect(content_to_send("\n\r\n  indented\nline  \n\n")).toBe("  indented\nline");
    });
});

describe("topic_to_send", () => {
    it("trims the topic", () => {
        expect(topic_to_send("  lunch ")).toBe("lunch");
    });
});

describe("validate_compose", () => {
    it("accepts a channel message", () => {
        expect(
            validate_compose({kind: "channel", topic: "lunch", content: "Hi", realm: realm()}),
        ).toBeUndefined();
    });

    it("accepts the empty topic when the organization allows it", () => {
        expect(
            validate_compose({kind: "channel", topic: " ", content: "Hi", realm: realm()}),
        ).toBeUndefined();
    });

    it("requires a topic when the organization disables the empty topic", () => {
        const strict = realm({realm_topics_policy: "disable_empty_topic"});
        for (const topic of ["", "  ", "(no topic)"]) {
            expect(
                validate_compose({kind: "channel", topic, content: "Hi", realm: strict}),
            ).toEqual({field: "topic", message: "Topics are required in this organization."});
        }
        expect(
            validate_compose({kind: "channel", topic: "lunch", content: "Hi", realm: strict}),
        ).toBeUndefined();
    });

    it("checks the topic before the content", () => {
        const strict = realm({realm_topics_policy: "disable_empty_topic"});
        expect(
            validate_compose({kind: "channel", topic: "", content: "", realm: strict})?.field,
        ).toBe("topic");
    });

    it("rejects a topic longer than the server allows, in code points", () => {
        const short = realm({max_topic_length: 3});
        expect(
            validate_compose({kind: "channel", topic: " 🙂🙂🙂 ", content: "Hi", realm: short}),
        ).toBeUndefined();
        expect(
            validate_compose({kind: "channel", topic: "abcd", content: "Hi", realm: short}),
        ).toEqual({
            field: "topic",
            message: "Topic length shouldn't be greater than 3 characters.",
        });
    });

    it("ignores the topic of a direct message", () => {
        const strict = realm({realm_topics_policy: "disable_empty_topic", max_topic_length: 1});
        expect(
            validate_compose({kind: "dm", topic: "", content: "Hi", realm: strict}),
        ).toBeUndefined();
        expect(
            validate_compose({kind: "dm", topic: "long", content: "Hi", realm: strict}),
        ).toBeUndefined();
    });

    it("rejects an empty message", () => {
        for (const content of ["", " \n\t "]) {
            expect(validate_compose({kind: "dm", topic: "", content, realm: realm()})).toEqual({
                field: "content",
                message: "Compose a message.",
            });
        }
    });

    it("rejects a message longer than the server allows, in code points", () => {
        const short = realm({max_message_length: 3});
        expect(
            validate_compose({kind: "dm", topic: "", content: "🙂🙂🙂\n\n", realm: short}),
        ).toBeUndefined();
        expect(validate_compose({kind: "dm", topic: "", content: "abcd", realm: short})).toEqual({
            field: "content",
            message: "Message length shouldn't be greater than 3 characters.",
        });
    });
});
