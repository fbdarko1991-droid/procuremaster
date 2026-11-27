import { z } from "zod";

const id = z.uuid();
const revision = z.number().int().min(1);
const text = (max = 100000) => z.string().max(max);
export const decimalSchema = z
  .string()
  .regex(
    /^(?:0|[1-9]\d{0,15})(?:\.\d{1,2})?$/,
    "Use a decimal amount with up to two decimal places.",
  );
const dateSchema = z.iso.date();
const richNodes = new Set([
  "doc",
  "paragraph",
  "text",
  "heading",
  "bulletList",
  "orderedList",
  "listItem",
  "blockquote",
  "hardBreak",
  "horizontalRule",
  "codeBlock",
]);
function safeRichText(value: string): boolean {
  try {
    const root: unknown = JSON.parse(value);
    let count = 0;
    const node = (input: unknown, depth: number): boolean => {
      if (
        ++count > 5000 ||
        depth > 15 ||
        !input ||
        typeof input !== "object" ||
        Array.isArray(input)
      )
        return false;
      const v = input as Record<string, unknown>;
      if (
        typeof v.type !== "string" ||
        !richNodes.has(v.type) ||
        Object.keys(v).some(
          (key) => !["type", "content", "text", "marks", "attrs"].includes(key),
        )
      )
        return false;
      if (
        v.text !== undefined &&
        (typeof v.text !== "string" || v.type !== "text")
      )
        return false;
      if (v.attrs !== undefined && v.attrs !== null) {
        if (typeof v.attrs !== "object" || Array.isArray(v.attrs)) return false;
        const a = v.attrs as Record<string, unknown>;
        if (
          Object.keys(a).some(
            (key) => !["level", "start", "language"].includes(key),
          )
        )
          return false;
        if (a.level !== undefined && ![1, 2, 3].includes(Number(a.level)))
          return false;
        if (
          a.start !== undefined &&
          (!Number.isSafeInteger(a.start) ||
            Number(a.start) < 1 ||
            Number(a.start) > 10000)
        )
          return false;
        if (
          a.language !== undefined &&
          a.language !== null &&
          (typeof a.language !== "string" ||
            !/^[a-z0-9+-]{0,30}$/i.test(a.language))
        )
          return false;
      }
      if (
        v.marks !== undefined &&
        (!Array.isArray(v.marks) ||
          v.marks.length > 6 ||
          !v.marks.every(
            (mark: unknown) =>
              !!mark &&
              typeof mark === "object" &&
              Object.keys(mark).every((key) => key === "type") &&
              ["bold", "italic", "strike", "code", "underline"].includes(
                (mark as { type: string }).type,
              ),
          ))
      )
        return false;
      return (
        v.content === undefined ||
        (Array.isArray(v.content) &&
          v.content.every((child) => node(child, depth + 1)))
      );
    };
    return (
      !!root &&
      typeof root === "object" &&
      (root as { type?: unknown }).type === "doc" &&
      node(root, 0)
    );
  } catch {
    return false;
  }
}
export const richTextSchema = text(500000).refine(
  safeRichText,
  "Use supported rich text content.",
);
const draftShape = {
  title: text(255),
  description: text(),
  descriptionRichText: richTextSchema.nullable().optional(),
  businessJustification: text(),
  estimatedBudget: decimalSchema.nullable().optional(),
  requiredDeliveryDate: dateSchema.nullable().optional(),
  departmentId: id.nullable().optional(),
  requirements: z.array(z.string().trim().min(1).max(2000)).max(100),
  wizardStep: z.number().int().min(1).max(5),
};
export const procurementCreateSchema = z.strictObject({
  ...draftShape,
  idempotencyKey: id,
  title: draftShape.title.default(""),
  description: draftShape.description.default(""),
  businessJustification: draftShape.businessJustification.default(""),
  requirements: draftShape.requirements.default([]),
  wizardStep: draftShape.wizardStep.default(1),
});
export const procurementSaveSchema = z.strictObject({
  ...z.object(draftShape).partial().shape,
  expectedRevision: revision,
});
export const requestTransitionSchema = z
  .strictObject({
    expectedRevision: revision,
    action: z.enum([
      "submit",
      "start_review",
      "approve",
      "reject",
      "clarify",
      "archive",
    ]),
    comment: z.string().trim().max(10000).optional(),
  })
  .refine(
    (value) => !["reject", "clarify"].includes(value.action) || !!value.comment,
    "A reason is required.",
  );
