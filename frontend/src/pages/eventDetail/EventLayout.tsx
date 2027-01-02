import { useMemo, useState } from "react";
import { useQueryClient } from "@tanstack/react-query";
import { Outlet, useParams } from "@tanstack/react-router";

import ImportResultDialog from "./components/ImportResultDialog";
import { useDocumentTitle } from "../../hooks/useDocumentTitle";
import { useEventDetail } from "./useEventDetail";
import { useEventStream } from "./useEventStream";
import { useRedirectIfEventMissing } from "../../hooks/useRedirectIfEventMissing";
import DataSourceSyncProvider from "../../providers/DataSourceSyncProvider";
import { EventLayoutContext } from "./useEventLayout";

/** Owns the event-scoped hooks shared by the detail view and its child pages. */
export default function EventLayout() {
  const { eventId } = useParams({ from: "/app-shell/admin/events/$eventId" });
  const queryClient = useQueryClient();
  const detail = useEventDetail(eventId);
  useDocumentTitle(detail.event?.name);
  useRedirectIfEventMissing(detail.eventError);
  const stream = useEventStream(eventId, queryClient);
  const contextValue = useMemo(() => ({ detail, stream }), [detail, stream]);
  const [lastResultId, setLastResultId] = useState<string | null>(null);
  const resultId = stream.resultDialog?.resultId ?? null;
  if (resultId && resultId !== lastResultId) setLastResultId(resultId);
  return (
    <EventLayoutContext.Provider value={contextValue}>
      <DataSourceSyncProvider value={stream.dataSourceSync}>
        <Outlet />
        <ImportResultDialog
          eventId={eventId}
          resultId={resultId ?? lastResultId}
          open={resultId != null}
          onClose={stream.dismissResultDialog}
        />
      </DataSourceSyncProvider>
    </EventLayoutContext.Provider>
  );
}
