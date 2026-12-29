import { useMemo } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useSnackbar } from "notistack";
import { useApi } from "@/api";
import type { EventItem } from "@/domain/events";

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

  const attended = useMemo(
    () =>
      (participantsQuery.data ?? [])
        .filter((a) => a.checkedInAt != null)
        .sort((a, b) =>
          (b.checkedInAt ?? "").localeCompare(a.checkedInAt ?? ""),
        ),
    [participantsQuery.data],
  );

  const participants = participantsQuery.data ?? [];

  return {
    event: eventQuery.data,
    isEventLoading: eventQuery.isLoading,
    eventError: eventQuery.error,
    refetchEvent: eventQuery.refetch,
    participants,
    attended,
    isParticipantsLoading: participantsQuery.isLoading,
    updateEvent: updateEventMutation.mutate,
    isUpdating: updateEventMutation.isPending,
    updateMode: updateModeMutation.mutate,
    isUpdatingMode: updateModeMutation.isPending,
    deleteEvent: deleteEventMutation.mutate,
    isDeleting: deleteEventMutation.isPending,
  };
}
