// The logic behind the organization profile, settings and
// permissions sections, as zulip/zulip's web/src/settings_org.ts,
// settings_components.ts, group_setting_pill.ts and
// group_permission_settings.ts (Apache-2.0): which groups and users a
// group setting may name, how its pills map to its value, and how the
// time limit, retention and join restriction controls map to the
// values the API takes.

import * as z from "zod/mini";

import {$t} from "../i18n.ts";
import {build_people_matcher} from "../people.ts";
import type {AppState, ChannelInfo, GroupSettingValue, User, UserGroup} from "../state/types.ts";
import {get_recursive_group_members} from "../state/user_groups.ts";
import {
    MAX_ITEMS,
    get_display_group_name,
    group_matching_names,
} from "../typeahead/people_ranking.ts";
import {
    clean_query_lowercase,
    contains_diacritics,
    query_matches_string_in_order,
    triage_raw,
} from "../typeahead/typeahead.ts";

import type {SettingsDropdownOption} from "./controls/settings_dropdown.tsx";
import type {SelectOption} from "./settings_controls.tsx";
import type {SettingsData} from "./settings_data.ts";
import {read_setting} from "./settings_data.ts";

type GroupsState = Pick<AppState, "user_groups">;
type PeopleState = Pick<AppState, "users" | "user_groups">;

// What the server allows in a group setting; see
// server_supported_permission_settings in
// https://zulip.com/api/register-queue.
export const permission_setting_config_schema = z.object({
    require_system_group: z.boolean(),
    allow_internet_group: z.boolean(),
    allow_nobody_group: z.boolean(),
    allow_everyone_group: z.boolean(),
    allowed_system_groups: z.array(z.string()),
});
export type PermissionSettingConfig = z.infer<typeof permission_setting_config_schema>;

const supported_permission_settings_schema = z.object({
    realm: z.record(z.string(), permission_setting_config_schema),
});

export function get_realm_permission_config(
    data: SettingsData,
    setting_name: string,
): PermissionSettingConfig | undefined {
    return read_setting(
        data,
        "server_supported_permission_settings",
        supported_permission_settings_schema,
    )?.realm[setting_name];
}

// The system groups, in the order the web app lists them.
export const system_group_names = [
    "role:internet",
    "role:everyone",
    "role:members",
    "role:fullmembers",
    "role:moderators",
    "role:administrators",
    "role:owners",
    "role:nobody",
] as const;

// How a dropdown of system groups names them, as the web app's
// system_user_groups_list dropdown_option_name.
export function system_group_option_name(group_name: string): string {
    switch (group_name) {
        case "role:internet":
            return $t({defaultMessage: "Everyone on the internet"});
        case "role:everyone":
            return $t({defaultMessage: "Admins, moderators, members and guests"});
        case "role:members":
            return $t({defaultMessage: "Admins, moderators and members"});
        case "role:fullmembers":
            return $t({defaultMessage: "Admins, moderators and full members"});
        case "role:moderators":
            return $t({defaultMessage: "Admins and moderators"});
        case "role:administrators":
            return $t({defaultMessage: "Admins"});
        case "role:owners":
            return $t({defaultMessage: "Owners"});
        case "role:nobody":
            return $t({defaultMessage: "Nobody"});
    }
    return group_name;
}

export function find_group_by_name(state: GroupsState, name: string): UserGroup | undefined {
    return Object.values(state.user_groups).find((group) => group.name === name);
}

// As the web app's check_system_user_group_allowed_for_setting. The
// pill picker never offers "Nobody", which is an empty picker, and
// hides full members while every member is a full member.
export function is_system_group_allowed(
    group_name: string,
    config: PermissionSettingConfig,
    options: {for_picker: boolean; waiting_period_threshold: number},
): boolean {
    if (!config.allow_internet_group && group_name === "role:internet") {
        return false;
    }
    if ((!config.allow_nobody_group || options.for_picker) && group_name === "role:nobody") {
        return false;
    }
    if (!config.allow_everyone_group && group_name === "role:everyone") {
        return false;
    }
    if (
        config.allowed_system_groups.length > 0 &&
        !config.allowed_system_groups.includes(group_name)
    ) {
        return false;
    }
    return !(
        group_name === "role:fullmembers" &&
        options.for_picker &&
        options.waiting_period_threshold === 0
    );
}

