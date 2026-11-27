import { apiHandler } from "@/lib/auth/api-handler";
import { procurement } from "@/lib/auth/procurement";
import { readJson } from "@/lib/auth/request-security";
export async function POST(
  request: Request,
  context: { params: Promise<{ id: string; amendmentId: string }> },
) {
  return apiHandler(
    async () => {
      const { id, amendmentId } = await context.params;
      return (await procurement("procurements.review")).decideAmendment(
        id,
        amendmentId,
        await readJson(request),
      );
    },
    { mutation: true },
  )(request);
}
