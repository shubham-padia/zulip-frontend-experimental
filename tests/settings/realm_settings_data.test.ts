import {describe, expect, it} from "vitest";

import {parse_register_response} from "../../src/api/register.ts";
import type {PermissionSettingConfig} from "../../src/settings/realm_settings_data.ts";
import {
    MAX_CUSTOM_TIME_LIMIT,
    announcement_channel_options,
    code_block_language_options,
    digest_weekday_options,
    empty_group_setting_placeholder,
    find_group_by_name,
    get_group_setting_suggestions,
    get_realm_permission_config,
    group_member_count,
    is_system_group_allowed,
    is_valid_absolute_url,
    jitsi_server_input,
    jitsi_server_param,
    language_display_name,
    language_options,
    media_preview_size_options,
    message_retention_days,
    message_retention_input,
    message_retention_param,
    named_id_options,
    normalize_group_setting_value,
    org_join_restriction,
    org_join_restriction_params,
    org_type_options,
    pill_group_name,
    pills_from_value,
    system_group_option_name,
    system_group_options,
    time_limit_input,
    time_limit_options,
    time_limit_param,
    time_limit_seconds,
    topics_policy_options,
    value_from_pills,
    waiting_period_days,
    waiting_period_input,
    waiting_period_options,
} from "../../src/settings/realm_settings_data.ts";
import {build_initial_state} from "../../src/state/initial_state.ts";
import type {AppState} from "../../src/state/types.ts";
import {make_channel, make_user, make_user_group} from "../fixtures/app_state.ts";
import register_payload from "../fixtures/dev_server/register.json";

// The dev server's groups: 9 nobody, 10 owners, 11 administrators,
// 12 moderators, 13 full members, 14 members, 15 everyone, 16
// internet, 24 hamletcharacters.
function dev_state(): AppState {
    return build_initial_state(parse_register_response(register_payload));
}

function config(fields: Partial<PermissionSettingConfig> = {}): PermissionSettingConfig {
    return {
        require_system_group: false,
        allow_internet_group: false,
        allow_nobody_group: true,
        allow_everyone_group: false,
        allowed_system_groups: [],
        ...fields,
    };
}

describe("group setting configuration", () => {
    it("reads the server's rules for a setting", () => {
        const state = dev_state();
        expect(
            get_realm_permission_config(state.settings_data, "can_access_all_users_group"),
        ).toEqual({
            allow_nobody_group: false,
            allow_everyone_group: true,
            require_system_group: true,
            allow_internet_group: false,
            allowed_system_groups: ["role:everyone", "role:members"],
        });
        expect(get_realm_permission_config(state.settings_data, "no_such_group")).toBeUndefined();
        expect(get_realm_permission_config({}, "can_create_groups")).toBeUndefined();
    });

    it("names system groups as dropdowns do", () => {
        expect(
            [
                "role:internet",
                "role:everyone",
                "role:members",
                "role:fullmembers",
                "role:moderators",
                "role:administrators",
                "role:owners",
                "role:nobody",
                "hamletcharacters",
            ].map((name) => system_group_option_name(name)),
        ).toEqual([
            "Everyone on the internet",
            "Admins, moderators, members and guests",
            "Admins, moderators and members",
            "Admins, moderators and full members",
            "Admins and moderators",
            "Admins",
            "Owners",
            "Nobody",
            "hamletcharacters",
        ]);
    });

    it("allows system groups by the server's rules", () => {
        const picker = {for_picker: true, waiting_period_threshold: 3};
        const dropdown = {for_picker: false, waiting_period_threshold: 0};
        expect(is_system_group_allowed("role:internet", config(), picker)).toBe(false);
        expect(
            is_system_group_allowed("role:internet", config({allow_internet_group: true}), picker),
        ).toBe(true);
        expect(is_system_group_allowed("role:nobody", config(), picker)).toBe(false);
        expect(is_system_group_allowed("role:nobody", config(), dropdown)).toBe(true);
        expect(
            is_system_group_allowed("role:nobody", config({allow_nobody_group: false}), dropdown),
        ).toBe(false);
        expect(is_system_group_allowed("role:everyone", config(), picker)).toBe(false);
        expect(
            is_system_group_allowed(
                "role:owners",
                config({allowed_system_groups: ["role:members"]}),
                picker,
            ),
        ).toBe(false);
        expect(is_system_group_allowed("role:fullmembers", config(), picker)).toBe(true);
        expect(
            is_system_group_allowed("role:fullmembers", config(), {
                for_picker: true,
                waiting_period_threshold: 0,
            }),
        ).toBe(false);
        expect(is_system_group_allowed("role:fullmembers", config(), dropdown)).toBe(true);
    });

    it("lists the system groups of a dropdown setting", () => {
        const state = dev_state();
        expect(
            system_group_options(
                state,
                config({
                    require_system_group: true,
                    allowed_system_groups: [
                        "role:moderators",
                        "role:administrators",
                        "role:owners",
                        "role:nobody",
                    ],
                }),
                0,
            ),
        ).toEqual([
            {value: "12", label: "Admins and moderators"},
            {value: "11", label: "Admins"},
            {value: "10", label: "Owners"},
            {value: "9", label: "Nobody"},
        ]);
        // A server without the groups offers none.
        expect(system_group_options({user_groups: {}}, config(), 0)).toEqual([]);
    });

    it("finds groups by name", () => {
        const state = dev_state();
        expect(find_group_by_name(state, "role:owners")?.id).toBe(10);
        expect(find_group_by_name(state, "missing")).toBeUndefined();
    });
});

