import {afterEach, describe, expect, it} from "vitest";

import {NarrowTitle, narrow_document_title} from "../../src/layout/narrow_title.tsx";
import type {Narrow} from "../../src/narrow_url.ts";
import {make_app_state, make_channel, make_channel_info} from "../fixtures/app_state.ts";
import type {RenderedApp} from "../fixtures/render_with_app.tsx";
import {render_with_app} from "../fixtures/render_with_app.tsx";

let rendered: RenderedApp | undefined;

afterEach(() => {
    rendered?.dispose();
    rendered = undefined;
});

function render_title(narrow: Narrow): RenderedApp {
    rendered = render_with_app(() => <NarrowTitle narrow={narrow} />);
    return rendered;
}

function text(container: HTMLElement, selector: string): string | null | undefined {
    return container.querySelector(selector)?.textContent;
}

describe("NarrowTitle", () => {
    it("names the combined feed, with its description", () => {
        const {container} = render_title({kind: "combined_feed"});
        expect(text(container, ".narrow-title-name")).toBe("Combined feed");
        expect(text(container, ".narrow-title-description")).toBe(
            "All your messages except those in muted channels and topics.",
        );
    });

    it.each<[Narrow, string, string]>([
        [{kind: "mentions"}, "Mentions", "Messages where you are mentioned."],
        [
            {kind: "starred"},
            "Starred messages",
            "Important messages, tasks, and other useful references.",
        ],
        [{kind: "my_reactions"}, "Reactions", "Emoji reactions to your messages."],
    ])("names the %o view, with its description", (narrow, name, description) => {
        const {container} = render_title(narrow);
        expect(text(container, ".narrow-title-name")).toBe(name);
        expect(text(container, ".narrow-title-description")).toBe(description);
    });

    it("links each view's page in the help center", () => {
        const {container} = render_title({kind: "mentions"});
        const link = container.querySelector<HTMLAnchorElement>(".narrow-title-help-link")!;
        expect(new URL(link.href).pathname).toBe("/help/view-your-mentions");
    });

    it("describes followed topics, and other filters by their name alone", () => {
        const followed = render_title({
            kind: "filter",
            terms: [{operator: "is", operand: "followed", negated: false}],
        });
        expect(text(followed.container, ".narrow-title-name")).toBe("Followed topics");
        expect(text(followed.container, ".narrow-title-description")).toBe(
            "Messages in topics you follow.",
        );
        followed.dispose();
        const resolved = render_title({
            kind: "filter",
            terms: [{operator: "is", operand: "resolved", negated: false}],
        });
        expect(text(resolved.container, ".narrow-title-name")).toBe("Resolved topics");
        expect(resolved.container.querySelector(".narrow-title-description")).toBeNull();
    });

    it("tells a spectator that the combined feed has every message", () => {
        rendered = render_with_app(() => <NarrowTitle narrow={{kind: "combined_feed"}} />, {
            state: make_app_state({is_spectator: true}),
        });
        expect(text(rendered.container, ".narrow-title-description")).toBe("All your messages.");
    });

    it("shows a channel's rendered description on one line", () => {
        const {container, update} = render_title({kind: "channel", channel_id: 9});
        update((draft) => {
            draft.channels[9]!.description = "Something is **rotten**";
            draft.channels[9]!.rendered_description =
                '<p>Something is <strong>rotten</strong>, see <a href="https://example.com/">this</a></p>\n<p>and <a href="#narrow/channel/10-Verona">#Verona</a></p>';
        });
        const description = container.querySelector(".narrow-title-description")!;
        expect(description.tagName).toBe("P");
        expect(description.querySelector("p")).toBeNull();
        expect(description.textContent).toBe("Something is rotten, see this\n and #Verona");
        const [external, internal] = description.querySelectorAll("a");
        expect(external!.getAttribute("target")).toBe("_blank");
        expect(external!.getAttribute("rel")).toBe("noopener noreferrer");
        expect(internal!.getAttribute("target")).toBeNull();

        update((draft) => {
            draft.channels[9]!.rendered_description = "<p>Fresh</p>";
        });
        expect(text(container, ".narrow-title-description")).toBe("Fresh");
    });

    it("shows the channel's description in a topic too", () => {
        const {container, update} = render_title({kind: "topic", channel_id: 9, topic: "lunch"});
        update((draft) => {
            draft.channels[9]!.rendered_description = "<p>Danish things</p>";
        });
        expect(text(container, ".narrow-title-description")).toBe("Danish things");
    });

    it("shows current names and colors in the description", () => {
        const {container, update} = render_title({kind: "channel", channel_id: 9});
        update((draft) => {
            draft.channels[9]!.rendered_description =
                '<p>Ask <span class="user-mention" data-user-id="8">@Hamlet</span> in <a class="stream" data-stream-id="10" href="#narrow/channel/10-Verona">#Verona</a></p>';
        });
        expect(text(container, ".narrow-title-description")).toBe("Ask @King Hamlet in #Verona");
        expect(
            container
                .querySelector<HTMLElement>("a.stream")!
                .style.getPropertyValue("--color-channel-link"),
        ).toBe("#dc5e55");
    });

    it("names a channel with an icon in its color, without its Markdown description", () => {
        const {container, update} = render_title({kind: "channel", channel_id: 9});
        update((draft) => {
            draft.channels[9]!.description = "Something is **rotten**";
        });
        const name = container.querySelector<HTMLElement>(".narrow-title-name")!;
        expect(name.textContent).toBe("Denmark");
        expect(container.querySelector<HTMLElement>(".narrow-title-icon")!.style.color).not.toBe(
            "",
        );
        expect(container.querySelector(".narrow-title-description")).toBeNull();
    });

    it("offers administrators to add a missing description", () => {
        const {container, update} = render_title({kind: "channel", channel_id: 9});
        update((draft) => {
            draft.channels[9]!.rendered_description = "";
            draft.users[draft.current_user_id]!.role = 400;
        });
        expect(container.querySelector(".narrow-title-description")).toBeNull();
        update((draft) => {
            draft.users[draft.current_user_id]!.role = 200;
        });
        const link = container.querySelector(".narrow-title-description")!.querySelector("a")!;
        expect(link.textContent).toBe("Add a description");
        expect(link.getAttribute("href")).toBe("#channels/9/Denmark/general");
    });

    it("shows a lock for a private channel", () => {
        const {container, update} = render_title({kind: "channel", channel_id: 9});
        const public_icon = container.querySelector(".narrow-title-icon")!.innerHTML;
        update((draft) => {
            draft.channels[9]!.invite_only = true;
        });
        expect(container.querySelector(".narrow-title-icon")!.innerHTML).not.toBe(public_icon);
    });

    it("follows a renamed channel", () => {
        const {container, update} = render_title({kind: "channel", channel_id: 9});
        update((draft) => {
            draft.channels[9]!.name = "Elsinore";
        });
        expect(text(container, ".narrow-title-name")).toBe("Elsinore");
    });

    it("names the channel and topic of a topic", () => {
        const {container} = render_title({kind: "topic", channel_id: 9, topic: "lunch"});
        expect(text(container, ".narrow-title-channel-name")).toBe("Denmark");
        expect(text(container, ".narrow-title-topic")).toBe("lunch");
        expect(container.querySelector(".narrow-title-description")).toBeNull();
    });

    it("shows a topic's name only without a header above messages to name it", () => {
        const {container, update} = render_title({kind: "topic", channel_id: 9, topic: "Lunch"});
        const is_shown = (): boolean =>
            !container.querySelector(".narrow-title-topic")!.classList.contains("visually-hidden");
        const set_feed = (loading: boolean, message_ids: number[]): void => {
            update((draft) => {
                draft.narrows["topic:9:lunch"] = {
                    message_ids,
                    found_oldest: !loading,
                    found_newest: !loading,
                    loading,
                    failed: false,
                };
            });
        };
        expect(is_shown()).toBe(false);
        set_feed(true, []);
        expect(is_shown()).toBe(false);
        set_feed(false, []);
        expect(is_shown()).toBe(true);
        expect(container.querySelector(".narrow-title-separator")).not.toBeNull();
        set_feed(false, [100]);
        expect(is_shown()).toBe(false);
        expect(container.querySelector(".narrow-title-separator")).toBeNull();
    });

    it("shows the empty topic by the organization's name for it", () => {
        const {container, update} = render_title({kind: "topic", channel_id: 9, topic: ""});
        expect(text(container, ".narrow-title-empty-topic")).toBe("general chat");
        update((draft) => {
            draft.realm.realm_empty_topic_display_name = "misc";
        });
        expect(text(container, ".narrow-title-empty-topic")).toBe("misc");
    });

    it("names a channel the user is not subscribed to", () => {
        const {container, update} = render_title({kind: "channel", channel_id: 20});
        update((draft) => {
            draft.unsubscribed_channels[20] = make_channel_info({
                stream_id: 20,
                name: "Rome",
                invite_only: true,
                rendered_description: "<p>The eternal city</p>",
            });
        });
        expect(text(container, ".narrow-title-name")).toBe("Rome");
        expect(text(container, ".narrow-title-description")).toBe("The eternal city");
        expect(container.querySelector(".zulip-icon-lock")).not.toBeNull();
        expect(
            narrow_document_title({kind: "topic", channel_id: 20, topic: "forum"}, rendered!.state),
        ).toBe("#Rome > forum - Zulip Dev - Zulip");
    });

    it("marks an archived channel, as it is archived", () => {
        const {container, update} = render_title({kind: "channel", channel_id: 9});
        expect(container.querySelector(".narrow-title-archived")).toBeNull();
        update((draft) => {
            const channel = draft.channels[9]!;
            channel.is_archived = true;
            draft.archived_channels[9] = channel;
            Reflect.deleteProperty(draft.channels, 9);
        });
        expect(text(container, ".narrow-title-name")).toBe("Denmark");
        expect(text(container, ".narrow-title-archived")).toBe("(archived)");
        expect(container.querySelector(".zulip-icon-archive")).not.toBeNull();
        expect(container.querySelector<HTMLElement>(".narrow-title-icon")!.style.color).not.toBe(
            "",
        );
        expect(
            narrow_document_title({kind: "topic", channel_id: 9, topic: "forum"}, rendered!.state),
        ).toBe("#Denmark > forum - Zulip Dev - Zulip");
    });

    it("marks an archived channel's topic", () => {
        const {container, update} = render_title({kind: "topic", channel_id: 20, topic: "x"});
        update((draft) => {
            draft.archived_channels[20] = make_channel_info({
                stream_id: 20,
                name: "Rome",
                is_archived: true,
            });
        });
        expect(text(container, ".narrow-title-channel-name")).toBe("Rome");
        expect(text(container, ".narrow-title-archived")).toBe("(archived)");
    });

    it("names an unknown channel", () => {
        const {container} = render_title({kind: "channel", channel_id: 99});
        expect(text(container, ".narrow-title-name")).toBe("Unknown channel");
        expect(text(container, ".narrow-title-description")).toBe(
            "This channel does not exist or is private.",
        );
    });

    it("names an unknown channel's topic without the description", () => {
        const {container} = render_title({kind: "topic", channel_id: 99, topic: "lunch"});
        expect(text(container, ".narrow-title-name")).toBe("Unknown channel");
        expect(container.querySelector(".narrow-title-description")).toBeNull();
    });

    it.each([
        [[8], "King Hamlet"],
        [[8, 12], "King Hamlet and Othello, the Moor of Venice"],
        [[11], "Messages with yourself"],
        [[99], "Unknown user"],
    ])("names the participants %j", (user_ids, title) => {
        const {container} = render_title({kind: "dm", user_ids});
        expect(text(container, ".narrow-title-name")).toBe(title);
    });
});

