import { type ReactNode, useRef } from "react";
import {
  Chip,
  DialogContentText,
  Paper,
  Skeleton,
  Stack,
  Table,
  TableBody,
  TableCell,
  TableContainer,
  TableHead,
  TableRow,
  Typography,
  type ChipProps,
  type TypographyProps,
} from "@mui/material";
import { useQuery } from "@tanstack/react-query";
import { useVirtualizer } from "@tanstack/react-virtual";
import { useApi } from "../../../api";
import AppDialog from "@/components/AppDialog";

interface ParticipantResult {
  title: string | null;
  name: string;
  email: string | null;
  rawPhone: string | null;
  countryCode: string | null;
  phone: string | null;
}

interface SkippedResult {
  title: string | null;
  name: string;
  email: string | null;
  rawPhone: string | null;
}

interface ErrorResult {
  participant: {
    title: string | null;
    name: string;
    email: string | null;
    rawPhone: string | null;
  };
  reason: string;
}

interface ImportResultData {
  created: ParticipantResult[];
  skipped: SkippedResult[];
  overwritten: ParticipantResult[];
  merged: ParticipantResult[];
  errors: ErrorResult[];
}

interface Props {
  eventId: string;
  resultId: string | null;
  open: boolean;
  onClose: () => void;
}

interface Column<T> {
  header: string;
  render: (row: T) => ReactNode;
}

const ROW_ESTIMATE_PX = 41;
const TABLE_MAX_HEIGHT_PX = 320;

const participantColumns: Column<ParticipantResult>[] = [
  { header: "Title", render: (a) => a.title ?? "—" },
  { header: "Name", render: (a) => a.name },
  {
    header: "Phone",
    render: (a) =>
      a.countryCode && a.phone ? `${a.countryCode} ${a.phone}` : "—",
  },
  { header: "Email", render: (a) => a.email ?? "—" },
];

const skippedColumns: Column<SkippedResult>[] = [
  { header: "Title", render: (a) => a.title ?? "—" },
  { header: "Name", render: (a) => a.name },
  { header: "Phone", render: (a) => a.rawPhone ?? "—" },
  { header: "Email", render: (a) => a.email ?? "—" },
];

const errorColumns: Column<ErrorResult>[] = [
  { header: "Title", render: (e) => e.participant.title ?? "—" },
  { header: "Name", render: (e) => e.participant.name },
  { header: "Reason", render: (e) => e.reason },
];

function VirtualizedResultTable<T>({
  columns,
  rows,
}: {
  columns: Column<T>[];
  rows: T[];
}) {
  const parentRef = useRef<HTMLDivElement>(null);
  // eslint-disable-next-line react-hooks/incompatible-library -- TanStack Virtual returns non-memoizable measurement callbacks
  const virtualizer = useVirtualizer({
    count: rows.length,
    getScrollElement: () => parentRef.current,
    estimateSize: () => ROW_ESTIMATE_PX,
    overscan: 4,
  });
  const virtualRows = virtualizer.getVirtualItems();
  const paddingTop = virtualRows[0]?.start ?? 0;
  const paddingBottom = virtualRows.length
    ? virtualizer.getTotalSize() - virtualRows[virtualRows.length - 1].end
    : 0;
  return (
    <TableContainer
      ref={parentRef}
      sx={{ maxHeight: TABLE_MAX_HEIGHT_PX, overflow: "auto" }}
    >
      <Table size="small" stickyHeader>
        <TableHead>
          <TableRow>
            {columns.map((column) => (
              <TableCell key={column.header}>{column.header}</TableCell>
            ))}
          </TableRow>
        </TableHead>
        <TableBody>
          {paddingTop > 0 && (
            <TableRow>
              <TableCell
                colSpan={columns.length}
                sx={{ height: paddingTop, p: 0, border: 0 }}
              />
            </TableRow>
          )}
          {virtualRows.map((virtualRow) => {
            const row = rows[virtualRow.index];
            return (
              <TableRow
                key={virtualRow.key}
                ref={virtualizer.measureElement}
                data-index={virtualRow.index}
              >
                {columns.map((column) => (
                  <TableCell key={column.header}>
                    {column.render(row)}
                  </TableCell>
                ))}
              </TableRow>
            );
          })}
          {paddingBottom > 0 && (
            <TableRow>
              <TableCell
                colSpan={columns.length}
                sx={{ height: paddingBottom, p: 0, border: 0 }}
              />
            </TableRow>
          )}
        </TableBody>
      </Table>
    </TableContainer>
  );
}

