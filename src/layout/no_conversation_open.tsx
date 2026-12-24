// What stands beside the list of the Inbox until the user opens a
// conversation. None opens by itself, as that would mark its messages
// as read.

import "./no_conversation_open.css";

import type {JSX} from "@solidjs/web";
import {Show, createMemo} from "solid-js";

import {$t} from "../i18n.ts";
import {navigation_icons} from "../icons.tsx";
import {use_app} from "../state/app_context.ts";
import {EmptyStateIcon} from "../views/empty_state.tsx";

export function NoConversationOpen(): JSX.Element {
    const {state} = use_app();
    const has_unread = createMemo(() => Reflect.ownKeys(state.unread_message_ids).length > 0);
    return (
        <div class="no-conversation-open">
            <EmptyStateIcon icon={<navigation_icons.inbox class="app-icon" />} quiet />
            <p class="no-conversation-open-title">{$t({defaultMessage: "No conversation open"})}</p>
            <Show when={has_unread()}>
                <p class="no-conversation-open-text">
                    {$t({defaultMessage: "Click one to read it here."})}
                </p>
            </Show>
        </div>
    );
}
