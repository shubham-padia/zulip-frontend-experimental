// Rows that need no column headers, for lists of people and of rules in
// the settings: a picture or a sign, a name, and a line below it that
// says the rest. Give their SettingsTable `rich_rows`.

import "./settings_table.css";
import "./rich_rows.css";

import type {JSX} from "@solidjs/web";
import {Show, createSignal, createUniqueId} from "solid-js";

import {IconButton} from "../controls/icon_button.tsx";
import {PresenceDot} from "../controls/presence_dot.tsx";
import {$t} from "../i18n.ts";
import type {IconComponent} from "../icons.tsx";
import {MoreVerticalIcon} from "../icons.tsx";
import {Popover} from "../popovers/popover.tsx";
import type {PresenceStatus} from "../state/presence.ts";
import {UserPicture} from "../user_picture/user_picture.tsx";

// The first cell of a row.
export function RichRowCell(props: {
    // Before both lines, such as a RichRowPicture or a RichRowSign.
    sign: JSX.Element;
    name: JSX.Element;
    name_id?: string | undefined;
    detail?: JSX.Element;
    class?: string;
}): JSX.Element {
    return (
        <td class={["settings-table-cell rich-row-cell", props.class]}>
            <div class="rich-row-content">
                {props.sign}
                <div class="rich-row-text">
                    <div class="rich-row-name" id={props.name_id}>
                        {props.name}
                    </div>
                    <Show when={props.detail}>
                        {(detail) => <div class="rich-row-detail">{detail()}</div>}
                    </Show>
                </div>
            </div>
        </td>
    );
}

// The picture of a person, whose name beside it opens their card.
export function RichRowPicture(props: {
    user_id: number;
    presence?: PresenceStatus | undefined;
}): JSX.Element {
    return (
        <span class={["rich-row-picture", {"presence-holder": props.presence !== undefined}]}>
            <UserPicture class="rich-row-picture-image" user_id={props.user_id} loading="lazy" />
            <Show when={props.presence}>{(presence) => <PresenceDot status={presence()} />}</Show>
        </span>
    );
}

// An icon on a tile, for what has no picture.
export function RichRowSign(props: {icon: IconComponent}): JSX.Element {
    return <span class="rich-row-sign">{props.icon({class: "rich-row-sign-icon"})}</span>;
}

// The button at the end of a row with a menu of what can be done there.
export function RowMenuButton(props: {
    // The id of the row's name, which screen readers say after the
    // button's.
    subject_id?: string | undefined;
    menu_label: string;
    class?: string;
    children: JSX.Element;
}): JSX.Element {
    const id = createUniqueId();
    const [anchor, set_anchor] = createSignal<HTMLElement | undefined>(undefined);
    return (
        <>
            <IconButton
                id={id}
                class={["settings-icon-button row-menu-button", props.class]}
                label={$t({defaultMessage: "Actions"})}
                icon={MoreVerticalIcon}
                tone="muted"
                aria-haspopup="menu"
                aria-expanded={anchor() === undefined ? "false" : "true"}
                aria-labelledby={
                    props.subject_id === undefined ? undefined : `${id} ${props.subject_id}`
                }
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
                        label={props.menu_label}
                        role="menu"
                        class="row-menu"
                        on_close={() => {
                            set_anchor(undefined);
                        }}
                    >
                        {props.children}
                    </Popover>
                )}
            </Show>
        </>
    );
}
