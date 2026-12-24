// What the forms that create a channel and a user group have in
// common: settings first, then the people, and a footer to go between
// the two and to create it.

import "../channels/channels_overlay.css";

import type {JSX} from "@solidjs/web";
import {Show, createSignal, onSettled} from "solid-js";

import {Button, ButtonLink} from "../controls/button.tsx";
import {$t} from "../i18n.ts";
import {use_app} from "../state/app_context.ts";

import {load_subscribers_of_channels} from "./group_pills.ts";
import {get_subscriber_fetch_failure_message} from "./subscriber_fetch_failure.ts";

// A channel or group must not be created without those that a
// channel's pill still stands for.
export function create_subscribers_loading(on_failure: (message: string) => void): {
    is_loading: () => boolean;
    // Whether the form may be submitted now: the subscribers are
    // loaded, and the user has not left the form.
    load: (channel_ids: readonly number[]) => Promise<boolean>;
} {
    const {state, actions} = use_app();
    const [is_loading, set_is_loading] = createSignal(false);
    let is_closed = false;
    onSettled(() => () => {
        is_closed = true;
    });
    return {
        is_loading,
        async load(channel_ids) {
            set_is_loading(true);
            const failed_channel = await load_subscribers_of_channels(channel_ids, state, actions);
            set_is_loading(false);
            if (failed_channel !== undefined && !is_closed) {
                on_failure(get_subscriber_fetch_failure_message(failed_channel));
            }
            return failed_channel === undefined && !is_closed;
        },
    };
}

export function CreateFormFooter(props: {
    error: string | undefined;
    // Goes back to the settings, from the second step.
    on_back: (() => void) | undefined;
    cancel_url: string;
    submit_label: string;
    is_busy: boolean;
}): JSX.Element {
    return (
        <>
            <Show when={props.error}>
                {(message) => (
                    <p class="create-channel-error create-channel-request-error" role="alert">
                        {message()}
                    </p>
                )}
            </Show>
            <div class="create-channel-actions">
                <Show when={props.on_back}>
                    {(on_back) => (
                        <Button
                            variant="secondary"
                            class="create-channel-back"
                            disabled={props.is_busy}
                            onClick={() => {
                                on_back()();
                            }}
                        >
                            {$t({defaultMessage: "Back to settings"})}
                        </Button>
                    )}
                </Show>
                <ButtonLink variant="secondary" href={props.cancel_url}>
                    {$t({defaultMessage: "Cancel"})}
                </ButtonLink>
                <Button
                    type="submit"
                    variant="primary"
                    disabled={props.is_busy}
                    aria-busy={props.is_busy ? "true" : undefined}
                >
                    {props.submit_label}
                </Button>
            </div>
        </>
    );
}
