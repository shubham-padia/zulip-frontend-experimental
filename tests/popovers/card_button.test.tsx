import {createSignal, flush} from "solid-js";
import {afterEach, beforeEach, describe, expect, it} from "vitest";

import {GroupMemberInput} from "../../src/groups/group_member_input.tsx";
import {Dialog} from "../../src/layout/dialog.tsx";
import {CardButton} from "../../src/popovers/card_button.tsx";
import {PopoverLayer} from "../../src/popovers/popover_layer.tsx";
import type {CardTarget} from "../../src/popovers/popover_state.ts";
import {close_popover, open_popover} from "../../src/popovers/popover_state.ts";
import type {AppState} from "../../src/state/types.ts";
import {make_app_state} from "../fixtures/app_state.ts";
import {make_channel, make_channel_info} from "../fixtures/example_channel.ts";
import {make_user_group} from "../fixtures/example_group.ts";
import {stub_popover_api} from "../fixtures/popover.ts";
import type {RenderedApp} from "../fixtures/render_with_app.tsx";
import {render_with_app} from "../fixtures/render_with_app.tsx";

let rendered: RenderedApp | undefined;

beforeEach(() => {
    stub_popover_api();
});

afterEach(() => {
    close_popover();
    rendered?.dispose();
    rendered = undefined;
    document.body.replaceChildren();
});

function make_state(): AppState {
    return make_app_state({
        channels: {
            9: make_channel({
                stream_id: 9,
                name: "Denmark",
                subscriber_count: 12,
                rendered_description: "<p>A <em>Scandinavian</em> country</p>",
            }),
        },
        unsubscribed_channels: {
            11: make_channel_info({stream_id: 11, name: "Rome", subscriber_count: 1}),
        },
        user_groups: {5: make_user_group({id: 5, name: "support", members: [11]})},
    });
}

async function settle(): Promise<void> {
    await new Promise((resolve) => {
        setTimeout(resolve, 0);
    });
    flush();
}

async function open_card(card: CardTarget): Promise<HTMLElement> {
    rendered = render_with_app(
        () => (
            <>
                <CardButton card={card}>Name</CardButton>
                <PopoverLayer />
            </>
        ),
        {state: make_state()},
    );
    rendered.container.querySelector("button")!.click();
    await settle();
    return document.querySelector<HTMLElement>(".popover-menu")!;
}

describe("CardButton", () => {
    it("opens a channel's card, and closes it again", async () => {
        const card = await open_card({kind: "channel_card", channel_id: 9});
        const button = rendered!.container.querySelector("button")!;
        expect(button.getAttribute("aria-expanded")).toBe("true");
        expect(card.getAttribute("aria-label")).toBe("Denmark");
        expect(card.querySelector(".channel-popover-description")?.textContent).toBe(
            "A Scandinavian country",
        );
        expect(card.querySelector(".channel-popover-subscriber-count")?.textContent).toBe(
            "12 subscribers",
        );
        // The user may not change the channel, so the link leads to
        // their own settings for it.
        expect(card.querySelector("[role='menuitem']")?.getAttribute("href")).toBe(
            "#channels/9/Denmark/personal",
        );
        button.click();
        await settle();
        expect(document.querySelector(".popover-menu")).toBeNull();
        expect(button.getAttribute("aria-expanded")).toBe("false");
    });

    it("tells that a channel has no description", async () => {
        const card = await open_card({kind: "channel_card", channel_id: 11});
        expect(card.querySelector(".channel-popover-description")?.textContent).toBe(
            "No description.",
        );
        expect(card.querySelector("[role='menuitem']")?.getAttribute("href")).toBe(
            "#channels/11/Rome/general",
        );
    });

    it("draws the card in the dialog it opens from, and closes it with the dialog", async () => {
        const [is_open, set_is_open] = createSignal(true);
        rendered = render_with_app(
            () => (
                <>
                    {is_open() && (
                        <Dialog
                            title="People"
                            on_close={() => {
                                set_is_open(false);
                            }}
                        >
                            <CardButton class="name" card={{kind: "user_card", user_id: 11}}>
                                Iago
                            </CardButton>
                        </Dialog>
                    )}
                    <PopoverLayer />
                </>
            ),
            {state: make_state()},
        );
        await settle();
        const dialog = document.querySelector("dialog")!;
        dialog.querySelector<HTMLElement>(".name")!.click();
        await settle();
        expect(dialog.querySelector(".user-card")).not.toBeNull();
        dialog.dispatchEvent(new Event("close"));
        await settle();
        expect(open_popover()).toBeUndefined();
        expect(document.querySelector(".user-card")).toBeNull();
    });
});

describe("pills", () => {
    it("open the card of what they name, but not from their remove button", async () => {
        const [selection, set_selection] = createSignal({
            user_ids: [11],
            group_ids: [5],
            channel_ids: [9],
        });
        const {container} = (rendered = render_with_app(
            () => (
                <>
                    <GroupMemberInput
                        selection={selection()}
                        on_change={(next) => {
                            set_selection({channel_ids: [], ...next});
                        }}
                        groups={[]}
                        allow_channels
                        placeholder="Add members"
                        label="Members"
                    />
                    <PopoverLayer />
                </>
            ),
            {state: make_state()},
        ));
        const pills = [...container.querySelectorAll<HTMLElement>(".pill")];
        const kinds: (string | undefined)[] = [];
        for (const pill of pills) {
            pill.click();
            await settle();
            kinds.push(open_popover()?.kind);
        }
        expect(kinds).toEqual(["user_card", "user_group", "channel_card"]);
        close_popover();
        pills[0]!.dispatchEvent(new KeyboardEvent("keydown", {key: "Enter", bubbles: true}));
        flush();
        expect(open_popover()?.kind).toBe("user_card");
        close_popover();
        pills[0]!.querySelector("button")!.click();
        await settle();
        expect(open_popover()).toBeUndefined();
        expect(container.querySelectorAll(".pill")).toHaveLength(2);
    });
});
