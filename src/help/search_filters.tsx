// The Search filters overlay, as zulip/zulip's search_operators.hbs
// (Apache-2.0): each search filter and what it does.

import "./search_filters.css";

import type {JSX} from "@solidjs/web";
import {For} from "solid-js";

import {$t, $t_parts} from "../i18n.ts";
import {use_server_page_url} from "../routing/server_page_url.ts";

import type {HelpSection} from "./help_sections.tsx";
import {HelpSections} from "./help_sections.tsx";

// The part of a description that repeats what the user fills in.
type ValuePart = {value: string};

export type SearchFilter = {
    operator: string;
    // The part of the filter the user fills in, if any.
    value?: string;
    description: () => (string | ValuePart)[];
};

function Value(props: {value: string}): JSX.Element {
    return <span class="search-filters-value">{props.value}</span>;
}

function value_tag(value: string): Record<string, () => ValuePart> {
    return {"z-value": () => ({value})};
}

// Zulip lists the filters in one table. The sections are our own.
export function filter_sections(is_guest: boolean): HelpSection<SearchFilter>[] {
    return [
        {
            title: $t({defaultMessage: "Words and content"}),
            rows: [
                {
                    operator: "",
                    value: "keyword",
                    description: () =>
                        $t_parts<ValuePart>(
                            {
                                defaultMessage:
                                    "Search for <z-value></z-value> in the topic or message content.",
                            },
                            value_tag("keyword"),
                        ),
                },
                {
                    operator: "has:link",
                    description: () => [
                        $t({defaultMessage: "Narrow to messages containing links."}),
                    ],
                },
                {
                    operator: "has:attachment",
                    description: () => [
                        $t({defaultMessage: "Narrow to messages containing uploads."}),
                    ],
                },
                {
                    operator: "has:image",
                    description: () => [
                        $t({defaultMessage: "Narrow to messages containing images."}),
                    ],
                },
                {
                    operator: "has:reaction",
                    description: () => [
                        $t({defaultMessage: "Narrow to messages with emoji reactions."}),
                    ],
                },
                {
                    operator: "is:alerted",
                    description: () => [
                        $t({defaultMessage: "Narrow to messages with alert words."}),
                    ],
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
                        $t_parts<ValuePart>(
                            {defaultMessage: "Narrow to messages on channel <z-value></z-value>."},
                            value_tag("channel"),
                        ),
                },
                {
                    operator: "topic:",
                    value: "topic",
                    description: () =>
                        $t_parts<ValuePart>(
                            {defaultMessage: "Narrow to messages with topic <z-value></z-value>."},
                            value_tag("topic"),
                        ),
                },
                {
                    operator: "-topic:",
                    value: "topic",
                    description: () =>
                        $t_parts<ValuePart>(
                            {defaultMessage: "Exclude messages with topic <z-value></z-value>."},
                            value_tag("topic"),
                        ),
                },
                {
                    operator: "channels:public",
                    description: () => [
                        is_guest
                            ? $t({defaultMessage: "Search all public channels that you can view."})
                            : $t({defaultMessage: "Search all public channels."}),
                    ],
                },
                {
                    operator: "channels:web-public",
                    description: () => [$t({defaultMessage: "Search all web-public channels."})],
                },
                {
                    operator: "channels:archived",
                    description: () => [$t({defaultMessage: "Search your archived channels."})],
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
                        $t_parts<ValuePart>(
                            {defaultMessage: "Narrow to messages sent by <z-value></z-value>."},
                            value_tag("user"),
                        ),
                },
                {
                    operator: "sender:me",
                    description: () => [$t({defaultMessage: "Narrow to messages sent by you."})],
                },
                {
                    operator: "is:dm",
                    description: () => [$t({defaultMessage: "Narrow to direct messages."})],
                },
                {
                    operator: "dm:",
                    value: "user",
                    description: () =>
                        $t_parts<ValuePart>(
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
                    description: () => [
                        $t({defaultMessage: "Narrow to direct messages with specified users."}),
                    ],
                },
                {
                    operator: "dm-including:",
                    value: "user",
                    description: () =>
                        $t_parts<ValuePart>(
                            {
                                defaultMessage:
                                    "Narrow to all direct messages that include <z-value></z-value>.",
                            },
                            value_tag("user"),
                        ),
                },
                {
                    operator: "is:mentioned",
                    description: () => [
                        $t({defaultMessage: "Narrow to messages that mention you."}),
                    ],
                },
                {
                    operator: "mentions:",
                    value: "user",
                    description: () =>
                        $t_parts<ValuePart>(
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
                    description: () => [$t({defaultMessage: "Narrow to unread messages."})],
                },
                {
                    operator: "is:starred",
                    description: () => [$t({defaultMessage: "Narrow to starred messages."})],
                },
                {
                    operator: "is:followed",
                    description: () => [
                        $t({defaultMessage: "Narrow to messages in followed topics."}),
                    ],
                },
                {
                    operator: "is:resolved",
                    description: () => [
                        $t({defaultMessage: "Narrow to messages in resolved topics."}),
                    ],
                },
                {
                    operator: "-is:resolved",
                    description: () => [
                        $t({defaultMessage: "Narrow to messages in unresolved topics."}),
                    ],
                },
                {
                    operator: "is:muted",
                    description: () => [$t({defaultMessage: "Narrow to muted messages."})],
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
                        $t_parts<ValuePart>(
                            {defaultMessage: "Narrow to messages around <z-value></z-value>."},
                            value_tag("date"),
                        ),
                },
                {
                    operator: "near:",
                    value: "id",
                    description: () =>
                        $t_parts<ValuePart>(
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
                        $t_parts<ValuePart>(
                            {defaultMessage: "Narrow to just message ID <z-value></z-value>."},
                            value_tag("id"),
                        ),
                },
            ],
        },
    ];
}

export function filter_text(filter: SearchFilter): string {
    const description = filter
        .description()
        .map((part) => (typeof part === "string" ? part : part.value))
        .join("");
    return `${filter.operator}${filter.value ?? ""} ${description}`;
}

export function SearchFiltersHelp(props: {
    sections: readonly HelpSection<SearchFilter>[];
}): JSX.Element {
    const server_page_url = use_server_page_url();
    return (
        <div class="search-filters">
            <HelpSections
                sections={props.sections}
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
                        <td class="search-filters-effect">
                            <For each={filter.description()}>
                                {(part) =>
                                    typeof part === "string" ? part : <Value value={part.value} />
                                }
                            </For>
                        </td>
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
