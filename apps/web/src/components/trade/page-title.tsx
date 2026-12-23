/** The name of a page: the black bar says it on a phone, this on a computer. */
export function TradePageTitle({ children }: { children: string }) {
  return (
    <h1
      data-page-title
      className="metier-title text-[1.75rem] md:text-[2.25rem]"
    >
      {children}
    </h1>
  );
}
