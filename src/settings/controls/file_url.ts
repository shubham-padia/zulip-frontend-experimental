import {createMemo, onCleanup} from "solid-js";

// An address to show a chosen file at, let go once another is chosen or
// the picker closes.
export function create_file_url(file: () => File | undefined): () => string | undefined {
    return createMemo(() => {
        const chosen = file();
        if (chosen === undefined) {
            return undefined;
        }
        const url = URL.createObjectURL(chosen);
        onCleanup(() => {
            URL.revokeObjectURL(url);
        });
        return url;
    });
}
