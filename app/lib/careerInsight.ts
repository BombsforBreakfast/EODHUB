import { z } from "zod";

const line = z.string().trim().min(1).max(520);
export const guidance = z.strictObject({
  opportunity_overview: line,
  why_eod_translates: line,
  resume_focus: z.array(z.string().trim().min(1).max(160)).min(3).max(6),
  resume_translation_examples: z
    .array(
      z.strictObject({
        military_language: line,
        civilian_language: line,
      }),
    )
    .min(2)
    .max(3),
  qualification_considerations: z
    .array(
      z.strictObject({
        requirement: line,
        type: z.enum(["required", "preferred", "verify"]),
        explanation: line,
      }),
    )
    .min(1)
    .max(5),
  experience_considerations: line,
});
export const analysisSchema = z.strictObject({
  content: guidance.nullable(),
  requires_manual_review: z.boolean(),
  review_reason: line.nullable(),
});
export type Guidance = z.infer<typeof guidance>;
export const disclaimer =
  "AI generated these suggestions from the best information available to EOD-HUB. They may miss important qualifications or details. Use them as a starting point. They do not replace professional advice. Check the original posting and tailor your résumé with your own experience, specific accomplishments, and measurable results you can verify. We will continue to refine Career Insights.";

export function sections(c: Guidance): [string, string[]][] {
  return [
    ["The Opportunity", [c.opportunity_overview]],
    ["Why EOD Experience Translates", [c.why_eod_translates]],
    ["Resume Focus", c.resume_focus],
    [
      "Military-to-Civilian Resume Translation",
      c.resume_translation_examples.map(
        (x) =>
          "Military: " +
          x.military_language +
          "\nCivilian: " +
          x.civilian_language,
      ),
    ],
    [
      "Qualification Considerations",
      [
        ...c.qualification_considerations.map(
          (x) =>
            x.type.toUpperCase() + " — " + x.requirement + ". " + x.explanation,
        ),
        c.experience_considerations,
      ],
    ],
  ];
}
