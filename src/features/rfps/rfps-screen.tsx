"use client";
import { useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { useRouter } from "next/navigation";
import { useForm } from "react-hook-form";
import { Button } from "@/components/ui/button";
import {
  api,
  PageHeader,
  ErrorNotice,
  Skeleton,
  Empty,
  inputClass,
  secondaryClass,
  Field,
} from "@/features/identity/ui";
import { RfpsTable } from "./rfps-table";
import type {
  Rfp,
  RfpDetail,
  Department,
  Procurement,
} from "@/types/procurement";
import type { Identity } from "@/types/identity";
export function RfpsScreen({ identity }: { identity: Identity }) {
  const router = useRouter();
  const [page, setPage] = useState(1),
    [search, setSearch] = useState(""),
    [status, setStatus] = useState(""),
    [departmentId, setDepartment] = useState(""),
    [from, setFrom] = useState(""),
    [to, setTo] = useState(""),
    [reference, setReference] = useState(""),
    [error, setError] = useState(""),
    [creating, setCreating] = useState(false);
  const { register, handleSubmit } = useForm<{
    procurementRequestId: string;
  }>();
  const params = new URLSearchParams({
    page: String(page),
    pageSize: "25",
    search,
    ...(status ? { status } : {}),
    ...(departmentId ? { departmentId } : {}),
    ...(from ? { from } : {}),
    ...(to ? { to } : {}),
    ...(reference ? { procurementRequestId: reference } : {}),
  });
  const records = useQuery({
    queryKey: ["rfps", params.toString()],
    queryFn: () => api<Rfp[]>(`rfps?${params}`),
  });
  const departments = useQuery({
    queryKey: ["departments"],
    queryFn: () => api<Department[]>("departments"),
    enabled: identity.permissions.includes("departments.read"),
  });
  const approved = useQuery({
    queryKey: ["approved-requests-rfp"],
    queryFn: () =>
      api<Procurement[]>("procurements?status=APPROVED&pageSize=100"),
    enabled: identity.permissions.includes("rfps.manage"),
  });
  async function create(value: { procurementRequestId: string }) {
    setError("");
    setCreating(true);
    try {
      const response = await api<RfpDetail>("rfps", value);
      router.push(`/rfps/${response.data.id}`);
    } catch (error) {
      setError((error as Error).message);
    } finally {
      setCreating(false);
    }
  }
  return (
    <>
      <PageHeader
        title="RFPs"
        description="Build, review and publish sourcing documents."
        metadata={`${records.data?.meta?.totalRecords ?? 0} RFPs`}
      />
      {error ? <ErrorNotice message={error} /> : null}
      {identity.permissions.includes("rfps.manage") ? (
        <form
          onSubmit={handleSubmit(create)}
          className="mb-8 flex items-end gap-4 rounded-xl border bg-white p-6"
        >
          <div className="min-w-64 flex-1">
            <Field label="Approved procurement request" id="create-rfp-request">
              <select
                id="create-rfp-request"
                className={inputClass}
                required
                {...register("procurementRequestId")}
              >
                <option value="">Choose a request</option>
                {approved.data?.data.map((request) => (
                  <option key={request.id} value={request.id}>
                    {request.code} · {request.title}
                  </option>
                ))}
              </select>
            </Field>
          </div>
          <Button type="submit" disabled={creating}>
            {creating ? "Creating…" : "Create RFP"}
          </Button>
        </form>
      ) : null}
      <div className="rounded-xl border bg-white">
        <div className="grid grid-cols-2 gap-4 border-b p-6 lg:grid-cols-3">
          <Field label="Search RFPs" id="rfp-search">
            <input
              id="rfp-search"
              className={inputClass}
              value={search}
              onChange={(e) => {
                setSearch(e.target.value);
                setPage(1);
              }}
              placeholder="RFP code or title"
            />
          </Field>
          <Field label="Status" id="rfp-status">
            <select
              id="rfp-status"
              className={inputClass}
              value={status}
              onChange={(e) => {
                setStatus(e.target.value);
                setPage(1);
              }}
            >
              <option value="">All statuses</option>
              {[
                "DRAFT",
                "UNDER_REVIEW",
                "PUBLISHED",
                "CLOSED",
                "CANCELLED",
              ].map((status) => (
                <option key={status}>{status}</option>
              ))}
            </select>
          </Field>
          <Field label="Department" id="rfp-department">
            <select
              id="rfp-department"
              className={inputClass}
              value={departmentId}
              onChange={(e) => {
                setDepartment(e.target.value);
                setPage(1);
              }}
            >
              <option value="">All departments</option>
              {departments.data?.data.map((d) => (
                <option key={d.id} value={d.id}>
                  {d.name}
                </option>
              ))}
            </select>
          </Field>
          <Field label="Created from" id="rfp-from">
            <input
              id="rfp-from"
              type="date"
              className={inputClass}
              value={from}
              onChange={(e) => {
                setFrom(e.target.value);
                setPage(1);
              }}
            />
          </Field>
          <Field label="Created through" id="rfp-to">
            <input
              id="rfp-to"
              type="date"
              className={inputClass}
              value={to}
              onChange={(e) => {
                setTo(e.target.value);
                setPage(1);
              }}
            />
          </Field>
          <Field label="Procurement request" id="rfp-ref">
            <select
              id="rfp-ref"
              className={inputClass}
              value={reference}
              onChange={(e) => {
                setReference(e.target.value);
                setPage(1);
              }}
            >
              <option value="">All requests</option>
              {approved.data?.data.map((r) => (
                <option key={r.id} value={r.id}>
                  {r.code} · {r.title}
                </option>
              ))}
            </select>
          </Field>
        </div>
        {records.isPending ? (
          <Skeleton />
        ) : records.error ? (
          <ErrorNotice
            message={records.error.message}
            retry={() => void records.refetch()}
          />
        ) : records.data?.data.length ? (
          <RfpsTable items={records.data.data} />
        ) : (
          <Empty
            title="No RFPs found"
            description="Create an RFP from an approved procurement request, or adjust the filters."
          />
        )}
        <div className="flex items-center justify-between border-t p-4">
          <Button
            className={secondaryClass}
            disabled={page === 1}
            onClick={() => setPage((p) => p - 1)}
          >
            Previous
          </Button>
          <span>
            Page {page} of {Math.max(1, records.data?.meta?.totalPages ?? 1)}
          </span>
          <Button
            className={secondaryClass}
            disabled={page >= (records.data?.meta?.totalPages ?? 1)}
            onClick={() => setPage((p) => p + 1)}
          >
            Next
          </Button>
        </div>
      </div>
    </>
  );
}
