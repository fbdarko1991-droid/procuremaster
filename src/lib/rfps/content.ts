import { richTextSchema } from "@/schemas/procurement";

export interface RichNode {
  type: string;
  text?: string;
  content?: RichNode[];
  attrs?: Record<string, unknown>;
  marks?: { type: string }[];
}
export function parseRichText(value: string): RichNode | null {
  return richTextSchema.safeParse(value).success
    ? (JSON.parse(value) as RichNode)
    : null;
}
export function textDocument(text: string): string {
  return JSON.stringify({
    type: "doc",
    content: text.split("\n").map((line) => ({
      type: "paragraph",
      ...(line ? { content: [{ type: "text", text: line }] } : {}),
    })),
  });
}
export function criteriaTotal(criteria: { weight: string }[]): number {
  if (
    criteria.some(
      ({ weight }) =>
        !/^(?:0|[1-9]\d?|100)(?:\.\d{1,2})?$/.test(weight) ||
        Number(weight) > 100,
    )
  )
    return NaN;
  return (
    criteria.reduce(
      (sum, { weight }) => sum + Math.round(Number(weight) * 100),
      0,
    ) / 100
  );
}
