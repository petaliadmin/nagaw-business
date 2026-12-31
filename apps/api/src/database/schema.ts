import type {
  CategoryColor,
  DeliveryStatus,
  DocumentLine,
  InvoicePaymentMethod,
  InvoiceStatus,
  QuoteStatus,
  MobileMoneyProvider,
  NotificationCategory,
  NotificationSeverity,
  OrderStatus,
  PaymentMethod,
  ProductKind,
  ProductPhotoType,
  ShopLogoType,
  ShopMarkKind,
  ShopOffer,
  ShopSection,
  ShopTrade,
  StockMovementKind,
  Unit,
  Measures,
  OrderFabric,
  Shade,
  Signature,
  WorksiteSettingsDto,
  CheckPoint,
  HandsetCondition,
  InstallmentDto,
  MealService,
  RepairAccessory,
  SchoolSection,
  SpiceLevel,
  TableShape,
  RepairFault,
  WorkshopStep,
} from '@nagaw/shared';
import type { ColumnType, Generated } from 'kysely';

/**
 * Kysely view of the `app` schema. Must mirror supabase/migrations — the SQL
 * migrations are the source of truth (ADR-004).
 */
type Timestamp = ColumnType<Date, Date | string | undefined, Date | string>;
type NullableTimestamp = ColumnType<
  Date | null,
  Date | string | null | undefined,
  Date | string | null
>;

export interface UserProfilesTable {
  id: string;
  email: string;
  /** International digits, '' for an account still on its e-mail. */
  phone: Generated<string>;
  /** What the application shows of the person: `+phone`, else the e-mail. */
  contact: ColumnType<string, never, never>;
  display_name: string | null;
  locale: Generated<string>;
  timezone: Generated<string>;
  created_at: Timestamp;
  updated_at: Timestamp;
  /** Archived by the platform: no sign-in (ADR-074). */
  archived_at: NullableTimestamp;
  archived_by: string | null;
  archive_reason: string | null;
}

export interface OrganizationsTable {
  id: Generated<string>;
  name: string;
  slug: string;
  status: Generated<'active' | 'suspended' | 'archived'>;
  archived_at: NullableTimestamp;
  archived_by: string | null;
  archive_reason: string | null;
  timezone: Generated<string>;
  default_currency: Generated<string>;
  invitation_ttl_hours: Generated<number>;
  max_pending_invitations: Generated<number>;
  /** Null: no limit (offer without one, ADR-033). */
  max_products: Generated<number | null>;
  max_product_categories: Generated<number>;
  max_suppliers: Generated<number>;
  max_tax_rates: Generated<number>;
  max_product_units: Generated<number>;
  max_unit_templates: Generated<number>;
  seller_can_sell_below_cost: Generated<boolean>;
  max_customers: Generated<number>;
  next_sale_number: Generated<number>;
  max_offline_days: Generated<number>;
  max_devices: Generated<number>;
  max_expense_categories: Generated<number>;
  max_members: Generated<number>;
  suspended_at: NullableTimestamp;
  suspension_reason: string | null;
  next_device_number: Generated<number>;
  legal_name: Generated<string>;
  address: Generated<string>;
  phone: Generated<string>;
  phone_country_code: Generated<string>;
  email: Generated<string>;
  tax_id: Generated<string>;
  logo_sha256: Generated<string | null>;
  signature_sha256: Generated<string | null>;
  stamp_sha256: Generated<string | null>;
  document_color: Generated<string>;
  offer: Generated<ShopOffer>;
  trade: Generated<ShopTrade | null>;
  activity: Generated<string>;
  hidden_sections: Generated<ShopSection[]>;
  counts_stock_by_default: Generated<boolean>;
  orders_enabled: Generated<boolean>;
  suspended_invoice_id: string | null;
  order_ready_reminder_days: Generated<number>;
  storefront_enabled: Generated<boolean>;
  storefront_tagline: Generated<string>;
  storefront_landmark: Generated<string>;
  storefront_hours: Generated<string>;
  storefront_whatsapp: Generated<string>;
  storefront_indexable: Generated<boolean>;
  trade_register: Generated<string>;
  invoice_footer: Generated<string>;
  invoice_due_days: Generated<number>;
  quote_validity_days: Generated<number>;
  seller_stock_correction_max: ColumnType<
    string,
    number | string | undefined,
    number | string
  >;
  stock_forecast_days: Generated<number>;
  stock_suggestion_min_sales: Generated<number>;
  stock_suggestion_window_days: Generated<number>;
  stock_suggestion_snooze_days: Generated<number>;
  stock_forecast_window_days: Generated<number>;
  credit_overdue_days: Generated<number>;
  credit_near_limit_percent: Generated<number>;
  daily_summary_hour: Generated<number>;
  /** Read it as text (`daily_run_on::text`): pg returns a Date. */
  daily_run_on: ColumnType<
    Date | null,
    string | null | undefined,
    string | null
  >;
  created_by: string;
  created_at: Timestamp;
  updated_at: Timestamp;
}

export interface OrganizationMembershipsTable {
  id: Generated<string>;
  organization_id: string;
  user_id: string;
  role: 'owner' | 'admin' | 'member' | 'viewer';
  status: Generated<'active' | 'disabled'>;
  max_discount_basis_points: number | null;
  created_at: Timestamp;
  updated_at: Timestamp;
}

