// A user in the right sidebar's list, as zulip/zulip's presence_row.hbs
// (Apache-2.0), in the Frosted look.

import type {JSX} from "@solidjs/web";
import {Show, createMemo, createSignal} from "solid-js";

import {PresenceDot} from "../controls/presence_dot.tsx";
import {EmojiGlyph} from "../emoji/emoji_glyph.tsx";
import {$t} from "../i18n.ts";
import {DeactivatedIcon} from "../icons.tsx";
import {narrow_to_hash} from "../narrow_url.ts";
import {toggle_popover} from "../popovers/popover_state.ts";
import {UserCardButton} from "../popovers/user_card_button.tsx";
import {use_app} from "../state/app_context.ts";
import {make_narrow_url_context} from "../state/narrow_url_context.ts";
import type {PresenceStatus} from "../state/presence.ts";
import {presence_status} from "../state/presence.ts";
import type {UserListStyle} from "../state/types.ts";
import type {TooltipController} from "../tooltips/tooltip.tsx";
import {LONG_HOVER_DELAY_MS, create_tooltip} from "../tooltips/tooltip.tsx";
import {UserTooltipContent} from "../tooltips/user_tooltip.tsx";
import {get_status_emoji} from "../user_status/status_emoji.ts";
import {user_status_overlay} from "../user_status/user_status_dialog.tsx";

function presence_label(status: PresenceStatus): string {
    const labels: Record<PresenceStatus, string> = {
        active: $t({defaultMessage: "Active now"}),
        idle: $t({defaultMessage: "Idle"}),
        offline: $t({defaultMessage: "Offline"}),
    };
    return labels[status];
}

// As the web app's status_emoji partial: Unicode, Zulip and custom
// emoji alike. As in the web app, hovering it swaps the row's tooltip
// for one naming the emoji.
function StatusEmoji(props: {
    user_id: number;
    row_tooltip: TooltipController;
    is_row_hovered: boolean;
}): JSX.Element {
    const {state} = use_app();
    const tooltip = create_tooltip({placement: "top", delay_ms: LONG_HOVER_DELAY_MS});
    return (
        <Show when={get_status_emoji(state, props.user_id)}>
            {(emoji) => (
                <span
                    class="buddy-status-emoji-anchor"
                    onPointerEnter={(event) => {
                        props.row_tooltip.hide();
                        tooltip.anchor_props.onPointerEnter(event);
                    }}
                    onPointerLeave={(event) => {
                        tooltip.hide();
                        const row = event.currentTarget.closest<HTMLElement>(".buddy-row");
                        if (row !== null && event.pointerType !== "touch") {
                            props.row_tooltip.show(row);
                        }
                    }}
                >
                    <EmojiGlyph
                        emoji={emoji()}
                        class="buddy-status-emoji"
                        still={!props.is_row_hovered}
                    />
                    <tooltip.Tooltip class="status-emoji-tooltip">
                        {() => (
                            <>
                                <EmojiGlyph emoji={emoji()} class="status-emoji-tooltip-emoji" />
                                <span>:{emoji().name}:</span>
                            </>
                        )}
                    </tooltip.Tooltip>
                </span>
            )}
        </Show>
    );
}

