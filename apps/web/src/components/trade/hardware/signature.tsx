'use client';

import {
  SIGNATURE_HEIGHT,
  SIGNATURE_WIDTH,
  type Signature,
} from '@nagaw/shared';
import { useRef, useState, type PointerEvent } from 'react';

const path = (stroke: number[]) =>
  stroke.length === 2
    ? `M${stroke[0]} ${stroke[1]}h.1`
    : stroke.reduce(
        (d, value, index) =>
          index % 2 ? `${d} ${value}` : `${d}${index ? 'L' : 'M'}${value}`,
        '',
      );

function Strokes({ strokes }: { strokes: Signature }) {
  return (
    <path
      d={strokes.map(path).join('')}
      fill="none"
      stroke="var(--ink)"
      strokeWidth="5"
      strokeLinecap="round"
      strokeLinejoin="round"
    />
  );
}

/** A signature kept as strokes, drawn again. */
export function SignatureView({
  strokes,
  name,
}: {
  strokes: Signature;
  name: string;
}) {
  return (
    <svg
      role="img"
      aria-label={`Signature${name ? ` de ${name}` : ''}`}
      viewBox={`0 0 ${SIGNATURE_WIDTH} ${SIGNATURE_HEIGHT}`}
      className="w-full max-w-[420px] rounded-[18px] border-2 border-line"
    >
      <Strokes strokes={strokes} />
    </svg>
  );
}

/** Room left for a last stroke: beyond, the drawing stops growing. */
const MAX_NUMBERS = 5900;
const MAX_STROKES = 60;

/** Signed with a finger. Optional: the name typed says as much. */
export function SignatureField({ name }: { name: string }) {
  const [strokes, setStrokes] = useState<Signature>([]);
  const drawing = useRef<number | null>(null);
  const at = (event: PointerEvent<SVGSVGElement>): [number, number] => {
    const box = event.currentTarget.getBoundingClientRect();
    const within = (value: number, max: number) =>
      Math.min(max, Math.max(0, Math.round(value * max)));
    return [
      within((event.clientX - box.left) / box.width, SIGNATURE_WIDTH),
      within((event.clientY - box.top) / box.height, SIGNATURE_HEIGHT),
    ];
  };
  const end = () => {
    drawing.current = null;
  };
  return (
    <div className="flex flex-col gap-1.5">
      <p id={`${name}-label`} className="font-semibold">
        Signature (facultatif)
      </p>
      <input
        type="hidden"
        name={name}
        value={strokes.length > 0 ? JSON.stringify(strokes) : ''}
      />
      <svg
        role="img"
        aria-labelledby={`${name}-label`}
        viewBox={`0 0 ${SIGNATURE_WIDTH} ${SIGNATURE_HEIGHT}`}
        className="w-full touch-none rounded-[18px] border-2 border-dashed border-ink bg-canvas"
        onPointerDown={(event) => {
          if (strokes.length >= MAX_STROKES) return;
          event.currentTarget.setPointerCapture(event.pointerId);
          drawing.current = event.pointerId;
          const point = at(event);
          setStrokes((all) => [...all, point]);
        }}
        onPointerMove={(event) => {
          if (drawing.current !== event.pointerId) return;
          const [x, y] = at(event);
          setStrokes((all) => {
            const last = all.at(-1)!;
            const near =
              Math.hypot(x - last.at(-2)!, y - last.at(-1)!) < 4 ||
              last.length >= 1998 ||
              all.reduce((sum, stroke) => sum + stroke.length, 0) > MAX_NUMBERS;
            return near ? all : [...all.slice(0, -1), [...last, x, y]];
          });
        }}
        onPointerUp={end}
        onPointerCancel={end}
      >
        <Strokes strokes={strokes} />
      </svg>
      {strokes.length > 0 && (
        <button
          type="button"
          onClick={() => setStrokes([])}
          className="min-h-[44px] self-start font-bold underline"
        >
          Effacer la signature
        </button>
      )}
    </div>
  );
}
