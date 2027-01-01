export interface EventItem {
  id: string;
  name: string;
  description: string;
  mode: string;
  hasBoothImage: boolean;
  sessions: { id: string; name: string; date: string }[];
}
