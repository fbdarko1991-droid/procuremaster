"use client";
import { RecordCommunication } from "@/features/communication/record-communication";
import Link from "next/link";
import { useCallback, useState } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useForm } from "react-hook-form";
import { Button } from "@/components/ui/button";
import {
  api,
  PageHeader,
  ErrorNotice,
  Skeleton,
  Empty,
  Panel,
  Field,
  inputClass,
  secondaryClass,
} from "@/features/identity/ui";
import { emailCheck, nameCheck } from "@/features/identity/validation";
import { RecordsTable } from "@/features/procurement/records-table";
import { DocumentsScreen } from "@/features/documents/documents-screen";
import type { Identity } from "@/types/identity";
import type { VendorCompany, VendorRecord } from "@/types/vendor";
import type { Rfp } from "@/types/procurement";
const statuses = ["INVITED", "ACTIVE", "SUSPENDED", "BLACKLISTED", "ARCHIVED"];
type CompanyValues = {
  legalName: string;
  displayName: string;
  website: string;
  taxId: string;
  country: string;
  state: string;
  city: string;
  address: string;
  status: string;
};
export function VendorsScreen({ identity }: { identity: Identity }) {
  const [search, setSearch] = useState("");
  const [status, setStatus] = useState("");
  const [page, setPage] = useState(1);
  const [create, setCreate] = useState(false);
  const close = useCallback(() => setCreate(false), []);
  const cache = useQueryClient();
  const canManage = identity.permissions.includes("vendors.manage");
  const query = useQuery({
    queryKey: ["vendors", page, search, status],
    queryFn: () =>
      api<VendorCompany[]>(
        `vendors?${new URLSearchParams({ page: String(page), pageSize: "25", search, ...(status ? { status } : {}) })}`,
      ),
  });
  const pages = Math.max(1, query.data?.meta?.totalPages ?? 1);
  return (
    <>
      <PageHeader
        title="Vendors"
        description="Manage supplier relationships and procurement partners."
        metadata={
          query.data
            ? `${query.data.meta?.totalRecords ?? 0} vendors`
            : undefined
        }
      >
        {canManage ? (
          <Button onClick={() => setCreate(true)}>Create vendor</Button>
        ) : null}
      </PageHeader>
      <div className="rounded-xl border bg-white">
        <div className="flex flex-wrap gap-4 border-b p-6">
          <label className="sr-only" htmlFor="vendor-search">
            Search vendors
          </label>
          <input
            id="vendor-search"
            className={`${inputClass} max-w-md`}
            type="search"
            placeholder="Search vendors…"
            value={search}
            onChange={(e) => {
              setSearch(e.target.value);
              setPage(1);
            }}
          />
          <label className="sr-only" htmlFor="vendor-status">
            Vendor status
          </label>
          <select
            id="vendor-status"
            className={`${inputClass} max-w-xs`}
            value={status}
            onChange={(e) => {
              setStatus(e.target.value);
              setPage(1);
            }}
          >
            <option value="">All statuses</option>
            {statuses.map((value) => (
              <option key={value}>{value}</option>
            ))}
          </select>
        </div>
        {query.isPending ? (
          <Skeleton />
        ) : query.isError ? (
          <div className="p-6">
            <ErrorNotice
              message={query.error.message}
              retry={() => void query.refetch()}
            />
          </div>
        ) : query.data.data.length ? (
          <RecordsTable
            items={query.data.data}
            columns={[
              {
                key: "name",
                title: "Vendor",
                render: (vendor) => (
                  <Link
                    href={`/vendors/${vendor.id}`}
                    className="font-medium underline"
                  >
                    {vendor.displayName || vendor.legalName}
                  </Link>
                ),
              },
              { key: "code", title: "Code", render: (vendor) => vendor.code },
              {
                key: "status",
                title: "Status",
                render: (vendor) => vendor.status,
              },
              {
                key: "country",
                title: "Country",
                render: (vendor) => vendor.country || "—",
              },
              {
                key: "completion",
                title: "Profile completion",
                render: (vendor) => `${vendor.completionPercent}%`,
              },
            ]}
          />
        ) : (
          <Empty
            title="No matching vendors"
            description="Create a vendor company to begin inviting supplier contacts."
          />
        )}
        <div className="flex justify-between border-t p-4">
          <span>
            Page {page} of {pages}
          </span>
          <div className="flex gap-3">
            <Button
              className={secondaryClass}
              disabled={page <= 1}
              onClick={() => setPage(page - 1)}
            >
              Previous
            </Button>
            <Button
              className={secondaryClass}
              disabled={page >= pages}
              onClick={() => setPage(page + 1)}
            >
              Next
            </Button>
          </div>
        </div>
      </div>
      {create ? (
        <Panel title="Create vendor" onClose={close}>
          <CompanyForm
            onSaved={async () => {
              await cache.invalidateQueries({ queryKey: ["vendors"] });
              close();
            }}
          />
        </Panel>
      ) : null}
    </>
  );
}
function CompanyForm({
  record,
  onSaved,
}: {
  record?: VendorRecord;
  onSaved: () => Promise<void>;
}) {
  const [idempotencyKey] = useState(() => crypto.randomUUID());
  const [error, setError] = useState("");
  const {
    register,
    handleSubmit,
    formState: { errors, isSubmitting },
  } = useForm<CompanyValues>({
    defaultValues: {
      legalName: record?.legalName ?? "",
      displayName: record?.displayName ?? "",
      website: record?.website ?? "",
      taxId: record?.taxId ?? "",
      country: record?.country ?? "",
      state: record?.state ?? "",
      city: record?.city ?? "",
      address: record?.address ?? "",
      status: record?.status ?? "INVITED",
    },
  });
  const fields: [keyof CompanyValues, string][] = [
    ["legalName", "Legal company name"],
    ["displayName", "Display name"],
    ["website", "Website"],
    ["taxId", "Tax ID"],
    ["country", "Country"],
    ["state", "State / region"],
    ["city", "City"],
    ["address", "Address"],
  ];
  return (
    <form
      className="space-y-6"
      noValidate
      onSubmit={handleSubmit(async (values) => {
        setError("");
        try {
          const { status, ...company } = values;
          await api(
            record ? `vendors/${record.id}` : "vendors",
            record
              ? { ...company, status, expectedRevision: record.revision }
              : { ...company, idempotencyKey },
            record ? "PUT" : "POST",
          );
          await onSaved();
        } catch (e) {
          setError(e instanceof Error ? e.message : "Unable to save vendor.");
        }
      })}
    >
      {error ? <ErrorNotice message={error} /> : null}
      {fields.map(([name, label]) => (
        <Field
          key={name}
          id={`company-${name}`}
          label={label}
          required={name === "legalName"}
          error={errors[name]?.message}
        >
          <input
            id={`company-${name}`}
            className={inputClass}
            {...register(name, {
              required:
                name === "legalName" ? "Enter a legal company name." : false,
              maxLength: 2000,
            })}
          />
        </Field>
      ))}
      {record ? (
        <Field id="company-status" label="Status">
          <select
            id="company-status"
            className={inputClass}
            {...register("status")}
          >
            {statuses.map((status) => (
              <option key={status}>{status}</option>
            ))}
          </select>
        </Field>
      ) : null}
      <Button type="submit" disabled={isSubmitting}>
        {isSubmitting ? "Saving…" : record ? "Save vendor" : "Create vendor"}
      </Button>
    </form>
  );
}
type ContactValues = {
  email: string;
  firstName: string;
  lastName: string;
  phoneNumber: string;
  title: string;
  isPrimaryContact: boolean;
};
function InviteContact({
  id,
  onSaved,
}: {
  id: string;
  onSaved: () => Promise<void>;
}) {
  const [notice, setNotice] = useState("");
  const [error, setError] = useState("");
  const {
    register,
    handleSubmit,
    formState: { errors, isSubmitting },
  } = useForm<ContactValues>({ defaultValues: { isPrimaryContact: false } });
  return (
    <form
      noValidate
      className="space-y-6"
      onSubmit={handleSubmit(async (values) => {
        setError("");
        setNotice("");
        try {
          const result = await api<{ sent: boolean }>(
            `vendors/${id}/contacts/invite`,
            values,
          );
          setNotice(
            result.data.sent
              ? "Invitation sent by the email provider."
              : "The invitation was not sent. Please retry or contact your administrator.",
          );
          await onSaved();
        } catch (e) {
          setError(e instanceof Error ? e.message : "Invitation was not sent.");
        }
      })}
    >
      {error ? <ErrorNotice message={error} /> : null}
      {notice ? <p role="status">{notice}</p> : null}
      {(
        [
          ["email", "Email"],
          ["firstName", "First name"],
          ["lastName", "Last name"],
          ["phoneNumber", "Phone number"],
          ["title", "Job title"],
        ] as const
      ).map(([name, label]) => (
        <Field
          key={name}
          label={label}
          id={`contact-${name}`}
          required={["email", "firstName", "lastName"].includes(name)}
          error={errors[name]?.message}
        >
          <input
            id={`contact-${name}`}
            type={name === "email" ? "email" : "text"}
            className={inputClass}
            {...register(name, {
              validate:
                name === "email"
                  ? emailCheck
                  : name === "firstName" || name === "lastName"
                    ? nameCheck
                    : undefined,
              maxLength: 320,
            })}
          />
        </Field>
      ))}
      <label className="flex items-center gap-3">
        <input type="checkbox" {...register("isPrimaryContact")} />
        Primary contact
      </label>
      <Button type="submit" disabled={isSubmitting}>
        {isSubmitting ? "Sending…" : "Send account invitation"}
      </Button>
    </form>
  );
}
function InviteRfp({ id }: { id: string }) {
  const [selected, setSelected] = useState("");
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const [pending, setPending] = useState(false);
  const [page, setPage] = useState(1);
  const query = useQuery({
    queryKey: ["published-rfps", page],
    queryFn: () => api<Rfp[]>(`rfps?status=PUBLISHED&page=${page}&pageSize=25`),
  });
  return (
    <div className="space-y-6">
      {error ? <ErrorNotice message={error} /> : null}
      {notice ? <p role="status">{notice}</p> : null}
      {query.isPending ? (
        <Skeleton />
      ) : query.isError ? (
        <ErrorNotice
          message={query.error.message}
          retry={() => void query.refetch()}
        />
      ) : !query.data.data.length ? (
        <p>No published RFPs are available.</p>
      ) : (
        <>
          <Field label="Published RFP" id="published-rfp">
            <select
              id="published-rfp"
              className={inputClass}
              value={selected}
              onChange={(e) => setSelected(e.target.value)}
            >
              <option value="">Select a published RFP</option>
              {query.data.data.map((rfp) => (
                <option key={rfp.id} value={rfp.id}>
                  {rfp.code} · {rfp.title}
                </option>
              ))}
            </select>
          </Field>
          <div className="flex gap-3">
            <Button
              className={secondaryClass}
              disabled={page <= 1}
              onClick={() => {
                setPage(page - 1);
                setSelected("");
              }}
            >
              Previous RFPs
            </Button>
            <Button
              className={secondaryClass}
              disabled={page >= (query.data.meta?.totalPages ?? 1)}
              onClick={() => {
                setPage(page + 1);
                setSelected("");
              }}
            >
              Next RFPs
            </Button>
          </div>
          <Button
            disabled={!selected || pending}
            onClick={async () => {
              setPending(true);
              setError("");
              setNotice("");
              try {
                await api(`vendors/${id}/rfp-invitations`, { rfpId: selected });
                setNotice("RFP invitation is available in the vendor portal.");
              } catch (e) {
                setError(
                  e instanceof Error ? e.message : "Unable to invite vendor.",
                );
              } finally {
                setPending(false);
              }
            }}
          >
            {pending ? "Inviting…" : "Invite to RFP"}
          </Button>
        </>
      )}
    </div>
  );
}
export function VendorDetailScreen({
  id,
  identity,
}: {
  id: string;
  identity: Identity;
}) {
  const cache = useQueryClient();
  const query = useQuery({
    queryKey: ["vendor", id],
    queryFn: () => api<VendorRecord>(`vendors/${id}`),
  });
  const [panel, setPanel] = useState<"edit" | "contact" | "rfp" | null>(null);
  const close = useCallback(() => setPanel(null), []);
  const canManage = identity.permissions.includes("vendors.manage");
  const canInvite = identity.permissions.includes("vendors.invite");
  const refresh = async () => {
    await cache.invalidateQueries({ queryKey: ["vendor", id] });
    await cache.invalidateQueries({ queryKey: ["vendors"] });
  };
  if (query.isPending) return <Skeleton />;
  if (query.isError)
    return (
      <ErrorNotice
        message={query.error.message}
        retry={() => void query.refetch()}
      />
    );
  const vendor = query.data.data;
  return (
    <>
      <Link href="/vendors" className="mb-6 inline-block underline">
        Back to vendors
      </Link>
      <PageHeader
        title={vendor.displayName || vendor.legalName}
        description={`${vendor.code} · ${vendor.status}`}
        metadata={`${vendor.completionPercent}% profile complete`}
      >
        <Link
          href="#record-communication"
          className="rounded-lg border bg-white px-4 py-3 text-sm font-semibold"
        >
          Messages
        </Link>
        {canManage ? (
          <Button className={secondaryClass} onClick={() => setPanel("edit")}>
            Edit vendor
          </Button>
        ) : null}
        {canInvite ? (
          <>
            <Button
              className={secondaryClass}
              onClick={() => setPanel("contact")}
            >
              Invite contact
            </Button>
            <Button onClick={() => setPanel("rfp")}>Invite to RFP</Button>
          </>
        ) : null}
      </PageHeader>
      <section className="mb-8 rounded-xl border bg-white p-6">
        <h2 className="mb-4 text-xl font-semibold">Company details</h2>
        <dl className="grid gap-4 md:grid-cols-2">
          {[
            ["Legal name", vendor.legalName],
            ["Country", vendor.country],
            ["City", vendor.city],
            ["Address", vendor.address],
            ["Tax ID", vendor.taxId],
            ["Website", vendor.website],
          ].map(([label, value]) => (
            <div key={label}>
              <dt className="text-xs text-muted-foreground">{label}</dt>
              <dd className="mt-1 break-words">{value || "—"}</dd>
            </div>
          ))}
        </dl>
      </section>
      <section className="mb-8 rounded-xl border bg-white">
        <h2 className="border-b p-6 text-xl font-semibold">Contacts</h2>
        {vendor.contacts.length ? (
          <RecordsTable
            items={vendor.contacts}
            columns={[
              {
                key: "name",
                title: "Contact",
                render: (c) => `${c.firstName} ${c.lastName}`,
              },
              { key: "email", title: "Email", render: (c) => c.email },
              { key: "status", title: "Status", render: (c) => c.status },
              {
                key: "primary",
                title: "Primary",
                render: (c) => (c.isPrimaryContact ? "Yes" : "No"),
              },
            ]}
          />
        ) : (
          <Empty
            title="No contacts yet"
            description="Invite a contact to give this vendor access to the portal."
          />
        )}
      </section>
      <DocumentsScreen
        identity={identity}
        entityType="COMPLIANCE_DOCUMENT"
        entityId={id}
        readOnly
        capabilities={{ upload: false, version: false, download: true }}
        title="Vendor compliance documents"
        description="Compliance files shared by this vendor company."
      />
      <div className="mt-8">
        <RecordCommunication entityType="VENDOR" entityId={id} />
      </div>
      <section className="mt-8 rounded-xl border bg-white p-6">
        <h2 className="mb-4 text-xl font-semibold">History</h2>
        <ol className="space-y-4">
          {vendor.history.map((event) => (
            <li key={event.id}>
              <p>{event.description}</p>
              <p className="text-xs text-muted-foreground">
                {event.actorName} · {new Date(event.createdAt).toLocaleString()}
              </p>
            </li>
          ))}
        </ol>
      </section>
      {panel ? (
        <Panel
          title={
            panel === "edit"
              ? "Edit vendor"
              : panel === "contact"
                ? "Invite vendor contact"
                : "Invite vendor to RFP"
          }
          onClose={close}
        >
          {panel === "edit" ? (
            <CompanyForm
              record={vendor}
              onSaved={async () => {
                await refresh();
                close();
              }}
            />
          ) : panel === "contact" ? (
            <InviteContact id={id} onSaved={refresh} />
          ) : (
            <InviteRfp id={id} />
          )}
        </Panel>
      ) : null}
    </>
  );
}
