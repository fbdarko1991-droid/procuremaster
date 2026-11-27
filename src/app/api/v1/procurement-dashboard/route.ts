import { apiHandler } from "@/lib/auth/api-handler";
import { procurement } from "@/lib/auth/procurement";
export const GET = apiHandler(async () => (await procurement()).dashboard());
