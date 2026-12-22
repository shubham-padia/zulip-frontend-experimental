// The tooltip of a view in the left sidebar, as zulip/zulip's
// left_sidebar_tooltips.ts and tooltip_templates.hbs (Apache-2.0):
// its name, what it holds, whether it is the home view, and the key
// that opens it.

import type {JSX} from "@solidjs/web";
import {For, Show} from "solid-js";

import {$t} from "../i18n.ts";
import {TooltipHotkeys, TooltipNote} from "../tooltips/tooltip.tsx";

import type {SidebarView} from "./navigation_views.ts";
import {view_hotkey} from "./navigation_views.ts";

export function ViewTooltipContent(props: {view: SidebarView}): JSX.Element {
    const hotkey = (): string[] => view_hotkey(props.view.id);
    return (
        <>
            {props.view.id === "my_reactions"
                ? $t({defaultMessage: "Reactions to your messages"})
                : props.view.label}
            <Show when={hotkey().length > 0}>
                <TooltipHotkeys keys={hotkey()} />
            </Show>
            <For each={props.view.notes}>{(note) => <TooltipNote>{note}</TooltipNote>}</For>
        </>
    );
}
