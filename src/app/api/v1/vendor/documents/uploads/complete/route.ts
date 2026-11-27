import { apiHandler } from "@/lib/auth/api-handler";
import { vendorDocuments } from "@/lib/auth/vendor";
import { readJson } from "@/lib/auth/request-security";
import { completionSchema } from "@/schemas/documents";
export const maxDuration = 60;
export const POST = apiHandler(
  async (request) =>
    (await vendorDocuments()).complete(
      completionSchema.parse(await readJson(request)).reservationId,
    ),
  { mutation: true },
);
