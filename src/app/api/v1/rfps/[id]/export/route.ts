import { z } from "zod";
import { apiHandler } from "@/lib/auth/api-handler";
import { procurement } from "@/lib/auth/procurement";
import { exportRfp } from "@/lib/rfps/export-rfp";
export const maxDuration = 60;
export async function GET(
  request: Request,
  context: { params: Promise<{ id: string }> },
) {
  return apiHandler(async () => {
    const format = z
      .enum(["pdf", "docx"])
      .parse(new URL(request.url).searchParams.get("format"));
    const rfp = await (await procurement()).getRfp((await context.params).id);
    const exported = await exportRfp(rfp, format);
    return new Response(Buffer.from(exported.bytes), {
      headers: {
        "Content-Type": exported.mimeType,
        "Content-Disposition": `attachment; filename="${rfp.code}.${exported.extension}"`,
        "Cache-Control": "private, no-store",
        "X-Content-Type-Options": "nosniff",
      },
    });
  })(request);
}
