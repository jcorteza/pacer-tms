import { Injectable } from '@nestjs/common';
import { InjectDrizzle } from '@nestjs/drizzle';
import { and, count, desc, inArray, isNotNull, isNull, ne } from 'drizzle-orm';
import type { Db } from '../db/db.js';
import { shipments } from '../db/schema.js';

/** What each carrier has shipped. Never cached: it changes with shipments, not with the carrier. */
@Injectable()
export class CarrierShipmentsService {
  constructor(@InjectDrizzle() private readonly db: Db) {}

  /** Each carrier with how many of its shipments are active (not yet delivered), and the one sent most recently. */
  async addShipmentFigures<T extends { id: number }>(carriers: T[]) {
    if (carriers.length === 0) return [];
    const sent = and(
      inArray(shipments.carrierId, carriers.map((carrier) => carrier.id)),
      isNull(shipments.deletedAt),
      isNotNull(shipments.sentAt),
    );
    const [counts, latest] = await Promise.all([
      this.db
        .select({ carrierId: shipments.carrierId, total: count() })
        .from(shipments)
        .where(and(inArray(shipments.carrierId, carriers.map((carrier) => carrier.id)), isNull(shipments.deletedAt), ne(shipments.status, 'delivered')))
        .groupBy(shipments.carrierId),
      this.db
        .selectDistinctOn([shipments.carrierId], {
          carrierId: shipments.carrierId,
          id: shipments.id,
          orderId: shipments.orderId,
          sentAt: shipments.sentAt,
        })
        .from(shipments)
        .where(sent)
        .orderBy(shipments.carrierId, desc(shipments.sentAt), desc(shipments.id)),
    ]);

    return carriers.map((carrier) => {
      const last = latest.find((row) => row.carrierId === carrier.id);
      return {
        ...carrier,
        activeShipments: counts.find((row) => row.carrierId === carrier.id)?.total ?? 0,
        lastShipment: last ? { id: last.id, orderId: last.orderId, sentAt: last.sentAt } : null,
      };
    });
  }
}
