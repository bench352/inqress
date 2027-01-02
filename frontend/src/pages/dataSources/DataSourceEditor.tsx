import { useCallback, useState } from "react";
import {
  Alert,
  Box,
  Button,
  CardActionArea,
  Dialog,
  DialogActions,
  DialogContent,
  DialogTitle,
  IconButton,
  MenuItem,
  Paper,
  Select,
  Skeleton,
  Stack,
  Table,
  TableBody,
  TableCell,
  TableContainer,
  TableHead,
  TableRow,
  TextField,
  Typography,
} from "@mui/material";
import type { SelectChangeEvent } from "@mui/material/Select";
import AddIcon from "@mui/icons-material/Add";
import CloseIcon from "@mui/icons-material/Close";
import TabIcon from "@mui/icons-material/Tab";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useNavigate, useParams } from "@tanstack/react-router";
import { useSnackbar } from "notistack";
import { ApiError, useApi } from "@/api";
import { listAttributes } from "@/api/attributes";
import { queryKeys } from "@/api/events";
import DataHandlingStep from "@/components/DataHandlingStep";
import ErrorState from "@/components/ErrorState";
import PageHeader from "@/components/PageHeader";
import ResponsiveStepper from "@/components/ResponsiveStepper";
import { useDebounce } from "@/hooks/useDebounce";
import { isBuiltInField, mappingTargets } from "@/components/participantFields";
import type {
  DataSourceHeader,
  DataSourceResponse,
  SheetPreview,
} from "@/domain/dataSources";

interface PreviewResponse {
  sheets: Record<string, SheetPreview>;
}

const STEPS = [
  "Link",
  "Select sheet",
  "Map columns to participant details",
  "Choose how data is handled",
];

function initialMapping(source?: DataSourceResponse) {
  const mapping: Record<string, string> = {};
  if (!source) return mapping;
  if (source.titleColumn) mapping[source.titleColumn] = "Title";
  if (source.nameColumn) mapping[source.nameColumn] = "Name";
  if (source.rawPhoneColumn) mapping[source.rawPhoneColumn] = "Phone";
  if (source.emailColumn) mapping[source.emailColumn] = "Email";
  for (const { id, column } of source.attributeColumns ?? []) {
    mapping[column] = id;
  }
  return mapping;
}

const GOOGLE_SHEETS_EDIT_PATH = /^\/spreadsheets\/d\/([^/]+)\/edit\/?$/;

function googleSheetsExportUrl(value: string): string | null {
  try {
    const candidate = new URL(value.trim());
    if (candidate.protocol !== "https:" && candidate.protocol !== "http:") {
      return null;
    }
    if (candidate.hostname !== "docs.google.com") return null;
    const match = GOOGLE_SHEETS_EDIT_PATH.exec(candidate.pathname);
    if (!match) return null;
    return `https://docs.google.com/spreadsheets/d/${match[1]}/export?format=xlsx`;
  } catch {
    return null;
  }
}

function isConflictDetail(
  detail: unknown,
): detail is { code: string; message: string } {
  return (
    typeof detail === "object" &&
    detail !== null &&
    "code" in detail &&
    "message" in detail
  );
}

