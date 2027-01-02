import {
  createRootRoute,
  createRoute,
  createRouter,
  lazyRouteComponent,
} from "@tanstack/react-router";
import { ContentPending, RoutePending } from "./components/boot";
import FullPage from "./layouts/FullPage";
import { validateEventSearch } from "./pages/eventDetail/types";

// Every page is its own chunk: a kiosk or scanner URL must not download the
// admin app, and admin pages must not download each other.
const AppShell = lazyRouteComponent(() => import("./layouts/AppShell"));
const Login = lazyRouteComponent(() => import("./pages/login/Login"));
const EventsList = lazyRouteComponent(
  () => import("./pages/eventsList/EventsList"),
);
const EventLayout = lazyRouteComponent(
  () => import("./pages/eventDetail/EventLayout"),
);
const EventDetail = lazyRouteComponent(
  () => import("./pages/eventDetail/EventDetail"),
);
const EventSettings = lazyRouteComponent(
  () => import("./pages/eventDetail/EventSettings"),
);
const TicketDelivery = lazyRouteComponent(
  () => import("./pages/eventDetail/TicketDelivery"),
);
const CompanionDevices = lazyRouteComponent(
  () => import("./pages/companion/CompanionDevices"),
);
const CompanionJoin = lazyRouteComponent(
  () => import("./pages/companion/CompanionJoin"),
);
const CompanionKiosk = lazyRouteComponent(
  () => import("./pages/companion/CompanionKiosk"),
);
const CompanionScanner = lazyRouteComponent(
  () => import("./pages/companion/CompanionScanner"),
);
const Settings = lazyRouteComponent(() => import("./pages/settings/Settings"));
const AddParticipantsManually = lazyRouteComponent(
  () => import("./pages/addParticipantsManually/AddParticipantsManually"),
);
const AddParticipantsBySpreadsheet = lazyRouteComponent(
  () =>
    import("./pages/addParticipantsSpreadsheet/AddParticipantsBySpreadsheet"),
);
const BulkTicketDelivery = lazyRouteComponent(
  () => import("./pages/bulkTicketDelivery/BulkTicketDelivery"),
);
const CustomizeKiosk = lazyRouteComponent(
  () => import("./pages/customizeKiosk/CustomizeKiosk"),
);
const WalkInSettings = lazyRouteComponent(
  () => import("./pages/walkInSettings/WalkInSettings"),
);
const WalkInForm = lazyRouteComponent(
  () => import("./pages/walkIn/WalkInForm"),
);
const DataSources = lazyRouteComponent(
  () => import("./pages/dataSources/DataSources"),
);
const DataSourceEditor = lazyRouteComponent(
  () => import("./pages/dataSources/DataSourceEditor"),
);
const GuestAttributes = lazyRouteComponent(
  () => import("./pages/guestAttributes/GuestAttributes"),
);

const rootRoute = createRootRoute();

// The shell itself is not mounted yet, so its chunk wait holds the boot screen.
const fullPageLayout = createRoute({
  getParentRoute: () => rootRoute,
  id: "full-page",
  component: FullPage,
  pendingComponent: RoutePending,
});

const appShellLayout = createRoute({
  getParentRoute: () => rootRoute,
  id: "app-shell",
  component: AppShell,
  pendingComponent: RoutePending,
});

const loginRoute = createRoute({
  getParentRoute: () => fullPageLayout,
  path: "/",
  component: Login,
});

const loginAliasRoute = createRoute({
  getParentRoute: () => fullPageLayout,
  path: "/login",
  component: Login,
});

// Companion routes (full page, no admin shell)
const companionListRoute = createRoute({
  getParentRoute: () => fullPageLayout,
  path: "/companion",
  component: CompanionDevices,
});

const companionJoinRoute = createRoute({
  getParentRoute: () => fullPageLayout,
  path: "/companion/join",
  component: CompanionJoin,
});

const companionKioskRoute = createRoute({
  getParentRoute: () => fullPageLayout,
  path: "/companion/events/$eventId/kiosk",
  component: CompanionKiosk,
});

const companionScannerRoute = createRoute({
  getParentRoute: () => fullPageLayout,
  path: "/companion/events/$eventId/scanner",
  component: CompanionScanner,
});

const walkInFormRoute = createRoute({
  getParentRoute: () => fullPageLayout,
  path: "/walk-in/$eventId",
  component: WalkInForm,
});

