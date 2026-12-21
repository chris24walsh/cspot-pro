// Stay below common 1 MB proxy limits, including multipart overhead.
export const PRESENTATION_IMAGE_UPLOAD_BYTES = 850 * 1024;
const MAX_EDGE = 3840;

export async function preparePresentationImage(file: File): Promise<File> {
  // Preserve small files, vectors, and GIFs without re-encoding them.
  if (file.size <= PRESENTATION_IMAGE_UPLOAD_BYTES || !["image/jpeg", "image/png", "image/webp"].includes(file.type)) return file;

  const url = URL.createObjectURL(file);
  try {
    const image = await new Promise<HTMLImageElement>((resolve, reject) => {
      const image = new Image();
      image.onload = () => resolve(image);
      image.onerror = () => reject(new Error("This image could not be opened for compression. Try a JPEG, PNG or WebP image."));
      image.src = url;
    });
    if (!image.naturalWidth || !image.naturalHeight) throw new Error("This image has no usable dimensions.");
    const canvas = document.createElement("canvas");
    const context = canvas.getContext("2d");
    if (!context) throw new Error("This browser could not prepare the image. Try a smaller image.");
    // WebP preserves transparency; older browsers can return PNG instead.
    const type = file.type === "image/jpeg" ? "image/jpeg" : "image/webp";
    let edge = Math.min(MAX_EDGE, Math.max(image.naturalWidth, image.naturalHeight));
    do {
      const scale = Math.min(1, edge / Math.max(image.naturalWidth, image.naturalHeight));
      canvas.width = Math.max(1, Math.round(image.naturalWidth * scale));
      canvas.height = Math.max(1, Math.round(image.naturalHeight * scale));
      context.drawImage(image, 0, 0, canvas.width, canvas.height);
      for (const quality of [0.88, 0.75, 0.62]) {
        const blob = await new Promise<Blob | null>(resolve => canvas.toBlob(resolve, type, quality));
        if (!blob) throw new Error("This browser could not compress the image. Try a smaller image.");
        if (blob.size <= PRESENTATION_IMAGE_UPLOAD_BYTES) {
          const extension = blob.type === "image/jpeg" ? "jpg" : blob.type === "image/webp" ? "webp" : "png";
          return new File([blob], `${file.name.replace(/\.[^.]+$/, "")}.${extension}`, { type: blob.type, lastModified: file.lastModified });
        }
        if (blob.type === "image/png") break; // PNG ignores quality; reduce dimensions next.
      }
      edge = Math.floor(edge * 0.75);
    } while (edge >= 320);
    throw new Error("This image could not be reduced enough to upload. Please choose a smaller image.");
  } finally {
    URL.revokeObjectURL(url);
  }
}
