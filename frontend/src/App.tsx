import {
  CalendarDays,
  BookOpen,
  ChevronDown,
  Clapperboard,
  Globe2,
  ListMusic,
  LogOut,
  Maximize2,
  Minimize2,
  Music2,
  Radio,
  Settings,
  CircleAlert,
  UserRound,
  UploadCloud,
  UsersRound,
} from "lucide-react";
import { lazy, Suspense, useCallback, useEffect, useMemo, useState } from "react";

import {
  AUTH_REQUIRED_EVENT,
  ApiError,
  buildAbsoluteApiUrl,
  getBootstrapStatus,
  getPlan,
  getPlans,
  getSessionUser,
  getSongs,
  getPendingRegistrations,
  getServingProfile,
  getVolunteerAdminRecords,
  logout,
  type PlanDetail,
  type PlanSummary,
  type SessionUser,
  type Song,
} from "./api";
import { isMediaOutputLocation, isNetworkDisplayLocation } from "./browserRouting";
import { useDurableChange, useDurableChangePolling } from "./changePolling";
import { AuthScreen } from "./components/AuthScreen";
import { Xr18MixerPanel } from "./components/Xr18MixerPanel";
import { BroadcastManager } from "./components/BroadcastManager";
import { PresentationOutput } from "./components/PresentationOutput";
import { PresentationView } from "./components/PresentationView";
import { PublicRecordingView } from "./components/PublicRecordingView";
import { ServiceBroadcastView } from "./components/ServiceBroadcastView";
import { SundaySchoolView } from "./components/SundaySchoolView";
import { SundaySchoolDisplay } from "./components/SundaySchoolDisplay";
import { DelegatedManagement } from "./components/DelegatedManagement";
import { UserManager } from "./components/UserManager";
import { MyProfile } from "./components/MyProfile";
import { WorshipBuilderView } from "./components/WorshipBuilderView";
import { featureModules, type FeatureModule, type ModuleId } from "./data/featureMap";
import { appAssetUrl } from "./paths";
import { isMobileOrTabletDevice, isTabletDevice } from "./presentationDevice";
import { ToastViewport } from "./toast";

const HarmonyPractice = lazy(() => import("./components/HarmonyPractice").then(module => ({ default: module.HarmonyPractice })));

const iconMap = {
  planning: CalendarDays,
  music: ListMusic,
  harmony: ListMusic,
  worship: Music2,
  sunday_school: BookOpen,
  broadcast: Radio,
  people: UsersRound,
  presentation: Clapperboard,
  imports: UploadCloud,
  admin: Settings,
  profile: UserRound,
} satisfies Record<ModuleId, typeof CalendarDays>;

interface ApiWorkspace {
  live: boolean;
  plans: PlanSummary[];
  selectedPlan: PlanDetail | null;
  songs: Song[];
}

interface HeaderStat {
  label: string;
  value: string;
}

function isTransientApiError(error: unknown) {
  return error instanceof ApiError && [408, 502, 503, 504].includes(error.status);
}

