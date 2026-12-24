// The buttons of the search window that add its most used filters.

import type {JSX} from "@solidjs/web";
import {For, Show} from "solid-js";

import {FilterChip} from "../controls/filter_chip.tsx";
import {$t} from "../i18n.ts";
import type {IconComponent} from "../icons.tsx";
import {AttachmentIcon, HashtagIcon, LinkIcon, StarIcon, UserIcon} from "../icons.tsx";
import type {NarrowCanonicalTerm} from "../narrow_terms.ts";
import {same_terms} from "../narrow_terms.ts";
import {use_app} from "../state/app_context.ts";

type SearchFilter = {
    icon: IconComponent;
    label: () => string;
    // A whole filter, or an operator to fill in.
    filter: {term: NarrowCanonicalTerm} | {operator: "channel:" | "sender:"};
    // Whether it is about the user's own messages, which spectators
    // have none of.
    needs_account?: boolean;
};

const search_filters: SearchFilter[] = [
    {
        icon: HashtagIcon,
        label: () => $t({defaultMessage: "In a channel"}),
        filter: {operator: "channel:"},
    },
    {
        icon: UserIcon,
        label: () => $t({defaultMessage: "From a person"}),
        filter: {operator: "sender:"},
    },
    {
        icon: LinkIcon,
        label: () => $t({defaultMessage: "With a link"}),
        filter: {term: {operator: "has", operand: "link", negated: false}},
    },
    {
        icon: AttachmentIcon,
        label: () => $t({defaultMessage: "With a file"}),
        filter: {term: {operator: "has", operand: "attachment", negated: false}},
    },
    {
        icon: StarIcon,
        label: () => $t({defaultMessage: "Starred"}),
        filter: {term: {operator: "is", operand: "starred", negated: false}},
        needs_account: true,
    },
];

export function SearchFilterChips(props: {
    pills: NarrowCanonicalTerm[];
    on_toggle: (term: NarrowCanonicalTerm) => void;
    on_add_operator: (operator: string) => void;
}): JSX.Element {
    const {state} = use_app();
    return (
        <div class="search-filter-chips" role="group" aria-label={$t({defaultMessage: "Filters"})}>
            <For each={search_filters}>
                {(chip) => {
                    const {filter} = chip;
                    const is_on = (): boolean | undefined =>
                        "operator" in filter
                            ? undefined
                            : props.pills.some((pill) => same_terms([pill], [filter.term]));
                    return (
                        <Show when={chip.needs_account !== true || !state.is_spectator}>
                            <FilterChip
                                icon={chip.icon}
                                label={chip.label()}
                                is_on={is_on()}
                                // Keep the focus in the field.
                                onMouseDown={(event) => {
                                    event.preventDefault();
                                }}
                                onClick={() => {
                                    if ("operator" in filter) {
                                        props.on_add_operator(filter.operator);
                                    } else {
                                        props.on_toggle(filter.term);
                                    }
                                }}
                            />
                        </Show>
                    );
                }}
            </For>
        </div>
    );
}
