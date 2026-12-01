import {flush} from "solid-js";
import {afterEach, beforeEach, describe, expect, it, vi} from "vitest";

import {MessageRow} from "../../src/message_feed/message_row.tsx";
import {PopoverLayer} from "../../src/popovers/popover_layer.tsx";
import {close_popover, toggle_popover} from "../../src/popovers/popover_state.ts";
import {
    last_seen_status,
    profile_summary_fields,
    user_local_time,
    user_mention_syntax,
} from "../../src/popovers/user_card_data.ts";
import {RightSidebar} from "../../src/right_sidebar/right_sidebar.tsx";
import type {CustomProfileField} from "../../src/state/types.ts";
import {make_app_state, make_channel_message, make_user} from "../fixtures/app_state.ts";
import {stub_popover_api} from "../fixtures/popover.ts";
import type {RenderedApp} from "../fixtures/render_with_app.tsx";
import {render_with_app} from "../fixtures/render_with_app.tsx";

// 2025-11-30 11:00 UTC.
const now_seconds = 1_764_500_400;
const now = new Date(now_seconds * 1000);

function field(fields: Partial<CustomProfileField> & {id: number}): CustomProfileField {
    return {
        type: 1,
        order: fields.id,
        name: `Field ${fields.id}`,
        field_data: "",
        display_in_profile_summary: true,
        ...fields,
    };
}

describe("last_seen_status", () => {
    const state = make_app_state({
        presences: {
            8: {
                active_timestamp: now_seconds - 30,
                idle_timestamp: undefined,
                server_timestamp: now_seconds,
            },
        },
    });
    const ago = (seconds: number | undefined): string =>
        last_seen_status(
            {
                ...state,
                presences:
                    seconds === undefined
                        ? {}
                        : {
                              12: {
                                  active_timestamp: now_seconds - seconds,
                                  idle_timestamp: undefined,
                                  server_timestamp: now_seconds,
                              },
                          },
            },
            12,
            now,
        );

    it("says when the user was last active, as Zulip does", () => {
        expect(last_seen_status(state, 8, now)).toBe("Active now");
        expect(last_seen_status(state, 11, now)).toBe("Active now");
        expect(ago(undefined)).toBe("Not active in the last year");
        expect(ago(5 * 60)).toBe("Active 5 minutes ago");
        expect(ago(65 * 60)).toBe("Active an hour ago");
        expect(ago(5 * 60 * 60)).toBe("Active 5 hours ago");
        expect(ago(30 * 60 * 60)).toBe("Active yesterday");
        expect(ago(10 * 24 * 60 * 60)).toBe("Active 10 days ago");
        expect(ago(200 * 24 * 60 * 60)).toBe("Active May 14");
        expect(ago(400 * 24 * 60 * 60)).toBe("Active Oct 26, 2024");
    });

    it("says idle for an idle user", () => {
        const idle_state = make_app_state({
            presences: {
                8: {
                    active_timestamp: now_seconds - 1000,
                    idle_timestamp: now_seconds - 10,
                    server_timestamp: now_seconds,
                },
            },
        });
        expect(last_seen_status(idle_state, 8, now)).toBe("Idle");
    });
});

describe("user_local_time", () => {
    it("formats the time in the user's time zone", () => {
        expect(user_local_time({timezone: "Asia/Kolkata"}, now, false)).toBe("4:30 PM");
        expect(user_local_time({timezone: "Asia/Kolkata"}, now, true)).toBe("16:30");
        expect(user_local_time({timezone: ""}, now, false)).toBeUndefined();
        expect(user_local_time({timezone: "Not/A_zone"}, now, false)).toBeUndefined();
    });
});

