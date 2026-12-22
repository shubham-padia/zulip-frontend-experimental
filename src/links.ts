// Opening and saving files that the client fetched or wrote itself.
// Files under /user_uploads/ need the API key, so they open from an
// object URL.

export function open_in_new_tab(url: string): void {
    const link = document.createElement("a");
    link.href = url;
    link.target = "_blank";
    link.rel = "noopener noreferrer";
    link.click();
}

export function download_file(url: string, file_name: string): void {
    const link = document.createElement("a");
    link.href = url;
    link.download = file_name;
    link.click();
}

// The URL of a text file, for a download.
export function text_file_url(content: string): string {
    return `data:application/octet-stream;charset=utf-8,${encodeURIComponent(content)}`;
}