// The options of a setting that names one system group, such as who
// can create web-public channels.
export function system_group_options(
    state: GroupsState,
    config: PermissionSettingConfig,
    waiting_period_threshold: number,
): SelectOption[] {
    const options: SelectOption[] = [];
    for (const name of system_group_names) {
        const group = find_group_by_name(state, name);
        if (
            group !== undefined &&
            is_system_group_allowed(name, config, {for_picker: false, waiting_period_threshold})
        ) {
            options.push({value: String(group.id), label: system_group_option_name(name)});
        }
    }
    return options;
}

export type GroupSettingPill =
    {type: "user_group"; group_id: number} | {type: "user"; user_id: number};

// The pills of a value: its groups, then its users. "Nobody" shows
// as no pills.
export function pills_from_value(value: GroupSettingValue, state: GroupsState): GroupSettingPill[] {
    const group_ids = typeof value === "number" ? [value] : value.direct_subgroups;
    const pills: GroupSettingPill[] = group_ids
        .filter((group_id) => state.user_groups[group_id]?.name !== "role:nobody")
        .map((group_id) => ({type: "user_group", group_id}));
    if (typeof value !== "number") {
        for (const user_id of value.direct_members) {
            pills.push({type: "user", user_id});
        }
    }
    return pills;
}

// As the web app's get_group_setting_widget_value: no pills is the
// "Nobody" group, one group pill is that group, and anything else
// lists its users and groups, sorted.
export function value_from_pills(pills: GroupSettingPill[], state: GroupsState): GroupSettingValue {
    const direct_subgroups: number[] = [];
    const direct_members: number[] = [];
    for (const pill of pills) {
        if (pill.type === "user_group") {
            direct_subgroups.push(pill.group_id);
        } else {
            direct_members.push(pill.user_id);
        }
    }
    if (direct_members.length === 0 && direct_subgroups.length === 0) {
        return find_group_by_name(state, "role:nobody")?.id ?? {direct_members, direct_subgroups};
    }
    const [only_group] = direct_subgroups;
    if (direct_members.length === 0 && direct_subgroups.length === 1 && only_group !== undefined) {
        return only_group;
    }
    direct_subgroups.sort((a, b) => a - b);
    direct_members.sort((a, b) => a - b);
    return {direct_subgroups, direct_members};
}

// A value in the form the pill picker gives it, so that values
// compare equal whenever they show the same pills.
export function normalize_group_setting_value(
    value: GroupSettingValue,
    state: GroupsState,
): GroupSettingValue {
    return value_from_pills(pills_from_value(value, state), state);
}

// The active users in a group and its subgroups, as a pill counts
// them.
export function group_member_count(group: UserGroup, state: PeopleState): number {
    let count = 0;
    for (const user_id of get_recursive_group_members(group, state)) {
        if (state.users[user_id]?.is_active === true) {
            count += 1;
        }
    }
    return count;
}

export type GroupSettingSuggestion =
    {type: "user_group"; group: UserGroup} | {type: "user"; user: User};

function compare_suggestions(a: GroupSettingSuggestion, b: GroupSettingSuggestion): number {
    if (a.type === "user_group" && b.type === "user_group") {
        if (a.group.is_system_group !== b.group.is_system_group) {
            return a.group.is_system_group ? -1 : 1;
        }
        return a.group.name < b.group.name ? -1 : 1;
    }
    if (a.type !== "user" || b.type !== "user") {
        return a.type === "user_group" ? -1 : 1;
    }
    if (a.user.is_bot !== b.user.is_bot) {
        return a.user.is_bot ? 1 : -1;
    }
    return a.user.full_name.localeCompare(b.user.full_name);
}

