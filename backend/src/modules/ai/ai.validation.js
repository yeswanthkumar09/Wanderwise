import { z } from 'zod';
import { AI_CONVERSATION_STATUSES } from './ai.conversation.model.js';

const objectIdString = z.string().regex(/^[0-9a-fA-F]{24}$/, 'Must be a valid ID');

export const createConversationSchema = z.object({
  title: z.string().trim().min(1).max(160).optional(),
  tripId: objectIdString.optional().nullable(),
});

export const updateConversationSchema = z
  .object({
    title: z.string().trim().min(1).max(160).optional(),
    status: z.enum(Object.values(AI_CONVERSATION_STATUSES)).optional(),
  })
  .refine((d) => d.title !== undefined || d.status !== undefined, {
    message: 'At least one field must be provided.',
  });

export const sendMessageSchema = z.object({
  content: z.string().trim().min(1, 'Message cannot be empty.').max(4000),
  tripId: objectIdString.optional().nullable(),
});

export const listConversationsQuerySchema = z.object({
  status: z.enum(Object.values(AI_CONVERSATION_STATUSES)).optional().default('ACTIVE'),
  page: z.coerce.number().int().min(1).optional().default(1),
  limit: z.coerce.number().int().min(1).max(50).optional().default(20),
});
