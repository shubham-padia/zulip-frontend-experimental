import type {JSX} from "@solidjs/web";

import type {Narrow} from "../narrow_url.ts";

export function MessageFeed(props: {narrow: Narrow}): JSX.Element {
    return <div data-narrow-kind={props.narrow.kind} />;
}
