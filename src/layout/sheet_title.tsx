// The row at the top of the sheet: the name of the view, or of the
// conversation with its actions.

import type {JSX} from "@solidjs/web";

import "./sheet_title.css";

export function SheetTitle(props: {children: JSX.Element}): JSX.Element {
    return <div class="sheet-title">{props.children}</div>;
}
