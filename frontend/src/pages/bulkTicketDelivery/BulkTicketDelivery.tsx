import { useMemo, useRef, useState } from "react";
import {
  Box,
  Button,
  CircularProgress,
  Divider,
  IconButton,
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
} from "@mui/material";
import { useVirtualizer } from "@tanstack/react-virtual";
import NavigateBeforeIcon from "@mui/icons-material/NavigateBefore";
import NavigateNextIcon from "@mui/icons-material/NavigateNext";
import SendIcon from "@mui/icons-material/Send";
import { useNavigate, useParams } from "@tanstack/react-router";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useSnackbar } from "notistack";
import ConflictDialog from "@/components/ConflictDialog";
import PageHeader from "@/components/PageHeader";
import DOMPurify from "dompurify";
import { ApiError, useApi } from "@/api";
import { useDocumentTitle } from "@/hooks/useDocumentTitle";
import { useRedirectIfEventMissing } from "@/hooks/useRedirectIfEventMissing";
import { useAppInfo } from "@/providers/useAppInfo";
import type { ParticipantItem } from "../eventDetail/useEventDetail";
import type { EventItem } from "@/domain/events";

function BulkTicketDeliverySkeleton() {
  return (
    <Box
      role="status"
      aria-label="Loading bulk ticket delivery"
      aria-busy="true"
      sx={{ display: "flex", flexDirection: { xs: "column", md: "row" } }}
    >
      <Box sx={{ flex: 1, p: { xs: 2, md: 4 } }}>
        <Stack spacing={3}>
          <Skeleton variant="rounded" height={40} width={260} />
          <Skeleton variant="text" sx={{ fontSize: "1rem" }} />
          <Skeleton variant="rounded" height={40} />
          <Stack spacing={1}>
            {Array.from({ length: 6 }, (_, index) => (
              <Skeleton key={index} variant="rounded" height={36} />
            ))}
          </Stack>
          <Skeleton variant="rounded" width={140} height={44} />
        </Stack>
      </Box>
      <Box sx={{ flex: 1, p: { xs: 2, md: 3 } }}>
        <Stack spacing={2}>
          <Skeleton variant="rounded" height={100} />
          <Skeleton variant="rounded" height={320} />
        </Stack>
      </Box>
    </Box>
  );
}

