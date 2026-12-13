import type { ConcertEvent, ProgramItem } from "../../src/types";
import { extractLines, parseHarbinMaitixProgram, sliceProgramSection } from "./harbin-maitix";

export type PolytProduct = {
  productId: string;
  name: string;
  category: string;
  subCategory: string;
  place: string;
  city?: string;
  minPrice?: number;
  maxPrice?: number;
  showTimeText: string;
};

export function parsePolytRecommendList(raw: string): { total: number; products: PolytProduct[] } {
  const parsed = JSON.parse(raw) as {
    code?: string;
    errors?: string[];
    data?: { total?: number; records?: Array<Record<string, any>> };
  };
  if (parsed.code !== "200" || !parsed.data) {
    throw new Error(`保利推荐接口 ${parsed.code ?? "unknown"}：${parsed.errors?.[0] ?? "请求失败"}`);
  }
  if (!Array.isArray(parsed.data.records)) throw new Error("保利演出目录缺少 records");
  const records = parsed.data.records;
  const products = records
    .map((record) => ({
      productId: String(record.productId ?? record.id ?? ""),
      // 列表名带「[武汉]」城市前缀，展示时去掉。
      name: String(record.productNameShort ?? "").replace(/^\[[^\]]+\]\s*/, "").trim(),
      category: String(record.categoryName ?? ""),
      subCategory: String(record.subCategoryName ?? ""),
      place: String(record.placeCname ?? ""),
      city: String(record.cityName ?? "").trim(),
      minPrice: Number(record.minPrice) || undefined,
      maxPrice: Number(record.maxPrice) || undefined,
      showTimeText: String(record.productShowTime ?? ""),
    }))
    .filter((product) => product.productId);
  return { total: Number(parsed.data.total ?? products.length), products };
}

export function isPolytClassicalConcert(product: Pick<PolytProduct, "name" | "category" | "subCategory">) {
  if (/影视|电影|动画|动漫|游戏音乐|流行|演唱会|歌友会|轻音乐|克莱德曼/.test(product.name)) return false;
  if (product.category === "歌剧") return true;
  if (!["音乐会", "其他", "艺术活动"].includes(product.category)) return false;
  if (/脱口秀|摇滚|电音派对|爵士|久石让|宫崎骏|烛光|大师班|工作坊/.test(product.name)) return false;
  return (product.category === "音乐会" && /交响乐|管弦乐|室内乐|合唱/.test(product.subCategory))
    || (product.category === "音乐会" && /(?:钢琴|小提琴|大提琴)(?:音乐会|演奏会)/.test(product.name))
    || /交响|管弦|爱乐乐团|室内乐|独奏|协奏曲|四重奏|三重奏|艺术歌曲|合唱团|管风琴|新年音乐会|古典音乐|贝多芬|莫扎特|巴赫|肖邦|柴可夫斯基/.test(product.name);
}

export function mapPolytLocation(
  product: Pick<PolytProduct, "name" | "place" | "city">,
  show: Pick<PolytShow, "venueName">,
  source: { city: string; venue: string },
) {
  const showVenue = show.venueName?.trim() || "";
  const productPlace = product.place.trim();
  const cityInShow = /^([\u4e00-\u9fff]{2,8}?)市/.exec(showVenue)?.[1];
  const cityInVenue = cityInShow || /^([\u4e00-\u9fff]{2,8}?)市/.exec(productPlace)?.[1];
  const usesSpecificVenue = Boolean(cityInShow && cityInShow !== source.city && !showVenue.startsWith(productPlace));
  const city = product.city && !/^(城中|滨海新|浑南|市辖区|市区)$/.test(product.city)
    ? product.city
    : cityInVenue || /(?:【|\[)([^】\]]{2,8})(?:站|场)(?:】|\])/.exec(product.name)?.[1] || source.city;

  return {
    city,
    venue: usesSpecificVenue ? showVenue : productPlace || source.venue,
    hall: usesSpecificVenue || !showVenue || showVenue === productPlace ? undefined : showVenue,
  };
}

export type PolytShow = {
  showId: string;
  happenAt: Date;
  venueName?: string;
  showStatusName?: string;
  priceTiers: number[];
};

export function parsePolytShowList(raw: string): PolytShow[] {
  const parsed = JSON.parse(raw) as {
    code?: string;
    errors?: string[];
    data?: { showInfoDetailList?: Array<Record<string, any>> };
  };
  if (parsed.code !== "200" || !parsed.data) {
    throw new Error(`保利场次接口 ${parsed.code ?? "unknown"}：${parsed.errors?.[0] ?? "请求失败"}`);
  }
  const records = Array.isArray(parsed.data.showInfoDetailList) ? parsed.data.showInfoDetailList : [];
  return records
    .map((show) => ({
      showId: String(show.showId ?? ""),
      happenAt: new Date(Number(show.happenTime)),
      venueName: show.venueName ? String(show.venueName) : undefined,
      showStatusName: show.showStatusName ? String(show.showStatusName) : undefined,
      priceTiers: [...new Set(
        (Array.isArray(show.ticketPriceList) ? show.ticketPriceList : [])
          .map((price) => Number(price.price))
          .filter((price) => Number.isFinite(price) && price > 0),
      )].sort((left, right) => left - right),
    }))
    .filter((show) => show.showId && !Number.isNaN(show.happenAt.getTime()));
}

export function mapPolytTicketStatus(show: Pick<PolytShow, "showStatusName">): ConcertEvent["ticketStatus"] {
  const status = (show.showStatusName ?? "").trim();
  if (/售罄|售完/.test(status)) return "sold-out";
  if (/停售|已结束|下架/.test(status)) return "off-sale";
  if (/未开售|待开售|预售/.test(status)) return "pre-sale";
  if (/售票中|销售中/.test(status)) return "on-sale";
  return undefined;
}

export function extractPolytProgram(detail: { introduces?: unknown; projectDesp?: unknown }): ProgramItem[] {
  const sections = Array.isArray(detail.introduces) ? (detail.introduces as Array<Record<string, any>>) : [];
  const html = sections
    .map((section) => String(section?.introduceContent ?? section?.content ?? section?.text ?? ""))
    .join("\n");
  if (html.trim()) return parseHarbinMaitixProgram(sliceProgramSection(extractLines(html)));
  if (typeof detail.projectDesp !== "string") return [];
  const lines = extractLines(detail.projectDesp);
  const section = sliceProgramSection(lines);
  // Full descriptions can also include biographies and sales policies.
  return section === lines ? [] : parseHarbinMaitixProgram(section);
}
