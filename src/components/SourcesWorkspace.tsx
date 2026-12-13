import { ArrowLeft, BookOpenText, Building2, CalendarPlus, CircleAlert, ExternalLink, MapPin, Music, Rss } from "lucide-react";
import { useEffect, useMemo, useState, type ReactNode } from "react";
import BrandLogo from "./BrandLogo";
import { loadEventIndex, loadSourceStats, loadFeedIndex, type SourceStats, type FeedIndex } from "../data";
import { sourceCoverUrl, sourceProfiles, type SourceProfile } from "../source-profiles";
type SourceStatus = SourceStats["sources"][number];
const references = [
  { title: "Bach Digital", label: "第三勃兰登堡协奏曲 · 作品编号与配器", work: "work_000007" },
  { title: "波恩贝多芬故居", label: "第九交响曲 · 创作年代与作品档案", work: "work_000002" },
  { title: "新莫扎特全集", label: "第四十交响曲 · 总谱与乐章目录", work: "work_000004" },
  { title: "Köchel 作品目录", label: "第三十九交响曲 · 作品身份与创作年代", work: "work_mozart_k543" },
  { title: "洛杉矶爱乐作品导赏", label: "《波莱罗》· 配器与创作背景", work: "work_000022" },
  { title: "德沃夏克作品目录", label: "第三弦乐五重奏 · B.180", work: "work_auto_6d4dbac5b0715b89" },
  { title: "马勒基金会", label: "第一交响曲 · 乐章与版本", work: "work_000038" },
  { title: "Boosey & Hawkes 出版目录", label: "乐队协奏曲 · 时长与配器", work: "work_000039" },
  { title: "Tchaikovsky Research", label: "第六交响曲 · 编号与结构", work: "work_000041" },
  { title: "Bru Zane 法国浪漫音乐资料库", label: "《帕凡舞曲》· 作品背景", work: "work_000063" },
  { title: "Bach.de 作品目录", label: "《哥德堡变奏曲》· 作品编号与初版", work: "work_000008" },
  { title: "Tchaikovsky Research", label: "第一钢琴协奏曲 · 创作、修订与配器", work: "work_000017" },
  { title: "洛杉矶爱乐作品导赏", label: "拉赫玛尼诺夫第二交响曲 · 创作与主题", work: "work_000021" },
  { title: "吕贝克音乐学院布拉姆斯研究所", label: "第一交响曲 · 手稿和作品档案", work: "work_000025" },
  { title: "洛杉矶爱乐作品导赏", label: "西贝柳斯小提琴协奏曲 · 创作与乐章", work: "work_000044" },
];

export default function SourcesWorkspace() {
  const [feeds, setFeeds] = useState<FeedIndex>();
  const [snapshot, setSnapshot] = useState<SourceStats>();
  const [index, setIndex] = useState<Awaited<ReturnType<typeof loadEventIndex>>>();
  const [now, setNow] = useState(Date.now);
  const stats = useMemo(() => {
    if (!snapshot || !index || !index.events.every((event) => event.sourceIds?.length)) return snapshot;
    const counts = new Map<string, number>();
    let total = 0;
    for (const event of index.events) {
      if (Date.parse(event.startTime) < now) continue;
      total++;
      for (const id of new Set(event.sourceIds)) counts.set(id, (counts.get(id) ?? 0) + 1);
    }
    return {
      ...snapshot,
      events: { ...snapshot.events, total },
      sources: snapshot.sources.map((source) => ({ ...source, upcomingCount: counts.get(source.id) ?? 0 })),
    };
  }, [snapshot, index, now]);
  const [error, setError] = useState("");
  const [feedError, setFeedError] = useState(false);
  const profileId = new URLSearchParams(window.location.search).get("sources");
  const activeProfile = sourceProfiles.find((profile) => profile.id === profileId);
  const activeCategory = profileId === "knowledge" ? "knowledge" : profileId === "venues" ? "venue" : "orchestra";

  useEffect(() => {
    if (profileId === "knowledge") return;
    const refresh = () => setNow(Date.now());
    const timer = window.setInterval(refresh, 60_000);
    window.addEventListener("focus", refresh);
    loadEventIndex().then(setIndex).catch(() => setError("实时场数暂时无法更新，显示最近采集结果。"));
    loadSourceStats().then(setSnapshot).catch(() => setError("收录统计暂时无法载入。"));
    loadFeedIndex().then(setFeeds).catch(() => setFeedError(true));
    return () => {
      window.clearInterval(timer);
      window.removeEventListener("focus", refresh);
    };
  }, [profileId]);

  const statuses = useMemo(
    () => new Map((stats?.sources || []).map((source) => [source.id, source])),
    [stats],
  );
  return (
    <main className="source-workspace">
      <header className="app-header source-page-header">
        <div className="brand-block">
          <BrandLogo />
          <div><strong>古典乐演出日历</strong><span>数据来源</span></div>
        </div>
        <a className="header-link" href={activeProfile ? directoryUrl(activeProfile.category === "venue" ? "venues" : "orchestras") : import.meta.env.BASE_URL} title={activeProfile ? "返回数据来源" : "返回演出日历"}>
          <ArrowLeft size={15} />
          {activeProfile ? "返回数据来源" : "返回演出日历"}
        </a>
      </header>

      <section className="source-page">
        {(error || feedError) && activeCategory !== "knowledge" && <div className="source-page-error" role="alert">
          <CircleAlert size={18} />{error || "日历订阅暂时无法加载。"}<button onClick={() => location.reload()}>重新加载</button>
        </div>}
        {activeProfile ? (
          <SourceProfileDetail profile={activeProfile} source={statuses.get(activeProfile.sourceId)} feedPath={feeds?.sources[activeProfile.sourceId]?.path} loading={!stats && !error} />
        ) : (
          <SourceDirectory
            feeds={feeds}
            statuses={statuses}
            stats={stats}
            activeCategory={activeCategory}
          />
        )}
      </section>
    </main>
  );
}

