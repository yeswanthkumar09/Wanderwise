import { z } from 'zod';

export const updateProfileValidation = {
  body: z
    .object({
      name: z
        .string()
        .trim()
        .min(2, 'Name must be at least 2 characters')
        .max(100, 'Name must not exceed 100 characters')
        .optional(),
      preferences: z
        .object({
          theme: z.enum(['light', 'dark', 'system']).optional(),
          travelStyles: z.array(z.string().trim().min(1).max(40)).max(10).optional(),
        })
        .strict()
        .optional(),
    })
    .strict(),
};