// The groups and users a picker suggests for a query, as the web
// app's set_up_group_setting_typeahead: the allowed groups and users
// not yet in it, matching groups first, best matches first.
export function get_group_setting_suggestions(
    query: string,
    options: {
        state: PeopleState;
        config: PermissionSettingConfig;
        pills: GroupSettingPill[];
        waiting_period_threshold: number;
    },
): GroupSettingSuggestion[] {
    const {state, config, pills} = options;
    const taken_groups = new Set<number>();
    const taken_users = new Set<number>();
    for (const pill of pills) {
        if (pill.type === "user_group") {
            taken_groups.add(pill.group_id);
        } else {
            taken_users.add(pill.user_id);
        }
    }
    const system_groups: UserGroup[] = [];
    for (const name of system_group_names) {
        const group = find_group_by_name(state, name);
        if (
            group !== undefined &&
            is_system_group_allowed(name, config, {
                for_picker: true,
                waiting_period_threshold: options.waiting_period_threshold,
            })
        ) {
            system_groups.push(group);
        }
    }
    const other_groups = config.require_system_group
        ? []
        : Object.values(state.user_groups).filter(
              (group) => !group.is_system_group && !group.deactivated,
          );
    const groups = [...system_groups, ...other_groups].filter(
        (group) => !taken_groups.has(group.id),
    );
    const users = Object.values(state.users).filter(
        (user) =>
            user.is_active &&
            !taken_users.has(user.user_id) &&
            (config.allow_everyone_group || !user.is_guest),
    );

    const cleaned = clean_query_lowercase(query.trim());
    const should_remove_diacritics = !contains_diacritics(cleaned);
    const people_matcher = build_people_matcher(cleaned);
    const matching_groups =
        cleaned === ""
            ? groups
            : groups.filter((group) =>
                  group_matching_names(group).some((name) =>
                      query_matches_string_in_order(cleaned, name, " ", should_remove_diacritics),
                  ),
              );
    const matching_users = cleaned === "" ? users : users.filter((user) => people_matcher(user));

    const group_items = matching_groups.map((group): GroupSettingSuggestion => ({
        type: "user_group",
        group,
    }));
    const user_items = matching_users.map((user): GroupSettingSuggestion => ({type: "user", user}));
    const by_name = triage_raw(cleaned, user_items, (item) =>
        item.type === "user" ? [item.user.full_name] : [],
    );
    const by_email = triage_raw(cleaned, by_name.no_matches, (item) =>
        item.type === "user" ? [item.user.email] : [],
    );
    const by_group = triage_raw(cleaned, group_items, (item) =>
        item.type === "user_group" ? group_matching_names(item.group) : [],
    );
    const sort = (items: GroupSettingSuggestion[]): GroupSettingSuggestion[] =>
        items.toSorted(compare_suggestions);
    return [
        ...sort([...by_group.exact_matches, ...by_name.exact_matches, ...by_email.exact_matches]),
        ...sort([
            ...by_group.begins_with_case_insensitive_diacritic_matches,
            ...by_name.begins_with_case_insensitive_diacritic_matches,
            ...by_email.begins_with_case_insensitive_diacritic_matches,
            ...by_group.begins_with_case_sensitive_matches,
            ...by_group.begins_with_case_insensitive_matches,
            ...by_name.begins_with_case_sensitive_matches,
            ...by_name.begins_with_case_insensitive_matches,
            ...by_email.begins_with_case_sensitive_matches,
            ...by_email.begins_with_case_insensitive_matches,
        ]),
        ...sort([
            ...by_group.word_boundary_matches,
            ...by_name.word_boundary_matches,
            ...by_email.word_boundary_matches,
        ]),
        ...sort([...by_group.no_matches, ...by_email.no_matches]),
    ].slice(0, MAX_ITEMS);
}

export function pill_group_name(group: UserGroup): string {
    return get_display_group_name(group.name);
}

// The largest custom time limit the server takes, in seconds.
export const MAX_CUSTOM_TIME_LIMIT = 2_147_483_647;

// As the web app's util.check_time_input: NaN for input that is not
// a number, such as "24a"; whole numbers, or one decimal.
function parse_time_input(input: string, keep_decimal = false): number {
    if (Number.isNaN(Number(input))) {
        return NaN;
    }
    if (keep_decimal) {
        return Number.parseFloat(Number.parseFloat(input).toFixed(1));
    }
    return Number.parseInt(input, 10);
}

// A time limit select and its custom input, such as "Time limit for
// editing messages": choice is "any_time", a number of seconds, or
// "custom_period", with the custom limit in minutes.
export type TimeLimitInput = {choice: string; custom: string};

const time_limit_choices = new Set([2 * 60, 10 * 60, 60 * 60, 24 * 60 * 60, 7 * 24 * 60 * 60]);

