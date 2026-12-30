// The sections of a tab of the help overlay, each a table under its
// name. They flow in two columns where there is room.

import "./help_sections.css";

import type {JSX} from "@solidjs/web";
import {For, Show} from "solid-js";

export type HelpSection<Row> = {title: string; rows: readonly Row[]};

export function HelpSections<Row>(props: {
    sections: readonly HelpSection<Row>[];
    // Whether the rows need the whole width.
    is_wide?: boolean;
    // What the two cells of each row are, for screen readers, where the
    // rows don't say so.
    headings?: [string, string];
    class?: string;
    // The two cells of a row.
    render_row: (row: Row) => JSX.Element;
}): JSX.Element {
    return (
        <div
            class={[
                "help-sections",
                {"help-sections-in-columns": props.is_wide !== true},
                props.class,
            ]}
        >
            <For each={props.sections} keyed={(section) => section.title}>
                {(section) => (
                    <table class="help-table">
                        <caption class="help-table-title">{section().title}</caption>
                        <Show when={props.headings}>
                            {(headings) => (
                                <thead class="visually-hidden">
                                    <tr>
                                        <th scope="col">{headings()[0]}</th>
                                        <th scope="col">{headings()[1]}</th>
                                    </tr>
                                </thead>
                            )}
                        </Show>
                        <tbody>
                            <For each={section().rows}>
                                {(row) => <tr class="help-table-row">{props.render_row(row)}</tr>}
                            </For>
                        </tbody>
                    </table>
                )}
            </For>
        </div>
    );
}