function SourceDirectory({
  feeds,
  statuses,
  stats,
  activeCategory,
}: {
  feeds?: FeedIndex;
  statuses: Map<string, SourceStatus>;
  stats?: SourceStats;
  activeCategory: SourceProfile["category"] | "knowledge";
}) {
  const activeProfiles = sourceProfiles.filter((profile) => profile.category === activeCategory);
  const [calendarCity, setCalendarCity] = useState("");
  return (
    <>
      <header className="source-page-intro">
        <div>
          <h1>数据来源</h1>
        </div>
        {stats && activeCategory !== "knowledge" ? (
          <dl>
            <div><dt>信息来源</dt><dd>{stats.sources.length}</dd></div>
            <div><dt>本页机构</dt><dd>{activeProfiles.length}</dd></div>
            <div><dt>全国待演</dt><dd>{stats.events.total}</dd></div>
          </dl>
        ) : null}
      </header>

      {stats && activeCategory !== "knowledge" ? (
        <details className="snapshot-status">
          <summary>数据更新于 {formatTimestamp(stats.generatedAt)} · {stats.sources.filter((source) => source.ok).length}/{stats.sources.length} 正常</summary>
          <aside className="source-stats-card" aria-label="运行状态">
          <span><small>上次采集待确认</small><strong>{stats.events.byQuality["needs-review"] ?? 0} 场</strong></span>
          <span><small>知识库</small><strong>{stats.knowledge.publishedWorks} 部作品 · {stats.knowledge.publishedComposers} 位作曲家</strong></span>
          </aside>
        </details>
      ) : null}

      <nav className="source-directory-tabs" aria-label="数据来源类型">
        <a className={activeCategory === "orchestra" ? "active" : ""} href="?sources=orchestras">
          <Music size={17} />
          <span><strong>乐团</strong><small>{sourceProfiles.filter((profile) => profile.category === "orchestra").length} 个来源</small></span>
        </a>
        <a className={activeCategory === "venue" ? "active" : ""} href="?sources=venues">
          <Building2 size={17} />
          <span><strong>场馆</strong><small>{sourceProfiles.filter((profile) => profile.category === "venue").length} 个来源</small></span>
        </a>
        <a className={activeCategory === "knowledge" ? "active" : ""} href="?sources=knowledge">
          <BookOpenText size={17} /><span><strong>知识库</strong><small>{references.length} 条资料</small></span>
        </a>
      </nav>

      {feeds && activeCategory !== "knowledge" && <details className="directory-feeds">
        <summary><CalendarPlus size={16} />订阅演出日历</summary>
        <div className="source-subscribe-links">
          <a href={`${import.meta.env.BASE_URL}data/feeds/all.ics`}><CalendarPlus size={15} />全部城市日历</a>
          <select aria-label="选择订阅城市" value={calendarCity} onChange={(event) => setCalendarCity(event.target.value)}>
            <option value="">选择城市</option>
            {Object.keys(feeds.cities).sort((a,b) => a.localeCompare(b,"zh-CN")).map((city) => <option key={city}>{city}</option>)}
          </select>
          {calendarCity && <a href={feedUrl(feeds.cities[calendarCity])}><CalendarPlus size={15} />订阅{calendarCity}日历</a>}
          <a href={`${import.meta.env.BASE_URL}data/feeds/changes.rss.xml`} target="_blank" rel="noreferrer"><Rss size={15} />数据变更 RSS</a>
        </div>
      </details>}

      {activeCategory === "knowledge" ? (
        <section className="reference-grid" aria-label="知识库资料来源">
          {references.map((reference) => (
            <a key={reference.work} href={`?work=${reference.work}`}>
              <BookOpenText size={20} /><strong>{reference.title}</strong>
              <span>{reference.label}</span><small>查看作品与原始出处 →</small>
            </a>
          ))}
        </section>
      ) : (
        <SourceGroup title={activeCategory === "orchestra" ? "乐团" : "场馆"}
          icon={activeCategory === "orchestra" ? <Music size={18} /> : <Building2 size={18} />}
          category={activeCategory} statuses={statuses} />
      )}

    </>
  );
}