export interface OrganizationInvitationsTable {
  id: Generated<string>;
  organization_id: string;
  /** Exactly one of the two: a number, or the address of an older one. */
  email: string | null;
  phone: string | null;
  role: 'admin' | 'member' | 'viewer';
  token_hash: Buffer;
  status: Generated<'pending' | 'accepted' | 'revoked' | 'expired'>;
  invited_by: string;
  expires_at: Timestamp;
  accepted_by: string | null;
  accepted_at: NullableTimestamp;
  revoked_by: string | null;
  revoked_at: NullableTimestamp;
  created_at: Timestamp;
  updated_at: Timestamp;
}

export interface AuditLogsTable {
  // bigint comes back from pg as a string.
  id: ColumnType<string, never, never>;
  organization_id: string | null;
  actor_type: 'user' | 'agent' | 'system' | 'platform_admin';
  actor_id: string | null;
  action: string;
  target_type: string | null;
  target_id: string | null;
  metadata: ColumnType<Record<string, unknown>, string | undefined, never>;
  request_id: string | null;
  created_at: ColumnType<Date, never, never>;
}

// numeric and bigint come back from pg as strings; inserts accept numbers.
type Numeric = ColumnType<string, number | string, number | string>;
type NullableNumeric = ColumnType<
  string | null,
  number | string | null | undefined,
  number | string | null
>;
type CatalogStatus = Generated<'active' | 'archived'>;

export interface TaxRatesTable {
  id: Generated<string>;
  organization_id: string;
  name: string;
  rate_basis_points: number;
  status: CatalogStatus;
  created_by: string;
  created_at: Timestamp;
  updated_at: Timestamp;
}

export interface ProductCategoriesTable {
  id: Generated<string>;
  organization_id: string;
  name: string;
  color: Generated<CategoryColor>;
  status: CatalogStatus;
  created_by: string;
  created_at: Timestamp;
  updated_at: Timestamp;
}

export interface SuppliersTable {
  id: Generated<string>;
  organization_id: string;
  name: string;
  phone: Generated<string>;
  notes: Generated<string>;
  status: CatalogStatus;
  created_by: string;
  created_at: Timestamp;
  updated_at: Timestamp;
}

export interface ProductsTable {
  kind: Generated<ProductKind>;
  open_price: Generated<boolean>;
  duration_minutes: number | null;
  wholesale_price: NullableNumeric;
  system_role: 'open_sale' | 'delivery_fee' | null;
  id: Generated<string>;
  organization_id: string;
  name: string;
  category_id: string | null;
  unit: Unit;
  sale_price: Numeric;
  purchase_price: NullableNumeric;
  tax_rate_id: string | null;
  barcode: string | null;
  track_stock: Generated<boolean>;
  low_stock_threshold: NullableNumeric;
  status: CatalogStatus;
  version: Generated<number>;
  photo_sha256: string | null;
  storefront_visible: Generated<boolean>;
  storefront_handle: string | null;
  storefront_description: Generated<string>;
  storefront_price_mode: Generated<'shown' | 'on_request'>;
  client_operation_id: string;
  created_by: string;
  created_at: Timestamp;
  updated_at: Timestamp;
}

export interface ProductUnitsTable {
  id: Generated<string>;
  organization_id: string;
  product_id: string;
  label: string;
  factor: Numeric;
  sale_price: NullableNumeric;
  allows_decimals: Generated<boolean>;
  barcode: string | null;
  status: CatalogStatus;
  version: Generated<number>;
  client_operation_id: string;
  created_by: string;
  created_at: Timestamp;
  updated_at: Timestamp;
}

export interface UnitTemplatesTable {
  id: Generated<string>;
  organization_id: string;
  label: string;
  stock_unit: Unit;
  factor: Numeric;
  allows_decimals: Generated<boolean>;
  status: CatalogStatus;
  client_operation_id: string;
  created_by: string;
  created_at: Timestamp;
  updated_at: Timestamp;
}

export interface ProductPhotosTable {
  organization_id: string;
  product_id: string;
  content_type: ProductPhotoType;
  data: Buffer;
  sha256: string;
  updated_by: string;
  updated_at: Timestamp;
}

export interface OrganizationLogosTable {
  organization_id: string;
  content_type: ShopLogoType;
  data: Buffer;
  sha256: string;
  updated_by: string;
  updated_at: Timestamp;
}

export interface OrganizationMarksTable {
  organization_id: string;
  kind: ShopMarkKind;
  content_type: ShopLogoType;
  data: Buffer;
  sha256: string;
  updated_by: string;
  updated_at: Timestamp;
}

export interface StockMovementsTable {
  id: Generated<string>;
  organization_id: string;
  product_id: string;
  kind: StockMovementKind;
  quantity: Numeric;
  counted_quantity: NullableNumeric;
  unit_cost: NullableNumeric;
  supplier_id: string | null;
  reason: string | null;
  sale_id: string | null;
  delivery_id: string | null;
  client_operation_id: string;
  created_by: string;
  occurred_at: Timestamp;
  created_at: ColumnType<Date, never, never>;
}

export interface CustomersTable {
  id: Generated<string>;
  organization_id: string;
  name: string;
  phone: Generated<string>;
  notes: Generated<string>;
  email: Generated<string>;
  address: Generated<string>;
  tax_id: Generated<string>;
  credit_limit: NullableNumeric;
  wholesale: Generated<boolean>;
  status: CatalogStatus;
  client_operation_id: string;
  created_by: string;
  created_at: Timestamp;
  updated_at: Timestamp;
}

