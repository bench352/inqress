import { useQueryClient } from "@tanstack/react-query";
import { Outlet, useParams } from "@tanstack/react-router";

import ImportResultDialog from "./components/ImportResultDialog";
import { useEventDetail } from "./useEventDetail";
import { useEventStream } from "../../hooks/useEventStream";
import { useRedirectIfEventMissing } from "../../hooks/useRedirectIfEventMissing";
import DataSourceSyncProvider from "../../providers/DataSourceSyncProvider";
import { EventLayoutContext } from "./useEventLayout";

/** Owns the event-scoped hooks shared by the detail view and its child pages. */
export default function EventLayout() {
  const { eventId } = useParams({ from: "/app-shell/admin/events/$eventId" });
  const queryClient = useQueryClient();
  const detail = useEventDetail(eventId);
  useRedirectIfEventMissing(detail.eventError);
  const stream = useEventStream(eventId, queryClient);
  return (
    <EventLayoutContext.Provider value={{ detail, stream }}>
      <DataSourceSyncProvider value={stream.dataSourceSync}>
        <Outlet />
        {stream.resultDialog && (
          <ImportResultDialog
            eventId={eventId}
            resultId={stream.resultDialog.resultId}
            onClose={stream.dismissResultDialog}
          />
        )}
      </DataSourceSyncProvider>
    </EventLayoutContext.Provider>
  );
}
