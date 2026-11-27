export type ProposalFormValues = {
  title: string;
  executiveSummary: string;
  proposedValue: string;
  currencyCode: string;
  submissionNotes: string;
  wizardStep: number;
};
export const validProposalAmount = (value: string) =>
  /^(?:0|[1-9]\d{0,15})(?:\.\d{1,2})?$/.test(value) && /[1-9]/.test(value);
export function proposalDraftPayload(values: ProposalFormValues) {
  const { proposedValue, currencyCode, ...text } = values;
  return {
    ...text,
    ...(proposedValue === ""
      ? { proposedValue: null }
      : validProposalAmount(proposedValue)
        ? { proposedValue }
        : {}),
    ...(/^[A-Z]{3}$/.test(currencyCode) ? { currencyCode } : {}),
  };
}
export function proposalSubmissionError(
  values: ProposalFormValues,
): string | null {
  if (!values.title.trim() || values.title.length > 255)
    return "Enter a proposal title of at most 255 characters in Summary.";
  if (
    !values.executiveSummary.trim() ||
    values.executiveSummary.length > 100000
  )
    return "Enter an executive summary in Summary (at most 100,000 characters).";
  if (!validProposalAmount(values.proposedValue))
    return "Enter a positive total proposed value with at most two decimal places in Pricing.";
  if (!/^[A-Z]{3}$/.test(values.currencyCode))
    return "Enter a three-letter uppercase currency code in Pricing.";
  if (values.submissionNotes.length > 10000)
    return "Use at most 10,000 characters for submission notes.";
  return null;
}
