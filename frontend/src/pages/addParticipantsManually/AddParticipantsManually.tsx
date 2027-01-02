import { useRef, useState } from "react";
import {
  Button,
  Card,
  Grid,
  IconButton,
  MenuItem,
  Skeleton,
  Stack,
  TextField,
  Typography,
} from "@mui/material";
import AddIcon from "@mui/icons-material/Add";
import ArrowBackIcon from "@mui/icons-material/ArrowBack";
import DeleteIcon from "@mui/icons-material/Delete";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useNavigate, useParams } from "@tanstack/react-router";
import { useSnackbar } from "notistack";
import { ApiError, useApi } from "@/api";
import { listAttributes, type AttributeDefinition } from "@/api/attributes";
import { queryKeys } from "@/api/events";
import ConflictDialog from "@/components/ConflictDialog";
import DataHandlingStep from "@/components/DataHandlingStep";
import ErrorState from "@/components/ErrorState";
import PageHeader from "@/components/PageHeader";
import ResponsiveStepper from "@/components/ResponsiveStepper";

const TITLE_OPTIONS = ["Mr.", "Mrs.", "Ms.", "Dr.", "Prof."];
const STEPS = ["Enter person details", "Choose what happens to duplicates"];

interface ParticipantInput {
  key: number;
  title: string;
  name: string;
  email: string;
  rawPhone: string;
  attributes: Record<string, string>;
}

type AttributeDefinitionWithId = AttributeDefinition & { id: string };

