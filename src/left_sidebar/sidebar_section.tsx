import type {JSX} from "@solidjs/web";
import {Show, createUniqueId} from "solid-js";

import {ChevronDownIcon} from "../icons.tsx";
import type {CountDisplay} from "../state/unread_counts.ts";
import type {FoldKind} from "../tooltips/fold_tooltip.tsx";
import {create_fold_tooltip, fold_label} from "../tooltips/fold_tooltip.tsx";
import {
    EXTRA_LONG_HOVER_DELAY_MS,
    LONG_HOVER_DELAY_MS,
    create_tooltip,
} from "../tooltips/tooltip.tsx";

import "../layout/sidebar_heading.css";
import "./left_sidebar.css";
import {MentionMark} from "./sidebar_row_parts.tsx";

// A collapsible section. It shows its unread count beside its title
// while it is collapsed, or pointed at, and once collapsed keeps the
// rows passed as pinned_rows, such as the current channel. An action is
// a control beside the heading, such as the button to browse channels.
export function SidebarSection(props: {
    title: string;
    kind: FoldKind;
    class?: string;
    count?: CountDisplay;
    collapsed: boolean;
    on_toggle: () => void;
    children: JSX.Element;
    pinned_rows?: JSX.Element;
    action?: JSX.Element;
}): JSX.Element {
    const list_id = createUniqueId();
    const {hover_props, FoldTooltip} = create_fold_tooltip({
        delay_ms: EXTRA_LONG_HOVER_DELAY_MS,
        chevron_selector: ".left-sidebar-section-chevron",
        label: () => fold_label(props.kind, props.collapsed),
    });
    // A title that is cut off shows in full.
    const title_tooltip = create_tooltip({delay_ms: LONG_HOVER_DELAY_MS});
    return (
        <section
            class={[
                "left-sidebar-section",
                props.class,
                {"left-sidebar-section-collapsed": props.collapsed},
            ]}
        >
            <div class="left-sidebar-section-header">
                <h2 class="left-sidebar-section-heading">
                    <button
                        type="button"
                        class="sidebar-heading-toggle left-sidebar-section-toggle"
                        {...hover_props}
                        aria-expanded={props.collapsed ? "false" : "true"}
                        aria-controls={list_id}
                        onClick={() => {
                            props.on_toggle();
                        }}
                    >
                        <span
                            dir="auto"
                            class="left-sidebar-title"
                            onPointerEnter={(event) => {
                                const title = event.currentTarget;
                                if (title.offsetWidth < title.scrollWidth) {
                                    hover_props.onPointerLeave();
                                    title_tooltip.anchor_props.onPointerEnter(event);
                                }
                            }}
                            onPointerLeave={title_tooltip.hide}
                            onPointerDown={title_tooltip.hide}
                        >
                            {props.title}
                        </span>
                        <ChevronDownIcon class="sidebar-heading-chevron left-sidebar-section-chevron" />
                        <Show when={props.count}>
                            {(count) => (
                                <span class="left-sidebar-section-marks">
                                    <MentionMark display={count()} />
                                    <Show when={count().count > 0}>
                                        <span
                                            class={[
                                                "left-sidebar-section-count",
                                                {
                                                    "left-sidebar-section-count-muted":
                                                        count().is_muted,
                                                    "unread-count-masked": count().is_masked,
                                                },
                                            ]}
                                        >
                                            {count().count}
                                        </span>
                                    </Show>
                                </span>
                            )}
                        </Show>
                    </button>
                    <FoldTooltip />
                    <title_tooltip.Tooltip>{() => props.title}</title_tooltip.Tooltip>
                </h2>
                {props.action}
            </div>
            <div id={list_id} class="left-sidebar-section-body" hidden={props.collapsed}>
                {props.children}
            </div>
            <Show when={props.collapsed}>{props.pinned_rows}</Show>
        </section>
    );
}
