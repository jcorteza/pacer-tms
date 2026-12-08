import { z } from 'zod';

/** What a delete must say for itself: why. It goes to the audit log and nowhere else. */
export const removeReason = z.strictObject({ reason: z.string().trim().min(1).max(100) });
export type RemoveReason = z.infer<typeof removeReason>;
