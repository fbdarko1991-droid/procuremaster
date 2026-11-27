import { intelligenceRoute } from "@/lib/auth/intelligence-api";
export const maxDuration = 300;
export const GET = (r: Request) => intelligenceRoute("jobs", "list")(r);
export const POST = (r: Request) => intelligenceRoute("jobs", "create")(r);
