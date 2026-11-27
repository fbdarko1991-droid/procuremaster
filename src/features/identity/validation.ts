import { z } from "zod";
export const emailCheck = (value: string) =>
  z.email().safeParse(value).success || "Enter a valid email address.";
export const passwordCheck = (value: string) =>
  z
    .string()
    .min(12)
    .max(72)
    .regex(/[A-Z]/)
    .regex(/[a-z]/)
    .regex(/[0-9]/)
    .regex(/[^A-Za-z0-9]/)
    .safeParse(value).success ||
  "Use 12–72 characters with uppercase, lowercase, a number and a special character.";
export const nameCheck = (value: string) =>
  z.string().trim().min(1).max(100).safeParse(value).success ||
  "Enter a name of 1–100 characters.";
