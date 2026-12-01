// The menu of a code block's playgrounds, as zulip/zulip's
// playground_links_popover.ts and playground_links_popover.hbs
// (Apache-2.0). It opens from the block's "View in playground"
// button when the block's language has several playgrounds.

import type {JSX} from "@solidjs/web";
import {For, onSettled} from "solid-js";

import {$t} from "../i18n.ts";
import {ExternalLinkIcon} from "../icons.tsx";

import type {PopoverAnchor, PopoverCloseReason} from "./popover.tsx";
import {Popover} from "./popover.tsx";
import type {PopoverPlacement} from "./popover_position.ts";

// A playground, with the URL that opens the block's code in it.
export type PlaygroundLink = {id: number; name: string; url: string};

export function PlaygroundLinksPopover(props: {
    links: readonly PlaygroundLink[];
    anchor: PopoverAnchor;
    placement: PopoverPlacement;
    on_close: (reason: PopoverCloseReason) => void;
}): JSX.Element {
    // The button stays shown, and says it is expanded, while its
    // menu is open.
    onSettled(() => {
        const anchor = props.anchor;
        if (!(anchor instanceof HTMLElement)) {
            return undefined;
        }
        anchor.setAttribute("aria-expanded", "true");
        return () => {
            anchor.setAttribute("aria-expanded", "false");
        };
    });
    return (
        <Popover
            anchor={props.anchor}
            placement={props.placement}
            label={$t({defaultMessage: "View in playground"})}
            role="menu"
            class="playground-links-popover"
            on_close={props.on_close}
        >
            <For each={props.links}>
                {(link) => (
                    <a
                        class="popover-menu-item playground-link"
                        role="menuitem"
                        href={link.url}
                        target="_blank"
                        rel="noopener noreferrer"
                    >
                        <ExternalLinkIcon class="popover-menu-item-icon" />
                        <span class="popover-menu-item-label">
                            {$t(
                                {defaultMessage: "View in {playground_name}"},
                                {playground_name: link.name},
                            )}
                        </span>
                    </a>
                )}
            </For>
        </Popover>
    );
}