describe("group setting pills", () => {
    const state = dev_state();

    it("shows a value as pills, groups first", () => {
        expect(pills_from_value(11, state)).toEqual([{type: "user_group", group_id: 11}]);
        expect(pills_from_value(9, state)).toEqual([]);
        expect(
            pills_from_value({direct_members: [8, 10], direct_subgroups: [24, 9]}, state),
        ).toEqual([
            {type: "user_group", group_id: 24},
            {type: "user", user_id: 8},
            {type: "user", user_id: 10},
        ]);
    });

    it("turns pills into the value the API takes", () => {
        expect(value_from_pills([], state)).toBe(9);
        expect(value_from_pills([], {user_groups: {}})).toEqual({
            direct_members: [],
            direct_subgroups: [],
        });
        expect(value_from_pills([{type: "user_group", group_id: 12}], state)).toBe(12);
        expect(
            value_from_pills(
                [
                    {type: "user", user_id: 10},
                    {type: "user_group", group_id: 24},
                    {type: "user_group", group_id: 12},
                    {type: "user", user_id: 8},
                ],
                state,
            ),
        ).toEqual({direct_subgroups: [12, 24], direct_members: [8, 10]});
        expect(value_from_pills([{type: "user", user_id: 8}], state)).toEqual({
            direct_subgroups: [],
            direct_members: [8],
        });
    });

    it("normalizes values that show the same pills", () => {
        expect(
            normalize_group_setting_value({direct_members: [], direct_subgroups: [11]}, state),
        ).toBe(11);
        expect(
            normalize_group_setting_value({direct_members: [], direct_subgroups: []}, state),
        ).toBe(9);
    });

    it("counts a group's active members, with its subgroups", () => {
        const administrators = state.user_groups[11]!;
        expect(group_member_count(administrators, state)).toBe(2);
        const deactivated: AppState = {
            ...state,
            users: {...state.users, 9: {...state.users[9]!, is_active: false}},
        };
        expect(group_member_count(administrators, deactivated)).toBe(1);
    });

    it("names groups as pills do", () => {
        expect(pill_group_name(state.user_groups[14]!)).toBe("Everyone except guests");
        expect(pill_group_name(state.user_groups[24]!)).toBe("hamletcharacters");
    });
});

