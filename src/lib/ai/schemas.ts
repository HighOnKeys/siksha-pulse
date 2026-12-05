import { z } from "zod";

/** Structured output contract every narrative (LLM or deterministic) must satisfy. */
export const NarrativeOutputSchema = z.object({
  sections: z
    .array(
      z.object({
        key: z.string().min(1).max(40),
        heading: z.string().min(1).max(120),
        paragraphs: z
          .array(
            z.object({
              text: z.string().min(1).max(1200),
              factIds: z.array(z.string().min(1).max(40)).max(20),
            }),
          )
          .min(1)
          .max(6),
      }),
    )
    .min(1)
    .max(14),
});
export type NarrativeOutput = z.infer<typeof NarrativeOutputSchema>;

export const AssistantRequestSchema = z.object({
  question: z.string().trim().min(1, "Ask a question").max(500, "Question is too long (max 500 characters)"),
  month: z.string().optional(),
  useAI: z.boolean().optional(),
});

export const GrantReportRequestSchema = z.object({
  grantId: z.string().min(1),
  month: z.string().regex(/^\d{4}-\d{2}$/),
  useAI: z.boolean().optional(),
});

export const ReviewRequestSchema = z.object({
  month: z.string().regex(/^\d{4}-\d{2}$/),
  district: z.string().optional(),
  useAI: z.boolean().optional(),
});
