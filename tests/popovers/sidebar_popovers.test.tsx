import {flush} from "solid-js";
import {afterEach, beforeEach, describe, expect, it, vi} from "vitest";

import {hotkey_feedback} from "../../src/hotkeys/hotkey_feedback.ts";
import {LeftSidebar} from "../../src/left_sidebar/left_sidebar.tsx";
import {PopoverLayer} from "../../src/popovers/popover_layer.tsx";
import {close_popover, toggle_popover} from "../../src/popovers/popover_state.ts";
import type {AppState} from "../../src/state/types.ts";
import {make_app_state} from "../fixtures/app_state.ts";
import {system_group_ids} from "../fixtures/example_group.ts";
import {make_channel_message} from "../fixtures/example_message.ts";
import {make_user_topics} from "../fixtures/example_user_topic.ts";
import {is_popover_open, stub_popover_api} from "../fixtures/popover.ts";
import type {RenderedApp} from "../fixtures/render_with_app.tsx";
import {render_with_app} from "../fixtures/render_with_app.tsx";

let rendered: RenderedApp | undefined;
let anchor: HTMLButtonElement | undefined;
let write_text: ReturnType<typeof vi.fn>;

beforeEach(() => {
    stub_popover_api();
    write_text = vi.fn(async () => {
        await Promise.resolve();
    });
    vi.stubGlobal("navigator", {...navigator, clipboard: {writeText: write_text}});
});

afterEach(async () => {
    // jsdom follows a clicked link later, which would close the popover
    // of the next test.
    await new Promise((resolve) => {
        setTimeout(resolve, 0);
    });
    close_popover();
    flush();
    rendered?.dispose();
    rendered = undefined;
    anchor?.remove();
    vi.unstubAllGlobals();
});

function render_layer(state: AppState = make_app_state()): RenderedApp {
    rendered = render_with_app(() => <PopoverLayer />, {state});
    anchor = document.createElement("button");
    document.body.append(anchor);
    return rendered;
}

function popover(app: RenderedApp): HTMLElement | null {
    return app.container.querySelector(".popover-menu");
}

function labels(element: HTMLElement): string[] {
    return [...element.querySelectorAll(".popover-menu-item-label")].map(
        (label) => label.textContent,
    );
}

function item(element: HTMLElement, label: string): HTMLElement {
    const found = [
        ...element.querySelectorAll<HTMLElement>(
            ":scope .popover-menu-item, :scope .popover-menu-choice, :scope .popover-confirm button",
        ),
    ].find(
        (candidate) =>
            candidate.textContent === label ||
            candidate.querySelector(".popover-menu-item-label")?.textContent === label ||
            candidate.getAttribute("aria-label") === label,
    );
    if (found === undefined) {
        throw new Error(`No item ${label}`);
    }
    return found;
}

function click(element: HTMLElement): void {
    element.click();
    flush();
}

function open_channel(app: RenderedApp, channel_id = 9): HTMLElement {
    toggle_popover({kind: "channel", channel_id, anchor: anchor!, placement: "right-start"});
    flush();
    return popover(app)!;
}

function open_topic(app: RenderedApp, topic = "lunch", channel_id = 9): HTMLElement {
    toggle_popover({kind: "topic", channel_id, topic, anchor: anchor!, placement: "right-start"});
    flush();
    return popover(app)!;
}

