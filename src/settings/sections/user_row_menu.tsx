// The menu at the end of a row in the lists of users, with what an
// administrator can do with the account there.

import type {JSX} from "@solidjs/web";
import {Show, createSignal} from "solid-js";

import {IconButton} from "../../controls/icon_button.tsx";
import {$t} from "../../i18n.ts";
import {MoreVerticalIcon, UserCogIcon, UserPlusIcon, UserXIcon} from "../../icons.tsx";
import {Popover, PopoverMenuItem} from "../../popovers/popover.tsx";
import {use_app} from "../../state/app_context.ts";
import type {User} from "../../state/types.ts";
import {open_user_profile} from "../../user_profile/user_profile_request.ts";

export function UserRowMenu(props: {
    user: User;
    // An owner whom the current user may not deactivate.
    cannot_deactivate: boolean;
    on_deactivate: () => void;
    on_reactivate: () => void;
}): JSX.Element {
    const {state} = use_app();
    const [anchor, set_anchor] = createSignal<HTMLElement | undefined>(undefined);
    return (
        <>
            <IconButton
                class="settings-icon-button user-row-menu-button"
                label={$t({defaultMessage: "Actions"})}
                icon={MoreVerticalIcon}
                tone="muted"
                aria-haspopup="menu"
                aria-expanded={anchor() === undefined ? "false" : "true"}
                onClick={(event) => {
                    const button = event.currentTarget;
                    set_anchor((current) => (current === undefined ? button : undefined));
                }}
            />
            <Show when={anchor()}>
                {(button) => (
                    <Popover
                        anchor={button()}
                        placement="bottom-end"
                        label={$t({defaultMessage: "User actions"})}
                        role="menu"
                        class="user-row-menu"
                        on_close={() => {
                            set_anchor(undefined);
                        }}
                    >
                        <PopoverMenuItem
                            icon={<UserCogIcon class="popover-menu-item-icon" />}
                            label={$t({defaultMessage: "Manage user"})}
                            on_click={() => {
                                if (props.user.user_id === state.current_user_id) {
                                    window.location.hash = "#settings/profile";
                                    return;
                                }
                                open_user_profile(props.user.user_id, "manage");
                            }}
                        />
                        <Show
                            when={props.user.is_active}
                            fallback={
                                <PopoverMenuItem
                                    icon={<UserPlusIcon class="popover-menu-item-icon" />}
                                    label={$t({defaultMessage: "Reactivate user"})}
                                    on_click={props.on_reactivate}
                                />
                            }
                        >
                            <PopoverMenuItem
                                icon={<UserXIcon class="popover-menu-item-icon" />}
                                label={$t({defaultMessage: "Deactivate user"})}
                                danger
                                disabled_reason={
                                    props.cannot_deactivate
                                        ? $t({defaultMessage: "This user cannot be deactivated."})
                                        : undefined
                                }
                                on_click={props.on_deactivate}
                            />
                        </Show>
                    </Popover>
                )}
            </Show>
        </>
    );
}
