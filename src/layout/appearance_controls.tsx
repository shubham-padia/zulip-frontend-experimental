// How the app looks: three ready-made looks, the theme, and the font
// size and line spacing on their own under "Fine-tune". They are what
// zulip/zulip's navbar_personal_menu_popover.hbs sets (Apache-2.0), in
// the personal menu, in a spectator's main menu, and on the page of a
// phone's You tab. They load apart from those, with the settings they
// share code with.

import "../controls/segmented_control.css";
import "./appearance_controls.css";

import type {JSX} from "@solidjs/web";
import {For, Show, createSignal, createUniqueId, flush, onCleanup, untrack} from "solid-js";
import * as z from "zod/mini";

import {hotkey_feedback} from "../hotkeys/hotkey_feedback.ts";
import {$t} from "../i18n.ts";
import {CheckIcon} from "../icons.tsx";
import {InfoDensityButton} from "../settings/controls/info_density_control.tsx";
import type {SettingsBinding} from "../settings/controls/settings_binding.tsx";
import {create_user_binding} from "../settings/controls/settings_binding.tsx";
import {theme_options} from "../settings/controls/theme_options.ts";
import type {InformationDensitySetting} from "../settings/user_settings_fields.ts";
import {color_scheme_codes, information_density_values} from "../settings/user_settings_fields.ts";
import {use_app} from "../state/app_context.ts";

import type {AppearanceLook} from "./appearance_looks.ts";
import {appearance_looks, current_look} from "./appearance_looks.ts";

// One of a few choices: an item in a menu, whose arrow keys move to
// it, and a radio button on a page.
function Choice(props: {
    in_menu: boolean;
    class: string;
    // The name of the group on a page.
    group: string;
    label?: string;
    tooltip?: string | undefined;
    checked: boolean;
    on_choose: () => void;
    children: JSX.Element;
}): JSX.Element {
    return (
        <Show
            when={props.in_menu}
            fallback={
                <label class={props.class} data-tooltip={props.tooltip}>
                    <input
                        type="radio"
                        class="visually-hidden"
                        name={props.group}
                        aria-label={props.label}
                        checked={props.checked}
                        onChange={() => {
                            props.on_choose();
                        }}
                    />
                    {props.children}
                </label>
            }
        >
            <button
                type="button"
                class={["navbar-menu-control", props.class]}
                role="menuitemradio"
                tabindex={-1}
                aria-checked={props.checked ? "true" : "false"}
                aria-label={props.label}
                data-tooltip={props.tooltip}
                onClick={() => {
                    props.on_choose();
                }}
            >
                {props.children}
            </button>
        </Show>
    );
}

// How many messages the picture of a look has.
const PICTURE_MESSAGES: Record<AppearanceLook["id"], number> = {
    compact: 5,
    balanced: 3,
    relaxed: 2,
};

function LookPicture(props: {look: AppearanceLook}): JSX.Element {
    return (
        <span
            class={["appearance-look-picture", `appearance-look-picture-${props.look.id}`]}
            aria-hidden="true"
        >
            <For each={Array.from({length: PICTURE_MESSAGES[props.look.id]})}>
                {() => <span class="appearance-look-message" />}
            </For>
        </span>
    );
}

// How long after the last press the controls take their new size.
const LAYOUT_HOLD_MS = 800;
// What the app's sizes are multiples of.
const TEXT_SIZE_VARIABLES = ["--base-font-size-px", "--scaled-px"];

function DensityStepper(props: {
    in_menu: boolean;
    binding: SettingsBinding;
    setting: InformationDensitySetting;
    label: string;
    on_press: () => void;
}): JSX.Element {
    return (
        <div
            class="appearance-density"
            role="group"
            aria-label={props.label}
            onClick={() => {
                props.on_press();
            }}
        >
            <span class="appearance-density-label" aria-hidden="true">
                {props.label}
            </span>
            <span class="appearance-density-buttons" role="none">
                <For each={["decrease", "default", "increase"] as const}>
                    {(action) => (
                        <InfoDensityButton
                            binding={props.binding}
                            setting={props.setting}
                            action={action}
                            class={[
                                "appearance-density-button",
                                {"navbar-menu-control": props.in_menu},
                            ]}
                            is_menu_item={props.in_menu}
                            shows_value={action === "default"}
                        />
                    )}
                </For>
            </span>
        </div>
    );
}

