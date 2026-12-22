import Image from 'next/image';

/** A screen of the coming application (780 × 1688) in a plain phone. */
export function PhonePreview({
  src,
  alt,
  sizes,
  eager = false,
  className = '',
}: {
  src: string;
  alt: string;
  sizes: string;
  eager?: boolean;
  className?: string;
}) {
  return (
    <div
      className={`overflow-hidden rounded-[1.75rem] border-[5px] border-night bg-white ${className}`}
    >
      <Image
        src={src}
        alt={alt}
        width={780}
        height={1688}
        sizes={sizes}
        loading={eager ? 'eager' : 'lazy'}
        className="h-auto w-full"
      />
    </div>
  );
}
