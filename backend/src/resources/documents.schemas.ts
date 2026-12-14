import { z } from 'zod';
import { DOCUMENT_STATUSES, DOCUMENT_TYPE_NAMES } from '../db/schema/documents.js';

/** What a document's fields must be, beyond their column types. */
export const documentFields = {
  type: z.enum(DOCUMENT_TYPE_NAMES),
  status: z.enum(DOCUMENT_STATUSES),
  carrierId: z.number().int().nullish(),
  clientId: z.uuid().nullish(),
  notes: z.string().trim().min(1).nullish(),
  // Not a column: the file's name and type, until files are stored (see document-storage.ts).
  file: z.strictObject({ name: z.string().trim().min(1), type: z.enum(['application/pdf', 'image/png', 'image/jpeg']) }).optional(),
};

/** `GET /documents`: a page, optionally narrowed by any mix of type, status, part of the ID and part of the company's name. */
export const documentListQuery = z.object({
  page: z.coerce.number().int().min(1).default(1),
  type: z.enum(DOCUMENT_TYPE_NAMES).optional(),
  status: z.enum(DOCUMENT_STATUSES).optional(),
  id: z.string().trim().min(1).optional(),
  party: z.string().trim().min(1).optional(),
});
export type DocumentListQuery = z.infer<typeof documentListQuery>;

/** `GET /documents/counts`: counted among whatever the filters other than status leave. */
export const documentCountsQuery = documentListQuery.omit({ page: true, status: true });
export type DocumentCountsQuery = z.infer<typeof documentCountsQuery>;
