import {flush} from "solid-js";
import {afterEach, beforeAll, describe, expect, it} from "vitest";

import {NarrowTitle} from "../../src/layout/narrow_title.tsx";
import type {Narrow} from "../../src/narrow_url.ts";
import {PopoverLayer} from "../../src/popovers/popover_layer.tsx";
import {close_popover} from "../../src/popovers/popover_state.ts";
import {make_app_state} from "../fixtures/app_state.ts";
import {make_channel, make_channel_info} from "../fixtures/example_channel.ts";
import {stub_popover_api} from "../fixtures/popover.ts";
import type {RenderedApp} from "../fixtures/render_with_app.tsx";
import {render_with_app} from "../fixtures/render_with_app.tsx";

let rendered: RenderedApp | undefined;

beforeAll(stub_popover_api);

afterEach(() => {
    close_popover();
    flush();
    rendered?.dispose();
    rendered = undefined;
});

function render_title(narrow: Narrow): RenderedApp {
    rendered = render_with_app(
        () => (
            <>
                <NarrowTitle narrow={narrow} />
                <PopoverLayer />
            </>
        ),
        {
            state: make_app_state({
                channels: {
                    9: make_channel({stream_id: 9, name: "Denmark", subscriber_count: 3}),
                },
                unsubscribed_channels: {
                    20: make_channel_info({stream_id: 20, name: "Rome", subscriber_count: 1}),
                },
            }),
        },
    );
    return rendered;
}

function open_menu(app: RenderedApp): HTMLButtonElement {
    const button = app.container.querySelector<HTMLButtonElement>(
        ":scope .narrow-title-channel-button",
    )!;
    button.click();
    flush();
    return button;
}

function labels(app: RenderedApp): string[] {
    return [...app.container.querySelectorAll(":scope .popover-menu .popover-menu-item-label")].map(
        (label) => label.textContent,
    );
}

function subscriber_count(app: RenderedApp): string | undefined {
    return app.container.querySelector(":scope .channel-popover-subscriber-count")?.textContent;
}

const items_for_everyone = [
    "Go to channel feed",
    "Go to list of topics",
    "Copy link to channel",
    "Channel settings",
];

describe("the channel's name in the navbar", () => {
    it.each<Narrow>([
        {kind: "channel", channel_id: 9},
        {kind: "topic", channel_id: 9, topic: "lunch"},
    ])("opens the channel's menu in a $kind", (narrow) => {
        const app = render_title(narrow);
        const button = open_menu(app);
        expect(button.textContent).toBe("Denmark");
        expect(button.getAttribute("aria-expanded")).toBe("true");
        expect(app.container.querySelector(".channel-popover-name")?.textContent).toBe("Denmark");
        // Unlike in the left sidebar, no pinning and no marking as read.
        expect(labels(app)).toEqual([
            ...items_for_everyone,
            "Mute channel",
            "Unsubscribe",
            "Change color",
        ]);
        button.click();
        flush();
        expect(app.container.querySelector(".channel-popover")).toBeNull();
    });

    it("tells how many subscribers the channel has", () => {
        const app = render_title({kind: "channel", channel_id: 9});
        open_menu(app);
        expect(subscriber_count(app)).toBe("3 subscribers");
        app.update((draft) => {
            draft.channels[9]!.subscriber_count = 1;
        });
        expect(subscriber_count(app)).toBe("1 subscriber");
        app.update((draft) => {
            draft.channels[9]!.subscriber_count = 0;
        });
        expect(subscriber_count(app)).toBe("No subscribers");
        // Servers before feature level 394 don't tell.
        app.update((draft) => {
            draft.channels[9]!.subscriber_count = undefined;
        });
        expect(subscriber_count(app)).toBeUndefined();
    });

    it("leaves out what only subscribers can set", () => {
        const app = render_title({kind: "channel", channel_id: 20});
        open_menu(app);
        expect(labels(app)).toEqual(items_for_everyone);
        // The settings have no personal section without a subscription.
        expect(
            [...app.container.querySelectorAll(":scope .popover-menu a")]
                .find((link) => link.textContent === "Channel settings")
                ?.getAttribute("href"),
        ).toBe("#channels/20/Rome/general");
    });

    it("offers spectators only links", () => {
        const app = render_title({kind: "channel", channel_id: 9});
        app.update((draft) => {
            draft.is_spectator = true;
        });
        open_menu(app);
        expect(labels(app)).toEqual(items_for_everyone.slice(0, 3));
        expect(subscriber_count(app)).toBeUndefined();
    });
});