export function BuddyRow(props: {
    user_id: number;
    dm_user_ids: readonly number[];
    is_highlighted: boolean;
    // A topic's participant who is not subscribed to its channel.
    is_unsubscribed_participant: boolean;
    on_open: () => void;
}): JSX.Element {
    const {state} = use_app();
    const url_context = make_narrow_url_context(state);
    const user = (): NonNullable<(typeof state.users)[number]> => state.users[props.user_id]!;
    const status = createMemo(() => presence_status(state, props.user_id));
    const is_deactivated = (): boolean =>
        !user().is_active && props.dm_user_ids.includes(props.user_id);
    const is_current_user = (): boolean => props.user_id === state.current_user_id;
    const unread_count = (): number =>
        state.unread_direct_message_counts[String(props.user_id)] ?? 0;
    const style = (): UserListStyle => state.user_settings.user_list_style;
    // As the web app's presence_row, all styles but the compact
    // one show the user's status text under their name.
    const shown_status_text = (): string | undefined =>
        style() !== "compact" ? state.user_status_texts[props.user_id] : undefined;
    // As the web app's buddy list tooltips: at once, to the left of
    // the row.
    const tooltip = create_tooltip({placement: "left", delay_ms: 0});
    // As in the web app, an animated status emoji plays while the
    // mouse is on the row.
    const [is_hovered, set_is_hovered] = createSignal(false);
    let status_text_element: HTMLElement | undefined;
    // As the web app, the tooltip repeats the status text only where
    // the row does not show all of it.
    const should_show_status = (): boolean =>
        status_text_element === undefined ||
        !status_text_element.isConnected ||
        status_text_element.scrollWidth > status_text_element.clientWidth;
    // As the web app, a click on the avatar opens the user's card, and
    // one on the current user's own status emoji the status dialog.
    // With the keyboard, the card's button does both.
    function open_part(target: Element): boolean {
        const avatar = target.closest<HTMLElement>(".buddy-avatar-container");
        if (avatar !== null) {
            tooltip.hide();
            toggle_popover({
                kind: "user_card",
                user_id: props.user_id,
                anchor: avatar,
                placement: "left-start",
            });
            return true;
        }
        if (is_current_user() && target.closest(".buddy-status-emoji-anchor") !== null) {
            user_status_overlay(state).set_open(true);
            return true;
        }
        return false;
    }
    return (
        <li class="buddy-list-item">
            <a
                class={[
                    "buddy-row text-selectable-link",
                    {
                        "buddy-row-offline": status() === "offline" || is_deactivated(),
                        "buddy-row-highlighted": props.is_highlighted,
                        "buddy-row-with-status-text": shown_status_text() !== undefined,
                    },
                ]}
                href={narrow_to_hash({kind: "dm", user_ids: [props.user_id]}, url_context)}
                draggable="false"
                aria-describedby={tooltip.described_by()}
                data-user-id={props.user_id}
                {...tooltip.anchor_props}
                onMouseEnter={() => {
                    set_is_hovered(true);
                }}
                onMouseLeave={() => {
                    set_is_hovered(false);
                }}
                onClick={(event) => {
                    if (open_part(event.target)) {
                        event.preventDefault();
                        return;
                    }
                    props.on_open();
                }}
            >
                <Show
                    when={style() === "with_avatar"}
                    fallback={
                        <span class="buddy-presence-slot">
                            <PresenceDot status={is_deactivated() ? "deactivated" : status()} />
                        </span>
                    }
                >
                    <span class="buddy-avatar-container">
                        <img
                            class="buddy-avatar"
                            src={user().avatar_url ?? `/avatar/${props.user_id}`}
                            alt=""
                            loading="lazy"
                        />
                        <Show
                            when={is_deactivated()}
                            fallback={
                                <span
                                    class={["user-circle", `user-circle-${status()}`]}
                                    aria-hidden="true"
                                />
                            }
                        >
                            <span class="user-circle user-circle-deactivated" aria-hidden="true">
                                <DeactivatedIcon class="user-circle-deactivated-icon" />
                            </span>
                        </Show>
                    </span>
                </Show>
                <span dir="auto" class="buddy-label">
                    <span
                        class={[
                            "buddy-name",
                            {"buddy-name-unsubscribed": props.is_unsubscribed_participant},
                        ]}
                    >
                        {user().full_name}
                    </span>
                    <Show when={is_current_user()}>
                        {" "}
                        <span class="buddy-name-note">{$t({defaultMessage: "(you)"})}</span>
                    </Show>
                    <Show when={user().is_guest && state.realm.realm_enable_guest_user_indicator}>
                        {" "}
                        <span class="buddy-name-note">{$t({defaultMessage: "(guest)"})}</span>
                    </Show>
                    <StatusEmoji
                        user_id={props.user_id}
                        row_tooltip={tooltip}
                        is_row_hovered={is_hovered()}
                    />
                    <span class="visually-hidden buddy-presence-label">
                        {is_deactivated()
                            ? $t({defaultMessage: "Deactivated"})
                            : presence_label(status())}
                    </span>
                    <Show when={shown_status_text()}>
                        {(text) => (
                            <span
                                dir="auto"
                                ref={(element) => {
                                    status_text_element = element;
                                }}
                                class="buddy-status-text"
                            >
                                {text()}
                            </span>
                        )}
                    </Show>
                </span>
                <Show when={unread_count() > 0}>
                    <span class="buddy-unread-count">{unread_count()}</span>
                </Show>
            </a>
            <tooltip.Tooltip>
                {(shown_at) => (
                    <UserTooltipContent
                        user_ids={[props.user_id]}
                        should_show_status={should_show_status()}
                        is_unsubscribed_participant={props.is_unsubscribed_participant}
                        now={shown_at}
                    />
                )}
            </tooltip.Tooltip>
            <UserCardButton user_id={props.user_id} />
        </li>
    );
}
