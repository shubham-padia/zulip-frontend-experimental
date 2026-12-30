import {flush} from "solid-js";
import {afterEach, describe, expect, it, vi} from "vitest";

import {ApiError} from "../../src/api/client.ts";
import type {GroupPermissionSettingConfig} from "../../src/api/register.ts";
import {remember_channel_settings_tab} from "../../src/channels/channel_settings_pane.tsx";
import {ChannelsOverlay} from "../../src/channels/channels_overlay.tsx";
import {request_folder_filter} from "../../src/channels/channels_route.ts";
import {hotkey_priority, register_hotkeys} from "../../src/hotkeys/hotkey_dispatcher.ts";
import {create_steps_to_view_before} from "../../src/routing/history_depth.ts";
import type {AppActions, AppState} from "../../src/state/types.ts";
import {find_by_name} from "../fixtures/accessible_name.ts";
import {make_app_state} from "../fixtures/app_state.ts";
import {press_esc_in_dialog, stub_dialog_api} from "../fixtures/dialog.ts";
import {make_channel, make_channel_info} from "../fixtures/example_channel.ts";
import {make_channel_folder} from "../fixtures/example_channel_folder.ts";
import {make_system_group, make_user_group} from "../fixtures/example_group.ts";
import {make_user} from "../fixtures/example_user.ts";
import {set_touch_screen, stub_media_queries} from "../fixtures/media_query.ts";
import {
    can_change_rule,
    choose_holder,
    permission_rule,
    rule_text,
} from "../fixtures/permission_rule.ts";
import {stub_popover_api} from "../fixtures/popover.ts";
import type {RenderedApp} from "../fixtures/render_with_app.tsx";
import {render_with_app} from "../fixtures/render_with_app.tsx";
import {requests_of, stub_fetch_sequence, success} from "../fixtures/server_payloads.ts";
import {choose_dropdown_option} from "../fixtures/settings_dropdown.ts";

let rendered: RenderedApp | undefined;

afterEach(async () => {
    rendered?.dispose();
    rendered = undefined;
    window.location.hash = "";
    vi.unstubAllGlobals();
    await next_task();
});

async function next_task(): Promise<void> {
    await new Promise((resolve) => {
        setTimeout(resolve, 0);
    });
}

async function go_to(hash: string): Promise<void> {
    window.location.hash = hash;
    await next_task();
    flush();
}

function overlay_state(fields: Partial<AppState> = {}): AppState {
    return make_app_state({
        channels: {
            9: make_channel({
                stream_id: 9,
                name: "Denmark",
                color: "#76ce90",
                subscriber_count: 12,
                description: "Hamlet's **home**",
                rendered_description: "<p>Hamlet's <strong>home</strong></p>",
            }),
        },
        unsubscribed_channels: {
            11: make_channel_info({stream_id: 11, name: "Scotland", subscriber_count: 1}),
            12: make_channel_info({stream_id: 12, name: "Rome", invite_only: true}),
        },
        ...fields,
    });
}

async function render_overlay(
    hash: string,
    options: {state?: AppState; actions?: Partial<AppActions>} = {},
): Promise<RenderedApp> {
    stub_popover_api();
    window.location.hash = "#narrow/channel/9-Denmark";
    await next_task();
    rendered = render_with_app(() => <ChannelsOverlay />, {
        state: options.state ?? overlay_state(),
        ...(options.actions !== undefined && {actions: options.actions}),
    });
    await go_to(hash);
    return rendered;
}

function rows(container: HTMLElement): string[] {
    return [...container.querySelectorAll(".channel-directory-name, .channel-side-name")].map(
        (name) => name.textContent,
    );
}

function row(container: HTMLElement, stream_id: number): HTMLElement {
    return container.querySelector(`[data-stream-id="${CSS.escape(String(stream_id))}"]`)!;
}

// What a menu above the list offers, and which of it is chosen.
function menu_choices(container: HTMLElement, menu: string): string[] {
    const menu_button = container.querySelector<HTMLButtonElement>(menu)!;
    menu_button.click();
    flush();
    const labels = [...container.querySelectorAll(":scope .view-menu .popover-choice-label")].map(
        (label) => label.textContent,
    );
    menu_button.click();
    flush();
    return labels;
}

function choose(container: HTMLElement, menu: string, label: string): void {
    container.querySelector<HTMLButtonElement>(menu)!.click();
    flush();
    [...container.querySelectorAll<HTMLButtonElement>(":scope .view-menu .popover-choice")]
        .find((choice) => choice.textContent === label)!
        .click();
    flush();
}

function chosen(container: HTMLElement, menu: string): string | undefined {
    return container.querySelector(menu)?.textContent;
}

function button(container: HTMLElement, stream_id: number): HTMLButtonElement {
    return row(container, stream_id).querySelector(".channel-directory-subscribe")!;
}

it("outlines each button on a touch screen, which has no hover to show it", async () => {
    for (const is_touch_screen of [true, false]) {
        stub_media_queries(400);
        set_touch_screen(is_touch_screen);
        const {container} = await render_overlay("#channels/all");
        const outlined = [9, 11].map((stream_id) =>
            button(container, stream_id).classList.contains("action-button-secondary"),
        );
        expect(outlined).toEqual([is_touch_screen, true]);
        rendered!.dispose();
    }
});

