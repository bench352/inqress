import { useMemo, useState } from "react";
import {
  Box,
  Card,
  CardActionArea,
  CardContent,
  Fab,
  Grid,
  IconButton,
  InputAdornment,
  Skeleton,
  Stack,
  TextField,
  Typography,
} from "@mui/material";
import ClearIcon from "@mui/icons-material/Clear";
import EventIcon from "@mui/icons-material/Event";
import SearchIcon from "@mui/icons-material/Search";
import AddIcon from "@mui/icons-material/Add";
import { useNavigate } from "@tanstack/react-router";
import dayjs from "dayjs";
import { useEvents } from "./useEvents";
import AddEventDialog from "./components/AddEventDialog";
import EmptyState from "@/components/EmptyState";
import ErrorState from "@/components/ErrorState";
import SectionHeading from "@/components/SectionHeading";

import { useAppInfo } from "@/providers/useAppInfo.ts";
import { useDebounce } from "@/hooks/useDebounce";
import { useDocumentTitle } from "@/hooks/useDocumentTitle";

function formatSpan(dates: string[]): string {
  const days = [...new Set(dates)].sort();
  if (days.length === 0) return "";
  const first = dayjs(days[0]);
  const last = dayjs(days[days.length - 1]);
  if (first.isSame(last, "day")) return first.format("MMM D, YYYY");
  if (first.year() === last.year()) {
    return `${first.format("MMM D")} – ${last.format("MMM D, YYYY")}`;
  }
  return `${first.format("MMM D, YYYY")} – ${last.format("MMM D, YYYY")}`;
}

export default function EventsList() {
  useDocumentTitle("Events");
  const {
    events,
    isLoading,
    createEvent,
    isCreating,
    isError,
    error,
    refetch,
  } = useEvents();
  const { orgName } = useAppInfo();
  const [dialogOpen, setDialogOpen] = useState(false);
  const [searchQuery, setSearchQuery] = useState("");
  const debouncedSearchQuery = useDebounce(searchQuery, 200);
  const navigate = useNavigate();

  const filteredEvents = useMemo(
    () =>
      [...events]
        .filter(
          (e) =>
            e.name.toLowerCase().includes(debouncedSearchQuery.toLowerCase()) ||
            (e.description ?? "")
              .toLowerCase()
              .includes(debouncedSearchQuery.toLowerCase()),
        )
        .sort((a, b) => {
          const start = (sessions: { date: string }[]) =>
            sessions.map((session) => session.date).sort()[0] ?? "";
          return start(a.sessions).localeCompare(start(b.sessions));
        }),
    [events, debouncedSearchQuery],
  );

  const handleCreate = async (payload: {
    name: string;
    description: string;
    date: string;
  }) => {
    const created = await createEvent(payload);
    navigate({
      to: "/admin/events/$eventId",
      params: { eventId: created.id },
    });
  };

  return (
    <>
      <Stack spacing={2}>
        <Typography variant="h4" component="h1" sx={{ fontWeight: 900 }}>
          {orgName ? `Welcome, ${orgName}!` : "Welcome!"}
        </Typography>
        <Stack
          direction={{ xs: "column", sm: "row" }}
          spacing={2}
          sx={{
            justifyContent: "space-between",
            alignItems: { xs: "stretch", sm: "center" },
          }}
        >
          <SectionHeading icon={<EventIcon />}>Your events</SectionHeading>
          <TextField
            size="small"
            placeholder="Search events by name…"
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            sx={{ minWidth: { sm: 280 } }}
            slotProps={{
              htmlInput: { "aria-label": "Search events by name" },
              input: {
                startAdornment: (
                  <InputAdornment position="start">
                    <SearchIcon fontSize="small" />
                  </InputAdornment>
                ),
                endAdornment: searchQuery ? (
                  <InputAdornment position="end">
                    <IconButton
                      aria-label="Clear search"
                      onClick={() => setSearchQuery("")}
                      edge="end"
                    >
                      <ClearIcon fontSize="small" />
                    </IconButton>
                  </InputAdornment>
                ) : null,
              },
            }}
          />
        </Stack>

        {isError && (
          <ErrorState
            error={error ?? new Error("Cannot load events")}
            onRetry={() => void refetch()}
          />
        )}

        {isLoading && (
          <Grid
            container
            spacing={2}
            role="status"
            aria-label="Loading events"
            aria-busy="true"
          >
            {Array.from({ length: 4 }, (_, index) => (
              <Grid key={index} size={{ xs: 12, sm: 6 }}>
                <Card variant="outlined" sx={{ height: "100%" }}>
                  <CardContent>
                    <Skeleton
                      variant="text"
                      sx={{ fontSize: "1.25rem" }}
                      width="70%"
                    />
                    <Skeleton
                      variant="text"
                      sx={{ fontSize: "1rem", mb: 0.25 }}
                    />
                    <Skeleton
                      variant="text"
                      sx={{ fontSize: "1rem" }}
                      width="60%"
                    />
                  </CardContent>
                </Card>
              </Grid>
            ))}
          </Grid>
        )}

        {!isLoading && !isError && events.length === 0 && (
          <EmptyState icon={<EventIcon />}>
            No events yet. Create one to start issuing tickets.
          </EmptyState>
        )}

        {events.length > 0 && filteredEvents.length === 0 && (
          <Typography color="textSecondary">No matches found.</Typography>
        )}

        <Grid container spacing={2}>
          {filteredEvents.map((event) => (
            <Grid key={event.id} size={{ xs: 12, sm: 6 }}>
              <Card sx={{ height: "100%" }} variant="outlined">
                <CardActionArea
                  onClick={() =>
                    navigate({
                      to: "/admin/events/$eventId",
                      params: { eventId: event.id },
                    })
                  }
                  sx={{
                    height: "100%",
                    display: "flex",
                    flexDirection: "column",
                    alignItems: "stretch",
                    justifyContent: "flex-start",
                  }}
                >
                  <CardContent>
                    <Typography variant="h6" component="h2" noWrap>
                      {event.name}
                    </Typography>
                    <Typography
                      variant="body1"
                      sx={{
                        display: "-webkit-box",
                        WebkitLineClamp: 3,
                        WebkitBoxOrient: "vertical",
                        overflow: "hidden",
                        mb: 0.25,
                      }}
                    >
                      {event.description || "No description"}
                    </Typography>
                    <Typography variant="body1" color="textSecondary">
                      {formatSpan(
                        event.sessions.map((session) => session.date),
                      )}
                      {event.sessions.length > 1 && (
                        <>
                          {" "}
                          <Box component="span" sx={{ whiteSpace: "nowrap" }}>
                            ({event.sessions.length} sessions)
                          </Box>
                        </>
                      )}
                    </Typography>
                  </CardContent>
                </CardActionArea>
              </Card>
            </Grid>
          ))}
        </Grid>
      </Stack>
      <Fab
        color="secondary"
        variant="extended"
        aria-label="Add event"
        onClick={() => setDialogOpen(true)}
        sx={{ position: "fixed", bottom: 24, right: 24 }}
      >
        <AddIcon sx={{ mr: 1 }} />
        Add event
      </Fab>

      <AddEventDialog
        open={dialogOpen}
        onClose={() => setDialogOpen(false)}
        onSubmit={handleCreate}
        loading={isCreating}
      />
    </>
  );
}
