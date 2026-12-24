// A name in a list that is filtered by typing, with the letters that
// match in bold.

import "./matched_text.css";

import type {JSX} from "@solidjs/web";
import {Show, createContext, useContext} from "solid-js";

// What was typed to filter the list around it.
export const MatchedQuery = createContext<() => string>(() => "");

export function MatchedText(props: {text: string}): JSX.Element {
    const query = useContext(MatchedQuery);
    const match = (): {start: number; end: number} | undefined => {
        const typed = query().trim().toLowerCase();
        const start = typed === "" ? -1 : props.text.toLowerCase().indexOf(typed);
        return start === -1 ? undefined : {start, end: start + typed.length};
    };
    return (
        <Show when={match()} fallback={props.text}>
            {(found) => (
                <>
                    {props.text.slice(0, found().start)}
                    <b class="matched-text">{props.text.slice(found().start, found().end)}</b>
                    {props.text.slice(found().end)}
                </>
            )}
        </Show>
    );
}