export function time_limit_options(): SelectOption[] {
    const up_to = (time_limit: string): string =>
        $t({defaultMessage: "Up to {time_limit} after posting"}, {time_limit});
    return [
        {value: "any_time", label: $t({defaultMessage: "Any time"})},
        {value: String(2 * 60), label: up_to($t({defaultMessage: "2 minutes"}))},
        {value: String(10 * 60), label: up_to($t({defaultMessage: "10 minutes"}))},
        {value: String(60 * 60), label: up_to($t({defaultMessage: "1 hour"}))},
        {value: String(24 * 60 * 60), label: up_to($t({defaultMessage: "1 day"}))},
        {value: String(7 * 24 * 60 * 60), label: up_to($t({defaultMessage: "1 week"}))},
        {value: "custom_period", label: $t({defaultMessage: "Custom"})},
    ];
}

// As the web app's get_realm_time_limits_in_minutes.
function seconds_to_minutes_text(seconds: number): string {
    const minutes = seconds / 60;
    return Number.isSafeInteger(minutes) ? String(minutes) : minutes.toFixed(1);
}

export function time_limit_input(seconds: number | null): TimeLimitInput {
    if (seconds === null) {
        return {choice: "any_time", custom: ""};
    }
    return {
        choice: time_limit_choices.has(seconds) ? String(seconds) : "custom_period",
        custom: seconds_to_minutes_text(seconds),
    };
}

// The limit in seconds, null for any time, or undefined for a custom
// limit that is not a positive number of minutes.
export function time_limit_seconds(input: TimeLimitInput): number | null | undefined {
    if (input.choice === "any_time") {
        return null;
    }
    if (input.choice !== "custom_period") {
        return Number.parseInt(input.choice, 10);
    }
    const minutes = parse_time_input(input.custom, true);
    if (Number.isNaN(minutes) || minutes <= 0) {
        return undefined;
    }
    const seconds = Math.floor(minutes * 60);
    return seconds <= MAX_CUSTOM_TIME_LIMIT ? seconds : undefined;
}

// The value PATCH /realm takes for a time limit.
export function time_limit_param(seconds: number | null): string | number {
    return seconds ?? JSON.stringify("unlimited");
}

// The waiting period before new members become full members, in
// days: "None", "3 days" or a custom number of days.
export function waiting_period_options(): SelectOption[] {
    return [
        {value: "0", label: $t({defaultMessage: "None"})},
        {value: "3", label: $t({defaultMessage: "3 days"})},
        {value: "custom_period", label: $t({defaultMessage: "Custom"})},
    ];
}

export function waiting_period_input(days: number): TimeLimitInput {
    return {
        choice: days === 0 || days === 3 ? String(days) : "custom_period",
        custom: String(days),
    };
}

// The waiting period in days, or undefined when the custom input is
// not a whole number of days, 0 or more.
export function waiting_period_days(input: TimeLimitInput): number | undefined {
    if (input.choice !== "custom_period") {
        return Number.parseInt(input.choice, 10);
    }
    const days = parse_time_input(input.custom);
    if (Number.isNaN(days) || days < 0 || days > MAX_CUSTOM_TIME_LIMIT) {
        return undefined;
    }
    return days;
}

// How long the server keeps messages: forever (-1) or a number of
// days.
export const RETAIN_MESSAGES_FOREVER = -1;

export function message_retention_input(days: number): TimeLimitInput {
    return days === RETAIN_MESSAGES_FOREVER
        ? {choice: "unlimited", custom: ""}
        : {choice: "custom_period", custom: String(days)};
}

// The retention period in days, or undefined when the custom input
// is not a positive whole number of days.
export function message_retention_days(input: TimeLimitInput): number | undefined {
    if (input.choice === "unlimited") {
        return RETAIN_MESSAGES_FOREVER;
    }
    const days = parse_time_input(input.custom);
    if (Number.isNaN(days) || days <= 0 || days > MAX_CUSTOM_TIME_LIMIT) {
        return undefined;
    }
    return days;
}

export function message_retention_param(days: number): string | number {
    return days === RETAIN_MESSAGES_FOREVER ? JSON.stringify("unlimited") : days;
}

// "Restrict email domains of new users", which the API keeps as two
// booleans.
export type OrgJoinRestriction = "no_restriction" | "no_disposable_email" | "only_selected_domain";

