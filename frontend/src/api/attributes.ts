import type { ApiClient } from "./client";

export interface AttributeDefinition {
  id: string | null;
  name: string;
  position: number;
  showOnTicket: boolean;
  showAtCheckin: boolean;
  askOnWalkIn: boolean;
}

export function listAttributes(
  api: ApiClient,
  eventId: string,
): Promise<AttributeDefinition[]> {
  return api.get(`/api/events/${eventId}/attributes`);
}

export function saveAttributes(
  api: ApiClient,
  eventId: string,
  attributes: AttributeDefinition[],
): Promise<AttributeDefinition[]> {
  return api.put(`/api/events/${eventId}/attributes`, { attributes });
}
