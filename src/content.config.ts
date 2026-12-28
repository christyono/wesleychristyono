import { defineCollection } from 'astro:content';
import { glob } from 'astro/loaders';
import { z } from 'astro/zod';

const writing = defineCollection({
  loader: glob({ pattern: '*.md', base: './src/content/writing' }),
  schema: z
    .object({
      title: z.string(),
      summary: z.string(),
      // "planned" shows the title and summary only. "published" builds the page and links to it.
      status: z.enum(['planned', 'published']),
      date: z.coerce.date().optional(),
      order: z.number(),
      // Which plate pattern (0 to 11) belongs to this piece.
      figure: z.number().int().min(0).max(11),
      project: z.enum(['monsaic', 'makan']).optional(),
    })
    .refine((e) => e.status === 'planned' || e.date, { message: 'A published essay needs a date' }),
});

export const collections = { writing };
