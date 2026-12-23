// A conversation in the left sidebar's list of direct messages, as
// zulip/zulip's pm_list_item.hbs (Apache-2.0).

import type {JSX} from "@solidjs/web";
import {Show, createEffect} from "solid-js";

import {PresenceDot} from "../controls/presence_dot.tsx";
import {EmojiGlyph} from "../emoji/emoji_glyph.tsx";
import {$t} from "../i18n.ts";
import {BotIcon, navigation_icons} from "../icons.tsx";
import {narrow_to_hash} from "../narrow_url.ts";
import {use_app} from "../state/app_context.ts";
import {make_narrow_url_context} from "../state/narrow_url_context.ts";
import {create_tooltip} from "../tooltips/tooltip.tsx";
import {UserTooltipContent} from "../tooltips/user_tooltip.tsx";

import type {DmListItem} from "./dm_list_data.ts";
import "./left_sidebar.css";
import {UnreadCount} from "./sidebar_row_parts.tsx";

// Zulip's presence circle for a one-on-one conversation, or a group
// icon.
function DmIcon(props: {item: DmListItem}): JSX.Element {
    return (
        <span class="dm-icon">
            <Show
                when={props.item.presence}
                fallback={
                    <Show when={props.item.is_group}>
                        <navigation_icons.group_direct_message class="dm-group-icon" />
                    </Show>
                }
            >
                {(presence) => <PresenceDot status={presence()} />}
            </Show>
        </span>
    );
}

export function DmRow(props: {item: DmListItem; is_highlighted?: boolean}): JSX.Element {
    const {state} = use_app();
    const url_context = make_narrow_url_context(state);
    let row_element: HTMLLIElement | undefined;
    createEffect(
        () => props.is_highlighted === true,
        (is_highlighted) => {
            if (is_highlighted) {
                row_element?.scrollIntoView({block: "nearest"});
            }
        },
    );
    // As the web app's direct message list tooltips: at once,
    // beside the row.
    const tooltip = create_tooltip({placement: "right", delay_ms: 0});
    return (
        <li
            ref={(element) => {
                row_element = element;
            }}
            class={[
                "left-sidebar-item",
                "dm-item",
                {
                    "is-active": props.item.is_active,
                    "has-unread": props.item.unread_count > 0,
                    "is-highlighted": props.is_highlighted === true,
                },
            ]}
            data-dm-key={props.item.key}
        >
            <a
                class="left-sidebar-row dm-row text-selectable-link"
                draggable="false"
                href={narrow_to_hash({kind: "dm", user_ids: props.item.user_ids}, url_context)}
                aria-current={props.item.is_active ? "page" : undefined}
                aria-describedby={tooltip.described_by()}
                {...tooltip.anchor_props}
            >
                <DmIcon item={props.item} />
                <span dir="auto" class="row-name dm-name">
                    {props.item.name}
                    <Show when={props.item.is_current_user}>
                        {" "}
                        <span class="dm-you">{$t({defaultMessage: "(you)"})}</span>
                    </Show>
                    <Show when={props.item.status_emoji}>
                        {(emoji) => (
                            <>
                                {" "}
                                <span data-tooltip={`:${emoji().name}:`} data-tooltip-emoji="">
                                    <EmojiGlyph emoji={emoji()} class="dm-status-emoji" still />
                                </span>
                            </>
                        )}
                    </Show>
                    <Show when={props.item.is_bot}>
                        {" "}
                        <BotIcon class="dm-bot-icon" />
                    </Show>
                </span>
                <Show when={props.item.has_unread_mention}>
                    <span
                        class="dm-unread-mention"
                        data-tooltip={$t({defaultMessage: "You have unread mentions"})}
                        aria-label={$t({defaultMessage: "You have unread mentions"})}
                        role="img"
                    >
                        @
                    </span>
                </Show>
                <UnreadCount count={props.item.unread_count} />
            </a>
            <tooltip.Tooltip>
                {(shown_at) => (
                    <UserTooltipContent
                        user_ids={props.item.user_ids}
                        should_show_status={true}
                        is_unsubscribed_participant={false}
                        now={shown_at}
                    />
                )}
            </tooltip.Tooltip>
        </li>
    );
}
