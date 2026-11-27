import { expect, it } from "vitest";
import { parseRichText, textDocument, criteriaTotal } from "@/lib/rfps/content";

it("rejects caller HTML, links, attributes and excessively deep rich text", () => {
  expect(parseRichText("<img src=x onerror=alert(1)>")).toBeNull();
  expect(
    parseRichText(
      JSON.stringify({
        type: "doc",
        content: [{ type: "paragraph", attrs: { onclick: "x" } }],
      }),
    ),
  ).toBeNull();
  expect(
    parseRichText(
      JSON.stringify({
        type: "doc",
        content: [
          {
            type: "text",
            text: "click",
            marks: [{ type: "link", attrs: { href: "javascript:x" } }],
          },
        ],
      }),
    ),
  ).toBeNull();
});
it("preserves plaintext as text nodes and accepts constrained formatting", () => {
  const value = textDocument("<script>literal</script>\nNext");
  expect(parseRichText(value)?.content?.[0]?.content?.[0]?.text).toBe(
    "<script>literal</script>",
  );
});
it("totals decimal criteria without float rounding", () => {
  expect(
    criteriaTotal([
      { weight: "33.33" },
      { weight: "33.33" },
      { weight: "33.34" },
    ]),
  ).toBe(100);
  expect(criteriaTotal([{ weight: "NaN" }])).toBeNaN();
});
