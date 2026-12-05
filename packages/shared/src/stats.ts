import { z } from 'zod';
import type { ProductKind, Unit } from './catalog.js';
import type { Role } from './permissions.js';
import type { PaymentMethod } from './sales.js';

/** Sales figures of a period, in the shop's time zone (ADR-027). */
export interface StatsSummaryDto {
  from: string;
  to: string;
  salesCount: number;
  /**
   * Sum of the completed sales and of the invoices paid in the period
   * (ADR-080), taxes included.
   */
  revenue: number;
  /** The completed sales alone: the basket and the sales by method. */
  salesRevenue: number;
  /**
   * Payments of invoices received in the period, on their day (ADR-080).
   * Those copied from a sale (`from_sale`) are the sale, counted once.
   */
  invoices: { count: number; amount: number };
  discount: number;
  taxTotal: number;
  /** Sales revenue over the number of sales, rounded; 0 without sale. */
  averageBasket: number;
  /**
   * Gross margin of the lines whose purchase price was known at the time
   * of the sale; `coverageBasisPoints` says which share of the revenue it
   * covers (10000 = all of it).
   */
  margin: {
    amount: number;
    costedRevenue: number;
    coverageBasisPoints: number;
  };
  byMethod: Record<PaymentMethod, number>;
  /**
   * Revenue of the products and of the services, after the discount of
   * each sale (ADR-071), for a shop that sells both.
   */
  byKind: Record<ProductKind, number>;
  /**
   * One entry per day of the period, days without sale included: the
   * revenue counts the invoices paid that day, `count` the sales only.
   */
  days: { day: string; revenue: number; count: number }[];
  topProducts: {
    productId: string;
    label: string;
    unit: Unit;
    quantity: number;
    revenue: number;
  }[];
  /** Active products in stock that sold nothing in the period. */
  slowProducts: {
    id: string;
    name: string;
    unit: Unit;
    stockQuantity: number;
  }[];
  /** Recorded (not cancelled) expenses of the period. */
  expenses: number;
}

/** One shop of the person, for the comparison between shops. */
export interface ShopSummaryDto {
  organizationId: string;
  name: string;
  currency: string;
  role: Role;
  today: { revenue: number; count: number };
  period: { revenue: number; count: number };
}

/** Basis points of a share, rounded down (no 100 % before it is all). */
export function shareBasisPoints(part: number, whole: number): number {
  if (whole <= 0) return 0;
  return Math.floor((part * 10000) / whole);
}

// ---------------------------------------------------------------------------
// A calendar month (ADR-082): sales of a month, monthly report
// ---------------------------------------------------------------------------

/** A calendar month, `AAAA-MM`. */
export const isoMonthSchema = z
  .string()
  .regex(/^\d{4}-(0[1-9]|1[0-2])$/, 'Mois invalide (AAAA-MM)');

/** The first and the last day of a month (`AAAA-MM`). */
export function monthPeriod(month: string): { from: string; to: string } {
  const [year, index] = month.split('-').map(Number) as [number, number];
  const last = new Date(Date.UTC(year, index, 0)).getUTCDate();
  return {
    from: `${month}-01`,
    to: `${month}-${String(last).padStart(2, '0')}`,
  };
}

/** « décembre 2026 ». */
export function monthLabel(month: string): string {
  return new Intl.DateTimeFormat('fr', {
    month: 'long',
    year: 'numeric',
    timeZone: 'UTC',
  }).format(new Date(`${month}-15T12:00:00Z`));
}

/** The month before (`AAAA-MM`). */
export function previousMonth(month: string): string {
  const [year, index] = month.split('-').map(Number) as [number, number];
  return index === 1
    ? `${year - 1}-12`
    : `${year}-${String(index - 1).padStart(2, '0')}`;
}

export const monthReportQuerySchema = z
  .object({ month: isoMonthSchema })
  .strict();
export type MonthReportQuery = z.infer<typeof monthReportQuerySchema>;
