import { load } from "cheerio";
import { parseChinaDate } from "../china-time";
import type { ProgramItem } from "../../src/types";

type Listing = {
  sourceRecordId: string;
  title: string;
  start: Date;
  venue: string;
  hall?: string;
  sourceUrl: string;
  ticketUrl?: string;
  price?: string;
  description?: string;
  conductor?: string;
  performers?: string[];
  program: ProgramItem[];
};

function webUrl(value: string, base?: string) {
  if (!value.trim()) return undefined;
  try {
    const parsed = new URL(value, base);
    return /^https?:$/.test(parsed.protocol) ? parsed.href : undefined;
  } catch { return undefined; }
}

function startTime(year: string, month: string, day: string, hour: number, minute: string) {
  return parseChinaDate([year, month.padStart(2, "0"), day.padStart(2, "0")].join("-")
    + "T" + String(hour).padStart(2, "0") + ":" + minute + ":00");
}

export function parseHongKongPhil(html: string, url: string) {
  const $ = load(html);
  $("style,script").remove();
  const cards = $(".new-hl-event");
  const events: Listing[] = [];
  for (const card of cards) {
    const entry = $(card);
    const titleLink = entry.find(".new-hl-event__title");
    const sourceUrl = webUrl(titleLink.attr("href") ?? "", url);
    const venueText = entry.find(".new-hl-event__venue-txt").text().trim();
    // The season also lists international tours in local venue time.
    if (!sourceUrl || !/^(香港|屯门大会堂|荃湾大会堂|西九文化区|中环海滨|赛马会立方)/.test(venueText)) continue;
    const [, venue, hall] = /^(香港文化中心|香港大会堂|屯门大会堂|荃湾大会堂)(.+)$/.exec(venueText) ?? [];
    const title = titleLink.text().trim();
    if (!title || /取消/.test(entry.find(".new-hl-event__status").text())) continue;
    const program: ProgramItem[] = [];
    for (const item of entry.find(".new-hl-event__prog-item")) {
      const composer = $(item).find(".new-hl-event__txt--bold").text().trim();
      const work = $(item).find(".new-hl-event__prog-text").text().trim();
      if (work) program.push({ composer: composer || undefined, title: work, confidence: "official" });
    }
    const performers: string[] = [];
    let conductor: string | undefined;
    for (const artist of entry.find(".new-hl-event__artist-row")) {
      const role = $(artist).find(".new-hl-event__artist-role").text().trim();
      const name = $(artist).find(".new-hl-event__artist-name").text().replace(/[,，\s]+$/, "").trim();
      if (!name) continue;
      if (role.includes("指挥")) conductor = name;
      if (role && role !== "指挥" && role !== "主持") performers.push(name);
    }
    const dateText = entry.find(".new-hl-event__date").text();
    for (const match of dateText.matchAll(/(\d{4})年(\d{1,2})月(\d{1,2})日\s*[（(][^）)]+[）)]\s*(\d{1,2}):(\d{2})\s*(am|pm)/gi)) {
      const [, year, month, day, hour, minute, period] = match;
      const start = startTime(year, month, day, Number(hour) % 12 + (period.toLowerCase() === "pm" ? 12 : 0), minute);
      const price = entry.find(".new-hl-event__price-txt").text().trim().replace(/(?:HK)?\$/gi, "HK$");
      const variesByDate = /\d{4}年\d+月/.test(price);
      events.push({ sourceRecordId: sourceUrl, sourceUrl, start, title, venue: venue || venueText,
        hall, conductor, performers, program, price: variesByDate ? "按场次定价" : price || undefined,
        description: variesByDate ? price : undefined,
        ticketUrl: webUrl(entry.find(".new-hl-event__action").attr("href") ?? "", url) });
    }
  }
  return { rawCount: cards.length, events };
}

type LcsdSource = { venueIds?: string[]; presenter?: string };
type LcsdVenue = { venue: string; hall?: string };

export function parseLcsdVenues(xml: string, venueNames: Map<string, string>) {
  const $ = load(xml, { xmlMode: true });
  const venues = new Map<string, LcsdVenue>();
  const hallNames: Record<string, string> = { 音樂廳: "音乐厅", 演奏廳: "演奏厅", 劇院: "剧院", 劇場: "剧场", 演藝廳: "演艺厅", 文娛廳: "文娱厅" };
  for (const row of $("venues > venue")) {
    const id = $(row).attr("id");
    const label = $(row).find("venuec").text().trim();
    const [place, hall] = label.split(/\s*[（(]/);
    const room = hall?.replace(/[)）]$/, "");
    if (id && place) venues.set(id, { venue: venueNames.get(id) || place, hall: hallNames[room] || room });
  }
  if (!venues.size) throw new Error("康文署场地表为空");
  return venues;
}

