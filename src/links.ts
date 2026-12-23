// Saving files that people uploaded or that the client wrote itself.

// Where the server serves an uploaded file for saving, given its path
// under /user_uploads/. An uploaded file must never open from a blob:
// URL. That would run an HTML file's scripts as part of this app, which
// the server's own headers for uploads prevent.
export function upload_download_url(path: string): string {
    return path.replace(/^\/user_uploads\/(?!download\/)/, "/user_uploads/download/");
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
