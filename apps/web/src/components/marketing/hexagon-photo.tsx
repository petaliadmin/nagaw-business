import Image from 'next/image';
import type { Trade } from '@/content/trades';

/** A photo cut in the outline of the mark, on a gold hexagon. */
export function HexagonPhoto({
  photo,
  className = '',
}: {
  photo: Trade['photo'];
  className?: string;
}) {
  return (
    <div className={`site-hexagon relative bg-gold ${className}`}>
      <Image
        src={photo.src}
        alt={photo.alt}
        fill
        sizes="(min-width: 768px) 384px, 90vw"
        className="object-cover"
      />
    </div>
  );
}

/** Not asked by the licence of Unsplash, but fair to the photographer. */
export function PhotoCredit({ photo }: { photo: Trade['photo'] }) {
  return (
    <a
      href={photo.page}
      target="_blank"
      rel="noopener noreferrer"
      className="inline-flex min-h-11 items-center text-base text-ink-muted underline underline-offset-4"
    >
      Photo : Unsplash
      <span className="sr-only"> (nouvelle fenêtre)</span>
    </a>
  );
}
