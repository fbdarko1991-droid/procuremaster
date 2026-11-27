import { apiHandler } from "@/lib/auth/api-handler";
import { procurement } from "@/lib/auth/procurement";
import { readJson } from "@/lib/auth/request-security";
export const GET = apiHandler(async () => (await procurement()).departments());
export const POST = apiHandler(
  async (request) =>
    (await procurement("departments.manage")).saveDepartment(
      await readJson(request),
    ),
  { mutation: true },
);