const changeShape = { ...draftShape };
delete (changeShape as Partial<typeof draftShape>).wizardStep;
delete (changeShape as Partial<typeof draftShape>).departmentId;
export const amendmentSchema = z.strictObject({
  expectedRevision: revision,
  idempotencyKey: id,
  reason: z.string().trim().min(1).max(10000),
  summary: z.string().trim().min(1).max(10000),
  changes: z
    .object(changeShape)
    .partial()
    .strict()
    .refine(
      (value) => Object.keys(value).length > 0,
      "Describe the proposed changes.",
    ),
});
export const amendmentDecisionSchema = z
  .strictObject({
    expectedRevision: revision,
    approve: z.boolean(),
    comment: z.string().trim().max(10000).optional(),
  })
  .refine(
    (value) => value.approve || !!value.comment,
    "A rejection reason is required.",
  );
export const rfpSectionSchema = z.strictObject({
  key: z.enum([
    "overview",
    "objectives",
    "scope",
    "requirements",
    "qualifications",
    "evaluation",
    "submission",
    "timeline",
    "terms",
  ]),
  title: z.string().trim().min(1).max(255),
  body: text(),
  richText: richTextSchema.nullable().optional(),
  aiGenerated: z.boolean().optional(),
});
export const criterionSchema = z.strictObject({
  id: id.optional(),
  name: z.string().trim().min(1).max(255),
  weight: z
    .string()
    .regex(/^(?:0|[1-9]\d?|100)(?:\.\d{1,2})?$/)
    .refine((value) => Number(value) <= 100),
});
export const rfpSaveSchema = z.strictObject({
  expectedRevision: revision,
  title: z.string().trim().min(1).max(255),
  submissionDeadline: z.iso.datetime({ offset: true }).nullable().optional(),
  sections: z
    .array(rfpSectionSchema)
    .min(1)
    .max(9)
    .refine(
      (value) =>
        new Set(value.map((section) => section.key)).size === value.length &&
        value.reduce(
          (sum, section) =>
            sum + section.body.length + (section.richText?.length ?? 0),
          0,
        ) <= 500000,
    ),
  criteria: z.array(criterionSchema).min(1).max(50),
  changeSummary: z.string().trim().min(1).max(1000),
  generatedByAi: z.boolean().optional(),
});
export const rfpCreateSchema = z.strictObject({
  procurementRequestId: id,
  title: z.string().trim().min(1).max(255).optional(),
});
export const rfpTransitionSchema = z.strictObject({
  expectedRevision: revision,
  action: z.enum(["publish", "close", "begin_revision"]),
  comment: z.string().trim().max(10000).optional(),
});
export const rfpRestoreSchema = z.strictObject({
  expectedRevision: revision,
  versionId: id,
  changeSummary: z.string().trim().min(1).max(1000),
});
export const rfpGenerateSchema = z.strictObject({
  sectionKey: rfpSectionSchema.shape.key.optional(),
});
export const departmentSaveSchema = z.strictObject({
  name: z.string().trim().min(1).max(255),
  description: text(10000).nullable().optional(),
  headUserId: id.nullable().optional(),
  status: z.enum(["ACTIVE", "INACTIVE"]).optional(),
  userIds: z
    .array(id)
    .max(100)
    .refine((v) => new Set(v).size === v.length)
    .optional(),
});
export const paginationSchema = z.strictObject({
  page: z.coerce.number().int().min(1).max(100000).default(1),
  pageSize: z.coerce.number().int().min(1).max(100).default(25),
});
export const procurementListSchema = paginationSchema.extend({
  search: text(200).default(""),
  status: z
    .enum([
      "DRAFT",
      "SUBMITTED",
      "UNDER_REVIEW",
      "CLARIFICATION_REQUIRED",
      "APPROVED",
      "REJECTED",
      "ARCHIVED",
    ])
    .optional(),
  sort: z.enum(["updated", "created", "budget"]).default("updated"),
  direction: z.enum(["asc", "desc"]).default("desc"),
});
export const rfpListSchema = paginationSchema.extend({
  search: text(200).default(""),
  status: z
    .enum(["DRAFT", "UNDER_REVIEW", "PUBLISHED", "CLOSED", "CANCELLED"])
    .optional(),
  departmentId: id.optional(),
  from: dateSchema.optional(),
  to: dateSchema.optional(),
  procurementRequestId: id.optional(),
});
