import { Inject, Injectable, NotFoundException } from '@nestjs/common';
import { InjectDrizzle } from '@nestjs/drizzle';
import { and, count, eq, getTableName, isNull, sql } from 'drizzle-orm';
import type { PgColumn } from 'drizzle-orm/pg-core';
import { TTL } from '../cache/policy.js';
import { cache } from '../cache/ttl-cache.js';
import { highestCode, nextCode } from '../codes.js';
import { buildPage, pageWindow } from '../pagination.js';
import type { Db, Tx } from '../../db/db.js';
import { type AuditAction, type AuditEntityType, StatusChangeLogService } from '../../status-change-log/status-change-log.service.js';
import type { CrudConfig, Id } from './crud.config.js';

type Body = Record<string, unknown>;
type Row = { id: Id } & Body;

/** The five operations every resource shares: soft-delete aware, with automatic status-change logging. */
@Injectable()
export class CrudService {
  constructor(
    @InjectDrizzle() private readonly db: Db,
    @Inject(StatusChangeLogService) private readonly log: StatusChangeLogService,
  ) {}

  list(config: CrudConfig, page: number) {
    return this.readThroughCache(config, `list:${page}`, () => this.loadList(config, page));
  }

  get(config: CrudConfig, id: Id) {
    return this.readThroughCache(config, `get:${id}`, () => this.loadOne(config, id));
  }

  private async loadList({ table, pageSize }: CrudConfig, page: number) {
    const live = isNull(table.deletedAt);
    const { limit, offset } = pageWindow(page, pageSize);
    const [rows, [{ total }]] = await Promise.all([
      this.db.select().from(table).where(live).orderBy(table.id).limit(limit).offset(offset),
      this.db.select({ total: count() }).from(table).where(live),
    ]);
    return buildPage(rows, { total, page, pageSize });
  }

  private async loadOne({ table }: CrudConfig, id: Id) {
    const [row] = await this.db.select().from(table).where(and(eq(table.id, id), isNull(table.deletedAt)));
    if (!row) throw new NotFoundException();
    return row;
  }

  create(config: CrudConfig, userId: string, body: Body) {
    return this.writeAndClearCache(config, async (tx) => {
      const values = config.generatedCode && body.code === undefined ? { ...body, code: await this.nextCodeFor(tx, config) } : body;
      const [row] = (await tx.insert(config.table).values(values).returning()) as Row[];
      await this.record(tx, config, 'create', row.id, userId);
      return row;
    });
  }

  update(config: CrudConfig, userId: string, id: Id, body: Body, reason?: string) {
    return this.writeAndClearCache(config, async (tx) => {
      const [row] = await tx.update(config.table).set(body).where(this.live(config, id)).returning();
      if (!row) throw new NotFoundException();
      await this.record(tx, config, 'update', id, userId, reason);
      return row;
    });
  }

  /** Soft delete: the row stays, hidden from every read. */
  async remove(config: CrudConfig, userId: string, id: Id, reason?: string) {
    await this.writeAndClearCache(config, async (tx) => {
      const [row] = await tx
        .update(config.table)
        .set({ deletedAt: new Date() })
        .where(this.live(config, id))
        .returning({ id: config.table.id });
      if (!row) throw new NotFoundException();
      await this.record(tx, config, 'delete', id, userId, reason);
    });
  }

  private readThroughCache<T>(config: CrudConfig, key: string, load: () => Promise<T>) {
    return config.cached ? cache.getOrLoad(config.entityType, key, config.ttlMs ?? TTL.reference, load) : load();
  }

  /** Runs `change` in a transaction, then, once it has committed, clears what it made stale. */
  private async writeAndClearCache<T>(config: CrudConfig, change: (tx: Tx) => Promise<T>) {
    const result = await this.db.transaction(change);
    for (const group of [config.entityType, ...(config.alsoClears ?? [])]) cache.clear(group);
    return result;
  }

  /**
   * One past the latest code in the table, deleted rows included so a code is never reused.
   * The advisory lock makes two simultaneous creates take turns instead of picking the same code.
   */
  private async nextCodeFor(tx: Tx, { table }: CrudConfig) {
    await tx.execute(sql`select pg_advisory_xact_lock(hashtext(${getTableName(table)}))`);
    const rows = (await tx.select({ code: (table as unknown as { code: PgColumn }).code }).from(table)) as { code: string }[];
    return nextCode(highestCode(rows.map((r) => r.code)));
  }

  private live({ table }: CrudConfig, id: Id) {
    return and(eq(table.id, id), isNull(table.deletedAt));
  }

  private async record(tx: Tx, config: CrudConfig, action: AuditAction, id: Id, userId: string, reason?: string) {
    if (config.logsWrites === false) return;
    await this.log.record(tx, { // The log itself has `logsWrites: false`, so it never gets here.
      entityType: config.entityType as AuditEntityType, entityId: String(id), action, userId, reason });
  }
}
