import { apiHandler } from "@/lib/auth/api-handler";
import { documents } from "@/lib/auth/documents";

export async function GET(
  request: Request,
  context: { params: Promise<{ id: string }> },
) {
  return apiHandler(async () =>
    (await documents()).versions((await context.params).id),
  )(request);
}
