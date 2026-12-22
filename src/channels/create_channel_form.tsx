// The Channels overlay's form to create a channel, at "#channels/new",
// as the web app's stream_create.ts: the channel's settings, then its
// subscribers. It opens the new channel once the server has created
// it.

import "../controls/field.css";

import type {JSX} from "@solidjs/web";
import {For, Show, createEffect, createMemo, createSignal, createUniqueId} from "solid-js";
import * as z from "zod/mini";

import {ApiError} from "../api/client.ts";
import {error_text} from "../api/error_text.ts";
import {Button, ButtonLink} from "../controls/button.tsx";
import {create_form_value} from "../forms/form_value.ts";
import {$t} from "../i18n.ts";
import {narrow_to_hash} from "../narrow_url.ts";
import {set_created_channel_id} from "../onboarding/first_channel.ts";
import {create_picker_texts} from "../settings/controls/picker_texts.ts";
import {rich_t} from "../settings/controls/rich_message.tsx";
import {SettingsDialog} from "../settings/controls/settings_dialog.tsx";
import {CodeLanguageField} from "../settings/sections/code_language_field.tsx";
import {SettingsCheckbox} from "../settings/settings_controls.tsx";
import {read_setting} from "../settings/settings_data.ts";
import {use_app} from "../state/app_context.ts";
import {make_narrow_url_context} from "../state/narrow_url_context.ts";
import {is_organization_admin} from "../state/permissions.ts";
import type {AppState, ChannelInfo} from "../state/types.ts";

import {ChannelFolderField, channel_folders_feature_level} from "./channel_folder_field.tsx";
import type {ChannelPrivacy} from "./channel_permissions.ts";
import {
    can_change_permissions_requiring_metadata_access,
    creatable_channel_privacies,
} from "./channel_permissions.ts";
import {history_needs_topics_reason, retention_days_error} from "./channel_setting_fields.tsx";
import {
    channel_code_language_feature_level,
    channel_default_push_feature_level,
    everyone_can_create_topics,
    retention_request_value,
} from "./channel_settings_data.ts";
import {channel_settings_hash, channels_tab_hash} from "./channels_route.ts";
import {
    CreateChannelPermissions,
    default_channel_permissions,
} from "./create_channel_permissions.tsx";
import {CreateChannelSubscribers} from "./create_channel_subscribers.tsx";
import {set_unsubscribed_created_channel_id} from "./created_channel.ts";
import {DefaultPushNotificationsField} from "./default_push_notifications_field.tsx";
import {EditChannelDialog} from "./edit_channel_dialog.tsx";

type Step = "settings" | "subscribers";

// How many subscribers the web app asks to confirm.
const large_subscriber_count = 50;

// Channel names are unique regardless of case.
function find_by_name(channels: ChannelInfo[], name: string): ChannelInfo | undefined {
    const key = name.toLowerCase();
    return channels.find((channel) => channel.name.toLowerCase() === key);
}

function find_channel_by_name(state: AppState, name: string): ChannelInfo | undefined {
    return find_by_name(
        [
            ...Object.values(state.channels),
            ...Object.values(state.unsubscribed_channels),
            ...Object.values(state.archived_channels),
        ],
        name,
    );
}

// Whether the server refused to create the channel because a channel
// that the user cannot see has the name. The error has no code of its
// own. In every language its text names the channel, and no other
// refusal does.
function is_refused_for_name(error: unknown, name: string): boolean {
    return (
        error instanceof ApiError &&
        error.http_status === 400 &&
        error.message.toLowerCase().includes(`(${name.toLowerCase()})`)
    );
}

// Where the server announces new channels, as the web app's
// get_new_stream_announcements_stream: "none" if the organization
// has no such channel, or "unknown" for one the user cannot see.
function announcements_channel(state: AppState): ChannelInfo | "none" | "unknown" {
    const channel_id =
        read_setting(state.settings_data, "realm_new_stream_announcements_stream_id", z.number()) ??
        -1;
    if (channel_id === -1) {
        return "none";
    }
    return state.channels[channel_id] ?? state.unsubscribed_channels[channel_id] ?? "unknown";
}