export interface SalesTable {
  id: Generated<string>;
  organization_id: string;
  sale_number: number;
  customer_id: string | null;
  seller_id: string;
  status: Generated<'completed' | 'cancelled'>;
  subtotal: Numeric;
  discount: Numeric;
  total: Numeric;
  tax_total: Numeric;
  cash_received: NullableNumeric;
  change_given: NullableNumeric;
  client_operation_id: string;
  occurred_at: Timestamp;
  cancelled_at: NullableTimestamp;
  cancelled_by: string | null;
  cancel_reason: string | null;
  device_id: string | null;
  device_ticket: string | null;
  price_review: Generated<boolean>;
  stock_review: Generated<boolean>;
  synced_at: NullableTimestamp;
  created_at: ColumnType<Date, never, never>;
}

export interface DevicesTable {
  id: Generated<string>;
  organization_id: string;
  user_id: string;
  label: string;
  ticket_prefix: string;
  client_operation_id: string;
  last_synced_at: NullableTimestamp;
  revoked_at: NullableTimestamp;
  revoked_by: string | null;
  created_at: ColumnType<Date, never, never>;
}

export interface StockSuggestionDismissalsTable {
  organization_id: string;
  product_id: string;
  /** Null: never suggested again. */
  until: Date | null;
  dismissed_by: string;
  dismissed_at: Generated<Date>;
}

export interface SaleLinesTable {
  id: Generated<string>;
  organization_id: string;
  sale_id: string;
  position: number;
  product_id: string;
  label: string;
  unit: Unit;
  product_unit_id: string | null;
  unit_label: string | null;
  unit_factor: ColumnType<string, number | string | undefined, never>;
  base_quantity: ColumnType<string, never, never>;
  price_basis: ColumnType<
    'unit' | 'stock',
    'unit' | 'stock' | undefined,
    never
  >;
  unit_price: Numeric;
  quantity: Numeric;
  list_total: NullableNumeric;
  line_total: Numeric;
  tax_rate_basis_points: number | null;
  tax_amount: Numeric;
  unit_cost: NullableNumeric;
}

export interface SalePaymentsTable {
  id: Generated<string>;
  organization_id: string;
  sale_id: string;
  method: PaymentMethod;
  provider: MobileMoneyProvider | null;
  reference: string | null;
  amount: Numeric;
  from_order: Generated<boolean>;
}

export interface CustomerPaymentsTable {
  id: Generated<string>;
  organization_id: string;
  customer_id: string;
  method: 'cash' | 'mobile_money' | 'card';
  provider: MobileMoneyProvider | null;
  reference: string | null;
  amount: Numeric;
  client_operation_id: string;
  created_by: string;
  created_at: ColumnType<Date, never, never>;
}

// Dates are read back as text (no time-zone shift on calendar dates).
type CalendarDate = ColumnType<string, string, string>;
type NullableCalendarDate = ColumnType<
  string | null,
  string | null | undefined,
  string | null
>;
type Json<T> = ColumnType<T, string, string>;

/** Frozen when the order is taken (ADR-072). */
export interface StoredOrderLine {
  productId: string | null;
  label: string;
  unit: Unit;
  quantity: number;
  unitPrice: number;
  lineTotal: number;
  note: string;
  /** « Prix sur demande » from the storefront, set when accepted (ADR-075). */
  priceToSet?: boolean;
  /** The fabric of an outfit (ADR-087). */
  fabric?: OrderFabric | null;
  /** The shade of a colouring, and a service or not (ADR-089). */
  shade?: Shade | null;
  service?: boolean;
}

export interface OrdersTable {
  id: Generated<string>;
  organization_id: string;
  number: string;
  /** Null while « À confirmer » (ADR-075). */
  customer_id: string | null;
  status: Generated<OrderStatus>;
  lines: Json<StoredOrderLine[]>;
  items_total: Numeric;
  /** Read it as text (`due_on::text`): pg returns a Date. */
  due_on: ColumnType<Date, string, string>;
  due_time: string | null;
  fulfilment: 'pickup' | 'delivery';
  delivery_address: Generated<string>;
  delivery_landmark: Generated<string>;
  delivery_phone: Generated<string>;
  delivery_fee: ColumnType<
    string,
    number | string | undefined,
    number | string
  >;
  note: Generated<string>;
  sale_id: string | null;
  delivered_at: NullableTimestamp;
  cancelled_at: NullableTimestamp;
  cancelled_by: string | null;
  cancellation_reason: string | null;
  client_operation_id: string;
  /** Null for an order sent from the storefront. */
  created_by: string | null;
  source: Generated<'counter' | 'storefront'>;
  /** A meal (ADR-092): at a table, taken away, delivered. */
  service: MealService | null;
  requester_name: Generated<string>;
  requester_phone: Generated<string>;
  tracking_token_hash: string | null;
  /** Read only while « En préparation » (ADR-087). */
  workshop_step: 'cutting' | 'sewing' | null;
  /** Read it as text (`fitting_on::text`): pg returns a Date. */
  fitting_on: ColumnType<Date | null, string | null | undefined, string | null>;
  fitting_time: string | null;
  measurement_id: string | null;
  /** An appointment (ADR-089). */
  duration_minutes: number | null;
  staff_id: string | null;
  arrived_at: NullableTimestamp;
  quote_id: string | null;
  commission_basis_points: number | null;
  commission_amount: ColumnType<
    string | null,
    number | null | undefined,
    number | null
  >;
  created_at: Timestamp;
  updated_at: Timestamp;
}

/** Append-only (ADR-087). */
export interface CustomerMeasurementsTable {
  id: Generated<string>;
  organization_id: string;
  customer_id: string;
  measures: Json<Measures>;
  note: Generated<string>;
  client_operation_id: string;
  created_by: string;
  created_at: ColumnType<Date, never, never>;
}

