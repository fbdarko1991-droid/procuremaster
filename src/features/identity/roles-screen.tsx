"use client";
import { useCallback, useState } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useForm } from "react-hook-form";
import { Plus, ShieldCheck, LockKeyhole } from "lucide-react";
import type {
  Identity,
  PermissionSummary,
  RoleSummary,
} from "@/types/identity";
import { Button } from "@/components/ui/button";
import {
  api,
  PageHeader,
  Panel,
  Field,
  ErrorNotice,
  Empty,
  Skeleton,
  inputClass,
  secondaryClass,
} from "./ui";
import { nameCheck } from "./validation";
type Values = {
  code: string;
  name: string;
  description: string;
  permissionIds: string[];
};
export function RolesScreen({ identity }: { identity: Identity }) {
  const [selected, setSelected] = useState<RoleSummary | "new" | null>(null),
    [notice, setNotice] = useState("");
  const client = useQueryClient();
  const canManage = identity.permissions.includes("identity.roles.manage");
  const close = useCallback(() => setSelected(null), []);
  const roles = useQuery({
    queryKey: ["roles"],
    queryFn: () => api<RoleSummary[]>("roles"),
  });
  const permissions = useQuery({
    queryKey: ["permissions"],
    queryFn: () => api<PermissionSummary[]>("permissions"),
    enabled: canManage,
  });
  return (
    <>
      <PageHeader
        title="Roles & permissions"
        description="Define what your team can access and manage in the workspace."
        metadata={
          roles.data
            ? `${roles.data.data.length} roles · Organization access policies`
            : "Organization access policies"
        }
      >
        {canManage ? (
          <Button onClick={() => setSelected("new")}>
            <Plus />
            Create role
          </Button>
        ) : null}
      </PageHeader>
      {notice ? (
        <p
          role="status"
          className="mb-6 rounded-lg border border-success/30 bg-success/10 p-4"
        >
          {notice}
        </p>
      ) : null}
      <div className="rounded-xl border bg-white shadow-sm">
        {roles.isPending ? (
          <Skeleton />
        ) : roles.isError ? (
          <div className="p-6">
            <ErrorNotice
              message={roles.error.message}
              retry={() => void roles.refetch()}
            />
          </div>
        ) : !roles.data.data.length ? (
          <Empty
            title="No roles yet"
            description="Create a custom role to define your team’s access."
          >
            {canManage ? (
              <Button onClick={() => setSelected("new")}>Create role</Button>
            ) : null}
          </Empty>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left">
              <thead className="sticky top-0 bg-muted text-xs text-muted-foreground">
                <tr className="h-12">
                  <th className="px-6 font-medium">Role</th>
                  <th className="px-6 font-medium">Type</th>
                  <th className="px-6 font-medium">Permissions</th>
                  <th className="px-6 font-medium">Action</th>
                </tr>
              </thead>
              <tbody>
                {roles.data.data.map((role) => (
                  <tr
                    key={role.id}
                    className="h-11 cursor-pointer border-t hover:bg-muted/50"
                    onClick={() => setSelected(role)}
                  >
                    <td className="px-6 py-4">
                      <div className="flex items-center gap-3">
                        <ShieldCheck
                          className="size-4 text-muted-foreground"
                          aria-hidden="true"
                        />
                        <div>
                          <p className="font-medium">{role.name}</p>
                          <p className="text-xs text-muted-foreground">
                            {role.description ?? role.code}
                          </p>
                        </div>
                      </div>
                    </td>
                    <td className="px-6">
                      <span className="rounded-lg bg-muted px-2 py-1 text-xs font-medium">
                        {role.isSystemRole ? "System role" : "Custom role"}
                      </span>
                    </td>
                    <td className="px-6">
                      {role.permissions.length} permissions
                    </td>
                    <td className="px-6">
                      <button
                        className="font-medium underline"
                        aria-label={`View ${role.name}`}
                        onClick={() => setSelected(role)}
                      >
                        {role.isSystemRole || !canManage
                          ? "View role"
                          : "Edit role"}
                      </button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>
      <p className="mt-4 flex items-center gap-2 text-xs text-muted-foreground">
        <LockKeyhole className="size-4" aria-hidden="true" />
        System roles are managed by the platform and cannot be edited.
      </p>
      {selected ? (
        <Panel
          title={
            selected === "new"
              ? "Create role"
              : selected.isSystemRole || !canManage
                ? "Role details"
                : "Edit role"
          }
          onClose={close}
        >
          {canManage && permissions.isPending ? (
            <Skeleton />
          ) : canManage && permissions.isError ? (
            <ErrorNotice
              message={permissions.error.message}
              retry={() => void permissions.refetch()}
            />
          ) : (
            <RoleForm
              key={selected === "new" ? "new" : selected.id}
              role={selected === "new" ? null : selected}
              permissions={
                permissions.data?.data ??
                (selected !== "new" ? selected.permissions : [])
              }
              actorPermissions={identity.permissions}
              readOnly={
                selected !== "new" && (selected.isSystemRole || !canManage)
              }
              onClose={close}
              onSaved={async () => {
                await client.invalidateQueries({ queryKey: ["roles"] });
                setNotice(
                  selected === "new" ? "Role created." : "Role updated.",
                );
                close();
              }}
            />
          )}
        </Panel>
      ) : null}
    </>
  );
}
function RoleForm({
  role,
  permissions,
  actorPermissions,
  readOnly,
  onSaved,
  onClose,
}: {
  role: RoleSummary | null;
  permissions: PermissionSummary[];
  actorPermissions: string[];
  readOnly: boolean;
  onSaved: () => Promise<void>;
  onClose: () => void;
}) {
  const [error, setError] = useState("");
  const {
    register,
    handleSubmit,
    formState: { errors, isSubmitting },
  } = useForm<Values>({
    mode: "onChange",
    defaultValues: {
      code: role?.code ?? "",
      name: role?.name ?? "",
      description: role?.description ?? "",
      permissionIds: role?.permissions.map((permission) => permission.id) ?? [],
    },
  });
  const modules = [
    ...new Set(permissions.map((permission) => permission.module)),
  ];
  return (
    <form
      className="max-w-[900px] space-y-6"
      noValidate
      onSubmit={handleSubmit(async (values) => {
        setError("");
        try {
          await api(
            role ? `roles/${role.id}` : "roles",
            role
              ? {
                  name: values.name,
                  description: values.description,
                  permissionIds: values.permissionIds,
                }
              : values,
            role ? "PUT" : "POST",
          );
          await onSaved();
        } catch (e) {
          setError(e instanceof Error ? e.message : "Unable to save role.");
        }
      })}
    >
      {error ? <ErrorNotice message={error} /> : null}
      {readOnly ? (
        <p className="rounded-lg bg-muted p-4 text-muted-foreground">
          {role?.isSystemRole
            ? "This system role is read only. Its permissions are managed by the platform."
            : "You have permission to view this role."}
        </p>
      ) : null}
      <Field
        label="Role name"
        id="role-name"
        required
        error={errors.name?.message}
      >
        <input
          id="role-name"
          aria-required="true"
          className={inputClass}
          readOnly={readOnly}
          {...register("name", { validate: nameCheck })}
        />
      </Field>
      <Field
        label="Role code"
        id="role-code"
        required
        error={errors.code?.message}
      >
        <input
          id="role-code"
          aria-required="true"
          className={inputClass}
          readOnly={!!role || readOnly}
          {...register("code", {
            validate: (value) =>
              /^[A-Z][A-Z0-9_]{2,49}$/.test(value) ||
              "Use 3–50 uppercase letters, numbers or underscores, starting with a letter.",
          })}
        />
        <p className="text-xs text-muted-foreground">
          A unique identifier, for example TEAM_COORDINATOR. Cannot be changed
          after creation.
        </p>
      </Field>
      <Field
        label="Description"
        id="role-description"
        error={errors.description?.message}
      >
        <textarea
          id="role-description"
          className={`${inputClass} h-24 py-3`}
          readOnly={readOnly}
          {...register("description", {
            maxLength: {
              value: 500,
              message: "Use no more than 500 characters.",
            },
          })}
        />
      </Field>
      <div className="space-y-4">
        <h3 className="text-lg font-semibold">Permissions</h3>
        {!readOnly ? (
          <p className="text-muted-foreground">
            You can grant permissions that are included in your own access.
          </p>
        ) : null}
        {modules.map((module) => (
          <fieldset key={module} className="space-y-3 rounded-lg border p-4">
            <legend className="px-2 font-medium capitalize">{module}</legend>
            {permissions
              .filter((permission) => permission.module === module)
              .map((permission) => (
                <label key={permission.id} className="flex items-start gap-3">
                  <input
                    type="checkbox"
                    value={permission.id}
                    disabled={
                      readOnly || !actorPermissions.includes(permission.code)
                    }
                    className="mt-1 size-4 accent-primary"
                    {...register("permissionIds", {
                      validate: (value) =>
                        readOnly ||
                        value.length > 0 ||
                        "Select at least one permission.",
                    })}
                  />
                  <span>
                    <span className="block font-medium">{permission.name}</span>
                    <span className="text-xs text-muted-foreground">
                      {permission.code}
                    </span>
                  </span>
                </label>
              ))}
          </fieldset>
        ))}
        {errors.permissionIds ? (
          <p role="alert" className="text-destructive">
            {errors.permissionIds.message}
          </p>
        ) : null}
        {!permissions.length ? (
          <p className="text-muted-foreground">No permissions assigned.</p>
        ) : null}
      </div>
      <div className="flex gap-3 border-t pt-6">
        {!readOnly ? (
          <Button type="submit" disabled={isSubmitting}>
            {isSubmitting ? "Saving…" : role ? "Save changes" : "Create role"}
          </Button>
        ) : null}
        <Button
          className={secondaryClass}
          onClick={onClose}
          disabled={isSubmitting}
        >
          {readOnly ? "Close" : "Cancel"}
        </Button>
      </div>
    </form>
  );
}