// The web app's names and descriptions for each kind of channel.
function privacy_text(privacy: ChannelPrivacy): {label: string; description: string} {
    if (privacy === "web_public") {
        return {
            label: $t({defaultMessage: "Web-public"}),
            description: $t({defaultMessage: "Anyone on the internet can view"}),
        };
    }
    if (privacy === "private") {
        return {
            label: $t({defaultMessage: "Private"}),
            description: $t({defaultMessage: "Requires permission to view and join"}),
        };
    }
    return {
        label: $t({defaultMessage: "Public"}),
        description: $t({defaultMessage: "Everyone except guests can view and join"}),
    };
}

// As the web app's channel_name_conflict_error.hbs, with a link to the
// channel that has the name.
function NameConflict(props: {channel: ChannelInfo; on_rename: () => void}): JSX.Element {
    const {state} = use_app();
    const link = (chunks: JSX.Element[]): JSX.Element => (
        <a href={channel_settings_hash(props.channel, "general")}>{chunks}</a>
    );
    return (
        <Show
            when={props.channel.is_archived}
            fallback={rich_t(
                {defaultMessage: "A <z-link>channel</z-link> with this name already exists."},
                {"z-link": link},
            )}
        >
            {rich_t(
                {
                    defaultMessage:
                        "An <z-link>archived channel</z-link> with this name already exists.",
                },
                {"z-link": link},
            )}{" "}
            <Show when={can_change_permissions_requiring_metadata_access(state, props.channel)}>
                <button
                    type="button"
                    class="create-channel-rename"
                    onClick={() => {
                        props.on_rename();
                    }}
                >
                    {$t({defaultMessage: "Rename it"})}
                </button>
            </Show>
        </Show>
    );
}