describe("get_group_setting_suggestions", () => {
    const state = dev_state();
    const names = (items: ReturnType<typeof get_group_setting_suggestions>): string[] =>
        items.map((item) =>
            item.type === "user_group" ? `group:${item.group.name}` : item.user.full_name,
        );

    it("suggests allowed groups first, then people, without those already chosen", () => {
        const items = get_group_setting_suggestions("", {
            state,
            config: config(),
            pills: [
                {type: "user_group", group_id: 11},
                {type: "user", user_id: 6},
            ],
            waiting_period_threshold: 0,
        });
        const listed = names(items);
        expect(listed.slice(0, 5)).toEqual([
            "group:role:members",
            "group:role:moderators",
            "group:role:owners",
            "group:hamletcharacters",
            // Then people, by name, with bots last.
            "Cordelia, Lear's daughter",
        ]);
        expect(listed).not.toContain("group:role:administrators");
        expect(listed).not.toContain("group:role:fullmembers");
        expect(listed).not.toContain("group:role:everyone");
        expect(listed).not.toContain("aaron");
        // Guests only where everyone may have the permission.
        expect(listed).not.toContain("Polonius");
        expect(listed.at(-1)).toBe("Zulip Webhook Bot");
    });

    it("leaves out other groups for settings of system groups, and adds guests", () => {
        const listed = names(
            get_group_setting_suggestions("", {
                state,
                config: config({require_system_group: true, allow_everyone_group: true}),
                pills: [],
                waiting_period_threshold: 3,
            }),
        );
        expect(listed).toContain("group:role:everyone");
        expect(listed).toContain("group:role:fullmembers");
        expect(listed).not.toContain("group:hamletcharacters");
        expect(listed).toContain("Polonius");
    });

    it("ranks exact matches, then prefixes, then word matches", () => {
        const people: AppState = {
            ...state,
            users: {
                1: make_user({user_id: 1, full_name: "Mod", email: "a@zulip.com"}),
                2: make_user({user_id: 2, full_name: "Moderna", email: "b@zulip.com"}),
                3: make_user({user_id: 3, full_name: "Ann Mod", email: "c@zulip.com"}),
                4: make_user({user_id: 4, full_name: "Zed", email: "mod@zulip.com"}),
                5: make_user({
                    user_id: 5,
                    full_name: "Zed Bot",
                    email: "mod-bot@zulip.com",
                    is_bot: true,
                }),
                6: make_user({user_id: 6, full_name: "Inactive Mod", is_active: false}),
            },
        };
        expect(
            names(
                get_group_setting_suggestions("mod", {
                    state: people,
                    config: config(),
                    pills: [],
                    waiting_period_threshold: 0,
                }),
            ),
        ).toEqual(["Mod", "group:role:moderators", "Moderna", "Zed", "Zed Bot", "Ann Mod"]);
    });

    it("matches groups by their shown names, and sorts groups by name", () => {
        const groups: AppState = {
            ...state,
            users: {},
            user_groups: {
                ...state.user_groups,
                30: make_user_group({id: 30, name: "everyone-fans"}),
                31: make_user_group({id: 31, name: "deactivated fans", deactivated: true}),
            },
        };
        expect(
            names(
                get_group_setting_suggestions("Everyone", {
                    state: groups,
                    config: config({allow_everyone_group: true}),
                    pills: [],
                    waiting_period_threshold: 0,
                }),
            ),
        ).toEqual(["group:role:everyone", "group:role:members", "group:everyone-fans"]);
    });

    it("puts groups before people that match as well", () => {
        const people: AppState = {
            ...state,
            users: {
                1: make_user({user_id: 1, full_name: "Hamlet B"}),
                2: make_user({user_id: 2, full_name: "Hamlet A"}),
            },
        };
        expect(
            names(
                get_group_setting_suggestions("hamlet", {
                    state: people,
                    config: config(),
                    pills: [],
                    waiting_period_threshold: 0,
                }),
            ),
        ).toEqual(["group:hamletcharacters", "Hamlet A", "Hamlet B"]);
    });

    it("puts groups before people in the same rank", () => {
        const people: AppState = {
            ...state,
            users: {1: make_user({user_id: 1, full_name: "Sévérine"})},
            user_groups: {30: make_user_group({id: 30, name: "sevens"})},
        };
        expect(
            names(
                get_group_setting_suggestions("sev", {
                    state: people,
                    config: config(),
                    pills: [],
                    waiting_period_threshold: 0,
                }),
            ),
        ).toEqual(["group:sevens", "Sévérine"]);
    });

    it("stops at the typeahead's limit", () => {
        const many: AppState = {
            ...state,
            users: Object.fromEntries(
                Array.from({length: 60}, (_, i) => [
                    i + 100,
                    make_user({user_id: i + 100, full_name: `Person ${i}`}),
                ]),
            ),
        };
        expect(
            get_group_setting_suggestions("person", {
                state: many,
                config: config(),
                pills: [],
                waiting_period_threshold: 0,
            }),
        ).toHaveLength(50);
    });
});

