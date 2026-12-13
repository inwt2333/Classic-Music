import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { resolve } from "node:path";
import {
  extractPolytProgram,
  mapPolytLocation,
  mapPolytTicketStatus,
  parsePolytRecommendList,
  parsePolytShowList,
  isPolytClassicalConcert,
} from "./poly-theatre";

async function main() {
  assert.equal(isPolytClassicalConcert({ name: "经典电影金曲交响音乐会", category: "音乐会", subCategory: "交响乐/管弦乐" }), false);
  assert.equal(isPolytClassicalConcert({ name: "理查德·克莱德曼钢琴音乐会", category: "音乐会", subCategory: "其他" }), false);
  assert.equal(isPolytClassicalConcert({ name: "拉威尔弦乐四重奏", category: "其他", subCategory: "其他" }), true);
  assert.equal(isPolytClassicalConcert({ name: "钢琴家的人生", category: "戏剧", subCategory: "其他" }), false);
  assert.deepEqual(mapPolytLocation({ name: "【柳州站】钢琴演奏会", place: "广西文化艺术中心", city: "城中" },
    { venueName: "柳州市李宁体育馆" }, { city: "南宁", venue: "广西文化艺术中心" }),
    { city: "柳州", venue: "柳州市李宁体育馆", hall: undefined });
  assert.deepEqual(mapPolytLocation({ name: "交响音乐会", place: "深圳音乐厅", city: "" },
    { venueName: "演奏大厅" }, { city: "深圳", venue: "深圳音乐厅" }),
    { city: "深圳", venue: "深圳音乐厅", hall: "演奏大厅" });
  const fixtureDir = resolve(process.cwd(), "scripts/fixtures/poly-theatre-wuhan");
  const list = parsePolytRecommendList(await readFile(resolve(fixtureDir, "list-page1.json"), "utf8"));

  assert.equal(list.total, 15);
  assert.equal(list.products.length, 15);
  const phantom = list.products.find((product) => product.productId === "9218700");
  assert.ok(phantom, "列表应包含剧院魅影");
  assert.equal(phantom!.name, "英文原版音乐剧《剧院魅影》武汉站", "应剥离[武汉]城市前缀");
  assert.equal(phantom!.category, "音乐剧");
  assert.equal(phantom!.place, "武汉琴台大剧院");
  const fanren = list.products.find((product) => product.productId === "9479000");
  assert.equal(fanren!.subCategory, "交响乐/管弦乐");

  const project = JSON.parse(await readFile(resolve(fixtureDir, "project-9218700.json"), "utf8"));
  const shows = parsePolytShowList(JSON.stringify({ code: "200", data: project.shows }));
  assert.equal(shows.length, 14);
  assert.equal(shows[0].showId, "15907500");
  assert.equal(shows[0].happenAt.toISOString(), "2026-08-27T11:30:00.000Z");
  assert.ok(shows[0].priceTiers.length >= 4, "场次应带票价档");
  assert.ok(shows[0].priceTiers.every((price, index) => index === 0 || price > shows[0].priceTiers[index - 1]));

  assert.equal(mapPolytTicketStatus({ showStatusName: "售票中" }), "on-sale");
  assert.equal(mapPolytTicketStatus({ showStatusName: "已售罄" }), "sold-out");
  assert.equal(mapPolytTicketStatus({ showStatusName: "停售" }), "off-sale");
  assert.equal(mapPolytTicketStatus({ showStatusName: "未开售" }), "pre-sale");
  assert.equal(mapPolytTicketStatus({ showStatusName: "" }), undefined);

  assert.deepEqual(extractPolytProgram({ introduces: null }), []);
  assert.deepEqual(extractPolytProgram(project.detail), [], "无 introduces 内容时返回空而非报错");

  const fanrenProject = JSON.parse(await readFile(resolve(fixtureDir, "project-9479000.json"), "utf8"));
  assert.ok(fanrenProject.detail.productName.includes("凡人修仙传"));

  console.log("Poly theatre parser tests passed.");
}

main().catch((error) => {
  console.error(error);
  process.exitCode = 1;
});
