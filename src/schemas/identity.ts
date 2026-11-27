import { z } from "zod";
import { paginationSchema } from "@/schemas/pagination";

export const passwordSchema = z
  .string()
  .min(12, "Use at least 12 characters.")
  .max(72, "Use no more than 72 characters.")
  .regex(/[A-Z]/, "Include an uppercase letter.")
  .regex(/[a-z]/, "Include a lowercase letter.")
  .regex(/[0-9]/, "Include a number.")
  .regex(/[^A-Za-z0-9]/, "Include a special character.");
const email = z.string().trim().max(255).toLowerCase().pipe(z.email());
const name = z.string().trim().min(1).max(100);
const ids = z
  .array(z.uuid())
  .min(1)
  .max(100)
  .refine(
    (values) => new Set(values).size === values.length,
    "Select each item once.",
  );
export const loginSchema = z.strictObject({
  email,
  password: z.string().min(1).max(1024),
});
export const forgotPasswordSchema = z.strictObject({ email });
export const resetPasswordSchema = z
  .strictObject({ password: passwordSchema, confirmPassword: z.string() })
  .refine((value) => value.password === value.confirmPassword, {
    path: ["confirmPassword"],
    message: "Passwords must match.",
  });
export const createUserSchema = z.strictObject({
  email,
  firstName: name,
  lastName: name,
  password: passwordSchema,
  roleIds: ids,
});
export const updateUserSchema = z.strictObject({
  firstName: name,
  lastName: name,
  roleIds: ids,
  status: z.enum(["ACTIVE", "SUSPENDED", "DISABLED"]),
});
export const createRoleSchema = z.strictObject({
  code: z
    .string()
    .trim()
    .regex(
      /^[A-Z][A-Z0-9_]{2,49}$/,
      "Use uppercase letters, numbers and underscores.",
    ),
  name: z.string().trim().min(1).max(100),
  description: z.string().trim().max(1000).default(""),
  permissionIds: ids,
});
export const updateRoleSchema = createRoleSchema.omit({ code: true });
export const userListSchema = paginationSchema.extend({
  search: z.string().trim().max(255).default(""),
  status: z.preprocess(
    (value) => (value === "" ? undefined : value),
    z.enum(["INVITED", "ACTIVE", "SUSPENDED", "DISABLED"]).optional(),
  ),
});
export const uuidSchema = z.uuid();

export const permissionRowSchema = z.object({
  id: z.uuid(),
  code: z.string(),
  name: z.string(),
  module: z.string(),
});
export const roleRowSchema = z.object({
  id: z.uuid(),
  code: z.string(),
  name: z.string(),
  description: z.string().nullable().optional(),
  is_system_role: z.boolean(),
  permissions: z.array(permissionRowSchema).default([]),
});
export const userRowSchema = z.object({
  id: z.uuid(),
  code: z.string(),
  organization_id: z.uuid(),
  email: z.email(),
  first_name: z.string(),
  last_name: z.string(),
  status: z.enum(["INVITED", "ACTIVE", "SUSPENDED", "DISABLED"]),
  roles: z.array(roleRowSchema),
});
export const identityRowSchema = z.object({
  user: userRowSchema,
  permissions: z.array(z.string()),
});
export type CreateUserInput = z.infer<typeof createUserSchema>;
export type UpdateUserInput = z.infer<typeof updateUserSchema>;
export type CreateRoleInput = z.infer<typeof createRoleSchema>;
export type UpdateRoleInput = z.infer<typeof updateRoleSchema>;
