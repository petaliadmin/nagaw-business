import { useId, type ReactNode } from 'react';
import { MARK_PATH } from './mark-path';

/** Drawings repeated behind a section. Decoration only: always hidden. */
const TILES = {
  mark: {
    size: [100, 168],
    drawing: (
      <>
        <path transform="translate(8 9) scale(.84)" d={MARK_PATH} />
        <path transform="translate(-42 93) scale(.84)" d={MARK_PATH} />
        <path transform="translate(58 93) scale(.84)" d={MARK_PATH} />
      </>
    ),
  },
  dots: {
    size: [40, 40],
    drawing: <circle cx="20" cy="20" r="4" />,
  },
  zigzag: {
    size: [40, 40],
    drawing: <path d="M0 14l10 8 10-8 10 8 10-8v7l-10 8-10-8-10 8-10-8z" />,
  },
} as const satisfies Record<
  string,
  { size: readonly [number, number]; drawing: ReactNode }
>;

const FADES = {
  '': '',
  left: '[mask-image:linear-gradient(to_left,black_30%,transparent)]',
  right: '[mask-image:linear-gradient(to_right,black_30%,transparent)]',
} as const;

export function Pattern({
  name,
  scale = 0.6,
  fade = '',
  className = '',
}: {
  name: keyof typeof TILES;
  scale?: number;
  /** Side on which the drawing vanishes, under the text. */
  fade?: '' | 'left' | 'right';
  className?: string;
}) {
  const id = useId();
  const { size, drawing } = TILES[name];
  return (
    <svg
      aria-hidden
      className={`pointer-events-none absolute fill-current ${FADES[fade]} ${className}`}
    >
      <defs>
        <pattern
          id={id}
          width={size[0]}
          height={size[1]}
          patternUnits="userSpaceOnUse"
          patternTransform={`scale(${scale})`}
        >
          {drawing}
        </pattern>
      </defs>
      <rect width="100%" height="100%" fill={`url(#${id})`} />
    </svg>
  );
}
