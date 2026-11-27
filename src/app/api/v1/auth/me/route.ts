import { apiHandler } from "@/lib/auth/api-handler";
import { requireSession } from "@/lib/auth/session";
export const GET = apiHandler(async () => (await requireSession()).identity);
