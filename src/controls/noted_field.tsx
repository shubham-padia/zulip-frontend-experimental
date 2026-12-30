// A field with a note about what is in it, such as why a name can't be
// used. The field grows by the note, and one outline holds both.

import "./noted_field.css";

import type {JSX} from "@solidjs/web";
import {Match, Show, Switch} from "solid-js";

import {CircleAlertIcon, TriangleAlertIcon} from "../icons.tsx";

export function NotedField(props: {
    class?: JSX.ClassValue;
    // "error" for what must change first, "warning" for what follows.
    kind: "error" | "warning";
    // Whether there is something to say.
    has_note: boolean;
    note: JSX.Element;
    // For the field's aria-describedby.
    note_id?: string | undefined;
    // A button after the note, to do something about it.
    action?: JSX.Element;
    // The field, which stays the same element whether it has a note.
    children: JSX.Element;
}): JSX.Element {
    return (
        <div class={["noted-field", `noted-field-${props.kind}`, props.class]}>
            {props.children}
            <Show when={props.has_note}>
                <div class="field-note">
                    <Switch>
                        <Match when={props.kind === "error"}>
                            <CircleAlertIcon class="field-note-icon" />
                        </Match>
                        <Match when={props.kind === "warning"}>
                            <TriangleAlertIcon class="field-note-icon" />
                        </Match>
                    </Switch>
                    <span
                        id={props.note_id}
                        class="field-note-text"
                        role={props.kind === "error" ? "alert" : "status"}
                    >
                        {props.note}
                    </span>
                    {props.action}
                </div>
            </Show>
        </div>
    );
}
