// The Channels overlay's form to create a channel, at "#channels/new",
// as the web app's stream_create.ts: the channel's settings, then its
// subscribers. It opens the new channel once the server has created
// it.

import "../controls/field.css";

import type {JSX} from "@solidjs/web";
import {Show, createEffect, createMemo, createSignal, onSettled, untrack} from "solid-js";

import {ApiError} from "../api/client.ts";
import {error_text} from "../api/error_text.ts";
import {Button, ButtonLink} from "../controls/button.tsx";
import {create_form_value} from "../forms/form_value.ts";
import {$t} from "../i18n.ts";
import {create_picker_texts} from "../settings/controls/picker_texts.ts";
import {SettingsDialog} from "../settings/controls/settings_dialog.tsx";
import {channel_ids_of_pills, load_subscribers_of_channels} from "../settings/group_pills.ts";
import {subscriber_fetch_failure} from "../settings/subscriber_fetch_failure.ts";
import {use_app} from "../state/app_context.ts";
import type {ChannelInfo} from "../state/types.ts";

import {find_channel_by_name} from "./channel_name_conflict.tsx";
import {ChannelNameField} from "./channel_name_field.tsx";
import {retention_days_error} from "./channel_setting_fields.tsx";
import {retention_request_value} from "./channel_settings_data.ts";
import {channels_tab_hash} from "./channels_route.ts";
import type {ChosenSubscribers} from "./create_channel_subscribers.tsx";
import {CreateChannelSubscribers, chosen_subscriber_ids} from "./create_channel_subscribers.tsx";
import {EditChannelDialog} from "./edit_channel_dialog.tsx";
import {create_new_channel_settings} from "./new_channel_settings.ts";
import {NewChannelSettingsFields} from "./new_channel_settings_fields.tsx";
import {open_channel_once_created} from "./open_created_channel.ts";

type Step = "settings" | "subscribers";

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
    const texts = create_picker_texts();
    const [step, set_step] = createSignal<Step>("settings");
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

    const [is_loading_subscribers, set_is_loading_subscribers] = createSignal(false);
    const is_busy = (): boolean => is_loading_subscribers() || creating_name() !== undefined;
    let is_closed = false;
    onSettled(() => () => {
        is_closed = true;
    });

    // The channel must not be created without those that a channel's
    // pill still stands for. Whether it may be created now.
    async function load_subscribers(channel_ids: number[]): Promise<boolean> {
        set_is_loading_subscribers(true);
        const failed_channel = await load_subscribers_of_channels(channel_ids, state, actions);
        set_is_loading_subscribers(false);
        if (failed_channel !== undefined && !is_closed) {
            set_request_error(subscriber_fetch_failure(failed_channel));
        }
        return failed_channel === undefined && !is_closed;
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
        const channel_ids = channel_ids_of_pills(subscribers().pills);
        if (channel_ids.length > 0 && !(await load_subscribers(channel_ids))) {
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
                        on_rename={set_renaming}
                    />
                    <NewChannelSettingsFields
                        settings={settings}
                        on_text_change={texts.on_text_change}
                        on_permissions_change={() => {
                            set_request_error(undefined);
                        }}
                    />
                </div>
                <Show when={step() === "subscribers"}>
                    <div class="create-channel-fields">
                        <CreateChannelSubscribers
                            chosen={subscribers()}
                            on_text_change={texts.on_text_change("subscribers")}
                            on_submit={() => {
                                void submit();
                            }}
                            disabled={is_busy()}
                            on_change={(chosen) => {
                                set_subscribers(chosen);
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
                            disabled={is_busy()}
                            onClick={() => {
                                set_step("settings");
                            }}
                        >
                            {$t({defaultMessage: "Back to settings"})}
                        </button>
                    </Show>
                    <ButtonLink variant="secondary" href={channels_tab_hash("all")}>
                        {$t({defaultMessage: "Cancel"})}
                    </ButtonLink>
                    <Button
                        type="submit"
                        variant="primary"
                        disabled={is_busy()}
                        aria-busy={is_busy() ? "true" : undefined}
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
