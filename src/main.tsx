import {
  lazy,
  memo,
  Suspense,
  useDeferredValue,
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
  type ReactNode,
} from "react";
import { createRoot, type Root } from "react-dom/client";
import {
  CalendarDays,
  Bell,
  BookOpenText,
  Check,
  ChevronLeft,
  ChevronRight,
  CircleAlert,
  Building2,
  Database,
  Download,
  Filter,
  List as ListIcon,
  LoaderCircle,
  MapPin,
  MoreHorizontal,
  Music,
  Link as LinkIcon,
  Search,
  SlidersHorizontal,
  Star,
  Ticket,
  History,
  UserRound,
  X,
} from "lucide-react";
import EventDetail from "./components/EventDetail";
import BrandLogo from "./components/BrandLogo";
import AccountControl from "./components/AccountControl";
import NotificationCenter from "./components/NotificationCenter";
import SavedFilterMenu from "./components/SavedFilterMenu";
import ReviewAccessGate from "./components/ReviewAccessGate";
import UpdateBanner from "./components/UpdateBanner";
import { AuthProvider, useAuth } from "./auth/AuthProvider";
import {
  loadChanges,
  loadEntities,
  loadEventDetail,
  loadEventIndex,
  loadEventRedirects,
  loadKnowledgeComposer,
  loadKnowledgeIndex,
  loadKnowledgeWork,
} from "./data";
import {
  buildFollowNotifications,
  buildSavedFilterNotifications,
  buildSavedFilterName,
  detectDataIssues,
  isFollowTargetActive,
  latestChangesByEvent,
  makeFollowTarget,
  mergeFollowNotificationHistory,
  recentChangeLabel,
  removeSavedFilter,
  saveFilter,
  sortConcerts,
  toggleFollow,
  type FollowTarget,
  type SavedFilter,
  type SavedFilterState,
  type SortMode,
} from "./discovery-features";
import {
  copyEventText,
  downloadEventsIcs,
  expandSearchQuery,
  matchesExpandedSearch,
  type PersonalEventStatus,
} from "./product-features";
import { usePersonalEvents } from "./use-personal-events";
import { useUserPreferences } from "./use-user-preferences";
import "./styles.css";
import "./browse.css";
import type {
  ConcertEvent,
  ConcertEventSummary,
  ConcertIndexDataset,
  ChangeDataset,
  EntityDataset,
  EntityRecord,
} from "./types";
import type { KnowledgeIndex, KnowledgeLibraryView, PublishedKnowledgeComposer, PublishedKnowledgeWork } from "./knowledge/types";
import { isKnowledgeCollectionKey, type KnowledgeCollectionKey } from "./knowledge/collections";
import {
  dateMatchesPreset,
  formatEventVenue,
  getInitialCalendarMonth,
  normalizeEnsembleName,
  normalizeVenueName,
} from "./utils";

const ComposerPage = lazy(() => import("./knowledge/components/ComposerPage"));
const KnowledgeLibraryPage = lazy(() => import("./knowledge/components/KnowledgeLibraryPage"));
const WorkPage = lazy(() => import("./knowledge/components/WorkPage"));
const PersonalWorkspace = lazy(() => import("./components/PersonalWorkspace"));
const ChangesWorkspace = lazy(() => import("./components/ChangesWorkspace"));
const ReviewWorkspace = lazy(() => import("./components/ReviewWorkspace"));
const SourcesWorkspace = lazy(() => import("./components/SourcesWorkspace"));
const UpdatesWorkspace = lazy(() => import("./components/UpdatesWorkspace"));
const CalendarView = lazy(() => import("./components/CalendarView"));

declare global {
  var __classicMusicRoot: Root | undefined;
}

type DatePreset = "all" | "week" | "weekend" | "month";
type ViewMode = "list" | "calendar";
type PersonalFilter = "all" | PersonalEventStatus;

const emptyDataset: ConcertIndexDataset = {
  schemaVersion: 2,
  generatedAt: null,
  city: "全国",
  events: [],
  sources: [],
  stats: { rawEvents: 0, normalizedEvents: 0, aiEnhancedEvents: 0, errors: [] },
};
const emptyEntities: EntityDataset = { generatedAt: "", entities: [] };
const genreOptions = ["全部类型", "交响", "室内乐", "钢琴", "独奏", "合唱", "歌剧"];
const pageSize = 50;
const coverSlides = [
  {
    src: `${import.meta.env.BASE_URL}images/concert-orchestra.webp`,
    smallSrc: `${import.meta.env.BASE_URL}images/concert-orchestra-small.webp`,
    position: "center 46%",
    label: "管弦乐现场",
  },
  {
    src: `${import.meta.env.BASE_URL}images/concert-violin.webp`,
    smallSrc: `${import.meta.env.BASE_URL}images/concert-violin-small.webp`,
    position: "center 58%",
    label: "弦乐现场",
  },
  {
    src: `${import.meta.env.BASE_URL}images/concert-piano-hall.webp`,
    smallSrc: `${import.meta.env.BASE_URL}images/concert-piano-hall-small.webp`,
    position: "center 55%",
    label: "音乐厅现场",
  },
] as const;