/** Who serves in a salon (ADR-089). */
export interface StaffTable {
  id: Generated<string>;
  organization_id: string;
  name: string;
  commission_basis_points: number;
  status: Generated<'active' | 'archived'>;
  client_operation_id: string;
  created_by: string;
  created_at: Generated<Date>;
  updated_at: Generated<Date>;
}

export interface OrderDeliveriesTable {
  id: Generated<string>;
  organization_id: string;
  order_id: string;
  number: number;
  status: Generated<DeliveryStatus>;
  planned_on: CalendarDate;
  lines: Json<{ key: string; quantity: number }[]>;
  note: Generated<string>;
  receiver_name: Generated<string>;
  signature: ColumnType<
    Signature | null,
    string | null | undefined,
    string | null
  >;
  delivered_at: NullableTimestamp;
  delivered_by: string | null;
  client_operation_id: string;
  created_by: string;
  created_at: Timestamp;
  updated_at: Timestamp;
}

export interface WorksiteSettingsTable {
  organization_id: string;
  recipes: Json<WorksiteSettingsDto['recipes']>;
  updated_by: string;
  created_at: Timestamp;
  updated_at: Timestamp;
}

/** One phone of the shop, by its IMEI (ADR-091). */
export interface HandsetsTable {
  id: Generated<string>;
  organization_id: string;
  product_id: string;
  imei: string;
  condition: HandsetCondition;
  origin: Generated<string>;
  removed_at: NullableTimestamp;
  passport_token_hash: string;
  client_operation_id: string;
  created_by: string;
  created_at: Timestamp;
  updated_at: Timestamp;
}

export interface HandsetSalesTable {
  id: Generated<string>;
  organization_id: string;
  handset_id: string;
  sale_id: string;
  sold_on: CalendarDate;
  warranty_months: number;
  warranty_until: ColumnType<Date | null, string | null, string | null>;
  installments: Json<InstallmentDto[]>;
  ended_at: NullableTimestamp;
  created_at: Timestamp;
}

/** Append-only (ADR-091). */
export interface HandsetEventsTable {
  id: Generated<string>;
  organization_id: string;
  handset_id: string;
  kind: 'check' | 'work';
  points: ColumnType<CheckPoint[] | null, string | null, never>;
  label: Generated<string>;
  client_operation_id: string;
  created_by: string;
  created_at: ColumnType<Date, never, never>;
}

export interface OrderRepairsTable {
  organization_id: string;
  order_id: string;
  device: string;
  imei: string | null;
  problem: Generated<string>;
  accessories: Json<RepairAccessory[]>;
  backup: boolean | null;
  technician: Generated<string>;
  step: 'diagnosis' | 'repair' | null;
  under_warranty: Generated<boolean>;
  accepted_total: ColumnType<
    string | null,
    number | null | undefined,
    number | null
  >;
  accepted_at: NullableTimestamp;
  accepted_by: 'link' | 'shop' | null;
  created_at: Timestamp;
  updated_at: Timestamp;
}

export interface PharmacySettingsTable {
  organization_id: string;
  shelf_rows: number;
  shelf_columns: number;
  alert_days: number;
  pharmacists: string[];
  updated_by: string;
  created_at: Timestamp;
  updated_at: Timestamp;
}

export interface ProductLotsTable {
  id: Generated<string>;
  organization_id: string;
  product_id: string;
  code: string;
  /** A date: read it with `::text`. */
  expires_on: string;
  place: string | null;
  front: Generated<boolean>;
  supplier_id: string | null;
  created_by: string;
  created_at: Timestamp;
  updated_at: Timestamp;
}

/** Append-only (ADR-094). */
export interface LotCountsTable {
  id: Generated<string>;
  organization_id: string;
  product_id: string;
  kind: 'received' | 'counted' | 'withdrawn';
  stock: Numeric;
  loose: Numeric;
  levels: ColumnType<Record<string, number>, string, never>;
  client_operation_id: string | null;
  created_by: string;
  created_at: ColumnType<Date, never, never>;
}

export interface InsurersTable {
  organization_id: string;
  customer_id: string;
  coverage_percent: number;
  created_by: string;
  created_at: Timestamp;
  updated_at: Timestamp;
}

export interface PrescriptionsTable {
  id: Generated<string>;
  organization_id: string;
  customer_id: string;
  prescriber: Generated<string>;
  prescribed_on: string | null;
  lines: ColumnType<{ productId: string; quantity: number }[], string, string>;
  insurer_id: string | null;
  coverage_percent: Generated<number>;
  policy_number: Generated<string>;
  version: Generated<number>;
  verified_by: string | null;
  verified_at: NullableTimestamp;
  sale_id: string | null;
  cancelled_at: NullableTimestamp;
  client_operation_id: string;
  created_by: string;
  created_at: Timestamp;
  updated_at: Timestamp;
}

export interface PrescriptionPhotosTable {
  id: Generated<string>;
  organization_id: string;
  prescription_id: string;
  content_type: ProductPhotoType;
  /** Null once removed. */
  data: Buffer | null;
  sha256: string;
  created_by: string;
  created_at: ColumnType<Date, never, never>;
  removed_at: NullableTimestamp;
}

export interface InsuranceClaimsTable {
  organization_id: string;
  sale_id: string;
  prescription_id: string;
  insurer_id: string;
  amount: Numeric;
  settled_at: NullableTimestamp;
  settled_by: string | null;
  created_at: Timestamp;
  updated_at: Timestamp;
}

export interface SchoolSettingsTable {
  organization_id: string;
  start_month: number;
  months: number;
  due_day: number;
  updated_by: string;
  created_at: Timestamp;
  updated_at: Timestamp;
}

