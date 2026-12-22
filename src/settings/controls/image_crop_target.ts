// What a cropped image is for.
export type CropTarget = "user_avatar" | "realm_icon" | "realm_logo";

// The sizes the server scales images down to, in its
// zerver/lib/thumbnail.py, so that no larger file is uploaded.
export const crop_target_sizes: Record<CropTarget, {max_width: number; max_height: number}> = {
    user_avatar: {max_width: 500, max_height: 500},
    realm_icon: {max_width: 100, max_height: 100},
    realm_logo: {max_width: 1000, max_height: 100},
};

export type CroppableImage = {file: File; url: string};

// The file as an image to crop, or undefined if the browser cannot
// show its format, such as HEIC in most browsers. The caller must
// revoke the URL.
export async function load_croppable_image(file: File): Promise<CroppableImage | undefined> {
    let url: string | undefined;
    try {
        url = URL.createObjectURL(file);
        const image = new Image();
        image.src = url;
        await image.decode();
        return {file, url};
    } catch {
        if (url !== undefined) {
            URL.revokeObjectURL(url);
        }
        return undefined;
    }
}
