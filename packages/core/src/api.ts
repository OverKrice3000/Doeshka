import { z } from 'zod';

/** Error codes the UI uses to choose a message and an action. */
export const apiErrorCodeSchema = z.enum([
  'unauthorized', // no initData or an invalid signature
  'expired', // valid signature, but the data is older than 24 hours
  'forbidden', // the user is not in the allowlist
  'not_found',
  'conflict', // the name is taken or the product is in use
  'bad_request',
  'internal',
]);
export type ApiErrorCode = z.infer<typeof apiErrorCodeSchema>;

export const apiErrorSchema = z.object({
  error: z.object({ code: apiErrorCodeSchema, message: z.string() }),
});
export type ApiError = z.infer<typeof apiErrorSchema>;
