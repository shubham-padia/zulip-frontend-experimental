// What stays of the left sidebar when the user hides it: large signs
// with names for its main parts, and what is unread in them. The
// channels and direct messages come out beside their signs, on a card.

import "./sidebar_rail.css";

import type {JSX} from "@solidjs/web";
import {Show, createMemo} from "solid-js";

import {move_focus_with_arrow_key} from "../arrow_key_focus.ts";
import {UnreadNumber} from "../controls/unread_number.tsx";
import {$t} from "../i18n.ts";
import type {IconComponent} from "../icons.tsx";
import {HashtagIcon, SearchIcon, navigation_icons} from "../icons.tsx";
import {PersonalAvatar} from "../layout/personal_account.tsx";
import {is_dm_feed} from "../narrow_place.ts";
import type {Narrow} from "../narrow_url.ts";
import {open_sidebar_popover_at_pointer} from "../popovers/sidebar_popover_buttons.tsx";
import {has_view_menu} from "../popovers/view_popover_data.ts";
import {use_app} from "../state/app_context.ts";
import type {CountDisplay} from "../state/unread_counts.ts";
import {
    combined_feed_unread_count,
    is_same_count_display,
    section_count_display,
    shared_unread_counts,
} from "../state/unread_counts.ts";
import {user_profile_hash} from "../user_profile/user_profile_route.ts";
import {draw_rows_near} from "../views/lazy_rows.tsx";

import {active_conversation_key} from "./dm_list_data.ts";
import "./left_sidebar.css";
import {RailChannels, RailDirectMessages} from "./rail_card_lists.tsx";
import type {RailCardId, RailCards} from "./rail_cards.ts";
import {create_rail_cards} from "./rail_cards.ts";
import {sidebar_narrow} from "./sidebar_narrow.ts";
import {MentionMark} from "./sidebar_row_parts.tsx";

const no_count: CountDisplay = {count: 0, is_masked: false, is_muted: false, mention: "none"};

// An icon with its name below it, and its unread count.
function Sign(props: {icon: IconComponent; name: string; count: CountDisplay}): JSX.Element {
    const count = (): CountDisplay => props.count;
    return (
        <>
            <span class="rail-sign-icon">
                {props.icon({class: "app-icon"})}
                <Show when={count().count > 0 || count().mention !== "none"}>
                    <span class="rail-sign-count">
                        <MentionMark display={count()} />
                        <Show when={count().count > 0}>
                            <Show
                                when={!count().is_masked}
                                fallback={
                                    <span
                                        class="rail-sign-dot"
                                        role="img"
                                        aria-label={$t({defaultMessage: "Unread"})}
                                    />
                                }
                            >
                                <UnreadNumber count={count().count} />
                            </Show>
                        </Show>
                    </span>
                </Show>
            </span>
            <span class="rail-sign-name">{props.name}</span>
        </>
    );
}

function ViewSign(props: {
    view: "inbox" | "recent";
    name: string;
    is_current: boolean;
    count: CountDisplay;
    on_open: () => void;
}): JSX.Element {
    const {state} = use_app();
    return (
        <a
            class="rail-sign"
            draggable="false"
            href={`#${props.view}`}
            aria-current={props.is_current ? "page" : undefined}
            onClick={() => {
                props.on_open();
            }}
            onContextMenu={(event) => {
                if (!state.is_spectator && has_view_menu(state, props.view, 0)) {
                    open_sidebar_popover_at_pointer({kind: "view", view: props.view}, event);
                }
            }}
        >
            <Sign icon={navigation_icons[props.view]} name={props.name} count={props.count} />
        </a>
    );
}

function show_current_row(card: HTMLElement): void {
    requestAnimationFrame(() => {
        card.querySelector(".left-sidebar-row[aria-current='page']")?.scrollIntoView({
            block: "nearest",
        });
    });
}