describe("user_mention_syntax", () => {
    it("adds the user id for a duplicate name, and is silent for a deactivated user", () => {
        const state = make_app_state();
        expect(user_mention_syntax(state, state.users[8]!)).toBe("@**King Hamlet**");
        const twin = make_user({user_id: 30, full_name: "King Hamlet"});
        const with_twin = {users: {...state.users, 30: twin}};
        expect(user_mention_syntax(with_twin, twin)).toBe("@**King Hamlet|30**");
        expect(user_mention_syntax(state, {...state.users[12]!, is_active: false})).toBe(
            "@_**Othello, the Moor of Venice**",
        );
    });
});

describe("profile_summary_fields", () => {
    it("shows the summary fields with values, formatted by type", () => {
        const state = make_app_state({
            custom_profile_fields: [
                field({id: 1, name: "Phone"}),
                field({id: 2, type: 2, name: "Biography"}),
                field({
                    id: 3,
                    type: 3,
                    name: "Editor",
                    field_data: JSON.stringify({0: {text: "Vim", order: "1"}}),
                }),
                field({id: 4, type: 4, name: "Birthday"}),
                field({id: 5, type: 5, name: "Website"}),
                field({id: 6, type: 6, name: "Mentor"}),
                field({id: 7, name: "Hidden", display_in_profile_summary: false}),
                field({id: 8, name: "Empty"}),
                field({id: 9, type: 5, name: "Not a link"}),
                field({id: 10, type: 3, name: "Broken options", field_data: "{"}),
            ],
        });
        const user = make_user({
            user_id: 40,
            profile_data: {
                1: "+1 555",
                2: "Long text",
                3: "0",
                4: "2000-01-31",
                5: "https://zulip.com",
                6: "[8,12]",
                7: "secret",
                8: "",
                9: "ftp://example.com",
                10: "1",
            },
        });
        expect(profile_summary_fields(state, user)).toEqual([
            {field_id: 1, name: "Phone", text: "+1 555", url: undefined},
            {field_id: 3, name: "Editor", text: "Vim", url: undefined},
            {field_id: 4, name: "Birthday", text: "Jan 31, 2000", url: undefined},
            {field_id: 5, name: "Website", text: "https://zulip.com", url: "https://zulip.com"},
            {
                field_id: 6,
                name: "Mentor",
                text: "King Hamlet and Othello, the Moor of Venice",
                url: undefined,
            },
            {field_id: 9, name: "Not a link", text: "ftp://example.com", url: undefined},
            {field_id: 10, name: "Broken options", text: "1", url: undefined},
        ]);
    });
});

let rendered: RenderedApp | undefined;
let anchor: HTMLButtonElement | undefined;

beforeEach(() => {
    stub_popover_api();
    vi.useFakeTimers({now, toFake: ["Date", "setInterval", "clearInterval"]});
});

afterEach(() => {
    close_popover();
    flush();
    rendered?.dispose();
    rendered = undefined;
    anchor?.remove();
    vi.useRealTimers();
    vi.unstubAllGlobals();
});

function open_card(
    user_id: number,
    options: Parameters<typeof render_with_app>[1] = {},
): {
    app: RenderedApp;
    card: () => HTMLElement | null;
} {
    const app = render_with_app(() => <PopoverLayer />, options);
    rendered = app;
    anchor = document.createElement("button");
    document.body.append(anchor);
    toggle_popover({kind: "user_card", user_id, anchor, placement: "bottom-start"});
    flush();
    return {app, card: () => app.container.querySelector(".user-card")};
}

function text_of(card: HTMLElement, selector: string): string | undefined {
    return card.querySelector(selector)?.textContent ?? undefined;
}

function labels(card: HTMLElement): string[] {
    return [...card.querySelectorAll(".popover-menu-item")].map((item) => item.textContent);
}