describe("time limits", () => {
    it("offers the web app's choices", () => {
        expect(time_limit_options().map((option) => option.value)).toEqual([
            "any_time",
            "120",
            "600",
            "3600",
            "86400",
            "604800",
            "custom_period",
        ]);
        expect(time_limit_options()[2]!.label).toBe("Up to 10 minutes after posting");
    });

    it("shows a limit as a choice and minutes", () => {
        expect(time_limit_input(null)).toEqual({choice: "any_time", custom: ""});
        expect(time_limit_input(600)).toEqual({choice: "600", custom: "10"});
        expect(time_limit_input(900)).toEqual({choice: "custom_period", custom: "15"});
        expect(time_limit_input(100)).toEqual({choice: "custom_period", custom: "1.7"});
    });

    it("reads the limit in seconds", () => {
        expect(time_limit_seconds({choice: "any_time", custom: ""})).toBeNull();
        expect(time_limit_seconds({choice: "3600", custom: ""})).toBe(3600);
        expect(time_limit_seconds({choice: "custom_period", custom: "15"})).toBe(900);
        expect(time_limit_seconds({choice: "custom_period", custom: "1.55"})).toBe(96);
        expect(time_limit_seconds({choice: "custom_period", custom: "24a"})).toBeUndefined();
        expect(time_limit_seconds({choice: "custom_period", custom: "0"})).toBeUndefined();
        expect(time_limit_seconds({choice: "custom_period", custom: "-3"})).toBeUndefined();
        expect(
            time_limit_seconds({
                choice: "custom_period",
                custom: String(MAX_CUSTOM_TIME_LIMIT),
            }),
        ).toBeUndefined();
    });

    it("sends any time as unlimited", () => {
        expect(time_limit_param(null)).toBe('"unlimited"');
        expect(time_limit_param(600)).toBe(600);
    });

    it("reads the waiting period in days", () => {
        expect(waiting_period_options().map((option) => option.value)).toEqual([
            "0",
            "3",
            "custom_period",
        ]);
        expect(waiting_period_input(0)).toEqual({choice: "0", custom: "0"});
        expect(waiting_period_input(3)).toEqual({choice: "3", custom: "3"});
        expect(waiting_period_input(10)).toEqual({choice: "custom_period", custom: "10"});
        expect(waiting_period_days({choice: "3", custom: ""})).toBe(3);
        expect(waiting_period_days({choice: "custom_period", custom: "0"})).toBe(0);
        expect(waiting_period_days({choice: "custom_period", custom: "x"})).toBeUndefined();
        expect(waiting_period_days({choice: "custom_period", custom: "-1"})).toBeUndefined();
        expect(
            waiting_period_days({choice: "custom_period", custom: "3000000000"}),
        ).toBeUndefined();
    });

    it("reads the message retention period", () => {
        expect(message_retention_input(-1)).toEqual({choice: "unlimited", custom: ""});
        expect(message_retention_input(30)).toEqual({choice: "custom_period", custom: "30"});
        expect(message_retention_days({choice: "unlimited", custom: ""})).toBe(-1);
        expect(message_retention_days({choice: "custom_period", custom: "30"})).toBe(30);
        expect(message_retention_days({choice: "custom_period", custom: "0"})).toBeUndefined();
        expect(message_retention_days({choice: "custom_period", custom: "a"})).toBeUndefined();
        expect(
            message_retention_days({choice: "custom_period", custom: "3000000000"}),
        ).toBeUndefined();
        expect(message_retention_param(-1)).toBe('"unlimited"');
        expect(message_retention_param(30)).toBe(30);
    });
});

