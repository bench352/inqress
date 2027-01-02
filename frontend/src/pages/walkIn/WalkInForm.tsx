import { type FormEvent, useEffect, useState } from "react";
import {
  Alert,
  Box,
  Button,
  MenuItem,
  Skeleton,
  Stack,
  TextField,
} from "@mui/material";
import { useParams } from "@tanstack/react-router";
import { ApiError, useCompanionApi } from "@/api";
import ErrorState from "@/components/ErrorState";
import { useDocumentTitle } from "@/hooks/useDocumentTitle";
import WalkInCode from "./WalkInCode";
import {
  readWalkInCode,
  rememberWalkInCode,
  type WalkInCode as WalkInCodeData,
} from "./storage";
import { WalkInHeader, WalkInPage, WalkInStepper } from "./WalkInShell";

const TITLE_OPTIONS = ["Mr.", "Mrs.", "Ms.", "Dr.", "Prof."];

interface WalkInFormData {
  eventName: string;
  open: boolean;
  attributes: { id: string; name: string }[];
}

function errorText(err: unknown, fallback: string): string {
  if (err instanceof ApiError && typeof err.detail === "string")
    return err.detail;
  return fallback;
}

function WalkInFormSkeleton() {
  return (
    <WalkInPage>
      <Stack
        spacing={0}
        role="status"
        aria-label="Loading the form"
        aria-busy="true"
      >
        <Skeleton
          variant="text"
          sx={{ fontSize: "1.5rem", mx: "auto", width: "60%" }}
        />
        <Skeleton
          variant="text"
          sx={{ fontSize: "0.875rem", mx: "auto", width: "50%" }}
        />
        <Skeleton
          variant="text"
          sx={{ fontSize: "0.875rem", mx: "auto", width: "40%", mb: 2 }}
        />
        <Skeleton
          variant="text"
          sx={{ fontSize: "1rem", width: "60%", mb: 1 }}
        />
        {[0, 1, 2, 3].map((field) => (
          <Skeleton key={field} variant="rounded" height={56} sx={{ mb: 2 }} />
        ))}
        <Skeleton variant="rounded" height={44} />
      </Stack>
    </WalkInPage>
  );
}

