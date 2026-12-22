// The compose box's "Add video call" and "Add voice call" buttons,
// as zulip/zulip's compose_call_ui.ts (Apache-2.0). Each inserts a
// link to a new call at the cursor. A provider that needs the
// user's own OAuth token, which the user has not given yet, opens
// the server's OAuth page in a popup, and the call is created once
// the server's has_*_token event says the flow finished.

import type {JSX} from "@solidjs/web";
import {Portal} from "@solidjs/web";
import {Show, createEffect, createSignal, onCleanup} from "solid-js";
import * as z from "zod/mini";

import {create_call} from "../api/calls.ts";
import {ApiError} from "../api/client.ts";
import {$t} from "../i18n.ts";
import {VideoCallIcon, VoiceCallIcon} from "../icons.tsx";
import {FormDialog} from "../layout/dialog.tsx";
import {read_setting} from "../settings/settings_data.ts";
import {use_app} from "../state/app_context.ts";

import type {CallProvider, OAuthCallProvider} from "./compose_call.ts";
import {
    call_link_syntax,
    call_request,
    current_call_provider,
    has_call_token,
    jitsi_call_url,
    oauth_call_provider,
    recipient_label,
    show_video_call_button,
    show_voice_call_button,
} from "./compose_call.ts";
import type {ComposeRecipient} from "./compose_recipient.ts";

type OAuthCall = {
    provider: CallProvider;
    oauth_provider: OAuthCallProvider;
    is_voice_call: boolean;
};

// As the web app's confirm_google_meet_authorization.hbs, for a
// server whose Google app works only for one Google Workspace.
function GoogleSignInDialog(props: {on_continue: () => void; on_close: () => void}): JSX.Element {
    return (
        <Portal>
            <FormDialog
                title={$t({defaultMessage: "Continue with Google?"})}
                submit_label={$t({defaultMessage: "Continue"})}
                on_submit={props.on_continue}
                on_close={props.on_close}
            >
                <p>
                    {$t({
                        defaultMessage:
                            "In this organization, creating Google Meet calls is restricted to accounts in its Google Workspace.",
                    })}
                </p>
                <p>
                    {$t({
                        defaultMessage:
                            "Continue to sign in with your Google Workspace account, if you have one. Otherwise, cancel and contact your Google Workspace administrator.",
                    })}
                </p>
                <p>
                    <a href="/integrations/google-meet" target="_blank" rel="noopener noreferrer">
                        {$t({defaultMessage: "Learn more"})}
                    </a>
                </p>
            </FormDialog>
        </Portal>
    );
}

export function ComposeCallButtons(props: {
    disabled: boolean;
    recipient: () => ComposeRecipient;
    // Inserts a block at the cursor, with this many new lines around
    // it.
    insert_block: (syntax: string, padding_newlines: number) => void;
    on_error: (message: string) => void;
}): JSX.Element {
    const {state, account} = use_app();
    // The call waiting for the user to finish an OAuth flow.
    const [waiting_for_token, set_waiting_for_token] = createSignal<
        {provider: CallProvider; is_voice_call: boolean} | undefined
    >(undefined);
    // The call for which the user is asked to sign in with Google.
    const [confirming, set_confirming] = createSignal<OAuthCall | undefined>(undefined);
    // Calls the server is creating; a link that comes back after
    // the compose box is gone is dropped, as in the web app.
    const controller = new AbortController();
    onCleanup(() => {
        controller.abort();
    });

    function show_error(error: unknown): void {
        if (controller.signal.aborted) {
            return;
        }
        if (error instanceof ApiError && error.code === "UNKNOWN_ZOOM_USER") {
            const email = read_setting(state.settings_data, "delivery_email", z.string()) ?? "";
            props.on_error(
                $t(
                    {
                        defaultMessage:
                            "Your Zulip account email ({email}) is not linked to this organization's Zoom account.",
                    },
                    {email},
                ),
            );
            return;
        }
        props.on_error($t({defaultMessage: "Failed to create video call."}));
    }

    async function create_server_call(
        provider: CallProvider,
        is_voice_call: boolean,
    ): Promise<void> {
        const request = call_request(
            provider,
            is_voice_call,
            recipient_label(props.recipient(), state),
        );
        if (request === undefined) {
            return;
        }
        try {
            const url = await create_call(account, request, controller.signal);
            if (!controller.signal.aborted) {
                props.insert_block(call_link_syntax(url, is_voice_call), 1);
            }
        } catch (error) {
            show_error(error);
        }
    }

    function start_oauth({provider, oauth_provider, is_voice_call}: OAuthCall): void {
        set_waiting_for_token({provider, is_voice_call});
        window.open(
            `/calls/${oauth_provider}/register`,
            "_blank",
            "width=800,height=500,noopener,noreferrer",
        );
    }

    function add_call(is_voice_call: boolean): void {
        const provider = current_call_provider(state.settings_data);
        if (provider === undefined) {
            return;
        }
        if (provider === "jitsi_meet") {
            const url = jitsi_call_url(state.settings_data, is_voice_call);
            if (url !== undefined) {
                props.insert_block(call_link_syntax(url, is_voice_call), 1);
            }
            return;
        }
        const oauth_provider = oauth_call_provider(provider);
        if (oauth_provider !== undefined && !has_call_token(state.settings_data, provider)) {
            const call = {provider, oauth_provider, is_voice_call};
            if (
                oauth_provider === "google_meet" &&
                read_setting(
                    state.settings_data,
                    "server_google_meet_app_internal",
                    z.boolean(),
                ) === true
            ) {
                set_confirming(call);
            } else {
                start_oauth(call);
            }
            return;
        }
        void create_server_call(provider, is_voice_call);
    }

    createEffect(
        () => {
            const waiting = waiting_for_token();
            return waiting !== undefined && has_call_token(state.settings_data, waiting.provider)
                ? waiting
                : undefined;
        },
        (ready) => {
            if (ready !== undefined) {
                set_waiting_for_token(undefined);
                void create_server_call(ready.provider, ready.is_voice_call);
            }
        },
    );

    return (
        <>
            <Show when={show_video_call_button(state)}>
                <button
                    type="button"
                    class="compose-toolbar-button compose-video-call-button"
                    aria-label={$t({defaultMessage: "Add video call"})}
                    data-tooltip={$t({defaultMessage: "Add video call"})}
                    disabled={props.disabled}
                    onClick={() => {
                        add_call(false);
                    }}
                >
                    <VideoCallIcon class="compose-toolbar-icon" />
                </button>
            </Show>
            <Show when={show_voice_call_button(state)}>
                <button
                    type="button"
                    class="compose-toolbar-button compose-voice-call-button"
                    aria-label={$t({defaultMessage: "Add voice call"})}
                    data-tooltip={$t({defaultMessage: "Add voice call"})}
                    disabled={props.disabled}
                    onClick={() => {
                        add_call(true);
                    }}
                >
                    <VoiceCallIcon class="compose-toolbar-icon" />
                </button>
            </Show>
            <Show when={confirming()} keyed>
                {(call) => (
                    <GoogleSignInDialog
                        on_continue={() => {
                            start_oauth(call);
                        }}
                        on_close={() => {
                            set_confirming(undefined);
                        }}
                    />
                )}
            </Show>
        </>
    );
}
