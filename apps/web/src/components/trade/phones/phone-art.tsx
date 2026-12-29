/** The phone of the mock-ups: found in a list without reading. */
export function PhoneArt({ width = 46 }: { width?: number }) {
  return (
    <svg
      aria-hidden
      width={width}
      height={(width * 104) / 66}
      viewBox="0 0 66 104"
      className="shrink-0"
    >
      <rect width="66" height="104" rx="11" fill="#121212" />
      <rect x="6" y="9" width="54" height="80" rx="3" fill="#98cbe7" />
      <circle cx="33" cy="96" r="3" fill="#ffffff" />
    </svg>
  );
}
