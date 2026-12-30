// What stands in place of a view that cannot show what the user came
// for, such as behind a link that leads nowhere: an icon, what
// happened, and the way on, in the middle of the free space. A view
// that merely has nothing to list is an EmptyState.

import type {JSX} from "@solidjs/web";
import {omit} from "solid-js";

import type {IconComponent} from "../icons.tsx";

import {CenteredPage} from "./centered_page.tsx";
import {EmptyStateIcon} from "./empty_state.tsx";

export function ErrorPage(
    props: {icon: IconComponent} & Omit<Parameters<typeof CenteredPage>[0], "picture">,
): JSX.Element {
    return (
        <CenteredPage
            {...omit(props, "icon")}
            picture={<EmptyStateIcon icon={<props.icon class="app-icon" />} quiet />}
        />
    );
}