export function readLcsdConcerts(xml: string, venues: Map<string, LcsdVenue>) {
  const $ = load(xml, { xmlMode: true });
  if (!$("events > event").length) throw new Error("康文署节目文件缺少活动记录");
  const records = [];
  for (const row of $("events > event")) {
    const field = (name: string) => $(row).children(name).text().trim();
    const id = $(row).attr("id");
    const venueId = field("venueid");
    const location = venues.get(venueId);
    if (!id || !location || field("cat2") !== "inc4sc1") continue;
    const title = field("titlec");
    const terms = title + " " + field("titlee");
    if (/爵士|流行|演唱會|音樂劇|放映|工作坊|示範講座|取消|cancelled|jazz|pop with winds/i.test(terms)) continue;
    const presenter = field("presenterorgc");
    const sourceUrl = webUrl(field("urlc")) || webUrl(field("urle"))
      || "https://www.lcsd.gov.hk/clpss/tc/search/culture/DetailForm.do?id=" + encodeURIComponent(id);
    const classical = /交響|管弦|管風琴|獨奏|重奏|鋼琴|小提琴|大提琴|合唱|室樂|歌劇|協奏|orchestr|philharmonic|recital|chamber|symphon|concerto/i.test(terms + " " + presenter);
    const events: Listing[] = [];
    const price = field("pricec").replace(/(?:HK)?\$/gi, "HK$");
    for (const line of field("predateC").split(/[;\n；]+/)) {
      const match = /^(\d{1,2})\/(\d{1,2})\/(\d{4})\s*[(（][^）)]+[)）]\s*([\d:,\s、，]+)$/.exec(line.trim());
      if (!match) continue;
      for (const clock of match[4].matchAll(/\b([01]?\d|2[0-3]):([0-5]\d)\b/g)) {
        events.push({ sourceRecordId: id, title, ...location,
          start: startTime(match[3], match[2], match[1], Number(clock[1]), clock[2]), sourceUrl,
          price: price || undefined, program: [] });
      }
    }
    records.push({ venueId, presenter, classical, events, sourceUrl });
  }
  return records;
}

export function selectLcsdConcerts(records: ReturnType<typeof readLcsdConcerts>, source: LcsdSource) {
  const selected = records.filter((row) => source.presenter
    ? row.presenter === source.presenter
    : source.venueIds?.includes(row.venueId) && row.classical && !/^(www\.)?(hkphil\.org|hksl\.org)$/.test(new URL(row.sourceUrl).hostname));
  return { rawCount: selected.length, events: selected.flatMap((row) => row.events) };
}

export function sinfoniettaProjects(html: string, url: string) {
  const $ = load(html);
  const projects = $(".concert-box .concert-link2").map((_, el) => webUrl($(el).attr("href") || "", url)).get()
    .filter((link) => new URL(link).origin === new URL(url).origin);
  if (!projects.length) throw new Error("香港小交响乐团节目目录为空");
  return [...new Set(projects)];
}

export function parseSinfoniettaDetail(html: string, sourceUrl: string): Listing[] {
  const $ = load(html);
  const dates = $(".concert-sidebar .dates");
  if (!dates.length) throw new Error("香港小交响乐团缺少场次详情");
  const field = (label: string) => dates.find(".title").filter((_, el) => $(el).text().includes(label))
    .nextUntil(".title").filter("p").map((_, el) => $(el).text().trim()).get().filter(Boolean).join(" ");
  const place = field("地點");
  const title = $(".concert-title.hidden-xs").first().text().replace(/\s+/g, " ").trim()
    || $("title").text().replace(/\s*[-–]\s*Hong Kong Sinfonietta.*$/i, "").trim();
  if (!place || !title) return [];
  const locations: Record<string,string> = { 香港大會堂: "香港大会堂", 香港文化中心: "香港文化中心", 元朗劇院: "元朗剧院", 香港中文大學: "香港中文大学" };
  const venueKey = Object.keys(locations).find((name) => place.startsWith(name));
  // Only publish documented Hong Kong venues; no local-time assumption for an overseas tour.
  if (!venueKey && !place.startsWith("香港")) return [];
  const priceText = field("票價").replace(/(?:HK)?\$/gi, "HK$");
  const markedPrices = new Map([...priceText.matchAll(/([*^])\s*(HK\$[^*^;；]*)/g)]
    .map(([, marker, price]) => [marker, price.trim()]));
  const program: ProgramItem[] = [];
  $(".concert-content-wrap table").filter((_, el) => $(el).prev().text().trim() === "節目")
    .find("tr").each((_, row) => {
      const cells = $(row).children("td");
      if (cells.length === 2 && cells.eq(1).text().trim()) program.push({
        composer: cells.eq(0).text().trim() || undefined, title: cells.eq(1).text().trim(), confidence: "official",
      });
    });
  const events: Listing[] = [];
  const calendar = dates.find(".concert-table").text().replace(/\s+/g, " ");
  for (const row of calendar.matchAll(/(\d{4})年(\d{1,2})月(\d{1,2})日\s*[(（][^）)]+[)）]([^年]*?)(?=\d{4}年|$)/g)) {
    const times = [...row[4].matchAll(/\b(1[0-2]|[1-9])(?::([0-5]\d))?\s*(am|pm)\b\s*([*^]?)/gi)];
    // A trailing marker can apply to several times joined by “&”.
    const lastTime = times.at(-1);
    const sharedMarker = times.slice(0, -1).every((time) => !time[4]) ? lastTime?.[4] : undefined;
    for (const time of times) {
      const hour = Number(time[1]) % 12 + (time[3].toLowerCase() === "pm" ? 12 : 0);
      const price = markedPrices.size ? markedPrices.get(time[4] || sharedMarker || "") : priceText;
      events.push({ sourceRecordId: sourceUrl, sourceUrl, title, start: startTime(row[1],row[2],row[3],hour,time[2] || "00"),
        venue: venueKey ? locations[venueKey] : place, hall: venueKey ? place.slice(venueKey.length).trim() || undefined : undefined,
        price: price || undefined, program });
    }
  }
  return events;
}
