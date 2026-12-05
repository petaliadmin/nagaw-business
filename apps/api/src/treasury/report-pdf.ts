import {
  formatAmount,
  formatQuantity,
  monthLabel,
  shareBasisPoints,
  type PaymentMethod,
  type ShopIdentityDto,
  type StatsSummaryDto,
} from '@nagaw/shared';
import { PDFDocument, StandardFonts } from 'pdf-lib';
import {
  CONTENT_WIDTH,
  drawFooters,
  embedLogo,
  formatDay,
  MARGIN,
  MUTED,
  pdfPalette,
  RIGHT,
  ROW,
  wrap,
  Writer,
  type DocumentLogo,
} from '../documents/pdf.js';

const METHOD_LABELS: Record<PaymentMethod, string> = {
  cash: 'Espèces',
  mobile_money: 'Mobile Money',
  card: 'Carte',
  credit: 'À crédit',
};

const LOGO_BOX = { width: 150, height: 60 };

function percent(basisPoints: number): string {
  return `${new Intl.NumberFormat('fr', { maximumFractionDigits: 0 }).format(
    basisPoints / 100,
  )} %`;
}

/** « lun. 01/12 ». */
function dayWithWeekday(day: string): string {
  const weekday = new Intl.DateTimeFormat('fr', {
    weekday: 'short',
    timeZone: 'UTC',
  }).format(new Date(`${day}T12:00:00Z`));
  return `${weekday} ${formatDay(day).slice(0, 5)}`;
}

interface Column {
  title: string;
  /** Left edge, or right edge when aligned right. */
  x: number;
  align?: 'left' | 'right';
}

/** A titled section: its heading, then room for at least `first` points. */
function section(w: Writer, title: string, first: number) {
  w.y -= 10;
  w.ensure(28 + first);
  w.text(title, MARGIN, { size: 13, bold: true, color: w.colors.text });
  w.y -= 8;
  w.box(MARGIN, w.y, 36, 2.5, w.colors.accent);
  w.y -= 18;
}

/** A table with a coloured header, repeated on each new page. */
function table(w: Writer, columns: Column[], rows: string[][]) {
  const header = () => {
    w.box(MARGIN, w.y + 13, CONTENT_WIDTH, 22, w.colors.accent);
    for (const c of columns)
      w.text(c.title, c.x, {
        size: 9,
        bold: true,
        color: w.colors.onAccent,
        align: c.align,
      });
    w.y -= 24;
  };
  header();
  rows.forEach((row, index) => {
    if (w.ensure(20)) header();
    if (index % 2 === 1) w.box(MARGIN, w.y + 13, CONTENT_WIDTH, 20, ROW);
    row.forEach((cell, i) => {
      const c = columns[i]!;
      w.text(cell, c.x, { align: c.align, bold: i === row.length - 1 });
    });
    w.y -= 20;
  });
}

/**
 * The sales report of a month, to send to a partner or an accountant
 * (ADR-082): the same figures as the Statistiques page, on A4, in the
 * shop's colour.
 */
