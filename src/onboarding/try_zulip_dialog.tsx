// Welcomes visitors who follow the "Try Zulip" link of Zulip's website
// to its development community, as zulip/zulip's try_zulip_modal.hbs
// and ui_init.js (Apache-2.0). The text names that community's own
// channels.

import "./onboarding_dialogs.css";

import type {JSX} from "@solidjs/web";
import {Show, createSignal, onSettled} from "solid-js";

import {$t} from "../i18n.ts";
import {FormDialog} from "../layout/dialog.tsx";
import {bold, rich_t} from "../settings/controls/rich_message.tsx";
import {use_app} from "../state/app_context.ts";

const TRY_ZULIP_PARAM = "show_try_zulip_modal";
const COMMUNITY_HOST = "chat.zulip.org";

export function TryZulipDialog(): JSX.Element {
    const {state} = use_app();
    const was_asked_for = new URLSearchParams(window.location.search).has(TRY_ZULIP_PARAM);
    const [closed, set_closed] = createSignal(false);
    // Development servers show it too, to work on it.
    const is_open = (): boolean =>
        was_asked_for &&
        !closed() &&
        state.is_spectator &&
        (state.page_params.development_environment ||
            new URL(state.realm.realm_url).hostname === COMMUNITY_HOST);

    onSettled(() => {
        if (!was_asked_for) {
            return;
        }
        // Reloading the page, or sharing its address, does not ask
        // for the dialog again.
        const url = new URL(window.location.href);
        url.searchParams.delete(TRY_ZULIP_PARAM);
        window.history.replaceState(window.history.state, "", url);
    });

    return (
        <Show when={is_open()}>
            <FormDialog
                title={$t({defaultMessage: "Welcome to the Zulip development community!"})}
                submit_label={$t({defaultMessage: "Let's go!"})}
                hide_cancel
                on_close={() => {
                    set_closed(true);
                }}
            >
                <p>
                    {$t({
                        defaultMessage:
                            "Explore how hundreds of community participants use Zulip to brainstorm ideas, discuss technical challenges, ask questions, and give feedback:",
                    })}
                </p>
                <ul class="onboarding-dialog-list">
                    <li>
                        {rich_t(
                            {
                                defaultMessage:
                                    "You'll see a list of <z-highlight>recent conversations</z-highlight>, where each conversation is labeled with a topic by the person who started it. Click on a conversation to view it. You can always get back to recent conversations from the left sidebar.",
                            },
                            {"z-highlight": bold},
                        )}
                    </li>
                    <li>
                        {rich_t(
                            {
                                defaultMessage:
                                    "Click the name of a channel in the left sidebar, and click on any topic underneath to view one conversation at a time. You can explore discussions of changes to the design of the Zulip app in <z-highlight>#design</z-highlight>, or see ongoing issue investigations in <z-highlight>#issues</z-highlight>.",
                            },
                            {"z-highlight": bold},
                        )}
                    </li>
                </ul>
                <p>
                    {rich_t(
                        {
                            defaultMessage:
                                "If you have any questions, please post in the <z-highlight>#user questions</z-highlight> channel, and we'll be happy to help.",
                        },
                        {"z-highlight": bold},
                    )}
                </p>
            </FormDialog>
        </Show>
    );
}
