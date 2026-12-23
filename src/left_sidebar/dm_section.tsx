import type {JSX} from "@solidjs/web";

import {$t} from "../i18n.ts";
import type {Narrow} from "../narrow_url.ts";
import {use_app} from "../state/app_context.ts";
import {shared_unread_counts} from "../state/unread_counts.ts";

import {DmSectionActions} from "./dm_section_actions.tsx";
import "./left_sidebar.css";
import {SidebarSection} from "./sidebar_section.tsx";

// The heading of the direct messages, with the rows given below it.
export function DmSection(props: {
    narrow: Narrow | undefined;
    collapsed: boolean;
    on_toggle: () => void;
    children?: JSX.Element;
    pinned_rows?: JSX.Element;
}): JSX.Element {
    const {state} = use_app();
    const {counts} = shared_unread_counts(state);
    return (
        <SidebarSection
            title={$t({defaultMessage: "Direct messages"})}
            kind="direct_messages"
            class="dm-section"
            action={<DmSectionActions narrow={props.narrow} />}
            count={{
                count: counts().direct_messages,
                is_masked: false,
                is_muted: false,
                mention: "none",
            }}
            collapsed={props.collapsed}
            on_toggle={props.on_toggle}
            pinned_rows={props.pinned_rows}
        >
            {props.children}
        </SidebarSection>
    );
}
