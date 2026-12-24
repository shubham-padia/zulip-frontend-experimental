// The direct message conversations on a phone, each with its last
// message, if the app has it already.

import "./phone_dms.css";

import type {JSX} from "@solidjs/web";
import {Show, createEffect, createMemo} from "solid-js";

import {create_today} from "../clock.ts";
import {IconButtonLink} from "../controls/icon_button.tsx";
import {PersonLabel} from "../controls/person_label.tsx";
import {PresenceDot} from "../controls/presence_dot.tsx";
import {ConversationPictures} from "../conversation_pictures.tsx";
import {EmojiGlyph} from "../emoji/emoji_glyph.tsx";
import {$t} from "../i18n.ts";
import {AllMessagesIcon} from "../icons.tsx";
import {format_compact_time} from "../message_feed/time_format.ts";
import {is_user_muted} from "../muted_users.ts";
import type {Narrow} from "../narrow_url.ts";
import {narrow_to_hash} from "../narrow_url.ts";
import {message_text} from "../rendered_markdown/message_text.ts";
import {use_app} from "../state/app_context.ts";
import {make_narrow_url_context} from "../state/narrow_url_context.ts";
import type {AppState, Message} from "../state/types.ts";
import {LazyRows} from "../views/lazy_rows.tsx";

import {create_dm_filter} from "./dm_filter.ts";
import type {DmListItem} from "./dm_list_data.ts";
import {last_dm} from "./dm_list_data.ts";
import {dm_feed_hash} from "./dm_section_actions.tsx";
import {SidebarFilter} from "./sidebar_filter.tsx";
import {UnreadCount, UnreadMentionMarker} from "./sidebar_row_parts.tsx";

// The message on one line, after who wrote it, unless that is clear.
function last_message_line(state: AppState, item: DmListItem, message: Message): string {
    const text = message_text(message).replaceAll(/\s+/g, " ").trim();
    if (item.is_current_user || message.is_me_message) {
        return text;
    }
    if (message.sender_id === state.current_user_id) {
        return $t(
            {defaultMessage: "{sender}: {message}"},
            {sender: $t({defaultMessage: "You"}), message: text},
        );
    }
    return item.is_group
        ? $t(
              {defaultMessage: "{sender}: {message}"},
              {sender: message.sender_full_name, message: text},
          )
        : text;
}

function PhoneDmRow(props: {item: DmListItem; today: Date; is_highlighted: boolean}): JSX.Element {
    const {state} = use_app();
    const url_context = make_narrow_url_context(state);
    const last_message = createMemo(() => last_dm(state, props.item.key));
    const last_line = createMemo((): string | undefined => {
        const message = last_message();
        return message === undefined || is_user_muted(state, message.sender_id)
            ? undefined
            : last_message_line(state, props.item, message);
    });
    let row_element: HTMLLIElement | undefined;
    createEffect(
        () => props.is_highlighted,
        (is_highlighted) => {
            if (is_highlighted) {
                row_element?.scrollIntoView({block: "nearest"});
            }
        },
    );
    return (
        <li
            ref={(element) => {
                row_element = element;
            }}
            class={{
                "phone-dm-unread": props.item.unread_count > 0,
                "phone-dm-highlighted": props.is_highlighted,
            }}
            data-dm-key={props.item.key}
        >
            <a
                class="phone-dm"
                draggable="false"
                href={narrow_to_hash({kind: "dm", user_ids: props.item.user_ids}, url_context)}
            >
                <span
                    class={[
                        "phone-dm-icon",
                        {"presence-holder": props.item.presence !== undefined},
                    ]}
                >
                    <ConversationPictures
                        user_ids={props.item.user_ids}
                        class="phone-dm-pictures"
                    />
                    <Show when={props.item.presence}>
                        {(presence) => <PresenceDot status={presence()} />}
                    </Show>
                </span>
                <span class="phone-dm-text">
                    <span class="phone-dm-line">
                        <span dir="auto" class="phone-dm-name">
                            <span
                                class={{
                                    "deactivated-person-name":
                                        props.item.presence === "deactivated",
                                }}
                            >
                                {props.item.name}
                            </span>
                            <PersonLabel person={props.item} />
                            <Show when={props.item.is_current_user}>
                                {" "}
                                <span class="phone-dm-you">{$t({defaultMessage: "(you)"})}</span>
                            </Show>
                            <Show when={props.item.status_emoji}>
                                {(emoji) => (
                                    <>
                                        {" "}
                                        <EmojiGlyph
                                            emoji={emoji()}
                                            class="phone-dm-status-emoji"
                                            still
                                        />
                                    </>
                                )}
                            </Show>
                        </span>
                        <Show when={last_message()}>
                            {(message) => (
                                <time class="phone-dm-time">
                                    {format_compact_time(
                                        message().timestamp,
                                        props.today,
                                        state.user_settings.twenty_four_hour_time,
                                    )}
                                </time>
                            )}
                        </Show>
                    </span>
                    <span class="phone-dm-line">
                        <span dir="auto" class="phone-dm-message">
                            {last_line()}
                        </span>
                        <Show when={props.item.has_unread_mention}>
                            <UnreadMentionMarker />
                        </Show>
                        <UnreadCount count={props.item.unread_count} />
                    </span>
                </span>
            </a>
        </li>
    );
}

export function PhoneDms(props: {narrow: Narrow | undefined}): JSX.Element {
    const filter = create_dm_filter(() => props.narrow);
    const today = create_today();
    return (
        <>
            <div class="left-sidebar-top">
                <SidebarFilter
                    input_ref={() => undefined}
                    placeholder={$t({defaultMessage: "Filter direct messages"})}
                    label={$t({defaultMessage: "Filter direct messages"})}
                    text={filter.text()}
                    on_input={filter.on_input}
                    on_focus={filter.on_focus}
                    on_blur={filter.on_blur}
                    handle_key={filter.handle_key}
                />
                <IconButtonLink
                    icon={AllMessagesIcon}
                    size="small"
                    class="left-sidebar-menu-button"
                    href={dm_feed_hash}
                    label={$t({defaultMessage: "Direct message feed"})}
                />
            </div>
            <div class="phone-dms-scroll" data-lazy-scroller="">
                <Show
                    when={filter.dm_list().items.length > 0}
                    fallback={
                        <p class="phone-dms-empty">
                            {filter.text().trim() === ""
                                ? $t({defaultMessage: "You have no direct messages yet!"})
                                : $t({defaultMessage: "No matches."})}
                        </p>
                    }
                >
                    <ul class="phone-dms">
                        <LazyRows
                            each={filter.dm_list().items}
                            row_key={(item) => item.key}
                            always_draw={(item) => item.key === filter.highlighted_key()}
                            as="li"
                        >
                            {(item) => (
                                <PhoneDmRow
                                    item={item()}
                                    today={today()}
                                    is_highlighted={item().key === filter.highlighted_key()}
                                />
                            )}
                        </LazyRows>
                    </ul>
                </Show>
            </div>
        </>
    );
}
