import {afterEach, expect, it} from "vitest";

import {ConversationIcon} from "../src/conversation_icon.tsx";
import {TopicLabel} from "../src/topic_label.tsx";

import type {RenderedApp} from "./fixtures/render_with_app.tsx";
import {render_with_app} from "./fixtures/render_with_app.tsx";

let rendered: RenderedApp | undefined;

afterEach(() => {
    rendered?.dispose();
    rendered = undefined;
});

function icon_classes(user_ids: number[]): string[] {
    rendered?.dispose();
    rendered = render_with_app(() => <ConversationIcon user_ids={user_ids} class="icon" />);
    return [...rendered.container.querySelector("svg")!.classList];
}

it("draws one figure for a person, in the same color with and without the current user", () => {
    const alone = icon_classes([8]);
    expect(alone).toContain("zulip-icon-user");
    expect(alone.some((name) => name.startsWith("icon-shade-"))).toBe(true);
    // The current user is 11.
    expect(icon_classes([8, 11])).toEqual(alone);
});

it("draws several figures for a group", () => {
    expect(icon_classes([8, 11, 12])).toContain("zulip-icon-user-list");
});

it("shows a check mark before a resolved topic, and keeps its text", () => {
    rendered = render_with_app(() => <TopicLabel topic="✔ plans" />);
    expect(rendered.container.textContent).toBe("✔ plans");
    expect(rendered.container.querySelector(".topic-label-check-icon")).not.toBeNull();
    rendered.dispose();
    rendered = render_with_app(() => <TopicLabel topic="plans" />);
    expect(rendered.container.textContent).toBe("plans");
    expect(rendered.container.querySelector(".topic-label-check-icon")).toBeNull();
});
