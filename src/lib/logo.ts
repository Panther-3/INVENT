/** Longest logo the database accepts, as text (about 450 KB of picture). */
export const LOGO_MAX_CHARS = 600_000;

/** A picture stored as text. It is only ever shown in an <img>, where an SVG can't run scripts. */
export const LOGO_PATTERN = /^data:image\/(png|jpeg|webp|svg\+xml);base64,[A-Za-z0-9+/=]+$/;