describe("ChannelsOverlay", () => {
    it("opens at the overlay's URLs and goes back to the view behind it", async () => {
        const {container} = await render_overlay("#feed");
        expect(container.querySelector(".channels-overlay")).toBeNull();

        await go_to("#channels/subscribed");
        const dialog = container.querySelector("dialog")!;
        expect(dialog.open).toBe(true);
        expect(dialog.getAttribute("aria-labelledby")).toBe(
            container.querySelector(".channels-overlay-title")!.id,
        );
        expect(rows(container)).toEqual(["Denmark"]);
        expect(document.activeElement).toBe(
            container.querySelector(":scope .channel-directory .filter-field-input"),
        );

        container.querySelector<HTMLButtonElement>(".channels-overlay-close")!.click();
        await next_task();
        flush();
        expect(window.location.hash).toBe("#feed");
        expect(container.querySelector(".channels-overlay")).toBeNull();
    });

    it("shows the page before on Android's Back, and closes on the last", async () => {
        stub_dialog_api();
        window.history.replaceState(null, "", "#feed");
        rendered = render_with_app(
            () => {
                create_steps_to_view_before();
                return <ChannelsOverlay />;
            },
            {state: overlay_state()},
        );
        const {container} = rendered;
        await go_to("#channels/subscribed");
        await go_to("#channels/9/Denmark/general");
        const dialog = container.querySelector("dialog")!;
        // The browser may close the dialog itself.
        press_esc_in_dialog(dialog);
        dialog.close();
        await vi.waitFor(() => {
            flush();
            expect(window.location.hash).toBe("#channels/subscribed");
            expect(dialog.open).toBe(true);
        });
        press_esc_in_dialog(dialog);
        await vi.waitFor(() => {
            flush();
            expect(container.querySelector("dialog")).toBeNull();
        });
        expect(window.location.hash).toBe("#feed");
    });

    it("closes on Esc and on a click outside the panel", async () => {
        const {container} = await render_overlay("#channels/all");
        // The compose box's Esc, at a lower priority, does not run.
        const compose_escape = vi.fn(() => true);
        const remove = register_hotkeys({
            keys: ["Escape"],
            priority: hotkey_priority.compose,
            while_typing: true,
            run: compose_escape,
        });
        const filter = container.querySelector<HTMLInputElement>(
            ":scope .channel-directory .filter-field-input",
        )!;
        filter.focus();
        const escape = new KeyboardEvent("keydown", {
            key: "Escape",
            code: "Escape",
            bubbles: true,
            cancelable: true,
        });
        filter.dispatchEvent(escape);
        remove();
        expect(escape.defaultPrevented).toBe(true);
        expect(compose_escape).not.toHaveBeenCalled();
        await next_task();
        flush();
        expect(window.location.hash).toBe("#narrow/channel/9-Denmark");

        // The dialog's own cancel event closes it too.
        await go_to("#channels/all");
        const cancel = new Event("cancel", {cancelable: true});
        container.querySelector("dialog")!.dispatchEvent(cancel);
        expect(cancel.defaultPrevented).toBe(true);
        await next_task();
        flush();
        expect(window.location.hash).toBe("#narrow/channel/9-Denmark");

        await go_to("#channels/all");
        container.querySelector<HTMLElement>(".channel-directory-tools")!.click();
        expect(container.querySelector("dialog")).not.toBeNull();
        container.querySelector("dialog")!.click();
        await next_task();
        flush();
        expect(container.querySelector("dialog")).toBeNull();
    });

    it("shows each tab's channels, with links to their settings", async () => {
        const {container} = await render_overlay("#channels/all");
        expect(rows(container)).toEqual(["Denmark", "Rome", "Scotland"]);
        const current = container.querySelector(".line-tab[aria-current='page']");
        expect(current?.textContent).toBe("All 3");
        expect(row(container, 11).querySelector("a")?.getAttribute("href")).toBe(
            "#channels/11/Scotland/personal",
        );
        // The description is the server's HTML.
        expect(
            row(container, 9).querySelector(":scope .channel-directory-description strong")
                ?.textContent,
        ).toBe("home");
        expect(row(container, 9).querySelector(".channel-directory-subscribers")?.textContent).toBe(
            "12 subscribers",
        );
        expect(
            row(container, 11).querySelector(".channel-directory-subscribers")?.textContent,
        ).toBe("1 subscriber");
        expect(row(container, 9).textContent).toContain("Subscribed");
        expect(row(container, 11).textContent).not.toContain("Subscribed");
        expect(row(container, 12).querySelector(".zulip-icon-lock")).not.toBeNull();

        await go_to("#channels/available");
        expect(rows(container)).toEqual(["Scotland"]);
        expect(container.querySelector(".line-tab[aria-current='page']")?.textContent).toBe(
            "Available 1",
        );
    });

    it("filters by name and description", async () => {
        const {container} = await render_overlay("#channels/all");
        const filter = container.querySelector<HTMLInputElement>(
            ":scope .channel-directory .filter-field-input",
        )!;
        filter.value = "HOME";
        filter.dispatchEvent(new Event("input", {bubbles: true}));
        flush();
        expect(rows(container)).toEqual(["Denmark"]);
        filter.value = "nothing";
        filter.dispatchEvent(new Event("input", {bubbles: true}));
        flush();
        expect(container.querySelector(".channels-overlay-empty-message")?.textContent).toBe(
            "No channels match your filter.",
        );
    });

    it("sorts by name, subscribers or weekly traffic, and shows the traffic", async () => {
        const state = overlay_state();
        state.unsubscribed_channels[12]!.stream_weekly_traffic = 30;
        state.unsubscribed_channels[11]!.subscriber_count = 5;
        const {container} = await render_overlay("#channels/all", {state});
        const menu = ".channel-directory-sort";
        expect(chosen(container, menu)).toBe("Sort by name");
        choose(container, menu, "Sort by number of subscribers");
        expect(rows(container)).toEqual(["Denmark", "Scotland", "Rome"]);
        expect(chosen(container, menu)).toBe("Sort by number of subscribers");
        choose(container, menu, "Sort by estimated weekly traffic");
        expect(rows(container)[0]).toBe("Rome");
        choose(container, menu, "Sort by name");
        expect(rows(container)).toEqual(["Denmark", "Rome", "Scotland"]);
        expect(row(container, 12).textContent).toContain("30 messages per week");
        expect(row(container, 11).textContent).toContain("New");
    });

    it("opens the subscribers from their count", async () => {
        const {container} = await render_overlay("#channels/all");
        row(container, 9).querySelector<HTMLElement>(".channel-directory-subscribers")!.click();
        expect(window.location.hash).toBe("#channels/9/Denmark/subscribers");
        remember_channel_settings_tab("personal");
    });

    it("names a new channel after the search", async () => {
        const state = overlay_state();
        state.user_groups[14] = make_user_group({id: 14, name: "role:members", members: [11]});
        const {container} = await render_overlay("#channels/all", {state});
        const search = container.querySelector<HTMLInputElement>(
            ":scope .channel-directory .filter-field-input",
        )!;
        search.value = " Elsinore ";
        search.dispatchEvent(new InputEvent("input", {bubbles: true}));
        flush();
        await go_to("#channels/new");
        expect(
            container.querySelector<HTMLInputElement>(":scope .create-channel-form input")?.value,
        ).toBe("Elsinore");
    });

    it("subscribes at once, and settles with the server's event", async () => {
        const {container, actions, update} = await render_overlay("#channels/available");
        button(container, 11).click();
        flush();
        expect(actions.calls).toEqual([["subscribe_to_channel", 11]]);
        expect(button(container, 11).textContent).toBe("Unsubscribe");
        expect(button(container, 11).getAttribute("aria-busy")).toBe("true");
        expect(button(container, 11).disabled).toBe(true);

        update((draft) => {
            Reflect.deleteProperty(draft.unsubscribed_channels, 11);
            draft.channels[11] = make_channel({stream_id: 11, name: "Scotland"});
        });
        // The row stays in the tab until the user leaves it.
        expect(rows(container)).toEqual(["Scotland"]);
        expect(window.location.hash).toBe("#channels/available");
        expect(button(container, 11).textContent).toBe("Unsubscribe");
        expect(button(container, 11).disabled).toBe(false);
        expect(button(container, 11).hasAttribute("aria-busy")).toBe(false);

        await go_to("#channels/subscribed");
        expect(rows(container)).toEqual(["Denmark", "Scotland"]);
        button(container, 9).click();
        flush();
        expect(actions.calls.at(-1)).toEqual(["unsubscribe_from_channel", 9]);
        expect(button(container, 9).textContent).toBe("Subscribe");
    });

    it("asks before unsubscribing from a private channel for good", async () => {
        stub_dialog_api();
        stub_popover_api();
        const state = overlay_state();
        state.user_groups[9] = make_user_group({id: 9, name: "role:nobody", members: []});
        state.channels[9] = make_channel({
            stream_id: 9,
            name: "Denmark",
            invite_only: true,
            subscriber_count: 2,
            can_subscribe_group: 9,
            can_add_subscribers_group: {direct_members: [], direct_subgroups: []},
        });
        const {container, actions, update} = await render_overlay("#channels/subscribed", {state});
        const paragraphs = (): string[] =>
            [...container.querySelectorAll(":scope .dialog-body p")].map(
                (paragraph) => paragraph.textContent,
            );
        button(container, 9).click();
        flush();
        expect(actions.calls).toEqual([]);
        expect(paragraphs()).toEqual([
            "Once you leave this channel, you will not be able to rejoin.",
        ]);
        update((draft) => {
            draft.channels[9]!.subscriber_count = 1;
        });
        expect(paragraphs()).toEqual([
            "Once you leave this channel, you will not be able to rejoin.",
            "Your organization will lose access to content in this channel, and nobody will be able to subscribe to it in the future.",
        ]);
        container
            .querySelector<HTMLButtonElement>(":scope .settings-dialog button[type='submit']")!
            .click();
        await next_task();
        flush();
        expect(actions.calls).toEqual([["unsubscribe_from_channel", 9]]);
        expect(container.querySelector(".settings-dialog")).toBeNull();
    });

    it("puts the button back and explains when a request fails", async () => {
        const {container} = await render_overlay("#channels/all", {
            actions: {
                async subscribe_to_channel() {
                    await Promise.resolve();
                    throw new ApiError({
                        msg: "Unable to access channel (Scotland).",
                        code: "BAD_REQUEST",
                        http_status: 400,
                    });
                },
                async unsubscribe_from_channel() {
                    await Promise.resolve();
                    throw new TypeError("Failed to fetch");
                },
            },
        });
        button(container, 11).click();
        await next_task();
        flush();
        expect(button(container, 11).textContent).toBe("Subscribe");
        expect(container.querySelector("[role='alert']")?.textContent).toBe(
            "Error subscribing: Unable to access channel (Scotland).",
        );
        button(container, 9).click();
        await next_task();
        flush();
        expect(button(container, 9).textContent).toBe("Unsubscribe");
        expect(container.querySelector("[role='alert']")?.textContent).toBe(
            "Error unsubscribing: Could not reach the Zulip server.",
        );
    });

    it("only lets the user subscribe where they may", async () => {
        const {container, update} = await render_overlay("#channels/all");
        expect(button(container, 12).disabled).toBe(true);
        expect(button(container, 12).dataset["tooltip"]).toBe(
            "You do not have permission to subscribe to this channel.",
        );
        update((draft) => {
            draft.unsubscribed_channels[12]!.can_subscribe_group = {
                direct_members: [11],
                direct_subgroups: [],
            };
        });
        expect(button(container, 12).disabled).toBe(false);
    });

    it("updates live as channels change", async () => {
        const {container, update} = await render_overlay("#channels/all");
        update((draft) => {
            draft.unsubscribed_channels[13] = make_channel_info({stream_id: 13, name: "Athens"});
            draft.unsubscribed_channels[11]!.subscriber_count = 2;
            Reflect.deleteProperty(draft.unsubscribed_channels, 12);
        });
        expect(rows(container)).toEqual(["Athens", "Denmark", "Scotland"]);
        expect(
            row(container, 11).querySelector(".channel-directory-subscribers")?.textContent,
        ).toBe("2 subscribers");
    });

    it("shows a channel from a link to its settings", async () => {
        const {container} = await render_overlay("#channels/11/Scotland/general");
        expect(chosen(container, ".channel-side-tab")).toBe("All3");
        expect(row(container, 11).querySelector("a")?.getAttribute("aria-current")).toBe("true");
        expect(document.activeElement).toBe(row(container, 11).querySelector("a"));
    });

    it("keeps the list when someone else unsubscribes the user", async () => {
        const {container, update} = await render_overlay("#channels/9/Denmark/general");
        const current_tab = (): string | undefined =>
            container.querySelector(":scope .channel-side-tab .channel-list-menu-label")
                ?.textContent;
        expect(current_tab()).toBe("Subscribed");
        update((draft) => {
            draft.unsubscribed_channels[9] = make_channel_info({stream_id: 9, name: "Denmark"});
            Reflect.deleteProperty(draft.channels, 9);
        });
        expect(current_tab()).toBe("Subscribed");
        expect(rows(container)).toEqual(["Denmark"]);
        // Another tab lists only its own channels.
        await go_to("#channels/subscribed");
        expect(rows(container)).toEqual(["Denmark"]);
        expect(button(container, 9).textContent).toBe("Subscribe");
        await go_to("#channels/available");
        await go_to("#channels/subscribed");
        expect(rows(container)).toEqual([]);
    });

    it("drops a channel that the user could not subscribe to again", async () => {
        const {container, update} = await render_overlay("#channels/subscribed");
        update((draft) => {
            draft.unsubscribed_channels[9] = make_channel_info({
                stream_id: 9,
                name: "Denmark",
                invite_only: true,
            });
            Reflect.deleteProperty(draft.channels, 9);
        });
        expect(rows(container)).toEqual([]);
    });

    it("explains empty tabs", async () => {
        const {container} = await render_overlay("#channels/subscribed", {
            state: overlay_state({channels: {}}),
        });
        expect(container.querySelector(".channels-overlay-empty-message")?.textContent).toBe(
            "You are not subscribed to any channels.",
        );
        expect(container.querySelector(".channels-overlay-empty-link")?.getAttribute("href")).toBe(
            "#channels/all",
        );
    });

    it("shows guests only their own channels", async () => {
        const state = overlay_state();
        state.users[11] = make_user({user_id: 11, is_guest: true});
        const {container} = await render_overlay("#channels/subscribed", {state});
        const disabled = [...container.querySelectorAll(".line-tab[aria-disabled]")];
        expect(disabled.map((tab) => tab.textContent)).toEqual(["Available", "All"]);
        expect(disabled.some((tab) => tab.hasAttribute("href"))).toBe(false);
        // Other lists and channels lead to the user's own.
        for (const hash of ["#channels/all", "#channels/available", "#channels/11/Scotland"]) {
            await go_to(hash);
            await go_to(window.location.hash);
            expect(window.location.hash).toBe("#channels/subscribed");
            expect(rows(container)).toEqual(["Denmark"]);
            expect(row(container, 9).classList.contains("is-highlighted")).toBe(false);
        }
        await go_to("#channels/9/Denmark/general");
        expect(window.location.hash).toBe("#channels/9/Denmark/general");
    });

    describe("creating a channel", () => {
        // Iago (11) is in the members' group 14, which may create
        // public and private channels.
        function creator_state(): AppState {
            const state = overlay_state();
            state.user_groups[14] = make_user_group({id: 14, name: "role:members", members: [11]});
            return state;
        }

        function type(input: HTMLInputElement, value: string): void {
            input.value = value;
            input.dispatchEvent(new Event("input", {bubbles: true}));
            flush();
        }

        function inputs(container: HTMLElement): HTMLInputElement[] {
            return [...container.querySelectorAll<HTMLInputElement>(".field-input")];
        }

        function submit(container: HTMLElement): void {
            container
                .querySelector("form")!
                .dispatchEvent(new Event("submit", {bubbles: true, cancelable: true}));
            flush();
        }

        function choose_purpose(container: HTMLElement, purpose: string): void {
            container
                .querySelector<HTMLInputElement>(
                    `input[type='radio'][value='${CSS.escape(purpose)}']`,
                )!
                .click();
            flush();
        }

        function access_select(container: HTMLElement): HTMLSelectElement {
            return container.querySelector<HTMLSelectElement>(
                ":scope .create-channel-access select",
            )!;
        }

        function choose_access(container: HTMLElement, privacy: string): void {
            const select = access_select(container);
            select.value = privacy;
            select.dispatchEvent(new Event("change", {bubbles: true}));
            flush();
        }

        function open_advanced(container: HTMLElement): void {
            container.querySelector<HTMLButtonElement>(".create-channel-advanced-toggle")!.click();
            flush();
        }

        function add_subscriber(container: HTMLElement, name: string): void {
            const input = container.querySelector<HTMLInputElement>(".member-pill-input")!;
            type(input, name);
            input.dispatchEvent(
                new KeyboardEvent("keydown", {key: "Enter", bubbles: true, cancelable: true}),
            );
            flush();
        }

        it("adds the subscribers of a #channel", async () => {
            const state = creator_state();
            state.channel_subscribers[9] = {status: "loaded", subscribed: {8: true, 11: true}};
            const {container, actions} = await render_overlay("#channels/new", {state});
            type(inputs(container)[0]!, "Elsinore");
            const input = container.querySelector<HTMLInputElement>(".member-pill-input")!;
            input.focus();
            type(input, "#den");
            input.dispatchEvent(
                new KeyboardEvent("keydown", {key: "Enter", bubbles: true, cancelable: true}),
            );
            await next_task();
            flush();
            expect(actions.calls).toContainEqual(["load_channel_subscribers", 9]);
            expect(
                [...container.querySelectorAll(".member-table-name")].map((row) => row.textContent),
            ).toEqual(["Iago(you)", "King Hamlet"]);
        });

        it("takes the focus to the name when the overlay opens on it", async () => {
            const {container} = await render_overlay("#channels/new", {state: creator_state()});
            expect(inputs(container)[0]!.autofocus).toBe(true);
        });

        it("opens at its start, though the name has the focus", async () => {
            // A browser scrolls to what gets the focus.
            const scroll = (event: FocusEvent): void => {
                if (event.target instanceof Element) {
                    event.target.closest(".create-channel-page")!.scrollTop = 40;
                }
            };
            document.addEventListener("focusin", scroll);
            const {container} = await render_overlay("#channels/new", {state: creator_state()});
            expect(document.activeElement).toBe(inputs(container)[0]);
            expect(container.querySelector(".create-channel-page")!.scrollTop).toBe(0);
            document.removeEventListener("focusin", scroll);
        });

        it("offers to create the channel that a search did not find", async () => {
            const {container} = await render_overlay("#channels/all", {state: creator_state()});
            const create = (): Element | null =>
                container.querySelector(":scope .channel-directory-create-searched");
            const filter = container.querySelector<HTMLInputElement>(
                ":scope .channel-directory .filter-field-input",
            )!;
            type(filter, "Denm");
            expect(create()).toBeNull();
            type(filter, "castles");
            expect(create()?.textContent).toBe("Create “castles”");
            expect(create()?.getAttribute("href")).toBe("#channels/new");
        });

        it("is offered only to users who may create channels", async () => {
            const {container} = await render_overlay("#channels/new");
            // Others see their channels, as in the web app.
            expect(container.querySelector("form")).toBeNull();
            expect(container.querySelector('a[href="#channels/new"]')).toBeNull();
            expect(rows(container)).toEqual(["Denmark"]);
            expect(
                container.querySelector<HTMLElement>(
                    ":scope .channel-directory-header [data-tooltip]",
                )?.dataset["tooltip"],
            ).toBe("You do not have permission to create channels.");
        });

        it("creates the channel and then opens it", async () => {
            const {container, actions, update} = await render_overlay("#channels/all", {
                state: creator_state(),
            });
            const create = container.querySelector('a[href="#channels/new"]')!;
            expect(create.getAttribute("href")).toBe("#channels/new");
            await go_to("#channels/new");
            expect(container.querySelector(".channels-overlay-title")?.textContent).toBe(
                "Create channel",
            );
            const name = container.querySelector<HTMLInputElement>("input.field-input")!;
            const description = container.querySelector<HTMLTextAreaElement>("textarea")!;
            expect(document.activeElement).toBe(name);
            expect(name.maxLength).toBe(60);
            expect(description.maxLength).toBe(1024);

            type(name, " Elsinore ");
            // Enter goes on instead of creating the channel.
            name.dispatchEvent(
                new KeyboardEvent("keydown", {key: "Enter", bubbles: true, cancelable: true}),
            );
            expect(document.activeElement).toBe(description);
            description.value = "The castle";
            description.dispatchEvent(new Event("input", {bubbles: true}));
            choose_access(container, "private");
            const button = container.querySelector<HTMLButtonElement>(
                ":scope .create-channel-form .action-button-primary",
            )!;
            expect(button.textContent).toBe("Create channel");

            // The creator to start with.
            const pills = (): string[] =>
                [...container.querySelectorAll(".pill-name")].map((pill) => pill.textContent);
            expect(pills()).toEqual(["Iago"]);
            add_subscriber(container, "Othello");
            expect(pills()).toEqual(["Iago", "Othello, the Moor of Venice"]);
            // Each person has a pill, so there is no list of them.
            expect(container.querySelector(".member-table-name")).toBeNull();

            // An Enter with nobody typed creates the channel.
            container
                .querySelector(".member-pill-input")!
                .dispatchEvent(new KeyboardEvent("keydown", {key: "Enter", bubbles: true}));
            flush();
            expect(actions.calls).toEqual([
                [
                    "create_channel",
                    {
                        name: "Elsinore",
                        description: "The castle",
                        invite_only: true,
                        is_web_public: false,
                        history_public_to_subscribers: true,
                        principals: [11, 12],
                        announce: false,
                        is_default_stream: false,
                        group_settings: {
                            can_administer_channel_group: {
                                direct_members: [11],
                                direct_subgroups: [],
                            },
                            can_create_topic_group: 15,
                            can_send_message_group: 15,
                        },
                    },
                ],
            ]);
            expect(button.textContent).toBe("Creating channel…");
            expect(button.disabled).toBe(true);

            update((draft) => {
                draft.channels[30] = make_channel({stream_id: 30, name: "Elsinore"});
            });
            await next_task();
            flush();
            expect(window.location.hash).toBe("#narrow/channel/30-Elsinore");
            expect(container.querySelector("dialog")).toBeNull();
        });

        it("shows the settings of a channel the user did not subscribe to", async () => {
            const state = creator_state();
            state.users[11] = {...state.users[11]!, role: 200};
            const {container, update} = await render_overlay("#channels/new", {state});
            type(inputs(container)[0]!, "Elsinore");
            container.querySelector<HTMLButtonElement>(".pill-remove")!.click();
            flush();
            add_subscriber(container, "Othello");
            submit(container);
            update((draft) => {
                draft.unsubscribed_channels[30] = make_channel_info({
                    stream_id: 30,
                    name: "Elsinore",
                });
            });
            await next_task();
            flush();
            expect(window.location.hash).toBe("#channels/30/Elsinore/general");
            const banner = (): Element | null =>
                container.querySelector(":scope .channel-settings .settings-banner");
            expect(banner()!.textContent).toBe("Channel #Elsinore created!");
            expect(banner()!.querySelector("a")!.getAttribute("href")).toBe(
                "#narrow/channel/30-Elsinore",
            );
            await go_to("#channels/9/Denmark/general");
            await go_to("#channels/30/Elsinore/general");
            expect(banner()).toBeNull();
        });

        it("lets a private channel hide its history from new subscribers", async () => {
            const {container, actions} = await render_overlay("#channels/new", {
                state: creator_state(),
            });
            const history = (): HTMLInputElement | null =>
                container.querySelector<HTMLInputElement>("input[type='checkbox']");
            // A public channel's history is always public.
            expect(history()).toBeNull();
            choose_access(container, "private");
            expect(history()?.checked).toBe(true);
            expect(history()?.closest(".settings-checkbox")?.textContent).toContain(
                "Subscribers can view messages sent before they joined",
            );
            history()!.click();
            flush();

            type(inputs(container)[0]!, "Elsinore");
            submit(container);
            expect(actions.calls).toEqual([
                [
                    "create_channel",
                    expect.objectContaining({
                        invite_only: true,
                        history_public_to_subscribers: false,
                    }),
                ],
            ]);
        });

        it("waits for a subscriber's half-typed name", async () => {
            const {container, actions} = await render_overlay("#channels/new", {
                state: creator_state(),
            });
            type(inputs(container)[0]!, "Elsinore");
            const subscribers = container.querySelector<HTMLInputElement>(".member-pill-input")!;
            subscribers.focus();
            type(subscribers, "Oth");
            subscribers.blur();
            flush();
            expect(subscribers.value).toBe("Oth");
            expect(subscribers.ariaInvalid).toBe("true");
            submit(container);
            expect(actions.calls).toEqual([]);
            type(subscribers, "");
            submit(container);
            expect(actions.calls.map(([name]) => name)).toEqual(["create_channel"]);
        });

        it("protects a private channel's history only while everyone starts topics", async () => {
            const state = creator_state();
            state.user_groups[2] = make_user_group({
                id: 2,
                name: "role:everyone",
                is_system_group: true,
            });
            state.realm.server_supported_permission_settings = {
                realm: {},
                group: {},
                stream: {
                    can_create_topic_group: {
                        require_system_group: false,
                        allow_internet_group: false,
                        allow_nobody_group: true,
                        allow_everyone_group: true,
                        allowed_system_groups: [],
                        default_group_name: "role:everyone",
                    },
                },
            };
            const {container} = await render_overlay("#channels/new", {state});
            container.querySelector<HTMLElement>(".create-channel-advanced-toggle")!.click();
            choose_access(container, "private");
            const history = (): HTMLInputElement =>
                container.querySelector<HTMLInputElement>("input[type='checkbox']")!;
            const topics = (): HTMLElement =>
                permission_rule(container, "Who can start new topics");
            expect(history().disabled).toBe(false);
            history().click();
            flush();
            expect(can_change_rule(topics())).toBe(false);
            // A public channel's history is never protected.
            choose_access(container, "public");
            expect(can_change_rule(topics())).toBe(true);
            choose_access(container, "private");
            expect(history().checked).toBe(true);

            choose_holder(topics(), "Nobody");
            expect(history().disabled).toBe(true);
        });

        it("puts the channel in a folder, at first the one of the URL", async () => {
            const state = creator_state();
            state.channel_folders = {
                1: make_channel_folder({id: 1, name: "Countries", order: 1}),
                2: make_channel_folder({id: 2, name: "Plays", order: 2}),
            };
            const {container, actions} = await render_overlay("#channels/folders/2/new", {state});
            const button = container.querySelector<HTMLButtonElement>(
                ":scope .create-channel-form .settings-dropdown-button",
            )!;
            expect(button.textContent).toBe("Plays");
            choose_dropdown_option(button, "Countries");

            type(inputs(container)[0]!, "Elsinore");
            submit(container);
            expect(actions.calls).toEqual([
                ["create_channel", expect.objectContaining({folder_id: 1})],
            ]);
        });

        it("sets the channel's default language for code blocks", async () => {
            const state = creator_state();
            state.realm.zulip_feature_level = 530;
            const {container, actions} = await render_overlay("#channels/new", {state});
            open_advanced(container);
            const button = [
                ...container.querySelectorAll<HTMLButtonElement>(
                    ":scope .create-channel-form .settings-dropdown-button",
                ),
            ].at(-1)!;
            expect(button.textContent).toBe("No language set");
            choose_dropdown_option(button, "python");

            type(inputs(container)[0]!, "Elsinore");
            submit(container);
            expect(actions.calls).toEqual([
                [
                    "create_channel",
                    expect.objectContaining({default_code_block_language: "python"}),
                ],
            ]);
        });

        it("lets administrators make a public channel a default one", async () => {
            const state = creator_state();
            state.users[11]!.role = 200;
            const {container, actions, update} = await render_overlay("#channels/new", {state});
            const default_box = (): HTMLInputElement | undefined =>
                [...container.querySelectorAll<HTMLElement>(".settings-checkbox")]
                    .find((box) => box.textContent.includes("Default channel for new users"))
                    ?.querySelector("input") ?? undefined;
            default_box()!.click();
            flush();
            choose_access(container, "private");
            expect(default_box()!.disabled).toBe(true);
            expect(default_box()!.checked).toBe(false);
            choose_access(container, "public");

            type(inputs(container)[0]!, "Elsinore");
            submit(container);
            expect(actions.calls).toEqual([
                ["create_channel", expect.objectContaining({is_default_stream: true})],
            ]);

            update((draft) => {
                draft.users[11]!.role = 400;
            });
            expect(default_box()).toBeUndefined();
        });

        it("lets administrators turn on mobile notifications for subscribers", async () => {
            const state = creator_state();
            state.users[11]!.role = 200;
            state.realm.zulip_feature_level = 507;
            state.settings_data["realm_push_notifications_enabled"] = true;
            const {container, actions, update} = await render_overlay("#channels/new", {state});
            const push_box = (): HTMLInputElement | undefined =>
                [...container.querySelectorAll<HTMLElement>(".settings-checkbox")]
                    .find((box) =>
                        box.textContent.includes("Mobile push notifications enabled by default"),
                    )
                    ?.querySelector("input") ?? undefined;
            open_advanced(container);
            push_box()!.click();
            flush();
            type(inputs(container)[0]!, "Elsinore");
            submit(container);
            expect(actions.calls).toEqual([
                ["create_channel", expect.objectContaining({default_push_notifications: true})],
            ]);
            update((draft) => {
                draft.users[11]!.role = 400;
            });
            expect(push_box()).toBeUndefined();
        });

        it("announces a new channel where the organization does", async () => {
            const state = creator_state();
            state.settings_data = {realm_new_stream_announcements_stream_id: 9};
            const {container, actions} = await render_overlay("#channels/new", {state});
            // A private channel's first box is about its history.
            const announce = (): HTMLInputElement =>
                [...container.querySelectorAll<HTMLInputElement>("input[type='checkbox']")].at(-1)!;
            expect(announce().closest(".settings-checkbox")?.textContent).toContain(
                "Announce new channel in #Denmark",
            );
            expect(announce().checked).toBe(true);
            // A private channel is never announced.
            choose_access(container, "private");
            expect(announce().checked).toBe(false);
            expect(announce().disabled).toBe(true);
            choose_access(container, "public");
            expect(announce().checked).toBe(true);
            announce().click();
            flush();

            type(inputs(container)[0]!, "Elsinore");
            submit(container);
            expect(actions.calls).toEqual([
                ["create_channel", expect.objectContaining({invite_only: false, announce: false})],
            ]);
        });

        it("announces a public channel in an announcements channel the user can't see", async () => {
            const state = creator_state();
            state.settings_data = {realm_new_stream_announcements_stream_id: 40};
            const {container, actions} = await render_overlay("#channels/new", {state});
            expect(container.querySelector("input[type='checkbox']")).toBeNull();
            type(inputs(container)[0]!, "Elsinore");
            submit(container);
            expect(actions.calls).toEqual([
                ["create_channel", expect.objectContaining({announce: true})],
            ]);
        });

        it("sets the new channel's permissions, from the server's defaults", async () => {
            const state = creator_state();
            state.user_groups[2] = make_user_group({
                id: 2,
                name: "role:everyone",
                is_system_group: true,
            });
            state.user_groups[3] = make_user_group({
                id: 3,
                name: "role:administrators",
                is_system_group: true,
            });
            const config = (default_group_name: string): GroupPermissionSettingConfig => ({
                require_system_group: false,
                allow_internet_group: false,
                allow_nobody_group: true,
                allow_everyone_group: true,
                allowed_system_groups: [],
                default_group_name,
            });
            state.realm.server_supported_permission_settings = {
                realm: {},
                group: {},
                stream: {
                    can_send_message_group: config("role:everyone"),
                    can_administer_channel_group: config("channel_creator"),
                    // Only administrators may set who deletes messages.
                    can_delete_any_message_group: config("role:administrators"),
                },
            };
            const {container, actions} = await render_overlay("#channels/new", {state});
            const toggle = container.querySelector<HTMLButtonElement>(
                ".create-channel-advanced-toggle",
            )!;
            expect(toggle.getAttribute("aria-expanded")).toBe("false");
            expect(container.querySelector(".permission-rule")).toBeNull();
            toggle.click();
            flush();
            const posting = permission_rule(container, "Who can post to this channel");
            expect(
                [...container.querySelectorAll(".permission-rule")].map((rule) => rule_text(rule)),
            ).toEqual([
                "Everyone including guests can post to this channel.",
                "Iago can administer this channel. / 1 person / Also organization administrators",
            ]);
            choose_holder(posting, "Nobody");

            type(inputs(container)[0]!, "Elsinore");
            submit(container);
            expect(actions.calls).toEqual([
                [
                    "create_channel",
                    expect.objectContaining({
                        group_settings: {
                            can_send_message_group: {direct_members: [], direct_subgroups: []},
                            can_administer_channel_group: {
                                direct_members: [11],
                                direct_subgroups: [],
                            },
                        },
                    }),
                ],
            ]);
        });

        it("sets the topics policy, and for owners how long messages are kept", async () => {
            const advanced_state = (role: number): AppState => {
                const state = creator_state();
                state.realm.zulip_feature_level = 404;
                state.users[11] = {...state.users[11]!, role};
                state.user_groups[2] = make_user_group({
                    id: 2,
                    name: "role:everyone",
                    is_system_group: true,
                });
                state.settings_data = {
                    zulip_plan_is_not_limited: true,
                    realm_can_set_topics_policy_group: 14,
                    realm_message_retention_days: 30,
                };
                state.realm.server_supported_permission_settings = {
                    realm: {},
                    group: {},
                    stream: {
                        can_send_message_group: {
                            require_system_group: false,
                            allow_internet_group: false,
                            allow_nobody_group: true,
                            allow_everyone_group: true,
                            allowed_system_groups: [],
                            default_group_name: "role:everyone",
                        },
                    },
                };
                return state;
            };
            const choose = (select: HTMLSelectElement, value: string): void => {
                select.value = value;
                select.dispatchEvent(new Event("change", {bubbles: true}));
                flush();
            };

            const as_member = await render_overlay("#channels/new", {state: advanced_state(400)});
            open_advanced(as_member.container);
            expect(as_member.container.querySelector("#id_new_message_retention_days")).toBeNull();
            as_member.container.remove();

            const {container, actions, update} = await render_overlay("#channels/new", {
                state: advanced_state(100),
            });
            open_advanced(container);
            const retention = container.querySelector<HTMLSelectElement>(
                "#id_new_message_retention_days",
            )!;
            expect(retention.selectedOptions[0]!.textContent).toBe(
                "Organization default (30 days)",
            );
            // A plan without the setting says so beside it.
            const upgrade_tip = (): string | undefined =>
                retention.closest(".settings-field")!.querySelector(".settings-banner")
                    ?.textContent;
            expect(upgrade_tip()).toBeUndefined();
            update((draft) => {
                draft.settings_data["zulip_plan_is_not_limited"] = false;
            });
            expect(upgrade_tip()).toContain("Available on Zulip Cloud Standard.");
            expect(retention.disabled).toBe(true);
            update((draft) => {
                draft.settings_data["zulip_plan_is_not_limited"] = true;
            });
            choose(
                container.querySelector<HTMLSelectElement>("#id_new_topics_policy")!,
                "empty_topic_only",
            );
            choose(retention, "custom_period");
            type(inputs(container)[0]!, "Elsinore");
            submit(container);
            expect(container.querySelector("[role='alert']")!.textContent).toBe(
                "Enter a whole number of days above 0.",
            );
            type(
                container.querySelector<HTMLInputElement>("#id_new_message_retention_days_custom")!,
                "14",
            );
            expect(container.querySelector("[role='alert']")).toBeNull();
            submit(container);
            expect(actions.calls).toEqual([
                [
                    "create_channel",
                    expect.objectContaining({
                        topics_policy: "empty_topic_only",
                        message_retention_days: 14,
                    }),
                ],
            ]);
        });

        it("needs a subscriber, and asks before subscribing many", async () => {
            stub_dialog_api();
            stub_popover_api();
            const state = creator_state();
            state.user_groups[14]!.members = [11];
            for (let user_id = 101; user_id <= 149; user_id += 1) {
                state.users[user_id] = make_user({user_id, full_name: `Extra ${user_id}`});
                state.user_groups[14]!.members.push(user_id);
            }
            const {container, actions} = await render_overlay("#channels/new", {state});
            type(inputs(container)[0]!, "Elsinore");
            container.querySelector<HTMLButtonElement>(".pill-remove")!.click();
            flush();
            submit(container);
            const alert = (): string | undefined =>
                container.querySelector("[role='alert']")?.textContent;
            expect(alert()).toBe("You cannot create a channel with no subscribers.");

            const input = container.querySelector<HTMLInputElement>(".member-pill-input")!;
            input.focus();
            type(input, "everyone except");
            input.dispatchEvent(
                new KeyboardEvent("keydown", {key: "Enter", bubbles: true, cancelable: true}),
            );
            await next_task();
            flush();
            expect(container.querySelectorAll(".member-table-row")).toHaveLength(50);
            find_by_name(container, "Remove Iago(you)").click();
            flush();
            expect(alert()).toBeUndefined();
            expect(container.querySelector(".member-table-row-removed")?.textContent).toContain(
                "Iago",
            );
            find_by_name(container, "Add Iago(you)").click();
            flush();
            expect(container.querySelector(".member-table-row-removed")).toBeNull();
            submit(container);
            expect(actions.calls).toEqual([]);
            expect(container.querySelector(":scope .settings-dialog p")?.textContent).toBe(
                'Are you sure you want to create channel "Elsinore" and subscribe 50 users to it?',
            );
            container
                .querySelector<HTMLButtonElement>(":scope .settings-dialog button[type='submit']")!
                .click();
            await next_task();
            flush();
            expect(actions.calls).toEqual([
                ["create_channel", expect.objectContaining({name: "Elsinore"})],
            ]);
            expect(container.querySelector(".settings-dialog")).toBeNull();
        });

        it("checks the name before asking the server", async () => {
            const {container, actions} = await render_overlay("#channels/new", {
                state: creator_state(),
            });
            const [name] = inputs(container);
            submit(container);
            expect(container.querySelector(".field-note-text")?.textContent).toBe(
                "Choose a name for the new channel.",
            );
            expect(name!.getAttribute("aria-invalid")).toBe("true");
            // Names are unique regardless of case, and include channels
            // the user is not subscribed to.
            type(name!, "scotland");
            expect(container.querySelector(".field-note-text")?.textContent).toBe(
                "A channel with this name already exists.",
            );
            submit(container);
            type(name!, "Elsinore");
            expect(container.querySelector(".field-note-text")).toBeNull();
            expect(actions.calls).toEqual([]);
        });

        it("links to the channel that has the name, and renames an archived one", async () => {
            stub_dialog_api();
            stub_popover_api();
            const state = creator_state();
            state.user_groups[11] = make_user_group({
                id: 11,
                name: "role:administrators",
                members: [11],
            });
            state.users[11] = make_user({user_id: 11, full_name: "Iago", role: 200});
            state.archived_channels = {
                13: make_channel_info({stream_id: 13, name: "Old plans", is_archived: true}),
            };
            const {container, actions, update} = await render_overlay("#channels/new", {state});
            const fetch = stub_fetch_sequence([success({})]);
            const [name] = inputs(container);
            const error = (): Element | null => container.querySelector(".field-note-text");
            const link = (): string | null | undefined =>
                error()?.querySelector("a")?.getAttribute("href");
            type(name!, "scotland");
            expect(link()).toBe("#channels/11/Scotland/general");
            expect(container.querySelector("button.channel-name-conflict-link")).toBeNull();

            type(name!, "old plans");
            expect(error()?.textContent).toBe(
                "An archived channel with this name already exists. Rename it",
            );
            expect(link()).toBe("#channels/13/Old.20plans/general");
            container
                .querySelector<HTMLButtonElement>("button.channel-name-conflict-link")!
                .click();
            flush();
            const dialog = container.querySelector(".settings-dialog")!;
            expect(dialog.querySelector(".dialog-title")?.textContent).toBe(
                "Edit #Old plans (archived)",
            );
            type(dialog.querySelector<HTMLInputElement>("#change_stream_name")!, "Older plans");
            dialog.querySelector<HTMLButtonElement>("button[type='submit']")!.click();
            await next_task();
            flush();
            expect(requests_of(fetch)).toEqual([
                expect.objectContaining({method: "PATCH", path: "/streams/13"}),
            ]);
            expect(container.querySelector(".settings-dialog")).toBeNull();
            // The form to create the channel was not submitted.
            expect(actions.calls).toEqual([]);
            update((draft) => {
                draft.archived_channels[13]!.name = "Older plans";
            });
            expect(error()).toBeNull();
        });

        it("chooses the settings by what the channel is for", async () => {
            const state = creator_state();
            Object.assign(
                state.user_groups,
                make_system_group("moderators"),
                make_system_group("everyone"),
            );
            const {container, actions} = await render_overlay("#channels/new", {state});
            const chosen_purpose = (): string | undefined =>
                container.querySelector<HTMLInputElement>("input[type='radio']:checked")?.value;
            expect(chosen_purpose()).toBe("team");
            choose_purpose(container, "private_channel");
            expect(access_select(container).value).toBe("private");
            choose_access(container, "public");
            expect(chosen_purpose()).toBe("team");
            choose_purpose(container, "announcements");
            // Announcements may be private too.
            choose_access(container, "private");
            expect(chosen_purpose()).toBe("announcements");
            type(inputs(container)[0]!, "Elsinore");
            submit(container);
            expect(actions.calls).toEqual([
                [
                    "create_channel",
                    expect.objectContaining({
                        invite_only: true,
                        group_settings: {
                            can_administer_channel_group: {
                                direct_members: [11],
                                direct_subgroups: [],
                            },
                            can_create_topic_group: 15,
                            can_send_message_group: 12,
                        },
                    }),
                ],
            ]);
        });

        it("shows how the channel will look", async () => {
            stub_media_queries(1400);
            const state = creator_state();
            const {container} = await render_overlay("#channels/new", {state});
            const preview = (): HTMLElement =>
                container.querySelector<HTMLElement>(".new-channel-preview")!;
            const sidebar = (): (string | null)[] =>
                [...preview().querySelectorAll(":scope .new-channel-preview-row")].map(
                    (preview_row) => preview_row.textContent,
                );
            expect(sidebar()).toEqual(["Channel name", "Denmark"]);
            type(container.querySelector<HTMLInputElement>("input.field-input")!, "Elsinore");
            expect(sidebar()).toEqual(["Denmark", "Elsinore"]);
            expect(preview().textContent).toContain("1 subscriber");
            choose_access(container, "private");
            expect(preview().textContent).toContain("Requires permission to view and join");
        });

        it("shows the server's error", async () => {
            const {container} = await render_overlay("#channels/new", {
                state: creator_state(),
                actions: {
                    async create_channel() {
                        await Promise.resolve();
                        throw new ApiError({
                            msg: "Channel name is too long.",
                            code: "BAD_REQUEST",
                            http_status: 400,
                        });
                    },
                },
            });
            type(inputs(container)[0]!, "Elsinore");
            submit(container);
            await next_task();
            flush();
            expect(container.querySelector("[role='alert']")?.textContent).toBe(
                "Channel name is too long.",
            );
            expect(
                container.querySelector(":scope .create-channel-form .action-button-primary")
                    ?.textContent,
            ).toBe("Create channel");
        });

        it("goes to the name when a channel the user cannot see has it", async () => {
            const {container} = await render_overlay("#channels/new", {
                state: creator_state(),
                actions: {
                    async create_channel() {
                        await Promise.resolve();
                        throw new ApiError({
                            msg: "Kann auf Kanal (elsinore) nicht zugreifen.",
                            code: "BAD_REQUEST",
                            http_status: 400,
                        });
                    },
                },
            });
            const name = inputs(container)[0]!;
            type(name, "Elsinore");
            submit(container);
            submit(container);
            await next_task();
            flush();
            expect(container.querySelector(".field-note-text")?.textContent).toBe(
                "A channel with this name already exists.",
            );
            expect(container.querySelector(".create-channel-request-error")).toBeNull();
            expect(document.activeElement).toBe(name);
            type(name, "Elsinore castle");
            expect(container.querySelector(".field-note-text")).toBeNull();
        });

        it("offers web-public channels where the organization allows them", async () => {
            const state = creator_state();
            state.user_groups[11] = make_user_group({
                id: 11,
                name: "role:administrators",
                members: [11],
            });
            const {container, update} = await render_overlay("#channels/new", {state});
            const purposes = (): string[] =>
                [...container.querySelectorAll<HTMLInputElement>("input[type='radio']")].map(
                    (radio) => radio.value,
                );
            const values = (): string[] =>
                [...access_select(container).options].map((option) => option.value);
            expect(values()).toEqual(["public", "private", "web_public"]);
            expect(purposes()).toEqual([
                "team",
                "announcements",
                "questions",
                "private_channel",
                "web_public_channel",
            ]);
            update((draft) => {
                draft.realm.realm_enable_spectator_access = false;
            });
            expect(values()).toEqual(["public", "private"]);
            expect(purposes()).not.toContain("web_public_channel");
        });
    });
});

