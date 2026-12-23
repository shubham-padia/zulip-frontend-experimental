// The menus of Inbox and Recent conversations: the topics filter,
// and a topic's visibility policy.

import "../controls/icon_button.css";
import "./view_menu.css";

import type {JSX} from "@solidjs/web";
import {Match, Show, Switch, createSignal, omit} from "solid-js";

import {$t} from "../i18n.ts";
import {
    BellLineIcon,
    BellOffLineIcon,
    BellRingLineIcon,
    ChevronDownIcon,
    FolderChevronIcon,
    FolderSearchIcon,
    FollowLineIcon,
} from "../icons.tsx";
import {Popover} from "../popovers/popover.tsx";
import type {PopoverChoice} from "../popovers/popover_choices.tsx";
import {PopoverChoices} from "../popovers/popover_choices.tsx";
import type {PopoverPlacement} from "../popovers/popover_position.ts";
import type {Channel, VisibilityPolicy} from "../state/types.ts";

import type {TopicsFilter} from "./views_util.ts";
import {topics_filter_description, topics_filter_name, topics_filters} from "./views_util.ts";

// A button that opens a menu of choices under it. The menu exists
// only while it is open: a view has one for every topic.
function ChoiceMenuButton<T>(
    props: {
        menu_label: string;
        placement: PopoverPlacement;
        choices: readonly PopoverChoice<T>[];
        current: T;
        on_choose: (value: T) => void;
    } & JSX.ButtonHTMLAttributes<HTMLButtonElement>,
): JSX.Element {
    const [anchor, set_anchor] = createSignal<HTMLElement | undefined>(undefined);
    const attributes = omit(
        props,
        "menu_label",
        "placement",
        "choices",
        "current",
        "on_choose",
        "children",
    );
    return (
        <>
            <button
                {...attributes}
                type="button"
                aria-haspopup="menu"
                aria-expanded={anchor() === undefined ? "false" : "true"}
                onClick={(event) => {
                    const button = event.currentTarget;
                    set_anchor((current) => (current === undefined ? button : undefined));
                }}
            >
                {props.children}
            </button>
            <Show when={anchor()}>
                {(button) => (
                    <Popover
                        anchor={button()}
                        placement={props.placement}
                        label={props.menu_label}
                        role="menu"
                        class="view-menu"
                        focus_checked
                        on_close={() => {
                            set_anchor(undefined);
                        }}
                    >
                        <PopoverChoices
                            choices={props.choices}
                            current={props.current}
                            on_choose={props.on_choose}
                        />
                    </Popover>
                )}
            </Show>
        </>
    );
}

// The dropdown that picks which topics a view shows, as the web
// app's views_util.filters_dropdown_options.
export function TopicsFilterDropdown(props: {
    filter: TopicsFilter;
    channel_view?: boolean;
    on_change: (filter: TopicsFilter) => void;
}): JSX.Element {
    return (
        <ChoiceMenuButton
            class="topics-filter-button"
            data-nav-tool=""
            menu_label={$t({defaultMessage: "Filter topics"})}
            placement="bottom-start"
            choices={topics_filters.map((value) => ({
                value,
                label: topics_filter_name(value),
                description: topics_filter_description(value, props.channel_view),
            }))}
            current={props.filter}
            on_choose={props.on_change}
        >
            <span>{topics_filter_name(props.filter)}</span>
            <ChevronDownIcon class="topics-filter-button-chevron" />
        </ChoiceMenuButton>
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
    options: PopoverChoice<T>[];
    on_change: (value: T) => void;
}): JSX.Element {
    return (
        <ChoiceMenuButton
            class={["folder-filter-button", {"folder-filter-button-active": props.active}]}
            data-nav-tool=""
            aria-label={$t({defaultMessage: "Filter by folder"})}
            data-tooltip={props.tooltip}
            menu_label={$t({defaultMessage: "Filter by folder"})}
            placement="bottom-start"
            choices={props.options}
            current={props.current}
            on_choose={props.on_change}
        >
            <Show when={props.active} fallback={<FolderChevronIcon class="app-icon" />}>
                <FolderSearchIcon class="app-icon" />
            </Show>
        </ChoiceMenuButton>
    );
}

export function VisibilityPolicyIcon(props: {
    policy: VisibilityPolicy | undefined;
    class: string;
}): JSX.Element {
    return (
        <Switch fallback={<BellLineIcon class={props.class} />}>
            <Match when={props.policy === "followed"}>
                <FollowLineIcon class={props.class} />
            </Match>
            <Match when={props.policy === "unmuted"}>
                <BellRingLineIcon class={props.class} />
            </Match>
            <Match when={props.policy === "muted"}>
                <BellOffLineIcon class={props.class} />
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
// offered only in a muted channel. As in the web app, only the tooltip
// names the channel.
export function VisibilityPolicyButton(props: {
    policy: VisibilityPolicy | undefined;
    channel: Pick<Channel, "name" | "is_muted"> | undefined;
    on_change: (policy: VisibilityPolicy | undefined) => void;
}): JSX.Element {
    const choices = (): PopoverChoice<VisibilityPolicy | undefined>[] => {
        const unmute: PopoverChoice<VisibilityPolicy | undefined> = {
            value: "unmuted",
            label: $t({defaultMessage: "Unmute"}),
            icon: <VisibilityPolicyIcon policy="unmuted" class="popover-menu-item-icon" />,
        };
        return [
            {
                value: "followed",
                label: $t({defaultMessage: "Follow"}),
                icon: <VisibilityPolicyIcon policy="followed" class="popover-menu-item-icon" />,
            },
            ...(props.channel?.is_muted === true ? [unmute] : []),
            {
                value: undefined,
                label: $t({defaultMessage: "Default"}),
                icon: <VisibilityPolicyIcon policy={undefined} class="popover-menu-item-icon" />,
            },
            {
                value: "muted",
                label: $t({defaultMessage: "Mute"}),
                icon: <VisibilityPolicyIcon policy="muted" class="popover-menu-item-icon" />,
            },
        ];
    };
    const tooltip_note = (): string =>
        props.policy === undefined && props.channel !== undefined
            ? $t(
                  {
                      defaultMessage:
                          "Notifications are based on your configuration for #{channel_name}.",
                  },
                  {channel_name: props.channel.name},
              )
            : visibility_policy_label(props.policy);
    return (
        <ChoiceMenuButton
            class={[
                "icon-button icon-button-bar visibility-policy-button",
                {"visibility-policy-button-inherit": props.policy === undefined},
            ]}
            data-nav-col=""
            aria-label={visibility_policy_label(props.policy)}
            data-tooltip={$t({defaultMessage: "Configure topic notifications"})}
            data-tooltip-note={tooltip_note()}
            menu_label={$t({defaultMessage: "Topic visibility"})}
            placement="bottom-end"
            choices={choices()}
            current={props.policy}
            on_choose={props.on_change}
        >
            <VisibilityPolicyIcon policy={props.policy} class="icon-button-icon" />
        </ChoiceMenuButton>
    );
}
