import type { ApiClient } from "./client";

export interface KioskWalkInSettings {
  enabled: boolean;
  link: string;
  hasWaitingImage: boolean;
}

function imageForm(file: File): FormData {
  const formData = new FormData();
  formData.append("file", file);
  return formData;
}

export function getKioskAccentColor(
  api: ApiClient,
  eventId: string,
): Promise<{ colorCode: string }> {
  return api.get(`/api/events/${eventId}/accentColor`);
}

export function setKioskAccentColor(
  api: ApiClient,
  eventId: string,
  colorCode: string,
): Promise<void> {
  return api.put(`/api/events/${eventId}/accentColor`, { colorCode });
}

export function getKioskMessage(
  api: ApiClient,
  eventId: string,
): Promise<{ message: string }> {
  return api.get(`/api/admin/events/${eventId}/kiosk/message`);
}

export function setKioskMessage(
  api: ApiClient,
  eventId: string,
  message: string,
): Promise<void> {
  return api.put(`/api/admin/events/${eventId}/kiosk/message`, { message });
}

export function getBoothImage(api: ApiClient, eventId: string): Promise<Blob> {
  return api.getBlob(`/api/events/${eventId}/boothImage`);
}

export function uploadBoothImage(
  api: ApiClient,
  eventId: string,
  file: File,
): Promise<void> {
  return api.postFormData(`/api/events/${eventId}/boothImage`, imageForm(file));
}

export function deleteBoothImage(
  api: ApiClient,
  eventId: string,
): Promise<void> {
  return api.del(`/api/events/${eventId}/boothImage`);
}

export function getWalkInSettings(
  api: ApiClient,
  eventId: string,
): Promise<KioskWalkInSettings> {
  return api.get(`/api/events/${eventId}/walkIn`);
}

export function setWalkInEnabled(
  api: ApiClient,
  eventId: string,
  enabled: boolean,
): Promise<void> {
  return api.put(`/api/events/${eventId}/walkIn`, { enabled });
}

export function getWalkInImage(api: ApiClient, eventId: string): Promise<Blob> {
  return api.getBlob(`/api/events/${eventId}/walkIn/image`);
}

export function uploadWalkInImage(
  api: ApiClient,
  eventId: string,
  file: File,
): Promise<void> {
  return api.postFormData(
    `/api/events/${eventId}/walkIn/image`,
    imageForm(file),
  );
}

export function deleteWalkInImage(
  api: ApiClient,
  eventId: string,
): Promise<void> {
  return api.del(`/api/events/${eventId}/walkIn/image`);
}
