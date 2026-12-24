// A few of the people in a channel and how many there are, with a link
// to all of them.

import "./channel_people.css";

import type {JSX} from "@solidjs/web";
import {For, Show, createMemo} from "solid-js";

import {$t} from "../i18n.ts";
import {ChevronRightIcon} from "../icons.tsx";
import {SettingsUserPill} from "../settings/controls/settings_user_pill.tsx";
import {SettingsSubsection} from "../settings/settings_controls.tsx";
import {use_app} from "../state/app_context.ts";
import type {AppState, ChannelInfo} from "../state/types.ts";
import {use_channel_subscribers} from "../state/use_channel_subscribers.ts";
import {UserPicture} from "../user_picture/user_picture.tsx";

import {subscriber_count_text} from "./subscriber_count.tsx";

const MAX_NAMES = 4;
const MAX_PICTURES = 8;

// The current user first, as in the list of all.
function first_subscribers(
    state: Pick<AppState, "channel_subscribers" | "users" | "current_user_id">,
    channel_id: number,
    count: number,
): number[] {
    const subscribed = state.channel_subscribers[channel_id]?.subscribed ?? {};
    const ids = subscribed[state.current_user_id] === true ? [state.current_user_id] : [];
    // Object.entries would read each of up to thousands of subscribers.
    for (const key of Reflect.ownKeys(subscribed)) {
        if (ids.length === count) {
            break;
        }
        const user_id = Number(key);
        if (
            user_id !== state.current_user_id &&
            subscribed[user_id] === true &&
            state.users[user_id]?.is_active === true
        ) {
            ids.push(user_id);
        }
    }
    return ids;
}

// Beside the user's own settings, a list of names. Where there is no
// room for that, one row of pictures.
export function ChannelPeople(props: {
    channel: ChannelInfo;
    // One row of pictures at any width.
    in_one_row: boolean;
    list_url: string;
    on_open: () => void;
}): JSX.Element {
    const {state} = use_app();
    use_channel_subscribers(() => [props.channel.stream_id]);
    const shown_ids = createMemo(() =>
        first_subscribers(state, props.channel.stream_id, MAX_PICTURES),
    );
    const count = (): number => props.channel.subscriber_count ?? 0;
    return (
        <SettingsSubsection
            class={props.in_one_row ? "channel-people is-one-row" : "channel-people"}
            title={$t({defaultMessage: "Subscribers"})}
        >
            <Show when={!props.in_one_row}>
                {/* As high before the names have loaded. */}
                <ul
                    class="channel-people-names"
                    style={{"--channel-people-count": Math.min(count(), MAX_NAMES)}}
                >
                    <For each={shown_ids().slice(0, MAX_NAMES)}>
                        {(user_id) => (
                            <li class="channel-people-name">
                                <SettingsUserPill user_id={user_id} />
                            </li>
                        )}
                    </For>
                </ul>
            </Show>
            <a
                class="channel-overview-link"
                href={props.list_url}
                onClick={() => {
                    props.on_open();
                }}
            >
                <span class="channel-people-pictures">
                    <For each={shown_ids()}>
                        {(user_id) => (
                            <UserPicture class="channel-people-picture" user_id={user_id} />
                        )}
                    </For>
                </span>
                <span class="channel-people-count">{subscriber_count_text(count())}</span>
                <span class="channel-people-all">
                    {$t({defaultMessage: "Show all {count, number}"}, {count: count()})}
                </span>
                <ChevronRightIcon class="channel-overview-link-icon" />
            </a>
        </SettingsSubsection>
    );
}
