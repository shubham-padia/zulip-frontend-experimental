// The parts of the navbar title that narrows and the other views
// share, as zulip/zulip's message_view_header.hbs (Apache-2.0).

import type {JSX} from "@solidjs/web";
import {Show, createSignal, onCleanup} from "solid-js";

import {$t} from "../i18n.ts";
import {HelpIcon} from "../icons.tsx";
import {use_server_page_url} from "../routing/server_page_url.ts";

import "./narrow_title.css";

// As in Zulip.
export const EXTEND_DELAY_MS = 250;

// The description beside the title, on one line. As Zulip's
// message_view_header.ts, one that is cut off opens in full under a
// resting pointer, or when the focus is on a link in it.
export function DescriptionLine(props: {
    children: JSX.Element;
    // Stays in view when the text is cut off.
    link?: JSX.Element;
}): JSX.Element {
    const [is_extended, set_is_extended] = createSignal(false);
    let text: HTMLSpanElement | undefined;
    let timer: ReturnType<typeof setTimeout> | undefined;

    function extend_later(): void {
        clearTimeout(timer);
        timer = setTimeout(() => {
            if (text !== undefined && text.scrollWidth > text.clientWidth) {
                set_is_extended(true);
            }
        }, EXTEND_DELAY_MS);
    }
    function collapse(): void {
        clearTimeout(timer);
        set_is_extended(false);
    }
    onCleanup(() => {
        clearTimeout(timer);
    });

    return (
        <div
            class="narrow-title-description-line"
            onPointerEnter={extend_later}
            onPointerLeave={collapse}
            onFocusIn={extend_later}
            onFocusOut={collapse}
        >
            <p
                class={[
                    "narrow-title-description",
                    {"narrow-title-description-extended": is_extended()},
                ]}
            >
                <span
                    ref={(element) => {
                        text = element;
                    }}
                    dir="auto"
                    class="narrow-title-description-text"
                >
                    {props.children}
                </span>
                {props.link}
            </p>
        </div>
    );
}

// What a view shows, with a link to the help center's page about it.
export function TitleDescription(props: {
    description: string;
    help_path?: string | undefined;
}): JSX.Element {
    const server_page_url = use_server_page_url();
    return (
        <DescriptionLine
            link={
                <Show when={props.help_path}>
                    {(help_path) => (
                        <a
                            class="narrow-title-help-link"
                            href={server_page_url(help_path())}
                            target="_blank"
                            rel="noopener noreferrer"
                            aria-label={$t({defaultMessage: "Learn more"})}
                            data-tooltip={$t({defaultMessage: "Learn more"})}
                        >
                            <HelpIcon class="narrow-title-help-icon" />
                        </a>
                    )}
                </Show>
            }
        >
            {props.description}
        </DescriptionLine>
    );
}
