import "server-only";
import { z } from "zod";
import { apiHandler } from "@/lib/auth/api-handler";
import { readJson } from "@/lib/auth/request-security";
import { requireSession } from "@/lib/auth/session";
import { requireVendorSession } from "@/lib/auth/vendor-session";
import { AppError } from "@/lib/errors";
import { VendorRepository } from "@/repositories/vendor-repository";
import {
  communicationCreateThreadSchema,
  communicationEditSchema,
  communicationEntitySchema,
  communicationListSchema,
  communicationReadSchema,
  communicationResults,
  communicationSendSchema,
} from "@/schemas/communication";

const inputs = {
  "threads.create": communicationCreateThreadSchema,
  "messages.send": communicationSendSchema,
  "messages.edit": communicationEditSchema,
  "messages.read": communicationReadSchema,
};

type Operation = keyof typeof communicationResults;
type Mutation = keyof typeof inputs;
export type CommunicationContext = { params: Promise<Record<string, string>> };

export async function communicationRepository(vendor: boolean) {
  const { client } = vendor
    ? await requireVendorSession()
    : await requireSession();
  return new VendorRepository(client);
}

export function communicationRoute(operation: Operation, vendor = false) {
  const mutation = Object.hasOwn(inputs, operation);
  return (request: Request, context: CommunicationContext) =>
    apiHandler(
      async () => {
        const repository = await communicationRepository(vendor);
        const { entityType, entityId, threadId, messageId } =
          await context.params;
        const parent = entityType
          ? {
              entityType: communicationEntitySchema.parse(entityType),
              entityId: z.uuid().parse(entityId),
            }
          : {
              threadId: z.uuid().parse(threadId),
              ...(messageId ? { messageId: z.uuid().parse(messageId) } : {}),
            };
        const input = mutation
          ? inputs[operation as Mutation].parse(await readJson(request, 65536))
          : operation === "threads.list"
            ? {}
            : communicationListSchema.parse(
                Object.fromEntries(new URL(request.url).searchParams),
              );
        const result = communicationResults[operation].safeParse(
          await repository.rpc("communication_dispatch", {
            p_operation: operation,
            p_payload: { ...parent, ...input },
          }),
        );
        if (!result.success)
          throw new AppError(
            "INTERNAL_SERVER_ERROR",
            "The discussion could not be loaded safely. Please try again.",
            503,
          );
        return result.data;
      },
      { mutation },
    )(request);
}
