import type {JSX} from "@solidjs/web";
import {flush} from "solid-js";
import {afterEach, describe, expect, it, vi} from "vitest";

import {use_channel_list_hotkeys} from "../../src/channels/channels_list_hotkeys.ts";
import type {ChannelsTab} from "../../src/channels/channels_route.ts";
import type {AppState, ChannelInfo} from "../../src/state/types.ts";
import {ROLE_GUEST} from "../../src/user_roles.ts";
import {make_app_state} from "../fixtures/app_state.ts";
import {make_channel} from "../fixtures/example_channel.ts";
import {make_system_group, system_group_ids} from "../fixtures/example_group.ts";
import {make_user} from "../fixtures/example_user.ts";
import type {RenderedApp} from "../fixtures/render_with_app.tsx";
import {render_with_app} from "../fixtures/render_with_app.tsx";

const denmark = make_channel({stream_id: 9, name: "Denmark"});
const verona = make_channel({stream_id: 10, name: "Verona"});

let rendered: RenderedApp | undefined;

afterEach(() => {
    rendered?.dispose();
    rendered = undefined;
    document.body.replaceChildren();
    window.location.hash = "";
});

function mount(
    options: {selected?: ChannelInfo; tab?: ChannelsTab; state?: Partial<AppState>} = {},
): {
    dialog: HTMLDialogElement;
    filter: HTMLInputElement;
    focus_row: ReturnType<typeof vi.fn<(channel_id: number) => void>>;
    select: ReturnType<typeof vi.fn<(channel: ChannelInfo) => void>>;
    set_tab: ReturnType<typeof vi.fn<(tab: ChannelsTab) => void>>;
    on_toggle: ReturnType<typeof vi.fn<(channel: ChannelInfo) => void>>;
} {
    const focus_row = vi.fn<(channel_id: number) => void>();
    const select = vi.fn<(channel: ChannelInfo) => void>();
    const set_tab = vi.fn<(tab: ChannelsTab) => void>();
    const on_toggle = vi.fn<(channel: ChannelInfo) => void>();
    let dialog!: HTMLDialogElement;
    let filter!: HTMLInputElement;
    function Hotkeys(): JSX.Element {
        use_channel_list_hotkeys({
            dialog: () => dialog,
            tab: () => options.tab ?? "available",
            channels: () => [denmark, verona],
            selected: () => options.selected,
            select,
            set_tab,
            filter_input: () => filter,
            focus_row,
            on_toggle,
        });
        return undefined;
    }
    rendered = render_with_app(
        () => (
            <dialog ref={(element) => (dialog = element)} open>
                <input class="filter" ref={(element) => (filter = element)} />
                <input class="name" />
                <input type="radio" />
                <button />
                <Hotkeys />
            </dialog>
        ),
        {state: make_app_state({channels: {9: denmark, 10: verona}, ...options.state})},
    );
    return {dialog, filter, focus_row, select, set_tab, on_toggle};
}

// Whether the overlay took the key.
function press(key: string, init: KeyboardEventInit = {}): boolean {
    const event = new KeyboardEvent("keydown", {key, bubbles: true, cancelable: true, ...init});
    (document.activeElement ?? document.body).dispatchEvent(event);
    flush();
    return event.defaultPrevented;
}

describe("Up and Down", () => {
    it("go to the first channel, then to the ones around the selected one", () => {
        const {select} = mount();
        expect(press("ArrowDown")).toBe(true);
        expect(select).toHaveBeenCalledExactlyOnceWith(denmark);
        rendered!.dispose();

        const next = mount({selected: denmark});
        press("ArrowDown");
        expect(next.select).toHaveBeenCalledExactlyOnceWith(verona);
        rendered!.dispose();

        const previous = mount({selected: verona});
        press("ArrowUp");
        expect(previous.select).toHaveBeenCalledExactlyOnceWith(denmark);
    });

    it("stay at the last channel, and go from the first to the filter", () => {
        const last = mount({selected: verona});
        expect(press("ArrowDown")).toBe(true);
        expect(last.select).not.toHaveBeenCalled();
        expect(document.activeElement).toBe(document.body);
        rendered!.dispose();

        const first = mount({selected: denmark});
        press("ArrowUp");
        expect(first.select).not.toHaveBeenCalled();
        expect(document.activeElement).toBe(first.filter);
        // Back to the open channel, not to the one after it.
        press("ArrowDown");
        expect(first.focus_row).toHaveBeenCalledExactlyOnceWith(9);
        expect(first.select).not.toHaveBeenCalled();
    });
});

