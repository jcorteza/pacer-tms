import { Body, Controller, Delete, Get, HttpCode, Inject, NotFoundException, Param, ParseIntPipe, Patch, Post, Query, UseGuards } from '@nestjs/common';
import { ThrottlerGuard } from '@nestjs/throttler';
import { CurrentUser } from '../auth/current-user.decorator.js';
import { RequireAnyRole } from '../auth/roles.guard.js';
import { SessionGuard } from '../auth/session.guard.js';
import type { CrudConfig, SoftDeletable } from '../common/crud/crud.config.js';
import { crudSchemas } from '../common/crud/crud.schemas.js';
import { CrudService } from '../common/crud/crud.service.js';
import { type RemoveReason, removeReason } from '../common/crud/remove-reason.js';
import { documents } from '../db/schema.js';
import { DOCUMENT_WRITERS } from '../users/roles.js';
import { type DocumentFile, storeDocumentFile } from './document-storage.js';
import { type DocumentCountsQuery, type DocumentListQuery, documentCountsQuery, documentFields, documentListQuery } from './documents.schemas.js';
import { DocumentsService, PAGE_SIZE } from './documents.service.js';

// The service caches the lists itself, since a document's status must always be current.
const DOCUMENTS: CrudConfig = { entityType: 'document', table: documents as SoftDeletable, pageSize: PAGE_SIZE };
// The link is set by the server, from the stored file, never by a request.
const { insert: createBody, update: updateBody } = crudSchemas(DOCUMENTS.table, { fields: documentFields, serverSet: ['url'] });

type Body = Record<string, unknown> & { file?: DocumentFile };

/**
 * Every route needs a signed-in session, and each user's requests to a route are rate limited. Anyone may
 * read documents; the operations roles add, change and delete them, and a delete says why.
 */
@Controller('documents')
@UseGuards(SessionGuard, ThrottlerGuard)
export class DocumentsController {
  constructor(
    @Inject(CrudService) private readonly crud: CrudService,
    @Inject(DocumentsService) private readonly documents: DocumentsService,
  ) {}

  @Get()
  getDocuments(@Query({ schema: documentListQuery }) query: DocumentListQuery) {
    return this.documents.listDocuments(query);
  }

  // Before ':id', which would take "counts" for one.
  @Get('counts')
  getCounts(@Query({ schema: documentCountsQuery }) query: DocumentCountsQuery) {
    return this.documents.countByStatus(query);
  }

  @Get(':id')
  async getDocument(@Param('id', ParseIntPipe) id: number) {
    return (await this.documents.getDocument(id)) ?? Promise.reject(new NotFoundException());
  }

  @Post()
  @RequireAnyRole(...DOCUMENT_WRITERS)
  async createDocument(@Body({ schema: createBody }) { file, ...fields }: Body, @CurrentUser() userId: string) {
    const url = file ? await storeDocumentFile(file) : null;
    const created = (await this.crud.create(DOCUMENTS, userId, { ...fields, url })) as { id: number };
    return { ...created, ...(await this.documents.getDocument(created.id)) };
  }

  @Patch(':id')
  @RequireAnyRole(...DOCUMENT_WRITERS)
  async updateDocument(
    @Param('id', ParseIntPipe) id: number,
    @Body({ schema: updateBody }) { file, ...fields }: Body,
    @CurrentUser() userId: string,
  ) {
    // A file with nothing stored leaves the link as it was.
    const url = file ? await storeDocumentFile(file) : null;
    const changes = { ...fields, ...(url && { url }) };
    if (Object.keys(changes).length > 0) await this.crud.update(DOCUMENTS, userId, id, changes);
    else await this.crud.get(DOCUMENTS, id);
    return this.documents.getDocument(id);
  }

  @Delete(':id')
  @HttpCode(204)
  @RequireAnyRole(...DOCUMENT_WRITERS)
  deleteDocument(
    @Param('id', ParseIntPipe) id: number,
    @Body({ schema: removeReason }) { reason }: RemoveReason,
    @CurrentUser() userId: string,
  ) {
    return this.crud.remove(DOCUMENTS, userId, id, reason);
  }
}