function SourceGroup({ title, icon, category, statuses }: {
  title: string;
  icon: ReactNode;
  category: SourceProfile["category"];
  statuses: Map<string, SourceStatus>;
}) {
  const profiles = sourceProfiles.filter((profile) => profile.category === category);
  const [query, setQuery] = useState(() => new URLSearchParams(location.search).get("find") ?? "");
  const [upcomingOnly, setUpcomingOnly] = useState(() => new URLSearchParams(location.search).has("live"));
  const filterParams = new URLSearchParams();
  if (query) filterParams.set("find", query);
  if (upcomingOnly) filterParams.set("live", "1");
  const search = filterParams.toString();
  useEffect(() => {
    const url = new URL(location.href);
    const params = new URLSearchParams(search);
    params.set("sources", url.searchParams.get("sources") || "1");
    url.search = params.toString();
    history.replaceState(history.state, "", url);
  }, [search]);
  const term = query.trim().toLocaleLowerCase();
  const matches = profiles.filter((profile) => {
    const status = statuses.get(profile.sourceId);
    return (!upcomingOnly || Boolean(status?.upcomingCount)) &&
      term.split(/\s+/).every((part) => (profile.city + profile.name + (status?.name ?? "")).toLocaleLowerCase().includes(part));
  }).sort((a, b) => a.city.localeCompare(b.city, "zh-CN") || a.name.localeCompare(b.name, "zh-CN"));
  return (
    <section className={`source-group ${category}`}>
      <header><span>{icon}</span><div><h2>{title}</h2><small>{matches.length} / {profiles.length} 家机构</small></div></header>
      <div className="directory-tools"><input className="source-directory-search" type="search" aria-label="查找来源" placeholder="按城市或机构名称查找" value={query} onChange={(event) => setQuery(event.target.value)} />
        <label><input type="checkbox" checked={upcomingOnly} onChange={(event) => setUpcomingOnly(event.target.checked)} />只看有演出的机构</label>
      </div>
      <div className="source-card-list">
        {matches.map((profile) => <SourceCard key={profile.id} profile={profile} search={search} source={statuses.get(profile.sourceId)} />)}
        {!matches.length && <p role="status">没有匹配的机构。<button onClick={() => { setQuery(""); setUpcomingOnly(false); }}>清除条件</button></p>}
      </div>
    </section>
  );
}

function SourceCard({ profile, source, search }: { profile: SourceProfile; source?: SourceStatus; search: string }) {
  const displayedCount = source?.upcomingCount ?? source?.normalizedCount ?? source?.eventCount ?? "—";
  return (
    <article className="source-card">
      <a href={`?sources=${encodeURIComponent(profile.id)}${search ? `&${search}` : ""}`} aria-label={`查看${profile.name}介绍`}>
        {profile.coverImage && <div className="source-card-cover" aria-hidden="true" style={{ backgroundImage: `url("${sourceCoverUrl(profile.coverImage)}")`, backgroundPosition: profile.coverPosition }} />}
        <div className="source-card-body">
          <div><small>{profile.city}</small><h3>{profile.name}</h3></div>
          <strong>
            {displayedCount}<small>场</small>
          </strong>
        </div>
      </a>
    </article>
  );
}

