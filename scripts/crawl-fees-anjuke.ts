import { appendFileSync, existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';

/**
 * 安居客（移动端 SEO 页）费用爬取 v2 —— M1.5 低置信度基线。
 *
 * 反爬经验（2026-12 实测）：
 * - 58 集团 antibot 网关：高频请求后返回含 @@xxzlGatewayUrl 的壳页，
 *   跟随跳转是图形验证码（IP 级）。解法：浏览器人工访问解锁，或注入会话 Cookie。
 * - robots.txt 对通用抓取为 Allow: /，本脚本以温和速率访问公开 SEO 页。
 *
 * 断点续跑：
 * - data/raw-fees/anjuke-catalog.json  小区清单（id/名称/区县），列表阶段完成后复用
 * - data/raw-fees/anjuke.jsonl         详情记录，逐条落盘
 * - 启动时剔除「无费用无坐标」的无效旧记录（壳页受害者），只保留有效数据
 *
 * 环境变量：
 * - ANJUKE_MAX    单次运行详情抓取上限（默认 800，避免长时间连续请求）
 * - ANJUKE_COOKIE 注入浏览器会话 Cookie（人工解锁后从 F12 复制，格式 k=v; k=v）
 */

const UA =
  'Mozilla/5.0 (iPhone; CPU iPhone OS 17_5 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.5 Mobile/15E148 Safari/604.1';
const OUT_DIR = 'data/raw-fees';
const JSONL_PATH = `${OUT_DIR}/anjuke.jsonl`;
const CATALOG_PATH = `${OUT_DIR}/anjuke-catalog.json`;
const MAX = Number(process.env.ANJUKE_MAX ?? 800);
const ANJUKE_COOKIE = process.env.ANJUKE_COOKIE ?? '';

/** 触发反爬后 58 网关壳页的特征 */
const BLOCK_MARKERS = ['@@xxzlGatewayUrl', 'callback.58.com/antibot'];

const DISTRICTS: [string, string][] = [
  ['gaoxin', '高新区'],
  ['gaoxinxi', '高新西区'],
  ['chenghua', '成华区'],
  ['wuhou', '武侯区'],
  ['jinjiang', '锦江区'],
  ['qingyang', '青羊区'],
  ['jinniu', '金牛区'],
  ['tianfuxinqu', '天府新区'],
  ['longquanyi', '龙泉驿区'],
  ['pidu', '郫都区'],
  ['wenjiang', '温江区'],
  ['xindu', '新都区'],
  ['shuangliu', '双流区'],
  ['jianyang', '简阳市'],
  ['dongbuxinqu', '东部新区'],
  ['dujiangyan', '都江堰市'],
  ['qingbaijiang', '青白江区'],
  ['jintang', '金堂县'],
  ['pengzhou', '彭州市'],
  ['chongzhou', '崇州市'],
  ['xinjin', '新津区'],
  ['qionglai', '邛崃市'],
  ['dayi', '大邑县'],
  ['pujiang', '蒲江县'],
  ['chengdouzhoubian', '成都周边'],
];

interface ListingRec {
  id: string;
  name: string;
  district: string;
  businessArea: string | null;
  address: string | null;
  propertyFee: number | null;
  parkingFee: number | null;
  parkingInfo: string | null;
  builtYear: number | null;
  lng: number | null;
  lat: number | null;
  ok: boolean;
  fetchedAt: string;
}

interface Catalog {
  savedAt: string;
  complete: boolean;
  items: { id: string; name: string; district: string }[];
}

class BlockedError extends Error {
  constructor() {
    super('触发安居客反爬网关（58 antibot）');
  }

  blockedHint(): string {
    return [
      '解锁方法（任选其一）：',
      '1. 在本机浏览器打开 https://m.anjuke.com/cd/xiaoqu/ 并完成验证码，等几分钟冷却后重跑 pnpm run crawl:fees',
      '2. 浏览器解锁后，F12 → Network 任一请求 → 复制 Cookie 请求头，设为环境变量 ANJUKE_COOKIE 再重跑',
      '3. 等待数小时冷却后重跑（脚本会以更慢速率继续）',
    ].join('\n');
  }
}

const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));
/** ANJUKE_DELAY：请求间隔倍率（>1 更慢，用于封锁冷却后的谨慎抓取） */
const DELAY_MULT = Math.max(1, Number(process.env.ANJUKE_DELAY ?? 1));
const polite = () => sleep((1800 + Math.random() * 1700) * DELAY_MULT);

function headers(): Record<string, string> {
  const h: Record<string, string> = {
    'User-Agent': UA,
    Accept: 'text/html,application/xhtml+xml',
    'Accept-Language': 'zh-CN,zh;q=0.9',
  };
  if (ANJUKE_COOKIE) h.Cookie = ANJUKE_COOKIE;
  return h;
}

