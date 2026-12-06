import { z } from 'zod';

/**
 * Shared Zod validator for attaching registered MediaAsset references cleanly across modules.
 */
export const mediaInputSchema = z
  .object({
    publicId: z.string().trim().min(1).max(255),
    altText: z.string().trim().max(240).optional().default(''),
    caption: z.string().trim().max(400).optional().default(''),
    order: z.number().int().min(0).max(50).optional(),
  })
  .strict();