describe("the Channels overlay's folder filter", () => {
    it("filters by folder, and opens on the folder a menu asks for", async () => {
        const state = overlay_state();
        state.channel_folders = {
            1: make_channel_folder({id: 1, name: "Europe", order: 1}),
            2: make_channel_folder({id: 2, name: "Old", order: 2, is_archived: true}),
            // No channel that the user can see is in it.
            3: make_channel_folder({id: 3, name: "Unused", order: 3}),
        };
        state.unsubscribed_channels[11]!.folder_id = 1;
        request_folder_filter(1);
        const {container, update} = await render_overlay("#channels/all", {state});
        const menu = ".channel-directory-folder";
        expect(menu_choices(container, menu)).toEqual(["Any folder", "Uncategorized", "Europe"]);
        expect(chosen(container, menu)).toBe("Europe");
        expect(rows(container)).toEqual(["Scotland"]);
        choose(container, menu, "Uncategorized");
        expect(rows(container)).toEqual(["Denmark", "Rome"]);

        // Channels without a folder are only offered while there are any.
        choose(container, menu, "Any folder");
        update((draft) => {
            for (const channel of [
                ...Object.values(draft.channels),
                ...Object.values(draft.unsubscribed_channels),
            ]) {
                channel.folder_id = 1;
            }
        });
        expect(menu_choices(container, menu)).toEqual(["Any folder", "Europe"]);
    });

    it("lists the folders in the organization's order", async () => {
        const state = overlay_state();
        state.channel_folders = {
            1: make_channel_folder({id: 1, name: "Second", order: 2}),
            2: make_channel_folder({id: 2, name: "First", order: 1}),
        };
        state.unsubscribed_channels[11]!.folder_id = 1;
        state.unsubscribed_channels[12]!.folder_id = 2;
        const {container} = await render_overlay("#channels/all", {state});
        expect(menu_choices(container, ".channel-directory-folder").slice(-2)).toEqual([
            "First",
            "Second",
        ]);
        // The list is in the same order, with the rest at its end.
        expect(rows(container)).toEqual(["Rome", "Scotland", "Denmark"]);
        const folder_names = (): string[] =>
            [...container.querySelectorAll(".channel-list-folder-name")].map(
                (name) => name.textContent,
            );
        expect(folder_names()).toEqual(["First", "Second", "Other"]);
        // One of the folders alone needs no names.
        choose(container, ".channel-directory-folder", "First");
        expect(rows(container)).toEqual(["Rome"]);
        expect(folder_names()).toEqual([]);
    });

    it("offers a folder whose only channel is archived", async () => {
        const state = overlay_state();
        state.channel_folders = {1: make_channel_folder({id: 1, name: "Past", order: 1})};
        state.archived_channels[30] = make_channel_info({
            stream_id: 30,
            name: "Venice",
            folder_id: 1,
            is_archived: true,
        });
        const {container} = await render_overlay("#channels/all", {state});
        expect(menu_choices(container, ".channel-directory-folder")).toContain("Past");
    });

    it("has no folder filter without folders", async () => {
        const {container} = await render_overlay("#channels/all");
        expect(container.querySelector(".channel-directory-folder")).toBeNull();
    });
});