function ResultSection<T>({
  title,
  chipColor,
  headingColor,
  rows,
  columns,
}: {
  title: string;
  chipColor: ChipProps["color"];
  headingColor: TypographyProps["color"];
  rows: T[];
  columns: Column<T>[];
}) {
  if (rows.length === 0) return null;
  return (
    <Paper variant="outlined" sx={{ p: 2 }}>
      <Stack spacing={1}>
        <Typography variant="subtitle1" color={headingColor}>
          <Chip
            label={rows.length}
            color={chipColor}
            size="small"
            sx={{ mr: 1 }}
          />
          {title}
        </Typography>
        <VirtualizedResultTable columns={columns} rows={rows} />
      </Stack>
    </Paper>
  );
}

function ResultTableSkeleton() {
  return (
    <Paper variant="outlined" sx={{ p: 2 }}>
      <Stack spacing={1}>
        <Skeleton variant="text" width={140} sx={{ fontSize: "1rem" }} />
        <Stack spacing={0.5}>
          {Array.from({ length: 5 }, (_, row) => (
            <Stack key={row} direction="row" spacing={2}>
              {Array.from({ length: 4 }, (_, col) => (
                <Skeleton
                  key={col}
                  variant="text"
                  sx={{ flex: 1, fontSize: "0.875rem" }}
                />
              ))}
            </Stack>
          ))}
        </Stack>
      </Stack>
    </Paper>
  );
}

export default function ImportResultDialog({
  eventId,
  resultId,
  open,
  onClose,
}: Props) {
  const api = useApi();

  const resultQuery = useQuery<ImportResultData>({
    queryKey: ["importResult", eventId, resultId],
    queryFn: () => api.get(`/api/events/${eventId}/importResult/${resultId}`),
    enabled: open && !!resultId,
  });

  const data = resultQuery.data;

  return (
    <AppDialog
      open={open}
      onClose={onClose}
      maxWidth="md"
      title="Import result"
    >
      {resultQuery.isLoading && (
        <Stack spacing={3}>
          <ResultTableSkeleton />
          <ResultTableSkeleton />
        </Stack>
      )}

      {data && (
        <Stack spacing={3}>
          <ResultSection
            title="Created"
            chipColor="success"
            headingColor="success.main"
            rows={data.created}
            columns={participantColumns}
          />
          <ResultSection
            title="Overwritten"
            chipColor="info"
            headingColor="info.main"
            rows={data.overwritten}
            columns={participantColumns}
          />
          <ResultSection
            title="Merged"
            chipColor="primary"
            headingColor="primary.main"
            rows={data.merged}
            columns={participantColumns}
          />
          <ResultSection
            title="Skipped (duplicate)"
            chipColor="warning"
            headingColor="warning.main"
            rows={data.skipped}
            columns={skippedColumns}
          />
          <ResultSection
            title="Errors"
            chipColor="error"
            headingColor="error.main"
            rows={data.errors}
            columns={errorColumns}
          />

          {data.created.length === 0 &&
            data.overwritten.length === 0 &&
            data.merged.length === 0 &&
            data.skipped.length === 0 &&
            data.errors.length === 0 && (
              <DialogContentText>
                No participants were processed.
              </DialogContentText>
            )}
        </Stack>
      )}
    </AppDialog>
  );
}