export function org_join_restriction(
    emails_restricted_to_domains: boolean,
    disallow_disposable_email_addresses: boolean,
): OrgJoinRestriction {
    if (emails_restricted_to_domains) {
        return "only_selected_domain";
    }
    return disallow_disposable_email_addresses ? "no_disposable_email" : "no_restriction";
}

export function org_join_restriction_params(restriction: OrgJoinRestriction): {
    emails_restricted_to_domains: boolean;
    disallow_disposable_email_addresses: boolean;
} {
    return {
        emails_restricted_to_domains: restriction === "only_selected_domain",
        disallow_disposable_email_addresses: restriction === "no_disposable_email",
    };
}

// The Jitsi server of Jitsi Meet calls: the server's default, or a
// custom URL.
export type JitsiServerInput = {choice: "server_default" | "custom"; custom: string};

export function jitsi_server_input(url: string | null): JitsiServerInput {
    return url === null ? {choice: "server_default", custom: ""} : {choice: "custom", custom: url};
}

export function is_valid_absolute_url(url: string): boolean {
    return URL.canParse(url);
}

// The jitsi_server_url that PATCH /realm takes, or undefined for an
// invalid custom URL.
export function jitsi_server_param(input: JitsiServerInput): string | undefined {
    if (input.choice === "server_default") {
        return JSON.stringify("default");
    }
    return is_valid_absolute_url(input.custom) ? JSON.stringify(input.custom) : undefined;
}

// The organization types, as the web app's all_org_type_values. The
// unspecified type, kept by old organizations, is offered only while
// it is the current one.
export function org_type_options(current: number): SelectOption[] {
    const options = [
        {value: "10", label: $t({defaultMessage: "Business"})},
        {value: "20", label: $t({defaultMessage: "Open-source project"})},
        {value: "30", label: $t({defaultMessage: "Education (non-profit)"})},
        {value: "35", label: $t({defaultMessage: "Education (for-profit)"})},
        {value: "40", label: $t({defaultMessage: "Research"})},
        {value: "50", label: $t({defaultMessage: "Event or conference"})},
        {value: "60", label: $t({defaultMessage: "Non-profit (registered)"})},
        {value: "70", label: $t({defaultMessage: "Government"})},
        {value: "80", label: $t({defaultMessage: "Political group"})},
        {value: "90", label: $t({defaultMessage: "Community"})},
        {value: "100", label: $t({defaultMessage: "Personal"})},
        {value: "1000", label: $t({defaultMessage: "Other"})},
    ];
    return current === 0 ? [{value: "0", label: ""}, ...options] : options;
}

// The languages the server translates at least 5% of, from
// zulip/zulip's locale/language_name_map.json, named in their own
// language as the web app's i18n.get_language_display_name does.
const language_codes = [
    "ar",
    "be",
    "bg",
    "ca",
    "cs",
    "cy",
    "da",
    "de",
    "el",
    "en",
    "en-gb",
    "es",
    "et",
    "fa",
    "fi",
    "fr",
    "gu",
    "hi",
    "hr",
    "hu",
    "id",
    "it",
    "ja",
    "ko",
    "mn",
    "nl",
    "pl",
    "pt",
    "pt-pt",
    "ro",
    "ru",
    "si",
    "sl",
    "sr",
    "sv",
    "ta",
    "tl",
    "tr",
    "uk",
    "vi",
    "zh-hans",
    "zh-tw",
];

export function language_display_name(code: string): string {
    switch (code) {
        // Chromium names these in English, as the web app notes.
        case "cy":
            return "Cymraeg";
        case "mn":
            return "Монгол";
        case "si":
            return "සිංහල";
    }
    const locale = code === "en" ? "en-US" : code === "pt" ? "pt-BR" : code;
    const name =
        new Intl.DisplayNames([locale], {type: "language", languageDisplay: "standard"}).of(
            locale,
        ) ?? code;
    return name.replace(/^./u, (first) => first.toLocaleUpperCase(locale));
}

export function language_options(): SelectOption[] {
    return language_codes
        .map((code) => ({value: code, label: language_display_name(code)}))
        .toSorted((a, b) => a.label.localeCompare(b.label));
}

