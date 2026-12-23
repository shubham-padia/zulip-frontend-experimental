import type {JSX} from "@solidjs/web";
import {For, Show} from "solid-js";

import {$t} from "../i18n.ts";
import type {Narrow} from "../narrow_url.ts";
import {use_app} from "../state/app_context.ts";
import {shared_unread_counts} from "../state/unread_counts.ts";

import type {DmList} from "./dm_list_data.ts";
import {DmRow} from "./dm_row.tsx";
import {DmSectionActions} from "./dm_section_actions.tsx";
import "./left_sidebar.css";
import {UnreadCount} from "./sidebar_row_parts.tsx";
import {SidebarSection} from "./sidebar_section.tsx";

// The heading of the direct messages, with the rows given below it.
export function DmSection(props: {
    narrow: Narrow | undefined;
    collapsed: boolean;
    on_toggle: () => void;
    children?: JSX.Element;
    pinned_rows?: JSX.Element;
}): JSX.Element {
    const {state} = use_app();
    const {counts} = shared_unread_counts(state);
    return (
        <SidebarSection
            title={$t({defaultMessage: "Direct messages"})}
            kind="direct_messages"
            class="dm-section"
            action={<DmSectionActions narrow={props.narrow} />}
            count={{
                count: counts().direct_messages,
                is_masked: false,
                is_muted: false,
                mention: "none",
            }}
            collapsed={props.collapsed}
            on_toggle={props.on_toggle}
            pinned_rows={props.pinned_rows}
        >
            {props.children}
        </SidebarSection>
    );
}

// The heading, with the most recent conversations.
export function DmListSection(props: {
    narrow: Narrow | undefined;
    collapsed: boolean;
    on_toggle: () => void;
    list: DmList;
    on_show_all: () => void;
    more_button_ref: (element: HTMLButtonElement) => void;
}): JSX.Element {
    return (
        <DmSection
            narrow={props.narrow}
            collapsed={props.collapsed}
            on_toggle={props.on_toggle}
            pinned_rows={
                <Show when={props.list.items.find((item) => item.is_active)}>
                    {(item) => (
                        <ul class="left-sidebar-list">
                            <DmRow item={item()} />
                        </ul>
                    )}
                </Show>
            }
        >
            <ul class="left-sidebar-list">
                <For each={props.list.items} keyed={(item) => item.key}>
                    {(item) => <DmRow item={item()} />}
                </For>
                <Show when={props.list.has_more}>
                    <li class="left-sidebar-item">
                        <button
                            ref={(element) => {
                                props.more_button_ref(element);
                            }}
                            type="button"
                            class="left-sidebar-row left-sidebar-more-row left-sidebar-more-dms"
                            onClick={() => {
                                props.on_show_all();
                            }}
                        >
                            <span class="row-name">
                                {$t({
                                    defaultMessage: "More conversations",
                                })}
                            </span>
                            <UnreadCount count={props.list.more_unread_count} />
                        </button>
                    </li>
                </Show>
            </ul>
        </DmSection>
    );
}
