// The preferences form, shared by Personal settings > Preferences and
// by Organization settings > Default user settings, as zulip/zulip's
// web/templates/settings/preferences.hbs and its partials, with the
// behavior of web/src/settings_preferences.ts (Apache-2.0).

import "./preferences_form.css";

import type {JSX} from "@solidjs/web";
import {For, Show, createSignal, createUniqueId} from "solid-js";
import * as z from "zod/mini";

import {has_mac_keyboard} from "../../compose/compose_textarea.ts";
import {$t} from "../../i18n.ts";
import {use_app} from "../../state/app_context.ts";
import {BoundCheckbox, BoundSelect} from "../controls/bound_fields.tsx";
import {InfoDensityControl} from "../controls/info_density_control.tsx";
import {PreferenceIcon} from "../controls/preference_icons.tsx";
import {create_settings_binding} from "../controls/settings_binding.tsx";
import type {SettingsBinding} from "../controls/settings_binding.tsx";
import {SettingsDropdown} from "../controls/settings_dropdown.tsx";
import {$t_jsx} from "../controls/t_jsx.tsx";
import {language_options} from "../language_list.ts";
import {
    SettingsButtonGroup,
    SettingsField,
    SettingsRadioList,
    SettingsSubsection,
} from "../settings_controls.tsx";
import {read_setting} from "../settings_data.ts";
import type {SettingsSource} from "../user_settings_fields.ts";
import {
    color_scheme_codes,
    demote_inactive_streams_options,
    email_address_visibility_options,
    twenty_four_hour_time_options,
    user_list_style_options,
    web_animate_image_previews_options,
    web_channel_default_view_options,
    web_home_view_options,
    web_mark_read_on_scroll_policy_options,
    web_stream_unreads_count_display_policy_options,
} from "../user_settings_fields.ts";

export function PreferencesForm(props: {source: SettingsSource}): JSX.Element {
    return (
        <div class="preferences-form">
            <GeneralSubsection source={props.source} />
            <Show when={props.source === "realm_default"}>
                <PrivacySubsection />
            </Show>
            <EmojiSubsection source={props.source} />
            <NavigationSubsection source={props.source} />
            <InformationSubsection source={props.source} />
            <LeftSidebarSubsection source={props.source} />
        </div>
    );
}