export interface SchoolClassesTable {
  id: Generated<string>;
  organization_id: string;
  name: string;
  section: SchoolSection;
  monthly_fee: Numeric;
  registration_fee: Numeric;
  position: Generated<number>;
  archived_at: NullableTimestamp;
  created_by: string;
  created_at: Timestamp;
  updated_at: Timestamp;
}

export interface StudentsTable {
  id: Generated<string>;
  organization_id: string;
  customer_id: string;
  first_name: string;
  last_name: string;
  created_by: string;
  created_at: Timestamp;
  updated_at: Timestamp;
}

/** A child in a class, for one school year (ADR-093). */
export interface EnrollmentsTable {
  id: Generated<string>;
  organization_id: string;
  student_id: string;
  class_id: string;
  school_year: number;
  status: Generated<'pending' | 'active' | 'cancelled'>;
  monthly_fee: Numeric;
  registration_fee: Numeric;
  /** Read the months as text: pg returns a Date. */
  first_month: ColumnType<Date, string, string>;
  last_month: ColumnType<Date | null, string | null | undefined, string | null>;
  client_operation_id: string;
  created_by: string;
  created_at: Timestamp;
  updated_at: Timestamp;
}

export interface SchoolPaymentsTable {
  id: Generated<string>;
  organization_id: string;
  sale_id: string;
  enrollment_id: string;
  month: ColumnType<Date | null, string | null, never>;
  amount: Numeric;
  price: Numeric;
  created_at: Timestamp;
}

export interface SchoolPromisesTable {
  id: Generated<string>;
  organization_id: string;
  customer_id: string;
  sale_id: string;
  amount: Numeric;
  due_on: ColumnType<Date, string, never>;
  created_at: Timestamp;
}

export interface SchoolRollCallsTable {
  organization_id: string;
  class_id: string;
  day: ColumnType<Date, string, never>;
  absent: Json<string[]>;
  pupils: number;
  taken_by: string;
  created_at: Timestamp;
  updated_at: Timestamp;
}

export interface SchoolRemindersTable {
  id: Generated<string>;
  organization_id: string;
  customer_id: string;
  created_by: string;
  created_at: Timestamp;
}

export interface DiningTablesTable {
  id: Generated<string>;
  organization_id: string;
  name: string;
  seats: Generated<number>;
  shape: Generated<TableShape>;
  position: Generated<number>;
  archived_at: NullableTimestamp;
  created_by: string;
  created_at: Timestamp;
  updated_at: Timestamp;
}

export interface StoredRecipeLine {
  productId: string;
  quantity: number;
  /** Purchase price the day the recipe was written. */
  unitCost: number | null;
}

/** What a product of the card adds (ADR-092). */
export interface DishesTable {
  organization_id: string;
  product_id: string;
  on_menu: Generated<boolean>;
  minutes: number | null;
  spicy: Generated<boolean>;
  sides: Json<string[]>;
  recipe: Json<StoredRecipeLine[]>;
  /** The day of `portions` and `finished`; read it as text. */
  menu_day: ColumnType<Date | null, string | null | undefined, string | null>;
  portions: number | null;
  finished: Generated<boolean>;
  created_at: Timestamp;
  updated_at: Timestamp;
}

export interface OrderMealsTable {
  organization_id: string;
  order_id: string;
  table_id: string | null;
  guests: number | null;
  bill_asked_at: NullableTimestamp;
  released_at: NullableTimestamp;
  created_at: Timestamp;
  updated_at: Timestamp;
}

export interface StoredTicketLine extends StoredOrderLine {
  productId: string;
  spice: SpiceLevel | null;
  side: string;
  /** Taken off: kept, no longer cooked nor paid. */
  removed?: { by: string; at: string };
}

export interface KitchenTicketsTable {
  id: Generated<string>;
  organization_id: string;
  order_id: string;
  position: number;
  lines: Json<StoredTicketLine[]>;
  minutes: number;
  sent_at: Timestamp;
  ready_at: NullableTimestamp;
  served_at: NullableTimestamp;
  voided_at: NullableTimestamp;
  client_operation_id: string;
  created_by: string;
  created_at: Timestamp;
  updated_at: Timestamp;
}

export interface RestaurantSettingsTable {
  organization_id: string;
  dish_minutes: number;
  warn_minutes: number;
  updated_by: string;
  created_at: Timestamp;
  updated_at: Timestamp;
}

export interface TelephonySettingsTable {
  organization_id: string;
  fault_prices: Json<Partial<Record<RepairFault, number>>>;
  labour: ColumnType<string | null, number | null, number | null>;
  warranty_months: Generated<number>;
  max_installments: Generated<number>;
  updated_by: string;
  created_at: Timestamp;
  updated_at: Timestamp;
}

export interface SalonSettingsTable {
  organization_id: string;
  opens_at: Generated<string>;
  closes_at: Generated<string>;
  return_after_weeks: Generated<number>;
  loyalty_visits: number | null;
  loyalty_reward: Generated<string>;
  updated_by: string;
  created_at: Generated<Date>;
  updated_at: Generated<Date>;
}

export interface OrderPhotosTable {
  id: Generated<string>;
  organization_id: string;
  order_id: string;
  content_type: ProductPhotoType;
  /** Null once removed. */
  data: Buffer | null;
  sha256: string;
  created_by: string;
  created_at: ColumnType<Date, never, never>;
  removed_at: NullableTimestamp;
}

/** Append-only (ADR-087). */
export interface OrderEventsTable {
  id: Generated<string>;
  organization_id: string;
  order_id: string;
  step: WorkshopStep;
  created_by: string;
  created_at: ColumnType<Date, never, never>;
}