function SourceProfileDetail({ profile, source, loading, feedPath }: { profile: SourceProfile; source?: SourceStatus; loading: boolean; feedPath?: string }) {
  const officialUrl = profile.officialUrl || source?.url;
  return (
    <article className="source-profile">
      <div className="source-profile-hero" style={{ backgroundImage: `url("${sourceCoverUrl(profile.coverImage)}")`, backgroundPosition: profile.coverPosition }}>
        <div className="source-profile-identity">
          {profile.logoUrl
            ? <img className={profile.logoAppearance === "light" ? "source-logo-light" : undefined} data-source-logo={profile.id} src={profile.logoUrl} alt="" onError={(event) => { event.currentTarget.hidden = true; }} />
            : <strong className="source-profile-mark">{sourceMark(profile.name)}</strong>}
          <span>{profile.category === "orchestra" ? "乐团与主办机构" : "演出场馆"}</span>
          <h1>{profile.name}</h1>
          <p><MapPin size={14} />{profile.city}</p>
        </div>
      </div>
      <div className="source-profile-content">
        <section>
          <h2>{profile.category === "orchestra" ? "乐团介绍" : "场馆介绍"}</h2>
          <div className="source-profile-description">
            {[profile.description, ...profile.details].map((paragraph, index) => <p key={index}>{paragraph}</p>)}
          </div>
        </section>
        <dl className="source-profile-stats">
          <div><dt>当前收录</dt><dd>{loading ? "…" : source ? `${source.upcomingCount ?? source.normalizedCount ?? source.eventCount} 场` : "暂无统计"}</dd></div>
          <div><dt>所在城市</dt><dd>{profile.city}</dd></div>
        </dl>
      </div>
      {source?.upcomingCount === 0 && <p role="status">目前没有收录近期演出。</p>}
      {Boolean(source?.upcomingCount) && <a className="source-official-link" href={`?source=${encodeURIComponent(profile.sourceId)}`}><Music size={16} />查看近期演出</a>}
      {officialUrl ? <a className="source-official-link" href={officialUrl} target="_blank" rel="noreferrer"><ExternalLink size={16} />{profile.id.startsWith("poly-") ? "保利票务" : profile.id.endsWith("-lcsd") ? "康文署节目表" : "进入官方网站"}</a> : null}
      {feedPath && <a
        className="source-official-link"
        href={feedUrl(feedPath)}
      >
        <CalendarPlus size={16} />订阅该来源的演出日历
      </a>}
    </article>
  );
}

function directoryUrl(destination: string) {
  const params = new URLSearchParams(location.search);
  params.set("sources", destination);
  return "?" + params.toString();
}

function feedUrl(path: string) {
  // Some published filenames contain literal percent escapes.
  return import.meta.env.BASE_URL + "data/" + path.split("/").map(encodeURIComponent).join("/");
}

function formatTimestamp(value: string | null) {
  if (!value) return "暂无";
  return new Intl.DateTimeFormat("zh-CN", {
    year: "numeric", month: "2-digit", day: "2-digit", hour: "2-digit", minute: "2-digit", hour12: false,
  }).format(new Date(value));
}

function sourceMark(name: string) {
  const marks: Record<string, string> = {
    "上海交响乐团": "上交",
    "苏州交响乐团": "苏交",
    "中国交响乐团": "国交",
    "中国爱乐乐团": "中国爱乐",
    "上海爱乐乐团": "上爱",
    "广州交响乐团": "广交",
    "深圳交响乐团": "深交",
    "浙江交响乐团": "浙交",
    "上海东方艺术中心": "东艺",
    "凯迪拉克·上海音乐厅": "上海音乐厅",
    "国家大剧院": "NCPA",
    "上海大剧院": "上大",
    "北京音乐厅": "北京音乐厅",
    "中山公园音乐堂": "中山音乐堂",
    "星海音乐厅": "星海",
    "深圳音乐厅": "深圳音乐厅",
    "西安音乐厅": "西安音乐厅",
    "哈尔滨音乐厅": "哈尔滨音乐厅",
  };
  return marks[name] || name.slice(0, 5);
}