async function fetchText(url: string, tries = 2): Promise<string | null> {
  for (let i = 0; i < tries; i++) {
    try {
      const r = await fetch(url, { headers: headers(), redirect: 'follow', signal: AbortSignal.timeout(30_000) });
      if (r.status === 200) {
        const t = await r.text();
        if (BLOCK_MARKERS.some((m) => t.includes(m))) throw new BlockedError();
        return t;
      }
      console.log(`    HTTP ${r.status} @ ${url}`);
    } catch (e) {
      if (e instanceof BlockedError) throw e;
      console.log(`    ${(e as Error).message} @ ${url}`);
    }
    if (i < tries - 1) await sleep(2500 + Math.random() * 2500);
  }
  return null;
}

function field(html: string, key: string): string | null {
  const re = new RegExp(
    `<span class="base-info-key"[^>]*>${key}</span><span class="base-info-value"[^>]*>([^<]*)</span>`,
  );
  const m = html.match(re);
  return m ? m[1].trim() : null;
}

function parseList(html: string): Map<string, string> {
  const out = new Map<string, string>();
  for (const m of html.matchAll(/<a href="https:\/\/m\.anjuke\.com\/cd\/community\/(\d+)\/">([^<]+)<\/a>/g)) {
    out.set(m[1], m[2].trim());
  }
  return out;
}

function parseDetail(html: string, id: string, name: string, district: string): ListingRec {
  const feeText = field(html, '物业费');
  const propertyFee = feeText ? Number(feeText.match(/([\d.]+)/)?.[1] ?? Number.NaN) : null;
  const yearText = field(html, '竣工时间');
  const builtYear = yearText ? Number(yearText.match(/(\d{4})/)?.[1] ?? Number.NaN) : null;
  const coord = html.match(/lng=([\d.]+)&amp;lat=([\d.]+)/) ?? html.match(/lng=([\d.]+)&lat=([\d.]+)/);
  const parkingFeeText = html.match(/(?:车位月租|车位费|停车费)[^0-9<]{0,8}(\d+(?:\.\d+)?)\s*元/);
  return {
    id,
    name,
    district,
    businessArea: field(html, '所属商圈'),
    address: field(html, '小区地址'),
    propertyFee: Number.isFinite(propertyFee as number) ? (propertyFee as number) : null,
    parkingFee: parkingFeeText ? Number(parkingFeeText[1]) : null,
    parkingInfo: field(html, '停车位'),
    builtYear: Number.isFinite(builtYear as number) ? (builtYear as number) : null,
    lng: coord ? Number(coord[1]) : null,
    lat: coord ? Number(coord[2]) : null,
    ok: true,
    fetchedAt: new Date().toISOString().slice(0, 10),
  };
}

/** 读取历史记录：剔除「无费用无坐标」的壳页受害者，返回有效记录 */
function loadValid(): ListingRec[] {
  if (!existsSync(JSONL_PATH)) return [];
  const valid: ListingRec[] = [];
  for (const line of readFileSync(JSONL_PATH, 'utf8').split(/\r?\n/)) {
    if (!line.trim()) continue;
    try {
      const rec = JSON.parse(line) as ListingRec;
      if (rec.propertyFee != null || rec.lng != null || rec.parkingFee != null) valid.push(rec);
    } catch {
      /* 坏行丢弃 */
    }
  }
  return valid;
}

function loadCatalog(): Catalog | null {
  if (!existsSync(CATALOG_PATH)) return null;
  try {
    return JSON.parse(readFileSync(CATALOG_PATH, 'utf8')) as Catalog;
  } catch {
    return null;
  }
}

