// Announces new messages in the narrow on screen, as the aria-live
// message list of Zulip's web app does. The feed itself is not a
// live region, since it draws rows as the user scrolls, and those
// must not be read out.

import type {JSX} from "@solidjs/web";
import {createEffect, untrack} from "solid-js";

import {$t} from "../i18n.ts";
import {is_user_muted} from "../muted_users.ts";
import type {Narrow} from "../narrow_url.ts";
import {use_app} from "../state/app_context.ts";
import {narrow_key} from "../state/narrow_key.ts";
import type {AppState, Message} from "../state/types.ts";

import {announce} from "./live_announcer.tsx";

// Long messages are cut, so that one does not hold up the next.
const MAX_ANNOUNCED_LENGTH = 300;

export function message_text(content: string): string {
    // A template's content is inert: nothing in it loads or runs.
    const template = document.createElement("template");
    template.innerHTML = content;
    const text = (template.content.textContent ?? "").replaceAll(/\s+/g, " ").trim();
    return text.length > MAX_ANNOUNCED_LENGTH ? `${text.slice(0, MAX_ANNOUNCED_LENGTH)}…` : text;
}

export function message_announcement(message: Message): string {
    return $t(
        {defaultMessage: "{sender}: {content}"},
        {sender: message.sender_full_name, content: message_text(message.content)},
    );
}

// What to announce for the messages that arrived: those from other
// users the current user has not muted. The user's own messages,
// and local echoes, which have fractional ids, are left out.
export function new_message_announcements(
    message_ids: readonly number[],
    state: AppState,
): string[] {
    const announced: string[] = [];
    for (const message_id of message_ids) {
        const message = state.messages[message_id];
        if (
            message !== undefined &&
            Number.isSafeInteger(message_id) &&
            message.sender_id !== state.current_user_id &&
            !is_user_muted(state, message.sender_id)
        ) {
            announced.push(message_announcement(message));
        }
    }
    return announced;
}

export function NewMessageAnnouncer(props: {narrow: Narrow}): JSX.Element {
    const {state} = use_app();
    // The newest message the user has had the chance to see in the
    // narrow, and whether the feed was showing the newest messages.
    // Messages that load when a narrow opens are not announced.
    let seen: {key: string; newest_id: number; found_newest: boolean} | undefined;
    createEffect(
        () => {
            const key = narrow_key(props.narrow);
            const narrow = state.narrows[key];
            return {
                key,
                message_ids: [...(narrow?.message_ids ?? [])],
                found_newest: narrow?.found_newest === true && !narrow.loading,
            };
        },
        ({key, message_ids, found_newest}) => {
            const newest_id = Math.max(-1, ...message_ids.filter((id) => Number.isSafeInteger(id)));
            if (seen?.key === key && seen.found_newest && found_newest) {
                const previous_newest = seen.newest_id;
                // What the messages say is read once, when they arrive.
                const texts = untrack(() =>
                    new_message_announcements(
                        message_ids.filter((id) => id > previous_newest),
                        state,
                    ),
                );
                for (const text of texts) {
                    announce(text);
                }
            }
            seen = {
                key,
                newest_id: seen?.key === key ? Math.max(seen.newest_id, newest_id) : newest_id,
                found_newest,
            };
        },
    );
    return <></>;
}
