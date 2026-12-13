import type { PgColumn, PgTable } from 'drizzle-orm/pg-core';
import * as schema from '../../src/db/schema.js';
import type { Role } from '../../src/users/roles.js';
import {
  createBuilding,
  createCarrier,
  createCarrierInvoice,
  createClient,
  createItem,
  createOrder,
  createOrderItem,
  createShipmentFor,
  createShippingAddress,
  createUser,
  createWarehouse,
} from '../../src/db/test/helpers.js';

type SoftDeletable = PgTable & { id: PgColumn; deletedAt: PgColumn };

/** One CRUD resource: how to reach it, how to build valid bodies for it, what to patch. */
export type Resource = {
  path: string;
  /** What the automatic status-change log records as entityType. */
  entityType: string;
  table: SoftDeletable;
  /** Rows per page when ?page is the only query parameter. */
  pageSize: number;
  /** Creates the rows this resource points at; returns a body factory (n keeps unique keys unique). */
  setup: () => Promise<(n: number) => Record<string, unknown>>;
  /** A valid partial update; append-only resources have none. */
  patch?: Record<string, unknown>;
  /** Rows can be added and read, never changed or removed. */
  appendOnly?: true;
  /** There is no delete route. */
  noRemove?: true;
  /** The status-change log doesn't log itself. */
  logsWrites?: false;
  /** Roles allowed to create, update and delete. Left out, any signed-in user may. */
  writeRoles?: readonly Role[];
  /** Roles allowed to read, when not every signed-in user may. */
  readRoles?: readonly Role[];
  /** What a delete must say for itself, such as its reason. */
  removeBody?: Record<string, unknown>;
  /** What a created row must hold, when the row isn't the body itself: an invoice is made from an order and returned in full. */
  created?: (body: Record<string, unknown>) => Record<string, unknown>;
};

/** The configuration resources are edited from the Configuration page's sections. */
const CONFIGURATION_WRITERS: readonly Role[] = ['Warehouse Management', 'Operations Management'];

const CLIENT_WRITERS: readonly Role[] = [
  'Operations Management',
  'Customer Service',
  'Accounting Operations',
  'Accounting Management',
];

const CARRIER_WRITERS: readonly Role[] = ['Operations Management', 'Dispatcher'];

/** Who reads invoices, and who of them writes. */
const FINANCIAL_READERS: readonly Role[] = ['Operations Management', 'Accounting Operations', 'Accounting Management'];
const FINANCIAL_WRITERS: readonly Role[] = ['Accounting Operations', 'Accounting Management'];

/** The operations department, who may change documents. Every role may read them. */
const DOCUMENT_ROLES: readonly Role[] = [
  'Operations Management',
  'Warehouse Management',
  'Warehouse',
  'Dispatcher',
  'Customer Service',
];

/** Who sees and adds orders. */
const ORDER_ROLES: readonly Role[] = ['Operations Management', 'Dispatcher', 'Customer Service'];

const code = (prefix: string, n: number) => `${prefix}${String(n).padStart(2, '0')}`;
const at = '2027-01-10T00:00:00.000Z';

