"use client";

import { useMemo } from "react";
import { tableFeatures, useTable, type ColumnDef } from "@tanstack/react-table";
import { Button } from "@/components/ui/button";
import { secondaryClass } from "@/features/identity/ui";
import type { DocumentSummary } from "@/types/documents";

const features = tableFeatures({});
const dateFormatter = new Intl.DateTimeFormat("en", {
  dateStyle: "medium",
  timeStyle: "short",
});
function size(bytes: number) {
  return bytes >= 1048576
    ? `${(bytes / 1048576).toFixed(1)} MB`
    : `${Math.max(1, Math.round(bytes / 1024))} KB`;
}
const cellClasses: Record<string, string> = {
  document: "max-w-xs px-6 py-3",
  version: "px-4",
  size: "whitespace-nowrap px-4",
  uploaded: "whitespace-nowrap px-4 text-xs text-muted-foreground",
  action: "px-6 text-right",
};

export function DocumentsTable({
  documents,
  onSelect,
}: {
  documents: DocumentSummary[];
  onSelect: (document: DocumentSummary) => void;
}) {
  const columns = useMemo<ColumnDef<typeof features, DocumentSummary>[]>(
    () => [
      {
        id: "document",
        accessorKey: "fileName",
        header: "Document",
        cell: ({ row }) => (
          <>
            <button
              className="block max-w-full truncate text-left font-medium underline-offset-4 hover:underline"
              onClick={() => onSelect(row.original)}
            >
              {row.original.fileName}
            </button>
            <p className="mt-1 text-xs text-muted-foreground">
              {row.original.code} · {row.original.fileExtension.toUpperCase()}
            </p>
          </>
        ),
      },
      {
        id: "version",
        accessorKey: "versionNumber",
        header: "Version",
        cell: ({ row }) => `v${row.original.versionNumber}`,
      },
      {
        id: "size",
        accessorKey: "fileSizeBytes",
        header: "Size",
        cell: ({ row }) => size(row.original.fileSizeBytes),
      },
      {
        id: "uploaded",
        accessorKey: "uploadedAt",
        header: "Uploaded",
        cell: ({ row }) =>
          dateFormatter.format(new Date(row.original.uploadedAt)),
      },
      {
        id: "action",
        header: "Action",
        cell: ({ row }) => (
          <Button
            className={secondaryClass}
            aria-label={`View ${row.original.fileName}`}
            onClick={() => onSelect(row.original)}
          >
            View
          </Button>
        ),
      },
    ],
    [onSelect],
  );
  const table = useTable({
    features,
    columns,
    data: documents,
    getRowId: (document) => document.id,
  });
  return (
    <div className="overflow-x-auto">
      <table className="w-full text-left text-sm">
        <thead className="sticky top-0 h-12 border-b bg-muted text-xs text-muted-foreground">
          {table.getHeaderGroups().map((group) => (
            <tr key={group.id}>
              {group.headers.map((header) => (
                <th
                  key={header.id}
                  className={
                    header.column.id === "document"
                      ? "px-6 font-medium"
                      : header.column.id === "action"
                        ? "px-6 text-right font-medium"
                        : "px-4 font-medium"
                  }
                >
                  {header.isPlaceholder ? null : (
                    <table.FlexRender header={header} />
                  )}
                </th>
              ))}
            </tr>
          ))}
        </thead>
        <tbody>
          {table.getRowModel().rows.map((row) => (
            <tr
              key={row.id}
              className="h-12 border-b last:border-0 hover:bg-muted/50"
            >
              {row.getAllCells().map((cell) => (
                <td key={cell.id} className={cellClasses[cell.column.id]}>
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
