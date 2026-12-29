import type {
  DataSourceHeader,
  DataSourceResponse,
  SheetPreview,
} from "@/domain/dataSources";
import type { ApiClient } from "./client";

export interface DataSourcePayload {
  name: string;
  headers: DataSourceHeader[];
  sheetName: string;
  tracking: "row" | "match";
  strategy: string | null;
  nameMatchMode: string | null;
  activateNew: boolean;
  titleColumn: string | null;
  nameColumn: string;
  rawPhoneColumn: string | null;
  emailColumn: string | null;
  attributeColumns: { id: string; column: string }[];
  url?: string;
  clearRowLinks?: boolean;
}

export interface DataSourcePreviewResponse {
  sheets: Record<string, SheetPreview>;
}

export function listDataSources(
  api: ApiClient,
  eventId: string,
): Promise<DataSourceResponse[]> {
  return api.get(`/api/events/${eventId}/dataSources`);
}

export function getDataSource(
  api: ApiClient,
  eventId: string,
  sourceId: string,
): Promise<DataSourceResponse> {
  return api.get(`/api/events/${eventId}/dataSources/${sourceId}`);
}

export function previewDataSource(
  api: ApiClient,
  eventId: string,
  url: string,
  headers: DataSourceHeader[],
): Promise<DataSourcePreviewResponse> {
  return api.post(`/api/events/${eventId}/dataSourcePreview`, {
    url,
    headers,
  });
}

export function createDataSource(
  api: ApiClient,
  eventId: string,
  payload: DataSourcePayload,
): Promise<DataSourceResponse> {
  return api.post(`/api/events/${eventId}/dataSources`, payload);
}

export function updateDataSource(
  api: ApiClient,
  eventId: string,
  sourceId: string,
  payload: DataSourcePayload,
): Promise<DataSourceResponse> {
  return api.put(`/api/events/${eventId}/dataSources/${sourceId}`, payload);
}

export function deleteDataSource(
  api: ApiClient,
  eventId: string,
  sourceId: string,
): Promise<void> {
  return api.del(`/api/events/${eventId}/dataSources/${sourceId}`);
}

export function setDataSourceActivated(
  api: ApiClient,
  eventId: string,
  sourceId: string,
  activated: boolean,
): Promise<void> {
  return api.put(`/api/events/${eventId}/dataSources/${sourceId}/activated`, {
    activated,
  });
}

export function syncDataSource(
  api: ApiClient,
  eventId: string,
  sourceId: string,
): Promise<void> {
  return api.post(`/api/events/${eventId}/dataSources/${sourceId}/sync`);
}
