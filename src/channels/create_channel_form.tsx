// The Channels overlay's form to create a channel, at "#channels/new",
// as the web app's stream_create.ts, but on one page: what the channel
// is for, which chooses most of its settings, its name and subscribers,
// and the settings themselves. It opens the new channel once the server
// has created it.

import "../controls/field.css";
import "./create_channel.css";
import type {JSX} from "@solidjs/web";
import {Show, createMemo, createSignal, onSettled, untrack} from "solid-js";

import {ApiError} from "../api/client.ts";
import {error_text} from "../api/error_text.ts";
import {create_form_value} from "../forms/form_value.ts";
import {$t} from "../i18n.ts";
import {min_width_query, user_font_size_px} from "../layout/information_density.ts";
import {create_media_query} from "../layout/media_query.ts";
import {SettingsDialog} from "../settings/controls/settings_dialog.tsx";
import {CreateFormFooter, create_subscribers_loading} from "../settings/create_form.tsx";
import {channel_ids_of_pills} from "../settings/group_pills.ts";
import {use_app} from "../state/app_context.ts";
import {get_sub} from "../state/find_by_name.ts";
import type {ChannelInfo} from "../state/types.ts";

import {ChannelNameField} from "./channel_name_field.tsx";
import {ChannelPurposeChoice} from "./channel_purpose_choice.tsx";
import {retention_days_error} from "./channel_setting_fields.tsx";
import {retention_request_value} from "./channel_settings_data.ts";
import {channels_settings_section_url} from "./channels_route.ts";
import {CreateChannelAdvanced} from "./create_channel_advanced.tsx";
import type {ChosenSubscribers} from "./create_channel_subscribers.tsx";
import {CreateChannelSubscribers, chosen_subscriber_ids} from "./create_channel_subscribers.tsx";
import {EditChannelDialog} from "./edit_channel_dialog.tsx";
import {NewChannelPreview} from "./new_channel_preview.tsx";
import {create_new_channel_settings} from "./new_channel_settings.ts";
import {
    NewChannelAccessFields,
    NewChannelDescriptionField,
    NewChannelPlaceFields,
} from "./new_channel_settings_fields.tsx";
import {open_channel_once_created} from "./open_created_channel.ts";

// From this width, the preview fits beside the fields.
const PREVIEW_MIN_WINDOW_WIDTH_PX = 900;
// Up to this width, as on phones, the name comes first: the purposes
// would leave no room for it above the keyboard.
const PURPOSES_FIRST_MIN_WINDOW_WIDTH_PX = 640;

// How many subscribers the web app asks to confirm.
const large_subscriber_count = 50;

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

