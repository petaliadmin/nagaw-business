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
