"use client";
import { RecordCommunication } from "@/features/communication/record-communication";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useForm } from "react-hook-form";
import { Button } from "@/components/ui/button";
import {
  api,
  PageHeader,
  ErrorNotice,
  Skeleton,
  Empty,
  Field,
  inputClass,
  secondaryClass,
} from "@/features/identity/ui";
import { RecordsTable } from "@/features/procurement/records-table";
import { DocumentsScreen } from "@/features/documents/documents-screen";
import { useClock } from "@/features/proposals/use-clock";
import type {
  VendorDashboard,
  VendorIdentity,
  VendorInvitation,
  VendorRecord,
  VendorRfp,
} from "@/types/vendor";
const date = (value: string | null) =>
  value ? new Date(value).toLocaleDateString() : "Not specified";
export function InvitationTable({ items }: { items: VendorInvitation[] }) {
  return (
    <RecordsTable
      items={items}
      columns={[
        {
          key: "rfp",
          title: "RFP",
          render: (item) => (
            <Link
              className="font-medium underline"
              href={`/vendor/rfps/${item.id}`}
            >
              {item.rfpCode} · {item.rfpTitle}
            </Link>
          ),
        },
        { key: "status", title: "Status", render: (item) => item.status },
        {
          key: "deadline",
          title: "Submission deadline",
          render: (item) => date(item.submissionDeadline),
        },
        {
          key: "invited",
          title: "Invited",
          render: (item) => date(item.invitedAt),
        },
      ]}
    />
  );
}
export function VendorDashboardScreen() {
  const query = useQuery({
    queryKey: ["vendor-dashboard"],
    queryFn: () => api<VendorDashboard>("vendor/dashboard"),
  });
  return (
    <>
      <PageHeader
        title="Vendor dashboard"
        description="Your company profile, compliance documents and invited procurement events."
      />
      {query.isPending ? (
        <Skeleton />
      ) : query.isError ? (
        <ErrorNotice
          message={query.error.message}
          retry={() => void query.refetch()}
        />
      ) : (
        <>
          <div className="mb-8 grid gap-6 md:grid-cols-3">
            {[
              ["Active invitations", query.data.data.activeInvitations],
              ["Compliance documents", query.data.data.complianceDocuments],
              [
                "Company profile",
                query.data.data.onboardingComplete
                  ? "Complete"
                  : "Action required",
              ],
            ].map(([label, value]) => (
              <div key={label} className="rounded-xl border bg-white p-6">
                <p className="text-muted-foreground">{label}</p>
                <p className="mt-3 text-3xl font-bold">{value}</p>
              </div>
            ))}
          </div>
          <section className="rounded-xl border bg-white">
            <h2 className="border-b p-6 text-xl font-semibold">
              Recent RFP invitations
            </h2>
            {query.data.data.recentInvitations.length ? (
              <InvitationTable items={query.data.data.recentInvitations} />
            ) : (
              <Empty
                title="No RFP invitations yet"
                description="Invitations from your procurement team will appear here."
              />
            )}
          </section>
        </>
      )}
    </>
  );
}
type ProfileValues = {
  legalName: string;
  displayName: string;
  website: string;
  taxId: string;
  country: string;
  state: string;
  city: string;
  address: string;
  firstName: string;
  lastName: string;
  phoneNumber: string;
  title: string;
};
export function VendorProfileScreen({
  identity,
}: {
  identity: VendorIdentity;
}) {
  const query = useQuery({
    queryKey: ["vendor-profile"],
    queryFn: () => api<VendorRecord>("vendor/profile"),
  });
  return (
    <>
      <PageHeader
        title="Company profile"
        description="Keep your company and contact details current."
        metadata={`${identity.company.completionPercent}% complete`}
      >
        {identity.onboardingComplete ? (
          <Link
            href="#record-communication"
            className="rounded-lg border bg-white px-4 py-3 text-sm font-semibold"
          >
            Messages
          </Link>
        ) : null}
      </PageHeader>
      {query.isPending ? (
        <Skeleton />
      ) : query.isError ? (
        <ErrorNotice
          message={query.error.message}
          retry={() => void query.refetch()}
        />
      ) : (
        <>
          <ProfileForm
            key={query.data.data.revision}
            record={query.data.data}
            identity={identity}
          />
          {identity.onboardingComplete ? (
            <div className="mt-6">
              <RecordCommunication
                entityType="VENDOR"
                entityId={identity.company.id}
                vendor
              />
            </div>
          ) : null}
        </>
      )}
    </>
  );
}
function ProfileForm({
  record,
  identity,
}: {
  record: VendorRecord;
  identity: VendorIdentity;
}) {
  const router = useRouter();
  const [error, setError] = useState("");
  const [saved, setSaved] = useState(false);
  const cache = useQueryClient();
  const contact =
    record.contacts.find((c) => c.id === identity.contact.id) ??
    identity.contact;
  const {
    register,
    handleSubmit,
    formState: { errors, isSubmitting },
  } = useForm<ProfileValues>({
    defaultValues: {
      legalName: record.legalName,
      displayName: record.displayName ?? "",
      website: record.website ?? "",
      taxId: record.taxId ?? "",
      country: record.country ?? "",
      state: record.state ?? "",
      city: record.city ?? "",
      address: record.address ?? "",
      firstName: contact.firstName,
      lastName: contact.lastName,
      phoneNumber: contact.phoneNumber ?? "",
      title: contact.title ?? "",
    },
  });
  const fields: [keyof ProfileValues, string, boolean][] = [
    ["legalName", "Legal company name", true],
    ["displayName", "Display name", false],
    ["website", "Website", false],
    ["taxId", "Tax ID", false],
    ["country", "Country", true],
    ["state", "State / region", false],
    ["city", "City", true],
    ["address", "Address", true],
    ["firstName", "First name", true],
    ["lastName", "Last name", true],
    ["phoneNumber", "Phone number", false],
    ["title", "Job title", false],
  ];
  return (
    <>
      <form
        className="space-y-6 rounded-xl border bg-white p-6"
        noValidate
        onSubmit={handleSubmit(async (values) => {
          setError("");
          setSaved(false);
          try {
            await api(
              "vendor/profile",
              { expectedRevision: record.revision, ...values },
              "PUT",
            );
            setSaved(true);
            await cache.invalidateQueries({ queryKey: ["vendor-profile"] });
            router.refresh();
          } catch (e) {
            setError(
              e instanceof Error ? e.message : "Unable to save profile.",
            );
          }
        })}
      >
        {error ? <ErrorNotice message={error} /> : null}
        {saved ? <p role="status">Company profile saved.</p> : null}
        <p className="text-muted-foreground">
          Contact email: {contact.email}. Complete required fields to finish
          onboarding.
        </p>
        <div className="grid gap-6 md:grid-cols-2">
          {fields.map(([key, label, required]) => (
            <Field
              key={key}
              id={key}
              label={label}
              required={required}
              error={errors[key]?.message}
            >
              <input
                id={key}
                className={inputClass}
                {...register(key, {
                  required: required ? `Enter ${label.toLowerCase()}.` : false,
                  maxLength: 2000,
                })}
              />
            </Field>
          ))}
        </div>
        <Button type="submit" disabled={isSubmitting}>
          {isSubmitting ? "Saving…" : "Save company profile"}
        </Button>
      </form>
      <section className="mt-8 rounded-xl border bg-white p-6">
        <h2 className="mb-4 text-xl font-semibold">Profile history</h2>
        {record.history.length ? (
          <ol className="space-y-4">
            {record.history.map((event) => (
              <li key={event.id}>
                <p>{event.description}</p>
                <p className="text-xs text-muted-foreground">
                  {event.actorName} · {date(event.createdAt)}
                </p>
              </li>
            ))}
          </ol>
        ) : (
          <p className="text-muted-foreground">
            No profile changes recorded yet.
          </p>
        )}
      </section>
    </>
  );
}
export function VendorInvitationsScreen() {
  const [search, setSearch] = useState("");
  const [page, setPage] = useState(1);
  const query = useQuery({
    queryKey: ["vendor-invitations", page, search],
    queryFn: () =>
      api<VendorInvitation[]>(
        `vendor/invitations?${new URLSearchParams({ page: String(page), pageSize: "25", search })}`,
      ),
  });
  const pages = Math.max(1, query.data?.meta?.totalPages ?? 1);
  return (
    <>
      <PageHeader
        title="RFP invitations"
        description="Published procurement events your company has been invited to."
      />
      <label htmlFor="invitation-search" className="sr-only">
        Search invitations
      </label>
      <input
        id="invitation-search"
        type="search"
        className={`${inputClass} mb-6 max-w-md`}
        placeholder="Search RFP invitations…"
        value={search}
        onChange={(e) => {
          setSearch(e.target.value);
          setPage(1);
        }}
      />
      {query.isPending ? (
        <Skeleton />
      ) : query.isError ? (
        <ErrorNotice
          message={query.error.message}
          retry={() => void query.refetch()}
        />
      ) : (
        <div className="rounded-xl border bg-white">
          {query.data.data.length ? (
            <InvitationTable items={query.data.data} />
          ) : (
            <Empty
              title="No matching invitations"
              description="Your company’s RFP invitations will appear here."
            />
          )}
          <div className="flex items-center justify-between border-t p-4">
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
      )}
    </>
  );
}
export function VendorRfpScreen({ id }: { id: string }) {
  const now = useClock();
  const query = useQuery({
    queryKey: ["vendor-rfp", id],
    queryFn: () => api<VendorRfp>(`vendor/invitations/${id}`),
  });
  const [notice, setNotice] = useState("");
  const [error, setError] = useState("");
  const [pending, setPending] = useState(false);
  if (query.isPending) return <Skeleton />;
  if (query.isError)
    return (
      <ErrorNotice
        message={query.error.message}
        retry={() => void query.refetch()}
      />
    );
  const rfp = query.data.data;
  return (
    <>
      <PageHeader
        title={rfp.title}
        description={`${rfp.code} · Published version ${rfp.versionNumber}`}
        metadata={`Submission deadline: ${date(rfp.submissionDeadline)}`}
      >
        <div className="flex flex-wrap items-center gap-4">
          <Link
            href="#record-communication"
            className="rounded-lg border bg-white px-4 py-3 text-sm font-semibold"
          >
            Messages
          </Link>
          {!["CLOSED", "CANCELLED"].includes(rfp.status) &&
          rfp.submissionDeadline &&
          new Date(rfp.submissionDeadline).getTime() > now ? (
            <Link
              href={`/vendor/rfps/${id}/respond`}
              className="rounded-lg bg-primary px-4 py-3 font-semibold"
            >
              Prepare proposal
            </Link>
          ) : (
            <Link href="/vendor/proposals" className="underline">
              View your proposals
            </Link>
          )}
          <Button
            disabled={pending}
            onClick={async () => {
              setPending(true);
              setError("");
              try {
                await api(`vendor/invitations/${id}/acknowledge`, {});
                setNotice("Receipt acknowledged.");
              } catch (e) {
                setError(
                  e instanceof Error
                    ? e.message
                    : "Unable to acknowledge receipt.",
                );
              } finally {
                setPending(false);
              }
            }}
          >
            {pending ? "Saving…" : "Acknowledge receipt"}
          </Button>
        </div>
      </PageHeader>
      {error ? <ErrorNotice message={error} /> : null}
      {notice ? (
        <p role="status" className="mb-6 rounded-lg border bg-white p-4">
          {notice}
        </p>
      ) : null}
      <div className="space-y-6">
        {rfp.sections.map((section) => (
          <section key={section.key} className="rounded-xl border bg-white p-6">
            <h2 className="mb-4 text-xl font-semibold">{section.title}</h2>
            <p className="whitespace-pre-wrap">{section.body}</p>
          </section>
        ))}
        {rfp.criteria.length ? (
          <section className="rounded-xl border bg-white p-6">
            <h2 className="mb-4 text-xl font-semibold">Evaluation criteria</h2>
            <ul className="space-y-3">
              {rfp.criteria.map((criterion, index) => (
                <li key={criterion.id ?? index}>
                  {criterion.name} · {criterion.weight}%
                </li>
              ))}
            </ul>
          </section>
        ) : null}
        <DocumentsScreen
          apiPrefix={`vendor/invitations/${id}/documents`}
          capabilities={{ upload: false, version: false, download: true }}
          versionsEnabled={false}
          readOnly
          title="RFP attachments"
          description="Attachments from the published RFP package."
        />
        <RecordCommunication entityType="RFP" entityId={rfp.id} vendor />
      </div>
    </>
  );
}