export function CreateChannelForm(props: {
    // The folder to start with, from the URL.
    folder_id: number | undefined;
}): JSX.Element {
    const {state, actions} = use_app();
    const name_id = createUniqueId();
    const name_error_id = createUniqueId();
    const description_id = createUniqueId();
    const folder_field_id = createUniqueId();
    const code_language_id = createUniqueId();
    const privacies = createMemo(() => creatable_channel_privacies(state));
    const [name, set_name] = createSignal("");
    const [description, set_description] = createSignal("");
    const [chosen_privacy, set_chosen_privacy] = createSignal<ChannelPrivacy>();
    // Public by default, as in the web app, if the user may create it.
    const privacy = (): ChannelPrivacy | undefined => {
        const chosen = chosen_privacy();
        if (chosen !== undefined && privacies().includes(chosen)) {
            return chosen;
        }
        return privacies().includes("public") ? "public" : privacies()[0];
    };
    // As in the web app, only a private channel may hide its history
    // from new subscribers.
    const [history_public, set_history_public] = createSignal(true);
    const is_history_public = (): boolean => privacy() !== "private" || history_public();
    // Checked at first, as in the web app; a private channel is
    // never announced.
    const [announce_chosen, set_announce_chosen] = createSignal(true);
    const announcements = createMemo(() => announcements_channel(state));
    const known_announcements = (): ChannelInfo | undefined => {
        const channel = announcements();
        return typeof channel === "string" ? undefined : channel;
    };
    const announce = (): boolean => {
        const channel = announcements();
        if (channel === "none" || privacy() === "private") {
            return false;
        }
        // As the web app, a channel the user cannot see to choose
        // is announced in anyway.
        return channel === "unknown" || announce_chosen();
    };
    // As in the web app, administrators may make it one of the channels
    // that new users start in, unless it is private.
    const [default_chosen, set_default_chosen] = createSignal(false);
    const is_default = (): boolean => privacy() !== "private" && default_chosen();
    const has_folders = (): boolean =>
        state.realm.zulip_feature_level >= channel_folders_feature_level;
    const [folder_id, set_folder_id] = create_form_value<number | null>(() => {
        const requested = props.folder_id;
        return requested !== undefined && state.channel_folders[requested]?.is_archived === false
            ? requested
            : null;
    });
    const has_default_push = (): boolean =>
        state.realm.zulip_feature_level >= channel_default_push_feature_level;
    const [default_push, set_default_push] = createSignal(false);
    const has_code_language = (): boolean =>
        state.realm.zulip_feature_level >= channel_code_language_feature_level;
    const [code_language, set_code_language] = createSignal("");
    const [permissions, set_permissions] = create_form_value(() =>
        default_channel_permissions(state),
    );
    // The setting is missing on servers that do not have it.
    const history_needs_topics_permission = (): boolean => {
        const value = permissions().group_settings["can_create_topic_group"];
        return value !== undefined && !everyone_can_create_topics(state, value);
    };
    const texts = create_picker_texts();
    const [step, set_step] = createSignal<Step>("settings");
    // The creator to start with, as in the web app.
    const [subscriber_ids, set_subscriber_ids] = create_form_value<number[]>(() => [
        state.current_user_id,
    ]);
    const [show_empty_error, set_show_empty_error] = createSignal(false);
    const [confirming_count, set_confirming_count] = createSignal(false);
    const [request_error, set_request_error] = createSignal<string>();
    // The name of the channel being created, until the server's
    // subscription event adds it.
    const [creating_name, set_creating_name] = createSignal<string>();

    // As the web app, say early that the channel exists, before the
    // user fills in the rest.
    const conflicting_channel = createMemo((): ChannelInfo | undefined => {
        const trimmed = name().trim();
        return trimmed === "" || creating_name() !== undefined
            ? undefined
            : find_channel_by_name(state, trimmed);
    });
    // The name of a channel that exists, but that the user cannot see.
    const [hidden_channel_name, set_hidden_channel_name] = createSignal<string>();
    const is_hidden_channel = (): boolean => name().trim() === hidden_channel_name();
    const name_is_missing = (): boolean => name().trim() === "" && show_empty_error();
    const has_name_error = (): boolean =>
        name_is_missing() || conflicting_channel() !== undefined || is_hidden_channel();
    // The archived channel whose name the user is changing, to free it.
    const [renaming, set_renaming] = createSignal<ChannelInfo>();

    let name_input: HTMLInputElement | undefined;
    // The name has focus at first, and on coming back to the
    // settings, once they show. In an overlay that opens on this form,
    // which takes no focus before that, its autofocus does it.
    createEffect(
        () => step(),
        (current) => {
            if (current === "settings") {
                name_input?.focus();
            }
        },
    );

    // Goes to the new channel, or for a user who is not among its
    // subscribers, to its settings, as the web app. For a subscriber,
    // the channel may come just before their subscription to it.
    createEffect(
        () => {
            const created = creating_name();
            if (created === undefined) {
                return undefined;
            }
            const is_subscriber = subscriber_ids().includes(state.current_user_id);
            const channel = find_by_name(
                Object.values(is_subscriber ? state.channels : state.unsubscribed_channels),
                created,
            );
            return channel === undefined
                ? undefined
                : {
                      channel_id: channel.stream_id,
                      is_subscriber,
                      hash: is_subscriber
                          ? narrow_to_hash(
                                {kind: "channel", channel_id: channel.stream_id},
                                make_narrow_url_context(state),
                            )
                          : channel_settings_hash(channel, "general"),
                  };
        },
        (created) => {
            if (created === undefined) {
                return;
            }
            window.location.hash = created.hash;
            if (created.is_subscriber) {
                set_created_channel_id(created.channel_id);
            } else {
                set_unsubscribed_created_channel_id(created.channel_id);
            }
        },
    );

    // Whether the settings can be submitted, focusing the name if
    // not.
    function check_settings(): boolean {
        if (name().trim() === "") {
            set_show_empty_error(true);
            name_input?.focus();
            return false;
        }
        if (has_name_error() || privacy() === undefined) {
            name_input?.focus();
            return false;
        }
        const {retention_choice, retention_days} = permissions();
        if (retention_request_value(retention_choice, retention_days) === undefined) {
            set_request_error(retention_days_error());
            return false;
        }
        return true;
    }

    async function submit(): Promise<void> {
        set_request_error(undefined);
        if (!check_settings()) {
            set_step("settings");
            return;
        }
        // The input that has text shows that it is invalid.
        if (texts.any()) {
            return;
        }
        if (step() === "settings") {
            set_step("subscribers");
            return;
        }
        if (subscriber_ids().length === 0) {
            set_request_error(
                $t({defaultMessage: "You cannot create a channel with no subscribers."}),
            );
            return;
        }
        if (subscriber_ids().length >= large_subscriber_count) {
            set_confirming_count(true);
            return;
        }
        await create();
    }

    async function create(): Promise<void> {
        const trimmed = name().trim();
        const chosen = privacy();
        const folder = folder_id();
        const {group_settings, topics_policy, retention_choice, retention_days} = permissions();
        const retention = retention_request_value(retention_choice, retention_days);
        if (chosen === undefined) {
            return;
        }
        set_creating_name(trimmed);
        try {
            await actions.create_channel({
                name: trimmed,
                description: description().trim(),
                invite_only: chosen === "private",
                is_web_public: chosen === "web_public",
                history_public_to_subscribers: is_history_public(),
                principals: subscriber_ids(),
                announce: announce(),
                is_default_stream: is_default(),
                ...(folder !== null && {folder_id: folder}),
                ...(code_language() !== "" && {default_code_block_language: code_language()}),
                ...(default_push() && {default_push_notifications: true}),
                ...(topics_policy !== "inherit" && {topics_policy}),
                ...(retention !== undefined &&
                    retention !== "realm_default" && {message_retention_days: retention}),
                group_settings,
            });
        } catch (error) {
            set_creating_name(undefined);
            if (is_refused_for_name(error, trimmed)) {
                set_hidden_channel_name(trimmed);
                set_step("settings");
                return;
            }
            set_request_error(error_text(error, $t({defaultMessage: "Error creating channel"})));
        }
    }

    return (
        <>
            <form
                class="create-channel-form"
                novalidate
                onSubmit={(event) => {
                    event.preventDefault();
                    void submit();
                }}
            >
                <div class="create-channel-fields" hidden={step() !== "settings"}>
                    <div class="create-channel-field">
                        <label class="create-channel-label" for={name_id}>
                            {$t({defaultMessage: "Channel name"})}
                        </label>
                        <input
                            ref={(element) => {
                                name_input = element;
                            }}
                            id={name_id}
                            class="field-input"
                            type="text"
                            autocomplete="off"
                            autofocus={true}
                            maxlength={state.realm.max_stream_name_length}
                            aria-invalid={has_name_error() ? "true" : undefined}
                            aria-describedby={has_name_error() ? name_error_id : undefined}
                            onInput={(event) => {
                                set_name(event.currentTarget.value);
                                set_show_empty_error(false);
                            }}
                        />
                        <Show when={has_name_error()}>
                            <p id={name_error_id} class="create-channel-error">
                                <Show
                                    when={conflicting_channel()}
                                    fallback={
                                        is_hidden_channel()
                                            ? $t({
                                                  defaultMessage:
                                                      "A channel with this name already exists.",
                                              })
                                            : $t({
                                                  defaultMessage:
                                                      "Choose a name for the new channel.",
                                              })
                                    }
                                >
                                    {(channel) => (
                                        <NameConflict
                                            channel={channel()}
                                            on_rename={() => {
                                                set_renaming(channel());
                                            }}
                                        />
                                    )}
                                </Show>
                            </p>
                        </Show>
                    </div>
                    <div class="create-channel-field">
                        <label class="create-channel-label" for={description_id}>
                            {$t({defaultMessage: "Channel description"})}
                        </label>
                        <input
                            id={description_id}
                            class="field-input"
                            type="text"
                            autocomplete="off"
                            maxlength={state.realm.max_stream_description_length}
                            onInput={(event) => {
                                set_description(event.currentTarget.value);
                            }}
                        />
                    </div>
                    <fieldset class="create-channel-privacy">
                        <legend class="create-channel-label">
                            {$t({defaultMessage: "Who can access this channel"})}
                        </legend>
                        <For each={privacies()}>
                            {(option) => (
                                <label class="create-channel-privacy-option">
                                    <input
                                        type="radio"
                                        name="privacy"
                                        value={option}
                                        checked={option === privacy()}
                                        onChange={() => {
                                            set_chosen_privacy(option);
                                            if (option !== "private") {
                                                set_history_public(true);
                                            }
                                        }}
                                    />
                                    <span class="create-channel-privacy-text">
                                        <span class="create-channel-privacy-name">
                                            {privacy_text(option).label}
                                        </span>
                                        <span class="create-channel-privacy-description">
                                            {privacy_text(option).description}
                                        </span>
                                    </span>
                                </label>
                            )}
                        </For>
                    </fieldset>
                    <Show when={known_announcements()}>
                        {(channel) => (
                            <SettingsCheckbox
                                label={$t(
                                    {defaultMessage: "Announce new channel in #{channel_name}"},
                                    {channel_name: channel().name},
                                )}
                                help_url="/help/configure-automated-notices#new-channel-announcements"
                                checked={announce()}
                                disabled={privacy() === "private"}
                                on_change={set_announce_chosen}
                            />
                        )}
                    </Show>
                    <Show when={privacy() === "private"}>
                        <SettingsCheckbox
                            label={$t({
                                defaultMessage:
                                    "Subscribers can view messages sent before they joined",
                            })}
                            help_url="/help/channel-permissions#private-channels"
                            checked={history_public()}
                            disabled={history_needs_topics_permission()}
                            disabled_reason={history_needs_topics_reason()}
                            on_change={set_history_public}
                        />
                    </Show>
                    <Show when={is_organization_admin(state)}>
                        <SettingsCheckbox
                            label={$t({defaultMessage: "Default channel for new users"})}
                            help_url="/help/set-default-channels-for-new-users"
                            checked={is_default()}
                            disabled={privacy() === "private"}
                            disabled_reason={$t({
                                defaultMessage:
                                    "Private channels cannot be default channels for new users.",
                            })}
                            on_change={set_default_chosen}
                        />
                    </Show>
                    <Show when={has_default_push() && is_organization_admin(state)}>
                        <DefaultPushNotificationsField
                            checked={default_push()}
                            on_change={set_default_push}
                        />
                    </Show>
                    <Show when={has_folders()}>
                        <ChannelFolderField
                            id={folder_field_id}
                            folder_id={folder_id()}
                            saved_folder_id={null}
                            on_change={set_folder_id}
                        />
                    </Show>
                    <Show when={has_code_language()}>
                        <CodeLanguageField
                            id={code_language_id}
                            value={code_language()}
                            on_change={set_code_language}
                        />
                    </Show>
                    <CreateChannelPermissions
                        permissions={permissions()}
                        on_text_change={(name, has_text) => {
                            texts.on_text_change(name)(has_text);
                        }}
                        is_private={privacy() === "private"}
                        history_public={is_history_public()}
                        on_change={(changes) => {
                            set_permissions({...permissions(), ...changes});
                            set_request_error(undefined);
                        }}
                    />
                </div>
                <Show when={step() === "subscribers"}>
                    <div class="create-channel-fields">
                        <CreateChannelSubscribers
                            subscriber_ids={subscriber_ids()}
                            on_text_change={texts.on_text_change("subscribers")}
                            disabled={creating_name() !== undefined}
                            on_change={(user_ids) => {
                                set_subscriber_ids(user_ids);
                                set_request_error(undefined);
                            }}
                        />
                    </div>
                </Show>
                <Show when={request_error()}>
                    {(message) => (
                        <p class="create-channel-error create-channel-request-error" role="alert">
                            {message()}
                        </p>
                    )}
                </Show>
                <div class="create-channel-actions">
                    <Show when={step() === "subscribers"}>
                        <button
                            type="button"
                            class="create-channel-back"
                            disabled={creating_name() !== undefined}
                            onClick={() => {
                                set_step("settings");
                            }}
                        >
                            {$t({defaultMessage: "Back to settings"})}
                        </button>
                    </Show>
                    <ButtonLink variant="quiet" href={channels_tab_hash("all")}>
                        {$t({defaultMessage: "Cancel"})}
                    </ButtonLink>
                    <Button
                        type="submit"
                        variant="primary"
                        disabled={creating_name() !== undefined}
                        aria-busy={creating_name() === undefined ? undefined : "true"}
                    >
                        {step() === "settings"
                            ? $t({defaultMessage: "Continue to add subscribers"})
                            : creating_name() === undefined
                              ? $t({defaultMessage: "Create"})
                              : $t({defaultMessage: "Creating channel…"})}
                    </Button>
                </div>
            </form>
            {/* Outside the form, for their own forms not to submit this one. */}
            <Show when={confirming_count()}>
                <SettingsDialog
                    title={$t({defaultMessage: "Large number of subscribers"})}
                    submit_label={$t({defaultMessage: "Confirm"})}
                    on_submit={async () => {
                        set_confirming_count(false);
                        await create();
                    }}
                    on_close={() => {
                        set_confirming_count(false);
                    }}
                >
                    <p>
                        {$t(
                            {
                                defaultMessage:
                                    'Are you sure you want to create channel "{channel_name}" and subscribe {count} users to it?',
                            },
                            {channel_name: name().trim(), count: subscriber_ids().length},
                        )}
                    </p>
                </SettingsDialog>
            </Show>
            <Show when={renaming()}>
                {(channel) => (
                    <EditChannelDialog
                        channel={channel()}
                        on_close={() => {
                            set_renaming(undefined);
                        }}
                    />
                )}
            </Show>
        </>
    );
}
