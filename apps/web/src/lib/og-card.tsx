import { MARK_PATH } from '@/components/marketing/mark-path';

// Share card drawn by `next/og` (Satori): inline styles only, no Tailwind.
// Colors are the design tokens of docs/DESIGN.md (black and gold, ADR-083).

export const OG_SIZE = { width: 1200, height: 630 };

export function OgCard({ eyebrow, title }: { eyebrow: string; title: string }) {
  return (
    <div
      style={{
        width: '100%',
        height: '100%',
        display: 'flex',
        flexDirection: 'column',
        justifyContent: 'space-between',
        padding: 72,
        background: '#121212',
        color: '#FFFFFF',
      }}
    >
      <div style={{ display: 'flex', alignItems: 'center', gap: 20 }}>
        <svg width="80" height="68" viewBox="0 13.4 100 85.2">
          <path d={MARK_PATH} fill="#F4B315" />
        </svg>
        <div style={{ fontSize: 40, fontWeight: 800 }}>Nagaw Business</div>
      </div>
      <div style={{ display: 'flex', flexDirection: 'column', gap: 20 }}>
        <div
          style={{
            display: 'flex',
            alignSelf: 'flex-start',
            background: '#F4B315',
            color: '#121212',
            borderRadius: 999,
            padding: '8px 24px',
            fontSize: 30,
            fontWeight: 700,
          }}
        >
          {eyebrow}
        </div>
        <div
          style={{
            fontSize: title.length > 60 ? 56 : 68,
            fontWeight: 800,
            lineHeight: 1.15,
          }}
        >
          {title}
        </div>
      </div>
      <div style={{ fontSize: 30, color: '#F4B315' }}>
        Caisse, stock et argent de votre boutique
      </div>
    </div>
  );
}