describe("the list beside an open channel", () => {
    it("shows another tab's channels without closing the channel", async () => {
        const {container} = await render_overlay("#channels/9/Denmark/general");
        expect(rows(container)).toEqual(["Denmark"]);
        choose(container, ".channel-side-tab", "All");
        expect(rows(container)).toEqual(["Denmark", "Rome", "Scotland"]);
        expect(window.location.hash).toBe("#channels/9/Denmark/general");
        // Another channel keeps the tab, and so does the way back.
        await go_to("#channels/11/Scotland/general");
        expect(rows(container)).toEqual(["Denmark", "Rome", "Scotland"]);
        expect(container.querySelector(".channel-side-back")?.getAttribute("href")).toBe(
            "#channels/all",
        );
    });

    it("looks for what is typed among all channels", async () => {
        const {container} = await render_overlay("#channels/9/Denmark/general");
        const filter = container.querySelector<HTMLInputElement>(
            ":scope .channel-side .filter-field-input",
        )!;
        filter.value = "rom";
        filter.dispatchEvent(new Event("input", {bubbles: true}));
        flush();
        expect(rows(container)).toEqual(["Rome"]);
        expect(container.querySelector(".channel-side-tab")).toBeNull();
        filter.value = "nothing";
        filter.dispatchEvent(new Event("input", {bubbles: true}));
        flush();
        expect(container.querySelector(".channel-side-empty")?.textContent).toBe(
            "No channels match your filter.",
        );
    });

    it("gives the focus back to the channel's row", async () => {
        const {container} = await render_overlay("#channels/all");
        await go_to("#channels/11/Scotland/general");
        expect(document.activeElement).toBe(row(container, 11).querySelector("a"));
        await go_to("#channels/all");
        expect(document.activeElement).toBe(row(container, 11).querySelector("a"));
    });
});