export default function WalkInForm() {
  const { eventId } = useParams({ strict: false }) as { eventId: string };
  const api = useCompanionApi();
  const [form, setForm] = useState<WalkInFormData | null>(null);
  const [loadError, setLoadError] = useState<{
    error: unknown;
    message: string;
  } | null>(null);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [saved, setSaved] = useState<WalkInCodeData | null>(() =>
    readWalkInCode(eventId),
  );
  const [title, setTitle] = useState("");
  const [name, setName] = useState("");
  const [phone, setPhone] = useState("");
  const [email, setEmail] = useState("");
  const [attributeValues, setAttributeValues] = useState<
    Record<string, string>
  >({});
  const [submitted, setSubmitted] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  useDocumentTitle(form?.eventName ?? "Walk-in");

  useEffect(() => {
    let cancelled = false;
    api
      .get<WalkInFormData>(`/api/walkIn/${eventId}`)
      .then((data) => {
        if (!cancelled) setForm(data);
      })
      .catch((err: unknown) => {
        if (!cancelled) {
          setLoadError({
            error: err,
            message: errorText(
              err,
              "Could not load this form. Refresh to try again.",
            ),
          });
        }
      })
      .finally(() => {
        if (!cancelled) setLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, [api, eventId]);

  const nameMissing = submitted && !name.trim();
  const emailMissing = submitted && !email.trim();

  const handleSubmit = async (e: FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    setSubmitted(true);
    setError(null);
    if (submitting || !name.trim() || !email.trim()) return;
    setSubmitting(true);
    try {
      const result = await api.post<WalkInCodeData>(`/api/walkIn/${eventId}`, {
        title: title.trim() || null,
        name: name.trim(),
        phone: phone.trim() || null,
        email: email.trim() || null,
        attributes: (form?.attributes ?? []).flatMap((attribute) => {
          const value = (attributeValues[attribute.id] ?? "").trim();
          return value ? [{ id: attribute.id, value }] : [];
        }),
      });
      rememberWalkInCode(eventId, result);
      setSaved(result);
    } catch (err: unknown) {
      if (err instanceof ApiError && err.status === 403) {
        setForm((current) => (current ? { ...current, open: false } : current));
        return;
      }
      setError(errorText(err, "Could not get a code. Try again."));
    } finally {
      setSubmitting(false);
    }
  };

  const refreshForm = async () => {
    if (refreshing) return;
    setRefreshing(true);
    setLoadError(null);
    try {
      setForm(await api.get<WalkInFormData>(`/api/walkIn/${eventId}`));
    } catch (err: unknown) {
      setLoadError({
        error: err,
        message: errorText(
          err,
          "Could not load this form. Refresh to try again.",
        ),
      });
    } finally {
      setRefreshing(false);
    }
  };

  const loadErrorValue =
    loadError?.error instanceof Error
      ? loadError.error
      : new Error(
          loadError?.message ??
            "Could not load this form. Refresh to try again.",
        );

  if (saved) {
    return <WalkInCode saved={saved} />;
  }

  if (loading) {
    return <WalkInFormSkeleton />;
  }

  if (loadError || !form) {
    return (
      <WalkInPage>
        <ErrorState error={loadErrorValue} onRetry={() => void refreshForm()} />
      </WalkInPage>
    );
  }

  return (
    <WalkInPage>
      <WalkInHeader eventName={form.eventName} />
      {form.open ? (
        <WalkInStepper activeStep={0}>
          <Box component="form" onSubmit={handleSubmit} noValidate>
            <TextField
              select
              label="Title"
              value={title}
              onChange={(e) => setTitle(e.target.value)}
              fullWidth
              sx={{ mb: 2 }}
            >
              <MenuItem value="">
                <em>(Not specified)</em>
              </MenuItem>
              {TITLE_OPTIONS.map((option) => (
                <MenuItem key={option} value={option}>
                  {option}
                </MenuItem>
              ))}
            </TextField>
            <TextField
              label="Name"
              value={name}
              onChange={(e) => setName(e.target.value)}
              fullWidth
              required
              autoFocus
              error={nameMissing}
              helperText={nameMissing ? "Enter a name." : undefined}
              slotProps={{ htmlInput: { maxLength: 200 } }}
              sx={{ mb: 2 }}
            />
            <TextField
              label="Phone"
              value={phone}
              onChange={(e) => setPhone(e.target.value)}
              fullWidth
              type="tel"
              placeholder="+XX XXXXX"
              slotProps={{
                inputLabel: { shrink: true },
                htmlInput: { maxLength: 32 },
              }}
              sx={{ mb: 2 }}
            />
            <TextField
              label="Email"
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              fullWidth
              type="email"
              placeholder="chriswong@example.com"
              required
              error={emailMissing}
              helperText={emailMissing ? "Enter an email." : undefined}
              slotProps={{
                inputLabel: { shrink: true },
                htmlInput: { maxLength: 320 },
              }}
              sx={{ mb: 2 }}
            />
            {form.attributes.map((attribute) => (
              <TextField
                key={attribute.id}
                label={attribute.name}
                value={attributeValues[attribute.id] ?? ""}
                onChange={(e) =>
                  setAttributeValues((current) => ({
                    ...current,
                    [attribute.id]: e.target.value,
                  }))
                }
                fullWidth
                slotProps={{
                  inputLabel: { shrink: true },
                  htmlInput: { maxLength: 200 },
                }}
                sx={{ mb: 2 }}
              />
            ))}
            {error && (
              <Alert severity="error" sx={{ mb: 2 }}>
                {error}
              </Alert>
            )}
            <Button
              type="submit"
              variant="contained"
              size="large"
              fullWidth
              loading={submitting}
              sx={{ minHeight: 44 }}
            >
              Submit
            </Button>
          </Box>
        </WalkInStepper>
      ) : (
        <ErrorState
          error={new Error("Sign-up is currently closed.")}
          onRetry={() => void refreshForm()}
        />
      )}
    </WalkInPage>
  );
}
