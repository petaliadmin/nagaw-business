import type { ShopIdentityDto, StatsSummaryDto } from '@nagaw/shared';
import { monthPeriod } from '@nagaw/shared';
import { PDFDocument } from 'pdf-lib';
import { describe, expect, it } from 'vitest';
import { renderMonthReportPdf } from './report-pdf.js';

const shop: ShopIdentityDto = {
  name: 'Boutique Awa',
  legalName: '',
  address: 'Rue 10, Médina\nDakar',
  phone: '77 000 00 00',
  email: '',
  taxId: '',
  tradeRegister: '',
  invoiceFooter: '',
  invoiceDueDays: 30,
  quoteValidityDays: 30,
  documentColor: '#15803d',
};

function stats(month: string, salesCount: number): StatsSummaryDto {
  const { from, to } = monthPeriod(month);
  const days: StatsSummaryDto['days'] = [];
  for (let d = 1; d <= Number(to.slice(8)); d += 1)
    days.push({
      day: `${month}-${String(d).padStart(2, '0')}`,
      revenue: salesCount > 0 && d % 3 === 0 ? 12_500 : 0,
      count: salesCount > 0 && d % 3 === 0 ? 2 : 0,
    });
  const revenue = days.reduce((t, d) => t + d.revenue, 0);
  return {
    from,
    to,
    salesCount,
    revenue,
    salesRevenue: revenue,
    invoices: { count: 0, amount: 0 },
    discount: 0,
    taxTotal: 0,
    averageBasket: salesCount ? Math.round(revenue / salesCount) : 0,
    margin: {
      amount: Math.round(revenue / 4),
      costedRevenue: Math.round(revenue / 2),
      coverageBasisPoints: revenue ? 5000 : 0,
    },
    byMethod: { cash: revenue, mobile_money: 0, card: 0, credit: 0 },
    byKind: { product: revenue, service: 0 },
    days,
    topProducts:
      salesCount > 0
        ? [
            {
              productId: 'p',
              label: 'Riz parfumé 🍚 sac de 50 kg',
              unit: 'kg',
              quantity: 12.5,
              revenue,
            },
          ]
        : [],
    slowProducts: [],
    expenses: 3000,
  };
}

describe('sales report of a month', () => {
  it('renders the month with its days, on more than one page', async () => {
    const pdf = await PDFDocument.load(
      await renderMonthReportPdf({
        shop,
        currency: 'XOF',
        month: '2026-12',
        stats: stats('2026-12', 20),
        madeOn: '2027-01-02',
      }),
    );
    expect(pdf.getTitle()).toBe('Rapport des ventes — décembre 2026');
    expect(pdf.getPageCount()).toBeGreaterThan(1);
  });

  it('renders a month without sale on one page', async () => {
    const pdf = await PDFDocument.load(
      await renderMonthReportPdf({
        shop,
        currency: 'XOF',
        month: '2026-02',
        stats: stats('2026-02', 0),
        madeOn: '2026-12-05',
      }),
    );
    expect(pdf.getPageCount()).toBe(1);
  });
});
