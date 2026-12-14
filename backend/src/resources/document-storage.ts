/** A file chosen for a document: all the browser sends of it for now. */
export type DocumentFile = { name: string; type: string };

/**
 * STAND-IN, NOT A WORKING FEATURE: a deployed version would upload the file to S3 here and return its link.
 * Nothing is stored yet, so there is no link, and a document saved with a file has none.
 */
export async function storeDocumentFile(_file: DocumentFile): Promise<string | null> {
  return null;
}