function DataSourceEditorForm({
  eventId,
  source,
}: {
  eventId: string;
  source?: DataSourceResponse;
}) {
  const isEdit = !!source;
  const navigate = useNavigate();
  const api = useApi();
  const queryClient = useQueryClient();
  const { enqueueSnackbar } = useSnackbar();

  const [activeStep, setActiveStep] = useState(0);
  const [name, setName] = useState(source?.name ?? "");
  const [url, setUrl] = useState(source?.url ?? "");
  const [headers, setHeaders] = useState<DataSourceHeader[]>(
    source?.headers ?? [],
  );
  const [sheets, setSheets] = useState<Record<string, SheetPreview> | null>(
    null,
  );
  const [selectedSheet, setSelectedSheet] = useState<string | null>(
    source?.sheetName ?? null,
  );
  const [columnMapping, setColumnMapping] = useState<Record<string, string>>(
    initialMapping(source),
  );
  const [tracking, setTracking] = useState<string>(source?.tracking ?? "row");
  const [strategy, setStrategy] = useState(source?.strategy ?? "smartMerge");
  const [nameMatchMode, setNameMatchMode] = useState(
    source?.nameMatchMode ?? "exact",
  );
  const [activateNew, setActivateNew] = useState(source?.activateNew ?? true);
  const [fetching, setFetching] = useState(false);
  const [fetchError, setFetchError] = useState<string | null>(null);
  const [conflictDetail, setConflictDetail] = useState<string | null>(null);
  const [nameConflictError, setNameConflictError] = useState<string | null>(
    null,
  );
  const [linkStepSubmitted, setLinkStepSubmitted] = useState(false);
  const nameError = linkStepSubmitted && !name.trim();
  const urlError = linkStepSubmitted && !url.trim();

  const debouncedUrl = useDebounce(url, 400);
  const convertedUrl =
    !isEdit && debouncedUrl === url ? googleSheetsExportUrl(url) : null;

  const columns = selectedSheet ? (sheets?.[selectedSheet]?.columns ?? []) : [];
  const skeletonColumns = columns.length > 0 ? columns : ["", "", ""];

  const attributesQuery = useQuery({
    queryKey: queryKeys.attributes(eventId),
    queryFn: () => listAttributes(api, eventId),
    enabled: !!eventId,
  });
  const mappingOptions = mappingTargets(attributesQuery.data ?? []);

  const keepSheetColumns = useCallback(
    (sheetName: string, preview: Record<string, SheetPreview>) => {
      const sheetColumns = preview[sheetName]?.columns ?? [];
      if (sheetColumns.length === 0) return;
      setColumnMapping((prev) =>
        Object.fromEntries(
          Object.entries(prev).filter(([column]) =>
            sheetColumns.includes(column),
          ),
        ),
      );
    },
    [],
  );

  const fetchPreview = useCallback(async () => {
    setFetching(true);
    setFetchError(null);
    try {
      const data = await api.post<PreviewResponse>(
        `/api/events/${eventId}/dataSourcePreview`,
        { url, headers },
      );
      setSheets(data.sheets);
      const sheetNames = Object.keys(data.sheets);
      if (sheetNames.length === 1) {
        setSelectedSheet(sheetNames[0]);
        keepSheetColumns(sheetNames[0], data.sheets);
        setActiveStep(2);
      } else {
        setActiveStep(1);
      }
    } catch (err) {
      setFetchError(
        err instanceof ApiError && typeof err.detail === "string"
          ? err.detail
          : "Failed to read the file at this link.",
      );
    } finally {
      setFetching(false);
    }
  }, [api, eventId, url, headers, keepSheetColumns]);

  const handleNext = () => {
    setLinkStepSubmitted(true);
    if (!name.trim() || !url.trim()) return;
    void fetchPreview();
  };

  const getMappingAssignment = (field: string): string | null => {
    if (field === "(Ignore)") return null;
    return (
      Object.entries(columnMapping).find(([, f]) => f === field)?.[0] ?? null
    );
  };

  const handleColumnMappingChange = (columnName: string, field: string) => {
    setColumnMapping((prev) => {
      const next = { ...prev };
      if (field !== "(Ignore)") {
        Object.keys(next)
          .sort()
          .forEach((col) => {
            if (next[col] === field && col !== columnName) {
              next[col] = "(Ignore)";
            }
          });
      }
      next[columnName] = field;
      return next;
    });
  };

  const saveMutation = useMutation({
    mutationFn: (clearRowLinks: boolean) => {
      const payload = {
        name,
        headers,
        sheetName: selectedSheet,
        tracking,
        strategy: tracking === "row" ? null : strategy,
        nameMatchMode: tracking === "row" ? null : nameMatchMode,
        activateNew,
        titleColumn: getMappingAssignment("Title"),
        nameColumn: getMappingAssignment("Name"),
        rawPhoneColumn: getMappingAssignment("Phone"),
        emailColumn: getMappingAssignment("Email"),
        attributeColumns: Object.entries(columnMapping).flatMap(
          ([column, field]) =>
            !isBuiltInField(field) ? [{ id: field, column }] : [],
        ),
      };
      if (source) {
        return api.put<DataSourceResponse>(
          `/api/events/${eventId}/dataSources/${source.id}`,
          { ...payload, clearRowLinks },
        );
      }
      return api.post<DataSourceResponse>(
        `/api/events/${eventId}/dataSources`,
        { ...payload, url },
      );
    },
    onSuccess: (saved) => {
      queryClient.invalidateQueries({ queryKey: ["dataSources", eventId] });
      queryClient.invalidateQueries({ queryKey: ["participants", eventId] });
      if (saved?.syncSkipped) {
        enqueueSnackbar(
          "Saved. Another import is running, so this sync was skipped and will run on the next cycle.",
          { variant: "info" },
        );
      } else {
        enqueueSnackbar(isEdit ? "Data source saved" : "Data source added", {
          variant: "success",
        });
      }
      navigate({
        to: "/admin/events/$eventId/dataSources",
        params: { eventId },
      });
    },
    onError: (err: unknown) => {
      if (err instanceof ApiError && err.status === 409) {
        if (isConflictDetail(err.detail)) {
          if (err.detail.code === "duplicate_name") {
            setNameConflictError(err.detail.message);
            setActiveStep(0);
            return;
          }
          setConflictDetail(err.detail.message);
          return;
        }
        setConflictDetail(typeof err.detail === "string" ? err.detail : null);
        return;
      }
      enqueueSnackbar(
        err instanceof ApiError && typeof err.detail === "string"
          ? err.detail
          : "Failed to save the data source",
        { variant: "error" },
      );
    },
  });

  const nameMapped = !!getMappingAssignment("Name");
  const canSave = nameMapped && (!!sheets || isEdit);

  return (
    <Stack spacing={2}>
      <ResponsiveStepper steps={STEPS} activeStep={activeStep} />

      {activeStep === 0 && (
        <Stack spacing={2}>
          <Typography variant="body1">
            Paste a link that downloads the file directly, for example a Google
            Sheets CSV export or any URL that returns a .csv or .xlsx file. A
            sharing or "view" link that returns a web page cannot be read.
          </Typography>

          <TextField
            label="Name"
            value={name}
            onChange={(e) => {
              setName(e.target.value);
              setNameConflictError(null);
            }}
            fullWidth
            required
            error={nameError || !!nameConflictError}
            helperText={
              nameError ? "Name is required" : (nameConflictError ?? undefined)
            }
          />

          <TextField
            label="Link"
            value={url}
            onChange={(e) => setUrl(e.target.value)}
            fullWidth
            required
            disabled={isEdit}
            error={urlError}
            helperText={
              isEdit
                ? "The link cannot be changed after the data source is created."
                : urlError
                  ? "Link is required"
                  : undefined
            }
            placeholder="https://docs.google.com/spreadsheets/d/.../export?format=csv"
            slotProps={{ inputLabel: { shrink: true } }}
          />

          {convertedUrl && (
            <Alert
              severity="info"
              action={
                <Button
                  color="inherit"
                  size="small"
                  onClick={() => setUrl(convertedUrl)}
                >
                  Convert link
                </Button>
              }
            >
              This looks like a Google Sheets sharing link. Convert it to an
              XLSX export link?
            </Alert>
          )}

          <Stack spacing={1}>
            <Typography variant="subtitle1" sx={{ fontWeight: 600 }}>
              Request headers (optional)
            </Typography>
            <Typography variant="body1" color="textSecondary">
              Static headers sent with every fetch, if the file host requires
              one.
            </Typography>
            {headers.map((header, index) => (
              <Stack key={index} direction="row" spacing={1}>
                <TextField
                  label="Header name"
                  size="small"
                  value={header.name}
                  onChange={(e) =>
                    setHeaders((prev) =>
                      prev.map((h, i) =>
                        i === index ? { ...h, name: e.target.value } : h,
                      ),
                    )
                  }
                />
                <TextField
                  label="Value"
                  size="small"
                  value={header.value}
                  onChange={(e) =>
                    setHeaders((prev) =>
                      prev.map((h, i) =>
                        i === index ? { ...h, value: e.target.value } : h,
                      ),
                    )
                  }
                />
                <IconButton
                  aria-label="Remove header"
                  onClick={() =>
                    setHeaders((prev) => prev.filter((_, i) => i !== index))
                  }
                >
                  <CloseIcon />
                </IconButton>
              </Stack>
            ))}
            <Box>
              <Button
                startIcon={<AddIcon />}
                onClick={() =>
                  setHeaders((prev) => [...prev, { name: "", value: "" }])
                }
              >
                Add header
              </Button>
            </Box>
          </Stack>

          {fetchError && <Alert severity="error">{fetchError}</Alert>}

          <Box>
            <Button variant="contained" loading={fetching} onClick={handleNext}>
              Next
            </Button>
          </Box>
        </Stack>
      )}

      {activeStep === 1 && sheets && (
        <Stack spacing={2}>
          <Typography variant="subtitle1">
            There are multiple sheets in this file. Choose the one that has the
            data to sync.
          </Typography>
          {Object.keys(sheets).map((sheetName) => {
            const sheet = sheets[sheetName];
            return (
              <Paper key={sheetName} variant="outlined">
                <CardActionArea
                  onClick={() => {
                    setSelectedSheet(sheetName);
                    if (sheets) keepSheetColumns(sheetName, sheets);
                    setActiveStep(2);
                  }}
                  sx={{ p: 2 }}
                >
                  <Stack
                    direction="row"
                    spacing={1}
                    sx={{ alignItems: "center" }}
                  >
                    <TabIcon />
                    <Typography variant="h6" sx={{ mb: 1 }}>
                      {sheetName}
                    </Typography>
                  </Stack>
                  {sheet.columns.length > 0 ? (
                    <TableContainer>
                      <Table size="small">
                        <TableHead>
                          <TableRow>
                            {sheet.columns.map((col) => (
                              <TableCell key={col} sx={{ fontWeight: 600 }}>
                                {col}
                              </TableCell>
                            ))}
                          </TableRow>
                        </TableHead>
                        <TableBody>
                          {sheet.heads.map((row, ri) => (
                            <TableRow key={ri}>
                              {sheet.columns.map((_, ci) => (
                                <TableCell key={ci}>{row[ci] ?? ""}</TableCell>
                              ))}
                            </TableRow>
                          ))}
                        </TableBody>
                      </Table>
                    </TableContainer>
                  ) : (
                    <Typography variant="body1" color="textSecondary">
                      (empty sheet)
                    </Typography>
                  )}
                </CardActionArea>
              </Paper>
            );
          })}
          <Box>
            <Button variant="outlined" onClick={() => setActiveStep(0)}>
              Back
            </Button>
          </Box>
        </Stack>
      )}

      {activeStep === 2 && (
        <Stack spacing={2}>
          <Typography variant="subtitle1">
            <strong>{selectedSheet}</strong> — Use the dropdown to map your
            columns to participant information. The first 5 data entries are
            shown for preview.
          </Typography>

          {attributesQuery.isError ? (
            <ErrorState
              error={attributesQuery.error}
              onRetry={() => attributesQuery.refetch()}
            />
          ) : !attributesQuery.data ? (
            <TableContainer component={Paper} variant="outlined">
              <Table size="small">
                <TableHead>
                  <TableRow>
                    {skeletonColumns.map((_, index) => (
                      <TableCell key={index}>
                        <Skeleton variant="rounded" width={100} height={40} />
                      </TableCell>
                    ))}
                  </TableRow>
                  <TableRow>
                    {skeletonColumns.map((_, index) => (
                      <TableCell key={index}>
                        <Skeleton variant="text" width={60} />
                      </TableCell>
                    ))}
                  </TableRow>
                </TableHead>
                <TableBody>
                  {Array.from({ length: 5 }).map((_, rowIndex) => (
                    <TableRow key={rowIndex}>
                      {skeletonColumns.map((_, cellIndex) => (
                        <TableCell key={cellIndex}>
                          <Skeleton variant="text" />
                        </TableCell>
                      ))}
                    </TableRow>
                  ))}
                </TableBody>
              </Table>
            </TableContainer>
          ) : (
            <>
              {columns.length > 0 ? (
                <TableContainer component={Paper} variant="outlined">
                  <Table size="small">
                    <TableHead>
                      <TableRow>
                        {(() => {
                          const usedFields = new Set(
                            Object.values(columnMapping).filter(
                              (f) => f !== "(Ignore)",
                            ),
                          );
                          return columns.map((col) => {
                            const assigned = columnMapping[col] || "(Ignore)";
                            return (
                              <TableCell
                                key={col}
                                sx={{ verticalAlign: "top", pb: 1 }}
                              >
                                <Select
                                  value={assigned}
                                  onChange={(ev: SelectChangeEvent) =>
                                    handleColumnMappingChange(
                                      col,
                                      ev.target.value,
                                    )
                                  }
                                  size="small"
                                  sx={{ minWidth: 100 }}
                                  inputProps={{ "aria-label": `Map ${col}` }}
                                >
                                  {mappingOptions.map(({ value, label }) => (
                                    <MenuItem
                                      key={value}
                                      value={value}
                                      disabled={
                                        value !== "(Ignore)" &&
                                        value !== assigned &&
                                        usedFields.has(value)
                                      }
                                    >
                                      {label}
                                    </MenuItem>
                                  ))}
                                </Select>
                              </TableCell>
                            );
                          });
                        })()}
                      </TableRow>
                      <TableRow>
                        {columns.map((col) => (
                          <TableCell key={col} sx={{ fontWeight: 600, pt: 1 }}>
                            {col}
                          </TableCell>
                        ))}
                      </TableRow>
                    </TableHead>
                    <TableBody>
                      {(sheets?.[selectedSheet ?? ""]?.heads ?? []).map(
                        (row, ri) => (
                          <TableRow key={ri}>
                            {columns.map((_, ci) => (
                              <TableCell key={ci}>{row[ci] ?? ""}</TableCell>
                            ))}
                          </TableRow>
                        ),
                      )}
                    </TableBody>
                  </Table>
                </TableContainer>
              ) : (
                <Alert severity="warning">
                  This sheet has no columns, so the column mapping cannot be
                  changed now. The saved column mapping is kept.
                </Alert>
              )}

              {!nameMapped && (
                <Alert severity="warning">
                  Map a column to Name to continue.
                </Alert>
              )}
            </>
          )}

          <Stack direction="row" spacing={2}>
            <Button
              variant="outlined"
              onClick={() =>
                setActiveStep(sheets && Object.keys(sheets).length > 1 ? 1 : 0)
              }
            >
              Back
            </Button>
            <Button
              variant="contained"
              disabled={!attributesQuery.data || !nameMapped}
              onClick={() => setActiveStep(3)}
            >
              Next
            </Button>
          </Stack>
        </Stack>
      )}

      {activeStep === 3 && (
        <Stack spacing={3}>
          <DataHandlingStep
            strategy={strategy}
            onStrategyChange={setStrategy}
            nameMatchMode={nameMatchMode}
            onNameMatchModeChange={setNameMatchMode}
            activateNew={activateNew}
            onActivateNewChange={setActivateNew}
            tracking={tracking}
            onTrackingChange={setTracking}
          />

          <Stack direction="row" spacing={2}>
            <Button variant="outlined" onClick={() => setActiveStep(2)}>
              Back
            </Button>
            <Button
              variant="contained"
              loading={saveMutation.isPending}
              disabled={!canSave}
              onClick={() => saveMutation.mutate(false)}
            >
              Save
            </Button>
          </Stack>
        </Stack>
      )}

      <Dialog open={!!conflictDetail} onClose={() => setConflictDetail(null)}>
        <DialogTitle>Drop the saved row links?</DialogTitle>
        <DialogContent>
          <Typography>{conflictDetail}</Typography>
        </DialogContent>
        <DialogActions>
          <Button onClick={() => setConflictDetail(null)}>Cancel</Button>
          <Button
            color="warning"
            onClick={() => {
              setConflictDetail(null);
              saveMutation.mutate(true);
            }}
          >
            Drop row links and save
          </Button>
        </DialogActions>
      </Dialog>
    </Stack>
  );
}

