// The Search filters overlay, as zulip/zulip's search_operators.hbs
// (Apache-2.0): each search filter and what it does.

import "./search_filters.css";

import type {JSX} from "@solidjs/web";

import {$t} from "../i18n.ts";
import {use_server_page_url} from "../routing/server_page_url.ts";
import {use_app} from "../state/app_context.ts";
import {$t_jsx} from "../t_jsx.tsx";

import type {HelpSection} from "./help_sections.tsx";
import {HelpSections} from "./help_sections.tsx";

type SearchFilter = {
    operator: string;
    // The part of the filter the user fills in, if any.
    value?: string;
    description: () => JSX.Element;
};

function Value(props: {value: string}): JSX.Element {
    return <span class="search-filters-value">{props.value}</span>;
}

function value_tag(value: string): Record<string, () => JSX.Element> {
    return {"z-value": () => <Value value={value} />};
}

// Zulip lists the filters in one table. The sections are our own.
function filter_sections(is_guest: boolean): HelpSection<SearchFilter>[] {
    return [
        {
            title: $t({defaultMessage: "Words and content"}),
            rows: [
                {
                    operator: "",
                    value: "keyword",
                    description: () =>
                        $t_jsx(
                            {
                                defaultMessage:
                                    "Search for <z-value></z-value> in the topic or message content.",
                            },
                            value_tag("keyword"),
                        ),
                },
                {
                    operator: "has:link",
                    description: () => $t({defaultMessage: "Narrow to messages containing links."}),
                },
                {
                    operator: "has:attachment",
                    description: () =>
                        $t({defaultMessage: "Narrow to messages containing uploads."}),
                },
                {
                    operator: "has:image",
                    description: () =>
                        $t({defaultMessage: "Narrow to messages containing images."}),
                },
                {
                    operator: "has:reaction",
                    description: () =>
                        $t({defaultMessage: "Narrow to messages with emoji reactions."}),
                },
                {
                    operator: "is:alerted",
                    description: () => $t({defaultMessage: "Narrow to messages with alert words."}),
                },
            ],
        },
        {
            title: $t({defaultMessage: "Place"}),
            rows: [
                {
                    operator: "channel:",
                    value: "channel",
                    description: () =>
                        $t_jsx(
                            {defaultMessage: "Narrow to messages on channel <z-value></z-value>."},
                            value_tag("channel"),
                        ),
                },
                {
                    operator: "topic:",
                    value: "topic",
                    description: () =>
                        $t_jsx(
                            {defaultMessage: "Narrow to messages with topic <z-value></z-value>."},
                            value_tag("topic"),
                        ),
                },
                {
                    operator: "-topic:",
                    value: "topic",
                    description: () =>
                        $t_jsx(
                            {defaultMessage: "Exclude messages with topic <z-value></z-value>."},
                            value_tag("topic"),
                        ),
                },
                {
                    operator: "channels:public",
                    description: () =>
                        is_guest
                            ? $t({defaultMessage: "Search all public channels that you can view."})
                            : $t({defaultMessage: "Search all public channels."}),
                },
                {
                    operator: "channels:web-public",
                    description: () => $t({defaultMessage: "Search all web-public channels."}),
                },
                {
                    operator: "channels:archived",
                    description: () => $t({defaultMessage: "Search your archived channels."}),
                },
            ],
        },
        {
            title: $t({defaultMessage: "People"}),
            rows: [
                {
                    operator: "sender:",
                    value: "user",
                    description: () =>
                        $t_jsx(
                            {defaultMessage: "Narrow to messages sent by <z-value></z-value>."},
                            value_tag("user"),
                        ),
                },
                {
                    operator: "sender:me",
                    description: () => $t({defaultMessage: "Narrow to messages sent by you."}),
                },
                {
                    operator: "is:dm",
                    description: () => $t({defaultMessage: "Narrow to direct messages."}),
                },
                {
                    operator: "dm:",
                    value: "user",
                    description: () =>
                        $t_jsx(
                            {
                                defaultMessage:
                                    "Narrow to 1-on-1 direct messages with <z-value></z-value>.",
                            },
                            value_tag("user"),
                        ),
                },
                {
                    operator: "dm:",
                    value: "user A, user B",
                    description: () =>
                        $t({defaultMessage: "Narrow to direct messages with specified users."}),
                },
                {
                    operator: "dm-including:",
                    value: "user",
                    description: () =>
                        $t_jsx(
                            {
                                defaultMessage:
                                    "Narrow to all direct messages that include <z-value></z-value>.",
                            },
                            value_tag("user"),
                        ),
                },
                {
                    operator: "is:mentioned",
                    description: () => $t({defaultMessage: "Narrow to messages that mention you."}),
                },
                {
                    operator: "mentions:",
                    value: "user",
                    description: () =>
                        $t_jsx(
                            {
                                defaultMessage:
                                    "Narrow to messages that mention <z-value></z-value>.",
                            },
                            value_tag("user"),
                        ),
                },
            ],
        },
        {
            title: $t({defaultMessage: "State"}),
            rows: [
                {
                    operator: "is:unread",
                    description: () => $t({defaultMessage: "Narrow to unread messages."}),
                },
                {
                    operator: "is:starred",
                    description: () => $t({defaultMessage: "Narrow to starred messages."}),
                },
                {
                    operator: "is:followed",
                    description: () =>
                        $t({defaultMessage: "Narrow to messages in followed topics."}),
                },
                {
                    operator: "is:resolved",
                    description: () =>
                        $t({defaultMessage: "Narrow to messages in resolved topics."}),
                },
                {
                    operator: "-is:resolved",
                    description: () =>
                        $t({defaultMessage: "Narrow to messages in unresolved topics."}),
                },
                {
                    operator: "is:muted",
                    description: () => $t({defaultMessage: "Narrow to muted messages."}),
                },
            ],
        },
        {
            title: $t({defaultMessage: "Date and single messages"}),
            rows: [
                {
                    operator: "date:",
                    value: "date",
                    description: () =>
                        $t_jsx(
                            {defaultMessage: "Narrow to messages around <z-value></z-value>."},
                            value_tag("date"),
                        ),
                },
                {
                    operator: "near:",
                    value: "id",
                    description: () =>
                        $t_jsx(
                            {
                                defaultMessage:
                                    "Center the view around message ID <z-value></z-value>.",
                            },
                            value_tag("id"),
                        ),
                },
                {
                    operator: "id:",
                    value: "id",
                    description: () =>
                        $t_jsx(
                            {defaultMessage: "Narrow to just message ID <z-value></z-value>."},
                            value_tag("id"),
                        ),
                },
            ],
        },
    ];
}

export function SearchFiltersHelp(): JSX.Element {
    const {state} = use_app();
    const is_guest = (): boolean => state.users[state.current_user_id]?.is_guest ?? false;
    const server_page_url = use_server_page_url();
    return (
        <div class="search-filters">
            <HelpSections
                sections={filter_sections(is_guest())}
                headings={[$t({defaultMessage: "Filter"}), $t({defaultMessage: "Effect"})]}
                render_row={(filter) => (
                    <>
                        <td class="search-filters-operator">
                            <bdi dir="ltr">
                                {filter.operator}
                                {filter.value !== undefined && (
                                    <>
                                        <wbr />
                                        <Value value={filter.value} />
                                    </>
                                )}
                            </bdi>
                        </td>
                        <td class="search-filters-effect">{filter.description()}</td>
                    </>
                )}
            />
            <p class="search-filters-combine">
                {$t({defaultMessage: "You can combine search filters as needed."})}
            </p>
            <a
                class="info-overlay-docs-link"
                href={server_page_url("/help/search-for-messages#search-filters")}
                target="_blank"
                rel="noopener noreferrer"
            >
                {$t({defaultMessage: "Detailed search filters documentation"})}
            </a>
        </div>
    );
}
