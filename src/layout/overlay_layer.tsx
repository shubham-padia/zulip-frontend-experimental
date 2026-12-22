// The overlays, dialogs and popovers that open over the app. They are
// a large part of the app's code, and none shows at first, so the app
// loads this module after its first screen.

import type {JSX} from "@solidjs/web";
import {Show} from "solid-js";

import {ChannelsOverlay} from "../channels/channels_overlay.tsx";
import {ConvertDemoOrganizationDialog} from "../demo_organizations/convert_demo_organization_dialog.tsx";
import {GroupsOverlay} from "../groups/groups_overlay.tsx";
import {InfoOverlayDialog} from "../help/info_overlay.tsx";
import {info_overlay} from "../help/info_overlay_state.ts";
import {InviteDialog} from "../invite/invite_dialog.tsx";
import {LoginPromptDialog} from "../login/login_prompt_dialog.tsx";
import {MessageEditHistory} from "../message_edit_history/message_edit_history.tsx";
import {OnboardingDialogs} from "../onboarding/onboarding_dialogs.tsx";
import {TryZulipDialog} from "../onboarding/try_zulip_dialog.tsx";
import {PopoverLayer} from "../popovers/popover_layer.tsx";
import {SettingsOverlay} from "../settings/settings_overlay.tsx";
import type {SettingsRouteState} from "../settings/settings_route.ts";
import {use_app} from "../state/app_context.ts";
import {UserProfileOverlay} from "../user_profile/user_profile.tsx";
import type {ViewKind} from "../views/view_title.tsx";

import {SelectLanguageDialog} from "./select_language_dialog.tsx";

export function OverlayLayer(props: {
    settings: SettingsRouteState;
    view: ViewKind | undefined;
}): JSX.Element {
    const {state} = use_app();
    return (
        <>
            <ChannelsOverlay />
            <MessageEditHistory />
            <UserProfileOverlay />
            <GroupsOverlay />
            <InviteDialog />
            <ConvertDemoOrganizationDialog />
            <PopoverLayer />
            <LoginPromptDialog />
            <SelectLanguageDialog />
            <OnboardingDialogs view={props.view} />
            <TryZulipDialog />
            <InfoOverlayDialog overlay={info_overlay(state)} />
            <Show when={props.settings.route()}>
                {(settings_route) => (
                    <SettingsOverlay
                        route={settings_route()}
                        section_hash={props.settings.section_hash}
                        tab_hash={props.settings.tab_hash}
                        shows_minor_sections={props.settings.shows_minor_sections()}
                        on_show_minor_sections={props.settings.set_shows_minor_sections}
                        on_close={props.settings.close}
                    />
                )}
            </Show>
        </>
    );
}
