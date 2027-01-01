import { useMemo } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useSnackbar } from "notistack";
import { useApi } from "@/api";
import {
  getEventSessions,
  queryKeys,
  setActiveEventSession,
  type EventSessionList,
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
  checkedInAt: string | null;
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
  date: string;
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

  const updateEventMutation = useMutation({
    mutationFn: (payload: EventPutPayload) =>
      api.put<EventItem>(`/api/events/${eventId}`, payload),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["event", eventId] });
    },
    onError: () => {
      enqueueSnackbar("Could not save this event. Try again.", {
        variant: "error",
      });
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
      // Keep the cached top-level checkedInAt in step with the new active
      // session until the refetch lands; dialogs read that field.
      queryClient.setQueryData(
        queryKeys.participants(eventId),
        (old: ParticipantItem[] | undefined) =>
          old?.map((p) => ({
            ...p,
            checkedInAt: findSessionCheckIn(p, data.activeSessionId),
          })),
      );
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
  const sessions = sessionsQuery.data?.sessions ?? [];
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

  const participants = participantsQuery.data ?? [];

  return {
    event: eventQuery.data,
    isEventLoading: eventQuery.isLoading,
    eventError: eventQuery.error,
    refetchEvent: eventQuery.refetch,
    participants,
    attended,
    isParticipantsLoading: participantsQuery.isLoading,
    sessions,
    activeSession,
    isSessionsLoading: sessionsQuery.isLoading,
    sessionsError: sessionsQuery.error,
    refetchSessions: sessionsQuery.refetch,
    setActiveSession: setActiveSessionMutation.mutate,
    updateEvent: updateEventMutation.mutate,
    isUpdating: updateEventMutation.isPending,
    updateMode: updateModeMutation.mutate,
    isUpdatingMode: updateModeMutation.isPending,
    deleteEvent: deleteEventMutation.mutate,
    isDeleting: deleteEventMutation.isPending,
  };
}