export default function BulkTicketDelivery() {
  useDocumentTitle("Bulk ticket delivery");
  const { eventId } = useParams({
    from: "/app-shell/admin/events/$eventId/bulkTicketDelivery",
  });
  const navigate = useNavigate();
  const api = useApi();
  const queryClient = useQueryClient();
  const {
    fromHeader,
    fromError: infoFromError,
    emailConfigured,
  } = useAppInfo();
  const { enqueueSnackbar } = useSnackbar();

  const eventQuery = useQuery<EventItem>({
    queryKey: ["event", eventId],
    queryFn: () => api.get(`/api/events/${eventId}`),
    enabled: !!eventId,
  });
  useRedirectIfEventMissing(eventQuery.error);

  const participantsQuery = useQuery<ParticipantItem[]>({
    queryKey: ["participants", eventId],
    queryFn: () => api.get(`/api/events/${eventId}/participants`),
    enabled: !!eventId,
  });

  const undeliveredReady = useMemo(
    () =>
      (participantsQuery.data ?? []).filter(
        (a) =>
          !a.isTicketDelivered &&
          a.isTicketReady &&
          a.email &&
          a.activated === true,
      ),
    [participantsQuery.data],
  );

  const [previewIndex, setPreviewIndex] = useState(0);
  const [conflictDetail, setConflictDetail] = useState<string | null>(null);

  const tableScrollRef = useRef<HTMLDivElement>(null);
  // eslint-disable-next-line react-hooks/incompatible-library -- TanStack Virtual returns non-memoizable measurement callbacks
  const rowVirtualizer = useVirtualizer({
    count: undeliveredReady.length,
    getScrollElement: () => tableScrollRef.current,
    estimateSize: () => 37,
    overscan: 10,
    getItemKey: (index) => undeliveredReady[index]?.id ?? index,
  });

  const clampedIndex = Math.min(
    previewIndex,
    Math.max(0, undeliveredReady.length - 1),
  );
  const currentParticipant = undeliveredReady[clampedIndex] ?? null;

  const settingsQuery = useQuery({
    queryKey: ["emailSettings", eventId],
    queryFn: () =>
      api.get<{
        subject: string | null;
        fromHeader: string | null;
        fromError: string | null;
      }>(`/api/events/${eventId}/emailSettings`),
    enabled: !!eventId,
  });

  // The event's own sender name, until its settings load.
  const from = settingsQuery.data
    ? {
        text: settingsQuery.data.fromHeader ?? "",
        error: settingsQuery.data.fromError,
      }
    : { text: fromHeader, error: infoFromError };

  const previewQuery = useQuery({
    queryKey: ["emailPreview", eventId, currentParticipant?.id],
    queryFn: () =>
      api.getText(
        `/api/events/${eventId}/participants/${currentParticipant!.id}/email/preview`,
      ),
    enabled: !!currentParticipant,
  });

  const previewLoading = !!currentParticipant && previewQuery.isLoading;
  const displayHtml = previewQuery.data ?? null;

  const sendMutation = useMutation({
    mutationFn: async () => {
      const body = undeliveredReady.map((a) => a.id);
      const res = await api.post<{ detail?: unknown }>(
        `/api/events/${eventId}/emails`,
        body,
      );
      return res;
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["participants", eventId] });
      navigate({ to: "/admin/events/$eventId", params: { eventId } });
    },
    onError: (err: ApiError) => {
      if (err.status === 409) {
        setConflictDetail(typeof err.detail === "string" ? err.detail : null);
      } else {
        enqueueSnackbar(
          typeof err.detail === "string"
            ? err.detail
            : "Could not send the emails.",
          { variant: "error" },
        );
      }
    },
  });

  const handlePrev = () => setPreviewIndex((i) => Math.max(0, i - 1));
  const handleNext = () =>
    setPreviewIndex((i) => Math.min(undeliveredReady.length - 1, i + 1));

  const goBack = () =>
    navigate({ to: "/admin/events/$eventId", params: { eventId } });

  if (eventQuery.isLoading || participantsQuery.isLoading) {
    return <BulkTicketDeliverySkeleton />;
  }

  const event = eventQuery.data;
  const virtualRows = rowVirtualizer.getVirtualItems();
  const lastVirtualRow = virtualRows[virtualRows.length - 1];

  return (
    <Box
      sx={{
        display: "flex",
        flexDirection: { xs: "column", md: "row" },
        height: { xs: "auto", md: "100%" },
      }}
    >
      <Box sx={{ flex: 1, overflow: "auto", p: { xs: 2, md: 4 } }}>
        <Stack spacing={3}>
          <PageHeader
            title="Send tickets by email"
            subtitle={event?.name}
            onBack={goBack}
          />
          <Typography variant="body1">
            Everyone below gets their ticket once. People without an email
            address are not listed.
          </Typography>

          {undeliveredReady.length > 0 ? (
            <TableContainer
              component={Paper}
              variant="outlined"
              ref={tableScrollRef}
              sx={{ maxHeight: 480, overflow: "auto" }}
            >
              <Table size="small" stickyHeader>
                <TableHead>
                  <TableRow>
                    <TableCell>Name</TableCell>
                    <TableCell>Email</TableCell>
                  </TableRow>
                </TableHead>
                <TableBody>
                  {virtualRows.length > 0 && (
                    <TableRow aria-hidden>
                      <TableCell
                        colSpan={2}
                        sx={{ height: virtualRows[0].start, p: 0, border: 0 }}
                      />
                    </TableRow>
                  )}
                  {virtualRows.map((virtualRow) => {
                    const participant = undeliveredReady[virtualRow.index];
                    return (
                      <TableRow
                        key={participant.id}
                        data-index={virtualRow.index}
                        ref={rowVirtualizer.measureElement}
                      >
                        <TableCell>
                          {participant.title ? `${participant.title} ` : ""}
                          {participant.name}
                        </TableCell>
                        <TableCell>{participant.email}</TableCell>
                      </TableRow>
                    );
                  })}
                  {lastVirtualRow && (
                    <TableRow aria-hidden>
                      <TableCell
                        colSpan={2}
                        sx={{
                          height:
                            rowVirtualizer.getTotalSize() - lastVirtualRow.end,
                          p: 0,
                          border: 0,
                        }}
                      />
                    </TableRow>
                  )}
                </TableBody>
              </Table>
            </TableContainer>
          ) : (
            <Typography color="textSecondary">
              Everyone has their ticket already.
            </Typography>
          )}

          {emailConfigured && (
            <Stack direction="row" spacing={2}>
              <Button
                variant="contained"
                startIcon={<SendIcon />}
                onClick={() => sendMutation.mutate()}
                loading={sendMutation.isPending}
                disabled={undeliveredReady.length === 0}
              >
                Send to all
              </Button>
            </Stack>
          )}
        </Stack>
      </Box>

      <Box
        sx={{
          flex: 1,
          bgcolor: "grey.100",
          p: { xs: 2, md: 3 },
          display: undeliveredReady.length > 0 ? "flex" : "none",
          flexDirection: "column",
          minHeight: 0,
        }}
      >
        <Box
          sx={{
            maxWidth: 700,
            width: "100%",
            mx: "auto",
            flex: 1,
            minHeight: 0,
            display: "flex",
            flexDirection: "column",
            gap: 2,
          }}
        >
          <Paper elevation={2} sx={{ p: 2, flexShrink: 0 }}>
            <Typography
              variant="subtitle1"
              sx={{ pb: 0.5, textAlign: "center" }}
            >
              <strong>Preview email</strong>
            </Typography>
            <Stack
              direction="row"
              sx={{ alignItems: "center", justifyContent: "center" }}
              spacing={1}
            >
              <IconButton
                aria-label="Previous participant"
                onClick={handlePrev}
                disabled={clampedIndex <= 0}
                size="small"
              >
                <NavigateBeforeIcon />
              </IconButton>
              <Typography
                variant="body1"
                sx={{ minWidth: 180, textAlign: "center" }}
              >
                {currentParticipant
                  ? `${currentParticipant.title ? `${currentParticipant.title} ` : ""}${currentParticipant.name}`
                  : "—"}
              </Typography>
              <IconButton
                aria-label="Next participant"
                onClick={handleNext}
                disabled={clampedIndex >= undeliveredReady.length - 1}
                size="small"
              >
                <NavigateNextIcon />
              </IconButton>
            </Stack>
          </Paper>

          <Paper
            elevation={2}
            sx={{
              overflow: "hidden",
              flex: 1,
              display: "flex",
              flexDirection: "column",
              minHeight: { xs: 480, md: 0 },
            }}
          >
            {currentParticipant ? (
              <>
                <Box sx={{ px: 2, py: 1, flexShrink: 0 }}>
                  <Typography
                    variant="body1"
                    color={from.error ? "error" : undefined}
                  >
                    <strong>From: </strong> {from.error ?? from.text}
                  </Typography>
                </Box>
                <Divider />
                <Box sx={{ px: 2, py: 1, flexShrink: 0 }}>
                  <Typography variant="body1">
                    <strong>To: </strong> {currentParticipant.email}
                  </Typography>
                </Box>
                <Divider />
                <Box sx={{ px: 2, py: 1, flexShrink: 0 }}>
                  <Typography variant="body1">
                    <strong>Subject:</strong>{" "}
                    {settingsQuery.data?.subject ?? `[Ticket] ${event?.name}`}
                  </Typography>
                </Box>
                <Divider />
                <Box
                  sx={{ px: 2, py: 1, flex: 1, overflow: "auto", minHeight: 0 }}
                >
                  {previewLoading && (
                    <Box
                      sx={{ display: "flex", justifyContent: "center", py: 4 }}
                    >
                      <CircularProgress size={32} />
                    </Box>
                  )}
                  {!previewLoading && displayHtml && (
                    <Box
                      dangerouslySetInnerHTML={{
                        __html: DOMPurify.sanitize(displayHtml),
                      }}
                    />
                  )}
                  {!previewLoading && !displayHtml && (
                    <Typography color="textSecondary">
                      Could not load the preview.
                    </Typography>
                  )}
                </Box>
              </>
            ) : (
              <Box
                sx={{
                  p: 2,
                  flex: 1,
                  display: "flex",
                  alignItems: "center",
                  justifyContent: "center",
                }}
              >
                <Typography color="textSecondary">
                  Select a participant to preview
                </Typography>
              </Box>
            )}
          </Paper>
        </Box>
      </Box>

      <ConflictDialog
        open={!!conflictDetail}
        title="Email sending in progress"
        detail={conflictDetail}
        onClose={() => setConflictDetail(null)}
      />
    </Box>
  );
}
