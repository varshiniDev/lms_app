// Shrinks a chosen photo to a square JPEG (default 320px) before upload: fast on mobile data, small on the server.
export async function squareImage(file, size = 320) {
  if (!file?.type?.startsWith("image/")) throw new Error("Choose a picture (PNG, JPG or WebP).");
  const url = URL.createObjectURL(file);
  try {
    const img = await new Promise((res, rej) => { const i = new Image(); i.onload = () => res(i); i.onerror = () => rej(new Error("This picture could not be read.")); i.src = url; });
    const side = Math.min(img.naturalWidth, img.naturalHeight);
    const canvas = document.createElement("canvas");
    canvas.width = size; canvas.height = size;
    const ctx = canvas.getContext("2d");
    ctx.fillStyle = "#fff"; ctx.fillRect(0, 0, size, size);
    ctx.drawImage(img, (img.naturalWidth - side) / 2, (img.naturalHeight - side) / 2, side, side, 0, 0, size, size);
    const blob = await new Promise((res) => canvas.toBlob(res, "image/jpeg", 0.86));
    return new File([blob], "avatar.jpg", { type: "image/jpeg" });
  } finally { URL.revokeObjectURL(url); }
}
