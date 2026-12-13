import assert from "node:assert/strict";
import { parseHongKongPhil, readLcsdConcerts, selectLcsdConcerts, parseSinfoniettaDetail } from "./hong-kong";

const concert = '<div class="new-hl-event">'
  + '<a class="new-hl-event__title" href="/sc/concert/test">音乐会</a>'
  + '<div class="new-hl-event__date">2026年12月18日（星期五）7:30pm<br>2026年12月19日（星期六）12:00pm</div>'
  + '<div class="new-hl-event__venue-txt">香港文化中心音乐厅</div>'
  + '<div class="new-hl-event__prog-item"><div class="new-hl-event__txt--bold"><style>td { color: red }</style>莫扎特</div>'
  + '<div class="new-hl-event__prog-text">第四十交响曲</div></div></div>';
const season = parseHongKongPhil(concert + concert.replace("香港文化中心音乐厅", "德国柏林爱乐音乐厅"), "https://www.hkphil.org/sc/concert");
assert.deepEqual(season.events.map((event) => event.start.toISOString()), ["2026-12-18T11:30:00.000Z", "2026-12-19T04:00:00.000Z"]);
assert.equal(season.events[0].program[0].composer, "莫扎特");
assert.equal(season.events[0].hall, "音乐厅");

const recital = '<event id="1"><cat2>inc4sc1</cat2><venueid>87510008</venueid><titlec>鋼琴獨奏會</titlec>'
  + '<predateC>11/12/2026 (五) 19:30;12/12/2026 (六) 14:30, 19:30</predateC>'
  + '<pricec>$300</pricec><urlc>javascript:void(0)</urlc></event>';
const venues = new Map([["87510008", { venue: "香港大会堂", hall: "音乐厅" }], ["50110014", { venue: "香港文化中心" }]]);
const records = readLcsdConcerts("<events>" + recital + recital.replace("鋼琴獨奏會", "爵士鋼琴獨奏會")
  + recital.replace("87510008", "50110014").replace("<titlec>", "<presenterorgc>测试乐团</presenterorgc><titlec>") + "</events>", venues);
const hall = selectLcsdConcerts(records, { venueIds: ["87510008"] });
assert.equal(selectLcsdConcerts(records, { presenter: "测试乐团" }).events[0].venue, "香港文化中心");
assert.equal(hall.events.length, 3);
assert.equal(hall.events[0].price, "HK$300");
assert.equal(new URL(hall.events[0].sourceUrl).searchParams.get("id"), "1");
assert.equal(hall.events[2].start.toISOString(), "2026-12-12T11:30:00.000Z");
assert.throws(() => readLcsdConcerts("<html/>", venues));
const shows = parseSinfoniettaDetail('<title>双簧管 - Hong Kong Sinfonietta</title><div class="concert-sidebar"><div class="dates">'
  + '<span class="title">日期及時間:</span><div class="concert-table">2027年2月14日 (星期日) 2:30pm &amp; 5pm</div>'
  + '<span class="title">地點:</span><p>香港大會堂音樂廳</p></div></div>', "https://hksl.org/zh-hant/concert/test/");
assert.deepEqual(shows.map(x => x.start.toISOString()), ["2027-02-14T06:30:00.000Z", "2027-02-14T09:00:00.000Z"]);
const ballet = parseSinfoniettaDetail('<div class="concert-title hidden-xs">胡桃夾子</div><div class="concert-sidebar"><div class="dates">'
  + '<span class="title">日期及時間:</span><div class="concert-table"><p>2026年12月12日 (星期六)<br>2:30pm &amp; 7:30pm*</p>'
  + '<p>2026年12月13日 (星期日)<br>3pm* &amp; 7:30pm^</p></div>'
  + '<span class="title">地點:</span><p>香港文化中心大劇院</p><span class="title">票價:</span><p>*$400, $260; ^$320, $180</p></div></div>',
  "https://hksl.org/zh-hant/concert/test-ballet/");
assert.deepEqual(ballet.map((event) => event.price), ["HK$400, HK$260", "HK$400, HK$260", "HK$400, HK$260", "HK$320, HK$180"]);
console.log("Hong Kong season and venue parser tests passed.");
