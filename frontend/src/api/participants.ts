import type { ApiClient } from "./client";

export interface ManualCheckinResult {
  success: boolean;
  detail: { reason?: string } | Record<string, unknown>;
}

export function markTicketDelivered(
  api: ApiClient,
  eventId: string,
  participantId: string,
): Promise<void> {
  return api.post(
    `/api/events/${eventId}/participants/${participantId}/ticket/delivery`,
  );
}

export function unmarkTicketDelivered(
  api: ApiClient,
  eventId: string,
  participantId: string,
): Promise<void> {
  return api.del(
    `/api/events/${eventId}/participants/${participantId}/ticket/delivery`,
  );
}

export function undoAttendance(
  api: ApiClient,
  eventId: string,
  participantId: string,
  sessionId: string,
): Promise<void> {
  return api.del(
    `/api/events/${eventId}/participants/${participantId}/attendance?sessionId=${encodeURIComponent(sessionId)}`,
  );
}

export function manualCheckin(
  api: ApiClient,
  eventId: string,
  participantId: string,
  sessionId: string,
): Promise<ManualCheckinResult> {
  return api.post(`/api/events/${eventId}/checkin/manual`, {
    participantId,
    sessionId,
  });
}

export function assistedCheckin(
  api: ApiClient,
  eventId: string,
  participantId: string,
): Promise<void> {
  return api.post(`/api/events/${eventId}/checkin/assisted`, {
    participantId,
  });
}

export function deleteParticipant(
  api: ApiClient,
  eventId: string,
  participantId: string,
  walkIn: boolean,
): Promise<void> {
  return walkIn
    ? api.del(`/api/events/${eventId}/walkIn/${participantId}`)
    : api.del(`/api/events/${eventId}/participants`, [participantId]);
}

export function setParticipantActivated(
  api: ApiClient,
  eventId: string,
  participantId: string,
  activated: boolean,
): Promise<void> {
  return api.put(
    `/api/events/${eventId}/participants/${participantId}/activated`,
    { activated },
  );
}

export function setParticipantDetached(
  api: ApiClient,
  eventId: string,
  participantId: string,
  detached: boolean,
): Promise<void> {
  return api.put(
    `/api/events/${eventId}/participants/${participantId}/detached`,
    { detached },
  );
}
