import { createContext, useContext } from "react";

import type { useEventDetail } from "./useEventDetail";
import type { useEventStream } from "../../hooks/useEventStream";

export interface EventLayoutValue {
  detail: ReturnType<typeof useEventDetail>;
  stream: ReturnType<typeof useEventStream>;
}

export const EventLayoutContext = createContext<EventLayoutValue | undefined>(
  undefined,
);

export function useEventLayout(): EventLayoutValue {
  const value = useContext(EventLayoutContext);
  if (value === undefined) {
    throw new Error("useEventLayout must be used within an EventLayout");
  }
  return value;
}
