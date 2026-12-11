import type { Tx } from '../db.js';
import type { Container } from '../schema/items.js';
import { clients, items, shippingAddresses } from '../schema.js';

const contact = (name: string, domain: string, phone: string) => ({
  name,
  email: `${name.split(' ')[0].toLowerCase()}@${domain}`,
  phone,
});

type ItemSeed = { name: string; description: string; container: Container; weightLbs: string; lengthIn: string; widthIn: string; heightIn: string; cost: string };

const CLIENTS = [
  {
    name: 'Summit Outdoor Supply', domain: 'summitoutdoor.test', address: '310 Bannock St', city: 'Boise', state: 'ID', zip: '83702',
    billing: ['Carla Mendez', '208-555-0111'], shipping: ['Reid Parker', '208-555-0112'],
    addresses: [['Boise Retail Store', '310 Bannock St', 'Boise', 'ID', '83702'], ['Spokane Outlet', '88 Division St', 'Spokane', 'WA', '99202']],
    items: [
      { name: 'Alpine 2-Person Tents', description: '6 three-season 2-person backpacking tents with rainfly and footprint', container: 'box', weightLbs: '54.00', lengthIn: '26.00', widthIn: '18.00', heightIn: '18.00', cost: '534.00' },
      { name: 'Trail Backpacks 45L', description: '8 ventilated-frame 45-litre backpacks in assorted colours', container: 'box', weightLbs: '28.00', lengthIn: '24.00', widthIn: '20.00', heightIn: '24.00', cost: '512.00' },
      { name: 'Insulated Water Bottles', description: '400 stainless steel 32 oz insulated bottles with lids, assorted colours', container: 'pallet', weightLbs: '485.00', lengthIn: '48.00', widthIn: '40.00', heightIn: '48.00', cost: '3800.00' },
      { name: 'Camp Stove', description: 'Two-burner propane camp stove with regulator and carry case', container: 'alone', weightLbs: '11.00', lengthIn: '24.00', widthIn: '14.00', heightIn: '5.00', cost: '48.00' },
    ],
  },
  {
    name: 'Harbor & Pine Furniture', domain: 'harborpine.test', address: '75 NW Front Ave', city: 'Portland', state: 'OR', zip: '97209',
    billing: ['Ingrid Larsen', '503-555-0121'], shipping: ['Tom Becker', '503-555-0122'],
    addresses: [['Portland Showroom', '75 NW Front Ave', 'Portland', 'OR', '97209'], ['Bend Showroom', '210 NE Greenwood Ave', 'Bend', 'OR', '97701']],
    items: [
      { name: 'Oak Dining Table', description: '72 in solid oak dining table, flat-pack with hardware', container: 'alone', weightLbs: '95.00', lengthIn: '76.00', widthIn: '40.00', heightIn: '8.00', cost: '410.00' },
      { name: 'Oak Dining Chair Set', description: '4 solid oak dining chairs to match the table, flat-pack', container: 'alone', weightLbs: '48.00', lengthIn: '40.00', widthIn: '22.00', heightIn: '20.00', cost: '220.00' },
      { name: 'Pine Bookshelf', description: 'Five-shelf 74 in pine bookshelf, flat-pack with wall bracket', container: 'alone', weightLbs: '54.00', lengthIn: '74.00', widthIn: '14.00', heightIn: '6.00', cost: '135.00' },
      { name: 'Walnut Side Table', description: 'Assembled hand-finished walnut side table, protected for transit', container: 'crate', weightLbs: '34.00', lengthIn: '26.00', widthIn: '26.00', heightIn: '28.00', cost: '98.00' },
    ],
  },
  {
    name: 'Cascade Ceramics', domain: 'cascadeceramics.test', address: '1402 Western Ave', city: 'Seattle', state: 'WA', zip: '98101',
    billing: ['Yuki Sato', '206-555-0131'], shipping: ['Marta Quinn', '206-555-0132'],
    addresses: [['Seattle Studio', '1402 Western Ave', 'Seattle', 'WA', '98101'], ['Tacoma Market Stall', '9 Pacific Ave', 'Tacoma', 'WA', '98402']],
    items: [
      { name: 'Stoneware Mugs', description: '24 hand-glazed 12 oz stoneware mugs, divided and padded', container: 'crate', weightLbs: '30.00', lengthIn: '22.00', widthIn: '16.00', heightIn: '14.00', cost: '120.00' },
      { name: 'Serving Platters', description: '6 large hand-glazed stoneware serving platters, padded', container: 'crate', weightLbs: '40.00', lengthIn: '26.00', widthIn: '20.00', heightIn: '12.00', cost: '168.00' },
      { name: 'Glazed Vases', description: '3 glazed ceramic vases, 14 in, each foam-wrapped', container: 'box', weightLbs: '16.00', lengthIn: '18.00', widthIn: '12.00', heightIn: '14.00', cost: '75.00' },
      { name: 'Dinner Plates', description: '240 stoneware dinner plates, 10.5 in, in 20 padded cartons', container: 'pallet', weightLbs: '565.00', lengthIn: '48.00', widthIn: '40.00', heightIn: '48.00', cost: '1920.00' },
    ],
  },
  {
    name: 'Redwood Hardware Co.', domain: 'redwoodhardware.test', address: '2201 Del Paso Blvd', city: 'Sacramento', state: 'CA', zip: '95815',
    billing: ['Walt Jensen', '916-555-0141'], shipping: ['Lena Ortiz', '916-555-0142'],
    addresses: [['Sacramento Warehouse', '2201 Del Paso Blvd', 'Sacramento', 'CA', '95815'], ['Fresno Branch', '640 E Olive Ave', 'Fresno', 'CA', '93728']],
    items: [
      { name: 'Cordless Drill Kits', description: '6 18V cordless drill kits, each with two batteries and a charger', container: 'box', weightLbs: '48.00', lengthIn: '20.00', widthIn: '16.00', heightIn: '14.00', cost: '474.00' },
      { name: 'Socket Sets 120pc', description: '4 120-piece metric and SAE socket sets in hard cases', container: 'box', weightLbs: '59.00', lengthIn: '20.00', widthIn: '14.00', heightIn: '16.00', cost: '232.00' },
      { name: 'Steel Pipe 10ft', description: '20 banded lengths of 10 ft Schedule 40 steel pipe', container: 'pallet', weightLbs: '545.00', lengthIn: '120.00', widthIn: '40.00', heightIn: '20.00', cost: '800.00' },
      { name: 'Hex Bolt Assortments', description: '12 bins, each of 500 assorted grade 8 hex bolts', container: 'crate', weightLbs: '120.00', lengthIn: '24.00', widthIn: '16.00', heightIn: '14.00', cost: '264.00' },
    ],
  },
  {
    name: 'Mesa Verde Foods', domain: 'mesaverdefoods.test', address: '900 S 7th Ave', city: 'Phoenix', state: 'AZ', zip: '85007',
    billing: ['Elena Torres', '602-555-0151'], shipping: ['Gabe Navarro', '602-555-0152'],
    addresses: [['Phoenix Distribution', '900 S 7th Ave', 'Phoenix', 'AZ', '85007'], ['Tucson Grocer', '44 E Congress St', 'Tucson', 'AZ', '85701']],
    items: [
      { name: 'Salsa', description: '12 jars of medium salsa, 16 oz', container: 'box', weightLbs: '22.00', lengthIn: '16.00', widthIn: '12.00', heightIn: '8.00', cost: '38.00' },
      { name: 'Tortilla Chips', description: '320 bags of tortilla chips, 8 layers of 40', container: 'pallet', weightLbs: '285.00', lengthIn: '48.00', widthIn: '40.00', heightIn: '70.00', cost: '512.00' },
      { name: 'Hot Sauce Variety Packs', description: '24 bottles of hot sauce, 5 oz, in 3 flavours', container: 'box', weightLbs: '18.00', lengthIn: '15.00', widthIn: '11.00', heightIn: '9.00', cost: '52.00' },
    ],
  },
] satisfies {
  name: string; domain: string; address: string; city: string; state: string; zip: string; billing: string[]; shipping: string[];
  addresses: string[][]; items: ItemSeed[];
}[];

export async function seedCustomers(tx: Tx) {
  const insertedClients = await tx
    .insert(clients)
    .values(
      CLIENTS.map((c) => ({
        name: c.name,
        address: c.address,
        city: c.city,
        state: c.state,
        zip: c.zip,
        billingContact: contact(c.billing[0], c.domain, c.billing[1]),
        shippingContact: contact(c.shipping[0], c.domain, c.shipping[1]),
      })),
    )
    .returning();

  const addressRows = CLIENTS.flatMap((c, i) =>
    c.addresses.map(([nickname, address, city, state, zip]) => ({ clientId: insertedClients[i].id, nickname, address, city, state, zip })),
  );
  const addresses = await tx.insert(shippingAddresses).values(addressRows).returning();

  const itemRows = CLIENTS.flatMap((c, i) =>
    c.items.map((item, n) => ({ ...item, clientId: insertedClients[i].id, sku: `${c.name.slice(0, 3).toUpperCase()}-${100 + n}`, stock: 40 + n * 25 })),
  );
  const insertedItems = await tx.insert(items).values(itemRows).returning();

  return { clients: insertedClients, addresses, items: insertedItems };
}
