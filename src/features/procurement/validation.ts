export type DraftValues = {
  title: string;
  description: string;
  businessJustification: string;
  departmentId: string;
  estimatedBudget: string;
  requiredDeliveryDate: string;
  requirementLines: string;
};
export function draftPayload(v: DraftValues, wizardStep: number) {
  return {
    title: v.title,
    description: v.description,
    businessJustification: v.businessJustification,
    departmentId: v.departmentId || null,
    estimatedBudget: v.estimatedBudget || null,
    requiredDeliveryDate: v.requiredDeliveryDate || null,
    requirements: v.requirementLines
      .split("\n")
      .map((x) => x.trim())
      .filter(Boolean),
    wizardStep,
  };
}
export function submissionError(v: Omit<DraftValues, "requirementLines">) {
  if (!v.title.trim() || v.title.length > 255)
    return "Enter a title of 1 to 255 characters.";
  if (!v.departmentId) return "Choose an active department.";
  if (!v.description.trim()) return "Describe your requirements.";
  if (!v.businessJustification.trim())
    return "Enter the business justification.";
  if (
    !/^(?:0|[1-9]\d{0,15})(\.\d{1,2})?$/.test(v.estimatedBudget) ||
    !/[1-9]/.test(v.estimatedBudget)
  )
    return "Enter a positive budget with up to two decimal places.";
  if (
    !/^\d{4}-\d{2}-\d{2}$/.test(v.requiredDeliveryDate) ||
    Number.isNaN(Date.parse(v.requiredDeliveryDate)) ||
    new Date(v.requiredDeliveryDate).toISOString().slice(0, 10) !==
      v.requiredDeliveryDate
  )
    return "Enter the required delivery date.";
  return "";
}
export function safeNotificationHref(href: string, vendor = false) {
  const fallback = vendor ? "/vendor/notifications" : "/notifications";
  const allowed = vendor
    ? /^\/vendor\/(?:profile|(?:rfps|proposals|purchase-orders|invoices)\/[\w-]+)$/
    : /^\/(?:(?:procurements|rfps|proposals|approvals|contracts|renewals|purchase-orders|invoices|vendors)(?:\/[\w-]+)?|ai\/jobs\/[\w-]+|evaluations\/[\w-]+|performance\/vendors\/[\w-]+)$/;
  const path = href.split(/[?#]/, 1)[0];
  return path && allowed.test(path) && !/[\\\u0000-\u001F\u007F]/u.test(href)
    ? href
    : fallback;
}
