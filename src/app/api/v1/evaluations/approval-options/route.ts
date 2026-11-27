import { intelligenceRoute } from "@/lib/auth/intelligence-api";
export const maxDuration = 300;
export const GET = (r: Request) =>
  intelligenceRoute("evaluations", "approval-options")(r);