describe("ChannelPopover", () => {
    it("has Zulip's items for the channel, and updates live", () => {
        const app = render_layer();
        const element = open_channel(app);
        expect(element.getAttribute("aria-label")).toBe("Denmark");
        expect(element.querySelector(".channel-popover-name")!.textContent).toBe("Denmark");
        expect(labels(element)).toEqual([
            "Mark all messages as unread",
            "Go to channel feed",
            "Go to list of topics",
            "Copy link to channel",
            "Channel settings",
            "Pin channel to top",
            "Mute channel",
            "Unsubscribe",
            "Change color",
        ]);
        expect(
            item(element, "Go to list of topics").querySelector(".popover-menu-hotkey")
                ?.textContent,
        ).toBe("Y");
        app.update((draft) => {
            draft.user_settings.web_channel_default_view = "channel_feed";
            draft.unread_topic_counts[9] = {lunch: 2};
            draft.channels[9]!.pin_to_top = true;
            draft.channels[9]!.is_muted = true;
            draft.channels[9]!.name = "Danmark";
        });
        expect(labels(element)).toEqual([
            "Mark all messages as read",
            "Go to list of topics",
            "Copy link to channel",
            "Channel settings",
            "Unpin channel from top",
            "Unmute channel",
            "Unsubscribe",
            "Change color",
        ]);
        expect(element.querySelector(".channel-popover-name")!.textContent).toBe("Danmark");
    });

    it("has only links for spectators", () => {
        const app = render_layer(make_app_state({is_spectator: true}));
        expect(labels(open_channel(app))).toEqual([
            "Go to channel feed",
            "Go to list of topics",
            "Copy link to channel",
        ]);
    });

    it("keeps its colors in a menu", () => {
        const app = render_layer(make_app_state());
        click(item(open_channel(app), "Change color"));
        const swatch = app.container.querySelector(".channel-color-tile")!;
        expect(swatch.closest("[role='menu']")).toBe(popover(app));
    });

    it("marks the channel as read, pins it and mutes it", () => {
        const state = make_app_state();
        state.unread_topic_counts[9] = {lunch: 1};
        const app = render_layer(state);
        click(item(open_channel(app), "Mark all messages as read"));
        click(item(open_channel(app), "Pin channel to top"));
        click(item(open_channel(app), "Mute channel"));
        expect(app.actions.calls).toEqual([
            ["mark_narrow_as_read", {kind: "channel", channel_id: 9}],
            ["set_subscription_property", 9, {property: "pin_to_top", value: true}],
            ["set_subscription_property", 9, {property: "is_muted", value: true}],
        ]);
        expect(popover(app)).toBeNull();
    });

    it("marks a channel without unread messages as unread", () => {
        const app = render_layer();
        click(item(open_channel(app), "Mark all messages as unread"));
        expect(app.actions.calls).toEqual([
            ["mark_narrow_as_unread", {kind: "channel", channel_id: 9}],
        ]);
        expect(popover(app)).toBeNull();
    });

    it("links to the channel's feed unless clicking the channel opens it", () => {
        const state = make_app_state();
        const app = render_layer(state);
        const link = item(open_channel(app), "Go to channel feed");
        expect(link.getAttribute("href")).toBe("#narrow/channel/9-Denmark");
        click(link);
        expect(popover(app)).toBeNull();
        app.update((draft) => {
            draft.user_settings.web_channel_default_view = "list_of_topics";
        });
        expect(labels(open_channel(app))).toContain("Go to channel feed");
        close_popover();
        flush();
        // A channel of only "general chat" has a single topic to go to.
        app.update((draft) => {
            draft.channels[9]!.topics_policy = "empty_topic_only";
        });
        expect(labels(open_channel(app))).not.toContain("Go to channel feed");
    });

    it("links to the channel's list of topics unless clicking the channel opens it", () => {
        const app = render_layer();
        const link = item(open_channel(app), "Go to list of topics");
        expect(link.getAttribute("href")).toBe("#topics/channel/9-Denmark");
        click(link);
        expect(popover(app)).toBeNull();
        app.update((draft) => {
            draft.user_settings.web_channel_default_view = "list_of_topics";
        });
        expect(labels(open_channel(app))).not.toContain("Go to list of topics");
        close_popover();
        flush();
        app.update((draft) => {
            draft.user_settings.web_channel_default_view = "channel_feed";
            draft.channels[9]!.topics_policy = "empty_topic_only";
        });
        expect(labels(open_channel(app))).not.toContain("Go to list of topics");
    });

    it("links to the channel's settings, by the user's role", () => {
        const state = make_app_state();
        const app = render_layer(state);
        expect(item(open_channel(app), "Channel settings").getAttribute("href")).toBe(
            "#channels/9/Denmark/personal",
        );
        close_popover();
        flush();
        app.update((draft) => {
            draft.users[draft.current_user_id]!.role = 200;
        });
        expect(item(open_channel(app), "Channel settings").getAttribute("href")).toBe(
            "#channels/9/Denmark/general",
        );
    });

    it("copies a link to the channel on the organization's server, and says so", async () => {
        const state = make_app_state();
        const app = render_layer(state);
        click(item(open_channel(app), "Copy link to channel"));
        expect(write_text).toHaveBeenCalledWith("http://localhost:9991/#narrow/channel/9-Denmark");
        await vi.waitFor(() => {
            expect(hotkey_feedback(app.state).current()).toMatchObject({
                kind: "done",
                text: "Copied!",
            });
        });
    });

    it("copies a link to the list of topics when channels open to it", () => {
        const app = render_layer();
        app.update((draft) => {
            draft.user_settings.web_channel_default_view = "list_of_topics";
        });
        click(item(open_channel(app), "Copy link to channel"));
        expect(write_text).toHaveBeenCalledWith("http://localhost:9991/#topics/channel/9-Denmark");
    });

    it("unsubscribes from a public channel at once", () => {
        const app = render_layer();
        click(item(open_channel(app), "Unsubscribe"));
        expect(app.actions.calls).toEqual([["unsubscribe_from_channel", 9]]);
        expect(popover(app)).toBeNull();
    });

    it("asks before unsubscribing from a private channel", async () => {
        const state = make_app_state();
        state.channels[9]!.invite_only = true;
        const app = render_layer(state);
        const element = open_channel(app);
        click(item(element, "Unsubscribe"));
        flush();
        expect(app.actions.calls).toEqual([]);
        expect(element.querySelector(".popover-confirm-question")!.textContent).toBe(
            "Unsubscribe from #Denmark? Once you leave this channel, you will not be able to rejoin.",
        );
        expect(element.querySelector(".popover-confirm-detail")).toBeNull();
        app.update((draft) => {
            Object.assign(draft.channels[9]!, {
                subscriber_count: 1,
                can_subscribe_group: {direct_members: [], direct_subgroups: []},
                can_add_subscribers_group: {direct_members: [], direct_subgroups: []},
            });
        });
        expect(element.querySelector(".popover-confirm-detail")!.textContent).toBe(
            "Your organization will lose access to content in this channel, and nobody will be able to subscribe to it in the future.",
        );
        await vi.waitFor(() => {
            expect(document.activeElement?.textContent).toBe("Unsubscribe");
        });
        click(item(element, "Cancel"));
        flush();
        expect(labels(element)).toContain("Change color");
        click(item(element, "Unsubscribe"));
        flush();
        const confirm = element.querySelector<HTMLElement>(".popover-confirm-accept")!;
        click(confirm);
        expect(app.actions.calls).toEqual([["unsubscribe_from_channel", 9]]);
        expect(popover(app)).toBeNull();
    });

    it("changes the channel's color from Zulip's palette", async () => {
        const app = render_layer();
        const element = open_channel(app);
        click(item(element, "Change color"));
        flush();
        const swatches = [...element.querySelectorAll<HTMLElement>(".channel-color-tile")];
        expect(swatches).toHaveLength(24);
        expect(swatches.filter((swatch) => swatch.getAttribute("aria-checked") === "true")).toEqual(
            [item(element, "#76ce90")],
        );
        await vi.waitFor(() => {
            expect(document.activeElement).toBe(swatches[0]);
        });
        click(item(element, "#e4523d"));
        expect(app.actions.calls).toEqual([
            ["set_subscription_property", 9, {property: "color", value: "#e4523d"}],
        ]);
        expect(popover(app)).toBeNull();
    });

    it("moves between the colors as they lie on the screen", async () => {
        const app = render_layer();
        const element = open_channel(app);
        click(item(element, "Change color"));
        flush();
        const swatches = [...element.querySelectorAll<HTMLElement>(".channel-color-tile")];
        await vi.waitFor(() => {
            expect(document.activeElement).toBe(swatches[0]);
        });
        const press = (key: string, init: KeyboardEventInit = {}): boolean => {
            const event = new KeyboardEvent("keydown", {
                key,
                bubbles: true,
                cancelable: true,
                ...init,
            });
            document.activeElement!.dispatchEvent(event);
            return event.defaultPrevented;
        };
        for (const [key, index] of [
            ["ArrowRight", 1],
            ["ArrowDown", 7],
            ["j", 13],
            ["ArrowLeft", 12],
            ["ArrowUp", 6],
            ["ArrowDown", 12],
            ["ArrowDown", 18],
        ] as const) {
            press(key);
            expect(document.activeElement).toBe(swatches[index]);
        }
        // Other keys are left to the page.
        expect(press("ArrowRight", {ctrlKey: true})).toBe(false);
        expect(press("x")).toBe(false);
        expect(document.activeElement).toBe(swatches[18]);
        press("ArrowDown");
        expect(document.activeElement).toBe(item(element, "Custom color"));
        swatches[3]!.focus();
        press("ArrowUp");
        expect(document.activeElement).toBe(item(element, "Custom color"));
    });

    it("sets a custom color with the browser's color picker", () => {
        const app = render_layer();
        const element = open_channel(app);
        click(item(element, "Change color"));
        flush();
        const input = element.querySelector<HTMLInputElement>("input[type='color']")!;
        expect(input.value).toBe("#76ce90");
        const open_picker = vi.spyOn(input, "click");
        click(item(element, "Custom color"));
        expect(open_picker).toHaveBeenCalledOnce();
        expect(popover(app)).not.toBeNull();
        input.value = "#123456";
        input.dispatchEvent(new Event("change", {bubbles: true}));
        expect(app.actions.calls).toEqual([
            ["set_subscription_property", 9, {property: "color", value: "#123456"}],
        ]);
    });

    it("closes when the user unsubscribes", () => {
        const app = render_layer();
        const element = open_channel(app);
        app.update((draft) => {
            Reflect.deleteProperty(draft.channels, 9);
        });
        expect(popover(app)).toBeNull();
        expect(is_popover_open(element)).toBe(false);
    });
});

