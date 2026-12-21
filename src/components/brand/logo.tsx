/**
 * Canada's Ventures brand mark — a hex nut: simple, scalable, and instantly
 * reading as hardware / auto parts. Draws in the current text color so it can
 * sit on the brand tile (white) or anywhere else.
 */
export function Logo({ className }: { className?: string }) {
  return (
    <svg viewBox="0 0 24 24" fill="none" className={className} aria-hidden="true">
      <polygon
        points="20,12 16,18.93 8,18.93 4,12 8,5.07 16,5.07"
        stroke="currentColor"
        strokeWidth="2"
        strokeLinejoin="round"
      />
      <circle cx="12" cy="12" r="3.4" stroke="currentColor" strokeWidth="2" />
    </svg>
  );
}