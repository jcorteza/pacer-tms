import { Injectable } from '@nestjs/common';
import { InjectDrizzle } from '@nestjs/drizzle';
import { and, count, desc, eq, getTableColumns, ilike, inArray, isNull, type SQL, sql } from 'drizzle-orm';
import { TTL } from '../common/cache/policy.js';
import { cache } from '../common/cache/ttl-cache.js';
import { buildPage, pageWindow } from '../common/pagination.js';
import type { Db } from '../db/db.js';
import { carriers, clients, documents } from '../db/schema.js';
import { DOCUMENT_TYPE_NAMES, DOCUMENT_TYPES } from '../db/schema/documents.js';
import type { DocumentCountsQuery, DocumentListQuery } from './documents.schemas.js';

export const PAGE_SIZE = 10;
/** The group `CrudService` clears whenever a document is written. */
const CACHE_GROUP = 'document';

/** `case type when ... end`, built from a map of each type to its value. */
const caseByType = (value: (type: (typeof DOCUMENT_TYPE_NAMES)[number]) => string) =>
  sql.raw(`case ${DOCUMENT_TYPE_NAMES.map((type) => `when "documents"."type" = '${type}' then '${value(type)}'`).join(' ')} end`);

const documentCode = sql<string>`${caseByType((type) => DOCUMENT_TYPES[type].prefix)} || '-' || ${documents.id}`;
const companyKind = sql<'carrier' | 'client'>`${caseByType((type) => DOCUMENT_TYPES[type].owner)}`;
const company = sql<string>`case when ${companyKind} = 'carrier' then ${carriers.name} else ${clients.name} end`;

/** A search term with LIKE's own characters taken literally. */
const containing = (term: string) => `%${term.replace(/[\\%_]/g, '\\$&')}%`;

@Injectable()
export class DocumentsService {
  constructor(@InjectDrizzle() private readonly db: Db) {}

  /**
   * A page of documents, newest first. The unfiltered pages are cached; a document's status never is,
   * since it changes outside Pacer and shows in the tiles.
   */
  async listDocuments(query: DocumentListQuery) {
    const filtered = [query.type, query.status, query.id, query.party].some((filter) => filter !== undefined);
    const page = filtered
      ? await this.queryPage(query)
      : await cache.getOrLoad(CACHE_GROUP, `list:${query.page}`, TTL.reference, () => this.queryPage(query));
    return { ...page, data: await this.addCurrentStatus(page.data) };
  }

  /** One document, in the shape the list gives it. */
  async getDocument(id: number) {
    const [row] = await this.selectWithCompany(eq(documents.id, id)).limit(1);
    return row;
  }

  /** How many documents need attention, among those the type, ID and name filters leave. */
  async countByStatus(filters: DocumentCountsQuery) {
    const rows = await this.db
      .select({ status: documents.status, total: count() })
      .from(documents)
      .leftJoin(carriers, eq(documents.carrierId, carriers.id))
      .leftJoin(clients, eq(documents.clientId, clients.id))
      .where(and(isNull(documents.deletedAt), inArray(documents.status, ['requested', 'flagged', 'blocked']), this.whereFilters(filters)))
      .groupBy(documents.status);
    const totalOf = (status: string) => rows.find((row) => row.status === status)?.total ?? 0;
    return { requested: totalOf('requested'), flagged: totalOf('flagged'), blocked: totalOf('blocked') };
  }

  private selectWithCompany(where: SQL | undefined) {
    return this.db
      .select({ ...getTableColumns(documents), code: documentCode, company, companyKind })
      .from(documents)
      .leftJoin(carriers, eq(documents.carrierId, carriers.id))
      .leftJoin(clients, eq(documents.clientId, clients.id))
      .where(and(isNull(documents.deletedAt), where))
      .orderBy(desc(documents.createdAt), desc(documents.id));
  }

  /** What the filters ask for; the clause is empty when none is given. */
  private whereFilters({ type, id, party, status }: Partial<DocumentListQuery>) {
    return and(
      type ? eq(documents.type, type) : undefined,
      status ? eq(documents.status, status) : undefined,
      id ? ilike(documentCode, containing(id)) : undefined,
      party ? ilike(company, containing(party)) : undefined,
    );
  }

  private async queryPage({ page, ...filters }: DocumentListQuery) {
    const where = this.whereFilters(filters);
    const { limit, offset } = pageWindow(page, PAGE_SIZE);
    const [data, [{ total }]] = await Promise.all([
      this.selectWithCompany(where).limit(limit).offset(offset),
      this.db
        .select({ total: count() })
        .from(documents)
        .leftJoin(carriers, eq(documents.carrierId, carriers.id))
        .leftJoin(clients, eq(documents.clientId, clients.id))
        .where(and(isNull(documents.deletedAt), where)),
    ]);
    return buildPage(data, { total, page, pageSize: PAGE_SIZE });
  }

  /** The cached rows, each with its status as it is now. */
  private async addCurrentStatus<T extends { id: number }>(rows: T[]) {
    if (rows.length === 0) return rows;
    const statuses = await this.db
      .select({ id: documents.id, status: documents.status })
      .from(documents)
      .where(inArray(documents.id, rows.map((row) => row.id)));
    return rows.map((row) => ({ ...row, status: statuses.find((s) => s.id === row.id)?.status }));
  }
}
