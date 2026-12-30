// A row of the compose box's suggestions.

import type {JSX} from "@solidjs/web";
import {Match, Show, Switch} from "solid-js";

import {EmojiGlyph} from "../emoji/emoji_glyph.tsx";
import {$t} from "../i18n.ts";
import {ClockIcon, CornerDownRightIcon} from "../icons.tsx";
import {use_app} from "../state/app_context.ts";
import {get_final_topic_display_name} from "../topics.ts";
import {ChannelTypeaheadItem} from "../typeahead/channel_typeahead_item.tsx";
import {MatchedText} from "../typeahead/matched_text.tsx";
import {PersonTypeaheadItem} from "../typeahead/person_typeahead_item.tsx";
import {TypeaheadItem} from "../typeahead/typeahead_list.tsx";

import type {ComposeSuggestion} from "./compose_typeahead.ts";

export function ComposeSuggestionItem(props: {
    item: ComposeSuggestion;
    // Whether the message is a direct message.
    is_dm: boolean;
}): JSX.Element {
    const {state} = use_app();
    return (
        <Switch>
            <Match when={props.item.type === "emoji" ? props.item.emoji : undefined}>
                {(emoji) => (
                    <TypeaheadItem
                        image={<EmojiGlyph emoji={emoji().emoji} class="typeahead-item-emoji" />}
                        primary={<MatchedText text={emoji().emoji_name.replaceAll("_", " ")} />}
                    />
                )}
            </Match>
            <Match when={props.item.type === "mention" ? props.item : undefined}>
                {(mention) => (
                    <PersonTypeaheadItem
                        item={mention().item}
                        is_dm={props.is_dm}
                        name_only={!mention().needs_email}
                    />
                )}
            </Match>
            <Match when={props.item.type === "slash" ? props.item.command : undefined}>
                {(command) => (
                    <TypeaheadItem primary={`/${command().name}`} secondary={command().info} />
                )}
            </Match>
            <Match when={props.item.type === "stream" ? props.item.channel : undefined}>
                {(channel) => <ChannelTypeaheadItem channel={channel()} />}
            </Match>
            <Match when={props.item.type === "syntax" ? props.item.language : undefined}>
                {(language) => <TypeaheadItem primary={<MatchedText text={language()} />} />}
            </Match>
            <Match when={props.item.type === "time_jump"}>
                <TypeaheadItem
                    image={<ClockIcon class="typeahead-item-icon" />}
                    primary={$t({defaultMessage: "Mention a time-zone-aware time"})}
                />
            </Match>
            <Match when={props.item.type === "topic_list" ? props.item : undefined}>
                {(topic) => (
                    <Show
                        when={!topic().is_channel_link}
                        fallback={
                            <ChannelTypeaheadItem channel={topic().channel} hide_description />
                        }
                    >
                        <TypeaheadItem
                            image={<CornerDownRightIcon class="typeahead-item-icon" />}
                            primary={
                                <MatchedText
                                    text={get_final_topic_display_name(topic().topic, state.realm)}
                                />
                            }
                            primary_class={topic().topic === "" ? "typeahead-empty-topic" : ""}
                        />
                    </Show>
                )}
            </Match>
        </Switch>
    );
}
