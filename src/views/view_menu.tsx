// The menus of Inbox and Recent conversations: the topics filter,
// and a topic's visibility policy. Each is a popover, so the browser
// closes it on Escape and on a click outside.

import "./view_menu.css";

import type {JSX} from "@solidjs/web";
import {For, Match, Show, Switch, createSignal, createUniqueId, flush, onCleanup} from "solid-js";

import {$t} from "../i18n.ts";
import {
    BellIcon,
    BellOffIcon,
    BellRingIcon,
    CheckIcon,
    ChevronDownIcon,
    FolderChevronIcon,
    FolderSearchIcon,
    FollowIcon,
} from "../icons.tsx";
import {aligned_left} from "../layout/page_direction.ts";
import {end_popover, focus_popover, place_popover} from "../popovers/popover_sheet.ts";
import type {VisibilityPolicy} from "../state/types.ts";

import type {TopicsFilter} from "./views_util.ts";
import {topics_filter_description, topics_filter_name, topics_filters} from "./views_util.ts";

type MenuOption<T> = {
    value: T;
    name: string;
    description?: string;
    icon?: JSX.Element;
    // Shown in italics, as the web app's dropdown shows options that
    // are not names, such as "Any folder".
    italic?: boolean;
};

function OptionsMenu<T>(props: {
    id: string;
    label: string;
    button: () => HTMLElement | undefined;
    align: "start" | "end";
    options: MenuOption<T>[];
    current: T;
    on_select: (value: T) => void;
}): JSX.Element {
    let menu: HTMLDivElement | undefined;
    // The items render only while the menu is open: a view has a menu
    // for every topic, and thousands of rows with their menus' items
    // took seconds to render.
    const [open, set_open] = createSignal(false);
    onCleanup(() => {
        if (menu !== undefined) {
            end_popover(menu);
        }
    });
    // Places the menu below its button, at the button's start or end
    // edge, within the window.
    function place_menu(element: HTMLElement): void {
        const button = props.button();
        if (button === undefined) {
            return;
        }
        const rect = button.getBoundingClientRect();
        const left = aligned_left(rect, element.offsetWidth, props.align, 8);
        element.style.setProperty("top", `${rect.bottom + 4}px`);
        element.style.setProperty("left", `${left}px`);
    }
    return (
        <div
            ref={(element) => {
                menu = element;
                element.addEventListener("beforetoggle", (event) => {
                    if ("newState" in event) {
                        // The browser gives the button its focus back
                        // only while the focused item is still there.
                        if (
                            event.newState === "closed" &&
                            element.contains(document.activeElement)
                        ) {
                            props.button()?.focus({preventScroll: true});
                        }
                        set_open(event.newState === "open");
                        // The toggle handler focuses an item.
                        flush();
                    }
                });
                element.addEventListener("toggle", (event) => {
                    if (!("newState" in event)) {
                        return;
                    }
                    if (event.newState !== "open") {
                        end_popover(element);
                        return;
                    }
                    place_popover(element, () => {
                        place_menu(element);
                    });
                    focus_popover(
                        element,
                        element.querySelector<HTMLElement>("[aria-checked='true']") ?? undefined,
                    );
                });
            }}
            id={props.id}
            class="view-menu"
            popover="auto"
            role="menu"
            aria-label={props.label}
            onKeyDown={(event) => {
                if (event.key !== "ArrowDown" && event.key !== "ArrowUp") {
                    return;
                }
                event.preventDefault();
                event.stopPropagation();
                const items = [
                    ...event.currentTarget.querySelectorAll<HTMLElement>(".view-menu-item"),
                ];
                const index =
                    document.activeElement instanceof HTMLElement
                        ? items.indexOf(document.activeElement)
                        : -1;
                const step = event.key === "ArrowDown" ? 1 : -1;
                items.at((index + step) % items.length)?.focus();
            }}
        >
            <Show when={open()}>
                <For each={props.options}>
                    {(option) => (
                        <button
                            type="button"
                            class="view-menu-item"
                            role="menuitemradio"
                            aria-checked={option.value === props.current ? "true" : "false"}
                            onClick={() => {
                                menu?.hidePopover();
                                props.on_select(option.value);
                            }}
                        >
                            <Show when={option.icon}>
                                <span class="view-menu-item-icon">{option.icon}</span>
                            </Show>
                            <span class="view-menu-item-text">
                                <span
                                    class={[
                                        "view-menu-item-name",
                                        {"view-menu-item-name-italic": option.italic === true},
                                    ]}
                                >
                                    {option.name}
                                </span>
                                <Show when={option.description}>
                                    <span class="view-menu-item-description">
                                        {option.description}
                                    </span>
                                </Show>
                            </span>
                            <CheckIcon class="view-menu-item-check" />
                        </button>
                    )}
                </For>
            </Show>
        </div>
    );
}