function App() {
  const auth = useAuth();
  const initialParams = useMemo(() => new URLSearchParams(window.location.search), []);
  const [dataset, setDataset] = useState(emptyDataset);
  const [entities, setEntities] = useState(emptyEntities);
  const [changes, setChanges] = useState<ChangeDataset | null>(null);
  const [loadState, setLoadState] = useState("正在加载演出");
  const [query, setQuery] = useState(initialParams.get("q") ?? "");
  const [datePreset, setDatePreset] = useState<DatePreset>((initialParams.get("date") as DatePreset) || "all");
  const [city, setCity] = useState(() => {
    const fromUrl = initialParams.get("city");
    if (fromUrl) return fromUrl;
    if (initialParams.has("event") || initialParams.has("source") || initialParams.has("venuePage") || initialParams.has("entity")) return "全部城市";
    try {
      return window.localStorage.getItem("classic-music.city") ?? "全部城市";
    } catch {
      return "全部城市";
    }
  });
  const chooseCity = (value: string) => {
    setCity(value);
    setVenue("全部场馆");
    setActiveVenue("");
    const localEvents = dataset.events.filter((event) => value === "全部城市" || event.city === value);
    if (!localEvents.some((event) => event.sourceIds?.includes(sourceId))) setSourceId("");
    if (!localEvents.some((event) => normalizeEnsembleLabel(event.ensemble) === ensemble)) setEnsemble("全部乐团");
    try {
      if (value === "全部城市") window.localStorage.removeItem("classic-music.city");
      else window.localStorage.setItem("classic-music.city", value);
    } catch {
      // The current selection still works when storage is disabled.
    }
  };
  const [sourceId, setSourceId] = useState(initialParams.get("source") ?? "");
  const [venue, setVenue] = useState(initialParams.get("venue") ?? "全部场馆");
  const [ensemble, setEnsemble] = useState(initialParams.get("ensemble") ?? "全部乐团");
  const [genre, setGenre] = useState(initialParams.get("genre") ?? "全部类型");
  const [hasProgram, setHasProgram] = useState(initialParams.get("program") === "1");
  const [personalFilter, setPersonalFilter] = useState<PersonalFilter>(
    initialParams.get("personal") === "interested" || initialParams.get("personal") === "attended"
      ? (initialParams.get("personal") as PersonalEventStatus)
      : "all",
  );
  const [sortMode, setSortMode] = useState<SortMode>((initialParams.get("sort") as SortMode) || "time");
  const [viewMode, setViewMode] = useState<ViewMode>(initialParams.get("view") === "calendar" ? "calendar" : "list");
  const [selectedId, setSelectedId] = useState(initialParams.get("event") ?? "");
  const [selectedDetail, setSelectedDetail] = useState<ConcertEvent | null>(null);
  const [detailLoading, setDetailLoading] = useState(false);
  const [detailError, setDetailError] = useState("");
  const [detailAttempt, setDetailAttempt] = useState(0);
  const [detailOpen, setDetailOpen] = useState(Boolean(initialParams.get("event")));
  const [filtersOpen, setFiltersOpen] = useState(false);
  const [visibleCount, setVisibleCount] = useState(pageSize);
  const [activeEntityId, setActiveEntityId] = useState(initialParams.get("entity") ?? "");
  const [activeVenue, setActiveVenue] = useState(initialParams.get("venuePage") ?? "");
  const [activeWorkId, setActiveWorkId] = useState(initialParams.get("work") ?? "");
  const [activeWork, setActiveWork] = useState<PublishedKnowledgeWork | null>(null);
  const [workLoading, setWorkLoading] = useState(Boolean(initialParams.get("work")));
  const [workError, setWorkError] = useState("");
  const [knowledgeLibraryOpen, setKnowledgeLibraryOpen] = useState(initialParams.get("knowledge") === "works");
  const [knowledgeLibraryView, setKnowledgeLibraryView] = useState<KnowledgeLibraryView>(() => {
    const value = initialParams.get("library");
    return value === "collections" || value === "composers" || value === "works" ? value : "explore";
  });
  const [knowledgeCollectionKey, setKnowledgeCollectionKey] = useState<KnowledgeCollectionKey | "">(() => {
    const value = initialParams.get("collection");
    return isKnowledgeCollectionKey(value) ? value : "";
  });
  const [knowledgeIndex, setKnowledgeIndex] = useState<KnowledgeIndex | null>(null);
  const [eventRedirects, setEventRedirects] = useState<Record<string, string>>({});
  const [activeComposerId, setActiveComposerId] = useState(initialParams.get("composer") ?? "");
  const [activeComposer, setActiveComposer] = useState<PublishedKnowledgeComposer | null>(null);
  const [composerLoading, setComposerLoading] = useState(Boolean(initialParams.get("composer")));
  const [composerError, setComposerError] = useState("");
  const [calendarMonth, setCalendarMonth] = useState(() => new Date());
  const [coverIndex, setCoverIndex] = useState(0);
  const personalEventStore = usePersonalEvents(auth.user?.id);
  const personalEvents = personalEventStore.events;
  const resolvedPersonalEvents = useMemo(() => {
    if (!Object.keys(eventRedirects).length) return personalEvents;
    const resolved = { ...personalEvents };
    for (const [oldId, newId] of Object.entries(eventRedirects)) {
      if (resolved[newId]) continue;
      const status = personalEvents[oldId];
      if (status) resolved[newId] = status;
    }
    return resolved;
  }, [personalEvents, eventRedirects]);
  const {
    follows,
    readNotificationIds,
    notificationHistory,
    dismissedNotificationIds,
    savedFilters,
    syncError: userPreferencesSyncError,
    updateFollows,
    updateSavedFilters,
    updateNotificationHistory,
    updateReadNotificationIds,
    updateDismissedNotificationIds,
  } = useUserPreferences(auth.user?.id);
  const [notificationOpen, setNotificationOpen] = useState(false);
  const [copyState, setCopyState] = useState("");
  const filterButtonRef = useRef<HTMLButtonElement | null>(null);
  const filterCloseRef = useRef<HTMLButtonElement | null>(null);
  const filterPanelRef = useRef<HTMLElement | null>(null);
  const detailPanelRef = useRef<HTMLElement | null>(null);
  const detailCloseRef = useRef<HTMLButtonElement | null>(null);
  const detailTriggerRef = useRef<HTMLElement | null>(null);
  const detailReturnWorkIdRef = useRef("");
  const workTriggerRef = useRef<HTMLElement | null>(null);
  const workReturnEventIdRef = useRef("");
  const workReturnLibraryRef = useRef<{ view: KnowledgeLibraryView; collectionKey: KnowledgeCollectionKey | "" } | null>(null);
  const restoreWorkTriggerRef = useRef(false);
  const filtersWereOpenRef = useRef(false);
  const filterIsModal = useMediaQuery("(max-width: 760px)");
  const detailIsModal = useMediaQuery("(max-width: 1200px)");
  const deferredQuery = useDeferredValue(query.trim().toLocaleLowerCase("zh-CN"));
  const filterModalActive = filtersOpen && filterIsModal;
  const detailModalActive = detailOpen && detailIsModal;

  useEffect(() => {
    const userId = auth.user?.id;
    setNotificationOpen(false);
    if (!auth.loading && !userId) setPersonalFilter("all");
  }, [auth.loading, auth.user?.id]);

  useEffect(() => {
    if (!filterModalActive) return;
    window.requestAnimationFrame(() => filterCloseRef.current?.focus());
  }, [filterModalActive]);

  useEffect(() => {
    if (filtersWereOpenRef.current && !filtersOpen) filterButtonRef.current?.focus();
    filtersWereOpenRef.current = filtersOpen;
  }, [filtersOpen]);

  useEffect(() => {
    if (detailModalActive) {
      window.requestAnimationFrame(() => detailCloseRef.current?.focus());
      return;
    }
    if (!detailOpen && !detailReturnWorkIdRef.current) detailTriggerRef.current?.focus();
  }, [detailModalActive, detailOpen]);

  useEffect(() => {
    if (activeWorkId || !restoreWorkTriggerRef.current) return;
    restoreWorkTriggerRef.current = false;
    window.requestAnimationFrame(() => {
      const workId = workTriggerRef.current?.dataset.knowledgeWorkId;
      const currentTrigger = workId
        ? document.querySelector<HTMLElement>(`[data-knowledge-work-id="${workId}"]`)
        : workTriggerRef.current;
      currentTrigger?.focus();
    });
  }, [activeWorkId]);

  useEffect(() => {
    const backgroundElements = document.querySelectorAll<HTMLElement>("[data-app-background]");
    const activeModal = filterModalActive ? filterPanelRef.current : detailModalActive ? detailPanelRef.current : null;
    const active = filterModalActive || detailModalActive;
    for (const element of backgroundElements) {
      const shouldHide = active && element !== activeModal && !activeModal?.contains(element);
      element.toggleAttribute("inert", shouldHide);
      if (shouldHide) element.setAttribute("aria-hidden", "true");
      else element.removeAttribute("aria-hidden");
    }
    return () => {
      for (const element of backgroundElements) {
        element.removeAttribute("inert");
        element.removeAttribute("aria-hidden");
      }
    };
  }, [detailModalActive, filterModalActive]);

  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key !== "Escape") return;
      if (filterModalActive) setFiltersOpen(false);
      else if (detailOpen && !document.querySelector(".modal-layer, .ocr-evidence-lightbox")) closeDetail();
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [detailOpen, filterModalActive]);

  useEffect(() => {
    let cancelled = false;
    loadEventIndex()
      .then((data) => {
        if (cancelled) return;
        setDataset(data);
        setCalendarMonth(getInitialCalendarMonth(data.events));
      })
      .catch((error) => {
        if (!cancelled) setLoadState("演出数据暂时无法载入");
      });
    loadEventRedirects().then((redirects) => {
      if (!cancelled && Object.keys(redirects).length) setEventRedirects(redirects);
    });

    return () => {
      cancelled = true;
    };
  }, []);

  const needsEntities = Boolean(activeEntityId || selectedId);
  useEffect(() => {
    if (needsEntities) loadEntities().then(setEntities).catch(() => undefined);
  }, [needsEntities]);

  useEffect(() => {
    // Older index files do not contain the small change summaries.
    if (!dataset.generatedAt || (dataset.latestChanges && !auth.user)) return;
    const timer = window.setTimeout(() => loadChanges().then(setChanges).catch(() => undefined), 350);
    return () => window.clearTimeout(timer);
  }, [auth.user, dataset.generatedAt, dataset.latestChanges]);

  useEffect(() => {
    const restoreFromUrl = () => {
      const params = new URLSearchParams(window.location.search);
      setQuery(params.get("q") ?? "");
      setDatePreset((params.get("date") as DatePreset) || "all");
      setCity(params.get("city") ?? "全部城市");
      setSourceId(params.get("source") ?? "");
      setVenue(params.get("venue") ?? "全部场馆");
      setEnsemble(params.get("ensemble") ?? "全部乐团");
      setGenre(params.get("genre") ?? "全部类型");
      setHasProgram(params.get("program") === "1");
      setPersonalFilter(
        params.get("personal") === "interested" || params.get("personal") === "attended"
          ? (params.get("personal") as PersonalEventStatus)
          : "all",
      );
      setSortMode((params.get("sort") as SortMode) || "time");
      setViewMode(params.get("view") === "calendar" ? "calendar" : "list");
      const nextEventId = params.get("event") ?? "";
      const nextWorkId = params.get("work") ?? "";
      detailReturnWorkIdRef.current = "";
      workReturnEventIdRef.current = "";
      workReturnLibraryRef.current = null;
      restoreWorkTriggerRef.current = false;
      setSelectedId(nextEventId);
      setActiveEntityId(params.get("entity") ?? "");
      setActiveVenue(params.get("venuePage") ?? "");
      setActiveWorkId(nextWorkId);
      setKnowledgeLibraryOpen(params.get("knowledge") === "works");
      const nextLibraryView = params.get("library");
      setKnowledgeLibraryView(nextLibraryView === "collections" || nextLibraryView === "composers" || nextLibraryView === "works" ? nextLibraryView : "explore");
      const nextCollection = params.get("collection");
      setKnowledgeCollectionKey(isKnowledgeCollectionKey(nextCollection) ? nextCollection : "");
      setActiveComposerId(params.get("composer") ?? "");
      setDetailOpen(Boolean(nextEventId));
    };
    window.addEventListener("popstate", restoreFromUrl);
    return () => window.removeEventListener("popstate", restoreFromUrl);
  }, []);

  const resolveEventId = (id: string) => eventRedirects[id] ?? id;

  const selectedSummary = useMemo(
    () => dataset.events.find((event) => event.id === resolveEventId(selectedId)) ?? null,
    [dataset.events, selectedId, eventRedirects],
  );

  useEffect(() => {
    setDetailError("");
    if (detailPanelRef.current) detailPanelRef.current.scrollTop = 0;
    if (!selectedSummary) {
      setSelectedDetail(null);
      setDetailLoading(false);
      return;
    }
    if (detailIsModal && !detailOpen) {
      setDetailLoading(false);
      return;
    }
    let cancelled = false;
    setDetailLoading(true);
    loadEventDetail(selectedSummary.id, selectedSummary.detailPath)
      .then((event) => {
        if (!cancelled) setSelectedDetail(event);
      })
      .catch(() => {
        if (!cancelled) {
          setSelectedDetail(null);
          setDetailError("演出详情暂时无法加载");
        }
      })
      .finally(() => {
        if (!cancelled) setDetailLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, [detailAttempt, detailIsModal, detailOpen, selectedSummary]);

  useEffect(() => {
    if (!activeWorkId) {
      setActiveWork(null);
      setWorkLoading(false);
      setWorkError("");
      return;
    }
    let cancelled = false;
    setWorkLoading(true);
    setWorkError("");
    loadKnowledgeWork(activeWorkId)
      .then((work) => {
        if (!cancelled) setActiveWork(work);
      })
      .catch(() => {
        if (cancelled) return;
        setActiveWork(null);
        setWorkError("作品资料暂时无法载入，请返回演出列表后重试。");
      })
      .finally(() => {
        if (!cancelled) setWorkLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, [activeWorkId]);

  useEffect(() => {
    if (!activeComposerId) {
      setActiveComposer(null);
      setComposerLoading(false);
      setComposerError("");
      return;
    }
    let cancelled = false;
    setComposerLoading(true);
    setComposerError("");
    loadKnowledgeComposer(activeComposerId)
      .then((composer) => {
        if (!cancelled) setActiveComposer(composer);
      })
      .catch(() => {
        if (cancelled) return;
        setActiveComposer(null);
        setComposerError("作曲家资料暂时无法载入，请返回作品库后重试。");
      })
      .finally(() => {
        if (!cancelled) setComposerLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, [activeComposerId]);

  useEffect(() => {
    const selectedHasKnowledge = selectedDetail?.program.some((item) => item.knowledgeWorkId) ?? false;
    if (knowledgeIndex || (!activeWorkId && !activeComposerId && !knowledgeLibraryOpen && !selectedHasKnowledge)) return;
    let cancelled = false;
    loadKnowledgeIndex()
      .then((index) => {
        if (!cancelled) setKnowledgeIndex(index);
      })
      .catch(() => undefined);
    return () => {
      cancelled = true;
    };
  }, [activeComposerId, activeWorkId, knowledgeIndex, knowledgeLibraryOpen, selectedDetail]);

  const [now, setNow] = useState(Date.now);
  useEffect(() => {
    const refresh = () => setNow(Date.now());
    const timer = window.setInterval(refresh, 60_000);
    window.addEventListener("focus", refresh);
    return () => {
      window.clearInterval(timer);
      window.removeEventListener("focus", refresh);
    };
  }, []);
  const upcoming = useMemo(
    () => dataset.events.filter((event) => Date.parse(event.startTime) >= now),
    [dataset.events, now],
  );
  const cityEvents = useMemo(
    () => city === "全部城市" ? upcoming : upcoming.filter((event) => event.city === city),
    [upcoming, city],
  );
  const localSources = useMemo(() => {
    const ids = new Set(cityEvents.flatMap((event) => event.sourceIds ?? []));
    return dataset.sources.filter((source) => ids.has(source.id) || source.id === sourceId)
      .sort((a, b) => a.name.localeCompare(b.name, "zh-CN"));
  }, [cityEvents, dataset.sources, sourceId]);
  const cities = useMemo(() => {
    const names = new Set(upcoming.map((event) => event.city));
    if (city !== "全部城市") names.add(city);
    return ["全部城市", ...[...names].sort((a, b) => a.localeCompare(b, "zh-CN"))];
  }, [upcoming, city]);
  const venues = useMemo(() => {
    const names = new Set(cityEvents.map((event) => normalizeVenueName(event.venue)));
    if (venue !== "全部场馆") names.add(venue);
    return ["全部场馆", ...[...names].sort((a, b) => a.localeCompare(b, "zh-CN"))];
  }, [cityEvents, venue]);
  const localEnsembles = useMemo(() => {
    const names = new Set(cityEvents.map((event) => normalizeEnsembleLabel(event.ensemble)).filter(Boolean) as string[]);
    if (ensemble !== "全部乐团") names.add(ensemble);
    return ["全部乐团", ...[...names].sort((a, b) => a.localeCompare(b, "zh-CN"))];
  }, [cityEvents, ensemble]);
  const ensembles = useMemo(
    () => [
      "全部乐团",
      ...Array.from(
        new Set(
          dataset.events
            .map((event) => normalizeEnsembleLabel(event.ensemble))
            .filter((value): value is string => Boolean(value)),
        ),
      ).sort(),
    ],
    [dataset.events],
  );
  const allEntities = useMemo(() => {
    const syntheticEnsembles: EntityRecord[] = ensembles.slice(1).map((name) => {
      const eventIds = dataset.events
        .filter((event) => normalizeEnsembleLabel(event.ensemble) === name)
        .map((event) => event.id);
      return {
        id: `ensemble:${name}`,
        type: "ensemble",
        name,
        aliases: [],
        eventIds,
        upcomingEventCount: eventIds.length,
      };
    });
    return [...entities.entities, ...syntheticEnsembles];
  }, [dataset.events, ensembles, entities.entities]);
  const activeEntity = useMemo(
    () => allEntities.find((entity) => entity.id === activeEntityId) ?? null,
    [activeEntityId, allEntities],
  );
  const activeEntityEvents = useMemo(
    () => activeEntity ? new Set(activeEntity.eventIds) : null,
    [activeEntity],
  );
  const expandedQueries = useMemo(() => expandSearchQuery(deferredQuery), [deferredQuery]);

  const filteredEvents = useMemo(() => {
    return cityEvents.filter((event) => {
      if (!dateMatchesPreset(event.startTime, datePreset)) return false;
      if (sourceId && !event.sourceIds?.includes(sourceId)) return false;
      if (venue !== "全部场馆" && normalizeVenueName(event.venue) !== venue) return false;
      if (ensemble !== "全部乐团" && normalizeEnsembleLabel(event.ensemble) !== ensemble) return false;
      if (genre !== "全部类型" && !event.genres.includes(genre)) return false;
      if (hasProgram && !event.hasProgram) return false;
      if (personalFilter !== "all" && resolvedPersonalEvents[event.id] !== personalFilter) return false;
      if (activeEntityEvents && !activeEntityEvents.has(event.id)) return false;
      if (activeVenue && normalizeVenueName(event.venue) !== activeVenue) return false;
      return !deferredQuery || matchesExpandedSearch(`${event.city} ${event.searchText}`, expandedQueries);
    });
  }, [
    activeEntityEvents,
    activeVenue,
    cityEvents,
    datePreset,
    deferredQuery,
    ensemble,
    genre,
    hasProgram,
    personalEvents,
    resolvedPersonalEvents,
    sourceId,
    personalFilter,
    venue,
    expandedQueries,
  ]);

  const changesByEvent = useMemo(() => dataset.latestChanges
    ? new Map(Object.entries(dataset.latestChanges))
    : latestChangesByEvent(changes), [dataset.latestChanges, changes]);
  const relatedEvents = useMemo(() => {
    if (!selectedDetail) return [];
    const workIds = new Set(selectedDetail.program.map((item) => item.knowledgeWorkId).filter(Boolean) as string[]);
    const composers = new Set(selectedDetail.composers);
    const now = Date.now();
    return dataset.events
      .filter((event) => event.id !== selectedDetail.id && new Date(event.startTime).getTime() > now)
      .map((event) => {
        const sharedWork = event.programPreview.find((item) => item.knowledgeWorkId && workIds.has(item.knowledgeWorkId));
        const sharesComposer = event.programPreview.some((item) => item.composer && composers.has(item.composer));
        const score = sharedWork ? 3 : sharesComposer ? 2 : event.ensemble && event.ensemble === selectedDetail.ensemble ? 1 : 0;
        return { event, score, shared: sharedWork?.title };
      })
      .filter((entry) => entry.score > 0)
      .sort((left, right) => right.score - left.score || left.event.startTime.localeCompare(right.event.startTime))
      .slice(0, 4)
      .map(({ event, shared }) => ({
        id: event.id,
        title: event.title,
        dateLabel: event.dateLabel,
        timeLabel: event.timeLabel,
        venue: event.venue,
        shared,
      }));
  }, [dataset.events, selectedDetail]);
  const displayedEvents = useMemo(
    () => sortConcerts(filteredEvents, sortMode, changesByEvent),
    [changesByEvent, filteredEvents, sortMode],
  );
  const generatedNotifications = useMemo(
    () => [
      ...buildFollowNotifications(changes, dataset.events, follows, readNotificationIds),
      ...buildSavedFilterNotifications(changes, dataset.events, savedFilters, readNotificationIds),
    ],
    [changes, dataset.events, follows, readNotificationIds, savedFilters],
  );
  const notifications = useMemo(
    () => mergeFollowNotificationHistory(
      notificationHistory,
      generatedNotifications,
      readNotificationIds,
      dismissedNotificationIds,
    ),
    [dismissedNotificationIds, generatedNotifications, notificationHistory, readNotificationIds],
  );
  const unreadNotificationCount = notifications.filter((notification) => !notification.read).length;
  useEffect(() => {
    if (!auth.user) return;
    if (JSON.stringify(notificationHistory) === JSON.stringify(notifications)) return;
    updateNotificationHistory(notifications);
  }, [auth.user, notificationHistory, notifications, updateNotificationHistory]);
  useEffect(() => {
    setVisibleCount(pageSize);
  }, [activeEntityId, activeVenue, city, datePreset, deferredQuery, ensemble, genre, hasProgram, personalFilter, sortMode, sourceId, venue]);

  useEffect(() => {
    if (auth.loading && (window.location.hash || initialParams.has("code"))) return;
    const params = new URLSearchParams();
    if (query) params.set("q", query);
    if (datePreset !== "all") params.set("date", datePreset);
    if (city !== "全部城市") params.set("city", city);
    if (sourceId) params.set("source", sourceId);
    if (venue !== "全部场馆") params.set("venue", venue);
    if (ensemble !== "全部乐团") params.set("ensemble", ensemble);
    if (genre !== "全部类型") params.set("genre", genre);
    if (hasProgram) params.set("program", "1");
    if (personalFilter !== "all") params.set("personal", personalFilter);
    if (sortMode !== "time") params.set("sort", sortMode);
    if (viewMode === "calendar") params.set("view", viewMode);
    if (detailOpen && selectedId) params.set("event", selectedId);
    if (activeEntityId) params.set("entity", activeEntityId);
    if (activeVenue) params.set("venuePage", activeVenue);
    if (activeWorkId) params.set("work", activeWorkId);
    if (knowledgeLibraryOpen) {
      params.set("knowledge", "works");
      if (knowledgeLibraryView !== "explore") params.set("library", knowledgeLibraryView);
      if (knowledgeLibraryView === "collections" && knowledgeCollectionKey) params.set("collection", knowledgeCollectionKey);
    }
    if (activeComposerId) params.set("composer", activeComposerId);
    window.history.replaceState(null, "", `${window.location.pathname}${params.size ? `?${params}` : ""}`);
  }, [auth.loading, initialParams, activeComposerId, activeEntityId, activeVenue, activeWorkId, city, datePreset, detailOpen, ensemble, genre, hasProgram, knowledgeCollectionKey, knowledgeLibraryOpen, knowledgeLibraryView, personalFilter, query, selectedId, sortMode, sourceId, venue, viewMode]);

  const entitiesByKey = useMemo(() => {
    const map = new Map<string, EntityRecord>();
    for (const entity of allEntities) {
      map.set(`${entity.type}:${entity.type === "work" ? entity.id : entity.name}`, entity);
      if (entity.type === "person") {
        for (const alias of entity.aliases) map.set(`person:${alias}`, entity);
      }
    }
    for (const event of dataset.events) {
      if (!event.ensemble) continue;
      const normalized = normalizeEnsembleLabel(event.ensemble);
      const entity = normalized ? map.get(`ensemble:${normalized}`) : undefined;
      if (entity) map.set(`ensemble:${event.ensemble}`, entity);
    }
    return map;
  }, [allEntities, dataset.events]);

  const knowledgeWorksById = useMemo(
    () => new Map((knowledgeIndex?.works ?? []).map((work) => [work.id, work])),
    [knowledgeIndex],
  );

  const appliedFilters = [
    { label: dataset.sources.find((item) => item.id === sourceId)?.name || sourceId, clear: () => setSourceId("") },
    { label: venue === "全部场馆" ? "" : venue, clear: () => setVenue("全部场馆") },
    { label: ensemble === "全部乐团" ? "" : ensemble, clear: () => setEnsemble("全部乐团") },
    { label: genre === "全部类型" ? "" : genre, clear: () => setGenre("全部类型") },
    { label: hasProgram ? "有节目单" : "", clear: () => setHasProgram(false) },
  ].filter((filter) => filter.label);

  const hasFilters = appliedFilters.length > 0 || datePreset !== "all" || city !== "全部城市" ||
    personalFilter !== "all" || Boolean(activeEntityId || activeVenue || query);

  const resetFilters = () => {
    setSourceId("");
    setQuery("");
    setDatePreset("all");
    chooseCity("全部城市");
    setVenue("全部场馆");
    setEnsemble("全部乐团");
    setGenre("全部类型");
    setHasProgram(false);
    setPersonalFilter("all");
    setActiveEntityId("");
    setActiveVenue("");
  };

  const requireAccount = (reason: string) => {
    if (auth.user) return true;
    auth.requestSignIn(reason);
    return false;
  };

  const updatePersonalStatus = (event: ConcertEvent, status: PersonalEventStatus | null) => {
    if (!requireAccount("登录后才能标记想去或已购。")) return;
    personalEventStore.updateStatus(event, status);
  };

  const copySelectedEvent = async (event: ConcertEvent) => {
    try {
      await navigator.clipboard.writeText(copyEventText(event));
      setCopyState("已复制演出信息");
    } catch {
      setCopyState("无法访问剪贴板，请在浏览器中允许复制。");
    }
    window.setTimeout(() => setCopyState(""), 1800);
  };

  const downloadSelectedEventIcs = (event: ConcertEvent) => {
    downloadEventsIcs([event], `${event.dateLabel.replace("/", "")}-${event.title.slice(0, 24)}`);
  };

  const downloadFilteredIcs = () => {
    downloadEventsIcs(displayedEvents, "classic-music-filtered-events");
  };

  const updateFollow = (target: FollowTarget) => {
    if (!requireAccount("登录后才能关注作品、音乐家、乐团或场馆。")) return;
    updateFollows((current) => toggleFollow(current, target));
  };

  const markAllNotificationsRead = () => {
    if (!auth.user) return;
    const next = Array.from(new Set([...readNotificationIds, ...notifications.map((item) => item.id)]));
    updateReadNotificationIds(next);
  };

  const markNotificationRead = (id: string) => {
    if (!auth.user) return;
    if (readNotificationIds.includes(id)) return;
    const next = [...readNotificationIds, id];
    updateReadNotificationIds(next);
  };

  const deleteNotification = (id: string) => {
    if (!auth.user) return;
    updateDismissedNotificationIds((current) => {
      const next = Array.from(new Set([...current, id]));
      return next;
    });
    updateNotificationHistory((current) => {
      const next = current.filter((item) => item.id !== id);
      return next;
    });
  };

  const saveCurrentFilter = () => {
    if (!requireAccount("登录后才能保存和管理筛选方案。")) return;
    const state: SavedFilterState = { sourceId: sourceId || undefined, query, datePreset, city, venue, ensemble, genre, hasProgram, sortMode };
    updateSavedFilters((current) => saveFilter(current, state, buildSavedFilterName(state, dataset.sources.find((source) => source.id === sourceId)?.name)));
    setCopyState("筛选方案已保存");
    window.setTimeout(() => setCopyState(""), 1800);
  };

  const applySavedFilter = (filter: SavedFilter) => {
    setPersonalFilter("all");
    setQuery(filter.query);
    setDatePreset(filter.datePreset);
    setCity(filter.city);
    setSourceId(filter.sourceId ?? "");
    setVenue(filter.venue);
    setEnsemble(filter.ensemble);
    setGenre(filter.genre);
    setHasProgram(filter.hasProgram);
    setSortMode(filter.sortMode);
    setActiveEntityId("");
    setActiveVenue("");
  };

  const shareSelectedEvent = async (event: ConcertEvent) => {
    try {
      const { createEventShareCard } = await import("./share-card");
      const eventUrl = new URL(import.meta.env.BASE_URL, window.location.href);
      eventUrl.searchParams.set("event", event.id);
      const blob = await createEventShareCard(event, eventUrl.toString());
      const filename = `${event.dateLabel.replace("/", "")}-${event.title.slice(0, 24)}.png`;
      if (navigator.clipboard?.write && typeof ClipboardItem !== "undefined") {
        try {
          await navigator.clipboard.write([new ClipboardItem({ "image/png": blob })]);
          setCopyState("分享卡片已复制到剪贴板");
          window.setTimeout(() => setCopyState(""), 2200);
          return;
        } catch {
          // Some browsers expose the API but block image clipboard writes.
        }
      }

      {
        const url = URL.createObjectURL(blob);
        const anchor = document.createElement("a");
        anchor.href = url;
        anchor.download = filename;
        document.body.append(anchor);
        anchor.click();
        anchor.remove();
        URL.revokeObjectURL(url);
      }
      setCopyState("浏览器不支持复制图片，已下载卡片");
      window.setTimeout(() => setCopyState(""), 2600);
    } catch (error) {
      setCopyState("分享卡片生成失败");
      window.setTimeout(() => setCopyState(""), 2200);
    }
  };

  const selectEvent = useCallback((event: ConcertEventSummary) => {
    detailReturnWorkIdRef.current = "";
    detailTriggerRef.current = document.activeElement instanceof HTMLElement ? document.activeElement : null;
    pushHistoryValue("event", event.id);
    setSelectedId(event.id);
    setDetailOpen(true);
  }, []);

  const exploreWork = (workId: string) => {
    workTriggerRef.current = document.activeElement instanceof HTMLElement ? document.activeElement : null;
    workReturnEventIdRef.current = detailOpen ? selectedId : "";
    workReturnLibraryRef.current = null;
    restoreWorkTriggerRef.current = false;
    const params = new URLSearchParams(window.location.search);
    params.delete("event");
    params.delete("entity");
    params.delete("venuePage");
    params.delete("knowledge");
    params.delete("composer");
    params.set("work", workId);
    window.history.pushState(null, "", `${window.location.pathname}?${params}`);
    setActiveWorkId(workId);
    setActiveEntityId("");
    setActiveVenue("");
    setKnowledgeLibraryOpen(false);
    setActiveComposerId("");
    setDetailOpen(false);
  };

  const closeWork = () => {
    const returnEventId = workReturnEventIdRef.current;
    workReturnEventIdRef.current = "";
    restoreWorkTriggerRef.current = true;
    if (returnEventId) {
      workReturnLibraryRef.current = null;
      const params = new URLSearchParams(window.location.search);
      params.delete("work");
      params.set("event", returnEventId);
      window.history.pushState(null, "", `${window.location.pathname}?${params}`);
      setActiveWorkId("");
      setSelectedId(returnEventId);
      setDetailOpen(true);
      return;
    }
    const libraryReturn = workReturnLibraryRef.current;
    workReturnLibraryRef.current = null;
    const params = new URLSearchParams(window.location.search);
    params.delete("work");
    params.set("knowledge", "works");
    if (libraryReturn && libraryReturn.view !== "explore") params.set("library", libraryReturn.view);
    if (libraryReturn?.view === "collections" && libraryReturn.collectionKey) params.set("collection", libraryReturn.collectionKey);
    window.history.pushState(null, "", `${window.location.pathname}?${params}`);
    setActiveWorkId("");
    setKnowledgeLibraryOpen(true);
    if (libraryReturn) {
      setKnowledgeLibraryView(libraryReturn.view);
      setKnowledgeCollectionKey(libraryReturn.collectionKey);
    }
  };

  const openKnowledgeLibrary = () => {
    const params = new URLSearchParams(window.location.search);
    for (const key of ["event", "entity", "venuePage", "work", "composer", "library", "collection"]) params.delete(key);
    params.set("knowledge", "works");
    window.history.pushState(null, "", `${window.location.pathname}?${params}`);
    setKnowledgeLibraryOpen(true);
    setKnowledgeLibraryView("explore");
    setKnowledgeCollectionKey("");
    setActiveComposerId("");
    setActiveWorkId("");
    setActiveEntityId("");
    setActiveVenue("");
    setDetailOpen(false);
  };

  const closeKnowledgeLibrary = () => {
    const params = new URLSearchParams(window.location.search);
    params.delete("knowledge");
    params.delete("library");
    params.delete("collection");
    window.history.pushState(null, "", `${window.location.pathname}${params.size ? `?${params}` : ""}`);
    setKnowledgeLibraryOpen(false);
  };

  const openLibraryWork = (workId: string) => {
    if (knowledgeLibraryOpen) {
      workReturnLibraryRef.current = { view: knowledgeLibraryView, collectionKey: knowledgeCollectionKey };
    } else if (activeComposerId) {
      workReturnLibraryRef.current = { view: "composers", collectionKey: "" };
    }
    workReturnEventIdRef.current = "";
    const params = new URLSearchParams(window.location.search);
    params.delete("knowledge");
    params.delete("composer");
    params.delete("collection");
    params.set("work", workId);
    window.history.pushState(null, "", `${window.location.pathname}?${params}`);
    setKnowledgeLibraryOpen(false);
    setActiveComposerId("");
    setActiveWorkId(workId);
  };

  const openComposer = (composerId: string) => {
    const params = new URLSearchParams(window.location.search);
    params.delete("knowledge");
    params.delete("work");
    params.delete("event");
    params.delete("collection");
    params.set("composer", composerId);
    window.history.pushState(null, "", `${window.location.pathname}?${params}`);
    setKnowledgeLibraryOpen(false);
    setActiveWorkId("");
    setActiveComposerId(composerId);
    setDetailOpen(false);
  };

  const closeComposer = () => {
    const params = new URLSearchParams(window.location.search);
    params.delete("composer");
    params.set("knowledge", "works");
    window.history.pushState(null, "", `${window.location.pathname}?${params}`);
    setActiveComposerId("");
    setKnowledgeLibraryOpen(true);
  };

  const openComposerEvent = (event: ConcertEventSummary) => {
    const params = new URLSearchParams(window.location.search);
    params.delete("composer");
    params.set("event", event.id);
    window.history.pushState(null, "", `${window.location.pathname}?${params}`);
    setActiveComposerId("");
    setSelectedId(event.id);
    setDetailOpen(true);
  };

  const openKnowledgeEvent = (event: ConcertEventSummary) => {
    const params = new URLSearchParams(window.location.search);
    for (const key of ["knowledge", "library", "collection", "work", "composer"]) params.delete(key);
    params.set("event", event.id);
    window.history.pushState(null, "", `${window.location.pathname}?${params}`);
    setKnowledgeLibraryOpen(false);
    setKnowledgeCollectionKey("");
    setActiveWorkId("");
    setActiveComposerId("");
    setSelectedId(event.id);
    setDetailOpen(true);
  };

  const openWorkEvent = (event: ConcertEventSummary) => {
    detailReturnWorkIdRef.current = activeWorkId;
    detailTriggerRef.current = null;
    restoreWorkTriggerRef.current = false;
    const params = new URLSearchParams(window.location.search);
    params.delete("work");
    params.set("event", event.id);
    window.history.pushState(null, "", `${window.location.pathname}?${params}`);
    setActiveWorkId("");
    setSelectedId(event.id);
    setDetailOpen(true);
  };

  const closeDetail = () => {
    const returnWorkId = detailReturnWorkIdRef.current;
    if (!returnWorkId) {
      setSelectedId("");
      setDetailOpen(false);
      return;
    }

    detailReturnWorkIdRef.current = "";
    const params = new URLSearchParams(window.location.search);
    params.delete("event");
    params.set("work", returnWorkId);
    window.history.pushState(null, "", `${window.location.pathname}?${params}`);
    setDetailOpen(false);
    setActiveWorkId(returnWorkId);
  };

  const exploreEntity = (entity: EntityRecord) => {
    pushHistoryValue("entity", entity.id);
    setActiveEntityId(entity.id);
    setActiveVenue("");
    setActiveWorkId("");
    setActiveComposerId("");
    setKnowledgeLibraryOpen(false);
    setQuery("");
    setDatePreset("all");
    setDetailOpen(false);
  };

  const clearEntity = () => {
    pushHistoryValue("entity", "");
    setActiveEntityId("");
  };

  const exploreVenue = (nextVenue: string) => {
    const normalizedVenue = normalizeVenueName(nextVenue);
    pushHistoryValue("venuePage", normalizedVenue);
    setActiveVenue(normalizedVenue);
    setActiveEntityId("");
    setActiveWorkId("");
    setActiveComposerId("");
    setKnowledgeLibraryOpen(false);
    setVenue("全部场馆");
    setQuery("");
    setDatePreset("all");
    setPersonalFilter("all");
    setDetailOpen(false);
  };

  const clearVenue = () => {
    pushHistoryValue("venuePage", "");
    setActiveVenue("");
  };

  const activeEntityTarget = activeEntity
    ? makeFollowTarget(activeEntity.type === "ensemble" ? "ensemble" : activeEntity.type, activeEntity.name, activeEntity.id)
    : null;
  const activeVenueTarget = activeVenue ? makeFollowTarget("venue", activeVenue) : null;
  const activeWorkTarget = activeWork ? makeFollowTarget("work", activeWork.title, activeWork.id) : null;
  const activeComposerTarget = activeComposer
    ? makeFollowTarget("composer", activeComposer.name, activeComposer.id, activeComposer.aliases)
    : null;
  const relatedWorks = activeWork?.relatedWorkIds
    .map((id) => knowledgeWorksById.get(id))
    .filter((work): work is NonNullable<typeof work> => Boolean(work)) ?? [];

  return (
    <main className="app-shell">
      <header className="app-header" data-app-background>
        <div className="brand-block">
          <BrandLogo />
          <a className="brand-home" href={import.meta.env.BASE_URL}><strong>古典乐演出日历</strong></a>
        </div>
        <div className="header-status">
          <button className="header-link" type="button" onClick={openKnowledgeLibrary} title="作品库" aria-label="作品库">
            <BookOpenText size={14} />
            作品库
          </button>
          <a className="header-link header-aux-link" href="?sources=1" title="数据来源" aria-label="数据来源">
            <Database size={14} />
            数据来源
          </a>
          <a className="header-link header-aux-link" href="?changes=1" title="变化历史" aria-label="变化历史">
            <CircleAlert size={14} />
            变化历史
          </a>
          <a className="header-link header-aux-link" href="?updates=1" title="更新日志" aria-label="更新日志">
            <History size={14} />
            更新日志
          </a>
          <AccountControl authenticatedHref="?profile=1" />
          <button className="header-link notification-button" type="button" onClick={() => {
            if (requireAccount("登录后才能查看更新提醒。")) setNotificationOpen(true);
          }} title="消息提醒" aria-label="消息提醒">
            <Bell size={14} />
            消息
            {unreadNotificationCount ? <b>{unreadNotificationCount}</b> : null}
          </button>
          <details className="header-more">
            <summary className="header-link" title="更多页面" aria-label="更多页面"><MoreHorizontal size={17} /><span>更多</span></summary>
            <nav>
              <a href="?sources=1"><Database size={15} />数据来源</a>
              <a href="?changes=1"><CircleAlert size={15} />变化历史</a>
              <a href="?updates=1"><History size={15} />更新日志</a>
            </nav>
          </details>
        </div>
      </header>

      {activeWorkId ? (
        <WorkPage
          work={activeWork}
          loading={workLoading}
          error={workError}
          events={dataset.events.filter((event) => activeWork?.upcomingEventIds.includes(event.id))}
          onBack={closeWork}
          backLabel={workReturnEventIdRef.current ? "返回演出" : workReturnLibraryRef.current?.view === "collections" ? "返回精选专题" : "返回作品库"}
          onOpenEvent={openWorkEvent}
          onOpenComposer={openComposer}
          onOpenRelatedWork={openLibraryWork}
          relatedWorks={relatedWorks}
          followed={activeWorkTarget ? isFollowTargetActive(follows, activeWorkTarget) : false}
          onToggleFollow={() => {
            if (activeWorkTarget) updateFollow(activeWorkTarget);
          }}
        />
      ) : activeComposerId ? (
        <ComposerPage
          composer={activeComposer}
          loading={composerLoading}
          error={composerError}
          events={dataset.events.filter((event) => activeComposer?.upcomingEventIds.includes(event.id))}
          onBack={closeComposer}
          onOpenWork={openLibraryWork}
          onOpenEvent={openComposerEvent}
          followed={activeComposerTarget ? isFollowTargetActive(follows, activeComposerTarget) : false}
          onToggleFollow={() => {
            if (activeComposerTarget) updateFollow(activeComposerTarget);
          }}
        />
      ) : knowledgeLibraryOpen ? (
        <KnowledgeLibraryPage
          view={knowledgeLibraryView}
          collectionKey={knowledgeCollectionKey}
          events={dataset.events}
          onViewChange={(nextView) => {
            setKnowledgeLibraryView(nextView);
            if (nextView !== "collections") setKnowledgeCollectionKey("");
          }}
          onCollectionChange={setKnowledgeCollectionKey}
          onOpenWork={openLibraryWork}
          onOpenComposer={openComposer}
          onOpenEvent={openKnowledgeEvent}
          onBack={closeKnowledgeLibrary}
        />
      ) : (
        <>
      <section className="season-cover" aria-label="音乐会日历" data-app-background>
        <div className="season-copy">
          <span className="season-date">{new Intl.DateTimeFormat("zh-CN", { year: "numeric", month: "long", timeZone: "Asia/Shanghai" }).format(new Date(now))}</span>
          <h1>{city === "全部城市" ? "音乐会日历" : `${city}音乐会`}</h1>
          <p>{dataset.generatedAt
            ? <>{cities.length - 1} 座城市<span> / </span>{dataset.sources.length} 个演出来源</>
            : loadState}</p>
          {dataset.generatedAt && <small>数据更新于 <time dateTime={dataset.generatedAt}>{formatDatasetTimestamp(dataset.generatedAt)}</time></small>}
        </div>
        <div className="season-photo" aria-label="古典音乐现场图集">
          <img src={coverSlides[coverIndex].src} srcSet={`${coverSlides[coverIndex].smallSrc} 960w, ${coverSlides[coverIndex].src} 2000w`}
            sizes="100vw" style={{ objectPosition: coverSlides[coverIndex].position }}
            alt={coverSlides[coverIndex].label} fetchPriority="high" />
        <div className="cover-controls">
          <button
            type="button"
            title="上一张"
            aria-label="上一张封面"
            onClick={() => setCoverIndex((coverIndex - 1 + coverSlides.length) % coverSlides.length)}
          >
            <ChevronLeft size={18} />
          </button>
          <div className="cover-dots" aria-label="选择封面">
            {coverSlides.map((slide, index) => (
              <button
                key={slide.src}
                type="button"
                className={index === coverIndex ? "active" : ""}
                title={`第 ${index + 1} 张`}
                aria-label={`显示第 ${index + 1} 张封面`}
                aria-current={index === coverIndex ? "true" : undefined}
                onClick={() => setCoverIndex(index)}
              />
            ))}
          </div>
          <button
            type="button"
            title="下一张"
            aria-label="下一张封面"
            onClick={() => setCoverIndex((coverIndex + 1) % coverSlides.length)}
          >
            <ChevronRight size={18} />
          </button>
        </div>
        </div>
      </section>

      <section className="command-bar" data-app-background>
        <label className="city-picker">
          <MapPin size={17} />
          <select aria-label="城市" value={city} onChange={(event) => chooseCity(event.target.value)}>
            {cities.map((name) => <option key={name}>{name}</option>)}
          </select>
        </label>
        <label className="global-search">
          <Search size={19} />
          <input type="search" aria-label="搜索演出" value={query} onChange={(event) => setQuery(event.target.value)} placeholder={filterIsModal ? "搜索演出" : "搜索作品、音乐家、场馆"} />
          {query ? <button onClick={() => setQuery("")} aria-label="清空搜索"><X size={16} /></button> : null}
        </label>
        <button ref={filterButtonRef} className="mobile-filter-button" onClick={() => setFiltersOpen(true)}>
          <Filter size={17} />筛选{appliedFilters.length ? ` ${appliedFilters.length}` : ""}
        </button>
      </section>

      <nav className="view-bar" aria-label="浏览方式" data-app-background>
        <div className="view-tabs" role="group" aria-label="显示方式">
          <button aria-pressed={viewMode === "list"} className={viewMode === "list" ? "active" : ""} onClick={() => setViewMode("list")}>
            <ListIcon size={16} />列表
          </button>
          <button aria-pressed={viewMode === "calendar"} className={viewMode === "calendar" ? "active" : ""} onClick={() => {
            if (viewMode !== "calendar") setCalendarMonth(getInitialCalendarMonth(filteredEvents));
            setViewMode("calendar");
          }}>
            <CalendarDays size={16} />日历
          </button>
        </div>
          <FilterGroup label="日期">
            <div className="date-presets">
              {([
                ["all", "全部日期"],
                ["week", "本周"],
                ["weekend", "本周末"],
                ["month", "本月"],
              ] as Array<[DatePreset, string]>).map(([value, label]) => (
                <button
                  key={value}
                  aria-pressed={datePreset === value}
                  className={datePreset === value ? "active" : ""}
                  onClick={() => setDatePreset(datePreset === value && value !== "all" ? "all" : value)}
                >
                  {label}
                </button>
              ))}
            </div>
          </FilterGroup>
        <div className="view-summary">
          <label className="sort-control">
            <span>排序</span>
            <select value={sortMode} onChange={(event) => setSortMode(event.target.value as SortMode)}>
              <option value="time">演出时间</option>
              <option value="updated">最近更新</option>
              <option value="price">最低票价</option>
              <option value="program">节目单完整度</option>
            </select>
          </label>
          <span role="status">{dataset.generatedAt ? `${filteredEvents.length} 场` : "加载中"}</span>
        </div>
      </nav>

      {appliedFilters.length > 0 && <div className="chosen-filters" aria-label="已选条件" data-app-background>
        {appliedFilters.map(({ label, clear }, index) => (
          <button key={index} type="button" aria-label={`移除${label}`} onClick={clear}>{label}<X size={14} /></button>
        ))}
        <button type="button" onClick={resetFilters}>清除全部</button>
      </div>}

      <section className="quick-actions" data-app-background aria-label="快捷操作">
        <button type="button" onClick={downloadFilteredIcs} disabled={!filteredEvents.length}>
          <Download size={15} />{filterIsModal ? "导出日历" : "导出当前结果"}
        </button>
        <button
          type="button"
          className={personalFilter === "interested" ? "active" : ""}
          aria-pressed={personalFilter === "interested"}
          onClick={() => {
            if (requireAccount("登录后才能查看想去的演出。")) setPersonalFilter(personalFilter === "interested" ? "all" : "interested");
          }}
        >
          <Star size={15} />想去 {Object.values(personalEvents).filter((status) => status === "interested").length}
        </button>
        <button
          type="button"
          className={personalFilter === "attended" ? "active" : ""}
          aria-pressed={personalFilter === "attended"}
          onClick={() => {
            if (requireAccount("登录后才能查看已购的演出。")) setPersonalFilter(personalFilter === "attended" ? "all" : "attended");
          }}
        >
          <Check size={15} />已购 {Object.values(personalEvents).filter((status) => status === "attended").length}
        </button>
        <button type="button" onClick={async () => {
          const link = new URL(window.location.href);
          link.search = "";
          link.hash = "";
          const current = new URLSearchParams(window.location.search);
          for (const key of ["q", "date", "city", "venue", "ensemble", "genre", "program", "sort", "view", "entity", "venuePage", "source"]) {
            const value = current.get(key);
            if (value) link.searchParams.set(key, value);
          }
          try {
            await navigator.clipboard.writeText(link.toString());
            setCopyState("已复制当前筛选链接");
          } catch {
            setCopyState("请从浏览器地址栏复制链接。");
          }
          window.setTimeout(() => setCopyState(""), 2200);
        }}><LinkIcon size={15} />分享筛选</button>
        <SavedFilterMenu
          filters={savedFilters}
          authenticated={Boolean(auth.user)}
          onSave={saveCurrentFilter}
          onApply={applySavedFilter}
          onRemove={(id) => updateSavedFilters((current) => removeSavedFilter(current, id))}
          onRequireLogin={() => auth.requestSignIn("登录后才能保存和管理筛选方案。")}
        />

        {personalEventStore.syncError || userPreferencesSyncError ? <span role="alert">{personalEventStore.syncError || userPreferencesSyncError}</span> : null}
      </section>

      {activeEntity ? (
        <section className="entity-context" data-app-background>
          <div>
            {activeEntity.type === "person" ? <UserRound size={18} /> : activeEntity.type === "ensemble" ? <Building2 size={18} /> : <Music size={18} />}
            <span><small>{activeEntity.type === "person" ? "音乐家" : activeEntity.type === "ensemble" ? "乐团" : "作品"}</small><strong>{activeEntity.name}</strong></span>
            {activeEntity.subtitle ? <em>{activeEntity.subtitle}</em> : null}
            <em>{activeEntity.upcomingEventCount} 场未来演出{activeEntity.aliases.length ? ` · 别名 ${activeEntity.aliases.slice(0, 3).join("、")}` : ""}</em>
          </div>
          <div className="entity-context-actions">
            {activeEntityTarget ? (
              <button className={isFollowTargetActive(follows, activeEntityTarget) ? "active" : ""} onClick={() => updateFollow(activeEntityTarget)}>
                <Bell size={16} />{isFollowTargetActive(follows, activeEntityTarget) ? "已关注" : "关注"}
              </button>
            ) : null}
            <button onClick={clearEntity}><X size={16} />退出关联页</button>
          </div>
        </section>
      ) : null}

      {activeVenue ? (
        <section className="entity-context venue-context" data-app-background>
          <div>
            <Building2 size={18} />
            <span><small>场馆</small><strong>{activeVenue}</strong></span>
            <em>{dataset.events.filter((event) => normalizeVenueName(event.venue) === activeVenue).length} 场已收录</em>
          </div>
          <div className="entity-context-actions">
            <a href={`https://uri.amap.com/search?keyword=${encodeURIComponent(activeVenue)}`} target="_blank" rel="noreferrer"><MapPin size={16} />地图交通</a>
            {activeVenueTarget ? (
              <button className={isFollowTargetActive(follows, activeVenueTarget) ? "active" : ""} onClick={() => updateFollow(activeVenueTarget)}>
                <Bell size={16} />{isFollowTargetActive(follows, activeVenueTarget) ? "已关注" : "关注"}
              </button>
            ) : null}
            <button onClick={clearVenue}><X size={16} />退出场馆页</button>
          </div>
        </section>
      ) : null}

      <section className={`workspace ${detailOpen ? "" : "browse-only"} ${viewMode === "calendar" ? "calendar-mode" : ""}`}>
        <aside
          ref={filterPanelRef}
          className={`control-panel ${filtersOpen ? "open" : ""}`}
          data-app-background
          role={filterModalActive ? "dialog" : undefined}
          aria-modal={filterModalActive ? "true" : undefined}
          aria-label="筛选演出"
        >
          <header className="filter-header">
            <span><SlidersHorizontal size={17} />筛选</span>
            <button ref={filterCloseRef} className="filter-close" onClick={() => setFiltersOpen(false)} aria-label="关闭筛选"><X size={19} /></button>
          </header>
          <label className="filter-group"><span>数据来源</span>
            <select value={sourceId} onChange={(event) => setSourceId(event.target.value)}>
              <option value="">全部来源</option>
              {localSources.map((source) => <option key={source.id} value={source.id}>{source.name}</option>)}
            </select>
          </label>
          <SelectFilter label="场馆" value={venue} options={venues} onChange={setVenue} />
          <SelectFilter label="乐团" value={ensemble} options={localEnsembles} onChange={setEnsemble} />
          <SelectFilter label="类型" value={genre} options={genreOptions} onChange={setGenre} />

          <label className="check-filter">
            <input type="checkbox" checked={hasProgram} onChange={(event) => setHasProgram(event.target.checked)} />
            <span><Check size={14} />只看有节目单</span>
          </label>

          <button className="reset-button" onClick={resetFilters} disabled={!hasFilters}>
            清除筛选
          </button>
          <button type="button" className="show-results" onClick={() => setFiltersOpen(false)}>
            查看 {filteredEvents.length} 场演出
          </button>
        </aside>

        {viewMode === "list" ? (
          <section className="event-list" aria-label="演出列表" data-app-background>
            {!dataset.generatedAt && loadState === "正在加载演出" ? (
              <div className="empty-results loading-state" aria-live="polite">
                <LoaderCircle className="spin" size={28} /><h2>正在加载演出</h2><p>请稍候。</p>
              </div>
            ) : loadState === "演出数据暂时无法载入" && !dataset.events.length ? (
              <div className="empty-results load-failure" role="alert">
                <CircleAlert size={28} /><h2>演出暂时无法载入</h2><p>请检查网络连接后重新加载。</p>
                <button type="button" onClick={() => window.location.reload()}>重新加载</button>
              </div>
            ) : filteredEvents.length ? (
              <>
                {displayedEvents.slice(0, visibleCount).map((event) => (
                  <EventListRow
                    key={event.id}
                    event={event}
                    active={selectedId === event.id}
                    personalStatus={resolvedPersonalEvents[event.id]}
                    onSelect={selectEvent}
                    changeLabel={recentChangeLabel(changesByEvent.get(event.id), dataset.generatedAt)}
                    hasDataIssue={detectDataIssues(event).length > 0}
                  />
                ))}
                {visibleCount < displayedEvents.length ? (
                  <button className="load-more" onClick={() => setVisibleCount((count) => count + pageSize)}>
                    显示更多 <span>{displayedEvents.length - visibleCount}</span>
                  </button>
                ) : null}
              </>
            ) : (
              <div className="empty-results">
                <Search size={28} /><h2>没有匹配的演出</h2><p>调整日期或筛选条件后再试。</p>
                <button onClick={resetFilters}>清除筛选</button>
              </div>
            )}
          </section>
        ) : (
          <section className="calendar-column" data-app-background>
            {!dataset.generatedAt && loadState === "正在加载演出" ? (
              <div className="empty-results loading-state" aria-live="polite">
                <LoaderCircle className="spin" size={28} /><h2>正在加载演出</h2><p>请稍候。</p>
              </div>
            ) : loadState === "演出数据暂时无法载入" && !dataset.events.length ? (
              <div className="empty-results load-failure" role="alert">
                <CircleAlert size={28} /><h2>演出暂时无法载入</h2><p>请检查网络连接后重新加载。</p>
                <button type="button" onClick={() => window.location.reload()}>重新加载</button>
              </div>
            ) :
            <Suspense fallback={<section className="calendar-panel loading">正在加载日历</section>}>
              <CalendarView
                key={JSON.stringify([query, city, datePreset, sourceId, venue, ensemble, genre, hasProgram, personalFilter, activeEntityId, activeVenue])}
                events={displayedEvents}
                onReset={resetFilters}
                selectedId={selectedId}
                month={calendarMonth}
                onMonthChange={setCalendarMonth}
                onSelect={selectEvent}
              />
            </Suspense>}
          </section>
        )}

        <EventDetail
          event={selectedDetail}
          loading={detailLoading}
          error={detailError || (detailOpen && dataset.generatedAt && !selectedSummary ? "该场演出已不在当前日历中" : "")}
          onRetry={detailError ? () => setDetailAttempt((attempt) => attempt + 1) : undefined}
          open={detailOpen}
          modal={detailModalActive}
          entitiesByKey={entitiesByKey}
          knowledgeWorksById={knowledgeWorksById}
          panelRef={detailPanelRef}
          closeButtonRef={detailCloseRef}
          onClose={closeDetail}
          onExplore={exploreEntity}
          onExploreWork={exploreWork}
          onExploreVenue={exploreVenue}
          onCopy={copySelectedEvent}
          onDownloadIcs={downloadSelectedEventIcs}
          onShare={shareSelectedEvent}
          follows={follows}
          onToggleFollow={updateFollow}
          personalStatus={selectedDetail ? resolvedPersonalEvents[selectedDetail.id] : undefined}
          onSetPersonalStatus={updatePersonalStatus}
          relatedEvents={relatedEvents}
          onSelectRelated={(eventId) => {
            const event = dataset.events.find((item) => item.id === eventId);
            if (event) selectEvent(event);
          }}
        />
      </section>
        </>
      )}

      {copyState && <div className="browse-toast" role="status">{copyState}</div>}
      {auth.user ? (
        <NotificationCenter
          open={notificationOpen}
          notifications={notifications}
          onClose={() => setNotificationOpen(false)}
          onReadAll={markAllNotificationsRead}
          onRead={markNotificationRead}
          onDelete={deleteNotification}
          onOpenEvent={(eventId) => {
            const event = dataset.events.find((item) => item.id === eventId);
            if (event) selectEvent(event);
            setNotificationOpen(false);
          }}
        />
      ) : null}
    </main>
  );
}

const EventListRow = memo(function EventListRow({
  event,
  active,
  onSelect,
  personalStatus,
  changeLabel,
  hasDataIssue,
}: {
  event: ConcertEventSummary;
  active: boolean;
  personalStatus?: PersonalEventStatus;
  changeLabel?: string;
  hasDataIssue: boolean;
  onSelect: (event: ConcertEventSummary) => void;
}) {
  const mainPerson = event.mainPerson;
  const eventLabel = [
    "查看演出详情",
    `${event.dateLabel} ${event.weekday}`,
    event.timeLabel,
    event.title,
    formatEventVenue(event),
  ].filter(Boolean).join("，");
  return (
    <article className={`event-card-shell ${active ? "active" : ""}`}>
      <button
        className="event-card"
        aria-label={eventLabel}
        aria-current={active ? "true" : undefined}
        onClick={() => onSelect(event)}
      >
        <div className="date-block"><strong>{event.dateLabel}</strong><span>{event.weekday}</span><time>{event.timeLabel}</time></div>
        <div className="event-main">
          <div className="event-title-row">
            <h2>{event.title}</h2>
            <div className="event-badges">
              {changeLabel ? <span className="change-pill">{changeLabel}</span> : null}
              {event.ticketStatus === "sold-out" ? <span className="ticket-pill sold-out">售罄</span> : null}
              {event.ticketStatus === "pre-sale" ? <span className="ticket-pill pre-sale">即将开票</span> : null}
              {event.ticketStatus === "off-sale" ? <span className="ticket-pill off-sale">停售</span> : null}
              {hasDataIssue ? <span className="quality-pill">信息待确认</span> : null}
              {personalStatus ? (
                <span className="personal-pill">{personalStatus === "interested" ? "想去" : "已购"}</span>
              ) : null}
            </div>
            <ChevronRight size={18} />
          </div>
          <div className="event-meta">
            <span><MapPin size={14} />{event.city} · {formatEventVenue(event)}</span>
            {event.price ? <span><Ticket size={14} />{event.price}</span> : null}
            {mainPerson ? <span><UserRound size={14} />{mainPerson}</span> : null}
          </div>
          {event.programPreview.length ? (
            <div className="program-preview">
              {event.programPreview.map((item) => (
                <span key={`${item.workId}-${item.title}`}>{item.composer ? `${item.composer} · ` : ""}{item.title}</span>
              ))}
            </div>
          ) : <span className="program-pending">节目单待公布</span>}
        </div>
      </button>
    </article>
  );
});

function FilterGroup({ label, children }: { label: string; children: ReactNode }) {
  return <div className="filter-group"><label>{label}</label>{children}</div>;
}

function SelectFilter({
  label,
  value,
  options,
  onChange,
}: {
  label: string;
  value: string;
  options: string[];
  onChange: (value: string) => void;
}) {
  return (
    <label className="filter-group">
      <span>{label}</span>
      <select value={value} onChange={(event) => onChange(event.target.value)}>
        {options.map((option) => <option key={option}>{option}</option>)}
      </select>
    </label>
  );
}

function normalizeEnsembleLabel(value?: string) {
  return normalizeEnsembleName(value);
}

function useMediaQuery(query: string) {
  const [matches, setMatches] = useState(() => window.matchMedia(query).matches);

  useEffect(() => {
    const media = window.matchMedia(query);
    const update = () => setMatches(media.matches);
    update();
    media.addEventListener("change", update);
    return () => media.removeEventListener("change", update);
  }, [query]);

  return matches;
}

function pushHistoryValue(key: string, value: string) {
  const params = new URLSearchParams(window.location.search);
  if (value) params.set(key, value);
  else params.delete(key);
  window.history.pushState(null, "", `${window.location.pathname}${params.size ? `?${params}` : ""}`);
}

function formatDatasetTimestamp(value: string) {
  return new Intl.DateTimeFormat("zh-CN", {
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
    hour: "2-digit",
    minute: "2-digit",
    hour12: false,
  }).format(new Date(value));
}

const rootElement = document.getElementById("root")!;
const appRoot = globalThis.__classicMusicRoot ?? createRoot(rootElement);
if (import.meta.hot) globalThis.__classicMusicRoot = appRoot;

function AppRouter() {
  const rootParams = new URLSearchParams(window.location.search);
  if (rootParams.get("review") === "1") {
    return <ReviewAccessGate><ReviewWorkspace /></ReviewAccessGate>;
  }
  if (rootParams.get("profile") === "1") return <PersonalWorkspace />;
  if (rootParams.get("updates") === "1") return <UpdatesWorkspace />;
  if (rootParams.get("changes") === "1") return <ChangesWorkspace />;
  if (rootParams.has("sources")) return <SourcesWorkspace />;
  return <App />;
}

appRoot.render(<AuthProvider><UpdateBanner /><Suspense fallback={<main className="page-loading" role="status">正在加载页面…</main>}><AppRouter /></Suspense></AuthProvider>);
