// The strip above a feed that does not mark messages as read as the
// user scrolls, as zulip/zulip's web/templates/unread_banner/
// (Apache-2.0) with fewer words: how many messages are unread, and a
// button that marks them as read. After that it offers to undo it, for
// a moment.

import "./mark_read_banner.css";
import "../controls/text_link.css";

import type {JSX} from "@solidjs/web";
import {Show, createSignal, onSettled} from "solid-js";

import {announce} from "../a11y/live_announcer.tsx";
import {Button} from "../controls/button.tsx";
import {IconButton} from "../controls/icon_button.tsx";
import {$t} from "../i18n.ts";
import {CheckLineIcon, MoreVerticalIcon} from "../icons.tsx";
import {Popover} from "../popovers/popover.tsx";
import {use_server_page_url} from "../routing/server_page_url.ts";
import {$t_jsx, bold} from "../t_jsx.tsx";

import type {NotMarkingReason} from "./read_policy.ts";
import type {MarkedView} from "./view_reading.ts";

const MARKED_DURATION_MS = 8000;

const change_setting_link = (chunks: JSX.Element[]): JSX.Element => (
    <a class="text-link" href="#settings/preferences">
        {chunks}
    </a>
);

const more = (chunks: JSX.Element[]): JSX.Element => (
    <span class="mark-read-banner-more">{chunks}</span>
);

function ReasonText(props: {reason: NotMarkingReason}): JSX.Element {
    const server_page_url = use_server_page_url();
    const text = (): JSX.Element => {
        if (props.reason === "setting_never") {
            return $t_jsx(
                {
                    defaultMessage:
                        "Messages will not be automatically marked as read. <z-link>Change setting</z-link>",
                },
                {"z-link": change_setting_link},
            );
        }
        if (props.reason === "not_conversation_view") {
            return $t_jsx(
                {
                    defaultMessage:
                        "Messages will not be automatically marked as read because this is not a <z-conversation-view>conversation</z-conversation-view> view. <z-link>Change setting</z-link>",
                },
                {
                    "z-conversation-view": (chunks) => (
                        <a
                            class="text-link"
                            href={server_page_url("/help/reading-conversations")}
                            target="_blank"
                            rel="noopener noreferrer"
                        >
                            {chunks}
                        </a>
                    ),
                    "z-link": change_setting_link,
                },
            );
        }
        return $t({
            defaultMessage:
                "To preserve your reading state, this view does not mark messages as read.",
        });
    };
    return <p class="mark-read-banner-reason">{text()}</p>;
}

// What the strip has no room for: why it is there, a link to the
// setting, and a way to hide it.
function DetailsButton(props: {reason: NotMarkingReason; on_dismiss: () => void}): JSX.Element {
    const [anchor, set_anchor] = createSignal<HTMLElement | undefined>(undefined);
    const label = (): string => $t({defaultMessage: "Why messages stay unread"});
    return (
        <>
            <IconButton
                class="mark-read-banner-details-button"
                label={label()}
                icon={MoreVerticalIcon}
                tone="inherit"
                aria-haspopup="dialog"
                aria-expanded={anchor() === undefined ? "false" : "true"}
                onClick={(event) => {
                    const button = event.currentTarget;
                    set_anchor((current) => (current === undefined ? button : undefined));
                }}
            />
            <Show when={anchor()}>
                {(button) => (
                    <Popover
                        anchor={button()}
                        placement="bottom-end"
                        label={label()}
                        role="dialog"
                        class="mark-read-banner-details"
                        on_close={() => {
                            set_anchor(undefined);
                        }}
                    >
                        <ReasonText reason={props.reason} />
                        <Button
                            variant="secondary"
                            size="small"
                            class="mark-read-banner-dismiss"
                            onClick={() => {
                                props.on_dismiss();
                            }}
                        >
                            {$t({defaultMessage: "Dismiss"})}
                        </Button>
                    </Popover>
                )}
            </Show>
        </>
    );
}

// Tells screen readers its text once, as a live region would tell of
// each new unread message.
function StripText(props: {children: JSX.Element}): JSX.Element {
    let text: HTMLParagraphElement | undefined;
    onSettled(() => {
        announce(text?.textContent ?? "");
    });
    return (
        <p
            ref={(element) => {
                text = element;
            }}
            class="mark-read-banner-text"
        >
            {props.children}
        </p>
    );
}

export function MarkReadBanner(props: {
    reason: NotMarkingReason;
    // Undefined where the client can't tell.
    unread_count: number | undefined;
    on_mark_as_read: () => void;
    on_dismiss: () => void;
}): JSX.Element {
    return (
        <div class="mark-read-banner">
            <StripText>
                <Show
                    when={props.unread_count}
                    fallback={$t({
                        defaultMessage: "Messages here stay unread until you mark them.",
                    })}
                >
                    {(count) => (
                        <>
                            {$t_jsx(
                                {
                                    defaultMessage:
                                        "<z-bold>{count, number} unread.</z-bold> <z-more>{count, plural, one {It stays unread until you mark it.} other {They stay unread until you mark them.}}</z-more>",
                                },
                                {count: count(), "z-bold": bold, "z-more": more},
                            )}
                        </>
                    )}
                </Show>
            </StripText>
            <Button
                variant="primary"
                size="small"
                class="mark-read-banner-button"
                onClick={() => {
                    props.on_mark_as_read();
                }}
            >
                {$t({defaultMessage: "Mark as read"})}
            </Button>
            <DetailsButton reason={props.reason} on_dismiss={props.on_dismiss} />
        </div>
    );
}

export function MarkedAsReadBanner(props: {
    marked: MarkedView;
    on_undo: () => void;
    on_done: () => void;
}): JSX.Element {
    let strip: HTMLDivElement | undefined;
    onSettled(() => {
        // It doesn't go away from under the keyboard.
        const timer = setInterval(() => {
            if (strip?.querySelector(":focus-visible") === null) {
                props.on_done();
            }
        }, MARKED_DURATION_MS);
        return () => {
            clearInterval(timer);
        };
    });
    return (
        <div
            ref={(element) => {
                strip = element;
            }}
            class="mark-read-banner mark-read-banner-marked"
        >
            <CheckLineIcon class="mark-read-banner-icon" />
            <StripText>
                <Show
                    when={props.marked.messages?.length}
                    fallback={$t({defaultMessage: "All marked as read"})}
                >
                    {(count) => (
                        <>
                            {$t(
                                {
                                    defaultMessage:
                                        "{count, plural, one {# message} other {All # messages}} marked as read",
                                },
                                {count: count()},
                            )}
                        </>
                    )}
                </Show>
            </StripText>
            <Show when={props.marked.messages !== undefined}>
                <Button
                    variant="quiet"
                    size="small"
                    class="mark-read-banner-undo"
                    onClick={() => {
                        props.on_undo();
                    }}
                >
                    {$t({defaultMessage: "Undo"})}
                </Button>
            </Show>
        </div>
    );
}
