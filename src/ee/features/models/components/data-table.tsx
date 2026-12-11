import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from '@/components/ui/table';
import {
  flexRender,
  getCoreRowModel,
  getSortedRowModel,
  useReactTable,
  type ColumnDef,
  type SortingState,
} from '@tanstack/react-table';
import { useMemo, useState } from 'react';
import { useTranslation } from 'react-i18next';

import type { ModelRecord, ResourceColumn } from '../types';
import { ModelsStatusBadge } from './status-badge';

function displayValue(value: unknown): string {
  if (value == null || value === '') return '-';
  if (typeof value === 'string' || typeof value === 'number') {
    return String(value);
  }
  if (typeof value === 'boolean') return value ? 'true' : 'false';
  try {
    return JSON.stringify(value);
  } catch {
    return String(value);
  }
}

export function ModelsDataTable({
  items,
  columns: config,
  emptyText,
  onRowClick,
}: {
  items: ModelRecord[];
  columns: ResourceColumn[];
  emptyText: string;
  onRowClick?: (item: ModelRecord) => void;
}) {
  const { t } = useTranslation();
  const [sorting, setSorting] = useState<SortingState>([]);
  const columns = useMemo<ColumnDef<ModelRecord>[]>(
    () =>
      config.map((column) => ({
        id: column.key,
        accessorFn: (row) => row[column.key],
        header: t(column.labelKey),
        enableSorting: true,
        cell: ({ getValue }) => {
          const value = getValue();
          return column.kind === 'status' ? (
            <ModelsStatusBadge value={value} />
          ) : (
            <span
              className="block max-w-[28rem] truncate"
              title={displayValue(value)}
            >
              {displayValue(value)}
            </span>
          );
        },
      })),
    [config, t],
  );
  const table = useReactTable({
    data: items,
    columns,
    state: { sorting },
    onSortingChange: setSorting,
    getCoreRowModel: getCoreRowModel(),
    getSortedRowModel: getSortedRowModel(),
  });

  if (items.length === 0) {
    return (
      <div className="rounded-lg border border-dashed border-border-button px-6 py-12 text-center text-sm text-text-secondary">
        {emptyText}
      </div>
    );
  }

  return (
    <div className="overflow-x-auto rounded-lg border border-border-button">
      <Table>
        <TableHeader>
          {table.getHeaderGroups().map((headerGroup) => (
            <TableRow key={headerGroup.id}>
              {headerGroup.headers.map((header, index) => (
                <TableHead
                  key={header.id}
                  className={config[index]?.width}
                  onClick={header.column.getToggleSortingHandler()}
                >
                  {flexRender(
                    header.column.columnDef.header,
                    header.getContext(),
                  )}
                  {{
                    asc: ' ↑',
                    desc: ' ↓',
                  }[header.column.getIsSorted() as 'asc' | 'desc'] ?? null}
                </TableHead>
              ))}
            </TableRow>
          ))}
        </TableHeader>
        <TableBody>
          {table.getRowModel().rows.map((row) => (
            <TableRow
              key={row.id}
              className={onRowClick ? 'cursor-pointer' : undefined}
              onClick={() => onRowClick?.(row.original)}
            >
              {row.getVisibleCells().map((cell) => (
                <TableCell key={cell.id}>
                  {flexRender(cell.column.columnDef.cell, cell.getContext())}
                </TableCell>
              ))}
            </TableRow>
          ))}
        </TableBody>
      </Table>
    </div>
  );
}
