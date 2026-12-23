// Renders one message's content, as the message feed does.

import type {JSX} from "@solidjs/web";

import {RenderedContent} from "../../src/rendered_markdown/rendered_content.tsx";
import {use_app} from "../../src/state/app_context.ts";
import type {AppActions, AppState, ChannelMessage} from "../../src/state/types.ts";

import {make_app_state} from "./app_state.ts";
import {make_channel_message} from "./example_message.ts";
import {type RenderedApp, render_with_app} from "./render_with_app.tsx";

function FirstMessage(): JSX.Element {
    const {state} = use_app();
    return <RenderedContent message={state.messages[1]!} />;
}

export function render_content(
    content: string,
    options: {
        state?: AppState;
        message?: Partial<ChannelMessage>;
        actions?: Partial<AppActions>;
    } = {},
): RenderedApp {
    const state = options.state ?? make_app_state();
    return render_with_app(() => <FirstMessage />, {
        state: {
            ...state,
            messages: {1: make_channel_message({...options.message, id: 1, content})},
        },
        ...(options.actions !== undefined && {actions: options.actions}),
    });
}