export interface OrderPaymentsTable {
  id: Generated<string>;
  organization_id: string;
  order_id: string;
  kind: 'deposit' | 'refund';
  method: 'cash' | 'mobile_money' | 'card';
  provider: MobileMoneyProvider | null;
  reference: string | null;
  amount: Numeric;
  client_operation_id: string;
  created_by: string;
  created_at: Timestamp;
}

export interface DocumentSequencesTable {
  organization_id: string;
  kind: 'quote' | 'invoice' | 'credit_note' | 'expense' | 'order';
  year: number;
  next_number: Generated<number>;
}

export interface QuotesTable {
  id: Generated<string>;
  organization_id: string;
  number: string;
  customer_id: string;
  status: Generated<QuoteStatus>;
  issue_date: CalendarDate;
  valid_until: CalendarDate;
  lines: Json<DocumentLine[]>;
  notes: Generated<string>;
  subject: Generated<string>;
  subtotal: Numeric;
  discount: Numeric;
  total: Numeric;
  tax_total: Numeric;
  client_operation_id: string;
  created_by: string;
  created_at: Timestamp;
  updated_at: Timestamp;
}

export interface InvoicesTable {
  id: Generated<string>;
  organization_id: string;
  kind: Generated<'invoice' | 'credit_note'>;
  number: string | null;
  status: Generated<InvoiceStatus>;
  customer_id: string;
  quote_id: string | null;
  sale_id: string | null;
  credit_for_id: string | null;
  issue_date: NullableCalendarDate;
  due_date: NullableCalendarDate;
  lines: Json<DocumentLine[]>;
  notes: Generated<string>;
  subtotal: Numeric;
  discount: Numeric;
  total: Numeric;
  tax_total: Numeric;
  issued_at: NullableTimestamp;
  issued_by: string | null;
  cancelled_at: NullableTimestamp;
  cancelled_by: string | null;
  cancel_reason: string | null;
  client_operation_id: string;
  created_by: string;
  created_at: Timestamp;
  updated_at: Timestamp;
}

export interface InvoicePaymentsTable {
  id: Generated<string>;
  organization_id: string;
  invoice_id: string;
  method: InvoicePaymentMethod;
  provider: MobileMoneyProvider | null;
  reference: string | null;
  amount: Numeric;
  paid_on: CalendarDate;
  from_sale: Generated<boolean>;
  client_operation_id: string;
  created_by: string;
  created_at: ColumnType<Date, never, never>;
}

export interface CashAccountsTable {
  id: Generated<string>;
  organization_id: string;
  kind: 'cash' | 'mobile_money' | 'bank';
  provider: MobileMoneyProvider | null;
  name: string;
  opening_balance: ColumnType<
    string,
    number | string | undefined,
    number | string
  >;
  created_at: ColumnType<Date, never, never>;
  updated_at: ColumnType<Date, never, never>;
}

export interface ExpenseCategoriesTable {
  id: Generated<string>;
  organization_id: string;
  name: string;
  account_code: string;
  status: Generated<'active' | 'archived'>;
  created_at: ColumnType<Date, never, never>;
  updated_at: ColumnType<Date, never, never>;
}

export interface ExpensesTable {
  id: Generated<string>;
  organization_id: string;
  number: string;
  category_id: string;
  cash_account_id: string;
  label: string;
  amount: Numeric;
  occurred_on: CalendarDate;
  status: Generated<'recorded' | 'cancelled'>;
  cancelled_at: NullableTimestamp;
  cancelled_by: string | null;
  cancel_reason: string | null;
  client_operation_id: string;
  created_by: string;
  created_at: ColumnType<Date, never, never>;
}

export interface CashTransfersTable {
  id: Generated<string>;
  organization_id: string;
  from_account_id: string;
  to_account_id: string;
  amount: Numeric;
  occurred_on: CalendarDate;
  note: Generated<string>;
  client_operation_id: string;
  created_by: string;
  created_at: ColumnType<Date, never, never>;
}

export interface CashClosingsTable {
  id: Generated<string>;
  organization_id: string;
  cash_account_id: string;
  day: CalendarDate;
  expected_amount: Numeric;
  counted_amount: Numeric;
  difference: Numeric;
  note: Generated<string>;
  client_operation_id: string;
  closed_by: string;
  created_at: ColumnType<Date, never, never>;
}

export interface ExpenseReceiptsTable {
  organization_id: string;
  expense_id: string;
  content_type: ProductPhotoType;
  data: Buffer;
  sha256: string;
  updated_by: string;
  updated_at: Timestamp;
}

export interface PlansTable {
  key: string;
  name: string;
  monthly_price: Numeric;
  currency: string;
  /** Null: no limit (ADR-033). */
  max_products: number | null;
  max_members: number;
  max_devices: number;
  position: number;
  /** Null: twelve months at the monthly price (ADR-073). */
  yearly_price: Numeric | null;
  created_at: ColumnType<Date, never, never>;
  updated_at: ColumnType<Date, never, never>;
}

export interface SubscriptionsTable {
  organization_id: string;
  plan_key: string;
  started_at: ColumnType<Date, never, never>;
  updated_at: ColumnType<Date, never, never>;
  changed_by: string | null;
  period: Generated<'month' | 'year'>;
  current_period_end: NullableTimestamp;
  auto_renew: Generated<boolean>;
  lifetime: Generated<boolean>;
  lifetime_granted_by: string | null;
  lifetime_granted_at: NullableTimestamp;
}