export function AppearanceControls(props: {in_menu: boolean}): JSX.Element {
    const {state} = use_app();
    const binding = create_user_binding((text) => {
        hotkey_feedback(state).show({kind: "failed", text});
    });
    const id = createUniqueId();
    const color_scheme = (): number =>
        binding.value("color_scheme", z.number(), color_scheme_codes.automatic);
    const density = (setting: InformationDensitySetting): number =>
        binding.value(setting, z.number(), information_density_values[setting].default);
    const look = (): AppearanceLook | undefined =>
        current_look({
            web_font_size_px: density("web_font_size_px"),
            web_line_height_percent: density("web_line_height_percent"),
        });
    // The exact values show from the start when they are not those of a
    // look. They stay when a step makes them so: the button that the
    // user is pressing must not go away.
    const [is_fine_tuning, set_fine_tuning] = createSignal(untrack(look) === undefined);
    let controls: HTMLDivElement | undefined;

    // With the text, the menu or page around these controls grows and
    // shrinks. It waits until the user pauses, so that the button that
    // they press again and again stays where it is.
    let release_layout: (() => void) | undefined;
    function hold_layout(): void {
        const surroundings = controls?.closest<HTMLElement>(".navbar-menu, .phone-you");
        if (surroundings === null || surroundings === undefined) {
            return;
        }
        const styles = getComputedStyle(surroundings);
        const held = TEXT_SIZE_VARIABLES.map(
            (name) => [name, styles.getPropertyValue(name)] as const,
        );
        release_layout?.();
        for (const [name, value] of held) {
            surroundings.style.setProperty(name, value);
        }
        const timer = setTimeout(() => {
            release_layout?.();
        }, LAYOUT_HOLD_MS);
        release_layout = () => {
            clearTimeout(timer);
            for (const name of TEXT_SIZE_VARIABLES) {
                surroundings.style.removeProperty(name);
            }
        };
    }
    onCleanup(() => {
        release_layout?.();
    });

    return (
        <div
            ref={(element) => {
                controls = element;
            }}
            class="appearance-controls"
            role={props.in_menu ? "none" : undefined}
        >
            <div
                class="appearance-looks"
                role={props.in_menu ? "group" : "radiogroup"}
                aria-label={$t({defaultMessage: "Font size and line spacing"})}
            >
                <For each={appearance_looks()}>
                    {(option) => (
                        <Choice
                            in_menu={props.in_menu}
                            class="appearance-look"
                            group={`${id}-look`}
                            checked={option.id === look()?.id}
                            on_choose={() => {
                                void binding.set_several(option.settings);
                            }}
                        >
                            <LookPicture look={option} />
                            <span class="appearance-look-text">
                                <span class="appearance-look-label">{option.label}</span>
                                <span class="appearance-look-note">{option.note}</span>
                            </span>
                            <CheckIcon class="appearance-look-check" />
                        </Choice>
                    )}
                </For>
            </div>
            <div class="appearance-footer" role={props.in_menu ? "none" : undefined}>
                <button
                    type="button"
                    class={["appearance-fine-tune", {"navbar-menu-control": props.in_menu}]}
                    {...(props.in_menu && {role: "menuitem", tabindex: -1})}
                    aria-expanded={is_fine_tuning() ? "true" : "false"}
                    onClick={() => {
                        set_fine_tuning(!is_fine_tuning());
                        flush();
                        // In a low window, the menu would hide them.
                        controls?.lastElementChild?.scrollIntoView?.({block: "nearest"});
                    }}
                >
                    {$t({defaultMessage: "Fine-tune"})}
                </button>
                <div
                    class="appearance-themes segmented-control"
                    role={props.in_menu ? "group" : "radiogroup"}
                    aria-label={$t({defaultMessage: "App theme"})}
                >
                    <For each={theme_options()}>
                        {(option) => (
                            <Choice
                                in_menu={props.in_menu}
                                class="segmented-control-choice"
                                group={`${id}-theme`}
                                label={option.label}
                                tooltip={option.note}
                                checked={option.code === color_scheme()}
                                on_choose={() => {
                                    void binding.set("color_scheme", option.code);
                                }}
                            >
                                {option.short_label}
                            </Choice>
                        )}
                    </For>
                </div>
            </div>
            <Show when={is_fine_tuning()}>
                <DensityStepper
                    in_menu={props.in_menu}
                    binding={binding}
                    setting="web_font_size_px"
                    label={$t({defaultMessage: "Font size"})}
                    on_press={hold_layout}
                />
                <DensityStepper
                    in_menu={props.in_menu}
                    binding={binding}
                    setting="web_line_height_percent"
                    label={$t({defaultMessage: "Line spacing"})}
                    on_press={hold_layout}
                />
            </Show>
        </div>
    );
}