function GeneralSubsection(props: {source: SettingsSource}): JSX.Element {
    const binding = create_settings_binding(props.source);
    const language_id = createUniqueId();
    // As the web app, a saved language asks for a reload, which the
    // translations need.
    const [language_saved, set_language_saved] = createSignal(false);
    const theme_options = (): {value: string; label: string; icon: JSX.Element}[] => [
        {
            value: String(color_scheme_codes.automatic),
            label: $t({defaultMessage: "Automatic theme"}),
            icon: <PreferenceIcon name="monitor" class="preferences-theme-icon" />,
        },
        {
            value: String(color_scheme_codes.light),
            label: $t({defaultMessage: "Light theme"}),
            icon: <PreferenceIcon name="sun" class="preferences-theme-icon" />,
        },
        {
            value: String(color_scheme_codes.dark),
            label: $t({defaultMessage: "Dark theme"}),
            icon: <PreferenceIcon name="moon" class="preferences-theme-icon" />,
        },
    ];
    return (
        <SettingsSubsection
            title={$t({defaultMessage: "General"})}
            status={
                <Show when={language_saved()} fallback={binding.status()}>
                    <span class="settings-save-status settings-save-status-saved" role="status">
                        {$t_jsx(
                            {
                                defaultMessage:
                                    "Saved. Please <z-link>reload</z-link> for the change to take effect.",
                            },
                            {
                                "z-link": (chunks) => (
                                    <button
                                        type="button"
                                        class="preferences-reload-link"
                                        onClick={() => {
                                            window.location.reload();
                                        }}
                                    >
                                        {chunks}
                                    </button>
                                ),
                            },
                        )}
                    </span>
                </Show>
            }
        >
            <Show when={props.source === "user"}>
                <SettingsField
                    label={$t({defaultMessage: "Language"})}
                    for_id={language_id}
                    help_url="/help/change-your-language"
                >
                    <SettingsDropdown
                        id={language_id}
                        list_class="preferences-language-list"
                        value={binding.value("default_language", z.string(), "en")}
                        options={language_options().map((option) => ({
                            value: option.value,
                            name: option.label,
                        }))}
                        on_change={(code) => {
                            void (async () => {
                                if (await binding.set("default_language", code)) {
                                    set_language_saved(true);
                                }
                            })();
                        }}
                    />
                </SettingsField>
            </Show>
            <BoundSelect
                binding={binding}
                name="twenty_four_hour_time"
                label={$t({defaultMessage: "Time format"})}
                options={twenty_four_hour_time_options()}
            />
            <SettingsField
                label={$t({defaultMessage: "Theme"})}
                label_extra={binding.reset_button(["color_scheme"])}
            >
                <SettingsButtonGroup
                    label={$t({defaultMessage: "Theme"})}
                    value={String(
                        binding.value("color_scheme", z.number(), color_scheme_codes.automatic),
                    )}
                    options={theme_options()}
                    disabled={binding.read_only()}
                    on_change={(value) => {
                        void binding.set("color_scheme", Number(value));
                    }}
                />
            </SettingsField>
            <BoundCheckbox
                binding={binding}
                name="enter_sends"
                label={$t_jsx(
                    {defaultMessage: "<kbd>Enter</kbd> sends when composing a message"},
                    {
                        // The web app names the key as Mac keyboards do.
                        kbd: (chunks) => (
                            <kbd class="preferences-kbd">
                                {has_mac_keyboard() ? "Return" : chunks}
                            </kbd>
                        ),
                    },
                )}
            />
            <div class="information-density-settings">
                <InfoDensityControl binding={binding} setting="web_font_size_px" />
                <InfoDensityControl binding={binding} setting="web_line_height_percent" />
            </div>
        </SettingsSubsection>
    );
}

// Only for the organization's defaults: the current user's own
// privacy settings are in the "Account & privacy" section.
function PrivacySubsection(): JSX.Element {
    const binding = create_settings_binding("realm_default");
    return (
        <SettingsSubsection
            title={$t({defaultMessage: "Privacy settings"})}
            status={binding.status()}
        >
            <BoundCheckbox
                binding={binding}
                name="send_private_typing_notifications"
                reset={false}
                label={$t({
                    defaultMessage: "Let recipients see when a user is typing direct messages",
                })}
            />
            <BoundCheckbox
                binding={binding}
                name="send_stream_typing_notifications"
                reset={false}
                label={$t({
                    defaultMessage: "Let recipients see when a user is typing channel messages",
                })}
            />
            <BoundCheckbox
                binding={binding}
                name="send_read_receipts"
                reset={false}
                help_url="/help/read-receipts"
                label={$t({defaultMessage: "Allow other users to view read receipts"})}
            />
            <BoundCheckbox
                binding={binding}
                name="presence_enabled"
                reset={false}
                help_url="/help/status-and-availability"
                label={$t_jsx(
                    {
                        defaultMessage:
                            "Display availability to other users (<i>invisible mode off</i>)",
                    },
                    {i: (chunks) => <i>{chunks}</i>},
                )}
            />
            <BoundSelect
                binding={binding}
                name="email_address_visibility"
                reset={false}
                label={$t({defaultMessage: "Who can access user's email address"})}
                help_url="/help/configure-email-visibility"
                options={email_address_visibility_options()}
            />
        </SettingsSubsection>
    );
}

const emojiset_choices_schema = z.array(z.object({key: z.string(), text: z.string()}));

// Emoji that preview each emoji set, as the web app's.
const emoji_preview_codes = ["1f604", "1f44d", "1f680", "1f389"];

