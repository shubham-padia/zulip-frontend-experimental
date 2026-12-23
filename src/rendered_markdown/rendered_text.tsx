import "./rendered_markdown.css";

import type {JSX} from "@solidjs/web";
import {createMemo} from "solid-js";

import {use_app} from "../state/app_context.ts";

import {content_context} from "./content_context.ts";
import {postprocess_content} from "./postprocess_content.ts";

// The server's HTML of a text that is not a message, such as a
// channel's description or a profile field, through the same
// post-processing as message content.
export function RenderedText(props: {html: string; class: string}): JSX.Element {
    const {state} = use_app();
    const element = createMemo(() => {
        const {fragment} = postprocess_content(props.html, content_context(state));
        const text = document.createElement("div");
        text.className = `${props.class} rendered-markdown`;
        text.append(fragment);
        return text;
    });
    return <>{element()}</>;
}
