"use client";

import { useState, type FormEvent } from "react";
import { Button } from "@/components/ui/button";
import { Field, inputClass, secondaryClass } from "@/features/identity/ui";
import {
  defaultReportFilters,
  type ReportCatalog,
  type ReportFilters,
  type ReportFormat,
} from "./model";

export function ReportFilterForm({
  catalog,
  busy,
  onGenerate,
}: {
  catalog: ReportCatalog;
  busy: boolean;
  onGenerate: (filters: ReportFilters, format?: ReportFormat) => void;
}) {
  const [filters, setFilters] = useState<ReportFilters>(defaultReportFilters);
  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const submitter = (event.nativeEvent as SubmitEvent).submitter;
    const value =
      submitter instanceof HTMLButtonElement ? submitter.value : undefined;
    onGenerate(
      filters,
      value === "pdf" || value === "xlsx" ? value : undefined,
    );
  }

  const dimensions = [
    { key: "departmentId", label: "Department", items: catalog.departments },
    { key: "vendorId", label: "Vendor", items: catalog.vendors },
    { key: "managerId", label: "Procurement manager", items: catalog.managers },
  ] as const;

  return (
    <form
      onSubmit={submit}
      className="space-y-5 rounded-xl border bg-white p-5"
    >
      <h2 className="text-lg font-semibold">Report filters</h2>
      <fieldset
        disabled={busy}
        className="grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-3"
      >
        <legend className="sr-only">Filter by date and record scope</legend>
        <Field id="report-from" label="Start date" required>
          <input
            id="report-from"
            className={inputClass}
            type="date"
            required
            value={filters.from ?? ""}
            max={filters.to || undefined}
            onChange={(event) =>
              setFilters({ ...filters, from: event.target.value })
            }
          />
        </Field>
        <Field id="report-to" label="End date" required>
          <input
            id="report-to"
            className={inputClass}
            type="date"
            required
            value={filters.to ?? ""}
            min={filters.from || undefined}
            onChange={(event) =>
              setFilters({ ...filters, to: event.target.value })
            }
          />
        </Field>
        {dimensions.map(({ key, label, items }) => (
          <Field key={key} id={"report-" + key} label={label}>
            <select
              id={"report-" + key}
              className={inputClass}
              value={filters[key] ?? ""}
              onChange={(event) =>
                setFilters({
                  ...filters,
                  [key]: event.target.value || undefined,
                })
              }
            >
              <option value="">All accessible</option>
              {items.map((item) => (
                <option key={item.id} value={item.id}>
                  {item.name}
                </option>
              ))}
            </select>
          </Field>
        ))}
      </fieldset>
      <div className="flex flex-wrap gap-3">
        <Button disabled={busy} type="submit">
          {busy ? "Generating…" : "Generate report"}
        </Button>
        <Button
          className={secondaryClass}
          disabled={busy}
          type="submit"
          value="pdf"
        >
          Generate PDF
        </Button>
        <Button
          className={secondaryClass}
          disabled={busy}
          type="submit"
          value="xlsx"
        >
          Generate Excel
        </Button>
      </div>
    </form>
  );
}
