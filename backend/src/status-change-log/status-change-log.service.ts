import { Injectable } from '@nestjs/common';
import type { Tx } from '../db/db.js';
import { statusChangeLog } from '../db/schema.js';

/** What the audit trail can be about, and what can have happened to it. */
export const AUDIT_ENTITY_TYPES = [
  'building-code',
  'carrier',
  'carrier-invoice',
  'client',
  'document',
  'invoice',
  'item',
  'item-location',
  'order',
  'shipment',
  'shipping-address',
  'warehouse-code',
] as const;
export const AUDIT_ACTIONS = ['create', 'update', 'delete'] as const;

export type AuditEntityType = (typeof AUDIT_ENTITY_TYPES)[number];
export type AuditAction = (typeof AUDIT_ACTIONS)[number];

export type LogEntry = {
  entityType: AuditEntityType;
  entityId: string;
  action: AuditAction;
  userId: string;
};

/** The automatic writes into the audit trail; the log's own CRUD lives with the other resources. */
@Injectable()
export class StatusChangeLogService {
  /** Takes the caller's transaction so the row and its log entry commit (or roll back) together. */
  async record(tx: Tx, { entityType, entityId, action, userId }: LogEntry) {
    await tx.insert(statusChangeLog).values({
      entityType,
      entityId,
      action,
      description: `${action} ${entityType} ${entityId}`,
      userId,
    });
  }
}
