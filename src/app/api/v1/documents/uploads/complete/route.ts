import { apiHandler } from "@/lib/auth/api-handler";
import { documents } from "@/lib/auth/documents";
import { readJson } from "@/lib/auth/request-security";
import { completionSchema } from "@/schemas/documents";

export const maxDuration = 60;
export const POST = apiHandler(
  async (request) => {
    const input = completionSchema.parse(await readJson(request));
    return (await documents()).complete(input.reservationId);
  },
  { mutation: true },
);
