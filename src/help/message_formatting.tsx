// The Message formatting overlay, as zulip/zulip's
// markdown_help.hbs (Apache-2.0): each Markdown syntax beside what
// it renders to.

import "../widgets/widgets.css";
import "./message_formatting.css";

import type {JSX} from "@solidjs/web";
import {For, Match, Show, Switch, createSignal, onSettled} from "solid-js";

import {has_mac_keyboard} from "../compose/compose_textarea.ts";
import {ShortcutKeys} from "../hotkeys/keyboard_shortcuts.tsx";
import {$t} from "../i18n.ts";
import {plain_text_local_echo} from "../markdown/local_echo.ts";
import {load_tex_renderer} from "../markdown/tex_renderer.ts";
import {RenderedContent} from "../rendered_markdown/rendered_content.tsx";
import {use_server_page_url} from "../routing/server_page_url.ts";
import {use_app} from "../state/app_context.ts";
import {$t_jsx} from "../t_jsx.tsx";
import {TaskDescription} from "../widgets/todo_widget.tsx";

import type {FormattingEffect, FormattingRow} from "./message_formatting_rows.ts";
import {
    HIGHLIGHTED_CODE_EXAMPLE,
    formatting_rows,
    mock_names,
    render_example,
} from "./message_formatting_rows.ts";

const TABLES_DOCS_URL =
    "https://github.com/adam-p/markdown-here/wiki/Markdown-Cheatsheet#wiki-tables";

function Example(props: {content: string}): JSX.Element {
    return (
        <RenderedContent
            message={{
                content: props.content,
                is_stream_wildcard_mentioned: false,
                is_topic_wildcard_mentioned: false,
            }}
        />
    );
}

// A formula, with the Markdown itself as plain text until KaTeX has
// loaded, or if it can't.
function MathExample(props: {markdown: string}): JSX.Element {
    const [content, set_content] = createSignal(plain_text_local_echo(props.markdown).content);
    onSettled(() => {
        void (async () => {
            try {
                await load_tex_renderer();
            } catch {
                return;
            }
            set_content(render_example(props.markdown));
        })();
    });
    return <Example content={content()} />;
}

// As Zulip's status_message_example.hbs, with the user's own name.
// A spectator has none.
function StatusExample(props: {markdown: string}): JSX.Element {
    const {state} = use_app();
    const status = props.markdown.slice("/me ".length);
    return (
        <p class="message-formatting-status">
            <span class="message-formatting-status-name">
                {state.users[state.current_user_id]?.full_name ?? mock_names().user}
            </span>{" "}
            <span>{status}</span>
        </p>
    );
}

// As Zulip's poll_widget_example.hbs: the poll as the feed draws
// it, without votes or controls.
function PollExample(props: {markdown: string}): JSX.Element {
    const [question = "", ...options] = props.markdown.slice("/poll ".length).split("\n");
    return (
        <div class="message-widget poll-widget" inert>
            <div class="widget-header">
                <h4 class="widget-title">{question}</h4>
            </div>
            <ul class="poll-options">
                <For each={options}>
                    {(option) => (
                        <li class="poll-option">
                            <div class="poll-vote">
                                <span class="poll-option-name">
                                    <span class="poll-option-text">{option}</span>
                                </span>
                                <span class="poll-count">0</span>
                            </div>
                        </li>
                    )}
                </For>
            </ul>
        </div>
    );
}

// As Zulip's todo_widget_example.hbs, with the first task done.
function TodoExample(props: {markdown: string}): JSX.Element {
    const [title = "", ...lines] = props.markdown.slice("/todo ".length).split("\n");
    const tasks = lines.map((line, index) => {
        const separator = line.indexOf(": ");
        return separator === -1
            ? {task: line, desc: "", completed: index === 0}
            : {
                  task: line.slice(0, separator),
                  desc: line.slice(separator + ": ".length),
                  completed: index === 0,
              };
    });
    return (
        <div class="message-widget todo-widget" inert>
            <div class="widget-header">
                <h4 class="widget-title">{title}</h4>
            </div>
            <ul class="todo-tasks">
                <For each={tasks}>
                    {(task) => (
                        <li class="todo-task">
                            <label
                                class={["todo-task-label", {"todo-task-completed": task.completed}]}
                            >
                                <input
                                    type="checkbox"
                                    class="field-checkbox todo-task-checkbox"
                                    checked={task.completed}
                                />
                                <span class="todo-task-text">
                                    <strong class="todo-task-name">{task.task}</strong>
                                    <Show when={task.desc}>
                                        <TaskDescription desc={task.desc} />
                                    </Show>
                                </span>
                            </label>
                        </li>
                    )}
                </For>
            </ul>
        </div>
    );
}

