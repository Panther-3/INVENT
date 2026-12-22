"use client";

import { LOGO_MAX_CHARS } from "@/lib/logo";

const MAX_FILE = 10 * 1024 * 1024;
const DARK = "#0e3639"; // the sidebar's colour
const MAX_SIDE = 256; // it is shown at about 40px, so this stays sharp on any screen

const readAsDataUrl = (file: File) =>
  new Promise<string>((resolve, reject) => {
    const r = new FileReader();
    r.onload = () => resolve(r.result as string);
    r.onerror = () => reject(new Error("That file couldn't be opened. Choose it again."));
    r.readAsDataURL(file);
  });

const loadImage = (src: string) =>
  new Promise<HTMLImageElement>((resolve, reject) => {
    const img = new Image();
    img.onload = () => resolve(img);
    img.onerror = () => reject(new Error("That file isn't a picture the app can read. Use a PNG, JPG, WebP or SVG."));
    img.src = src;
  });

/** A logo file made small enough to load with every page. The user's own file is not changed. */
export async function prepareLogo(file: File): Promise<string> {
  if (file.size > MAX_FILE) throw new Error("That picture is over 10 MB. Choose a smaller one.");
  const original = await readAsDataUrl(file);
  const img = await loadImage(original);

  if (file.type === "image/svg+xml") {
    if (original.length > LOGO_MAX_CHARS) throw new Error("That SVG is too large. Export the logo as a PNG instead.");
    return original; // stays sharp at any size
  }

  // Work at up to 1024px, cut the empty border off, then scale down.
  const scale = Math.min(1, 1024 / Math.max(img.width, img.height));
  const [w, h] = [Math.max(1, Math.round(img.width * scale)), Math.max(1, Math.round(img.height * scale))];
  const full = draw(img, 0, 0, img.width, img.height, w, h);
  const { x, y, w: bw, h: bh, light } = inspect(full.getContext("2d")!.getImageData(0, 0, w, h));
  const fit = Math.min(1, MAX_SIDE / Math.max(bw, bh));
  const [toW, toH] = [Math.max(1, Math.round(bw * fit)), Math.max(1, Math.round(bh * fit))];
  // A white logo on a see-through background would vanish on the white tile.
  return draw(full, x, y, bw, bh, toW, toH, light ? DARK : undefined).toDataURL("image/png");
}

function draw(src: CanvasImageSource, x: number, y: number, w: number, h: number, toW: number, toH: number, background?: string) {
  const c = document.createElement("canvas");
  c.width = toW;
  c.height = toH;
  const g = c.getContext("2d")!;
  if (background) {
    g.fillStyle = background;
    g.fillRect(0, 0, toW, toH);
  }
  g.imageSmoothingQuality = "high";
  g.drawImage(src, x, y, w, h, 0, 0, toW, toH);
  return c;
}

/**
 * The part of the picture that isn't empty border (logo files often sit in a
 * wide margin, which would leave the logo itself tiny), and whether the logo is
 * white on a see-through background.
 */
function inspect({ data, width, height }: ImageData) {
  const alpha = (x: number, y: number) => data[(y * width + x) * 4 + 3];
  const seeThrough = [alpha(0, 0), alpha(width - 1, 0), alpha(0, height - 1), alpha(width - 1, height - 1)].some((a) => a < 16);
  let [left, top, right, bottom] = [width, height, -1, -1];
  let [seen, white] = [0, 0];
  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      const i = (y * width + x) * 4;
      if (data[i + 3] < 16) continue;
      const isWhite = data[i] > 240 && data[i + 1] > 240 && data[i + 2] > 240;
      seen++;
      if (isWhite) white++;
      // White is only empty space when the picture has a solid background.
      if (isWhite && !seeThrough) continue;
      if (x < left) left = x;
      if (x > right) right = x;
      if (y < top) top = y;
      if (y > bottom) bottom = y;
    }
  }
  const light = seeThrough && seen > 0 && white / seen > 0.9;
  return right < 0
    ? { x: 0, y: 0, w: width, h: height, light }
    : { x: left, y: top, w: right - left + 1, h: bottom - top + 1, light };
}
