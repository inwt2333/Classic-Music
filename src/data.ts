import type {
  ChangeDataset,
  ConcertEvent,
  ConcertDataset,
  ConcertIndexDataset,
  EntityDataset,
} from "./types";
import type {
  KnowledgeIndex,
  PublishedKnowledgeComposer,
  PublishedKnowledgeWork,
} from "./knowledge/types";

const detailCache = new Map<string, ConcertEvent>();
const knowledgeWorkCache = new Map<string, PublishedKnowledgeWork>();
const knowledgeComposerCache = new Map<string, PublishedKnowledgeComposer>();
const jsonRequests = new Map<string, Promise<unknown>>();

function dataUrl(path: string) {
  return `${import.meta.env.BASE_URL}data/${path}`.replace(/([^:]\/)\/+/g, "$1");
}

function fetchJson<T>(path: string): Promise<T> {
  const existing = jsonRequests.get(path);
  if (existing) return existing as Promise<T>;

  const request = fetchJsonWithRetry<T>(path)
    .catch((error) => {
      jsonRequests.delete(path);
      throw error;
    });
  jsonRequests.set(path, request);
  return request;
}

async function fetchJsonWithRetry<T>(path: string) {
  let lastError: unknown;
  for (let attempt = 0; attempt < 2; attempt += 1) {
    try {
      const response = await fetch(dataUrl(path), { cache: "no-cache" });
      if (!response.ok) throw new Error(`${path}: HTTP ${response.status}`);
      return await response.json() as T;
    } catch (error) {
      lastError = error;
      if (attempt === 0) await new Promise((resolve) => window.setTimeout(resolve, 600));
    }
  }
  throw lastError;
}

export function loadEventIndex() {
  return fetchJson<ConcertIndexDataset>("events-index.json");
}

export function loadEventArchive() {
  return fetchJson<ConcertDataset>("events.json");
}

export async function loadEventDetail(id: string, detailPath: string) {
  const cached = detailCache.get(id);
  if (cached) return cached;

  const detail = await fetchJson<ConcertEvent>(detailPath.replace(/^data\//, ""));
  detailCache.set(id, detail);
  return detail;
}

export function loadEntities() {
  return fetchJson<EntityDataset>("entities.json");
}

export function loadChanges() {
  return fetchJson<ChangeDataset>("changes.json");
}

export async function loadEventRedirects(): Promise<Record<string, string>> {
  try {
    const data = await fetchJson<{ redirects?: Record<string, string> }>("redirects.json");
    return data.redirects ?? {};
  } catch {
    return {};
  }
}

export function loadKnowledgeIndex() {
  return fetchJson<KnowledgeIndex>("knowledge/index.json");
}

export async function loadKnowledgeWork(id: string) {
  const cached = knowledgeWorkCache.get(id);
  if (cached) return cached;

  const work = await fetchJson<PublishedKnowledgeWork>(`knowledge/works/${id}.json`);
  knowledgeWorkCache.set(id, work);
  return work;
}

export async function loadKnowledgeComposer(id: string) {
  const cached = knowledgeComposerCache.get(id);
  if (cached) return cached;

  const composer = await fetchJson<PublishedKnowledgeComposer>(`knowledge/composers/${id}.json`);
  knowledgeComposerCache.set(id, composer);
  return composer;
}

export type SourceStats = {
  generatedAt: string;
  events: { total: number; byCity: Record<string, number>; byQuality: Record<string, number> };
  sources: Array<Omit<ConcertIndexDataset["sources"][number], "url"> & { url?: string; upcomingCount?: number }>;
  knowledge: { publishedWorks: number; publishedComposers: number };
};

export type FeedIndex = {
  cities: Record<string, string>;
  sources: Record<string, { name: string; path: string }>;
};

export function loadSourceStats() {
  return fetchJson<SourceStats>("stats.json");
}

export function loadFeedIndex() {
  return fetchJson<FeedIndex>("feeds/index.json");
}
