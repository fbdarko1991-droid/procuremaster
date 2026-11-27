import "server-only";
import { z } from "zod";
import { AppError } from "@/lib/errors";
import * as schemas from "@/schemas/procurement";
import {
  departmentResult,
  procurementDetailResult,
  procurementResult,
  rfpDetailResult,
  rfpResult,
  notificationResult,
  dashboardResult,
  type ProcurementRepository,
} from "@/repositories/procurement-repository";
import type { Identity } from "@/types/identity";

const uuid = z.uuid();
const listOf = <T>(schema: z.ZodType<T>) =>
  z.object({ items: z.array(schema), total: z.number().int().nonnegative() });
const ok = z.object({ ok: z.literal(true) });

export class ProcurementService {
  constructor(
    private readonly identity: Identity,
    private readonly repository: ProcurementRepository,
  ) {}
  private guard(...permissions: string[]) {
    if (
      this.identity.user.status !== "ACTIVE" ||
      (permissions.length &&
        !permissions.some((permission) =>
          this.identity.permissions.includes(permission),
        ))
    )
      throw new AppError(
        "FORBIDDEN",
        "You do not have permission to perform this action.",
        403,
      );
  }
  departments() {
    this.guard("departments.read", "departments.manage");
    return this.repository.call(
      "departments.list",
      {},
      z.array(departmentResult),
    );
  }
  saveDepartment(input: unknown, id?: string) {
    this.guard("departments.manage");
    return this.repository.call(
      "departments.save",
      {
        ...schemas.departmentSaveSchema.parse(input),
        ...(id ? { id: uuid.parse(id) } : {}),
      },
      departmentResult,
    );
  }
  dashboard() {
    this.guard();
    return this.repository.call("dashboard", {}, dashboardResult);
  }
  listRequests(input: unknown) {
    this.guard("procurements.read_own", "procurements.read_all");
    return this.repository.call(
      "requests.list",
      schemas.procurementListSchema.parse(input),
      listOf(procurementResult),
    );
  }
  getRequest(id: string) {
    this.guard("procurements.read_own", "procurements.read_all");
    return this.repository.call(
      "requests.get",
      { id: uuid.parse(id) },
      procurementDetailResult,
    );
  }
  createRequest(input: unknown) {
    this.guard("procurements.create");
    return this.repository.call(
      "requests.create",
      schemas.procurementCreateSchema.parse(input),
      procurementDetailResult,
    );
  }
  saveRequest(id: string, input: unknown) {
    this.guard("procurements.edit_own");
    return this.repository.call(
      "requests.save",
      { ...schemas.procurementSaveSchema.parse(input), id: uuid.parse(id) },
      procurementDetailResult,
    );
  }
  transitionRequest(id: string, input: unknown) {
    const data = schemas.requestTransitionSchema.parse(input);
    if (data.action === "submit") this.guard("procurements.submit");
    else if (data.action === "archive")
      this.guard("procurements.edit_own", "procurements.review");
    else this.guard("procurements.review");
    return this.repository.call(
      "requests.transition",
      { ...data, id: uuid.parse(id) },
      procurementDetailResult,
    );
  }
  amend(id: string, input: unknown) {
    this.guard("procurements.amend");
    return this.repository.call(
      "requests.amend",
      { ...schemas.amendmentSchema.parse(input), id: uuid.parse(id) },
      procurementDetailResult,
    );
  }
  decideAmendment(id: string, amendmentId: string, input: unknown) {
    this.guard("procurements.review");
    return this.repository.call(
      "requests.amend_decide",
      {
        ...schemas.amendmentDecisionSchema.parse(input),
        id: uuid.parse(id),
        amendmentId: uuid.parse(amendmentId),
      },
      procurementDetailResult,
    );
  }
  listRfps(input: unknown) {
    this.guard("rfps.read", "rfps.manage");
    return this.repository.call(
      "rfps.list",
      schemas.rfpListSchema.parse(input),
      listOf(rfpResult),
    );
  }
  getRfp(id: string) {
    this.guard("rfps.read", "rfps.manage");
    return this.repository.call(
      "rfps.get",
      { id: uuid.parse(id) },
      rfpDetailResult,
    );
  }
  createRfp(input: unknown) {
    this.guard("rfps.manage");
    return this.repository.call(
      "rfps.create",
      schemas.rfpCreateSchema.parse(input),
      rfpDetailResult,
    );
  }
  saveRfp(id: string, input: unknown) {
    this.guard("rfps.manage");
    return this.repository.call(
      "rfps.save",
      { ...schemas.rfpSaveSchema.parse(input), id: uuid.parse(id) },
      rfpDetailResult,
    );
  }
  transitionRfp(id: string, input: unknown) {
    const data = schemas.rfpTransitionSchema.parse(input);
    this.guard(data.action === "publish" ? "rfps.publish" : "rfps.manage");
    return this.repository.call(
      "rfps.transition",
      { ...data, id: uuid.parse(id) },
      rfpDetailResult,
    );
  }
  restoreRfp(id: string, input: unknown) {
    this.guard("rfps.manage");
    return this.repository.call(
      "rfps.restore",
      { ...schemas.rfpRestoreSchema.parse(input), id: uuid.parse(id) },
      rfpDetailResult,
    );
  }
  async generationContext(id: string) {
    this.guard("rfps.manage");
    const rfp = await this.getRfp(id);
    if (!["DRAFT", "UNDER_REVIEW"].includes(rfp.status))
      throw new AppError(
        "CONFLICT",
        "Begin an RFP revision before generating changes.",
        409,
      );
    const request = await this.getRequest(rfp.procurementRequestId);
    if (request.reviewStatus !== "APPROVED")
      throw new AppError(
        "CONFLICT",
        "The request must be approved before RFP generation.",
        409,
      );
    return { rfp, request };
  }
  notifications(input: unknown) {
    this.guard("notifications.read");
    return this.repository.call(
      "notifications.list",
      schemas.paginationSchema.parse(input),
      listOf(notificationResult),
    );
  }
  readNotification(id: string) {
    this.guard("notifications.read");
    return this.repository.call(
      "notifications.read",
      { id: uuid.parse(id) },
      ok,
    );
  }
}
