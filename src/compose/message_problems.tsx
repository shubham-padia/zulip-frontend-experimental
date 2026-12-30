// What keeps part of a message from being sent, under its text: a line for
// each file that did not upload and for text over the limit, with the
// button that puts it right.

import type {JSX} from "@solidjs/web";
import {For, Show, createEffect, createMemo} from "solid-js";

import {Button} from "../controls/button.tsx";
import {IconButton} from "../controls/icon_button.tsx";
import {$t} from "../i18n.ts";
import {CloseIcon} from "../icons.tsx";

import type {UploadFix, UploadProblem} from "./compose_upload.ts";
import type {MessageSplit} from "./create_message_split.ts";
import type {Uploads} from "./create_uploads.tsx";
import "./message_problems.css";

type FileProblem = {label: string; problem: UploadProblem};

function fix_text(fix: UploadFix): string {
    if (fix === "try_again") {
        return $t({defaultMessage: "Try again"});
    }
    return fix === "choose_another"
        ? $t({defaultMessage: "Choose another"})
        : $t({defaultMessage: "Choose files"});
}

// Whatever direction a name is written in, the colon comes after it.
function isolated(name: string): string {
    return `\u{2068}${name}\u{2069}`;
}

export function MessageProblems(props: {
    uploads: Uploads;
    // How many characters are too many, or 0.
    characters_over: number;
    // Makes several messages of one that is too long.
    split?: MessageSplit | undefined;
    // The file whose chip the user pressed.
    picked: string | undefined;
}): JSX.Element {
    let file_input: HTMLInputElement | undefined;
    // The file to replace with what the user chooses.
    let replaced_label = "";

    let list: HTMLUListElement | undefined;
    createEffect(
        () => props.picked,
        () => {
            list?.querySelector(".message-problem-picked")?.scrollIntoView({block: "nearest"});
        },
    );

    const file_problems = createMemo((): FileProblem[] =>
        props.uploads
            .files()
            .flatMap(({label, status}) =>
                status.kind === "failed" ? {label, problem: status.problem} : [],
            ),
    );
    const count = (): number => file_problems().length + (props.characters_over > 0 ? 1 : 0);

    const has_rest = (): boolean => props.split?.has_rest() === true;

    function fix(label: string, how: UploadFix): void {
        if (how === "try_again") {
            props.uploads.try_again(label);
            return;
        }
        if (file_input !== undefined) {
            replaced_label = label;
            file_input.multiple = how === "choose_files";
            file_input.click();
        }
    }

    return (
        <>
            <input
                ref={(element) => {
                    file_input = element;
                }}
                type="file"
                hidden
                class="message-problem-file-input"
                onChange={(event) => {
                    const files = [...(event.currentTarget.files ?? [])];
                    event.currentTarget.value = "";
                    props.uploads.replace_file(replaced_label, files);
                }}
            />
            <Show when={count() > 0 || props.uploads.errors().length > 0 || has_rest()}>
                <ul
                    ref={(element) => {
                        list = element;
                    }}
                    class="message-problems"
                >
                    <For each={props.uploads.errors()}>
                        {(error) => (
                            <li class="message-problem" role="alert">
                                <IconButton
                                    class="message-problem-dismiss"
                                    label={$t({defaultMessage: "Dismiss"})}
                                    icon={CloseIcon}
                                    size="small"
                                    onClick={() => {
                                        props.uploads.dismiss_error(error.id);
                                    }}
                                />
                                <span class="message-problem-reason">
                                    <bdi>{error.message}</bdi>
                                </span>
                            </li>
                        )}
                    </For>
                    {/* First, as nothing can be sent before. */}
                    <Show when={props.characters_over > 0}>
                        <li class="message-problem">
                            <Show when={count() > 1}>
                                <span class="message-problem-name">
                                    {$t(
                                        {defaultMessage: "{name}:"},
                                        {name: $t({defaultMessage: "Message"})},
                                    )}
                                </span>
                            </Show>
                            <span class="message-problem-reason">
                                <bdi>
                                    {$t(
                                        {
                                            defaultMessage:
                                                "{count, plural, one {# character too many} other {# characters too many}}",
                                        },
                                        {count: props.characters_over},
                                    )}
                                </bdi>
                            </span>
                            <Show when={props.split}>
                                {(split) => (
                                    <Button
                                        variant="plain"
                                        size="small"
                                        class="message-problem-fix"
                                        onClick={() => {
                                            split().split();
                                        }}
                                    >
                                        {$t(
                                            {
                                                defaultMessage:
                                                    "{count, plural, one {Split into # message} other {Split into # messages}}",
                                            },
                                            {count: split().count()},
                                        )}
                                    </Button>
                                )}
                            </Show>
                        </li>
                    </Show>
                    <For each={file_problems()} keyed={({label}) => label}>
                        {(file) => (
                            <li
                                class={[
                                    "message-problem",
                                    {"message-problem-picked": props.picked === file().label},
                                ]}
                                role="alert"
                            >
                                {/* A single problem needs no name, except for
                                    someone who can't see its chip. */}
                                <span
                                    class={[
                                        "message-problem-name",
                                        {"visually-hidden": count() === 1},
                                    ]}
                                >
                                    {$t(
                                        {defaultMessage: "{name}:"},
                                        {name: isolated(file().label)},
                                    )}
                                </span>
                                <span class="message-problem-reason">
                                    <bdi>{file().problem.reason}</bdi>
                                </span>
                                <Show when={file().problem.fix}>
                                    {(how) => (
                                        <Button
                                            variant="plain"
                                            size="small"
                                            class="message-problem-fix"
                                            onClick={() => {
                                                fix(file().label, how());
                                            }}
                                        >
                                            {fix_text(how())}
                                        </Button>
                                    )}
                                </Show>
                            </li>
                        )}
                    </For>
                    <Show when={has_rest() && props.characters_over === 0}>
                        <li class="message-problem" role="status">
                            <span class="message-problem-notice">
                                {$t({
                                    defaultMessage: "The rest opens once this message is sent",
                                })}
                            </span>
                            <Button
                                variant="plain"
                                size="small"
                                class="message-problem-fix"
                                onClick={() => {
                                    props.split?.put_back();
                                }}
                            >
                                {$t({defaultMessage: "Put it back"})}
                            </Button>
                        </li>
                    </Show>
                </ul>
            </Show>
        </>
    );
}