// Settings whose empty picker reads "Administrators", since
// administrators always have these permissions, or nothing, since
// other settings also grant them.
export function empty_group_setting_placeholder(setting_name: string, editable: boolean): string {
    switch (setting_name) {
        case "can_add_subscribers_group":
        case "can_set_topics_policy_group":
        case "can_set_delete_message_policy_group":
            return editable
                ? $t({defaultMessage: "Administrators. Add roles, groups or users"})
                : $t({defaultMessage: "Administrators"});
        case "can_delete_own_message_group":
        case "can_create_write_only_bots_group":
            return editable ? $t({defaultMessage: "Add roles, groups or users"}) : "";
    }
    return editable
        ? $t({defaultMessage: "Nobody. Add roles, groups or users"})
        : $t({defaultMessage: "Nobody"});
}

// The channels an announcement setting may name, by name, after
// "Disabled": those the user can see, subscribed or not, as the web
// app's settings page. Moderation requests go only to private
// channels. A current channel the user cannot see stays as "Cannot
// view channel".
export const DISABLED_CHANNEL_ID = -1;

export function announcement_channel_options(
    channels: readonly (ChannelInfo & {color?: string})[],
    current: number,
    private_only: boolean,
): SettingsDropdownOption<number>[] {
    const options: SettingsDropdownOption<number>[] = channels
        .filter((channel) => !private_only || channel.invite_only)
        .toSorted((a, b) => a.name.localeCompare(b.name))
        .map((channel) => ({
            value: channel.stream_id,
            name: channel.name,
            channel: {
                invite_only: channel.invite_only,
                is_web_public: channel.is_web_public,
                ...(channel.color !== undefined && {color: channel.color}),
            },
        }));
    if (current !== DISABLED_CHANNEL_ID && options.every((o) => o.value !== current)) {
        options.unshift({value: current, name: $t({defaultMessage: "Cannot view channel"})});
    }
    return [
        {
            value: DISABLED_CHANNEL_ID,
            name: $t({defaultMessage: "Disabled"}),
            is_setting_disabled: true,
        },
        ...options,
    ];
}

// The languages of the default code block language: none, the
// organization's code playground languages, then Pygments' languages,
// as the web app's combined_code_language_options.
export function code_block_language_options(
    playground_languages: readonly string[],
    pygments_languages: readonly string[],
): SettingsDropdownOption<string>[] {
    const languages = [...new Set([...playground_languages, ...pygments_languages])];
    return [
        {value: "", name: $t({defaultMessage: "No language set"}), is_setting_disabled: true},
        ...languages.map((language) => ({value: language, name: language})),
    ];
}

// The options of a server-provided {key: {name, id}} record, such as
// realm_available_video_chat_providers.
export const named_options_schema = z.record(
    z.string(),
    z.object({name: z.string(), id: z.number()}),
);

export function named_id_options(options: z.infer<typeof named_options_schema>): SelectOption[] {
    return Object.values(options).map((option) => ({
        value: String(option.id),
        label: option.name,
    }));
}

export function digest_weekday_options(): SelectOption[] {
    return [
        {value: "0", label: $t({defaultMessage: "Monday"})},
        {value: "1", label: $t({defaultMessage: "Tuesday"})},
        {value: "2", label: $t({defaultMessage: "Wednesday"})},
        {value: "3", label: $t({defaultMessage: "Thursday"})},
        {value: "4", label: $t({defaultMessage: "Friday"})},
        {value: "5", label: $t({defaultMessage: "Saturday"})},
        {value: "6", label: $t({defaultMessage: "Sunday"})},
    ];
}

export function media_preview_size_options(): SelectOption[] {
    return [
        {value: "100", label: $t({defaultMessage: "Small"})},
        {value: "150", label: $t({defaultMessage: "Medium"})},
        {value: "200", label: $t({defaultMessage: "Large"})},
    ];
}

export function topics_policy_options(empty_topic_name: string): SelectOption[] {
    return [
        {
            value: "allow_empty_topic",
            label: $t({defaultMessage: "Allow “{empty_topic_name}”"}, {empty_topic_name}),
        },
        {
            value: "disable_empty_topic",
            label: $t({defaultMessage: "No “{empty_topic_name}” topic"}, {empty_topic_name}),
        },
    ];
}

export {group_setting_value_schema} from "../api/register.ts";
