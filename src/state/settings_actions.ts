// Changes the settings that the user changes outside of the settings
// page.

import {update_settings} from "../api/settings.ts";
import {save_spectator_setting} from "../storage/spectator_settings_storage.ts";

import type {ActionContext} from "./action_types.ts";
import type {Echo} from "./echo_changes.ts";
import {user_list_style_codes, web_home_view_code} from "./initial_state.ts";
import {apply_spectator_setting} from "./spectator_settings.ts";
import type {AppActions, SettingsChange} from "./types.ts";
import {
    channel_default_view_code,
    stream_unreads_count_display_policy_code,
} from "./user_settings.ts";

// The server takes some settings as codes.
function settings_params(
    {
        user_list_style,
        web_home_view,
        web_stream_unreads_count_display_policy,
        web_channel_default_view,
        ...others
    }: SettingsChange,
    feature_level: number,
): Parameters<typeof update_settings>[1] {
    return {
        ...others,
        ...(user_list_style !== undefined && {
            user_list_style: user_list_style_codes[user_list_style],
        }),
        ...(web_stream_unreads_count_display_policy !== undefined && {
            web_stream_unreads_count_display_policy: stream_unreads_count_display_policy_code(
                web_stream_unreads_count_display_policy,
            ),
        }),
        ...(web_channel_default_view !== undefined && {
            web_channel_default_view: channel_default_view_code(web_channel_default_view),
        }),
        ...(web_home_view !== undefined && {
            web_home_view: web_home_view_code(web_home_view, feature_level),
        }),
    };
}

export function create_settings_actions(
    context: ActionContext,
    {with_echo}: Echo,
): Pick<AppActions, "change_settings" | "set_spectator_setting"> {
    const {account, state, update, signal} = context;

    // Settles once the settings changed so far are saved or refused.
    let settings_requests: Promise<unknown> = Promise.resolve();

    return {
        // The changes show at once, so the user can change a setting
        // again before it is saved. The requests go out one after
        // another, as the server would otherwise keep whichever it
        // handles last.
        async change_settings(settings) {
            const previous = Object.fromEntries(
                Object.entries(state.user_settings).filter(([name]) =>
                    Object.hasOwn(settings, name),
                ),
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
                        await update_settings(
                            account,
                            settings_params(settings, state.realm.zulip_feature_level),
                            signal,
                        );
                    })();
                    settings_requests = request;
                    await request;
                },
            );
        },

        set_spectator_setting(name, value) {
            save_spectator_setting(name, value);
            update((draft) => {
                apply_spectator_setting(draft, name, value);
            });
        },
    };
}
