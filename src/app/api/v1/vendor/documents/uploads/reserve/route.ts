import { apiHandler } from "@/lib/auth/api-handler";
import { vendorDocuments } from "@/lib/auth/vendor";
import { readJson } from "@/lib/auth/request-security";
export const POST = apiHandler(
  async (request) => (await vendorDocuments()).reserve(await readJson(request)),
  { mutation: true },
);
