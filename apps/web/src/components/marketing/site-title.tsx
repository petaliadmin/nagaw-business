/**
 * Title of the public site in two parts (ADR-083). The second is gold on the
 * black bands; on white it is black on a gold marker, since gold letters on
 * white are hard to read (1.9:1).
 */
export function SiteTitle({
  as: Heading = 'h2',
  id,
  first,
  second,
  tone = 'light',
}: {
  as?: 'h1' | 'h2';
  id?: string;
  first: string;
  second: string;
  tone?: 'light' | 'night';
}) {
  return (
    <Heading id={id} className="site-title">
      {/* The colour changes with the line, never in the middle of one. */}
      <span className="block">{first} </span>
      <span className={tone === 'night' ? 'block' : 'mt-[0.08em] block'}>
        <span className={tone === 'night' ? 'text-gold' : 'site-marker'}>
          {second}
        </span>
      </span>
    </Heading>
  );
}