describe("other settings", () => {
    it("maps the join restriction to its two booleans", () => {
        expect(org_join_restriction(true, true)).toBe("only_selected_domain");
        expect(org_join_restriction(false, true)).toBe("no_disposable_email");
        expect(org_join_restriction(false, false)).toBe("no_restriction");
        expect(org_join_restriction_params("only_selected_domain")).toEqual({
            emails_restricted_to_domains: true,
            disallow_disposable_email_addresses: false,
        });
        expect(org_join_restriction_params("no_disposable_email")).toEqual({
            emails_restricted_to_domains: false,
            disallow_disposable_email_addresses: true,
        });
    });

    it("reads and checks the Jitsi server", () => {
        expect(jitsi_server_input(null)).toEqual({choice: "server_default", custom: ""});
        expect(jitsi_server_input("https://jitsi.example.com")).toEqual({
            choice: "custom",
            custom: "https://jitsi.example.com",
        });
        expect(is_valid_absolute_url("https://jitsi.example.com")).toBe(true);
        expect(is_valid_absolute_url("jitsi.example.com")).toBe(false);
        expect(jitsi_server_param({choice: "server_default", custom: "x"})).toBe('"default"');
        expect(jitsi_server_param({choice: "custom", custom: "https://j.example.com"})).toBe(
            '"https://j.example.com"',
        );
        expect(jitsi_server_param({choice: "custom", custom: "nope"})).toBeUndefined();
    });

    it("offers the unspecified organization type only while it is set", () => {
        expect(org_type_options(10)[0]).toEqual({value: "10", label: "Business"});
        expect(org_type_options(10)).toHaveLength(12);
        expect(org_type_options(0)[0]).toEqual({value: "0", label: ""});
    });

    it("names languages in their own language, sorted", () => {
        expect(language_display_name("de")).toBe("Deutsch");
        expect(language_display_name("en")).toBe("English (United States)");
        expect(language_display_name("cy")).toBe("Cymraeg");
        expect(language_display_name("mn")).toBe("Монгол");
        expect(language_display_name("si")).toBe("සිංහල");
        const options = language_options();
        expect(options.find((option) => option.value === "de")?.label).toBe("Deutsch");
        const labels = options.map((option) => option.label);
        expect(labels).toEqual(labels.toSorted((a, b) => a.localeCompare(b)));
    });

    it("gives the placeholder of an empty picker", () => {
        expect(empty_group_setting_placeholder("can_create_groups", true)).toBe(
            "Nobody. Add roles, groups or users",
        );
        expect(empty_group_setting_placeholder("can_create_groups", false)).toBe("Nobody");
        expect(empty_group_setting_placeholder("can_add_subscribers_group", true)).toBe(
            "Administrators. Add roles, groups or users",
        );
        expect(empty_group_setting_placeholder("can_set_topics_policy_group", false)).toBe(
            "Administrators",
        );
        expect(empty_group_setting_placeholder("can_delete_own_message_group", true)).toBe(
            "Add roles, groups or users",
        );
        expect(empty_group_setting_placeholder("can_create_write_only_bots_group", false)).toBe("");
    });

    it("lists announcement channels by name, after Disabled", () => {
        const channels = [
            make_channel({stream_id: 10, name: "Verona", color: "red"}),
            make_channel({stream_id: 9, name: "Denmark", color: "blue"}),
            make_channel({stream_id: 11, name: "core team", invite_only: true, color: "green"}),
        ];
        const disabled = {value: -1, name: "Disabled", is_setting_disabled: true};
        const core_team = {
            value: 11,
            name: "core team",
            channel: {invite_only: true, is_web_public: false, color: "green"},
        };
        expect(announcement_channel_options(channels, 9, false)).toEqual([
            disabled,
            core_team,
            {
                value: 9,
                name: "Denmark",
                channel: {invite_only: false, is_web_public: false, color: "blue"},
            },
            {
                value: 10,
                name: "Verona",
                channel: {invite_only: false, is_web_public: false, color: "red"},
            },
        ]);
        expect(announcement_channel_options(channels, -1, true)).toEqual([disabled, core_team]);
        const {color: _, ...unsubscribed} = make_channel({stream_id: 12, name: "Rome"});
        expect(announcement_channel_options([unsubscribed], 12, false)).toEqual([
            disabled,
            {value: 12, name: "Rome", channel: {invite_only: false, is_web_public: false}},
        ]);
        expect(announcement_channel_options(channels, 40, true)).toEqual([
            disabled,
            {value: 40, name: "Cannot view channel"},
            core_team,
        ]);
    });

    it("lists code block languages after none, without repeats", () => {
        expect(code_block_language_options(["Custom", "python"], ["python", "rust"])).toEqual([
            {value: "", name: "No language set", is_setting_disabled: true},
            {value: "Custom", name: "Custom"},
            {value: "python", name: "python"},
            {value: "rust", name: "rust"},
        ]);
    });

    it("lists the server's named options", () => {
        expect(
            named_id_options({
                disabled: {name: "None", id: 0},
                jitsi_meet: {name: "Jitsi Meet", id: 1},
            }),
        ).toEqual([
            {value: "0", label: "None"},
            {value: "1", label: "Jitsi Meet"},
        ]);
    });

    it("lists fixed choices", () => {
        expect(digest_weekday_options().map((option) => option.label)).toEqual([
            "Monday",
            "Tuesday",
            "Wednesday",
            "Thursday",
            "Friday",
            "Saturday",
            "Sunday",
        ]);
        expect(media_preview_size_options().map((option) => option.value)).toEqual([
            "100",
            "150",
            "200",
        ]);
        expect(topics_policy_options("general chat")).toEqual([
            {value: "allow_empty_topic", label: "Allow “general chat”"},
            {value: "disable_empty_topic", label: "No “general chat” topic"},
        ]);
    });
});
