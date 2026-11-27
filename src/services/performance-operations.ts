import { z } from "zod";
import * as schemas from "@/schemas/performance";

const read = (
  permission: string,
  query?:
    typeof schemas.performanceListSchema | typeof schemas.renewalListSchema,
) => ({ permission, query, input: undefined });
const write = (
  permission: string,
  input = z.strictObject({}) as z.ZodType<Record<string, unknown>>,
) => ({ permission, query: undefined, input });
const performanceRead = "performance.read";
const performanceManage = "performance.manage";
const renewalRead = "renewals.read";
const renewalManage = "renewals.manage";

export const performanceOperations = {
  "profiles.list": read(performanceRead, schemas.performanceListSchema),
  "profiles.get": read(performanceRead),
  "reviews.get": read(performanceRead),
  "reviews.create": write(
    performanceManage,
    schemas.performanceReviewCreateSchema,
  ),
  "reviews.save": write(performanceManage, schemas.performanceReviewSaveSchema),
  "reviews.complete": write(
    performanceManage,
    schemas.performanceReviewCompleteSchema,
  ),
  "deliveries.record": write(
    performanceManage,
    schemas.performanceDeliverySchema,
  ),
  "compliance.save": write(
    performanceManage,
    schemas.performanceComplianceSchema,
  ),
  "compliance.documents": read(performanceManage),
  "compliance.versions": read(performanceManage),
  "renewals.list": read(renewalRead, schemas.renewalListSchema),
  "renewals.get": read(renewalRead),
  "renewals.start": write(renewalManage, schemas.renewalStartSchema),
  "renewals.contribute": write(
    "renewals.contribute",
    schemas.renewalContributionSchema,
  ),
  "renewals.decide": write(renewalManage, schemas.renewalDecisionSchema),
  "renewals.ai": write(renewalManage, schemas.renewalAiSchema),
  "reminders.acknowledge": write(renewalRead),
  "reminders.sweep": write(renewalManage),
};
