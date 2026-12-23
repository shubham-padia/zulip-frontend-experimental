// What the sidebar shows zoomed in to a channel: its row, with all its
// topics.

import type {JSX} from "@solidjs/web";
import {Show} from "solid-js";

import {$t} from "../i18n.ts";
import {narrow_to_hash} from "../narrow_url.ts";
import {use_app} from "../state/app_context.ts";
import {make_narrow_url_context} from "../state/narrow_url_context.ts";
import type {Channel} from "../state/types.ts";
import {LoadingRows} from "../views/loading_rows.tsx";

import {use_channel_list} from "./channel_list_context.ts";
import {ChannelRow, can_post_in} from "./channel_row.tsx";
import "./left_sidebar.css";
import {NewTopicRow} from "./new_topic_button.tsx";

export function ZoomedChannel(props: {
    channel: Channel;
    // The text of the filter for topics.
    search_text: string;
    // Whether the filters leave no topics.
    has_no_matches: boolean;
}): JSX.Element {
    const {state} = use_app();
    const list = use_channel_list();
    const url_context = make_narrow_url_context(state);
    return (
        <>
            <ul class="left-sidebar-list">
                <ChannelRow channel={props.channel} zoomed />
            </ul>
            <Show when={props.has_no_matches}>
                <p class="left-sidebar-empty">
                    {$t({defaultMessage: "No topics match your filters."})}
                </p>
            </Show>
            <Show
                when={state.fetched_topics[props.channel.stream_id] === true}
                fallback={
                    <LoadingRows
                        class="left-sidebar-loading-topics"
                        row_class="left-sidebar-loading-row"
                    />
                }
            >
                <Show when={can_post_in(props.channel, state)}>
                    <NewTopicRow
                        channel={props.channel}
                        narrow={list.narrow()}
                        channel_hash={narrow_to_hash(
                            {kind: "channel", channel_id: props.channel.stream_id},
                            url_context,
                        )}
                        search_text={props.search_text}
                    />
                </Show>
            </Show>
        </>
    );
}