describe("UserCard", () => {
    it("shows the user, and updates live", () => {
        const state = make_app_state({
            custom_profile_fields: [field({id: 1, name: "Pronouns", type: 8})],
            presences: {
                8: {
                    active_timestamp: now_seconds - 10,
                    idle_timestamp: undefined,
                    server_timestamp: now_seconds,
                },
            },
            user_status_texts: {8: "In a meeting"},
            user_status_emoji: {
                8: {emoji_name: "calendar", emoji_code: "1f4c6", reaction_type: "unicode_emoji"},
            },
        });
        state.users[8] = {
            ...state.users[8]!,
            role: 200,
            timezone: "Asia/Kolkata",
            delivery_email: "hamlet@example.com",
            avatar_url: "/user_avatars/hamlet.png",
            profile_data: {1: "he/him"},
        };
        const {app, card} = open_card(8, {state});
        const element = card()!;
        expect(element.getAttribute("role")).toBe("dialog");
        expect(element.getAttribute("aria-label")).toBe("King Hamlet");
        expect(element.querySelector("img")!.getAttribute("src")).toBe("/user_avatars/hamlet.png");
        expect(text_of(element, ".user-card-name")).toBe("King Hamlet");
        expect(text_of(element, ".user-card-role")).toBe("Administrator");
        expect(text_of(element, ".user-card-status")).toBe("📆In a meeting");
        expect(text_of(element, ".user-card-last-seen")).toBe("Active now");
        expect(element.querySelector(".user-card-presence-dot-active")).not.toBeNull();
        expect(text_of(element, ".user-card-local-time")).toBe("4:30 PM local time");
        expect(text_of(element, ".user-card-email")).toBe("hamlet@example.com");
        expect(text_of(element, ".user-card-profile-field")).toBe("Pronounshe/him");

        app.update((draft) => {
            draft.users[8]!.full_name = "Prince Hamlet";
            draft.users[8]!.role = 400;
            draft.users[8]!.timezone = "UTC";
            draft.users[8]!.profile_data = {};
            draft.presences = {};
            Reflect.deleteProperty(draft.user_status_texts, 8);
            Reflect.deleteProperty(draft.user_status_emoji, 8);
            draft.user_settings.twenty_four_hour_time = true;
        });
        expect(text_of(element, ".user-card-name")).toBe("Prince Hamlet");
        expect(text_of(element, ".user-card-role")).toBe("Member");
        expect(element.querySelector(".user-card-status")).toBeNull();
        expect(text_of(element, ".user-card-last-seen")).toBe("Not active in the last year");
        expect(text_of(element, ".user-card-local-time")).toBe("11:00 local time");
        expect(element.querySelector(".user-card-profile-field")).toBeNull();

        vi.advanceTimersByTime(60_000);
        flush();
        expect(text_of(element, ".user-card-local-time")).toBe("11:01 local time");
    });

    it("has links to a direct message and the user's messages", () => {
        const {card} = open_card(8);
        const element = card()!;
        expect(labels(element)).toEqual([
            "Send direct message",
            "View messages sent",
            "Copy mention syntax",
            "Mute this user",
        ]);
        const links = [...element.querySelectorAll<HTMLAnchorElement>("a.popover-menu-item")];
        expect(links.map((link) => link.getAttribute("href"))).toEqual([
            "#narrow/dm/8-King-Hamlet",
            "#narrow/sender/8-King-Hamlet",
        ]);
        expect(document.activeElement).toBe(links[0]);
    });

    it("copies the user's mention syntax", async () => {
        const write_text = vi.fn(async () => {
            await Promise.resolve();
        });
        vi.stubGlobal("navigator", {...navigator, clipboard: {writeText: write_text}});
        const {card} = open_card(8);
        const item = [...card()!.querySelectorAll<HTMLElement>(".popover-menu-item")][2]!;
        item.click();
        flush();
        await vi.waitFor(() => {
            expect(write_text).toHaveBeenCalledWith("@**King Hamlet**");
        });
        expect(card()).toBeNull();
        expect(document.activeElement).toBe(anchor);
    });

    it("mutes and unmutes the user, following the server's events", () => {
        const {app, card} = open_card(8);
        const mute_item = (): HTMLElement =>
            [...card()!.querySelectorAll<HTMLElement>(".popover-menu-item")].at(-1)!;
        mute_item().click();
        expect(app.actions.calls).toEqual([["set_user_muted", 8, true]]);
        app.update((draft) => {
            draft.muted_user_ids[8] = true;
        });
        toggle_popover({kind: "user_card", user_id: 8, anchor: anchor!, placement: "bottom-start"});
        flush();
        expect(mute_item().textContent).toBe("Unmute this user");
        mute_item().click();
        expect(app.actions.calls.at(-1)).toEqual(["set_user_muted", 8, false]);
    });

    it("offers the current user their own messages, but no mute or mention", () => {
        const {card} = open_card(11);
        expect(labels(card()!)).toEqual(["View messages with yourself", "View messages sent"]);
    });

    it("shows deactivated users and bots", () => {
        const state = make_app_state();
        state.users[12] = {...state.users[12]!, is_active: false, timezone: "UTC"};
        state.users[30] = make_user({user_id: 30, full_name: "Welcome Bot", is_bot: true});
        const {card} = open_card(12, {state});
        expect(text_of(card()!, ".user-card-deactivated")).toBe("This user has been deactivated.");
        expect(card()!.querySelector(".user-card-local-time")).toBeNull();
        expect(labels(card()!)[0]).toBe("View messages sent");

        const bot_anchor = document.createElement("button");
        document.body.append(bot_anchor);
        toggle_popover({
            kind: "user_card",
            user_id: 30,
            anchor: bot_anchor,
            placement: "bottom-start",
        });
        flush();
        expect(text_of(card()!, ".user-card-role")).toBe("Bot");
        expect(card()!.querySelector(".user-card-bot-icon")).not.toBeNull();
        expect(card()!.querySelector(".user-card-last-seen")).toBeNull();
        expect(labels(card()!).at(-1)).toBe("Mute this bot");
    });

    it("closes when opened again from the same anchor, or when the user goes", () => {
        const {app, card} = open_card(8);
        toggle_popover({kind: "user_card", user_id: 8, anchor: anchor!, placement: "bottom-start"});
        flush();
        expect(card()).toBeNull();
        toggle_popover({kind: "user_card", user_id: 8, anchor: anchor!, placement: "bottom-start"});
        flush();
        expect(card()).not.toBeNull();
        app.update((draft) => {
            Reflect.deleteProperty(draft.users, 8);
        });
        expect(card()).toBeNull();
    });
});

