// @vitest-environment jsdom

import {afterEach, describe, expect, it, vi} from "vitest";
import * as z from "zod/mini";

import {load_saved, save} from "../../src/storage/local_storage.ts";
import {
    toggled_visibility_policy,
    topic_passes_filter,
    topics_filter_description,
    topics_filter_name,
    topics_filters,
} from "../../src/views/views_util.ts";
import {make_app_state} from "../fixtures/app_state.ts";
import {make_channel} from "../fixtures/example_channel.ts";
import {make_user_topics} from "../fixtures/example_user_topic.ts";

afterEach(() => {
    localStorage.clear();
    vi.restoreAllMocks();
});

const state = make_app_state({
    channels: {
        9: make_channel({stream_id: 9, name: "Denmark"}),
        10: make_channel({stream_id: 10, name: "Verona", is_muted: true}),
    },
    user_topics: make_user_topics({
        9: {muted: "muted", followed: "followed", unmuted: "unmuted"},
        10: {followed: "followed", unmuted: "unmuted", muted: "muted"},
    }),
});

describe("topics filters", () => {
    it("names each filter as the web app does", () => {
        expect(topics_filters.map((filter) => topics_filter_name(filter))).toEqual([
            "Followed topics",
            "Standard view",
            "All topics",
        ]);
        expect(topics_filters.map((filter) => topics_filter_description(filter))).toEqual([
            "Only topics you follow",
            "All unmuted topics",
            "Includes muted channels and topics",
        ]);
        expect(topics_filter_description("all_topics", true)).toBe("Includes muted topics");
    });

    it("shows followed topics only", () => {
        expect(topic_passes_filter(state, "followed_topics", 9, "Followed")).toBe(true);
        expect(topic_passes_filter(state, "followed_topics", 9, "unmuted")).toBe(false);
        expect(topic_passes_filter(state, "followed_topics", 9, "other")).toBe(false);
    });

    it("leaves muted topics and muted channels out of the standard view", () => {
        expect(topic_passes_filter(state, "unmuted_topics", 9, "other")).toBe(true);
        expect(topic_passes_filter(state, "unmuted_topics", 9, "muted")).toBe(false);
        expect(topic_passes_filter(state, "unmuted_topics", 10, "other")).toBe(false);
        expect(topic_passes_filter(state, "unmuted_topics", 10, "unmuted")).toBe(true);
        expect(topic_passes_filter(state, "unmuted_topics", 10, "followed")).toBe(true);
        // A muted channel stays muted when it is archived.
        const archived = make_app_state({
            channels: {},
            archived_channels: {...state.channels},
            user_topics: state.user_topics,
        });
        expect(topic_passes_filter(archived, "unmuted_topics", 9, "other")).toBe(true);
        expect(topic_passes_filter(archived, "unmuted_topics", 10, "other")).toBe(false);
        expect(topic_passes_filter(archived, "unmuted_topics", 10, "unmuted")).toBe(true);
    });

    it("shows everything in all topics", () => {
        expect(topic_passes_filter(state, "all_topics", 9, "muted")).toBe(true);
        expect(topic_passes_filter(state, "all_topics", 10, "other")).toBe(true);
    });
});

describe("toggled_visibility_policy", () => {
    it("mutes a topic, or resets a muted one", () => {
        expect(toggled_visibility_policy(state, 9, "other")).toBe("muted");
        expect(toggled_visibility_policy(state, 9, "followed")).toBe("muted");
        expect(toggled_visibility_policy(state, 9, "muted")).toBeUndefined();
    });

    it("unmutes a topic in a muted channel, or resets it", () => {
        expect(toggled_visibility_policy(state, 10, "other")).toBe("unmuted");
        expect(toggled_visibility_policy(state, 10, "muted")).toBe("unmuted");
        expect(toggled_visibility_policy(state, 10, "unmuted")).toBeUndefined();
        expect(toggled_visibility_policy(state, 10, "followed")).toBeUndefined();
    });
});

describe("load_saved and save", () => {
    const schema = z.array(z.string());

    it("round-trips a value", () => {
        expect(load_saved("key", schema)).toBeUndefined();
        save("key", ["a"]);
        expect(load_saved("key", schema)).toEqual(["a"]);
    });

    it("ignores values that do not parse or do not match", () => {
        localStorage.setItem("key", "{");
        expect(load_saved("key", schema)).toBeUndefined();
        localStorage.setItem("key", "[1]");
        expect(load_saved("key", schema)).toBeUndefined();
    });

    it("survives blocked storage", () => {
        vi.spyOn(Storage.prototype, "getItem").mockImplementation(() => {
            throw new Error("blocked");
        });
        vi.spyOn(Storage.prototype, "setItem").mockImplementation(() => {
            throw new Error("blocked");
        });
        expect(() => {
            save("key", ["a"]);
        }).not.toThrow();
        expect(load_saved("key", schema)).toBeUndefined();
    });
});