function EmojiSubsection(props: {source: SettingsSource}): JSX.Element {
    const {state} = use_app();
    const binding = create_settings_binding(props.source);
    const choices = (): {key: string; text: string}[] => {
        const settings = read_setting(
            state.settings_data,
            props.source === "user" ? "user_settings" : "realm_user_settings_defaults",
            z.object({emojiset_choices: emojiset_choices_schema}),
        );
        return settings?.emojiset_choices ?? [];
    };
    return (
        <SettingsSubsection title={$t({defaultMessage: "Emoji"})} status={binding.status()}>
            <SettingsField
                label={$t({defaultMessage: "Emoji theme"})}
                label_extra={binding.reset_button(["emojiset"])}
            >
                <SettingsRadioList
                    label={$t({defaultMessage: "Emoji theme"})}
                    value={binding.value("emojiset", z.string(), "google")}
                    disabled={binding.read_only()}
                    options={choices().map((choice) => ({
                        value: choice.key,
                        label: choice.text,
                        extra:
                            choice.key === "text" ? (
                                <span class="preferences-emoji-text">:relaxed:</span>
                            ) : (
                                <For each={emoji_preview_codes}>
                                    {(code) => (
                                        <img
                                            class="preferences-emoji-preview"
                                            src={`/static/generated/emoji/images-${encodeURIComponent(choice.key)}-64/${code}.png`}
                                            alt=""
                                        />
                                    )}
                                </For>
                            ),
                    }))}
                    on_change={(value) => {
                        void binding.set("emojiset", value);
                    }}
                />
            </SettingsField>
            <BoundCheckbox
                binding={binding}
                name="translate_emoticons"
                help_url="/help/configure-emoticon-translations"
                label={$t_jsx(
                    {
                        defaultMessage:
                            "Convert emoticons before sending (<code>:)</code> becomes 🙂)",
                    },
                    {code: (chunks) => <code class="preferences-code">{chunks}</code>},
                )}
            />
            <BoundCheckbox
                binding={binding}
                name="display_emoji_reaction_users"
                label={$t({
                    defaultMessage:
                        "Display names of reacting users when few users have reacted to a message",
                })}
            />
        </SettingsSubsection>
    );
}

function NavigationSubsection(props: {source: SettingsSource}): JSX.Element {
    const binding = create_settings_binding(props.source);
    return (
        <SettingsSubsection title={$t({defaultMessage: "Navigation"})} status={binding.status()}>
            <BoundSelect
                binding={binding}
                name="web_home_view"
                label={$t({defaultMessage: "Home view"})}
                help_url="/help/configure-home-view"
                options={web_home_view_options()}
            />
            <BoundCheckbox
                binding={binding}
                name="web_escape_navigates_to_home_view"
                label={$t({defaultMessage: "Escape key navigates to home view"})}
            />
            <BoundCheckbox
                binding={binding}
                name="web_navigate_to_sent_message"
                label={$t({
                    defaultMessage: "Automatically go to conversation where you sent a message",
                })}
            />
            <BoundCheckbox
                binding={binding}
                name="web_right_click_opens_message_actions_menu"
                help_url="/help/message-actions#open-the-message-actions-menu-by-right-clicking"
                label={$t({
                    defaultMessage: "Right-click on a message opens the message actions menu",
                })}
            />
            <BoundSelect
                binding={binding}
                name="web_mark_read_on_scroll_policy"
                label={$t({defaultMessage: "Automatically mark messages as read"})}
                help_url="/help/marking-messages-as-read"
                options={web_mark_read_on_scroll_policy_options()}
            />
            <BoundSelect
                binding={binding}
                name="web_channel_default_view"
                label={$t({
                    defaultMessage: "Clicking on a channel in the left sidebar navigates to",
                })}
                options={web_channel_default_view_options()}
            />
        </SettingsSubsection>
    );
}

