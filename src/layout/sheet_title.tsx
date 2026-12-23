// The row at the top of the sheet: the name of the view, or of the
// conversation with its actions.

import type {JSX} from "@solidjs/web";

// The titles' own styles come first, since the row restyles them.
import "../message_feed/recipient_header.css";
import "../message_feed/conversation_people.css";
import "./narrow_title.css";
import "./sheet_title.css";

export function SheetTitle(props: {children: JSX.Element}): JSX.Element {
    return <div class="sheet-title">{props.children}</div>;
}
