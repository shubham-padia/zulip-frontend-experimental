import type {JSX} from "@solidjs/web";

// The <z-highlight> parts of the text of the introductions.
export function highlight(chunks: JSX.Element[]): JSX.Element {
    return <b>{chunks}</b>;
}