export default function DataSourceEditor() {
  const { eventId, sourceId } = useParams({ strict: false }) as {
    eventId: string;
    sourceId?: string;
  };
  const api = useApi();
  const navigate = useNavigate();

  const eventQuery = useQuery<{ name: string }>({
    queryKey: ["event", eventId],
    queryFn: () => api.get(`/api/events/${eventId}`),
    enabled: !!eventId,
  });

  const sourceQuery = useQuery<DataSourceResponse>({
    queryKey: ["dataSource", eventId, sourceId],
    queryFn: () => api.get(`/api/events/${eventId}/dataSources/${sourceId}`),
    enabled: !!eventId && !!sourceId,
  });

  return (
    <Stack spacing={2}>
      <PageHeader
        title={sourceId ? "Edit data source" : "Add data source"}
        subtitle={eventQuery.data?.name}
        onBack={() =>
          navigate({
            to: "/admin/events/$eventId/dataSources",
            params: { eventId },
          })
        }
      />

      {sourceId && sourceQuery.isError ? (
        <ErrorState
          error={sourceQuery.error}
          onRetry={() => sourceQuery.refetch()}
        />
      ) : sourceId && !sourceQuery.data ? (
        <Stack spacing={2}>
          <Skeleton variant="rounded" height={40} />
          <Skeleton variant="text" width="75%" />
          <Skeleton variant="rounded" height={56} />
          <Skeleton variant="rounded" height={56} />
          <Skeleton variant="text" width={220} />
          <Skeleton variant="text" width="55%" />
          <Skeleton variant="rounded" width={120} height={37} />
        </Stack>
      ) : (
        <DataSourceEditorForm eventId={eventId} source={sourceQuery.data} />
      )}
    </Stack>
  );
}
