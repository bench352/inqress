import { useMemo } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useSnackbar } from "notistack";
import { getErrorMessage, useApi } from "@/api";
import {
  getEventSessions,
  queryKeys,
  saveEventSessions,
  setActiveEventSession,
  type EventSessionList,
  type EventSessionWrite,
} from "@/api/events";
import type { EventItem } from "@/domain/events";

export interface ParticipantSession {
  id: string;
  name: string;
  date: string;
  checkedInAt: string | null;
}

export interface ParticipantItem {
  id: string;
  eventId: string;
  title: string | null;
  name: string;
  email: string | null;
  rawPhone: string | null;
  countryCode: string | null;
  phone: string | null;
  isTicketDelivered: boolean;
  isTicketReady: boolean;
  sessions: ParticipantSession[];
  activated: boolean | null;
  walkInCode: string | null;
  walkInWaiting: boolean;
  detached: boolean | null;
  managedBy: {
    id: string;
    name: string;
    overwritesDetails: boolean;
  } | null;
  attributes: {
    id: string;
    name: string;
    value: string;
    locked: boolean;
    askOnWalkIn: boolean;
  }[];
}

export function findSessionCheckIn(
  participant: ParticipantItem,
  sessionId: string,
): string | null {
  return (
    participant.sessions.find((s) => s.id === sessionId)?.checkedInAt ?? null
  );
}

export function latestOtherSessionCheckIn(
  participant: ParticipantItem,
  activeSessionId: string,
): ParticipantSession | null {
  let latest: ParticipantSession | null = null;
  for (const session of participant.sessions) {
    if (session.id === activeSessionId || session.checkedInAt == null) continue;
    if (latest === null || session.checkedInAt > (latest.checkedInAt ?? "")) {
      latest = session;
    }
  }
  return latest;
}

export interface EventPutPayload {
  name: string;
  description: string;
  sessions: EventSessionWrite[];
}

export function useEventDetail(eventId: string) {
  const api = useApi();
  const queryClient = useQueryClient();
  const { enqueueSnackbar } = useSnackbar();
  const enabled = !!eventId;

  const eventQuery = useQuery<EventItem>({
    queryKey: ["event", eventId],
    queryFn: () => api.get(`/api/events/${eventId}`),
    enabled,
  });

  const participantsQuery = useQuery<ParticipantItem[]>({
    queryKey: ["participants", eventId],
    queryFn: () => api.get(`/api/events/${eventId}/participants`),
    enabled,
  });

  const sessionsQuery = useQuery<EventSessionList>({
    queryKey: queryKeys.sessions(eventId),
    queryFn: () => getEventSessions(api, eventId),
    enabled,
  });

  const saveEventMutation = useMutation({
    mutationFn: async (payload: EventPutPayload) => {
      const sessions = await saveEventSessions(api, eventId, payload.sessions);
      const event = await api.put<EventItem>(`/api/events/${eventId}`, {
        name: payload.name,
        description: payload.description,
      });
      return { event, sessions };
    },
    onSuccess: ({ event, sessions }) => {
      queryClient.setQueryData(queryKeys.event(eventId), event);
      queryClient.setQueryData(queryKeys.sessions(eventId), sessions);
      queryClient.invalidateQueries({
        queryKey: queryKeys.participants(eventId),
      });
      queryClient.invalidateQueries({ queryKey: queryKeys.events });
    },
    onError: (err) => {
      enqueueSnackbar(getErrorMessage(err), { variant: "error" });
    },
  });

  const updateModeMutation = useMutation({
    mutationFn: (mode: string) =>
      api.put<EventItem>(`/api/events/${eventId}/mode`, { mode }),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["event", eventId] });
      queryClient.invalidateQueries({ queryKey: ["participants", eventId] });
    },
  });

  const deleteEventMutation = useMutation({
    mutationFn: () => api.del<EventItem>(`/api/events/${eventId}`),
  });

  const setActiveSessionMutation = useMutation({
    mutationFn: (sessionId: string) =>
      setActiveEventSession(api, eventId, sessionId),
    onSuccess: (data) => {
      queryClient.setQueryData(queryKeys.sessions(eventId), data);
      queryClient.invalidateQueries({
        queryKey: queryKeys.participants(eventId),
      });
    },
    onError: () => {
      enqueueSnackbar("Could not switch the active session. Try again.", {
        variant: "error",
      });
    },
  });

  const activeSessionId = sessionsQuery.data?.activeSessionId ?? null;
  const sessions = useMemo(
    () => sessionsQuery.data?.sessions ?? [],
    [sessionsQuery.data],
  );
  const activeSession =
    sessions.find((session) => session.id === activeSessionId) ?? null;

  const attended = useMemo(() => {
    if (!activeSessionId) return [];
    const rows = (participantsQuery.data ?? []).flatMap((participant) => {
      const checkedInAt = findSessionCheckIn(participant, activeSessionId);
      return checkedInAt == null ? [] : [{ participant, checkedInAt }];
    });
    rows.sort((a, b) => b.checkedInAt.localeCompare(a.checkedInAt));
    return rows.map((row) => row.participant);
  }, [participantsQuery.data, activeSessionId]);

  const participants = useMemo(
    () => participantsQuery.data ?? [],
    [participantsQuery.data],
  );

  return useMemo(
    () => ({
      event: eventQuery.data,
      isEventLoading: eventQuery.isLoading,
      eventError: eventQuery.error,
      refetchEvent: eventQuery.refetch,
      participants,
      attended,
      isParticipantsLoading: participantsQuery.isLoading,
      participantsError: participantsQuery.error,
      refetchParticipants: participantsQuery.refetch,
      sessions,
      activeSession,
      isSessionsLoading: sessionsQuery.isLoading,
      sessionsError: sessionsQuery.error,
      refetchSessions: sessionsQuery.refetch,
      setActiveSession: setActiveSessionMutation.mutate,
      saveEvent: saveEventMutation.mutateAsync,
      isSavingEvent: saveEventMutation.isPending,
      updateMode: updateModeMutation.mutate,
      isUpdatingMode: updateModeMutation.isPending,
      deleteEvent: deleteEventMutation.mutate,
      isDeleting: deleteEventMutation.isPending,
    }),
    [
      eventQuery.data,
      eventQuery.isLoading,
      eventQuery.error,
      eventQuery.refetch,
      participants,
      attended,
      participantsQuery.isLoading,
      participantsQuery.error,
      participantsQuery.refetch,
      sessions,
      activeSession,
      sessionsQuery.isLoading,
      sessionsQuery.error,
      sessionsQuery.refetch,
      setActiveSessionMutation.mutate,
      saveEventMutation.mutateAsync,
      saveEventMutation.isPending,
      updateModeMutation.mutate,
      updateModeMutation.isPending,
      deleteEventMutation.mutate,
      deleteEventMutation.isPending,
    ],
  );
}