export interface SubscriptionInvoicesTable {
  id: Generated<string>;
  organization_id: string;
  plan_key: string;
  period: 'month' | 'year';
  amount: Numeric;
  currency: string;
  period_start: Timestamp;
  period_end: Timestamp;
  status: Generated<'pending' | 'paid' | 'cancelled'>;
  due_at: Timestamp;
  issued_by: string | null;
  paid_at: NullableTimestamp;
  paid_by: string | null;
  note: Generated<string>;
  created_at: Generated<Date>;
  updated_at: Generated<Date>;
}

export interface PlanChangeRequestsTable {
  id: Generated<string>;
  organization_id: string;
  plan_key: string;
  status: Generated<'pending' | 'cancelled' | 'done' | 'rejected'>;
  period: Generated<'month' | 'year'>;
  requested_by: string;
  created_at: ColumnType<Date, never, never>;
  resolved_at: NullableTimestamp;
  resolved_by: string | null;
  resolution_note: Generated<string>;
}

export interface PlatformAdminsTable {
  user_id: string;
  note: Generated<string>;
  created_at: ColumnType<Date, never, never>;
}

export interface PlatformShopAccessesTable {
  id: Generated<string>;
  organization_id: string;
  admin_id: string;
  reason: string;
  opened_at: ColumnType<Date, never, never>;
  closed_at: NullableTimestamp;
}

export interface PlatformSettingsTable {
  id: Generated<boolean>;
  rejection_alert_basis_points: number;
  quota_alert_basis_points: number;
  silent_device_days: number;
  payment_wave_number: string | null;
  payment_orange_money_number: string | null;
  pin_max_failures: number;
  pin_lock_minutes: number;
  passkey_challenge_seconds: number;
  storefront_max_orders_per_ip_hour: number;
  storefront_max_orders_per_phone_day: number;
  storefront_max_pending_per_phone: number;
  storefront_declined_retention_days: number;
  subscription_grace_days: Generated<number>;
  session_idle_minutes: Generated<number>;
  login_ad_rotation_seconds: Generated<number>;
  login_ad_max_shown: Generated<number>;
  updated_at: ColumnType<Date, never, never>;
}

export interface LoginAdsTable {
  id: Generated<string>;
  title: string;
  body: Generated<string>;
  link_url: string | null;
  link_label: Generated<string>;
  starts_on: NullableCalendarDate;
  ends_on: NullableCalendarDate;
  active: Generated<boolean>;
  position: Generated<number>;
  image_sha256: string | null;
  archived_at: NullableTimestamp;
  created_by: string;
  updated_by: string;
  created_at: Timestamp;
  updated_at: Timestamp;
}

export interface LoginAdImagesTable {
  ad_id: string;
  content_type: ProductPhotoType;
  data: Buffer;
  sha256: string;
  updated_by: string;
  updated_at: Timestamp;
}

export interface StorefrontSlugsTable {
  slug: string;
  organization_id: string;
  is_current: Generated<boolean>;
  created_at: Generated<Date>;
}

export interface StorefrontDailyStatsTable {
  organization_id: string;
  day: ColumnType<Date, string, string>;
  visits: Generated<number>;
  orders_sent: Generated<number>;
  orders_accepted: Generated<number>;
}

export interface StorefrontOrderLimitsTable {
  key: string;
  count: number;
  window_started_at: Generated<Date>;
}

export interface PasskeysTable {
  id: Generated<string>;
  user_id: string;
  credential_id: string;
  public_key: Buffer;
  sign_count: ColumnType<string, number, number>;
  transports: Generated<string[]>;
  device_label: Generated<string>;
  phone: string;
  sealed_password: string;
  created_at: Generated<Date>;
  last_used_at: Date | null;
  revoked_at: Date | null;
  revoked_reason: 'by_user' | 'pin_reset' | 'password_changed' | null;
}

export interface PasskeyChallengesTable {
  id: Generated<string>;
  purpose: 'register' | 'sign_in';
  user_id: string | null;
  challenge: string;
  created_at: Generated<Date>;
  expires_at: Date;
  used_at: Date | null;
}

export interface PhoneSignInFailuresTable {
  phone: string;
  failures: Generated<number>;
  locked_until: NullableTimestamp;
  last_failed_at: Timestamp;
}

export interface SyncBatchesTable {
  id: Generated<string>;
  organization_id: string;
  device_id: string;
  user_id: string;
  accepted: number;
  duplicates: number;
  rejected: number;
  received_at: ColumnType<Date, never, never>;
}

export interface DeviceUsersTable {
  organization_id: string;
  device_id: string;
  user_id: string;
  first_seen_at: ColumnType<Date, never, never>;
}

export interface SyncRejectionsTable {
  id: Generated<string>;
  organization_id: string;
  batch_id: string;
  client_operation_id: string;
  operation_type: 'sale' | 'customer' | 'stock_correction';
  code: string;
  message: string;
  created_at: ColumnType<Date, never, never>;
}

export interface FeedbackTable {
  id: Generated<string>;
  organization_id: string;
  author_id: string;
  kind: 'problem' | 'idea' | 'question';
  message: string;
  page: Generated<string>;
  status: Generated<'new' | 'read' | 'done'>;
  answer: Generated<string>;
  answered_at: NullableTimestamp;
  answered_by: string | null;
  client_operation_id: string;
  created_at: ColumnType<Date, never, never>;
}

export interface NotificationsTable {
  id: Generated<string>;
  organization_id: string;
  recipient_id: string;
  category: NotificationCategory;
  kind: string;
  severity: Generated<NotificationSeverity>;
  title: string;
  body: Generated<string>;
  link: string | null;
  group_key: string;
  occurrences: Generated<number>;
  data: Json<Record<string, unknown>>;
  push_status: Generated<'none' | 'pending' | 'sent' | 'failed'>;
  read_at: NullableTimestamp;
  created_at: ColumnType<Date, never, never>;
  updated_at: ColumnType<Date, never, never>;
}