// The dropdown that picks which topics a view shows, as the web
// app's views_util.filters_dropdown_options.
export function TopicsFilterDropdown(props: {
    filter: TopicsFilter;
    channel_view?: boolean;
    on_change: (filter: TopicsFilter) => void;
}): JSX.Element {
    const menu_id = createUniqueId();
    let button: HTMLButtonElement | undefined;
    return (
        <>
            <button
                ref={(element) => {
                    button = element;
                }}
                type="button"
                class="topics-filter-button"
                data-nav-tool=""
                popovertarget={menu_id}
                aria-haspopup="menu"
            >
                <span class="topics-filter-button-name">{topics_filter_name(props.filter)}</span>
                <ChevronDownIcon class="topics-filter-button-chevron" />
            </button>
            <OptionsMenu
                id={menu_id}
                label={$t({defaultMessage: "Filter topics"})}
                button={() => button}
                align="start"
                options={topics_filters.map((value) => ({
                    value,
                    name: topics_filter_name(value),
                    description: topics_filter_description(value, props.channel_view),
                }))}
                current={props.filter}
                on_select={(value) => {
                    props.on_change(value);
                    button?.focus();
                }}
            />
        </>
    );
}

// The button that filters a view by channel folder, with its menu,
// as the web app's folder_dropdown_widget. It shows a folder with a
// magnifier, in the accent color, while a folder is chosen.
export function FolderFilterDropdown<T>(props: {
    current: T;
    // Whether the current option is a filter, not "Any folder".
    active: boolean;
    // The button's tooltip, which names the current option.
    tooltip: string;
    options: MenuOption<T>[];
    on_change: (value: T) => void;
}): JSX.Element {
    const menu_id = createUniqueId();
    let button: HTMLButtonElement | undefined;
    return (
        <>
            <button
                ref={(element) => {
                    button = element;
                }}
                type="button"
                class={["folder-filter-button", {"folder-filter-button-active": props.active}]}
                data-nav-tool=""
                popovertarget={menu_id}
                aria-haspopup="menu"
                aria-label={$t({defaultMessage: "Filter by folder"})}
                data-tooltip={props.tooltip}
            >
                <Show when={props.active} fallback={<FolderChevronIcon class="app-icon" />}>
                    <FolderSearchIcon class="app-icon" />
                </Show>
            </button>
            <OptionsMenu
                id={menu_id}
                label={$t({defaultMessage: "Filter by folder"})}
                button={() => button}
                align="start"
                options={props.options}
                current={props.current}
                on_select={(value) => {
                    props.on_change(value);
                    button?.focus();
                }}
            />
        </>
    );
}

export function VisibilityPolicyIcon(props: {
    policy: VisibilityPolicy | undefined;
    class: string;
}): JSX.Element {
    return (
        <Switch fallback={<BellIcon class={props.class} />}>
            <Match when={props.policy === "followed"}>
                <FollowIcon class={props.class} />
            </Match>
            <Match when={props.policy === "unmuted"}>
                <BellRingIcon class={props.class} />
            </Match>
            <Match when={props.policy === "muted"}>
                <BellOffIcon class={props.class} />
            </Match>
        </Switch>
    );
}

export function visibility_policy_label(policy: VisibilityPolicy | undefined): string {
    switch (policy) {
        case "followed":
            return $t({defaultMessage: "You follow this topic."});
        case "unmuted":
            return $t({defaultMessage: "You have unmuted this topic."});
        case "muted":
            return $t({defaultMessage: "You have muted this topic."});
    }
    return $t({
        defaultMessage: "Notifications are based on your configuration for this channel.",
    });
}

// A topic's visibility policy, as an icon that opens a menu of the
// policies, as the web app's topic visibility popover. Unmuting is
// offered only in a muted channel.
export function VisibilityPolicyButton(props: {
    policy: VisibilityPolicy | undefined;
    channel_muted: boolean;
    on_change: (policy: VisibilityPolicy | undefined) => void;
}): JSX.Element {
    const menu_id = createUniqueId();
    let button: HTMLButtonElement | undefined;
    const options = (): MenuOption<VisibilityPolicy | undefined>[] => {
        const unmute: MenuOption<VisibilityPolicy | undefined> = {
            value: "unmuted",
            name: $t({defaultMessage: "Unmute"}),
            icon: <BellRingIcon class="app-icon" />,
        };
        return [
            {
                value: "followed",
                name: $t({defaultMessage: "Follow"}),
                icon: <FollowIcon class="app-icon" />,
            },
            ...(props.channel_muted ? [unmute] : []),
            {
                value: undefined,
                name: $t({defaultMessage: "Default"}),
                icon: <BellIcon class="app-icon" />,
            },
            {
                value: "muted",
                name: $t({defaultMessage: "Mute"}),
                icon: <BellOffIcon class="app-icon" />,
            },
        ];
    };
    return (
        <>
            <button
                ref={(element) => {
                    button = element;
                }}
                type="button"
                class={[
                    "visibility-policy-button",
                    {"visibility-policy-button-inherit": props.policy === undefined},
                ]}
                data-nav-col=""
                popovertarget={menu_id}
                aria-haspopup="menu"
                aria-label={visibility_policy_label(props.policy)}
                data-tooltip={visibility_policy_label(props.policy)}
            >
                <VisibilityPolicyIcon policy={props.policy} class="app-icon" />
            </button>
            <OptionsMenu
                id={menu_id}
                label={$t({defaultMessage: "Topic visibility"})}
                button={() => button}
                align="end"
                options={options()}
                current={props.policy}
                on_select={(policy) => {
                    button?.focus();
                    if (policy !== props.policy) {
                        props.on_change(policy);
                    }
                }}
            />
        </>
    );
}
