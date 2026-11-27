import { apiHandler } from "@/lib/auth/api-handler";
import { vendorDocuments } from "@/lib/auth/vendor";
import { readJson } from "@/lib/auth/request-security";
import { completionSchema } from "@/schemas/documents";
export const POST = apiHandler(
  async (request) =>
    (await vendorDocuments()).cancel(
      completionSchema.parse(await readJson(request)).reservationId,
    ),
  { mutation: true },
);
