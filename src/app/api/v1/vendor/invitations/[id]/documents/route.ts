import { apiHandler } from "@/lib/auth/api-handler";
import { vendorDocuments } from "@/lib/auth/vendor";
import { documentListSchema } from "@/schemas/documents";
import { successResponse } from "@/lib/api-response";
export async function GET(
  request: Request,
  c: { params: Promise<{ id: string }> },
) {
  return apiHandler(async () => {
    const q = documentListSchema.parse(
      Object.fromEntries(new URL(request.url).searchParams),
    );
    const result = await (
      await vendorDocuments(false)
    ).rfpDocuments((await c.params).id);
    const filtered = q.search
      ? result.items.filter((d) =>
          (d.fileName + " " + d.code)
            .toLowerCase()
            .includes(q.search.toLowerCase()),
        )
      : result.items;
    return successResponse(
      filtered.slice((q.page - 1) * q.pageSize, q.page * q.pageSize),
      {
        page: q.page,
        pageSize: q.pageSize,
        totalRecords: filtered.length,
        totalPages: Math.ceil(filtered.length / q.pageSize),
      },
    );
  })(request);
}