it("leaves the arrow keys to radio buttons", () => {
    const {dialog, select, set_tab} = mount({selected: denmark});
    dialog.querySelector<HTMLInputElement>("input[type='radio']")!.focus();
    for (const key of ["ArrowUp", "ArrowDown", "ArrowLeft", "ArrowRight"]) {
        expect(press(key)).toBe(false);
    }
    expect(select).not.toHaveBeenCalled();
    expect(set_tab).not.toHaveBeenCalled();
});

describe("Left and Right", () => {
    it("go through the lists, and stop at the ends", () => {
        const {set_tab} = mount({tab: "available"});
        expect(press("ArrowRight")).toBe(true);
        expect(set_tab).toHaveBeenLastCalledWith("all");
        press("ArrowLeft");
        expect(set_tab).toHaveBeenLastCalledWith("subscribed");
        rendered!.dispose();

        const last = mount({tab: "all"});
        expect(press("ArrowRight")).toBe(true);
        expect(last.set_tab).not.toHaveBeenCalled();
        rendered!.dispose();
        const first = mount({tab: "subscribed"});
        expect(press("ArrowLeft")).toBe(true);
        expect(first.set_tab).not.toHaveBeenCalled();
    });

    it("do nothing for guests, who have one list", () => {
        const {set_tab} = mount({
            state: {users: {11: make_user({user_id: 11, role: ROLE_GUEST})}},
        });
        expect(press("ArrowRight")).toBe(false);
        expect(set_tab).not.toHaveBeenCalled();
    });
});

describe("the letters", () => {
    it("toggle and view the open channel", () => {
        const {on_toggle} = mount({selected: denmark});
        expect(press("S", {shiftKey: true})).toBe(true);
        expect(on_toggle).toHaveBeenCalledExactlyOnceWith(denmark);
        expect(press("V", {shiftKey: true})).toBe(true);
        expect(window.location.hash).toMatch(/^#narrow\/channel\/9-Denmark/);
    });

    it("do nothing while no channel is open", () => {
        const {on_toggle} = mount();
        expect(press("S", {shiftKey: true})).toBe(false);
        expect(on_toggle).not.toHaveBeenCalled();
        expect(press("V", {shiftKey: true})).toBe(false);
        expect(window.location.hash).toBe("");
    });

    it("start a new channel, for those who may create one", () => {
        const realm_of = (creators: number): AppState["realm"] => ({
            ...make_app_state().realm,
            realm_can_create_public_channel_group: creators,
            realm_can_create_private_channel_group: system_group_ids.nobody,
            realm_can_create_web_public_channel_group: system_group_ids.nobody,
        });
        const user_groups = {
            ...make_system_group("nobody"),
            ...make_system_group("everyone", {members: [11]}),
        };
        mount({state: {realm: realm_of(system_group_ids.everyone), user_groups}});
        expect(press("n")).toBe(true);
        expect(window.location.hash).toBe("#channels/new");
        rendered!.dispose();

        window.location.hash = "";
        mount({state: {realm: realm_of(system_group_ids.nobody), user_groups}});
        expect(press("n")).toBe(false);
        expect(window.location.hash).toBe("");
    });
});

describe("the focus", () => {
    it("keeps the keys for what the user types in", () => {
        const {dialog, filter} = mount({selected: denmark});
        filter.focus();
        expect(press("ArrowLeft")).toBe(false);
        expect(press("n")).toBe(false);
        dialog.querySelector<HTMLInputElement>(".name")!.focus();
        expect(press("ArrowDown")).toBe(false);
        dialog.querySelector("button")!.focus();
        expect(press("ArrowDown")).toBe(true);
    });

    it("keeps the keys for a dialog over the overlay", () => {
        const {focus_row} = mount({selected: denmark});
        const confirmation = document.createElement("dialog");
        confirmation.open = true;
        const button = document.createElement("button");
        confirmation.append(button);
        document.body.append(confirmation);
        button.focus();
        expect(press("ArrowDown")).toBe(false);
        expect(focus_row).not.toHaveBeenCalled();
    });
});