export async function renderMonthReportPdf(input: {
  shop: ShopIdentityDto;
  currency: string;
  month: string;
  stats: StatsSummaryDto;
  /** The day the report is made, in the shop's time zone. */
  madeOn: string;
  logo?: DocumentLogo | null;
}): Promise<Uint8Array> {
  const { shop, currency, month, stats } = input;
  const pdf = await PDFDocument.create();
  const regular = await pdf.embedFont(StandardFonts.Helvetica);
  const bold = await pdf.embedFont(StandardFonts.HelveticaBold);
  const colors = pdfPalette(shop.documentColor);
  const w = new Writer(pdf, regular, bold, colors);
  const money = (minor: number) => formatAmount(minor, currency);
  const period = monthLabel(month);
  const title = `Rapport des ventes — ${period}`;
  pdf.setTitle(title);
  pdf.setCreator('Nagaw Business');

  // Shop, left; report, right.
  const top = w.y;
  if (input.logo) {
    const image = await embedLogo(pdf, input.logo);
    const { width, height } = image.scaleToFit(LOGO_BOX.width, LOGO_BOX.height);
    w.y = top + 10 - height;
    w.page.drawImage(image, { x: MARGIN, y: w.y, width, height });
    w.y -= 20;
  }
  const shopWidth = CONTENT_WIDTH * 0.5;
  for (const line of wrap(shop.legalName || shop.name, bold, 15, shopWidth)) {
    w.text(line, MARGIN, { size: 15, bold: true, color: colors.text });
    w.y -= 17;
  }
  w.y += 2;
  const shopLines = [
    ...shop.address.split('\n'),
    shop.phone ? `Tél. : ${shop.phone}` : '',
  ]
    .filter(Boolean)
    .flatMap((line) => wrap(line, regular, 9, shopWidth));
  for (const line of shopLines) {
    w.text(line, MARGIN, { size: 9, color: MUTED });
    w.y -= 12;
  }
  const leftBottom = w.y;
  w.y = top;
  w.text('RAPPORT DES VENTES', RIGHT, { size: 18, bold: true, align: 'right' });
  w.y -= 20;
  w.text(period.charAt(0).toUpperCase() + period.slice(1), RIGHT, {
    size: 13,
    bold: true,
    color: colors.text,
    align: 'right',
  });
  w.y -= 15;
  w.text(`Du ${formatDay(stats.from)} au ${formatDay(stats.to)}`, RIGHT, {
    size: 9,
    color: MUTED,
    align: 'right',
  });
  w.y -= 12;
  w.text(`Édité le ${formatDay(input.madeOn)}`, RIGHT, {
    size: 9,
    color: MUTED,
    align: 'right',
  });
  w.y = Math.min(w.y - 12, leftBottom) - 16;

  // The key figures, two by two in tinted boxes.
  section(w, 'L’essentiel', 50);
  const figures: [string, string][] = [
    ['Chiffre d’affaires', money(stats.revenue)],
    ['Nombre de ventes', String(stats.salesCount)],
  ];
  if (stats.invoices.count > 0)
    figures.push([
      `Dont factures payées (${stats.invoices.count})`,
      money(stats.invoices.amount),
    ]);
  figures.push(
    ['Panier moyen', money(stats.averageBasket)],
    ['Marge brute', money(stats.margin.amount)],
    ['Dépenses', money(stats.expenses)],
    ['Dont taxes encaissées', money(stats.taxTotal)],
  );
  if (stats.discount > 0)
    figures.push(['Remises accordées', money(stats.discount)]);
  const gap = 10;
  const boxWidth = (CONTENT_WIDTH - gap) / 2;
  const boxHeight = 44;
  for (let i = 0; i < figures.length; i += 2) {
    w.ensure(boxHeight + gap);
    const boxTop = w.y + 10;
    figures.slice(i, i + 2).forEach(([label, value], j) => {
      const x = MARGIN + j * (boxWidth + gap);
      w.box(x, boxTop, boxWidth, boxHeight, colors.soft);
      w.box(x, boxTop, 3, boxHeight, colors.accent);
      const y = w.y;
      w.y = boxTop - 15;
      w.text(label, x + 12, { size: 9, color: MUTED });
      w.y -= 18;
      w.text(value, x + 12, { size: 14, bold: true });
      w.y = y;
    });
    w.y -= boxHeight + gap;
  }
  if (stats.revenue > 0 && stats.margin.coverageBasisPoints < 10000) {
    const note = `La marge est calculée sur ${percent(
      stats.margin.coverageBasisPoints,
    )} des ventes : pour le reste, le prix d’achat des produits n’était pas connu au moment de la vente.`;
    for (const line of wrap(note, regular, 9, CONTENT_WIDTH)) {
      w.ensure(12);
      w.text(line, MARGIN, { size: 9, color: MUTED });
      w.y -= 12;
    }
  }

  if (stats.salesCount === 0 && stats.revenue === 0) {
    w.y -= 6;
    w.text('Aucune vente ce mois-ci.', MARGIN, { size: 11, bold: true });
    w.y -= 16;
  } else {
    const paid = Object.values(stats.byMethod).reduce((t, v) => t + v, 0);
    section(w, 'Par moyen de paiement', 70);
    table(
      w,
      [
        { title: 'Moyen de paiement', x: MARGIN + 8 },
        { title: 'Part', x: 400, align: 'right' },
        { title: 'Montant', x: RIGHT - 8, align: 'right' },
      ],
      (Object.keys(METHOD_LABELS) as PaymentMethod[]).map((m) => [
        METHOD_LABELS[m],
        percent(shareBasisPoints(stats.byMethod[m], paid)),
        money(stats.byMethod[m]),
      ]),
    );

    if (stats.topProducts.length > 0) {
      section(w, 'Les plus vendus', 70);
      const nameWidth = 330 - (MARGIN + 30) - 10;
      table(
        w,
        [
          { title: 'N°', x: MARGIN + 8 },
          { title: 'Produit', x: MARGIN + 30 },
          { title: 'Quantité', x: 420, align: 'right' },
          { title: 'Montant', x: RIGHT - 8, align: 'right' },
        ],
        stats.topProducts.map((p, index) => [
          String(index + 1),
          wrap(p.label, regular, 10, nameWidth)[0] ?? '',
          formatQuantity(p.quantity, p.unit),
          money(p.revenue),
        ]),
      );
    }

    section(w, 'Ventes par jour', 70);
    table(
      w,
      [
        { title: 'Jour', x: MARGIN + 8 },
        { title: 'Ventes', x: 400, align: 'right' },
        { title: 'Montant', x: RIGHT - 8, align: 'right' },
      ],
      stats.days.map((d) => [
        dayWithWeekday(d.day),
        d.count > 0 ? String(d.count) : '—',
        d.revenue > 0 ? money(d.revenue) : '—',
      ]),
    );
    w.y -= 4;
    for (const line of wrap(
      'Le chiffre d’affaires compte les ventes et les factures payées, le jour de chaque paiement. Les ventes annulées ne comptent pas.',
      regular,
      8,
      CONTENT_WIDTH,
    )) {
      w.ensure(11);
      w.text(line, MARGIN, { size: 8, color: MUTED });
      w.y -= 11;
    }
  }

  drawFooters(pdf, regular, shop, () => `Rapport des ventes, ${period}`);
  return pdf.save();
}
