import {flush} from "solid-js";
import {afterEach, beforeEach, describe, expect, it, vi} from "vitest";

import {compose_controller} from "../../src/compose/compose_state.ts";
import {MessageRow} from "../../src/message_feed/message_row.tsx";
import {PopoverLayer} from "../../src/popovers/popover_layer.tsx";
import {close_popover, toggle_popover} from "../../src/popovers/popover_state.ts";
import {
    last_seen_status,
    profile_field_values,
    profile_summary_fields,
    user_card_role_text,
    user_local_time,
    user_mention_syntax,
} from "../../src/popovers/user_card_data.ts";
import {RightSidebar} from "../../src/right_sidebar/right_sidebar.tsx";
import type {CustomProfileField} from "../../src/state/types.ts";
import {modal_request, set_modal_request} from "../../src/user_profile/user_profile_request.ts";
import {user_status_overlay} from "../../src/user_status/user_status_dialog.tsx";
import {make_app_state} from "../fixtures/app_state.ts";
import {make_user_group} from "../fixtures/example_group.ts";
import {make_channel_message} from "../fixtures/example_message.ts";
import {make_user} from "../fixtures/example_user.ts";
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
        required: false,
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

    it("does not take an offline user's idle clients for activity", () => {
        const days_ago = (days: number): number => now_seconds - days * 24 * 60 * 60;
        const offline_state = make_app_state({
            presences: {
                12: {
                    active_timestamp: undefined,
                    idle_timestamp: days_ago(2),
                    server_timestamp: now_seconds,
                },
            },
        });
        offline_state.users[12]!.date_joined = new Date(days_ago(20) * 1000).toISOString();
        expect(last_seen_status(offline_state, 12, now)).toBe("Active 20 days ago");
        offline_state.presences[12]!.active_timestamp = days_ago(10);
        expect(last_seen_status(offline_state, 12, now)).toBe("Active 10 days ago");
    });

    it("says an unclaimed imported account was not activated", () => {
        const stub_state = make_app_state();
        stub_state.users[12]!.is_imported_stub = true;
        expect(last_seen_status(stub_state, 12, now)).toBe("Imported account not activated");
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

describe("user_card_role_text", () => {
    it("names the role, and a bot's only when it is not a member's", () => {
        const user = make_user({user_id: 40});
        expect(user_card_role_text({...user, role: 300})).toBe("Moderator");
        expect(user_card_role_text({...user, is_bot: true})).toBe("Bot");
        expect(user_card_role_text({...user, is_bot: true, role: 200})).toBe("Bot (administrator)");
        expect(user_card_role_text({...user, is_bot: true, is_system_bot: true})).toBe(
            "System bot",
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
                field({id: 11, type: 7, name: "GitHub", field_data: '{"subtype":"github"}'}),
                field({
                    id: 12,
                    type: 7,
                    name: "Wiki",
                    field_data:
                        '{"subtype":"custom","url_pattern":"https://wiki.example/%(username)s"}',
                }),
                field({id: 13, type: 7, name: "No pattern", field_data: '{"subtype":"x"}'}),
                field({id: 14, type: 7, name: "Broken account", field_data: "{"}),
            ],
        });
        const user = make_user({
            user_id: 40,
            profile_data: {
                1: {value: "+1 555", rendered_value: null},
                2: {value: "Long text", rendered_value: null},
                3: {value: "0", rendered_value: null},
                4: {value: "2000-01-31", rendered_value: null},
                5: {value: "https://zulip.com", rendered_value: null},
                6: {value: "[8,12]", rendered_value: null},
                7: {value: "secret", rendered_value: null},
                8: {value: "", rendered_value: null},
                9: {value: "ftp://example.com", rendered_value: null},
                10: {value: "1", rendered_value: null},
                11: {value: "octocat", rendered_value: null},
                12: {value: "Ada", rendered_value: null},
                13: {value: "someone", rendered_value: null},
                14: {value: "who", rendered_value: null},
            },
        });
        expect(
            profile_summary_fields(state, user).map(({field_id, name, text, url}) => ({
                field_id,
                name,
                text,
                url,
            })),
        ).toEqual([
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
            {field_id: 11, name: "GitHub", text: "octocat", url: "https://github.com/octocat"},
            {field_id: 12, name: "Wiki", text: "Ada", url: "https://wiki.example/Ada"},
            {field_id: 13, name: "No pattern", text: "someone", url: undefined},
            {field_id: 14, name: "Broken account", text: "who", url: undefined},
        ]);
        const values = profile_field_values(state, user);
        expect(values.find((value) => value.field_id === 6)?.user_ids).toEqual([8, 12]);
        expect(values.find((value) => value.field_id === 2)).toMatchObject({
            text: "Long text",
            rendered_value: undefined,
        });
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
    vi.restoreAllMocks();
});

function open_card(
    user_id: number,
    options: Parameters<typeof render_with_app>[1] = {},
): {
    app: RenderedApp;
    card: () => HTMLElement | null;
} {
    // As on the development server, everyone may send direct
    // messages.
    const state = options.state ?? make_app_state();
    state.user_groups[15] ??= make_user_group({
        id: 15,
        name: "role:everyone",
        members: Object.keys(state.users).map(Number),
    });
    const app = render_with_app(() => <PopoverLayer />, {...options, state});
    rendered = app;
    anchor = document.createElement("button");
    document.body.append(anchor);
    toggle_popover({kind: "user_card", user_id, anchor, placement: "bottom-start"});
    flush();
    return {app, card: () => app.container.querySelector(".user-card")};
}

// Items whose label is short have their whole name for screen readers.
function item_name(item: Element): string {
    return (
        item.getAttribute("aria-label") ??
        item.querySelector(".popover-menu-item-label")!.textContent
    );
}

function menu_item(card: HTMLElement, label: string): HTMLElement {
    return [...card.querySelectorAll<HTMLElement>(".popover-menu-item")].find(
        (item) => item_name(item) === label,
    )!;
}

function text_of(card: HTMLElement, selector: string): string | undefined {
    return card.querySelector(selector)?.textContent ?? undefined;
}

function labels(card: HTMLElement): string[] {
    return [...card.querySelectorAll(".popover-menu-item")].map((item) => item_name(item));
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
            profile_data: {1: {value: "he/him", rendered_value: null}},
        };
        const {app, card} = open_card(8, {state});
        const element = card()!;
        expect(element.getAttribute("role")).toBe("dialog");
        expect(element.getAttribute("aria-label")).toBe("King Hamlet");
        expect(element.querySelector("img")!.getAttribute("src")).toBe("/user_avatars/hamlet.png");
        expect(text_of(element, ".user-card-name")).toBe("King Hamlet");
        expect(text_of(element, ".user-card-role")).toBe("Administrator");
        expect(text_of(element, ".user-card-status")).toBe("In a meeting");
        expect(
            element.querySelector(":scope .user-card-status img")!.getAttribute("src"),
        ).toContain("1f4c6");
        expect(text_of(element, ".user-card-last-seen")).toBe("Active now");
        expect(
            element.querySelector(":scope .user-card-picture > .presence-dot-active"),
        ).not.toBeNull();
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

    it("says Loading… while it fetches the presence the client lacks, as Zulip", async () => {
        let finish_loading: (() => void) | undefined;
        const {app, card} = open_card(8, {
            actions: {
                async load_user_presence(user_id) {
                    const loading = Promise.withResolvers<undefined>();
                    finish_loading = () => {
                        loading.resolve(undefined);
                    };
                    await loading.promise;
                    app.update((draft) => {
                        draft.presences[user_id] = {
                            active_timestamp: now_seconds + 2 - 5 * 60,
                            idle_timestamp: undefined,
                            server_timestamp: now_seconds + 2,
                        };
                    });
                },
            },
        });
        expect(text_of(card()!, ".user-card-last-seen")).toBe("Loading…");
        // The answer's time counts, not the time the card opened.
        vi.setSystemTime(now.getTime() + 2000);
        finish_loading!();
        await vi.waitFor(() => {
            flush();
            expect(text_of(card()!, ".user-card-last-seen")).toBe("Active 5 minutes ago");
        });
    });

    it("shows what it knows when the server does not tell the presence", async () => {
        const {card} = open_card(8, {
            actions: {
                async load_user_presence() {
                    await Promise.resolve();
                    throw new Error("The server cannot be reached.");
                },
            },
        });
        await vi.waitFor(() => {
            flush();
            expect(text_of(card()!, ".user-card-last-seen")).toBe("Not active in the last year");
        });
    });

    it("fetches presence only for active humans the client knows no activity of", () => {
        const state = make_app_state({
            presences: {
                12: {
                    active_timestamp: now_seconds - 3600,
                    idle_timestamp: undefined,
                    server_timestamp: now_seconds,
                },
            },
        });
        state.users[30] = make_user({user_id: 30, is_bot: true});
        state.users[31] = make_user({user_id: 31, is_active: false});
        state.users[32] = make_user({user_id: 32, is_imported_stub: true});
        const {app} = open_card(8, {state});
        for (const user_id of [12, 30, 31, 32, 8]) {
            close_popover();
            flush();
            toggle_popover({
                kind: "user_card",
                user_id,
                anchor: anchor!,
                placement: "bottom-start",
            });
            flush();
        }
        expect(app.actions.presence_calls).toEqual([8, 8]);
    });

    it("marks a guest, by name where the organization asks for it, live", () => {
        const state = make_app_state();
        state.users[12]!.is_guest = true;
        state.users[12]!.role = 600;
        const {app, card} = open_card(12, {state});
        const avatar = (): Element => card()!.querySelector(".user-card-avatar")!;
        expect(avatar().classList.contains("user-card-avatar-guest")).toBe(true);
        expect(text_of(card()!, ".user-card-name")).toBe("Othello, the Moor of Venice(guest)");
        app.update((draft) => {
            draft.realm.realm_enable_guest_user_indicator = false;
        });
        expect(card()!.querySelector(".user-card-guest-indicator")).toBeNull();
        expect(avatar().classList.contains("user-card-avatar-guest")).toBe(true);
        app.update((draft) => {
            draft.users[12]!.is_guest = false;
            draft.users[12]!.role = 400;
        });
        expect(avatar().classList.contains("user-card-avatar-guest")).toBe(false);
    });

    it("notes an imported account its owner has not activated, live", () => {
        const state = make_app_state();
        state.users[12]!.is_imported_stub = true;
        const {app, card} = open_card(12, {state});
        expect(text_of(card()!, ".user-card-imported-stub")).toBe(
            "This user has not activated their imported account.",
        );
        expect(card()!.querySelector(".user-card-last-seen")).toBeNull();
        app.update((draft) => {
            draft.users[12]!.is_imported_stub = false;
        });
        expect(card()!.querySelector(".user-card-imported-stub")).toBeNull();
        expect(text_of(card()!, ".user-card-last-seen")).toBe("Not active in the last year");
    });

    it("has the web app's items, with links to the user's messages", () => {
        const {card} = open_card(8);
        const element = card()!;
        expect(labels(element)).toEqual([
            "Send direct message",
            "Copy mention syntax",
            "View profile",
            "View direct messages",
            "View messages sent",
            "Mute this user",
        ]);
        const links = [...element.querySelectorAll<HTMLAnchorElement>("a.popover-menu-item")];
        expect(links.map((link) => link.getAttribute("href"))).toEqual([
            "#user/8",
            "#narrow/dm/8-King-Hamlet",
            "#narrow/sender/8-King-Hamlet",
        ]);
        expect(document.activeElement).toBe(menu_item(element, "Send direct message"));
    });

    it("shows spectators when the user joined, and no actions that take an account", () => {
        const state = make_app_state({is_spectator: true});
        state.users[8]!.date_joined = "2024-05-01T10:00:00+00:00";
        const {card, app} = open_card(8, {state});
        expect(text_of(card()!, ".user-card-date-joined")).toBe("Joined May 1, 2024");
        expect(card()!.textContent).not.toContain("Not active");
        expect(app.actions.presence_calls).toEqual([]);
        expect(labels(card()!)).toEqual([]);
        expect(card()!.querySelector("[role=menu]")).toBeNull();
    });

    it("has no actions for spectators on the card of an unknown user", () => {
        const {card} = open_card(99, {state: make_app_state({is_spectator: true})});
        expect(text_of(card()!, ".user-card-name")).toBe("Unknown user");
        expect(labels(card()!)).toEqual([]);
    });

    it("sends a direct message from the compose box, or in the conversation without one", () => {
        const {app, card} = open_card(8);
        window.location.hash = "";
        const send = (): HTMLElement => menu_item(card()!, "Send direct message");
        send().click();
        flush();
        expect(card()).toBeNull();
        expect(window.location.hash).toBe("#narrow/dm/8-King-Hamlet");
        window.location.hash = "";

        const requests: unknown[] = [];
        const stop = compose_controller(app.state).handle_requests((request) => {
            requests.push(request);
        });
        toggle_popover({kind: "user_card", user_id: 8, anchor: anchor!, placement: "bottom-start"});
        flush();
        send().click();
        flush();
        stop();
        expect(requests).toEqual([
            {
                kind: "start",
                options: {message_type: "dm", trigger: "user_card", user_ids: [8]},
            },
        ]);
        expect(window.location.hash).toBe("");
    });

    it("leaves an overlay to send a direct message", async () => {
        window.location.hash = "#settings/profile";
        const {app, card} = open_card(8);
        const requests: string[] = [];
        const stop = compose_controller(app.state).handle_requests((request) => {
            requests.push(request.kind);
        });
        menu_item(card()!, "Send direct message").click();
        expect(window.location.hash).toBe("");
        // The overlay is still there, and with it nothing else can
        // take the focus.
        expect(requests).toEqual([]);
        await vi.waitFor(() => {
            expect(requests).toEqual(["start"]);
        });
        stop();
    });

    it("opens the profile over an overlay, whose URL stays", () => {
        window.location.hash = "#groups/15/members";
        const {card} = open_card(8);
        const item = menu_item(card()!, "View profile");
        expect(item.getAttribute("href")).toBeNull();
        item.click();
        flush();
        expect(modal_request()).toEqual({user_id: 8, tab: "profile"});
        expect(window.location.hash).toBe("#groups/15/members");
        set_modal_request(undefined);
        window.location.hash = "";
    });

    it("leaves out sending a direct message where the organization does not allow it", () => {
        const state = make_app_state();
        state.user_groups[15] = make_user_group({id: 15, name: "role:everyone", members: [12]});
        state.users[30] = make_user({user_id: 30, full_name: "Notify Bot", is_bot: true});
        const {card} = open_card(8, {state});
        expect(labels(card()!)).not.toContain("Send direct message");
        close_popover();
        flush();
        for (const user_id of [12, 30]) {
            const other_anchor = document.createElement("button");
            document.body.append(other_anchor);
            toggle_popover({
                kind: "user_card",
                user_id,
                anchor: other_anchor,
                placement: "bottom-start",
            });
            flush();
            expect(labels(card()!)).toContain("Send direct message");
        }
    });

    it("names long text fields, which open the profile", () => {
        const state = make_app_state({
            custom_profile_fields: [field({id: 2, type: 2, name: "Biography"})],
        });
        state.users[8] = {
            ...state.users[8]!,
            profile_data: {2: {value: "A *prince*", rendered_value: "<p>A <em>prince</em></p>"}},
        };
        const {card} = open_card(8, {state});
        expect(menu_item(card()!, "Biography").getAttribute("href")).toBe("#user/8");
        expect(card()!.querySelector(".user-card-profile-field")).toBeNull();
    });

    it("copies a long text field, without opening the profile", async () => {
        const write_text = vi.fn(async () => {
            await Promise.resolve();
        });
        vi.stubGlobal("navigator", {...navigator, clipboard: {writeText: write_text}});
        const state = make_app_state({
            custom_profile_fields: [field({id: 2, type: 2, name: "Biography"})],
        });
        state.users[8]!.profile_data = {
            2: {value: "A *prince*", rendered_value: "<p>A <em>prince</em></p>"},
        };
        const {card} = open_card(8, {state});
        card()!
            .querySelector<HTMLElement>(":scope .user-card-long-text-field .user-card-copy-button")!
            .click();
        await vi.waitFor(() => {
            expect(write_text).toHaveBeenCalledWith("A *prince*");
        });
        expect(card()).not.toBeNull();
    });

    it("shows a status with a custom emoji and no text", () => {
        const state = make_app_state({
            realm_emoji: {
                3: {
                    id: "3",
                    name: "party",
                    source_url: "/user_avatars/2/emoji/party.gif",
                    still_url: null,
                    deactivated: false,
                    author_id: 8,
                },
            },
            user_status_emoji: {
                8: {emoji_name: "party", emoji_code: "3", reaction_type: "realm_emoji"},
            },
        });
        const {card} = open_card(8, {state});
        expect(card()!.querySelector(":scope .user-card-status img")!.getAttribute("src")).toBe(
            "/user_avatars/2/emoji/party.gif",
        );
        expect(text_of(card()!, ".user-card-status")).toBe("No status text");
    });

    it("copies an account on a site without a page to link to", async () => {
        const write_text = vi.fn(async () => {
            await Promise.resolve();
        });
        vi.stubGlobal("navigator", {...navigator, clipboard: {writeText: write_text}});
        const state = make_app_state({
            custom_profile_fields: [field({id: 1, type: 7, field_data: '{"subtype":"discord"}'})],
        });
        state.users[8]!.profile_data = {1: {value: "hamlet#1", rendered_value: null}};
        const {card} = open_card(8, {state});
        const button = card()!.querySelector<HTMLElement>(
            ":scope .user-card-profile-field .user-card-copy-button",
        )!;
        expect(button.getAttribute("aria-label")).toBe("Copy value");
        button.click();
        await vi.waitFor(() => {
            expect(write_text).toHaveBeenCalledWith("hamlet#1");
        });
    });

    it("formats short text fields, and shows the icons of the sites it knows", () => {
        const account = (id: number, subtype: string): CustomProfileField =>
            field({
                id,
                type: 7,
                field_data: JSON.stringify({
                    subtype,
                    url_pattern: "https://example.com/%(username)s",
                }),
            });
        const state = make_app_state({
            custom_profile_fields: [field({id: 1}), account(2, "github"), account(3, "custom")],
        });
        state.users[8]!.profile_data = {
            1: {value: "A *prince*", rendered_value: "<p>A <em>prince</em></p>"},
            2: {value: "hamlet", rendered_value: null},
            3: {value: "hamlet", rendered_value: null},
        };
        const {card} = open_card(8, {state});
        const fields = [...card()!.querySelectorAll(".user-card-profile-field")];
        expect(fields[0]!.querySelector("em")!.textContent).toBe("prince");
        expect(
            fields.map((element) => element.querySelector(".external-account-icon") !== null),
        ).toEqual([false, true, false]);
    });

    it("copies the user's mention syntax", async () => {
        const write_text = vi.fn(async () => {
            await Promise.resolve();
        });
        vi.stubGlobal("navigator", {...navigator, clipboard: {writeText: write_text}});
        const {card} = open_card(8);
        menu_item(card()!, "Copy mention syntax").click();
        flush();
        await vi.waitFor(() => {
            expect(write_text).toHaveBeenCalledWith("@**King Hamlet**");
        });
        expect(card()).toBeNull();
        expect(document.activeElement).toBe(anchor);
    });

    it("copies a long email, as Zulip, with Copied! feedback, and stays open", async () => {
        const write_text = vi.fn(async () => {
            await Promise.resolve();
        });
        vi.stubGlobal("navigator", {...navigator, clipboard: {writeText: write_text}});
        const observed: (() => void)[] = [];
        vi.stubGlobal(
            "ResizeObserver",
            class {
                constructor(callback: () => void) {
                    observed.push(callback);
                }
                observe(): void {
                    // The test calls the callbacks itself.
                }
                disconnect(): void {
                    // Nothing to stop.
                }
            },
        );
        let scroll_width = 0;
        vi.spyOn(HTMLElement.prototype, "scrollWidth", "get").mockImplementation(
            () => scroll_width,
        );
        vi.spyOn(HTMLElement.prototype, "clientWidth", "get").mockReturnValue(200);
        const state = make_app_state();
        state.users[8]!.delivery_email = "hamlet.prince.of.denmark@elsinore.example.com";
        const {card} = open_card(8, {state});
        const button = (): HTMLButtonElement | null =>
            card()!.querySelector<HTMLButtonElement>(
                ":scope .user-card-email .user-card-copy-button",
            );
        expect(button()).toBeNull();

        scroll_width = 300;
        for (const callback of observed) {
            callback();
        }
        flush();
        expect(button()!.getAttribute("aria-label")).toBe("Copy email");
        expect(card()!.querySelector(".user-card-email-text")!.getAttribute("data-tooltip")).toBe(
            "hamlet.prince.of.denmark@elsinore.example.com",
        );
        vi.useFakeTimers({toFake: ["Date", "setInterval", "clearInterval", "setTimeout"]});
        button()!.click();
        await vi.waitFor(() => {
            flush();
            expect(text_of(card()!, ".copy-button-copied")).toBe("Copied!");
        });
        expect(write_text).toHaveBeenCalledWith("hamlet.prince.of.denmark@elsinore.example.com");
        expect(card()).not.toBeNull();
        vi.advanceTimersByTime(1000);
        flush();
        expect(card()!.querySelector(".copy-button-copied")).toBeNull();
    });

    it("copies the URL of a link field, as Zulip", async () => {
        const write_text = vi.fn(async () => {
            await Promise.resolve();
        });
        vi.stubGlobal("navigator", {...navigator, clipboard: {writeText: write_text}});
        const state = make_app_state({
            custom_profile_fields: [
                field({id: 1, type: 5, name: "Website"}),
                field({
                    id: 2,
                    type: 7,
                    name: "GitHub",
                    field_data: JSON.stringify({subtype: "github"}),
                }),
            ],
        });
        state.users[8]!.profile_data = {
            1: {value: "https://hamlet.example", rendered_value: null},
            2: {value: "hamlet", rendered_value: null},
        };
        const {card} = open_card(8, {state});
        const buttons = card()!.querySelectorAll<HTMLButtonElement>(
            ":scope .user-card-profile-field .user-card-copy-button",
        );
        expect(buttons.length).toBe(1);
        expect(buttons[0]!.getAttribute("aria-label")).toBe("Copy URL");
        buttons[0]!.click();
        await vi.waitFor(() => {
            expect(write_text).toHaveBeenCalledWith("https://hamlet.example");
        });
        expect(card()).not.toBeNull();
    });

    it("asks before muting the user, and unmutes at once, following the server's events", () => {
        const {app, card} = open_card(8);
        const mute_item = (): HTMLElement =>
            [...card()!.querySelectorAll<HTMLElement>(".popover-menu-item")].at(-1)!;
        mute_item().click();
        flush();
        expect(app.actions.calls).toEqual([]);
        const confirm = card()!.querySelector(".popover-confirm")!;
        expect(confirm.getAttribute("aria-label")).toBe("Mute user");
        expect(text_of(card()!, ".popover-confirm-detail")).toBe(
            "Are you sure you want to mute King Hamlet? Messages sent by muted users will never trigger notifications, will be marked as read, and will be hidden.",
        );
        confirm.querySelector<HTMLElement>("button")!.click();
        flush();
        expect(card()!.querySelector(".popover-confirm")).toBeNull();
        mute_item().click();
        flush();
        card()!.querySelector<HTMLElement>(".popover-confirm-accept")!.click();
        flush();
        expect(app.actions.calls).toEqual([["set_user_muted", 8, true]]);
        expect(card()).toBeNull();
        app.update((draft) => {
            draft.muted_user_ids[8] = true;
        });
        toggle_popover({kind: "user_card", user_id: 8, anchor: anchor!, placement: "bottom-start"});
        flush();
        expect(mute_item().textContent).toBe("Unmute this user");
        mute_item().click();
        flush();
        expect(app.actions.calls.at(-1)).toEqual(["set_user_muted", 8, false]);
        expect(card()).toBeNull();
    });

    it("offers the current user their own messages and invisible mode, but no mute or mention", () => {
        const {app, card} = open_card(11);
        expect(labels(card()!)).toEqual([
            "View your profile",
            "Edit your profile",
            "Set status",
            "Go invisible",
            "View messages with yourself",
            "View messages sent",
        ]);
        expect(card()!.querySelectorAll("a.popover-menu-item")[1]!.getAttribute("href")).toBe(
            "#settings/profile",
        );
        [...card()!.querySelectorAll<HTMLElement>(".popover-menu-item")][3]!.click();
        flush();
        expect(app.actions.calls).toEqual([["set_presence_enabled", false]]);
        app.update((draft) => {
            draft.user_settings.presence_enabled = false;
        });
        toggle_popover({
            kind: "user_card",
            user_id: 11,
            anchor: anchor!,
            placement: "bottom-start",
        });
        flush();
        expect(labels(card()!)[3]).toBe("Turn off invisible mode");
    });

    it("sets, edits and clears the current user's status from their card", () => {
        const {app, card} = open_card(11);
        expect(card()!.querySelector(".user-card-clear-status")).toBeNull();
        const status_item = (): HTMLElement =>
            [...card()!.querySelectorAll<HTMLElement>(".popover-menu-item")][2]!;
        status_item().click();
        flush();
        expect(user_status_overlay(app.state).is_open()).toBe(true);
        user_status_overlay(app.state).set_open(false);
        app.update((draft) => {
            draft.user_status_emoji[11] = {
                emoji_name: "smile",
                emoji_code: "1f604",
                reaction_type: "unicode_emoji",
            };
        });
        toggle_popover({
            kind: "user_card",
            user_id: 11,
            anchor: anchor!,
            placement: "bottom-start",
        });
        flush();
        expect(status_item().textContent).toBe("Edit statusShiftY");
        // An emoji alone says there is no text, as in the web app.
        expect(text_of(card()!, ".user-card-no-status-text")).toBe("No status text");
        card()!.querySelector<HTMLElement>(".user-card-clear-status")!.click();
        flush();
        expect(app.actions.calls.at(-1)?.[0]).toBe("update_user_status");
    });

    it("shows deactivated users and bots", () => {
        const state = make_app_state();
        state.users[12] = {...state.users[12]!, is_active: false, timezone: "UTC"};
        state.users[30] = make_user({user_id: 30, full_name: "Welcome Bot", is_bot: true});
        const {card} = open_card(12, {state});
        expect(text_of(card()!, ".user-card-deactivated")).toBe("This user has been deactivated.");
        expect(card()!.querySelector(".user-card-local-time")).toBeNull();
        expect(labels(card()!)).not.toContain("Send direct message");
        expect(labels(card()!)).toContain("View direct messages");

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

    it("shows only the name of deleted users", () => {
        const state = make_app_state();
        state.users[12] = {...state.users[12]!, is_active: false, is_deleted: true};
        const {card} = open_card(12, {state});
        expect(text_of(card()!, ".user-card-name")).toBe(state.users[12].full_name);
        expect(text_of(card()!, ".user-card-role")).toBe("This user has been deleted.");
        expect(labels(card()!)).toEqual([]);
    });

    it("lets administrators manage and reactivate users, but not themselves or system bots", () => {
        const state = make_app_state();
        state.users[11] = {...state.users[11]!, role: 200};
        state.users[12] = {...state.users[12]!, is_active: false};
        state.users[30] = make_user({
            user_id: 30,
            full_name: "Welcome Bot",
            is_bot: true,
            is_system_bot: true,
        });
        state.users[31] = make_user({user_id: 31, full_name: "Old Bot", is_bot: true});
        const {app, card} = open_card(8, {state});
        expect(labels(card()!).at(-1)).toBe("Manage this user");
        window.location.hash = "";
        [...card()!.querySelectorAll<HTMLElement>(".popover-menu-item")].at(-1)!.click();
        flush();
        expect(card()).toBeNull();
        expect(window.location.hash).toBe("#user/8");
        window.location.hash = "";

        const open = (user_id: number): HTMLElement => {
            const other_anchor = document.createElement("button");
            document.body.append(other_anchor);
            toggle_popover({
                kind: "user_card",
                user_id,
                anchor: other_anchor,
                placement: "bottom-start",
            });
            flush();
            return card()!;
        };
        expect(labels(open(11))).not.toContain("Manage this user");
        expect(labels(open(30))).not.toContain("Manage this bot");
        expect(labels(open(31)).at(-1)).toBe("Manage this bot");

        expect(labels(open(12)).slice(-2)).toEqual(["Manage this user", "Reactivate this user"]);
        [...card()!.querySelectorAll<HTMLElement>(".popover-menu-item")].at(-1)!.click();
        flush();
        expect(card()!.querySelector(".popover-confirm")!.getAttribute("aria-label")).toBe(
            "Reactivate Othello, the Moor of Venice",
        );
        expect(text_of(card()!, ".popover-confirm-detail")).toBe(
            "Othello, the Moor of Venice will have the same role, channel subscriptions, user group memberships, and other settings and permissions as they did prior to deactivation.",
        );
        card()!.querySelector<HTMLElement>(".popover-confirm-accept")!.click();
        flush();
        expect(app.actions.calls).toEqual([["reactivate_user", 12]]);
        expect(card()).toBeNull();
    });

    it("has no manage items for other users", () => {
        const state = make_app_state();
        state.users[12] = {...state.users[12]!, is_active: false};
        const {card} = open_card(12, {state});
        expect(labels(card()!)).not.toContain("Manage this user");
        expect(labels(card()!)).not.toContain("Reactivate this user");
    });

    it("shows a bot's owner, whose card it opens", () => {
        const state = make_app_state();
        state.users[31] = make_user({
            user_id: 31,
            full_name: "Notify Bot",
            is_bot: true,
            bot_owner_id: 8,
        });
        state.users[32] = make_user({
            user_id: 32,
            full_name: "Welcome Bot",
            is_bot: true,
            is_system_bot: true,
            bot_owner_id: 8,
        });
        const {app, card} = open_card(31, {state});
        expect(text_of(card()!, ".user-card-bot-owner")).toBe("Bot ownerKing Hamlet");
        card()!.querySelector<HTMLElement>(".user-chip")!.click();
        flush();
        expect(card()!.getAttribute("aria-label")).toBe("King Hamlet");
        expect(card()!.querySelector(".user-card-bot-owner")).toBeNull();
        close_popover();
        flush();
        toggle_popover({
            kind: "user_card",
            user_id: 32,
            anchor: anchor!,
            placement: "bottom-start",
        });
        flush();
        expect(card()!.querySelector(".user-card-bot-owner")).toBeNull();
        expect(text_of(card()!, ".user-card-role")).toBe("System bot");
        expect(app.actions.calls).toEqual([]);
    });

    it("closes when opened again from the same anchor", () => {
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
        expect(card()!.getAttribute("aria-label")).toBe("Unknown user");
    });

    it("shows a user the client does not know as an unknown user", () => {
        const {card} = open_card(99);
        const element = card()!;
        expect(element.classList).toContain("user-card-unknown");
        expect(text_of(element, ".user-card-name")).toBe("Unknown user");
        expect(element.querySelector("img")!.getAttribute("src")).toBe("/avatar/99");
        expect(labels(element)).toEqual(["View messages sent"]);
        expect(
            element.querySelector<HTMLAnchorElement>("a.popover-menu-item")!.getAttribute("href"),
        ).toBe("#narrow/sender/99");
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

    it("replies mentioning the user from a message's card, with the sender's shortcuts", () => {
        const message = make_channel_message({id: 5, sender_id: 8});
        const state = make_app_state({messages: {5: message}});
        state.user_groups[15] = make_user_group({id: 15, name: "role:everyone", members: [8, 11]});
        const app = render_with_app(
            () => (
                <>
                    <MessageRow message={message} include_sender />
                    <PopoverLayer />
                </>
            ),
            {state},
        );
        rendered = app;
        const requests: unknown[] = [];
        const stop = compose_controller(app.state).handle_requests((request) => {
            requests.push(request);
        });
        app.container.querySelector<HTMLElement>(".message-sender-name")!.click();
        flush();
        const card = app.container.querySelector<HTMLElement>(".user-card")!;
        const items = [...card.querySelectorAll<HTMLElement>(".popover-menu-item")];
        expect(items.map((item) => item.dataset["tooltipHotkey"])).toEqual([
            "Shift R",
            "@",
            ...Array.from({length: items.length - 2}, () => undefined),
        ]);
        expect(items.map((item) => item_name(item))).toEqual([
            "Send direct message",
            "Reply mentioning user",
            "View profile",
            "View direct messages",
            "View messages sent",
            "Mute this user",
        ]);
        items[1]!.click();
        flush();
        stop();
        expect(requests).toEqual([
            {
                kind: "start",
                options: {
                    message_type: "channel",
                    trigger: "message_reply",
                    channel_id: message.stream_id,
                    topic: message.topic,
                    keep_composebox_empty: true,
                },
            },
            {kind: "insert_inline", text: "@**King Hamlet**"},
        ]);
        expect(app.container.querySelector(".user-card")).toBeNull();
    });

    it("opens from a mention in a message, but not a mention of everyone", () => {
        const message = make_channel_message({
            id: 5,
            sender_id: 8,
            content:
                '<p><span class="user-mention" data-user-id="12">@Othello</span> ' +
                '<span class="user-mention silent" data-user-id="99">Someone</span> ' +
                '<span class="user-mention" data-user-id="*">@all</span></p>',
        });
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
        const [othello, unknown, everyone] = app.container.querySelectorAll<HTMLElement>(
            ":scope .message-content .user-mention",
        );
        const card = (): HTMLElement | null => app.container.querySelector(".user-card");
        everyone!.click();
        flush();
        expect(card()).toBeNull();
        othello!.click();
        flush();
        expect(card()!.getAttribute("aria-label")).toBe("Othello, the Moor of Venice");
        // A mention is not the sender, so no sender shortcuts show.
        expect(labels(card()!)).toContain("Reply mentioning user");
        expect(card()!.querySelector("[data-tooltip-hotkey]")).toBeNull();
        unknown!.click();
        flush();
        expect(card()!.getAttribute("aria-label")).toBe("Unknown user");
        unknown!.click();
        flush();
        expect(card()).toBeNull();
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
        expect(button.getAttribute("aria-label")).toBe("View user card");
        expect(button.getAttribute("aria-expanded")).toBe("false");
        button.click();
        flush();
        expect(app.container.querySelector(".user-card")!.getAttribute("aria-label")).toBe(
            "King Hamlet",
        );
        expect(button.getAttribute("aria-expanded")).toBe("true");
    });
});