describe("user card triggers", () => {
    it("opens from a message's avatar and sender name", () => {
        const message = make_channel_message({id: 5, sender_id: 8});
        const app = render_with_app(
            () => (
                <>
                    <MessageRow message={message} include_sender />
                    <PopoverLayer />
                </>
            ),
            {state: make_app_state({messages: {5: message}})},
        );
        rendered = app;
        const avatar = app.container.querySelector<HTMLElement>(".message-avatar")!;
        const name = app.container.querySelector<HTMLElement>(".message-sender-name")!;
        expect(avatar.classList).toContain("user-card-trigger");
        avatar.click();
        flush();
        const card = app.container.querySelector(".user-card")!;
        expect(card.getAttribute("aria-label")).toBe("King Hamlet");
        avatar.click();
        flush();
        expect(app.container.querySelector(".user-card")).toBeNull();
        name.click();
        flush();
        expect(app.container.querySelector(".user-card")).not.toBeNull();
    });

    it("opens from a user in the user list", () => {
        const app = render_with_app(() => (
            <>
                <RightSidebar narrow={undefined} filter_input_ref={() => undefined} />
                <PopoverLayer />
            </>
        ));
        rendered = app;
        const button = app.container
            .querySelector("[data-user-id='8']")!
            .parentElement!.querySelector<HTMLButtonElement>(".sidebar-popover-trigger")!;
        expect(button.getAttribute("aria-label")).toBe("User card");
        expect(button.getAttribute("aria-expanded")).toBe("false");
        button.click();
        flush();
        expect(app.container.querySelector(".user-card")!.getAttribute("aria-label")).toBe(
            "King Hamlet",
        );
        expect(button.getAttribute("aria-expanded")).toBe("true");
    });
});