describe("the Channels overlay's archived filter", () => {
    function archived_state(): AppState {
        return overlay_state({
            archived_channels: {
                20: make_channel({stream_id: 20, name: "Athens", is_archived: true}),
                21: make_channel_info({stream_id: 21, name: "Troy", is_archived: true}),
            },
        });
    }

    const menu = ".channel-directory-archived";

    it("lists archived channels only when asked", async () => {
        const {container} = await render_overlay("#channels/all", {state: archived_state()});
        expect(menu_choices(container, menu)).toEqual([
            "Non-archived channels",
            "Archived channels",
            "Archived and non-archived",
        ]);
        expect(chosen(container, menu)).toBe("Non-archived channels");
        expect(rows(container)).toEqual(["Denmark", "Rome", "Scotland"]);
        choose(container, menu, "Archived channels");
        expect(rows(container)).toEqual(["Athens", "Troy"]);
        expect(row(container, 20).querySelector(".zulip-icon-archive")).not.toBeNull();
        expect(button(container, 20).textContent).toBe("Unsubscribe");
        choose(container, menu, "Archived and non-archived");
        expect(rows(container)).toEqual(["Athens", "Denmark", "Rome", "Scotland", "Troy"]);
    });

    it("lists subscribed archived channels among the subscribed ones", async () => {
        const {container} = await render_overlay("#channels/subscribed", {
            state: archived_state(),
        });
        choose(container, menu, "Archived channels");
        expect(rows(container)).toEqual(["Athens"]);
    });

    it("switches to show a channel from a link to its settings", async () => {
        const {container} = await render_overlay("#channels/21/Troy/general", {
            state: archived_state(),
        });
        expect(rows(container)).toEqual(["Athens", "Troy"]);
        await go_to("#channels/all");
        expect(chosen(container, menu)).toBe("Archived channels");
    });

    it("has no archived filter without archived channels, live", async () => {
        const {container, update} = await render_overlay("#channels/all", {
            state: archived_state(),
        });
        choose(container, menu, "Archived channels");
        update((draft) => {
            draft.archived_channels = {};
        });
        expect(container.querySelector(menu)).toBeNull();
        expect(rows(container)).toEqual(["Denmark", "Rome", "Scotland"]);
    });
});
