// The organization in the top left corner, which leads to the home
// view: its wide logo if it uploaded one, as zulip/zulip's
// web/src/realm_logo.ts (Apache-2.0) shows it, or else its icon and
// name.

import "./realm_brand.css";

import type {JSX} from "@solidjs/web";
import {Show, createMemo} from "solid-js";
import * as z from "zod/mini";

import {$t} from "../i18n.ts";
import {home_view_label} from "../routing/home_view.ts";
import {read_setting, read_user_setting} from "../settings/settings_data.ts";
import {use_app} from "../state/app_context.ts";
import {EXTRA_LONG_HOVER_DELAY_MS, TooltipHotkeys, create_tooltip} from "../tooltips/tooltip.tsx";

import {is_dark_theme} from "./color_scheme.ts";
import {create_media_query} from "./media_query.ts";
import {RealmIcon} from "./realm_icon.tsx";

export function RealmBrand(): JSX.Element {
    const {state} = use_app();
    const system_is_dark = create_media_query(() => "(prefers-color-scheme: dark)");
    const read_string = (name: string): string | undefined =>
        read_setting(state.settings_data, name, z.string());
    // Undefined without an uploaded logo. The dark theme shows the
    // light theme's logo if it has none of its own.
    const logo_url = createMemo((): string | undefined => {
        const color_scheme = read_user_setting(state.settings_data, "color_scheme", z.number());
        if (
            read_string("realm_night_logo_source") === "U" &&
            is_dark_theme(color_scheme, system_is_dark())
        ) {
            return read_string("realm_night_logo_url");
        }
        return read_string("realm_logo_source") === "U" ? read_string("realm_logo_url") : undefined;
    });
    const tooltip = create_tooltip({placement: "right", delay_ms: EXTRA_LONG_HOVER_DELAY_MS});
    return (
        <>
            <a
                class="realm-brand"
                href="#"
                aria-describedby={tooltip.described_by()}
                {...tooltip.anchor_props}
            >
                <Show
                    when={logo_url()}
                    fallback={
                        <>
                            <RealmIcon
                                class="realm-brand-icon"
                                icon_url={state.realm.realm_icon_url}
                                uploaded={read_string("realm_icon_source") === "U"}
                                realm_name={state.realm.realm_name}
                            />
                            <span dir="auto" class="realm-brand-name">
                                {state.realm.realm_name}
                            </span>
                        </>
                    }
                >
                    {(url) => (
                        <img
                            class="realm-brand-logo"
                            src={url()}
                            alt={$t(
                                {defaultMessage: "Logo for {realm_name}"},
                                {realm_name: state.realm.realm_name},
                            )}
                        />
                    )}
                </Show>
            </a>
            <tooltip.Tooltip>
                {() => (
                    <>
                        {$t(
                            {defaultMessage: "Go to home view ({home_view})"},
                            {home_view: home_view_label(state.user_settings.web_home_view)},
                        )}
                        <TooltipHotkeys
                            keys={
                                state.user_settings.web_escape_navigates_to_home_view
                                    ? ["Esc"]
                                    : ["Ctrl", "["]
                            }
                        />
                    </>
                )}
            </tooltip.Tooltip>
        </>
    );
}