describe("TopicPopover", () => {
    it("views the links to and from the topic, live", () => {
        const state = make_app_state();
        const app = render_layer(state);
        expect(labels(open_topic(app))).not.toContain("View links");
        close_popover();
        flush();
        app.update((draft) => {
            draft.messages[1] = make_channel_message({
                id: 1,
                content: '<p><a href="#narrow/channel/10-Verona/topic/plans/near/7">x</a></p>',
            });
            draft.messages[2] = make_channel_message({
                id: 2,
                stream_id: 10,
                topic: "",
                content: '<p><a href="#narrow/channel/9-Denmark/topic/lunch">y</a></p>',
            });
        });
        click(item(open_topic(app), "View links"));
        const element = popover(app)!;
        expect(element.classList.contains("topic-links-popover")).toBe(true);
        expect(
            [...element.querySelectorAll(".topic-links-title")].map((title) => title.textContent),
        ).toEqual(["Links to", "Linked from"]);
        const links = [...element.querySelectorAll<HTMLAnchorElement>(".topic-links-item")];
        expect(links.map((link) => [link.textContent, link.getAttribute("href")])).toEqual([
            ["Verona › plans", "#narrow/channel/10-Verona/topic/plans/near/7"],
            ["Verona › general chat", "#narrow/channel/10-Verona/topic//near/2"],
        ]);
        expect(document.activeElement).toBe(links[0]);
    });

    it("picks the topic's visibility policy", () => {
        const app = render_layer();
        const element = open_topic(app);
        expect(element.getAttribute("aria-label")).toBe("lunch");
        const options = (): string[] =>
            [...element.querySelectorAll(".topic-visibility-option")].map(
                (option) =>
                    `${option.getAttribute("aria-label")}:${option.getAttribute("aria-checked")}`,
            );
        expect(options()).toEqual(["Mute:false", "Default:true", "Follow:false"]);
        app.update((draft) => {
            draft.user_topics = make_user_topics({9: {lunch: "followed"}});
        });
        expect(options()).toEqual(["Mute:false", "Default:false", "Follow:true"]);
        // A muted channel offers unmuting the topic.
        app.update((draft) => {
            draft.channels[9]!.is_muted = true;
        });
        expect(options()).toEqual(["Mute:false", "Default:false", "Unmute:false", "Follow:true"]);

        click(item(element, "Mute"));
        expect(app.actions.calls).toEqual([["set_topic_visibility_policy", 9, "lunch", "muted"]]);
        click(item(open_topic(app), "Default"));
        expect(app.actions.calls.at(-1)).toEqual([
            "set_topic_visibility_policy",
            9,
            "lunch",
            undefined,
        ]);
    });

    it("marks the topic as read and copies its link", () => {
        const state = make_app_state();
        state.realm.realm_can_move_messages_between_topics_group = system_group_ids.nobody;
        state.realm.realm_can_resolve_topics_group = system_group_ids.nobody;
        const app = render_layer(state);
        const element = open_topic(app);
        expect(labels(element)).toEqual(["Mark all messages as unread", "Copy link to topic"]);
        app.update((draft) => {
            draft.unread_topic_counts[9] = {lunch: 3};
        });
        expect(labels(element)).toEqual(["Mark all messages as read", "Copy link to topic"]);
        click(item(element, "Mark all messages as read"));
        expect(app.actions.calls).toEqual([
            ["mark_narrow_as_read", {kind: "topic", channel_id: 9, topic: "lunch"}],
        ]);
        click(item(open_topic(app), "Copy link to topic"));
        expect(write_text).toHaveBeenCalledWith(
            "http://localhost:9991/#narrow/channel/9-Denmark/topic/lunch/with/3",
        );
    });

    it("names the empty topic as the organization does", () => {
        const app = render_layer();
        const element = open_topic(app, "");
        expect(element.querySelector(".topic-popover-header")!.textContent).toBe("general chat");
        expect(element.querySelector(".topic-popover-header-empty")).not.toBeNull();
    });
});