export default function AddParticipantsManually() {
  const { eventId } = useParams({
    from: "/app-shell/admin/events/$eventId/addParticipantsManually",
  });
  const navigate = useNavigate();
  const { enqueueSnackbar } = useSnackbar();
  const api = useApi();
  const queryClient = useQueryClient();
  const nextKeyRef = useRef(1);

  function newRow(): ParticipantInput {
    const key = nextKeyRef.current++;
    return {
      key,
      title: "Mr.",
      name: "",
      email: "",
      rawPhone: "",
      attributes: {},
    };
  }

  const eventQuery = useQuery<{ name: string }>({
    queryKey: ["event", eventId],
    queryFn: () => api.get(`/api/events/${eventId}`),
    enabled: !!eventId,
  });
  const eventName = eventQuery.data?.name;

  const attributesQuery = useQuery({
    queryKey: queryKeys.attributes(eventId),
    queryFn: () => listAttributes(api, eventId),
    enabled: !!eventId,
  });
  const attributeDefinitions = (attributesQuery.data ?? []).filter(
    (attribute): attribute is AttributeDefinitionWithId =>
      attribute.id !== null,
  );

  const [activeStep, setActiveStep] = useState(0);
  const [rows, setRows] = useState<ParticipantInput[]>([
    { key: 0, title: "Mr.", name: "", email: "", rawPhone: "", attributes: {} },
  ]);
  const [rowErrors, setRowErrors] = useState<
    Record<number, Record<string, string>>
  >({});
  const [conflictDetail, setConflictDetail] = useState<string | null>(null);
  const [strategy, setStrategy] = useState("smartMerge");
  const [nameMatchMode, setNameMatchMode] = useState("exact");
  const [activateNew, setActivateNew] = useState(true);

  const mutation = useMutation({
    mutationFn: async (
      payload: Array<{
        title: string | null;
        name: string;
        email: string | null;
        rawPhone: string | null;
        attributes: { id: string; value: string }[];
      }>,
    ) => {
      await api.post(`/api/events/${eventId}/participants`, {
        strategy,
        nameMatchMode,
        activateNew,
        data: payload,
      });
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["participants", eventId] });
      navigate({ to: "/admin/events/$eventId", params: { eventId } });
    },
    onError: (err: unknown) => {
      if (err instanceof ApiError && err.status === 409) {
        setConflictDetail(typeof err.detail === "string" ? err.detail : null);
      } else {
        const message =
          err instanceof Error ? err.message : "Could not add the people.";
        enqueueSnackbar(message, { variant: "error" });
      }
    },
  });

  const updateRow = (
    key: number,
    field: "title" | "name" | "email" | "rawPhone",
    value: string,
  ) => {
    setRows((prev) =>
      prev.map((r) => (r.key === key ? { ...r, [field]: value } : r)),
    );
  };

  const updateRowAttribute = (
    key: number,
    attributeId: string,
    value: string,
  ) => {
    setRows((prev) =>
      prev.map((r) =>
        r.key === key
          ? { ...r, attributes: { ...r.attributes, [attributeId]: value } }
          : r,
      ),
    );
  };

  const clearRowError = (key: number, field: string) => {
    setRowErrors((prev) => {
      if (!prev[key]) return prev;
      const rowErr = { ...prev[key] };
      delete rowErr[field];
      if (Object.keys(rowErr).length === 0) {
        const next = { ...prev };
        delete next[key];
        return next;
      }
      return { ...prev, [key]: rowErr };
    });
  };

  const deleteRow = (key: number) => {
    setRows((prev) => {
      const next = prev.filter((r) => r.key !== key);
      return next.length === 0 ? [newRow()] : next;
    });
  };

  const addRow = () => {
    setRows((prev) => [...prev, newRow()]);
  };

  const validateRows = (): boolean => {
    const newErrors: Record<number, Record<string, string>> = {};
    let hasErrors = false;
    for (const row of rows) {
      const rowErr: Record<string, string> = {};
      if (!row.name.trim()) {
        rowErr.name = "Enter a name.";
        hasErrors = true;
      }
      if (Object.keys(rowErr).length > 0) newErrors[row.key] = rowErr;
    }
    setRowErrors(newErrors);
    return !hasErrors;
  };

  const handleSubmit = () => {
    if (!validateRows()) {
      setActiveStep(0);
      return;
    }
    const payload = rows.map(
      ({ title, name, email, rawPhone, attributes }) => ({
        title: title || null,
        name,
        email: email || null,
        rawPhone: rawPhone || null,
        attributes: attributeDefinitions.flatMap((attribute) => {
          const value = (attributes[attribute.id] ?? "").trim();
          return value ? [{ id: attribute.id, value }] : [];
        }),
      }),
    );
    mutation.mutate(payload);
  };

  const goBack = () =>
    navigate({ to: "/admin/events/$eventId", params: { eventId } });

  return (
    <Stack spacing={2}>
      {eventName ? (
        <PageHeader
          title="Add participants manually"
          subtitle={eventName}
          onBack={goBack}
        />
      ) : (
        <Stack direction="row" spacing={0} sx={{ alignItems: "center" }}>
          <IconButton
            size="large"
            aria-label="Go back"
            onClick={goBack}
            sx={{ flexShrink: 0 }}
          >
            <ArrowBackIcon fontSize="inherit" />
          </IconButton>
          <Stack spacing={0} sx={{ minWidth: 0 }}>
            <Typography variant="h6" component="h1" noWrap>
              Add participants manually
            </Typography>
            <Skeleton variant="text" width={140} />
          </Stack>
        </Stack>
      )}

      <ResponsiveStepper steps={STEPS} activeStep={activeStep} />

      {activeStep === 0 &&
        (attributesQuery.isError ? (
          <ErrorState
            error={attributesQuery.error}
            onRetry={() => attributesQuery.refetch()}
          />
        ) : !attributesQuery.data ? (
          <Stack spacing={2}>
            <Card variant="outlined" sx={{ p: 2 }}>
              <Stack spacing={2}>
                <Stack
                  direction="row"
                  sx={{
                    alignItems: "center",
                    justifyContent: "space-between",
                  }}
                >
                  <Skeleton variant="text" width={90} height={28} />
                  <Skeleton variant="circular" width={32} height={32} />
                </Stack>
                <Grid container spacing={2}>
                  <Grid size={{ xs: 12, sm: 2 }}>
                    <Skeleton variant="rounded" height={56} />
                  </Grid>
                  <Grid size={{ xs: 12, sm: 10 }}>
                    <Skeleton variant="rounded" height={56} />
                  </Grid>
                  <Grid size={{ xs: 12, sm: 6 }}>
                    <Skeleton variant="rounded" height={56} />
                  </Grid>
                  <Grid size={{ xs: 12, sm: 6 }}>
                    <Skeleton variant="rounded" height={56} />
                  </Grid>
                </Grid>
              </Stack>
            </Card>
            <Skeleton variant="rounded" width={140} height={37} />
            <Skeleton variant="rounded" width={84} height={37} />
          </Stack>
        ) : (
          <Stack spacing={2}>
            {rows.map((row, index) => (
              <Card key={row.key} variant="outlined" sx={{ p: 2 }}>
                <Stack spacing={2}>
                  <Stack
                    direction="row"
                    sx={{
                      alignItems: "center",
                      justifyContent: "space-between",
                    }}
                  >
                    <Typography variant="subtitle1" component="h2">
                      Person {index + 1}
                    </Typography>
                    <IconButton
                      aria-label={`Delete person ${index + 1}`}
                      onClick={() => deleteRow(row.key)}
                    >
                      <DeleteIcon />
                    </IconButton>
                  </Stack>
                  <Grid container spacing={2}>
                    <Grid size={{ xs: 12, sm: 2 }}>
                      <TextField
                        select
                        label="Title"
                        value={row.title}
                        onChange={(e) =>
                          updateRow(row.key, "title", e.target.value)
                        }
                        fullWidth
                      >
                        {TITLE_OPTIONS.map((t) => (
                          <MenuItem key={t} value={t}>
                            {t}
                          </MenuItem>
                        ))}
                      </TextField>
                    </Grid>
                    <Grid size={{ xs: 12, sm: 10 }}>
                      <TextField
                        label="Name"
                        value={row.name}
                        onChange={(e) => {
                          updateRow(row.key, "name", e.target.value);
                          clearRowError(row.key, "name");
                        }}
                        error={!!rowErrors[row.key]?.name}
                        helperText={rowErrors[row.key]?.name}
                        required
                        fullWidth
                      />
                    </Grid>
                    <Grid size={{ xs: 12, sm: 6 }}>
                      <TextField
                        label="Email"
                        value={row.email}
                        onChange={(e) => {
                          updateRow(row.key, "email", e.target.value);
                          clearRowError(row.key, "email");
                        }}
                        error={!!rowErrors[row.key]?.email}
                        fullWidth
                        type="email"
                      />
                    </Grid>
                    <Grid size={{ xs: 12, sm: 6 }}>
                      <TextField
                        label="Phone"
                        value={row.rawPhone}
                        onChange={(e) => {
                          updateRow(row.key, "rawPhone", e.target.value);
                          clearRowError(row.key, "phone");
                        }}
                        error={!!rowErrors[row.key]?.phone}
                        fullWidth
                        type="tel"
                      />
                    </Grid>
                    {attributeDefinitions.map((attribute) => (
                      <Grid key={attribute.id} size={{ xs: 12, sm: 6 }}>
                        <TextField
                          label={attribute.name}
                          value={row.attributes[attribute.id] ?? ""}
                          onChange={(e) =>
                            updateRowAttribute(
                              row.key,
                              attribute.id,
                              e.target.value,
                            )
                          }
                          fullWidth
                          slotProps={{ htmlInput: { maxLength: 200 } }}
                        />
                      </Grid>
                    ))}
                  </Grid>
                </Stack>
              </Card>
            ))}

            <Button
              startIcon={<AddIcon />}
              onClick={addRow}
              variant="outlined"
              sx={{ alignSelf: "flex-start" }}
            >
              Add person
            </Button>

            <Button
              variant="contained"
              sx={{ alignSelf: "flex-start" }}
              onClick={() => {
                if (validateRows()) {
                  setActiveStep(1);
                }
              }}
            >
              Next
            </Button>
          </Stack>
        ))}

      {activeStep === 1 && (
        <Stack spacing={3}>
          <DataHandlingStep
            strategy={strategy}
            onStrategyChange={setStrategy}
            nameMatchMode={nameMatchMode}
            onNameMatchModeChange={setNameMatchMode}
            activateNew={activateNew}
            onActivateNewChange={setActivateNew}
          />

          <Stack direction="row" spacing={2}>
            <Button variant="outlined" onClick={() => setActiveStep(0)}>
              Back
            </Button>
            <Button
              variant="contained"
              onClick={handleSubmit}
              loading={mutation.isPending}
            >
              Submit
            </Button>
          </Stack>
        </Stack>
      )}

      <ConflictDialog
        open={!!conflictDetail}
        title="Import in progress"
        detail={conflictDetail}
        onClose={() => setConflictDetail(null)}
      />
    </Stack>
  );
}
