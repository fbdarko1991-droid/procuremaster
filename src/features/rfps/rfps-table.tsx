"use client";
import { tableFeatures, useTable, type ColumnDef } from "@tanstack/react-table";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useMemo, useState } from "react";
import type { Rfp } from "@/types/procurement";
const features = tableFeatures({});
const columns: ColumnDef<typeof features, Rfp>[] = [
  {
    accessorKey: "code",
    header: "RFP",
    cell: ({ row }) => (
      <Link
        className="font-medium hover:underline"
        href={`/rfps/${row.original.id}`}
      >
        {row.original.code}
      </Link>
    ),
  },
  { accessorKey: "title", header: "Title" },
  { accessorKey: "procurementCode", header: "Procurement reference" },
  {
    accessorKey: "status",
    header: "Status",
    cell: ({ row }) => (
      <span className="rounded-full bg-muted px-3 py-1 text-xs">
        {row.original.status.replaceAll("_", " ")}
      </span>
    ),
  },
  { accessorKey: "versionNumber", header: "Version" },
  {
    accessorKey: "updatedAt",
    header: "Updated",
    cell: ({ row }) => new Date(row.original.updatedAt).toLocaleDateString(),
  },
];
export function RfpsTable({ items }: { items: Rfp[] }) {
  const router = useRouter();
  const [hidden, setHidden] = useState<string[]>([]);
  const visibleColumns = useMemo(
    () =>
      columns.filter(
        (column) =>
          !(
            "accessorKey" in column &&
            hidden.includes(String(column.accessorKey))
          ),
      ),
    [hidden],
  );
  const table = useTable({
    features,
    columns: visibleColumns,
    data: items,
    getRowId: (row) => row.id,
  });
  return (
    <div className="overflow-x-auto">
      <details className="border-b px-4 py-3">
        <summary className="cursor-pointer text-xs font-medium">
          Visible columns
        </summary>
        <div className="mt-3 flex flex-wrap gap-4">
          {columns
            .filter(
              (column) =>
                "accessorKey" in column && column.accessorKey !== "code",
            )
            .map((column) => {
              const key = String(
                "accessorKey" in column ? column.accessorKey : "",
              );
              return (
                <label key={key} className="flex items-center gap-2 text-xs">
                  <input
                    type="checkbox"
                    checked={!hidden.includes(key)}
                    onChange={(event) =>
                      setHidden((value) =>
                        event.target.checked
                          ? value.filter((item) => item !== key)
                          : [...value, key],
                      )
                    }
                  />
                  {String(column.header)}
                </label>
              );
            })}
        </div>
      </details>
      <table className="w-full text-left text-sm">
        <thead className="sticky top-0 h-12 bg-muted text-xs text-muted-foreground">
          {table.getHeaderGroups().map((group) => (
            <tr key={group.id}>
              {group.headers.map((header) => (
                <th className="px-4 font-medium" key={header.id}>
                  <table.FlexRender header={header} />
                </th>
              ))}
            </tr>
          ))}
        </thead>
        <tbody>
          {table.getRowModel().rows.map((row) => (
            <tr
              key={row.id}
              className="h-12 cursor-pointer border-t hover:bg-muted/50"
              onClick={(event) => {
                if (!(event.target as HTMLElement).closest("a"))
                  router.push(`/rfps/${row.original.id}`);
              }}
            >
              {row.getAllCells().map((cell) => (
                <td key={cell.id} className="px-4">
                  <table.FlexRender cell={cell} />
                </td>
              ))}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}