export function CreateChannelForm(props: {
    // The folder to start with, from the URL.
    folder_id: number | undefined;
    initial_name: string;
}): JSX.Element {
    const {state, actions} = use_app();
    const settings = create_new_channel_settings({
        name: untrack(() => props.initial_name),
        folder_id: () => props.folder_id,
    });
    const {name, privacy, permissions} = settings;
    const has_width = (width_px: number): (() => boolean) =>
        create_media_query(() => min_width_query(width_px, user_font_size_px(state.settings_data)));
    const has_preview = has_width(PREVIEW_MIN_WINDOW_WIDTH_PX);
    const are_purposes_first = has_width(PURPOSES_FIRST_MIN_WINDOW_WIDTH_PX);
    // Whether the subscribers' input has text that is not a pill yet,
    // which shows that it is invalid.
    const [has_subscriber_text, set_has_subscriber_text] = createSignal(false);
    // The creator to start with, as in the web app.
    const [subscribers, set_subscribers] = create_form_value<ChosenSubscribers>(() => ({
        pills: [{type: "user", user_id: state.current_user_id}],
        removed_ids: [],
    }));
    const subscriber_ids = createMemo(() => chosen_subscriber_ids(subscribers(), state));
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
            : get_sub(trimmed, state);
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
    let page: HTMLDivElement | undefined;
    let description_input: HTMLTextAreaElement | undefined;

    // In an overlay that opens on this form, which takes no focus before
    // that, the name's autofocus does it. In a low window, either scrolls
    // to the name, past the start of what comes before it.
    onSettled(() => {
        name_input?.focus();
        queueMicrotask(() => {
            if (page !== undefined) {
                page.scrollTop = 0;
            }
        });
    });

    open_channel_once_created({
        name: creating_name,
        is_subscriber: () => subscriber_ids().includes(state.current_user_id),
    });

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

    const subscribers_loading = create_subscribers_loading(set_request_error);
    const is_busy = (): boolean =>
        subscribers_loading.is_loading() || creating_name() !== undefined;

    async function submit(): Promise<void> {
        set_request_error(undefined);
        if (!check_settings() || has_subscriber_text()) {
            return;
        }
        const channel_ids = channel_ids_of_pills(subscribers().pills);
        if (channel_ids.length > 0 && !(await subscribers_loading.load(channel_ids))) {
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
        const request = settings.request();
        if (request === undefined) {
            return;
        }
        set_creating_name(request.name);
        try {
            await actions.create_channel({...request, principals: subscriber_ids()});
        } catch (error) {
            set_creating_name(undefined);
            if (is_refused_for_name(error, request.name)) {
                set_hidden_channel_name(request.name);
                name_input?.focus();
                return;
            }
            set_request_error(error_text(error, $t({defaultMessage: "Error creating channel"})));
        }
    }

    const name_field = (): JSX.Element => (
        <ChannelNameField
            ref={(element) => {
                name_input = element;
            }}
            name={name()}
            is_missing={name_is_missing()}
            conflicting_channel={conflicting_channel()}
            is_hidden_channel={is_hidden_channel()}
            on_input={(value) => {
                settings.set_name(value);
                set_show_empty_error(false);
            }}
            // As in the web app, Enter goes on, rather than creating a
            // channel that has nothing but a name.
            on_enter={() => {
                description_input?.focus();
            }}
            on_rename={set_renaming}
        />
    );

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
                <div
                    ref={(element) => {
                        page = element;
                    }}
                    class="create-channel-page"
                >
                    <Show when={!are_purposes_first()}>{name_field()}</Show>
                    <Show when={settings.purposes().length > 1}>
                        <ChannelPurposeChoice
                            purposes={settings.purposes()}
                            value={settings.purpose()}
                            on_change={settings.choose_purpose}
                        />
                    </Show>
                    <div class="create-channel-columns">
                        <div class="create-channel-column">
                            <NewChannelAccessFields settings={settings} />
                            <Show when={are_purposes_first()}>{name_field()}</Show>
                            <NewChannelDescriptionField
                                ref={(element) => {
                                    description_input = element;
                                }}
                                settings={settings}
                            />
                            <CreateChannelSubscribers
                                chosen={subscribers()}
                                on_text_change={set_has_subscriber_text}
                                on_submit={() => {
                                    void submit();
                                }}
                                disabled={is_busy()}
                                on_change={(chosen) => {
                                    set_subscribers(chosen);
                                    set_request_error(undefined);
                                }}
                            />
                            <NewChannelPlaceFields settings={settings} />
                            <CreateChannelAdvanced
                                settings={settings}
                                on_change={() => {
                                    set_request_error(undefined);
                                }}
                            />
                        </div>
                        <Show when={has_preview()}>
                            <Show when={privacy()}>
                                {(shown_privacy) => (
                                    <NewChannelPreview
                                        name={name()}
                                        description={settings.description()}
                                        privacy={shown_privacy()}
                                        folder_id={settings.folder_id()}
                                        subscriber_count={subscriber_ids().length}
                                    />
                                )}
                            </Show>
                        </Show>
                    </div>
                </div>
                <CreateFormFooter
                    error={request_error()}
                    on_back={undefined}
                    cancel_url={channels_settings_section_url("all")}
                    submit_label={
                        creating_name() === undefined
                            ? $t({defaultMessage: "Create channel"})
                            : $t({defaultMessage: "Creating channel…"})
                    }
                    is_busy={is_busy()}
                />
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
                        focus="name"
                        on_close={() => {
                            set_renaming(undefined);
                        }}
                    />
                )}
            </Show>
        </>
    );
}
