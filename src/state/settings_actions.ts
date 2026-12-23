// Changes the settings that the user changes outside of the settings
// page.

import {update_settings} from "../api/settings.ts";
import {save_spectator_setting} from "../storage/spectator_settings_storage.ts";

import type {ActionContext} from "./action_types.ts";
import type {Echo} from "./echo_changes.ts";
import {user_list_style_codes, web_home_view_code} from "./initial_state.ts";
import {apply_spectator_setting} from "./spectator_settings.ts";
import type {AppActions, UserSettings} from "./types.ts";
import {
    channel_default_view_code,
    stream_unreads_count_display_policy_code,
} from "./user_settings.ts";

export function create_settings_actions(
    context: ActionContext,
    {with_echo}: Echo,
): Pick<
    AppActions,
    | "set_enter_sends"
    | "set_presence_enabled"
    | "set_user_list_style"
    | "update_view_settings"
    | "set_spectator_setting"
> {
    const {account, state, update, signal} = context;

    // Settles once the settings changed so far are saved or refused.
    let settings_requests: Promise<unknown> = Promise.resolve();

    // Changes settings of the user. The server takes some as codes.
    // The changes show at once, so the user can change a setting again
    // before it is saved. The requests go out one after another, as the
    // server would otherwise keep whichever it handles last.
    async function echo_settings(
        settings: Partial<UserSettings>,
        params: Parameters<typeof update_settings>[1],
    ): Promise<void> {
        const previous = Object.fromEntries(
            Object.entries(state.user_settings).filter(([name]) => Object.hasOwn(settings, name)),
        );
        await with_echo(
            (draft) => {
                Object.assign(draft.user_settings, settings);
            },
            (draft) => {
                Object.assign(
                    draft.user_settings,
                    // Not what the user has changed again since.
                    Object.fromEntries(
                        Object.entries(previous).filter(
                            ([name]) =>
                                Reflect.get(draft.user_settings, name) ===
                                Reflect.get(settings, name),
                        ),
                    ),
                );
            },
            async () => {
                const request = (async () => {
                    await Promise.allSettled([settings_requests]);
                    signal.throwIfAborted();
                    await update_settings(account, params, signal);
                })();
                settings_requests = request;
                await request;
            },
        );
    }

    return {
        // As Zulip's compose_send_menu_popover, the setting changes
        // before the server's user_settings event confirms it. A
        // failed request puts it back.
        async set_enter_sends(enter_sends) {
            await echo_settings({enter_sends}, {enter_sends});
        },

        // As Zulip's personal menu turns invisible mode on and off.
        // Like enter_sends, the setting changes at once.
        async set_presence_enabled(presence_enabled) {
            await echo_settings({presence_enabled}, {presence_enabled});
        },

        // As Zulip's buddy list menu. Like enter_sends, the setting
        // changes at once.
        async set_user_list_style(user_list_style) {
            await echo_settings(
                {user_list_style},
                {
                    user_list_style: user_list_style_codes[user_list_style],
                },
            );
        },

        // As the web app's left sidebar menus. Like enter_sends, the
        // settings change at once.
        async update_view_settings(settings) {
            const {
                web_home_view,
                web_stream_unreads_count_display_policy,
                web_channel_default_view,
                ...others
            } = settings;
            await echo_settings(settings, {
                ...others,
                ...(web_stream_unreads_count_display_policy !== undefined && {
                    web_stream_unreads_count_display_policy:
                        stream_unreads_count_display_policy_code(
                            web_stream_unreads_count_display_policy,
                        ),
                }),
                ...(web_channel_default_view !== undefined && {
                    web_channel_default_view: channel_default_view_code(web_channel_default_view),
                }),
                ...(web_home_view !== undefined && {
                    web_home_view: web_home_view_code(
                        web_home_view,
                        state.realm.zulip_feature_level,
                    ),
                }),
            });
        },
        set_spectator_setting(name, value) {
            save_spectator_setting(name, value);
            update((draft) => {
                apply_spectator_setting(draft, name, value);
            });
        },
    };
}