export const resources: Resource[] = [
  {
    path: 'clients',
    entityType: 'client',
    table: schema.clients as SoftDeletable,
    pageSize: 20,
    setup: async () => (n) => ({
      name: `Client ${n}`,
      address: '1 Billing St',
      city: 'Reno',
      state: 'NV',
      zip: '89502',
      billingContact: { name: 'Bill', email: 'bill@c.test', phone: '555-0100' },
      shippingContact: { name: 'Ship', email: 'ship@c.test', phone: '555-0101' },
    }),
    patch: { name: 'Renamed client' },
    writeRoles: CLIENT_WRITERS,
    noRemove: true,
  },
  {
    path: 'carriers',
    entityType: 'carrier',
    table: schema.carriers as SoftDeletable,
    pageSize: 20,
    setup: async () => (n) => ({
      name: `Carrier ${n}`,
      scac: 'ABCD',
      contactName: 'Casey',
      contactPhone: '555-0102',
      contactEmail: 'casey@carrier.test',
      fmcsaNumber: `${1000000 + n}`,
      fmcsaType: 'usdot',
      serviceLevels: ['Standard'],
    }),
    patch: { serviceLevels: ['Standard', 'Express'] },
    writeRoles: CARRIER_WRITERS,
    noRemove: true,
  },
  {
    path: 'orders',
    entityType: 'order',
    table: schema.orders as SoftDeletable,
    pageSize: 10,
    setup: async () => {
      const client = await createClient();
      const address = await createShippingAddress(client.id);
      const item = await createItem(client.id);
      return () => ({
        clientId: client.id,
        deliveryAddressId: address.id,
        requestedDeliveryAt: at,
        items: [{ itemId: item.id, quantity: 5 }],
      });
    },
    patch: { status: 'flagged' },
    writeRoles: ORDER_ROLES,
    readRoles: [...ORDER_ROLES, 'Accounting Operations', 'Accounting Management'],
    removeBody: { reason: 'Entered by mistake' },
  },
  {
    path: 'shipments',
    entityType: 'shipment',
    table: schema.shipments as SoftDeletable,
    pageSize: 10,
    setup: async () => {
      const client = await createClient();
      const address = await createShippingAddress(client.id);
      const item = await createItem(client.id);
      const order = await createOrder(client.id, { deliveryAddressId: address.id });
      await createOrderItem(order.id, item.id, 100);
      return () => ({ orderId: order.id, itemId: item.id, itemCount: 2, mode: 'Road FTL' });
    },
    patch: { status: 'in transit' },
    writeRoles: ['Operations Management', 'Dispatcher'],
    removeBody: { reason: 'Planned in error' },
  },
  {
    path: 'carrier-invoices',
    entityType: 'carrier-invoice',
    table: schema.carrierInvoices as SoftDeletable,
    pageSize: 10,
    setup: async () => {
      const carrier = await createCarrier();
      return (n) => ({ carrierId: carrier.id, invoiceNumber: `CI-${n}`, amount: 500, deadline: '2027-01-01T12:00:00Z' });
    },
    created: (body) => ({ invoiceNumber: body.invoiceNumber, carrier: { id: body.carrierId }, amount: '500.00' }),
    patch: { status: 'flagged' },
    writeRoles: FINANCIAL_WRITERS,
    readRoles: FINANCIAL_READERS,
    removeBody: { reason: 'Entered twice' },
  },
  {
    path: 'invoices',
    entityType: 'invoice',
    table: schema.invoices as SoftDeletable,
    pageSize: 10,
    setup: async () => {
      // Each invoice is for an order of its own, billed by a carrier invoice.
      const client = await createClient();
      const address = await createShippingAddress(client.id);
      const item = await createItem(client.id);
      const carrier = await createCarrier();
      const bill = await createCarrierInvoice(carrier.id, { amount: '1000.00' });
      const orders = await Promise.all(
        Array.from({ length: 15 }, async () => {
          const order = await createOrder(client.id, { deliveryAddressId: address.id });
          await createShipmentFor(order, item.id, { carrierId: carrier.id, carrierInvoiceId: bill.id });
          return order;
        }),
      );
      return (n) => ({ orderId: orders[(n - 1) % orders.length].id });
    },
    created: (body) => ({ order: { id: body.orderId } }),
    // A status that changes nothing else; sending or paying an invoice notes when it happened.
    patch: { status: 'flagged' },
    writeRoles: FINANCIAL_WRITERS,
    readRoles: FINANCIAL_READERS,
    removeBody: { reason: 'Entered twice' },
  },
  {
    path: 'documents',
    entityType: 'document',
    table: schema.documents as SoftDeletable,
    pageSize: 10,
    setup: async () => {
      const carrier = await createCarrier();
      return () => ({ type: 'carrier insurance', carrierId: carrier.id, status: 'requested' });
    },
    patch: { status: 'flagged' },
    writeRoles: DOCUMENT_ROLES,
    removeBody: { reason: 'Entered by mistake' },
  },
  {
    path: 'items',
    entityType: 'item',
    table: schema.items as SoftDeletable,
    pageSize: 50,
    setup: async () => {
      const client = await createClient();
      return (n) => ({
        clientId: client.id,
        sku: `SKU-${n}`,
        stock: 10,
        name: 'Steel pipe',
        container: 'alone',
        weightLbs: '25.00',
        lengthIn: '120.00',
        widthIn: '4.00',
        heightIn: '4.00',
        cost: '40.00',
      });
    },
    patch: { stock: 5 },
    writeRoles: CONFIGURATION_WRITERS,
  },
  {
    path: 'shipping-addresses',
    entityType: 'shipping-address',
    table: schema.shippingAddresses as SoftDeletable,
    pageSize: 50,
    setup: async () => {
      const client = await createClient();
      return () => ({ clientId: client.id, address: '9 Dock Rd', city: 'Reno', state: 'NV', zip: '89501' });
    },
    patch: { nickname: 'Main dock' },
  },
  {
    path: 'warehouse-codes',
    entityType: 'warehouse-code',
    table: schema.warehouseCodes as SoftDeletable,
    pageSize: 50,
    setup: async () => {
      const manager = await createUser();
      return (n) => ({
        code: code('WH', n),
        name: `Site ${n}`,
        managerId: manager.id,
        phone: '555-0103',
        address: '5 Depot Way',
        city: 'Reno',
        state: 'NV',
        zip: '89502',
        timezone: 'America/Los_Angeles',
      });
    },
    patch: { phone: '555-0199' },
    writeRoles: CONFIGURATION_WRITERS,
  },
  {
    path: 'building-codes',
    entityType: 'building-code',
    table: schema.buildingCodes as SoftDeletable,
    pageSize: 50,
    setup: async () => {
      const warehouse = await createWarehouse();
      return (n) => ({ code: code('BA', n), warehouseId: warehouse.id, name: `Building ${n}`, type: 'storage' });
    },
    patch: { type: 'transport' },
    writeRoles: CONFIGURATION_WRITERS,
  },
  {
    path: 'item-locations',
    entityType: 'item-location',
    table: schema.itemLocations as SoftDeletable,
    pageSize: 50,
    setup: async () => {
      const building = await createBuilding((await createWarehouse()).id);
      return (n) => ({ code: code('LC', n), buildingId: building.id });
    },
    patch: { description: 'Aisle 4, shelf 2' },
    writeRoles: CONFIGURATION_WRITERS,
  },
  {
    path: 'status-change-log',
    entityType: 'status-change-log',
    table: schema.statusChangeLog as SoftDeletable,
    pageSize: 50,
    logsWrites: false,
    appendOnly: true,
    // No userId: the entry is always recorded as the signed-in user.
    setup: async () => (n) => ({
      entityType: 'item',
      entityId: `${n}`,
      action: 'update',
      description: 'stock adjusted',
    }),
  },
];
