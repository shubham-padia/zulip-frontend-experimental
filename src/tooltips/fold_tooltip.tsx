// The tooltip of what folds a section away, such as "Collapse views",
// as those of zulip/zulip's left_sidebar_tooltips.ts, buddy_list.ts
// and tippyjs.ts (Apache-2.0). It takes long to show, as a section's
// title is there to be read, and not at all for keyboard focus, which
// moves through the titles.

import type {JSX} from "@solidjs/web";

import {$t} from "../i18n.ts";

import type {TooltipController} from "./tooltip.tsx";
import {create_tooltip} from "./tooltip.tsx";

export type FoldKind =
    "channel" | "channel_folder" | "direct_messages" | "folder" | "section" | "views";

export function fold_label(kind: FoldKind, collapsed: boolean): string {
    switch (kind) {
        case "channel":
            return collapsed
                ? $t({defaultMessage: "Expand channel"})
                : $t({defaultMessage: "Collapse channel"});
        case "channel_folder":
            return collapsed
                ? $t({defaultMessage: "Expand channel folder"})
                : $t({defaultMessage: "Collapse channel folder"});
        case "direct_messages":
            return collapsed
                ? $t({defaultMessage: "Expand direct messages"})
                : $t({defaultMessage: "Collapse direct messages"});
        case "folder":
            return collapsed
                ? $t({defaultMessage: "Expand folder"})
                : $t({defaultMessage: "Collapse folder"});
        case "section":
            return collapsed
                ? $t({defaultMessage: "Expand section"})
                : $t({defaultMessage: "Collapse section"});
        default:
            // "views"
            return collapsed
                ? $t({defaultMessage: "Expand views"})
                : $t({defaultMessage: "Collapse views"});
    }
}

type HoverProps = Pick<
    TooltipController["anchor_props"],
    "data-tooltip-anchor" | "onPointerEnter" | "onPointerLeave" | "onPointerDown"
>;

export function create_fold_tooltip(options: {
    delay_ms: number;
    // The chevron, for a tooltip that a whole heading shows.
    chevron_selector: string;
    label: () => string;
}): {hover_props: HoverProps; FoldTooltip: () => JSX.Element} {
    const tooltip = create_tooltip({
        delay_ms: options.delay_ms,
        points_at: (heading) => heading.querySelector(options.chevron_selector),
    });
    const {onPointerEnter, onPointerLeave, onPointerDown} = tooltip.anchor_props;
    return {
        hover_props: {"data-tooltip-anchor": "", onPointerEnter, onPointerLeave, onPointerDown},
        FoldTooltip: () => <tooltip.Tooltip>{() => options.label()}</tooltip.Tooltip>,
    };
}
