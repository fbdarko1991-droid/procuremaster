import "server-only";
import { z } from "zod";
import { apiHandler } from "@/lib/auth/api-handler";
import { requireSession } from "@/lib/auth/session";
import { AppError } from "@/lib/errors";
import { renewalListSchema } from "@/schemas/performance";
import {
  exportPerformance,
  performanceTables,
  renewalTables,
} from "@/lib/performance-export";
import { VendorRepository } from "@/repositories/vendor-repository";
import type { PerformanceProfile, RenewalSummary } from "@/types/performance";

function format(request: Request) {
  return z
    .enum(["pdf", "xlsx"])
    .parse(new URL(request.url).searchParams.get("format"));
}

export function downloadPerformance(
  request: Request,
  context: { params: Promise<{ id: string }> },
) {
  return apiHandler(async () => {
    const { client } = await requireSession("performance.read");
    const id = z.uuid().parse((await context.params).id);
    const output = format(request);
    const profile = (await new VendorRepository(client).rpc(
      "performance_dispatch",
      {
        p_operation: "profiles.get",
        p_payload: { vendorId: id },
      },
    )) as PerformanceProfile;
    return exportPerformance(
      performanceTables(profile),
      "performance-" + id,
      output,
    );
  })(request);
}

export function downloadRenewals(request: Request) {
  return apiHandler(async () => {
    const { client } = await requireSession("renewals.read");
    const output = format(request);
    const repository = new VendorRepository(client);
    const renewals: RenewalSummary[] = [];
    const search = new URL(request.url).searchParams;
    search.delete("format");
    const filters = renewalListSchema.parse(Object.fromEntries(search));
    const pageSize = 100;
    for (let page = 1; ; page++) {
      const { items, total } = (await repository.rpc("performance_dispatch", {
        p_operation: "renewals.list",
        p_payload: { ...filters, page, pageSize },
      })) as { items: RenewalSummary[]; total: number };
      if (total > 10000)
        throw new AppError(
          "VALIDATION_ERROR",
          "The renewal register is too large for a single export.",
          413,
        );
      renewals.push(...items);
      if (items.length < pageSize || page * pageSize >= total) break;
    }
    return exportPerformance(renewalTables(renewals), "renewals", output);
  })(request);
}
