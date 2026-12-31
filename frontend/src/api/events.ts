import type { EventItem } from "@/domain/events";
import type { ApiClient } from "./client";

export const queryKeys = {
  events: ["events"] as const,
  event: (eventId: string) => ["event", eventId] as const,
  participants: (eventId: string) => ["participants", eventId] as const,
  sessions: (eventId: string) => ["sessions", eventId] as const,
  dataSources: (eventId: string) => ["dataSources", eventId] as const,
  attributes: (eventId: string) => ["attributes", eventId] as const,
};

export interface EventPayload {
  name: string;
  description: string;
  date: string;
}

export interface EventSession {
  id: string;
  name: string;
  date: string;
}

export interface EventSessionList {
  sessions: EventSession[];
  activeSessionId: string;
}

export interface EventSessionWrite {
  id: string | null;
  name: string;
  date: string;
}

export function listEvents(api: ApiClient): Promise<EventItem[]> {
  return api.get("/api/events");
}

export function createEvent(
  api: ApiClient,
  payload: EventPayload,
): Promise<EventItem> {
  return api.post("/api/events", payload);
}

export function getEvent(api: ApiClient, eventId: string): Promise<EventItem> {
  return api.get(`/api/events/${eventId}`);
}

export function updateEventMode(
  api: ApiClient,
  eventId: string,
  mode: string,
): Promise<EventItem> {
  return api.put(`/api/events/${eventId}/mode`, { mode });
}

export function deleteEvent(
  api: ApiClient,
  eventId: string,
): Promise<EventItem> {
  return api.del(`/api/events/${eventId}`);
}

export function getEventSessions(
  api: ApiClient,
  eventId: string,
): Promise<EventSessionList> {
  return api.get(`/api/events/${eventId}/sessions`);
}

export function saveEventSessions(
  api: ApiClient,
  eventId: string,
  sessions: EventSessionWrite[],
): Promise<EventSessionList> {
  return api.put(`/api/events/${eventId}/sessions`, { sessions });
}

export function setActiveEventSession(
  api: ApiClient,
  eventId: string,
  sessionId: string,
): Promise<EventSessionList> {
  return api.put(`/api/events/${eventId}/sessions/active`, { sessionId });
}

export function getCompanionToken(
  api: ApiClient,
  eventId: string,
): Promise<{ token: string }> {
  return api.get(`/api/admin/events/${eventId}/companion/token`);
}

export function rotateCompanionToken(
  api: ApiClient,
  eventId: string,
): Promise<{ token: string }> {
  return api.post(`/api/admin/events/${eventId}/companion/rotate`);
}
