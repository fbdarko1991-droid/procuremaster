"use client";

import type { z } from "zod";
import { useSearchParams } from "next/navigation";
import { useState } from "react";
import type {
  CommunicationEntity,
  communicationResults,
  globalActivityResultSchema,
} from "@/schemas/communication";

export interface RecordScope {
  entityType: CommunicationEntity;
  entityId: string;
  vendor?: boolean;
}

export type ThreadList = z.infer<(typeof communicationResults)["threads.list"]>;
export type ThreadSummary = ThreadList["items"][number];
export type MessageRecipient = ThreadList["eligibleRecipients"][number];
export type MessagePage = z.infer<
  (typeof communicationResults)["messages.list"]
>;
export type ActivityPage = z.infer<
  (typeof communicationResults)["activity.list"]
>;
export type GlobalActivityPage = z.infer<typeof globalActivityResultSchema>;

export function communicationPrefix(vendor?: boolean) {
  return vendor ? "vendor/communication" : "communication";
}

export function useCommunicationTab(initial = "Overview") {
  const linkedThread = useSearchParams().get("threadId");
  const [choice, setChoice] = useState<{ tab: string; link: string | null }>();
  const tab =
    choice?.link === linkedThread
      ? choice.tab
      : linkedThread
        ? "Messages"
        : initial;
  return [
    tab,
    (tab: string) => setChoice({ tab, link: linkedThread }),
  ] as const;
}
