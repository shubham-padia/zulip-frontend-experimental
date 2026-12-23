// The compose box's + button, with a menu of what it can add to the
// message. The popovers and dialogs that they open outlive the menu.

import "./compose_add_menu.css";

import type {JSX} from "@solidjs/web";
import {Portal} from "@solidjs/web";
import {For, Show, createSignal, untrack} from "solid-js";

import {hotkey_priority, use_hotkeys} from "../hotkeys/hotkey_dispatcher.ts";
import {$t} from "../i18n.ts";
import {PlusIcon} from "../icons.tsx";
import {Popover, PopoverMenuItem} from "../popovers/popover.tsx";

import type {ComposeTool} from "./compose_tool.ts";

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
                    // Out of the toolbar, whose arrow keys move
                    // between its buttons.
                    <Portal>
                        <Popover
                            anchor={current()}
                            placement="bottom-start"
                            label={$t({defaultMessage: "Add to message"})}
                            role="menu"
                            class="compose-add-menu"
                            on_close={() => {
                                set_anchor(undefined);
                            }}
                        >
                            <For each={tools}>
                                {(tool) => (
                                    <Show when={tool.is_offered?.() ?? true}>
                                        <PopoverMenuItem
                                            class={tool.class}
                                            icon={tool.icon({class: "popover-menu-item-icon"})}
                                            label={tool.label()}
                                            tooltip={tool.note?.()}
                                            hotkey={tool.shortcut?.hint}
                                            disabled_reason={
                                                tool.is_disabled?.() === true
                                                    ? tool.note?.()
                                                    : undefined
                                            }
                                            on_click={() => {
                                                tool.use(current(), {by_keyboard: false});
                                            }}
                                        />
                                    </Show>
                                )}
                            </For>
                        </Popover>
                    </Portal>
                )}
            </Show>
            <For each={tools}>{(tool) => tool.view?.()}</For>
        </>
    );
}
