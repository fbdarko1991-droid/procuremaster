import { communicationRoute } from "@/lib/auth/communication-api";
export const GET = communicationRoute("threads.list");
export const POST = communicationRoute("threads.create");