describe("left sidebar triggers", () => {
    function render_sidebar(): RenderedApp {
        const state = make_app_state();
        rendered = render_with_app(
            () => (
                <>
                    <LeftSidebar
                        narrow={{kind: "topic", channel_id: 9, topic: "lunch"}}
                        hash="#narrow/channel/9-Denmark/topic/lunch"
                    />
                    <PopoverLayer />
                </>
            ),
            {state},
        );
        return rendered;
    }

    it("opens the channel and topic popovers from their buttons", () => {
        const app = render_sidebar();
        const channel_button = app.container
            .querySelector(".channel-item")!
            .querySelector<HTMLButtonElement>(":scope > .sidebar-popover-trigger")!;
        expect(channel_button.getAttribute("aria-label")).toBe("Channel actions");
        channel_button.click();
        flush();
        expect(popover(app)!.getAttribute("aria-label")).toBe("Denmark");
        expect(channel_button.getAttribute("aria-expanded")).toBe("true");
        channel_button.click();
        flush();
        expect(popover(app)).toBeNull();

        const topic_button = app.container
            .querySelector(".topic-item")!
            .querySelector<HTMLButtonElement>(":scope > .sidebar-popover-trigger")!;
        expect(topic_button.getAttribute("aria-label")).toBe("Topic actions");
        topic_button.click();
        flush();
        expect(popover(app)!.getAttribute("aria-label")).toBe("lunch");
    });

    it("opens them with a right click at the pointer", () => {
        const app = render_sidebar();
        const channel_row = app.container.querySelector<HTMLElement>(".channel-row")!;
        const event = new MouseEvent("contextmenu", {
            bubbles: true,
            cancelable: true,
            clientX: 40,
            clientY: 50,
        });
        channel_row.dispatchEvent(event);
        flush();
        expect(event.defaultPrevented).toBe(true);
        expect(popover(app)!.getAttribute("aria-label")).toBe("Denmark");
        expect(popover(app)!.style.top).toBe("56px");

        app.container
            .querySelector(".topic-row")!
            .dispatchEvent(new MouseEvent("contextmenu", {bubbles: true, cancelable: true}));
        flush();
        expect(popover(app)!.getAttribute("aria-label")).toBe("lunch");
    });
});