describe("NarrowTitle for searches", () => {
    it("names common views", () => {
        const {container} = render_title({
            kind: "filter",
            terms: [{operator: "is", operand: "starred", negated: false}],
        });
        expect(text(container, ".narrow-title-name")).toBe("Starred messages");
        expect(container.querySelector(".narrow-title-description")).toBeNull();
    });

    it("shows what a search looks for", () => {
        const {container} = render_title({
            kind: "filter",
            terms: [
                {operator: "channel", operand: 9, negated: false},
                {operator: "search", operand: "lunch", negated: false},
            ],
        });
        expect(text(container, ".narrow-title-name")).toBe("Search results");
        expect(text(container, ".narrow-title-description")).toBe("for “lunch”");
    });
});

describe("narrow_document_title", () => {
    const state = make_app_state();

    it.each<[Narrow | undefined, string]>([
        [{kind: "combined_feed"}, "Combined feed - Zulip Dev - Zulip"],
        [{kind: "mentions"}, "Mentions - Zulip Dev - Zulip"],
        [{kind: "starred"}, "Starred messages - Zulip Dev - Zulip"],
        [{kind: "my_reactions"}, "Reactions - Zulip Dev - Zulip"],
        [{kind: "channel", channel_id: 10}, "#Verona - Zulip Dev - Zulip"],
        [{kind: "topic", channel_id: 10, topic: "castle"}, "#Verona > castle - Zulip Dev - Zulip"],
        [{kind: "topic", channel_id: 10, topic: ""}, "#Verona > general chat - Zulip Dev - Zulip"],
        [{kind: "channel", channel_id: 99}, "Unknown channel - Zulip Dev - Zulip"],
        [{kind: "topic", channel_id: 99, topic: "x"}, "Unknown channel - Zulip Dev - Zulip"],
        [
            {kind: "dm", user_ids: [8, 12]},
            "King Hamlet and Othello, the Moor of Venice - Zulip Dev - Zulip",
        ],
        [{kind: "dm", user_ids: [11]}, "Iago - Zulip Dev - Zulip"],
        [{kind: "dm", user_ids: [99]}, "Unknown user - Zulip Dev - Zulip"],
        [
            {kind: "filter", terms: [{operator: "is", operand: "starred", negated: false}]},
            "Starred messages - Zulip Dev - Zulip",
        ],
        [
            {kind: "filter", terms: [{operator: "search", operand: "x", negated: false}]},
            "Search results - Zulip Dev - Zulip",
        ],
        [undefined, "Zulip Dev - Zulip"],
    ])("titles %j as in the web app", (narrow, title) => {
        expect(narrow_document_title(narrow, state)).toBe(title);
    });

    it("starts with the combined feed's unread count", () => {
        const unread = make_app_state({
            channels: {
                ...state.channels,
                10: make_channel({stream_id: 10, name: "Verona", is_muted: true}),
            },
            // Two in Denmark, one in muted Verona and one direct
            // message.
            unread_message_ids: {1: true, 2: true, 3: true, 4: true},
            unread_channel_messages: {
                1: {stream_id: 9, topic: "lunch"},
                2: {stream_id: 9, topic: "dinner"},
                3: {stream_id: 10, topic: "castle"},
            },
        });
        expect(narrow_document_title({kind: "channel", channel_id: 10}, unread)).toBe(
            "(3) #Verona - Zulip Dev - Zulip",
        );
        expect(narrow_document_title(undefined, unread)).toBe("(3) Zulip Dev - Zulip");
    });
});