async function main(): Promise<void> {
  mkdirSync(OUT_DIR, { recursive: true });

  // ── 整理历史：只留有效记录 ──
  const valid = loadValid();
  if (existsSync(JSONL_PATH)) {
    const all = readFileSync(JSONL_PATH, 'utf8').split(/\r?\n/).filter((l) => l.trim()).length;
    writeFileSync(JSONL_PATH, valid.map((r) => JSON.stringify(r)).join('\n') + (valid.length ? '\n' : ''));
    console.log(`历史整理：${all} 条中保留 ${valid.length} 条有效记录`);
  }
  const done = new Set(valid.map((r) => r.id));

  // ── 小区清单（复用未完成的目录需要重跑列表页；完整目录直接用） ──
  let catalog = loadCatalog();
  if (!catalog || !catalog.complete) {
    const items = new Map<string, { id: string; name: string; district: string }>();
    for (const r of valid) items.set(r.id, { id: r.id, name: r.name, district: r.district });
    if (catalog) for (const it of catalog.items) items.set(it.id, it);
    console.log(`列表阶段：从 ${items.size} 个已知小区开始补全…`);
    try {
      for (const [slug, cname] of DISTRICTS) {
        for (let page = 1; page <= 40; page++) {
          const url =
            page === 1
              ? `https://m.anjuke.com/cd/xiaoqu-${slug}/`
              : `https://m.anjuke.com/cd/xiaoqu-${slug}-p${page}/`;
          const html = await fetchText(url);
          if (html == null) break;
          const pageItems = parseList(html);
          let fresh = 0;
          for (const [id, name] of pageItems) {
            if (!items.has(id)) {
              items.set(id, { id, name, district: cname });
              fresh++;
            }
          }
          if (pageItems.size === 0 || fresh === 0) break;
          await polite();
        }
        console.log(`清单：${cname}，累计 ${items.size}`);
        if (items.size > 6000) break;
      }
      catalog = { savedAt: new Date().toISOString(), complete: true, items: [...items.values()] };
      writeFileSync(CATALOG_PATH, JSON.stringify(catalog));
      console.log(`✔ 清单完成：${items.size} 个小区 → ${CATALOG_PATH}`);
    } catch (e) {
      // 被拦截：保存部分清单，退出等待人工解锁
      if (e instanceof BlockedError) {
        catalog = { savedAt: new Date().toISOString(), complete: false, items: [...items.values()] };
        writeFileSync(CATALOG_PATH, JSON.stringify(catalog));
        console.log(`⛔ 列表阶段即被拦截（已保存 ${items.size} 个已知小区）`);
        console.log(e.blockedHint());
        process.exit(2);
      }
      throw e;
    }
  } else {
    console.log(`清单复用：${catalog.items.length} 个小区（${catalog.savedAt.slice(0, 10)}）`);
  }

  // ── 详情阶段 ──
  let count = 0;
  let feeCount = valid.filter((r) => r.propertyFee != null).length;
  /** 连续「无费用且无坐标」的记录数：安居客软限流会返回 200 但剥掉数据字段的残页 */
  let emptyStreak = 0;
  try {
    for (const { id, name, district } of catalog.items) {
      if (count >= MAX) {
        console.log(`达到单次上限 ${MAX}，解锁/冷却后再续跑`);
        break;
      }
      if (done.has(id)) continue;
      const url = `https://m.anjuke.com/cd/community/${id}/`;
      const html = await fetchText(url);
      let rec: ListingRec;
      if (html == null) {
        rec = {
          id, name, district, businessArea: null, address: null,
          propertyFee: null, parkingFee: null, parkingInfo: null, builtYear: null,
          lng: null, lat: null, ok: false, fetchedAt: new Date().toISOString().slice(0, 10),
        };
      } else {
        rec = parseDetail(html, id, name, district);
      }
      appendFileSync(JSONL_PATH, JSON.stringify(rec) + '\n');
      done.add(id);
      count++;
      if (rec.propertyFee != null) feeCount++;
      const isEmpty = rec.propertyFee == null && rec.lng == null && rec.parkingInfo == null;
      emptyStreak = isEmpty ? emptyStreak + 1 : 0;
      if (emptyStreak >= 10) {
        console.log(`⛔ 连续 ${emptyStreak} 条返回无费用无坐标的残页（软限流），提前收工`);
        console.log(`本次已抓 ${count} 条，有效费用累计 ${feeCount} 条（断点已保存，冷却后可续跑）`);
        console.log(
          [
            '提示：残页通常在连续请求约 1700 次后出现；',
            '1. 等数小时冷却后重跑 pnpm run crawl:fees（脚本会从断点继续）',
            '2. 或注入会话 Cookie：ANJUKE_COOKIE="..." pnpm run crawl:fees',
          ].join('\n'),
        );
        process.exit(2);
      }
      if (count % 20 === 0) {
        console.log(`进度 ${count}/${catalog.items.length}：最新 ${name} 物业费=${rec.propertyFee ?? '—'}（累计费用 ${feeCount} 条）`);
      }
      await polite();
    }
  } catch (e) {
    if (e instanceof BlockedError) {
      console.log(`⛔ 抓取 ${count} 条后被拦截（累计有效费用记录 ${feeCount} 条，断点已保存）`);
      console.log(e.blockedHint());
      process.exit(2);
    }
    throw e;
  }
  console.log(`✔ 本次完成：新增 ${count} 条，有效费用记录 ${feeCount} 条 → ${JSONL_PATH}`);
}

// 给 BlockedError 附上人工解锁指引（见类定义）

main().catch((e: Error) => {
  console.error(`✖ 爬取中断：${e.message}（断点已保存，可直接续跑）`);
  process.exit(1);
});