function Effect(props: {effect: FormattingEffect}): JSX.Element {
    const names = mock_names();
    return (
        <span class="message-formatting-effect">
            <Switch>
                <Match when={props.effect === "channel"}>
                    {$t({defaultMessage: "(links to a channel)"})}
                </Match>
                <Match when={props.effect === "topic"}>
                    {$t({defaultMessage: "(links to topic)"})}
                </Match>
                <Match when={props.effect === "user"}>
                    {$t({defaultMessage: "(notifies {user})"}, {user: names.user})}
                </Match>
                <Match when={props.effect === "silent_user"}>
                    {$t(
                        {defaultMessage: "(links to profile but doesn't notify {user})"},
                        {user: names.user},
                    )}
                </Match>
                <Match when={props.effect === "group"}>
                    {$t_jsx(
                        {defaultMessage: "(notifies <z-user-group></z-user-group> group)"},
                        {"z-user-group": () => <b>{names.group}</b>},
                    )}
                </Match>
                <Match when={props.effect === "all"}>
                    {$t({defaultMessage: "(notifies all recipients)"})}
                </Match>
            </Switch>
        </span>
    );
}

function Output(props: {row: FormattingRow}): JSX.Element {
    return (
        <Switch>
            <Match when={props.row.output === "markdown"}>
                <Example content={render_example(props.row.markdown)} />
            </Match>
            <Match when={props.row.output === "highlighted_code"}>
                <Example content={HIGHLIGHTED_CODE_EXAMPLE} />
            </Match>
            <Match when={props.row.output === "math"}>
                <MathExample markdown={props.row.markdown} />
            </Match>
            <Match when={props.row.output === "status"}>
                <StatusExample markdown={props.row.markdown} />
            </Match>
            <Match when={props.row.output === "poll"}>
                <PollExample markdown={props.row.markdown} />
            </Match>
            <Match when={props.row.output === "todo"}>
                <TodoExample markdown={props.row.markdown} />
            </Match>
        </Switch>
    );
}

export function MessageFormattingHelp(): JSX.Element {
    const is_mac = has_mac_keyboard();
    const server_page_url = use_server_page_url();
    return (
        <div class="message-formatting">
            <table class="info-overlay-table">
                <thead>
                    <tr>
                        <th scope="col">{$t({defaultMessage: "You type"})}</th>
                        <th scope="col">{$t({defaultMessage: "You get"})}</th>
                    </tr>
                </thead>
                <tbody>
                    <For each={formatting_rows()}>
                        {(row) => (
                            <tr class="info-overlay-table-row">
                                <td class="info-overlay-table-cell message-formatting-markdown">
                                    <Show when={row.markdown}>
                                        <div dir="auto" class="message-formatting-source">
                                            {row.markdown}
                                        </div>
                                    </Show>
                                    <Show when={row.keys}>
                                        {(keys) => <ShortcutKeys keys={[keys()]} is_mac={is_mac} />}
                                    </Show>
                                </td>
                                <td class="info-overlay-table-cell message-formatting-output">
                                    <Show when={row.description} fallback={<Output row={row} />}>
                                        {row.description}
                                    </Show>
                                    <Show when={row.effect}>
                                        {(effect) => <Effect effect={effect()} />}
                                    </Show>
                                </td>
                            </tr>
                        )}
                    </For>
                    <tr class="info-overlay-table-row">
                        <td colspan="2" class="info-overlay-table-cell message-formatting-note">
                            {$t_jsx(
                                {
                                    defaultMessage:
                                        "You can also make <z-link>tables</z-link> with this <z-link>Markdown-ish table syntax</z-link>.",
                                },
                                {
                                    "z-link": (chunks) => (
                                        <a
                                            href={TABLES_DOCS_URL}
                                            target="_blank"
                                            rel="noopener noreferrer"
                                        >
                                            {chunks}
                                        </a>
                                    ),
                                },
                            )}
                        </td>
                    </tr>
                </tbody>
            </table>
            <a
                class="info-overlay-docs-link"
                href={server_page_url("/help/format-your-message-using-markdown")}
                target="_blank"
                rel="noopener noreferrer"
            >
                {$t({defaultMessage: "Detailed message formatting documentation"})}
            </a>
        </div>
    );
}
