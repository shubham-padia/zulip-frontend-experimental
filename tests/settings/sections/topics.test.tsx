import {afterEach, describe, expect, it} from "vitest";

import {TopicsSection} from "../../../src/settings/sections/topics.tsx";
import {make_app_state} from "../../fixtures/app_state.ts";
import {make_channel_info} from "../../fixtures/example_channel.ts";
import {stub_fetch_routes, success_response} from "../../fixtures/fetch.ts";
import type {RenderedApp} from "../../fixtures/render_with_app.tsx";
import {render_with_app} from "../../fixtures/render_with_app.tsx";
import {
    cell_texts,
    click,
    request_body,
    select_value,
    settle,
    type_into,
} from "../../fixtures/settings_section.ts";

let rendered: RenderedApp | undefined;

afterEach(() => {
    rendered?.dispose();
    rendered = undefined;
});

function render_section(): RenderedApp {
    rendered = render_with_app(() => <TopicsSection />, {
        state: make_app_state({
            settings_data: {
                user_topics: [
                    {
                        stream_id: 9,
                        topic_name: "Lunch",
                        last_updated: 1_600_000_000,
                        visibility_policy: 1,
                    },
                    {
                        stream_id: 10,
                        topic_name: "",
                        last_updated: 1_700_040_000,
                        visibility_policy: 3,
                    },
                    {
                        stream_id: 77,
                        topic_name: "secret",
                        last_updated: 1_650_000_000,
                        visibility_policy: 2,
                    },
                ],
            },
        }),
    });
    return rendered;
}

describe("TopicsSection", () => {
    it("names channels the user is not subscribed to, or that are archived", () => {
        rendered = render_with_app(() => <TopicsSection />, {
            state: make_app_state({
                unsubscribed_channels: {20: make_channel_info({stream_id: 20, name: "Rome"})},
                archived_channels: {21: make_channel_info({stream_id: 21, name: "Old news"})},
                settings_data: {
                    user_topics: [
                        {stream_id: 20, topic_name: "a", last_updated: 2, visibility_policy: 1},
                        {stream_id: 21, topic_name: "b", last_updated: 1, visibility_policy: 1},
                    ],
                },
            }),
        });
        expect(cell_texts(rendered.container, 1)).toEqual(["Rome", "Old news"]);
    });

    it("lists topics, newest first, with their policy", () => {
        const {container} = render_section();
        expect(cell_texts(container, 1)).toEqual(["Verona", "Unknown channel", "Denmark"]);
        expect(cell_texts(container, 2)).toEqual(["general chat", "secret", "Lunch"]);
        expect(container.querySelector(":scope tbody td.settings-empty-topic")!.textContent).toBe(
            "general chat",
        );
        expect(Array.from(container.querySelectorAll("select"), (select) => select.value)).toEqual([
            "3",
            "2",
            "1",
        ]);
        expect(container.querySelector("a[href*=automatically-follow]")!.textContent).toBe(
            "automatically follow",
        );

        click(container.querySelector<HTMLButtonElement>(":scope th button")!);
        expect(cell_texts(container, 1)).toEqual(["Denmark", "Unknown channel", "Verona"]);
        click(container.querySelectorAll<HTMLButtonElement>(":scope th button")[1]!);
        click(container.querySelectorAll<HTMLButtonElement>(":scope th button")[2]!);
        expect(cell_texts(container, 2)).toEqual(["Lunch", "secret", "general chat"]);

        type_into(container.querySelector<HTMLInputElement>(".settings-filter-input")!, "GENERAL");
        expect(cell_texts(container, 2)).toEqual(["general chat"]);
        type_into(container.querySelector<HTMLInputElement>(".settings-filter-input")!, "zzz");
        expect(container.querySelector(".settings-empty-state")!.textContent).toBe(
            "No topics match your current filter.",
        );
    });

    it("saves a new policy, and updates from events", async () => {
        const fetch_mock = stub_fetch_routes({
            "/json/user_topics": () => success_response({}),
        });
        const {container, update} = render_section();
        select_value(container.querySelectorAll("select")[2]!, "0");
        await settle();
        expect(request_body(fetch_mock.mock.calls[0]![1]!)).toEqual({
            stream_id: "9",
            topic: "Lunch",
            visibility_policy: "0",
        });

        const topic = (topic_name: string, last_updated: number): Record<string, unknown> => ({
            stream_id: 9,
            topic_name,
            last_updated,
            visibility_policy: 3,
        });
        // A changed topic keeps its row and place.
        update((draft) => {
            draft.settings_data["user_topics"] = [topic("lunch", 1_800_000_000)];
        });
        expect(cell_texts(container, 2)).toEqual(["general chat", "secret", "Lunch"]);
        expect(Array.from(container.querySelectorAll("select"), (select) => select.value)).toEqual([
            "0",
            "0",
            "3",
        ]);
        // A topic that another tab configured fills the list again.
        update((draft) => {
            draft.settings_data["user_topics"] = [
                topic("lunch", 1_800_000_000),
                topic("dinner", 1_800_000_001),
            ];
        });
        expect(cell_texts(container, 2)).toEqual(["dinner", "lunch"]);
    });

    it("says when no topics are configured", () => {
        rendered = render_with_app(() => <TopicsSection />, {
            state: make_app_state({settings_data: {user_topics: []}}),
        });
        expect(rendered.container.querySelector(".settings-empty-state")!.textContent).toBe(
            "You have not configured any topics yet.",
        );
    });
});
