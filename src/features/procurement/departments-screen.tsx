"use client";
import { useCallback, useState } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useForm } from "react-hook-form";
import type { Identity, UserSummary } from "@/types/identity";
import type { Department } from "@/types/procurement";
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
} from "@/features/identity/ui";
import { RecordsTable } from "./records-table";
export function DepartmentsScreen({ identity }: { identity: Identity }) {
  const [selected, setSelected] = useState<Department | "new" | null>(null);
  const close = useCallback(() => setSelected(null), []);
  const client = useQueryClient();
  const manage = identity.permissions.includes("departments.manage");
  const q = useQuery({
    queryKey: ["departments"],
    queryFn: () => api<Department[]>("departments"),
  });
  const users = useQuery({
    queryKey: ["department-users"],
    queryFn: async () => {
      const first = await api<UserSummary[]>(
        "users?pageSize=100&status=ACTIVE",
      );
      const pages = first.meta?.totalPages ?? 1;
      const remaining = await Promise.all(
        Array.from({ length: Math.max(0, pages - 1) }, (_, i) =>
          api<UserSummary[]>(`users?pageSize=100&status=ACTIVE&page=${i + 2}`),
        ),
      );
      return [...first.data, ...remaining.flatMap((p) => p.data)].filter(
        (u) => u.status === "ACTIVE",
      );
    },
    enabled: manage,
  });
  return (
    <>
      <PageHeader
        title="Departments"
        description="Set up departments and assign the people responsible for procurement."
        metadata={
          q.data ? `${q.data.data.length} departments` : "Organization setup"
        }
      >
        {manage ? (
          <Button onClick={() => setSelected("new")}>Create department</Button>
        ) : null}
      </PageHeader>
      <div className="rounded-xl border bg-white">
        {q.isPending ? (
          <Skeleton />
        ) : q.isError ? (
          <ErrorNotice
            message={q.error.message}
            retry={() => void q.refetch()}
          />
        ) : q.data.data.length ? (
          <RecordsTable
            items={q.data.data}
            onSelect={manage ? setSelected : undefined}
            columns={[
              {
                key: "name",
                title: "Department",
                render: (d) =>
                  manage ? (
                    <button
                      className="font-medium underline"
                      onClick={() => setSelected(d)}
                    >
                      {d.name}
                    </button>
                  ) : (
                    d.name
                  ),
              },
              { key: "code", title: "Code", render: (d) => d.code },
              {
                key: "head",
                title: "Department head",
                render: (d) => {
                  const u = users.data?.find((u) => u.id === d.headUserId);
                  return u
                    ? `${u.firstName} ${u.lastName}`
                    : d.headUserId
                      ? "Assigned"
                      : "Not assigned";
                },
              },
              { key: "status", title: "Status", render: (d) => d.status },
            ]}
          />
        ) : (
          <Empty
            title="No departments yet"
            description="Create your organization's departments before submitting requests."
          />
        )}
      </div>
      {selected ? (
        <Panel
          title={selected === "new" ? "Create department" : "Edit department"}
          onClose={close}
        >
          {users.isPending ? (
            <Skeleton />
          ) : users.isError ? (
            <ErrorNotice
              message={users.error.message}
              retry={() => void users.refetch()}
            />
          ) : (
            <DepartmentForm
              department={selected === "new" ? undefined : selected}
              users={users.data ?? []}
              onSaved={async () => {
                await client.invalidateQueries({ queryKey: ["departments"] });
                await client.invalidateQueries({ queryKey: ["users"] });
                close();
              }}
            />
          )}
        </Panel>
      ) : null}
    </>
  );
}
function DepartmentForm({
  department,
  users,
  onSaved,
}: {
  department?: Department;
  users: UserSummary[];
  onSaved: () => Promise<void>;
}) {
  const [error, setError] = useState("");
  const {
    register,
    handleSubmit,
    formState: { errors, isSubmitting },
  } = useForm<{
    name: string;
    description: string;
    headUserId: string;
    status: "ACTIVE" | "INACTIVE";
    userIds: string[];
  }>({
    mode: "onChange",
    defaultValues: {
      name: department?.name ?? "",
      description: department?.description ?? "",
      headUserId: department?.headUserId ?? "",
      status: department?.status ?? "ACTIVE",
      userIds: [],
    },
  });
  return (
    <form
      className="max-w-[900px] space-y-6"
      onSubmit={handleSubmit(async (v) => {
        setError("");
        try {
          await api(
            department ? `departments/${department.id}` : "departments",
            { ...v, headUserId: v.headUserId || null },
            department ? "PUT" : "POST",
          );
          await onSaved();
        } catch (e) {
          setError(
            e instanceof Error ? e.message : "Unable to save department.",
          );
        }
      })}
    >
      {error ? <ErrorNotice message={error} /> : null}
      <Field
        label="Department name"
        id="department-name"
        required
        error={errors.name?.message}
      >
        <input
          id="department-name"
          className={inputClass}
          {...register("name", {
            required: "Enter a name.",
            maxLength: {
              value: 255,
              message: "Use no more than 255 characters.",
            },
          })}
        />
      </Field>
      <Field label="Description" id="department-description">
        <textarea
          id="department-description"
          className={`${inputClass} h-24 py-4`}
          {...register("description")}
        />
      </Field>
      <Field label="Department head" id="department-head">
        <select
          id="department-head"
          className={inputClass}
          {...register("headUserId")}
        >
          <option value="">Not assigned</option>
          {users.map((u) => (
            <option key={u.id} value={u.id}>
              {u.firstName} {u.lastName} · {u.email}
            </option>
          ))}
        </select>
      </Field>
      <Field label="Status" id="department-status">
        <select
          id="department-status"
          className={inputClass}
          {...register("status")}
        >
          <option value="ACTIVE">Active</option>
          <option value="INACTIVE">Inactive</option>
        </select>
      </Field>
      <fieldset className="space-y-3">
        <legend className="mb-3 font-medium">Assign active teammates</legend>
        <p className="text-xs text-muted-foreground">
          Selected teammates will be assigned to this department. Other
          assignments remain unchanged.
        </p>
        {users.map((u) => (
          <label
            key={u.id}
            className="flex items-center gap-3 rounded-lg border p-4"
          >
            <input type="checkbox" value={u.id} {...register("userIds")} />
            <span>
              {u.firstName} {u.lastName}
              <span className="block text-xs text-muted-foreground">
                {u.email}
              </span>
            </span>
          </label>
        ))}
      </fieldset>
      <Button type="submit" disabled={isSubmitting}>
        Save department
      </Button>
    </form>
  );
}
