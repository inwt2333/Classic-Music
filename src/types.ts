export type ProgramCredit = {
  name: string;
  role: string;
};

export type KnowledgeMappingReference = {
  ruleId: string;
  method: "reviewed-exact" | "automated-exact";
  reviewedAt: string;
};

export type ProgramItem = {
  id?: string;
  workId?: string;
  knowledgeWorkId?: string;
  knowledgeMapping?: KnowledgeMappingReference;
  composer?: string;
  title: string;
  alternateTitles?: string[];
  opus?: string;
  credits?: ProgramCredit[];
  movements?: Array<{
    number?: string;
    title: string;
    alternateTitles?: string[];
  }>;
  confidence: "title-inferred" | "official" | "ocr" | "ai" | "manual";
};

export type EventSourceReference = {
  sourceId: string;
  sourceName: string;
  sourceRecordId: string;
  sourceUrl: string;
  ticketUrl?: string;
  scrapedAt: string;
};

export type EventEvidenceImage = {
  url: string;
  confidence?: number;
};

export type EventExtraction = {
  method: "ocr" | "ai";
  provider?: string;
  confidence?: number;
  imageCount?: number;
  accepted?: boolean;
  reasons?: string[];
  reviewRequired: boolean;
  images?: EventEvidenceImage[];
};

export type EventReview = {
  status: "approved" | "rejected";
  reviewedAt: string;
  note?: string;
};

export type ConcertEvent = {
  id: string;
  projectId?: string;
  title: string;
  city: string;
  venue: string;
  hall?: string;
  startTime: string;
  endTime?: string;
  weekday: string;
  dateLabel: string;
  timeLabel: string;
  price?: string;
  priceTiers?: number[];
  description?: string;
  status: "scheduled" | "cancelled" | "unknown";
  ticketStatus?: "on-sale" | "pre-sale" | "sold-out" | "off-sale";
  ticketUrl?: string;
  sourceName: string;
  sourceUrl: string;
  scrapedAt: string;
  sources?: EventSourceReference[];
  ensemble?: string;
  conductor?: string;
  performers: string[];
  composers: string[];
  program: ProgramItem[];
  tags: string[];
  dataQuality:
    | "scraped"
    | "manual-reviewed"
    | "ocr-assisted"
    | "ai-enhanced"
    | "needs-review";
  extraction?: EventExtraction;
  review?: EventReview;
};

export type ConcertEventSummary = {
  id: string;
  projectId?: string;
  title: string;
  city: string;
  venue: string;
  hall?: string;
  startTime: string;
  endTime?: string;
  weekday: string;
  dateLabel: string;
  timeLabel: string;
  price?: string;
  status: ConcertEvent["status"];
  ticketStatus?: ConcertEvent["ticketStatus"];
  ensemble?: string;
  mainPerson?: string;
  genres: string[];
  dataQuality: ConcertEvent["dataQuality"];
  detailPath: string;
  hasProgram: boolean;
  programPreview: Array<Pick<ProgramItem, "workId" | "knowledgeWorkId" | "composer" | "title" | "alternateTitles" | "opus" | "credits">>;
  searchText: string;
  sourceCount: number;
  sourceIds?: string[];
};

export type EntityRecord = {
  id: string;
  type: "person" | "work" | "ensemble" | "venue";
  name: string;
  subtitle?: string;
  aliases: string[];
  eventIds: string[];
  upcomingEventCount: number;
};

export type DatasetChange = {
  id: string;
  eventId: string;
  type: "added" | "removed" | "rescheduled" | "cancelled" | "lineup" | "program" | "price";
  detectedAt: string;
  summary: string;
  before?: ChangeEventSnapshot;
  after?: ChangeEventSnapshot;
};

export type ChangeEventSnapshot = {
  title: string;
  city: string;
  venue: string;
  hall?: string;
  startTime: string;
  endTime?: string;
  status: ConcertEvent["status"];
  price?: string;
  conductor?: string;
  performers: string[];
  sourceName: string;
  programPreview: Array<Pick<ProgramItem, "composer" | "title" | "opus" | "alternateTitles" | "credits" | "movements">>;
};

export type ChangeRun = {
  generatedAt: string;
  changeIds: string[];
};

export type ConcertDataset = {
  schemaVersion?: number;
  generatedAt: string | null;
  city: string;
  events: ConcertEvent[];
  sources: Array<{
    id: string;
    name: string;
    url: string;
    ok: boolean;
    eventCount: number;
    partial?: boolean;
    rawCount?: number;
    normalizedCount?: number;
    message?: string;
  }>;
  stats: {
    rawEvents: number;
    normalizedEvents: number;
    aiEnhancedEvents: number;
    errors: string[];
  };
};

export type ConcertIndexDataset = Omit<ConcertDataset, "events"> & {
  schemaVersion: 2;
  events: ConcertEventSummary[];
  latestChanges?: Record<string, Pick<DatasetChange, "detectedAt" | "type">>;
};

export type ManualReviewDecision = {
  eventId: string;
  sourceRecordIds: string[];
  status: EventReview["status"];
  program: ProgramItem[];
  note?: string;
  reviewedAt: string;
};

export type ReviewQueueItem = {
  event: ConcertEvent;
  reason: string;
  sourceRecordIds: string[];
  ocr?: {
    projectId: string;
    rawText: string;
    reasons: string[];
    images: string[];
    confidence: number;
    accepted: boolean;
    program: ProgramItem[];
  };
};

export type WechatImportEventDraft = {
  title: string;
  city: string;
  venue: string;
  hall?: string;
  startTime: string;
  endTime?: string;
  price?: string;
  ticketUrl?: string;
  description?: string;
  ensemble?: string;
  conductor?: string;
  performers: string[];
  program: ProgramItem[];
  tags: string[];
};

export type WechatImportCandidate = {
  id: string;
  status: "pending" | "approved" | "rejected";
  event: WechatImportEventDraft;
  reasons: string[];
  reviewedAt?: string;
};

export type WechatImportRecord = {
  id: string;
  articleUrl?: string;
  articleTitle?: string;
  accountName?: string;
  publishedAt?: string;
  rawText: string;
  importedAt: string;
  extractionMethod: "rules" | "deepseek";
  candidates: WechatImportCandidate[];
};

export type WechatImportState = {
  aiAvailable: boolean;
  imports: WechatImportRecord[];
};

export type EntityDataset = {
  generatedAt: string;
  entities: EntityRecord[];
};

export type ChangeDataset = {
  schemaVersion?: 2;
  generatedAt: string;
  latestChangeIds?: string[];
  runs?: ChangeRun[];
  changes: DatasetChange[];
};
