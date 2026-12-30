// The compose box's + button, with a menu of what it can add to the
// message, as tiles. The popovers and dialogs that they open outlive the menu.

import "../popovers/popover.css";
import "./compose_add_menu.css";

import type {JSX} from "@solidjs/web";
import {Portal} from "@solidjs/web";
import {For, Show, createMemo, createSignal, createUniqueId, untrack} from "solid-js";

import {hotkey_priority, use_hotkeys} from "../hotkeys/hotkey_dispatcher.ts";
import {$t, $t_short} from "../i18n.ts";
import {PlusIcon} from "../icons.tsx";
import {Popover} from "../popovers/popover.tsx";

import type {ComposeTool} from "./compose_tool.ts";

// The columns of .compose-tiles.
const TILES_IN_A_ROW = 4;

function ComposeTile(props: {
    tool: ComposeTool;
    in_first_row: boolean;
    on_use: () => void;
    // Tells why the tool can't be used now, where there is no tooltip,
    // as on a phone.
    on_disabled: () => void;
}): JSX.Element {
    const tool = untrack(() => props.tool);
    const note_id = createUniqueId();
    const is_disabled = (): boolean => tool.is_disabled?.() === true;
    return (
        <>
            <button
                type="button"
                class={["popover-menu-choice compose-tile", tool.class]}
                role="menuitem"
                aria-label={$t(tool.label)}
                aria-describedby={tool.note === undefined ? undefined : note_id}
                // Not the disabled attribute, so that the arrow keys
                // keep to the rows, and its note says why.
                aria-disabled={is_disabled() ? "true" : undefined}
                data-tooltip={$t(tool.label)}
                data-tooltip-note={tool.note?.()}
                data-tooltip-hotkey={tool.shortcut?.hint}
                // Over no other tile.
                data-tooltip-placement={props.in_first_row ? "top" : undefined}
                data-keep-open={is_disabled() ? "" : undefined}
                onClick={() => {
                    if (is_disabled()) {
                        props.on_disabled();
                    } else {
                        props.on_use();
                    }
                }}
            >
                <span class="compose-tile-sign">
                    <tool.icon class="compose-tile-icon" />
                </span>
                <span dir="auto" class="compose-tile-word">
                    {$t_short(tool.word, tool.label)}
                </span>
            </button>
            <Show when={tool.note?.()}>
                {(note) => (
                    <span id={note_id} hidden>
                        {note()}
                    </span>
                )}
            </Show>
        </>
    );
}

function ComposeTiles(props: {tools: ComposeTool[]; anchor: HTMLElement}): JSX.Element {
    const offered = createMemo(() => props.tools.filter((tool) => tool.is_offered?.() ?? true));
    const [refused, set_refused] = createSignal<ComposeTool | undefined>(undefined);
    return (
        <>
            <div class="compose-tiles">
                <For each={offered()}>
                    {(tool, index) => (
                        <ComposeTile
                            tool={tool}
                            in_first_row={index() < TILES_IN_A_ROW}
                            on_use={() => {
                                tool.use(props.anchor, {by_keyboard: false});
                            }}
                            on_disabled={() => {
                                set_refused(tool);
                            }}
                        />
                    )}
                </For>
            </div>
            <p class="compose-tiles-note" role="status">
                {refused()?.note?.()}
            </p>
        </>
    );
}

export function ComposeAddMenu(props: {tools: ComposeTool[]; disabled: boolean}): JSX.Element {
    const [anchor, set_anchor] = createSignal<HTMLButtonElement | undefined>(undefined);
    let button: HTMLButtonElement | undefined;

    // As the web app, only from the message field of this form.
    function use_from_message(tool: ComposeTool): boolean {
        const form = button?.closest("form");
        if (
            props.disabled ||
            button === undefined ||
            form === null ||
            form === undefined ||
            !(document.activeElement instanceof HTMLTextAreaElement) ||
            !form.contains(document.activeElement)
        ) {
            return false;
        }
        tool.use(button, {by_keyboard: true});
        return true;
    }

    const tools = untrack(() => props.tools);
    for (const tool of tools) {
        if (tool.shortcut !== undefined) {
            use_hotkeys({
                keys: tool.shortcut.keys,
                priority: hotkey_priority.compose,
                while_typing: true,
                run: () => use_from_message(tool),
            });
        }
    }

    return (
        <>
            <button
                ref={(element) => {
                    button = element;
                }}
                type="button"
                class="compose-toolbar-button compose-add-button"
                aria-label={$t({defaultMessage: "Add to message"})}
                data-tooltip={$t({defaultMessage: "Add to message"})}
                aria-haspopup="menu"
                aria-expanded={anchor() === undefined ? "false" : "true"}
                disabled={props.disabled}
                onClick={() => {
                    for (const tool of tools) {
                        tool.close?.();
                    }
                    set_anchor(anchor() === undefined ? button : undefined);
                }}
            >
                <PlusIcon class="compose-toolbar-icon" />
            </button>
            <Show when={anchor()}>
                {(current) => (
                    // Out of the toolbar's own buttons and styles.
                    <Portal>
                        <Popover
                            anchor={current()}
                            placement="bottom-start"
                            label={$t({defaultMessage: "Add to message"})}
                            role="menu"
                            class="compose-add-menu"
                            columns={TILES_IN_A_ROW}
                            on_close={() => {
                                set_anchor(undefined);
                            }}
                        >
                            <ComposeTiles tools={tools} anchor={current()} />
                        </Popover>
                    </Portal>
                )}
            </Show>
            <For each={tools}>{(tool) => tool.view?.()}</For>
        </>
    );
}
