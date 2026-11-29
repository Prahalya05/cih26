// Which files count as a photo. Used by every "choose a photo" button so a .txt, .pdf or video can't be picked as one.

const EXTS = ["jpg", "jpeg", "jfif", "pjpeg", "pjp", "png", "webp", "gif", "bmp", "avif", "heic", "heif", "tif", "tiff"];
const MIMES = ["image/jpeg", "image/png", "image/webp", "image/gif", "image/bmp", "image/avif", "image/heic", "image/heif", "image/tiff"];

/** For <input accept>: the file picker shows only these photo types. */
export const PHOTO_ACCEPT = [...MIMES, ...EXTS.map((e) => `.${e}`)].join(",");

/** The picker can still be switched to "All files", so check again after choosing. */
export function isPhoto(file: File): boolean {
  const ext = file.name.split(".").pop()?.toLowerCase() ?? "";
  if (EXTS.includes(ext)) return true;
  return MIMES.includes(file.type.toLowerCase());
}

/** A phone or tablet: its own camera app opens from a file input with capture. A laptop needs our camera screen. */
export const isTouchPhone = () =>
  typeof window !== "undefined" && window.matchMedia?.("(pointer: coarse)").matches && /Android|iPhone|iPad|iPod|Mobile/i.test(navigator.userAgent);
