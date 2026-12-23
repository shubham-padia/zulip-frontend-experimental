// The number of people in a channel, with the pictures of a few of
// them, as a link to the list of all for who may see it.

import "./channel_people.css";

import type {JSX} from "@solidjs/web";
import {For, Show, createMemo, onSettled} from "solid-js";

import {$t} from "../i18n.ts";
import {avatar_url_by_id} from "../people.ts";
import {use_app} from "../state/app_context.ts";
import type {ChannelInfo} from "../state/types.ts";

const MAX_PICTURES = 4;

export function ChannelPeople(props: {
    channel: ChannelInfo;
    list_url: string | undefined;
    on_open: () => void;
}): JSX.Element {
    const {state, actions} = use_app();
    onSettled(() => {
        if (props.list_url === undefined) {
            return;
        }
        void (async () => {
            try {
                await actions.load_channel_subscribers(props.channel.stream_id);
            } catch {
                // The number is enough without the pictures.
            }
        })();
    });
    const shown_ids = createMemo((): number[] => {
        const ids: number[] = [];
        const subscribed = state.channel_subscribers[props.channel.stream_id]?.subscribed ?? {};
        // Object.entries would read each of up to thousands of
        // subscribers.
        for (const key of Reflect.ownKeys(subscribed)) {
            const user_id = Number(key);
            if (subscribed[user_id] === true && state.users[user_id]?.is_active === true) {
                ids.push(user_id);
            }
            if (ids.length === MAX_PICTURES) {
                break;
            }
        }
        return ids;
    });
    const content = (): JSX.Element => (
        <>
            <Show when={shown_ids().length > 0}>
                <span class="channel-people-pictures">
                    <For each={shown_ids()}>
                        {(user_id) => (
                            <img
                                class="channel-people-picture"
                                src={avatar_url_by_id(user_id, state.users)}
                                alt=""
                            />
                        )}
                    </For>
                </span>
            </Show>
            {$t(
                {
                    defaultMessage:
                        "{count, plural, =0 {No subscribers} =1 {1 subscriber} other {# subscribers}}",
                },
                {count: props.channel.subscriber_count ?? 0},
            )}
        </>
    );
    return (
        <Show when={props.channel.subscriber_count !== undefined}>
            <Show when={props.list_url} fallback={<span class="channel-people">{content()}</span>}>
                {(url) => (
                    <a
                        class="channel-people"
                        href={url()}
                        onClick={() => {
                            props.on_open();
                        }}
                    >
                        {content()}
                    </a>
                )}
            </Show>
        </Show>
    );
}