// A sign whose list comes out beside it.
function CardSign(props: {
    id: RailCardId;
    cards: RailCards;
    icon: IconComponent;
    name: string;
    is_current: boolean;
    count: CountDisplay;
    children: JSX.Element;
}): JSX.Element {
    let button: HTMLButtonElement | undefined;
    // From the top of the rail, which holds the card.
    function sign_top(): number {
        const rail = button?.closest(".sidebar-rail");
        return button === undefined || rail === null || rail === undefined
            ? 0
            : button.getBoundingClientRect().top - rail.getBoundingClientRect().top;
    }
    return (
        <div
            class="rail-card-sign"
            data-rail-card={props.id}
            onPointerEnter={(event) => {
                if (event.pointerType !== "touch") {
                    props.cards.point_at(props.id);
                }
            }}
            onPointerLeave={(event) => {
                if (event.pointerType !== "touch") {
                    props.cards.point_elsewhere();
                }
            }}
            onFocusOut={(event) => {
                const next = event.relatedTarget;
                if (
                    props.cards.is_open(props.id) &&
                    next instanceof Element &&
                    !event.currentTarget.contains(next) &&
                    next.closest("[popover]") === null
                ) {
                    props.cards.close();
                }
            }}
        >
            <button
                ref={(element) => {
                    button = element;
                }}
                type="button"
                class="rail-sign"
                aria-current={props.is_current ? "true" : undefined}
                aria-expanded={props.cards.is_open(props.id) ? "true" : "false"}
                onClick={() => {
                    props.cards.press(props.id);
                }}
            >
                <Sign icon={props.icon} name={props.name} count={props.count} />
            </button>
            <Show when={props.cards.is_open(props.id)}>
                <div class="rail-card-place" style={{"--rail-sign-top": `${sign_top()}px`}}>
                    <div
                        class="rail-card page-colors"
                        role="group"
                        aria-label={props.name}
                        data-lazy-scroller=""
                        // A press on its scrollbar or a heading leaves the
                        // focus in it.
                        tabindex="-1"
                        ref={show_current_row}
                        onFocusIn={() => {
                            props.cards.hold();
                        }}
                        onDragStart={(event) => {
                            event.preventDefault();
                        }}
                        onContextMenu={() => {
                            props.cards.hold();
                        }}
                        onClick={(event) => {
                            // Also a link to the view that is open.
                            if (
                                event.target instanceof Element &&
                                event.target.closest("a") !== null &&
                                !event.ctrlKey &&
                                !event.metaKey &&
                                !event.shiftKey
                            ) {
                                props.cards.close();
                            }
                        }}
                        onKeyDown={(event) => {
                            const card = event.currentTarget;
                            if (event.target instanceof Element) {
                                draw_rows_near(card, event.target, card.clientHeight);
                            }
                            move_focus_with_arrow_key(event, {
                                rows: [...card.querySelectorAll<HTMLElement>(".left-sidebar-row")],
                                row_beside: (element) => element.closest(".left-sidebar-row"),
                            });
                        }}
                    >
                        {props.children}
                    </div>
                </div>
            </Show>
        </div>
    );
}

export function SidebarRail(props: {
    // Undefined in a view that is not a narrow, which the hash names.
    narrow: Narrow | undefined;
    hash: string;
    on_search: () => void;
}): JSX.Element {
    const {state} = use_app();
    const {counts, mentions} = shared_unread_counts(state);
    let rail: HTMLDivElement | undefined;
    const find = (id: RailCardId, selector: string): HTMLElement | null | undefined =>
        rail?.querySelector<HTMLElement>(`:scope [data-rail-card="${CSS.escape(id)}"] ${selector}`);
    const cards = create_rail_cards({
        rail: () => rail,
        focus_card(id) {
            const row =
                find(id, `.left-sidebar-row[aria-current="page"]`) ?? find(id, ".left-sidebar-row");
            row?.focus();
        },
        focus_sign(id) {
            find(id, ".rail-sign")?.focus();
        },
    });
    const inbox_count = (): CountDisplay => ({
        ...no_count,
        count: state.user_settings.web_left_sidebar_unreads_count_summary
            ? combined_feed_unread_count(counts())
            : 0,
    });
    // Muted messages are not worth a look at the card.
    const channels_count = createMemo(
        (): CountDisplay => {
            const display = section_count_display(
                counts(),
                mentions(),
                Object.keys(state.channels).map(Number),
                state.user_settings.web_stream_unreads_count_display_policy,
            );
            return display.is_muted ? {...display, count: 0} : display;
        },
        {equals: is_same_count_display},
    );
    const is_direct = (): boolean =>
        is_dm_feed(props.narrow) || active_conversation_key(props.narrow, state) !== undefined;
    return (
        <div
            ref={(element) => {
                rail = element;
            }}
            class="sidebar-rail"
        >
            <div class="rail-signs">
                <Show when={!state.is_spectator}>
                    <ViewSign
                        view="inbox"
                        name={$t({defaultMessage: "Inbox"})}
                        is_current={props.hash === "#inbox"}
                        count={inbox_count()}
                        on_open={cards.close}
                    />
                </Show>
                <ViewSign
                    view="recent"
                    name={$t({defaultMessage: "Recent"})}
                    is_current={props.hash === "#recent"}
                    count={no_count}
                    on_open={cards.close}
                />
                <CardSign
                    id="channels"
                    cards={cards}
                    icon={HashtagIcon}
                    name={$t({defaultMessage: "Channels"})}
                    is_current={sidebar_narrow(props.narrow, state) !== undefined}
                    count={channels_count()}
                >
                    <RailChannels narrow={props.narrow} />
                </CardSign>
                <Show when={!state.is_spectator}>
                    <CardSign
                        id="direct_messages"
                        cards={cards}
                        icon={navigation_icons.direct_message}
                        name={$t({defaultMessage: "Direct"})}
                        is_current={is_direct()}
                        count={{...no_count, count: counts().direct_messages}}
                    >
                        <RailDirectMessages narrow={props.narrow} />
                    </CardSign>
                </Show>
                <button
                    type="button"
                    class="rail-sign"
                    onClick={() => {
                        cards.close();
                        props.on_search();
                    }}
                >
                    <Sign
                        icon={SearchIcon}
                        name={$t({defaultMessage: "Search"})}
                        count={no_count}
                    />
                </button>
                <Show when={!state.is_spectator}>
                    <a
                        class="rail-avatar"
                        draggable="false"
                        href={user_profile_hash(state.current_user_id)}
                        aria-label={$t({defaultMessage: "View your profile"})}
                        data-tooltip={$t({defaultMessage: "View your profile"})}
                    >
                        <PersonalAvatar class="rail-avatar-picture" />
                    </a>
                </Show>
            </div>
        </div>
    );
}