function App() {
  const initialParams = new URLSearchParams(window.location.search);
  const publicRecordingToken = initialParams.get("recording");
  const websiteEditorRequested = initialParams.get("websiteEditor") === "1";
  const adminUserRequested = initialParams.get("admin_user");
  const isPresentationOutput = initialParams.get("presentation") === "output";
  const isNetworkDisplay = isNetworkDisplayLocation(window.location);
  const isMediaOutput = isMediaOutputLocation(window.location);
  const isPersistentOutput = isNetworkDisplay || isMediaOutput;
  const isSundaySchoolDisplay = /\/media\/(sundayschool|sunday-school)$/.test(window.location.pathname.replace(/\/+$/, ""));
  const publicWebsiteUrl = import.meta.env.VITE_PUBLIC_WEBSITE_URL || "/";
  const [activeModuleId, setActiveModuleId] = useState<ModuleId>("presentation");
  const [mountedModuleIds, setMountedModuleIds] = useState<Set<ModuleId>>(() => new Set(["presentation"]));
  const [sessionUser, setSessionUser] = useState<SessionUser | null>(null);
  const [bootstrapAvailable, setBootstrapAvailable] = useState(false);
  const [authLoading, setAuthLoading] = useState(true);
  const [workspace, setWorkspace] = useState<ApiWorkspace>({
    live: false,
    plans: [],
    selectedPlan: null,
    songs: [],
  });
  const [requestedBroadcastWorkspace, setBroadcastWorkspace] = useState<"viewer" | "recordings" | "livestream" | "mixer">("viewer");
  const [appImmersive, setAppImmersive] = useState(false);
  const [websiteMenuOpen, setWebsiteMenuOpen] = useState(false);
  const [adminAttentionCount, setAdminAttentionCount] = useState(0);
  const [profileAttentionCount, setProfileAttentionCount] = useState(0);
  const [adminSection, setAdminSection] = useState<"users" | "templates" | "settings">("users");
  const mobileOrTabletDevice = useMemo(
    () =>
      isMobileOrTabletDevice() ||
      window.matchMedia("(max-width: 860px)").matches ||
      (navigator.maxTouchPoints > 1 && window.matchMedia("(pointer: coarse)").matches),
    [],
  );
  const tabletDevice = useMemo(() => isTabletDevice(), []);

  const permissions = useMemo(() => new Set(sessionUser?.permissions ?? []), [sessionUser]);
  const roleNames = useMemo(() => new Set(sessionUser?.roles ?? []), [sessionUser?.roles]);
  const isAdmin = roleNames.has("administrator");
  const isViewer = roleNames.has("viewer");
  const isMusician = roleNames.has("musician");
  const isWorshipLeader = roleNames.has("worship_leader");
  const isSundaySchoolTeacher = roleNames.has("sunday_school_teacher");
  const isSundaySchoolLeader = roleNames.has("sunday_school_leader");
  const isTeacher = roleNames.has("teacher");
  const isPresenter = roleNames.has("presenter");
  const canManageUsers = permissions.has("users:manage");
  const canApproveRegistrations = permissions.has("users:approve");
  const canManageServing = permissions.has("serving:manage");
  const canAccessManagement = canManageUsers || permissions.has("users:admin") || permissions.has("users:approve") || permissions.has("serving:manage");
  const isViewerOnly = isViewer && roleNames.size === 1 && !canAccessManagement;
  const canCreatePlans = permissions.has("plans:create");
  const canDeletePlans = permissions.has("plans:delete");
  const canEditPlans = canCreatePlans || permissions.has("plans:edit");
  const canReadSongs = permissions.has("songs:read");
  const canCreateSongs = permissions.has("songs:create");
  const canDeleteSongs = permissions.has("songs:delete");
  const canEditSongs = canCreateSongs || permissions.has("songs:edit");
  const canUsePresentation = permissions.has("presentation:use");
  const canUseBroadcast = permissions.has("broadcast:use");
  const canUseMixer = permissions.has("mixer:use");
  const canWatchBroadcast = isViewer || isAdmin || canUseBroadcast;
  const canAccessBroadcast = canWatchBroadcast || canUseMixer;
  const broadcastWorkspace = !canWatchBroadcast && canUseMixer ? "mixer" : requestedBroadcastWorkspace;
  const canCreateLibrary = permissions.has("library:create");
  const canEditWebsite = permissions.has("website:edit");
  const canUseServiceOperator = canUsePresentation && (isAdmin || isTeacher || isPresenter);
  const canUseWorshipTools = canReadSongs && (isAdmin || isMusician || isWorshipLeader);
  const canUseSundaySchool = isAdmin || isSundaySchoolTeacher || isSundaySchoolLeader;
  const canEditSlideNotes = isTeacher;
  const canAccessProfile = isViewer || isAdmin;

  const loadAuth = useCallback(async (silent = false) => {
    if (isNetworkDisplay) { setAuthLoading(false); return; }
    if (!silent) setAuthLoading(true);

    try {
      const user = await getSessionUser();
      setSessionUser(user);
      setBootstrapAvailable(false);
    } catch {
      setSessionUser(null);
      try {
        const bootstrap = await getBootstrapStatus();
        setBootstrapAvailable(bootstrap.available);
      } catch {
        setBootstrapAvailable(false);
      }
    } finally {
      if (!silent) setAuthLoading(false);
    }
  }, []);

  const loadWorkspace = useCallback(async () => {
    if (!sessionUser) {
      setWorkspace({ live: false, plans: [], selectedPlan: null, songs: [] });
      return;
    }

    try {
      const [plans, songs] = await Promise.all([getPlans(), getSongs()]);
      const selectedPlan = plans[0] ? await getPlan(plans[0].id) : null;
      setWorkspace({ live: true, plans, selectedPlan, songs });
    } catch (error) {
      setWorkspace((current) =>
        isTransientApiError(error) && current.live
          ? current
          : { live: false, plans: [], selectedPlan: null, songs: [] },
      );
    }
  }, [sessionUser]);

  useEffect(() => {
    void loadAuth();
  }, [loadAuth]);

  useEffect(() => {
    if (!authLoading && sessionUser && websiteEditorRequested) {
      window.location.replace(buildAbsoluteApiUrl("/api/v1/integrations/website-editor/start"));
    }
  }, [authLoading, sessionUser, websiteEditorRequested]);

  useEffect(() => {
    void loadWorkspace();
  }, [loadWorkspace]);

  useEffect(() => {
    function handleAuthRequired() {
      void loadAuth();
    }

    window.addEventListener(AUTH_REQUIRED_EVENT, handleAuthRequired);
    return () => window.removeEventListener(AUTH_REQUIRED_EVENT, handleAuthRequired);
  }, [loadAuth]);

  const modules = useMemo(
    () =>
      featureModules.map((module) => {
        if (module.id === "planning" && workspace.live) {
          return {
            ...module,
            metrics: [
              { label: "Plans", value: String(workspace.plans.length) },
              { label: "Current items", value: String(workspace.selectedPlan?.items.length ?? 0) },
              { label: "Source", value: "Live API" },
            ],
          };
        }

        return module;
      }).filter((module) => {
        if (module.id === "planning" || module.id === "people" || module.id === "imports") {
          return false;
        }
        if (module.id === "harmony") {
          return canReadSongs;
        }
        if (module.id === "worship") {
          return canUseWorshipTools;
        }
        if (module.id === "sunday_school") {
          return canUseSundaySchool;
        }
        if (module.id === "presentation") {
          return canUseServiceOperator;
        }
        if (module.id === "broadcast") {
          return canAccessBroadcast;
        }
        if (module.id === "admin") {
          return canAccessManagement;
        }
        if (module.id === "profile") {
          return canAccessProfile;
        }
        return true;
      }).sort((left, right) => Number(left.id === "profile") - Number(right.id === "profile")),
    [canAccessProfile, canAccessManagement, canUseServiceOperator, canUseSundaySchool, canUseWorshipTools, canAccessBroadcast, canReadSongs, workspace],
  );

  const activeModule = useMemo(
    () => modules.find((module) => module.id === activeModuleId) ?? modules[0],
    [activeModuleId, modules],
  );
  const headerStats = useMemo<HeaderStat[]>(() => {
    if (!activeModule) {
      return [];
    }

    if (activeModule.id === "presentation") {
      return [];
    }

    if (activeModule.id === "worship") {
      return [
        { label: "Services", value: String(workspace.plans.length) },
        { label: "Songs", value: String(workspace.songs.length) },
      ];
    }

    if (activeModule.id === "admin") {
      return [{ label: "Scope", value: "Users & access" }];
    }

    return [];
  }, [activeModule, workspace]);
  const compactWorkspace = true;

  useEffect(() => {
    if (!sessionUser) return;
    if (!modules.some((module) => module.id === activeModuleId) && modules[0]) {
      setActiveModuleId(modules[0].id);
    }
  }, [activeModuleId, modules, sessionUser]);

  useEffect(() => {
    if (!activeModule) return;
    setMountedModuleIds((current) => {
      if (current.has(activeModule.id)) return current;
      const next = new Set(current);
      next.add(activeModule.id);
      return next;
    });
  }, [activeModule]);

  const loadAdminAttention = useCallback(async () => {
    if (!canAccessManagement) { setAdminAttentionCount(0); return; }
    try {
      const [requests, users] = await Promise.all([canManageServing ? getVolunteerAdminRecords() : Promise.resolve([]), canApproveRegistrations ? getPendingRegistrations() : Promise.resolve([])]);
      setAdminAttentionCount(requests.filter((row) => row.preference.admin_attention_pending).length + users.filter((user) => user.registration_pending).length);
    } catch { setAdminAttentionCount(0); }
  }, [canAccessManagement, canManageServing, canApproveRegistrations]);

  useEffect(() => { void loadAdminAttention(); }, [loadAdminAttention]);

  const loadProfileAttention = useCallback(async () => {
    if (!sessionUser || !canAccessProfile) { setProfileAttentionCount(0); return; }
    try { setProfileAttentionCount((await getServingProfile()).preferences.filter((preference) => preference.initiated_by === "admin" && preference.status === "pending").length); } catch { setProfileAttentionCount(0); }
  }, [canAccessProfile, sessionUser]);

  useEffect(() => { void loadProfileAttention(); }, [loadProfileAttention]);

  useDurableChangePolling(Boolean(sessionUser));
  useDurableChange(() => {
    void loadAuth(true);
    void loadAdminAttention();
    void loadProfileAttention();
  }, Boolean(sessionUser), ["identity"]);

  useEffect(() => {
    if (sessionUser && isViewerOnly && canWatchBroadcast && modules.some((module) => module.id === "broadcast")) {
      setActiveModuleId("broadcast");
    }
  }, [canWatchBroadcast, isViewerOnly, modules, sessionUser]);

  useEffect(() => {
    if (!sessionUser || !canAccessManagement || !modules.some((module) => module.id === "admin")) {
      return;
    }

    const params = new URLSearchParams(window.location.search);
    if (params.has("googleDrive") || adminUserRequested) {
      setActiveModuleId("admin");
      setAdminSection("users");
    }
  }, [adminUserRequested, canAccessManagement, modules, sessionUser]);

  useEffect(() => {
    function updateFullscreenState() {
      const webkitDocument = document as Document & { webkitFullscreenElement?: Element | null };
      setAppImmersive(Boolean(document.fullscreenElement ?? webkitDocument.webkitFullscreenElement));
    }

    document.addEventListener("fullscreenchange", updateFullscreenState);
    document.addEventListener("webkitfullscreenchange", updateFullscreenState);
    return () => {
      document.removeEventListener("fullscreenchange", updateFullscreenState);
      document.removeEventListener("webkitfullscreenchange", updateFullscreenState);
    };
  }, []);

  if (publicRecordingToken) {
    return <PublicRecordingView token={publicRecordingToken} />;
  }

  if (isNetworkDisplay) return <PresentationOutput networkDisplay />;

  if (authLoading) {
    return <main className="auth-shell"><section className="auth-card"><p>Loading cspot-pro...</p></section></main>;
  }

  if (!sessionUser) {
    return (
      <AuthScreen
        bootstrapAvailable={bootstrapAvailable}
        onAuthenticated={setSessionUser}
        rememberByDefault={isPersistentOutput || isSundaySchoolDisplay}
      />
    );
  }

  if (isSundaySchoolDisplay) return <SundaySchoolDisplay />;

  if (isPresentationOutput || isPersistentOutput) {
    return <PresentationOutput mediaOutput={isMediaOutput} networkDisplay={isPersistentOutput} />;
  }

  async function signOut() {
    try {
      await logout();
    } finally {
      setSessionUser(null);
      setWorkspace({ live: false, plans: [], selectedPlan: null, songs: [] });
      void loadAuth();
    }
  }

  async function toggleAppImmersive() {
    const webkitDocument = document as Document & {
      webkitExitFullscreen?: () => Promise<void> | void;
      webkitFullscreenElement?: Element | null;
    };
    const root = document.documentElement as HTMLElement & {
      webkitRequestFullscreen?: () => Promise<void> | void;
    };
    const fullscreenElement = document.fullscreenElement ?? webkitDocument.webkitFullscreenElement;

    if (appImmersive || fullscreenElement) {
      setAppImmersive(false);
      try {
        if (document.exitFullscreen) {
          await document.exitFullscreen();
        } else if (fullscreenElement) {
          await webkitDocument.webkitExitFullscreen?.();
        }
      } catch {
        // The compact app layout can still be exited when the browser rejects fullscreen changes.
      }
      return;
    }

    // Always enter the compact app layout. Browsers with the Fullscreen API also
    // hide their own navigation chrome; iOS Safari keeps its chrome but yields the
    // application's primary navigation row.
    setAppImmersive(true);
    try {
      if (root.requestFullscreen) {
        await root.requestFullscreen({ navigationUI: "hide" });
      } else {
        await root.webkitRequestFullscreen?.();
      }
    } catch {
      // Unsupported/rejected native fullscreen is an expected iOS fallback.
    }
  }

  return (
    <main className={`shell ${mobileOrTabletDevice ? "is-mobile-device" : ""} ${tabletDevice ? "is-tablet-device" : ""} ${appImmersive ? "is-app-immersive" : ""}`}>
      <ToastViewport />
      <aside
        className="sidebar"
        aria-label="Primary"
        onMouseLeave={() => setWebsiteMenuOpen(false)}
      >
        <div className="brand">
          <img alt="" src={appAssetUrl("images/cspot.png")} />
          <span>cspot-pro</span>
        </div>

        <nav className="nav-list">
          {isViewer ? canEditWebsite ? (
            <details
              className="website-nav-menu"
              onToggle={(event) => setWebsiteMenuOpen(event.currentTarget.open)}
              open={websiteMenuOpen}
            >
              <summary className="nav-item" title="Website options">
                <Globe2 size={18} aria-hidden="true" />
                <span>Website</span>
                <ChevronDown className="website-nav-chevron" size={14} aria-hidden="true" />
              </summary>
              <div className="website-nav-options">
                <a href={publicWebsiteUrl}>
                  Visit website
                </a>
                <a
                  href={buildAbsoluteApiUrl("/api/v1/integrations/website-editor/start")}
                >
                  Edit website
                </a>
              </div>
            </details>
          ) : (
            <a className="nav-item" href={publicWebsiteUrl} title="Website">
              <Globe2 size={18} aria-hidden="true" />
              <span>Website</span>
            </a>
          ) : null}
          {modules.map((module) => {
            const Icon = iconMap[module.id];
            return (
              <button
                className={`nav-item ${module.id === activeModule.id ? "active" : ""} ${(module.id === "admin" && adminAttentionCount) || (module.id === "profile" && profileAttentionCount) ? "has-attention" : ""}`}
                key={module.id}
                onClick={() => setActiveModuleId(module.id)}
                title={module.kicker}
              >
                <Icon size={18} aria-hidden="true" />
                {module.id === "admin" && adminAttentionCount ? <span className="nav-attention-badge" aria-label={`${adminAttentionCount} admin items need attention`}><CircleAlert size={11} aria-hidden="true" /></span> : null}
                {module.id === "profile" && profileAttentionCount ? <span className="nav-attention-badge" aria-label={`${profileAttentionCount} serving invitations need a response`}><CircleAlert size={11} aria-hidden="true" /></span> : null}
                <span>{module.label}</span>
              </button>
            );
          })}
          <button className="nav-item" onClick={() => void signOut()} title="Sign out" type="button">
            <LogOut size={18} aria-hidden="true" />
            <span>{sessionUser.name} · Sign out</span>
          </button>
        </nav>
      </aside>

      <section className="workspace">
        <header className={`topbar topbar-${activeModule.id} ${compactWorkspace ? "topbar-compact" : ""}`}>
          <div className="title-lockup">
            <p className="eyebrow">{activeModule.kicker}</p>
            <h1>{activeModule.label}</h1>
          </div>
          <div className="topbar-context-slot" id="workspace-topbar-slot">
            {activeModule.id === "admin" && canManageUsers ? <div className="tab-row admin-topbar-tabs flat-admin-tabs" role="tablist" aria-label="Admin sections"><button className={adminSection === "users" ? "active" : ""} onClick={() => setAdminSection("users")} type="button">Manage users{adminAttentionCount ? <span>{adminAttentionCount}</span> : null}</button><button className={adminSection === "templates" ? "active" : ""} onClick={() => setAdminSection("templates")} type="button">Service templates</button><button className={adminSection === "settings" ? "active" : ""} onClick={() => setAdminSection("settings")} type="button">Settings</button></div> : null}
            {activeModule.id === "broadcast" && canAccessBroadcast ? (
              <div className="broadcast-mode-switch segmented-control" role="tablist" aria-label="Broadcast mode">
                {canWatchBroadcast ? <>
                  <button
                    aria-selected={broadcastWorkspace === "viewer"}
                    className={broadcastWorkspace === "viewer" ? "is-active" : ""}
                    onClick={() => setBroadcastWorkspace("viewer")}
                    role="tab"
                    type="button"
                  >
                    Viewer
                  </button>
                  <button
                    aria-selected={broadcastWorkspace === "recordings"}
                    className={broadcastWorkspace === "recordings" ? "is-active" : ""}
                    onClick={() => setBroadcastWorkspace("recordings")}
                    role="tab"
                    type="button"
                  >
                    Recordings
                  </button>
                </> : null}
                {canUseBroadcast ? <>
                  <button
                    aria-selected={broadcastWorkspace === "livestream"}
                    className={broadcastWorkspace === "livestream" ? "is-active" : ""}
                    onClick={() => setBroadcastWorkspace("livestream")}
                    role="tab"
                    type="button"
                  >
                    Livestream
                  </button>
                </> : null}
                {canUseMixer ? <>
                  <button
                    aria-selected={broadcastWorkspace === "mixer"}
                    className={broadcastWorkspace === "mixer" ? "is-active" : ""}
                    onClick={() => setBroadcastWorkspace("mixer")}
                    role="tab"
                    type="button"
                  >
                    Mixer
                  </button>
                </> : null}
              </div>
            ) : null}
          </div>
          <div className="topbar-actions">
            {headerStats.map((stat) => (
              <div className="topbar-stat" key={stat.label}>
                <span>{stat.label}</span>
                <strong>{stat.value}</strong>
              </div>
            ))}
          </div>
          <button
            aria-label={appImmersive ? "Exit fullscreen" : "Enter fullscreen"}
            aria-pressed={appImmersive}
            className="section-icon-button app-fullscreen-button"
            onClick={() => void toggleAppImmersive()}
            title={appImmersive ? "Exit fullscreen and show navigation" : "Fullscreen — hide navigation and maximise the workspace"}
            type="button"
          >
            {appImmersive ? <Minimize2 size={16} aria-hidden="true" /> : <Maximize2 size={16} aria-hidden="true" />}
            <span>{appImmersive ? "Exit fullscreen" : "Fullscreen"}</span>
          </button>
        </header>

        {mountedModuleIds.has("harmony") ? <div className="workspace-panel" hidden={activeModule.id !== "harmony"}><Suspense fallback={<p>Loading harmony practice…</p>}><HarmonyPractice active={activeModule.id === "harmony"} /></Suspense></div> : null}
        {mountedModuleIds.has("worship") ? <div className="workspace-panel" hidden={activeModule.id !== "worship"}>
          <WorshipBuilderView
            canUseMixer={canUseMixer}
            isAdmin={isAdmin}
            canShareMusicTiming={isAdmin || isWorshipLeader}
            active={activeModule.id === "worship"}
            canAccessAdminTools={canManageUsers}
            canArchiveSong={canDeleteSongs}
            canCreateSong={canCreateSongs}
            canDeletePlan={canDeletePlans}
            canEditSong={canEditSongs}
            canEditPlan={canEditPlans}
          />
        </div> : null}
        {mountedModuleIds.has("sunday_school") ? <div className="workspace-panel" hidden={activeModule.id !== "sunday_school"}>
          <SundaySchoolView active={activeModule.id === "sunday_school"} canEdit={canEditPlans || canCreatePlans} canPresent={permissions.has("sunday_school:present") || canEditPlans} />
        </div> : null}
        {mountedModuleIds.has("presentation") ? <div className="workspace-panel" hidden={activeModule.id !== "presentation"}>
          <PresentationView
            active={activeModule.id === "presentation"}
            canAttachDeck={canEditPlans && canCreateLibrary}
            canAccessAdminTools={canManageUsers}
            canCreatePlan={canCreatePlans}
            canDeletePlan={canDeletePlans}
            canEditPlan={canEditPlans}
            canAddItemsToRunningPlan={isPresenter}
            canManagePreServiceMedia={canUsePresentation || canManageUsers}
            canCreateSong={canCreateSongs}
            canEditSong={canEditSongs}
            canEditSlideNotes={canEditSlideNotes}
            canReseatMusicTiming={isAdmin || isWorshipLeader}
            canAdminStopMusicTiming={isAdmin}
            canContributeCamera={permissions.has("broadcast:contribute") || canUseBroadcast}
            teacherPreviewControls={isTeacher && !isAdmin && !isPresenter && !canUseBroadcast}
          />
        </div> : null}
        {activeModule.id === "broadcast" ? (
          broadcastWorkspace === "mixer" && canUseMixer && !canUseBroadcast ? (
            <section className="broadcast-mixer broadcast-tab-panel" aria-label="Hardware mixer" role="tabpanel"><Xr18MixerPanel /></section>
          ) : broadcastWorkspace !== "viewer" && ((broadcastWorkspace === "recordings" && canWatchBroadcast) || canUseBroadcast) ? (
            <BroadcastManager activeTab={broadcastWorkspace} canManage={canUseBroadcast} onSelectTab={setBroadcastWorkspace} />
          ) : canWatchBroadcast ? (
            <ServiceBroadcastView
              canControl={canUseBroadcast}
              onOpenSettings={() => {
                setBroadcastWorkspace("livestream");
              }}
            />
          ) : (
            <section className="empty-state" aria-label="Broadcast access restricted">
              <h2>Broadcast viewer access is restricted</h2>
              <p>This remote service view is temporarily limited to accounts with the viewer role.</p>
            </section>
          )
        ) : null}
        {mountedModuleIds.has("admin") ? <div className="workspace-panel" hidden={activeModule.id !== "admin"}>
          {canManageUsers ? <UserManager adminSection={adminSection} initialUserId={adminUserRequested} onAdminSectionChange={setAdminSection} onAttentionChanged={loadAdminAttention} /> : sessionUser ? <DelegatedManagement sessionUser={sessionUser} initialUserId={adminUserRequested} initialAreaKey={initialParams.get("admin_area")} /> : null}
        </div> : null}
        {mountedModuleIds.has("profile") ? <div className="workspace-panel" hidden={activeModule.id !== "profile"}>
          <MyProfile onProfileChanged={() => { void loadAuth(); void loadProfileAttention(); }} onServingChanged={() => { void loadProfileAttention(); }} />
        </div> : null}
      </section>
    </main>
  );
}

export default App;
