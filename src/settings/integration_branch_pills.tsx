// The field for the branches that an integration's URL names, as the web
// app's branch pills.

import type {JSX} from "@solidjs/web";
import {For, createSignal, createUniqueId} from "solid-js";

import {$t} from "../i18n.ts";
import {CloseIcon} from "../icons.tsx";
import {PillButton} from "../pills/pill_list.tsx";

export function BranchPills(props: {
    branches: string[];
    on_change: (branches: string[]) => void;
    input_id: string;
}): JSX.Element {
    const [text, set_text] = createSignal("");

    const add = (): void => {
        const names = text()
            .split(",")
            .map((name) => name.trim())
            .filter((name) => name !== "" && !props.branches.includes(name));
        set_text("");
        if (names.length > 0) {
            props.on_change([...props.branches, ...names]);
        }
    };

    return (
        <div class="integration-url-pills">
            <For each={props.branches}>
                {(branch) => {
                    const name_id = createUniqueId();
                    return (
                        <span class="integration-url-pill">
                            <span id={name_id} class="integration-url-pill-name">
                                {branch}
                            </span>
                            <PillButton
                                label={$t({defaultMessage: "Remove"})}
                                subject_id={name_id}
                                icon={CloseIcon}
                                on_click={() => {
                                    props.on_change(
                                        props.branches.filter((name) => name !== branch),
                                    );
                                }}
                            />
                        </span>
                    );
                }}
            </For>
            <input
                id={props.input_id}
                type="text"
                class="integration-url-pill-input"
                value={text()}
                autocomplete="off"
                onInput={(event) => {
                    set_text(event.currentTarget.value);
                    if (event.currentTarget.value.includes(",")) {
                        add();
                    }
                }}
                onKeyDown={(event) => {
                    if (event.key === "Enter" && !event.isComposing) {
                        event.preventDefault();
                        add();
                    } else if (event.key === "Backspace" && text() === "") {
                        props.on_change(props.branches.slice(0, -1));
                    }
                }}
                onBlur={add}
            />
        </div>
    );
}