// The user list style picker shows the current user as the user list
// would, with a sample status.
function UserListStylePicker(props: {binding: SettingsBinding}): JSX.Element {
    const {state} = use_app();
    const user = (): {name: string; avatar: string} => {
        const current = state.users[state.current_user_id];
        return {
            name: current?.full_name ?? "",
            avatar: current?.avatar_url ?? `/avatar/${state.current_user_id}`,
        };
    };
    const name_and_emoji = (): JSX.Element => (
        <span class="preferences-user-list-name">
            {user().name}
            <span class="preferences-user-list-status-emoji" aria-hidden="true">
                🏠
            </span>
        </span>
    );
    const status_text = (): JSX.Element => (
        <span class="preferences-user-list-status-text">
            {$t({defaultMessage: "Working remotely"})}
        </span>
    );
    const preview = (code: number): JSX.Element => (
        <span class="preferences-user-list-preview">
            <Show when={code === 3}>
                <img class="preferences-user-list-avatar" src={user().avatar} alt="" />
            </Show>
            <span class="preferences-user-list-preview-text">
                {name_and_emoji()}
                <Show when={code !== 1}>{status_text()}</Show>
            </span>
        </span>
    );
    return (
        <SettingsField
            label={$t({defaultMessage: "User list style"})}
            class="preferences-user-list-style"
            label_extra={props.binding.reset_button(["user_list_style"])}
        >
            <SettingsRadioList
                label={$t({defaultMessage: "User list style"})}
                value={String(props.binding.value("user_list_style", z.number(), 2))}
                disabled={props.binding.read_only()}
                options={user_list_style_options().map((option) => ({
                    value: String(option.value),
                    label: option.label,
                    extra: preview(Number(option.value)),
                }))}
                on_change={(value) => {
                    void props.binding.set("user_list_style", Number(value));
                }}
            />
        </SettingsField>
    );
}

function InformationSubsection(props: {source: SettingsSource}): JSX.Element {
    const {state} = use_app();
    const binding = create_settings_binding(props.source);
    // As the web app, the AI setting shows only on servers that have
    // AI features.
    const server_has_ai = (): boolean =>
        read_setting(state.settings_data, "server_can_summarize_topics", z.boolean()) === true;
    return (
        <SettingsSubsection title={$t({defaultMessage: "Information"})} status={binding.status()}>
            <UserListStylePicker binding={binding} />
            <BoundSelect
                binding={binding}
                name="web_animate_image_previews"
                label={$t({defaultMessage: "Play animated images"})}
                options={web_animate_image_previews_options()}
            />
            <BoundCheckbox
                binding={binding}
                name="receives_typing_notifications"
                label={$t({defaultMessage: "Show when other users are typing"})}
            />
            <BoundCheckbox
                binding={binding}
                name="web_inbox_show_channel_folders"
                help_url="/help/channel-folders"
                label={$t({defaultMessage: "Group channels by folder in the inbox"})}
            />
            <Show when={server_has_ai()}>
                <BoundCheckbox
                    binding={binding}
                    name="hide_ai_features"
                    label={$t({defaultMessage: "Hide AI features"})}
                />
            </Show>
            <BoundCheckbox
                binding={binding}
                name="fluid_layout_width"
                label={$t({defaultMessage: "Use full width on wide screens"})}
            />
        </SettingsSubsection>
    );
}

function LeftSidebarSubsection(props: {source: SettingsSource}): JSX.Element {
    const binding = create_settings_binding(props.source);
    return (
        <SettingsSubsection title={$t({defaultMessage: "Left sidebar"})} status={binding.status()}>
            <BoundSelect
                binding={binding}
                name="web_stream_unreads_count_display_policy"
                label={$t({defaultMessage: "Show unread counts for"})}
                options={web_stream_unreads_count_display_policy_options()}
            />
            <BoundCheckbox
                binding={binding}
                name="web_left_sidebar_unreads_count_summary"
                label={$t({defaultMessage: "Show unread count total on home view"})}
            />
            <BoundCheckbox
                binding={binding}
                name="starred_message_counts"
                label={$t({defaultMessage: "Show counts for starred messages"})}
            />
            <BoundCheckbox
                binding={binding}
                name="web_left_sidebar_show_channel_folders"
                help_url="/help/channel-folders"
                label={$t({defaultMessage: "Group channels by folder in the left sidebar"})}
            />
            <BoundSelect
                binding={binding}
                name="demote_inactive_streams"
                label={$t({defaultMessage: "Hide inactive channels"})}
                help_url="/help/manage-inactive-channels"
                options={demote_inactive_streams_options()}
            />
        </SettingsSubsection>
    );
}
