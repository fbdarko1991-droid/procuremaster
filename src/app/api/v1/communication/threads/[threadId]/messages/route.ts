import { communicationRoute } from "@/lib/auth/communication-api";
export const GET = communicationRoute("messages.list");
export const POST = communicationRoute("messages.send");