// Admin shell now lives under /admin
// We keep the layout component but change the path prefix in child routes
const indexRoute = createRoute({
  getParentRoute: () => appShellLayout,
  path: "/admin",
  component: EventsList,
});

const eventsRoute = createRoute({
  getParentRoute: () => appShellLayout,
  path: "/admin/events",
  component: EventsList,
});

const eventLayoutRoute = createRoute({
  getParentRoute: () => appShellLayout,
  path: "/admin/events/$eventId",
  component: EventLayout,
  validateSearch: validateEventSearch,
});

const eventDetailRoute = createRoute({
  getParentRoute: () => eventLayoutRoute,
  path: "/",
  component: EventDetail,
});

const eventSettingsRoute = createRoute({
  getParentRoute: () => eventLayoutRoute,
  path: "/settings",
  component: EventSettings,
});

const ticketDeliveryRoute = createRoute({
  getParentRoute: () => eventLayoutRoute,
  path: "/ticketDelivery",
  component: TicketDelivery,
});

const addParticipantsManuallyRoute = createRoute({
  getParentRoute: () => eventLayoutRoute,
  path: "/addParticipantsManually",
  component: AddParticipantsManually,
});

const addParticipantsSpreadsheetRoute = createRoute({
  getParentRoute: () => eventLayoutRoute,
  path: "/addParticipantsBySpreadsheet",
  component: AddParticipantsBySpreadsheet,
});

const dataSourcesRoute = createRoute({
  getParentRoute: () => eventLayoutRoute,
  path: "/dataSources",
  component: DataSources,
  // Set by the sync error toast to open that source's error dialog directly.
  validateSearch: (
    search: Record<string, unknown>,
  ): { syncErrors?: string } => ({
    syncErrors:
      typeof search.syncErrors === "string" ? search.syncErrors : undefined,
  }),
});

const dataSourceNewRoute = createRoute({
  getParentRoute: () => eventLayoutRoute,
  path: "/dataSources/new",
  component: DataSourceEditor,
});

const dataSourceEditRoute = createRoute({
  getParentRoute: () => eventLayoutRoute,
  path: "/dataSources/$sourceId",
  component: DataSourceEditor,
});

const guestAttributesRoute = createRoute({
  getParentRoute: () => eventLayoutRoute,
  path: "/attributes",
  component: GuestAttributes,
});

const bulkTicketDeliveryRoute = createRoute({
  getParentRoute: () => appShellLayout,
  path: "/admin/events/$eventId/bulkTicketDelivery",
  component: BulkTicketDelivery,
  staticData: { fullWidth: true },
});

const customizeKioskRoute = createRoute({
  getParentRoute: () => appShellLayout,
  path: "/admin/events/$eventId/customizeKiosk",
  component: CustomizeKiosk,
});

const walkInRoute = createRoute({
  getParentRoute: () => appShellLayout,
  path: "/admin/events/$eventId/walkIn",
  component: WalkInSettings,
});

const settingsRoute = createRoute({
  getParentRoute: () => appShellLayout,
  path: "/admin/settings",
  component: Settings,
});

const routeTree = rootRoute.addChildren([
  fullPageLayout.addChildren([
    loginRoute,
    loginAliasRoute,
    companionListRoute,
    companionJoinRoute,
    companionKioskRoute,
    companionScannerRoute,
    walkInFormRoute,
  ]),
  appShellLayout.addChildren([
    indexRoute,
    eventsRoute,
    bulkTicketDeliveryRoute,
    customizeKioskRoute,
    walkInRoute,
    eventLayoutRoute.addChildren([
      eventDetailRoute,
      addParticipantsSpreadsheetRoute,
      addParticipantsManuallyRoute,
      dataSourcesRoute,
      dataSourceNewRoute,
      dataSourceEditRoute,
      guestAttributesRoute,
      eventSettingsRoute,
      ticketDeliveryRoute,
    ]),
    settingsRoute,
  ]),
]);

export const router = createRouter({
  routeTree,
  defaultPendingComponent: ContentPending,
  defaultPendingMs: 1000,
  defaultPendingMinMs: 500,
  defaultPreload: "intent",
});

declare module "@tanstack/react-router" {
  interface Register {
    router: typeof router;
  }

  interface StaticDataRouteOption {
    fullWidth?: boolean;
  }
}
