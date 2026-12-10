// The app's mark: an invoice with a green "paid" tick. White strokes, for dark backgrounds.
export function LogoMark({ size = 32 }: { size?: number }) {
  return (
    <svg width={size} height={size} viewBox="0 0 32 32" aria-hidden="true">
      <rect width="32" height="32" rx="8" fill="rgb(255 255 255 / 0.1)" />
      <path d="M9 8h10l4 4v12H9z" fill="none" stroke="#fff" strokeWidth="2" strokeLinejoin="round" />
      <path d="M12 16h8M12 20h5" stroke="#fff" strokeWidth="2" strokeLinecap="round" />
      <circle cx="23" cy="23" r="5" fill="#2a9a69" />
      <path d="M21 23l1.5 1.5L25 22" stroke="#fff" strokeWidth="1.6" fill="none" strokeLinecap="round" strokeLinejoin="round" />
    </svg>
  );
}
