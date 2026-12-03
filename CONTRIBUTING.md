# 参与 LiveIndex 🏠

谢谢你想帮忙！LiveIndex 的核心瓶颈是**小区费用数据**（物业费 / 车位费），这类数据没有权威开放源，完全靠大家众包。贡献门槛很低：

## 方式一：补充小区费用数据（最需要 ⭐）

1. 在网页上找到那个小区，点开详情卡，点「补充这个小区的数据」——会自动带上小区名开一个预填好的 Issue
2. 填写：物业费（必填）、车位月租 / 车位管理费（选填）、数据来源（必填，如物业公示、缴费单）
3. 维护者审核后，把数据写入 `data/contributions.jsonl` 并重新构建发布

### 数据要求

- 必须来自可查证的来源（公示牌、缴费单、官网、正规平台页面），不接受「听说」
- 一个小区一个 Issue；同一小区有更新数据时提交新 Issue，**新数据覆盖旧数据**
- 提交即代表你同意数据以 ODbL 许可进入本项目数据库

## 方式二：纠错

小区位置不对、名称有误、费用过时 → 用「数据纠错」Issue 模板。

## 方式三：贡献代码

- Node.js ≥ 18，`pnpm install && pnpm dev`
- 提交前请跑 `pnpm test && pnpm run build`
- PR 请保持小而聚焦

## 维护者流程（合并贡献）

把审核通过的 Issue 转成 `data/contributions.jsonl` 里的一行：

```json
{"name":"××花园","district":"高新区","propertyFee":1.8,"parkingMonthly":300,"parkingMgmt":100,"confidence":0.8,"source":{"type":"user","date":"2026-12","ref":"issue#5"}}
```

字段说明：

| 字段 | 必填 | 说明 |
|---|---|---|
| name | ✅ | 小区名，需与 OSM 清单一致（构建时会报告未匹配项） |
| district | | 区县 |
| propertyFee | ✅ | 物业费 元/㎡·月 |
| parkingMonthly / parkingMgmt | | 车位月租 / 车位管理费 元/月 |
| confidence | | 0–1，默认 0.7 |
| source.type | ✅ | `user`（用户提交）或 `listing`（公开页面） |
| source.date | ✅ | 数据时间 YYYY-MM |
| source.ref | | 来源引用，如 issue#5 |

然后 `pnpm run build:data` 重新生成静态数据、提交 PR。费用样本满 30 条后全市分位指数自动激活。

## 许可证

- 代码：MIT
- 数据：ODbL 1.0（小区清单与坐标来自 © OpenStreetMap contributors，众包费用并入同一数据库）