export interface NotificationPreferencesTable {
  organization_id: string;
  user_id: string;
  category: NotificationCategory;
  enabled: boolean;
  push: boolean;
  updated_at: ColumnType<Date, never, never>;
}

export interface PushSubscriptionsTable {
  id: Generated<string>;
  user_id: string;
  endpoint: string;
  p256dh: string;
  auth: string;
  label: Generated<string>;
  failure_count: Generated<number>;
  last_success_at: NullableTimestamp;
  disabled_at: NullableTimestamp;
  created_at: ColumnType<Date, never, never>;
  updated_at: ColumnType<Date, never, never>;
}

export interface Database {
  'app.passkeys': PasskeysTable;
  'app.passkey_challenges': PasskeyChallengesTable;
  'app.user_profiles': UserProfilesTable;
  'app.organizations': OrganizationsTable;
  'app.organization_memberships': OrganizationMembershipsTable;
  'app.organization_invitations': OrganizationInvitationsTable;
  'app.audit_logs': AuditLogsTable;
  'app.tax_rates': TaxRatesTable;
  'app.product_categories': ProductCategoriesTable;
  'app.suppliers': SuppliersTable;
  'app.products': ProductsTable;
  'app.product_units': ProductUnitsTable;
  'app.unit_templates': UnitTemplatesTable;
  'app.product_photos': ProductPhotosTable;
  'app.organization_logos': OrganizationLogosTable;
  'app.organization_marks': OrganizationMarksTable;
  'app.stock_movements': StockMovementsTable;
  'app.stock_suggestion_dismissals': StockSuggestionDismissalsTable;
  'app.customers': CustomersTable;
  'app.sales': SalesTable;
  'app.sale_lines': SaleLinesTable;
  'app.sale_payments': SalePaymentsTable;
  'app.customer_payments': CustomerPaymentsTable;
  'app.devices': DevicesTable;
  'app.device_users': DeviceUsersTable;
  'app.document_sequences': DocumentSequencesTable;
  'app.orders': OrdersTable;
  'app.customer_measurements': CustomerMeasurementsTable;
  'app.order_events': OrderEventsTable;
  'app.order_photos': OrderPhotosTable;
  'app.staff': StaffTable;
  'app.salon_settings': SalonSettingsTable;
  'app.order_deliveries': OrderDeliveriesTable;
  'app.worksite_settings': WorksiteSettingsTable;
  'app.handsets': HandsetsTable;
  'app.handset_sales': HandsetSalesTable;
  'app.handset_events': HandsetEventsTable;
  'app.order_repairs': OrderRepairsTable;
  'app.telephony_settings': TelephonySettingsTable;
  'app.pharmacy_settings': PharmacySettingsTable;
  'app.product_lots': ProductLotsTable;
  'app.lot_counts': LotCountsTable;
  'app.insurers': InsurersTable;
  'app.prescriptions': PrescriptionsTable;
  'app.prescription_photos': PrescriptionPhotosTable;
  'app.insurance_claims': InsuranceClaimsTable;
  'app.school_settings': SchoolSettingsTable;
  'app.school_classes': SchoolClassesTable;
  'app.students': StudentsTable;
  'app.enrollments': EnrollmentsTable;
  'app.school_payments': SchoolPaymentsTable;
  'app.school_promises': SchoolPromisesTable;
  'app.school_roll_calls': SchoolRollCallsTable;
  'app.school_reminders': SchoolRemindersTable;
  'app.dining_tables': DiningTablesTable;
  'app.dishes': DishesTable;
  'app.order_meals': OrderMealsTable;
  'app.kitchen_tickets': KitchenTicketsTable;
  'app.restaurant_settings': RestaurantSettingsTable;
  'app.storefront_slugs': StorefrontSlugsTable;
  'app.storefront_daily_stats': StorefrontDailyStatsTable;
  'app.storefront_order_limits': StorefrontOrderLimitsTable;
  'app.order_payments': OrderPaymentsTable;
  'app.quotes': QuotesTable;
  'app.invoices': InvoicesTable;
  'app.invoice_payments': InvoicePaymentsTable;
  'app.cash_accounts': CashAccountsTable;
  'app.expense_categories': ExpenseCategoriesTable;
  'app.expenses': ExpensesTable;
  'app.cash_transfers': CashTransfersTable;
  'app.cash_closings': CashClosingsTable;
  'app.expense_receipts': ExpenseReceiptsTable;
  'app.plans': PlansTable;
  'app.subscriptions': SubscriptionsTable;
  'app.plan_change_requests': PlanChangeRequestsTable;
  'app.subscription_invoices': SubscriptionInvoicesTable;
  'app.platform_admins': PlatformAdminsTable;
  'app.platform_shop_accesses': PlatformShopAccessesTable;
  'app.platform_settings': PlatformSettingsTable;
  'app.login_ads': LoginAdsTable;
  'app.login_ad_images': LoginAdImagesTable;
  'app.phone_sign_in_failures': PhoneSignInFailuresTable;
  'app.sync_batches': SyncBatchesTable;
  'app.sync_rejections': SyncRejectionsTable;
  'app.feedback': FeedbackTable;
  'app.notifications': NotificationsTable;
  'app.notification_preferences': NotificationPreferencesTable;
  'app.push_subscriptions': PushSubscriptionsTable;
}
