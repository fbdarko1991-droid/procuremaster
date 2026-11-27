"use client";
import { tableFeatures, useTable, type ColumnDef } from "@tanstack/react-table";
import { useMemo, type ReactNode } from "react";
const features = tableFeatures({});
export function RecordsTable<T extends { id: string }>({
  items,
  columns,
  onSelect,
}: {
  items: T[];
  columns: { key: string; title: string; render: (item: T) => ReactNode }[];
  onSelect?: (item: T) => void;
}) {
  const definitions = useMemo<ColumnDef<typeof features, T>[]>(
    () =>
      columns.map((c) => ({
        id: c.key,
        header: c.title,
        cell: ({ row }) => c.render(row.original),
      })),
    [columns],
  );
  const table = useTable({
    features,
    columns: definitions,
    data: items,
    getRowId: (item) => item.id,
  });
  return (
    <div className="overflow-x-auto">
      <table className="w-full text-left text-sm">
        <thead className="sticky top-0 h-12 bg-muted text-xs text-muted-foreground">
          {table.getHeaderGroups().map((g) => (
            <tr key={g.id}>
              {g.headers.map((h) => (
                <th key={h.id} className="px-6 font-medium">
                  <table.FlexRender header={h} />
                </th>
              ))}
            </tr>
          ))}
        </thead>
        <tbody>
          {table.getRowModel().rows.map((r) => (
            <tr
              key={r.id}
              className="h-11 border-t hover:bg-muted/50"
              onClick={() => onSelect?.(r.original)}
            >
              {r.getAllCells().map((c) => (
                <td key={c.id} className="px-6 py-4">
                  <table.FlexRender cell={c} />
                </td>
              ))}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}
