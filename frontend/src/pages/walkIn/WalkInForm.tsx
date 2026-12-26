import { type FormEvent, useEffect, useState } from "react";
import {
  Alert,
  Box,
  Button,
  CircularProgress,
  MenuItem,
  TextField,
  Typography,
} from "@mui/material";
import DoorSlidingOutlinedIcon from "@mui/icons-material/DoorSlidingOutlined";
import { useNavigate, useParams } from "@tanstack/react-router";
import { ApiError, useCompanionApi } from "@/api";
import { rememberWalkInCode, type WalkInCode } from "./storage";
import { WalkInHeader, WalkInPage, WalkInStepper } from "./WalkInShell";

const TITLE_OPTIONS = ["Mr.", "Mrs.", "Ms.", "Dr.", "Prof."];

interface WalkInFormData {
  eventName: string;
  open: boolean;
}

function errorText(err: unknown, fallback: string): string {
  if (err instanceof ApiError && typeof err.detail === "string")
    return err.detail;
  return fallback;
}

export default function WalkInForm() {
  const { eventId } = useParams({ strict: false }) as { eventId: string };
  const api = useCompanionApi();
  const navigate = useNavigate();
  const [form, setForm] = useState<WalkInFormData | null>(null);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);
  const [title, setTitle] = useState("");
  const [name, setName] = useState("");
  const [phone, setPhone] = useState("");
  const [email, setEmail] = useState("");
  const [submitted, setSubmitted] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let cancelled = false;
    api
      .get<WalkInFormData>(`/api/walkIn/${eventId}`)
      .then((data) => {
        if (!cancelled) setForm(data);
      })
      .catch((err: unknown) => {
        if (!cancelled) {
          setLoadError(
            errorText(err, "Could not load this form. Refresh to try again."),
          );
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
      const result = await api.post<WalkInCode>(`/api/walkIn/${eventId}`, {
        title: title.trim() || null,
        name: name.trim(),
        phone: phone.trim() || null,
        email: email.trim() || null,
      });
      rememberWalkInCode(eventId, result);
      await navigate({ to: "/walk-in/$eventId/code", params: { eventId } });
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

  if (loading) {
    return (
      <WalkInPage>
        <Box sx={{ display: "flex", justifyContent: "center", py: 4 }}>
          <CircularProgress aria-label="Loading the form" />
        </Box>
      </WalkInPage>
    );
  }

  if (loadError || !form) {
    return (
      <WalkInPage>
        <Alert severity="error">
          {loadError ?? "Could not load this form. Refresh to try again."}
        </Alert>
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
              sx={{ mb: 2 }}
            />
            <TextField
              label="Phone"
              value={phone}
              onChange={(e) => setPhone(e.target.value)}
              fullWidth
              type="tel"
              placeholder="+XX XXXXX"
              slotProps={{ inputLabel: { shrink: true } }}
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
              slotProps={{ inputLabel: { shrink: true } }}
              sx={{ mb: 2 }}
            />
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
        <Box sx={{ py: 1, textAlign: "center" }}>
          <DoorSlidingOutlinedIcon sx={{ fontSize: 80 }} />
          <Typography color="text.secondary" sx={{ mt: 2 }}>
            Just a moment. We'll open sign-ups right away!
          </Typography>
        </Box>
      )}
    </WalkInPage>
  );
}
