import { communicationRoute } from "@/lib/auth/communication-api";
export const GET = communicationRoute("messages.list", true);
export const POST = communicationRoute("messages.send", true);
