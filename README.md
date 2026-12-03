# LiveIndex 🏠🗺️

> 免费开源的成都小区宜居指数地图 —— 搜一个小区，看它的「硬性成本指数」；通勤指数在路上。

## 现状（M1）

- 🗺️ **全成都小区清单**：来自 OpenStreetMap 开放数据（`pnpm run crawl:osm` 爬取）+ 安居客补充，地图聚合渲染、全市搜索、点选查看
- 💰 **硬性成本指数**：**已带低置信度基线**——物业费来自安居客公开小区页（`pnpm run crawl:fees`，标记 `公开页面` 来源），众包提交可覆盖修正；满 30 条样本全市分位指数自动点亮
- 🤝 **众包流程**：详情卡「补充数据」直达预填 Issue；`data/contributions.jsonl` + 构建管线合并（优先级：众包 > 房源页基线 > 无数据）
- 🎨 三套动漫风主题（默认：薄荷奶盖）
- 📊 高德免费配额的本地调用统计（状态栏 + 设置面板）
- 🚀 GitHub Actions CI + Pages 部署工作流已就绪

## 快速开始

前置：Node.js ≥ 18（任一 Node 18+ 与 npm / pnpm 均可）

```bash
pnpm install         # 或 npm install
pnpm run crawl:osm   # 爬取 OSM 小区清单（产物已随仓库提交，可跳过）
pnpm run crawl:fees  # 爬取安居客费用基线（产物已随仓库提交，可跳过；断点续跑）
pnpm run build:data  # OSM + 安居客基线 + 众包贡献 → public/data/chengdu.json
pnpm dev             # 打开 http://localhost:5173
```

其他命令：

```bash
pnpm test           # 指数计算 + 坐标转换单元测试
pnpm build          # 类型检查 + 生产构建（产物在 dist/）
```

## 高德地图 Key 配置

地图使用[高德开放平台](https://console.amap.com) JS API（个人开发者免费配额，当前 150,000 次/日）：

1. 复制 `.env.example` 为 `.env.local`
2. 填入你的 JS API Key（**Web端(JS API)** 类型）
3. 重启 dev server

排障：

- 若地图加载失败，确认 Key 类型为「Web端(JS API)」、控制台域名白名单包含 `localhost`
- 默认使用 JS API **1.4.15**（仅需 Key）；如需 2.0，在 `.env.local` 设置 `VITE_AMAP_VERSION=2.0` 并填写安全密钥 `VITE_AMAP_SECURITY_CODE`
- 页面展示的调用量为**浏览器本地统计**，精确配额以高德控制台为准

## 部署到 GitHub Pages

1. 仓库 Settings → Pages → Source 选 **GitHub Actions**
2. Settings → Secrets and variables → Actions 添加 `VITE_AMAP_KEY`
3. 推送到 `main`：`deploy-pages.yml` 自动构建发布
4. 记得把 `src/config.ts` 与 Issue 模板里的 `REPO_URL` 换成真实仓库地址

## 费用基线爬取说明（安居客）

`pnpm run crawl:fees` 从安居客移动端公开小区页抓取物业费基线（robots.txt 允许通用抓取，脚本限速访问）。**注意**：高频请求会触发 58 反爬网关（图形验证码，IP 级）。脚本自带断点续跑与封锁识别；被拦时会打印解锁指引：

1. 在浏览器打开 `https://m.anjuke.com/cd/xiaoqu/` 完成一次验证码，冷却几分钟后续跑
2. 或从浏览器 F12 复制 Cookie，用 `ANJUKE_COOKIE="..." pnpm run crawl:fees` 注入会话
3. 或等数小时后用慢速档续跑：`ANJUKE_DELAY=8 pnpm run crawl:fees`（间隔约 15–28 秒）

相关环境变量：`ANJUKE_MAX`（单次详情抓取上限，默认 800）、`ANJUKE_DELAY`（间隔倍率）、`ANJUKE_COOKIE`（会话注入）。

## 指数口径

### 硬性成本指数（越高越省）

```
H = 物业费(元/㎡·月) × 面积(默认 90㎡) + 车位月租 + 车位管理费    （元/月）
```

- H ≤ 全市 P10 → 10 分；H ≥ P90 → 0 分；中间线性
- 数据不足的小区不参与分位池；**费用样本 < 30 条时不打分**（避免小样本失真），只展示绝对支出
- 指数是**相对排名**，不是绝对结论；口径、样本量全程在详情卡可见

### 通勤指数（M2 计划）

选定上班地点后计算地铁 / 驾车 / 电瓶车通勤时间：≤20 分钟满分，≥60 分钟 0 分，并高亮 20 / 30 / 60 分钟通勤圈。

## 数据与众包

```
scripts/crawl-osm.ts          → data/raw-osm/chengdu.json    OSM 住宅区清单（WGS-84 → GCJ-02）
scripts/crawl-fees-anjuke.ts  → data/raw-fees/anjuke.jsonl   安居客小区页费用基线（断点续跑）
data/contributions.jsonl      → 众包费用提交（每行一条，见 CONTRIBUTING.md，优先级最高）
scripts/build-data.ts         → public/data/chengdu.json    合并 + 全市统计，随仓库发布
```

- 小区清单与坐标：© OpenStreetMap contributors（ODbL）
- 费用基线：安居客公开小区页（低置信度 `confidence 0.45`，可能过时；页面标注来源，欢迎通过 Issue 修正）
- 众包提交：可查证来源的提交覆盖基线（每条带来源与时间）
- 想更全的小区清单（含区县/板块划分）？在高德控制台再建一个 **Web服务** 类型的 Key 跑 `scripts/crawl-amap.ts`（规划中）即可增强
- 设计全貌见 [DESIGN.md](DESIGN.md)，参与方式见 [CONTRIBUTING.md](CONTRIBUTING.md)

## 项目结构

```
src/
  components/    地图（聚合渲染）/ 搜索 / 详情卡 / 设置 / 图例
  state/         用户设置（localStorage 持久化）
  amap/          高德 JS API 加载器
  quota/         配额本地统计
  scoring.ts     指数计算（与数据管线、测试共享）
  coords.ts      WGS-84 → GCJ-02 坐标转换
  styles/        三主题样式
scripts/         数据管线（爬取 / 构建 / 测试）
data/            原始数据与众包贡献
public/data/     构建产物（随仓库发布，Pages 直接可用）
```

## 路线图

- [x] M0 原型：高新区演示数据 + 硬性成本指数 + 三主题
- [x] M1 全城：OSM 全市小区清单 + 全市搜索 + 众包流程 + CI/Pages
- [ ] M1.5 众包启动：首批真实费用数据（从你开始！）
- [ ] M2 通勤指数：目的地 + 地铁/驾车/电瓶车 + 通勤圈着色
- [ ] M3 发布：数据打磨、动漫风插画、上线推广

## 参与贡献

发现数据问题或想补充小区费用？见 [CONTRIBUTING.md](CONTRIBUTING.md)——30 秒就能提交一条。

## 许可证

- 代码：MIT
- 数据：ODbL 1.0（含 © OpenStreetMap 派生数据与众包贡献）
- 地图底图与路线规划：© 高德开放平台（免费配额），适用其平台条款
