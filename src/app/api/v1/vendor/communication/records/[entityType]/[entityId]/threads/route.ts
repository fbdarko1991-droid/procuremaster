import { communicationRoute } from "@/lib/auth/communication-api";
export const GET = communicationRoute("threads.list", true);
export const POST = communicationRoute("threads.create", true);
