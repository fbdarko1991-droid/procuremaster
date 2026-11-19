import { expect, it } from "vitest";
import { GET } from "@/app/api/v1/health/route";

it("reports process liveness without exposing config or claiming database readiness", async () => {
  const response = await GET();
  expect(response.status).toBe(200);
  expect(await response.json()).toEqual({
    success: true,
    data: { status: "ok" },
    meta: {},
  });
  expect(response.headers.get("cache-control")).toBe("no-store");
  expect(response.headers.get("x-request-id")).toBeTruthy();
});
