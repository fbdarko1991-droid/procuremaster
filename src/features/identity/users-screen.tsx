"use client";
import { useCallback, useState } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useForm } from "react-hook-form";
import { Plus } from "lucide-react";
import type {
  Identity,
  RoleSummary,
  UserSummary,
  UserStatus,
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
import { emailCheck, nameCheck, passwordCheck } from "./validation";
type Values = {
  email: string;
  password: string;
  firstName: string;
  lastName: string;
  roleIds: string[];
  status: UserStatus;
};
export function UsersScreen({ identity }: { identity: Identity }) {
  const [search, setSearch] = useState(""),
    [status, setStatus] = useState(""),
    [page, setPage] = useState(1),
    [selected, setSelected] = useState<UserSummary | "new" | null>(null),
    [notice, setNotice] = useState("");
  const client = useQueryClient();
  const canManage = identity.permissions.includes("identity.users.manage");
  const users = useQuery({
    queryKey: ["users", page, search, status],
    queryFn: () =>
      api<UserSummary[]>(
        `users?${new URLSearchParams({ page: String(page), pageSize: "25", search, status })}`,
      ),
  });
  const roles = useQuery({
    queryKey: ["roles"],
    queryFn: () => api<RoleSummary[]>("roles"),
    enabled: canManage,
  });
  const close = useCallback(() => setSelected(null), []);
  const total = users.data?.meta?.totalRecords ?? 0;
  const totalPages = Math.max(1, users.data?.meta?.totalPages ?? 1);
  return (
    <>
      <PageHeader
        title="Users"
        description="Manage team accounts, assigned roles and access to your organization."
        metadata={
          users.data ? `${total} users · 25 per page` : "Organization access"
        }
      >
        {canManage ? (
          <Button onClick={() => setSelected("new")}>
            <Plus />
            Create user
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
        <div className="flex flex-wrap gap-4 border-b p-6">
          <div className="min-w-64 flex-1">
            <label className="sr-only" htmlFor="user-search">
              Search users
            </label>
            <input
              id="user-search"
              type="search"
              placeholder="Search by name or email…"
              className={inputClass}
              value={search}
              onChange={(e) => {
                setSearch(e.target.value);
                setPage(1);
              }}
            />
          </div>
          <div>
            <label className="sr-only" htmlFor="status-filter">
              Filter by status
            </label>
            <select
              id="status-filter"
              className={inputClass}
              value={status}
              onChange={(e) => {
                setStatus(e.target.value);
                setPage(1);
              }}
            >
              <option value="">All statuses</option>
              {["ACTIVE", "INVITED", "SUSPENDED", "DISABLED"].map((value) => (
                <option key={value} value={value}>
                  {value.charAt(0) + value.slice(1).toLowerCase()}
                </option>
              ))}
            </select>
          </div>
        </div>
        {users.isPending ? (
          <Skeleton />
        ) : users.isError ? (
          <div className="p-6">
            <ErrorNotice
              message={users.error.message}
              retry={() => void users.refetch()}
            />
          </div>
        ) : !users.data.data.length ? (
          <Empty
            title={search || status ? "No matching users" : "No users yet"}
            description={
              search || status
                ? "Try a different name, email or account status."
                : "Create an account to give a teammate access."
            }
          >
            {search || status ? (
              <Button
                className={secondaryClass}
                onClick={() => {
                  setSearch("");
                  setStatus("");
                  setPage(1);
                }}
              >
                Clear filters
              </Button>
            ) : canManage ? (
              <Button onClick={() => setSelected("new")}>Create user</Button>
            ) : null}
          </Empty>
        ) : (
          <>
            <div className="overflow-x-auto">
              <table className="w-full text-left">
                <thead className="sticky top-0 bg-muted text-xs text-muted-foreground">
                  <tr className="h-12">
                    <th className="px-6 font-medium">User</th>
                    <th className="px-6 font-medium">Roles</th>
                    <th className="px-6 font-medium">Status</th>
                    <th className="px-6 font-medium">Action</th>
                  </tr>
                </thead>
                <tbody>
                  {users.data.data.map((user) => (
                    <tr
                      key={user.id}
                      className="h-11 border-t hover:bg-muted/50"
                      onClick={canManage ? () => setSelected(user) : undefined}
                    >
                      <td className="px-6 py-3">
                        <p className="font-medium">
                          {user.firstName} {user.lastName}
                          {user.id === identity.user.id ? (
                            <span className="ml-2 text-xs text-muted-foreground">
                              You
                            </span>
                          ) : null}
                        </p>
                        <p className="text-xs text-muted-foreground">
                          {user.email}
                        </p>
                      </td>
                      <td className="px-6">
                        {user.roles.map((role) => role.name).join(", ") ||
                          "No roles"}
                      </td>
                      <td className="px-6">
                        <span
                          className={`inline-flex rounded-lg px-2 py-1 text-xs font-medium ${user.status === "ACTIVE" ? "bg-success/10 text-foreground" : user.status === "DISABLED" ? "bg-destructive/10 text-foreground" : "bg-warning/10 text-foreground"}`}
                        >
                          {user.status.charAt(0) +
                            user.status.slice(1).toLowerCase()}
                        </span>
                      </td>
                      <td className="px-6">
                        {canManage ? (
                          <button
                            className="font-medium underline"
                            aria-label={`Edit ${user.firstName} ${user.lastName}`}
                            onClick={() => setSelected(user)}
                          >
                            Edit user
                          </button>
                        ) : (
                          <span className="text-xs text-muted-foreground">
                            Read only
                          </span>
                        )}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
            <div className="flex items-center justify-between gap-4 border-t p-6">
              <p className="text-xs text-muted-foreground">
                Page {page} of {totalPages}
              </p>
              <div className="flex gap-2">
                <Button
                  className={secondaryClass}
                  disabled={page <= 1 || users.isFetching}
                  onClick={() => setPage((value) => value - 1)}
                >
                  Previous
                </Button>
                <Button
                  className={secondaryClass}
                  disabled={page >= totalPages || users.isFetching}
                  onClick={() => setPage((value) => value + 1)}
                >
                  Next
                </Button>
              </div>
            </div>
          </>
        )}
      </div>
      {selected ? (
        <Panel
          title={selected === "new" ? "Create user" : "Edit user"}
          onClose={close}
        >
          {roles.isPending ? (
            <Skeleton />
          ) : roles.isError ? (
            <ErrorNotice
              message={roles.error.message}
              retry={() => void roles.refetch()}
            />
          ) : (
            <UserForm
              key={selected === "new" ? "new" : selected.id}
              user={selected === "new" ? null : selected}
              roles={roles.data?.data ?? []}
              self={selected !== "new" && selected.id === identity.user.id}
              onClose={close}
              onSaved={async (message) => {
                await client.invalidateQueries({ queryKey: ["users"] });
                setNotice(message);
                close();
              }}
            />
          )}
        </Panel>
      ) : null}
    </>
  );
}
function UserForm({
  user,
  roles,
  self,
  onSaved,
  onClose,
}: {
  user: UserSummary | null;
  roles: RoleSummary[];
  self: boolean;
  onSaved: (message: string) => Promise<void>;
  onClose: () => void;
}) {
  const [error, setError] = useState(""),
    [confirm, setConfirm] = useState(false),
    [disabling, setDisabling] = useState(false);
  const {
    register,
    handleSubmit,
    formState: { errors, isSubmitting },
  } = useForm<Values>({
    mode: "onChange",
    defaultValues: {
      email: user?.email ?? "",
      firstName: user?.firstName ?? "",
      lastName: user?.lastName ?? "",
      roleIds: user?.roles.map((role) => role.id) ?? [],
      status: user?.status ?? "ACTIVE",
      password: "",
    },
  });
  return (
    <form
      noValidate
      className="max-w-[900px] space-y-6"
      onSubmit={handleSubmit(async (values) => {
        setError("");
        try {
          await api(
            user ? `users/${user.id}` : "users",
            user
              ? {
                  firstName: values.firstName,
                  lastName: values.lastName,
                  roleIds: values.roleIds,
                  status: values.status,
                }
              : {
                  email: values.email,
                  firstName: values.firstName,
                  lastName: values.lastName,
                  password: values.password,
                  roleIds: values.roleIds,
                },
            user ? "PUT" : "POST",
          );
          await onSaved(user ? "User updated." : "User created.");
        } catch (e) {
          setError(e instanceof Error ? e.message : "Unable to save user.");
        }
      })}
    >
      {error ? <ErrorNotice message={error} /> : null}
      <Field
        label="First name"
        id="firstName"
        required
        error={errors.firstName?.message}
      >
        <input
          id="firstName"
          aria-required="true"
          className={inputClass}
          aria-invalid={!!errors.firstName}
          {...register("firstName", { validate: nameCheck })}
        />
      </Field>
      <Field
        label="Last name"
        id="lastName"
        required
        error={errors.lastName?.message}
      >
        <input
          id="lastName"
          aria-required="true"
          className={inputClass}
          aria-invalid={!!errors.lastName}
          {...register("lastName", { validate: nameCheck })}
        />
      </Field>
      <Field
        label="Work email"
        id="user-email"
        required
        error={errors.email?.message}
      >
        <input
          id="user-email"
          aria-required="true"
          type="email"
          autoComplete="off"
          disabled={!!user}
          className={inputClass}
          {...register("email", { validate: emailCheck })}
        />
      </Field>
      {!user ? (
        <Field
          label="Initial password"
          id="initial-password"
          required
          error={errors.password?.message}
        >
          <input
            id="initial-password"
            aria-required="true"
            type="password"
            autoComplete="new-password"
            className={inputClass}
            {...register("password", { validate: passwordCheck })}
          />
          <p className="text-xs text-muted-foreground">
            At least 12 characters, uppercase, lowercase, number and special
            character. Share securely with your teammate.
          </p>
        </Field>
      ) : null}
      <fieldset disabled={self} className="space-y-3">
        <legend className="mb-3 font-medium">
          Assigned roles{" "}
          <span aria-hidden="true" className="text-destructive">
            *
          </span>
        </legend>
        {roles.map((role) => (
          <label
            key={role.id}
            className="flex items-start gap-3 rounded-lg border p-4"
          >
            <input
              type="checkbox"
              value={role.id}
              className="mt-1 size-4 accent-primary"
              {...register("roleIds", {
                validate: (value) =>
                  value.length > 0 || "Select at least one role.",
              })}
            />
            <span>
              <span className="block font-medium">{role.name}</span>
              {role.description ? (
                <span className="text-xs text-muted-foreground">
                  {role.description}
                </span>
              ) : null}
            </span>
          </label>
        ))}
        {errors.roleIds ? (
          <p role="alert" className="text-destructive">
            {errors.roleIds.message}
          </p>
        ) : null}
      </fieldset>
      {self ? (
        <p className="rounded-lg bg-muted p-4 text-muted-foreground">
          You can update your name. Another administrator must change your roles
          or account status.
        </p>
      ) : user ? (
        <Field
          label="Account status"
          id="user-status"
          error={errors.status?.message}
        >
          <select
            id="user-status"
            className={inputClass}
            {...register("status", {
              validate: (value) =>
                value !== "INVITED" ||
                "Choose Active or Suspended to update this invited account.",
            })}
          >
            <option value="ACTIVE">Active</option>
            <option value="SUSPENDED">Suspended</option>
            {user.status === "INVITED" ? (
              <option value="INVITED" disabled>
                Invited
              </option>
            ) : null}
            {user.status === "DISABLED" ? (
              <option value="DISABLED">Disabled</option>
            ) : null}
          </select>
        </Field>
      ) : null}
      <div className="flex gap-3 border-t pt-6">
        <Button type="submit" disabled={isSubmitting || disabling}>
          {isSubmitting ? "Saving…" : user ? "Save changes" : "Create user"}
        </Button>
        <Button
          className={secondaryClass}
          onClick={onClose}
          disabled={isSubmitting || disabling}
        >
          Cancel
        </Button>
      </div>
      {user && !self && user.status !== "DISABLED" ? (
        <div className="space-y-4 border-t pt-6">
          <h3 className="font-semibold">Disable account</h3>
          <p className="text-muted-foreground">
            A disabled user loses access to this workspace. Their existing
            records remain available.
          </p>
          {confirm ? (
            <div
              role="alert"
              className="space-y-4 rounded-lg border border-destructive/30 p-4"
            >
              <p>Disable access for {user.email}?</p>
              <div className="flex gap-3">
                <Button
                  className="bg-destructive text-white"
                  disabled={disabling || isSubmitting}
                  onClick={async () => {
                    setDisabling(true);
                    setError("");
                    try {
                      await api(`users/${user.id}/disable`, {});
                      await onSaved("User disabled.");
                    } catch (e) {
                      setError(
                        e instanceof Error
                          ? e.message
                          : "Unable to disable user.",
                      );
                      setDisabling(false);
                    }
                  }}
                >
                  {disabling ? "Disabling…" : "Confirm disable"}
                </Button>
                <Button
                  className={secondaryClass}
                  disabled={disabling}
                  onClick={() => setConfirm(false)}
                >
                  Keep account
                </Button>
              </div>
            </div>
          ) : (
            <Button
              className="bg-destructive text-white"
              onClick={() => setConfirm(true)}
            >
              Disable user
            </Button>
          )}
        </div>
      ) : null}
    </form>
  );
}
