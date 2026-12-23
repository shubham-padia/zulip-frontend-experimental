// The alert that offers to mark everything as read. The web app's
// text differs when the server left out older unread messages.

import type {JSX} from "@solidjs/web";
import {createSignal} from "solid-js";

import {report_failure} from "../hotkeys/report_failure.ts";
import {$t} from "../i18n.ts";
import {use_app} from "../state/app_context.ts";

import {AlertBody, AlertButton} from "./alert_parts.tsx";
import type {ManyUnreads} from "./many_unreads.ts";

export function ManyUnreadsAlert(props: {
    many_unreads: ManyUnreads;
    on_close: () => void;
}): JSX.Element {
    const {state, actions} = use_app();
    const [marking, set_marking] = createSignal(false);

    async function mark_all_as_read(): Promise<void> {
        set_marking(true);
        if (await report_failure(state, actions.mark_all_as_read("all_messages"))) {
            props.on_close();
        } else {
            // The alert stays, to try again.
            set_marking(false);
        }
    }

    return (
        <AlertBody
            label={
                props.many_unreads.is_at_least
                    ? $t(
                          {
                              defaultMessage:
                                  "Welcome back! You have at least {unread_msgs_count} unread messages. Do you want to mark them all as read?",
                          },
                          {unread_msgs_count: props.many_unreads.count},
                      )
                    : $t(
                          {
                              defaultMessage:
                                  "Welcome back! You have {unread_msgs_count} unread messages. Do you want to mark them all as read?",
                          },
                          {unread_msgs_count: props.many_unreads.count},
                      )
            }
        >
            <AlertButton
                label={$t({defaultMessage: "Yes, please!"})}
                disabled={marking()}
                on_click={() => {
                    void mark_all_as_read();
                }}
            />
            <AlertButton
                label={$t({defaultMessage: "No, I'll catch up."})}
                quiet
                on_click={() => {
                    props.on_close();
                }}
            />
        </AlertBody>
    );
}
