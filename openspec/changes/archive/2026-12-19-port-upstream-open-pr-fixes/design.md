# Design

## Context

动机见 proposal.md。上游 master 仍是 `775fb90`，本分支（`1207c8d`）已吸收其全部核心修复与 PR #1168。本次移植的开放 PR 头提交如下，日后上游合并时按此逐个核对差异：

| 分组 | PR | 头提交 | 改动文件（packages/wujie-core 下） |
|---|---|---|---|
| 事件总线 | #1171 | `b2f530e` | `src/event.ts`、`__test__/unit/event.test.ts` |
| 事件总线 | #1184 | `033b1f1` | `src/event.ts`、`__test__/unit/event.test.ts` |
| 事件总线 | #1185 | `2761298` | `src/event.ts`、`__test__/unit/event-leak.test.ts` |
| 资源加载 | #1173 | `db2442f` | `src/entry.ts`、`__test__/unit/asset-cache.test.ts` |
| 资源加载 | #1180 | `3d46919` | `src/entry.ts`、`__test__/unit/asset-cache.test.ts` |
| 资源加载 | #1174 | `6ea1d93` | `src/entry.ts`、`__test__/unit/external-scripts.test.ts` |
| 过滤规则 | #1175 | `a1b0a07` | `src/plugin.ts`、`__test__/unit/plugin.test.ts` |
| CSS loader | #1178 | `66b9bb6` | `src/plugin.ts`、`__test__/unit/plugin-loader.test.ts` |
| CSS loader | #1183 | `50a9585` | `src/plugin.ts`、`__test__/unit/plugin.test.ts` |
| 路由同步 | #1172 | `75f5ed6` | `src/sync.ts`、`__test__/unit/sync-url-query.test.ts` |
| 路由同步 | #1176 | `33002c8` | `src/sync.ts`、`__test__/unit/sync-href-jump.test.ts` |
| 路由同步 | #1182 | `6e16457` | `src/utils.ts`、`__test__/unit/get-sync-url.test.ts` |
| 内联样式 | #1179 | `7932ebc` | `src/entry.ts`、`__test__/unit/embedded-css-content.test.ts` |
| 模板 | #1181 | `1d17cf9` | `src/template.ts`、`__test__/unit/template.test.ts` |

立项前在仓库外的临时副本上做过两组实测（主仓库未动）：

- 只放入这 14 个 PR 的回归用例、源码保持不变：新增用例中 35 条失败，分布在 12 个套件——问题在本分支上确实存在。
- 把 14 个 PR 全部叠加上去：53 套件 / 426 用例全绿（含本地新增的测试）。其中 #1178 与 #1183 改同一个函数、#1174 与 #1180 改同一段，需要合并；另有三处只是两个 PR 往同一测试文件的同一位置追加用例。

## Goals / Non-Goals

**Goals:**

- 把 14 个 PR 的修复与回归用例成对移植，本地与上游的内容界限清楚，便于日后对照。
- 补全 #1185 的缺口，使无界实际会产生的销毁顺序也被覆盖。
- 为 #1176 补一条真实浏览器集成用例：它导致的「回退后子应用消失」是灾难性的，而 jsdom 无法完整复刻。

**Non-Goals:**

- 不吸收 #1187（维护者的超集重构），也不吸收 #1177（已被覆盖）。
- 不改 `shadow.ts`、`iframe.ts`、`effect.ts`。
- 不处理上游同样未修的其它缺陷（见 proposal.md 的范围外清单）。

## Decisions

### D1：按 PR 逐个移植，测试先行

每个分组先放入该组 PR 的回归用例并确认它们对当前实现失败，再移植源码。上游用例原样保留；本分支补充的用例（#1185 的补全、#1176 的集成用例）放在独立的本地测试文件里，不混进上游文件，同步上游时容易区分。

### D2：#1185 的补全——每个实例独立建表

#1185 原实现把 `$clear` 改为只清实例自己持有的监听表、`$destroy` 只在全局记录仍指向这张表时才删除。但它的构造函数仍然取全局表里已有的对象：

```
  new EventBus(id)  -->  this.eventObj = appEventObjMap.get(id) ?? {}   // 与旧实例同一个对象
  ...
  oldBus.$destroy() -->  $clear 清 this.eventObj（= 新实例的那张表） --> 新监听全丢
                         再把全局记录删掉
```

无界的 `destroy()` 是 `deleteWujieById` → `await unmount()` → … → `bus.$destroy()`，新实例完全可能在这个 await 期间创建。补全为构造函数直接建一张新表并替换全局记录（`this.eventObj = {}; appEventObjMap.set(id, this.eventObj)`，不再 `$clear()` 旧表）。实测两种顺序都通过，新实例不继承旧监听，#1185 自带的用例也通过。

### D3：改到同一处的 PR 合并方式

- #1178 与 #1183 都改默认 CSS loader 的相对地址处理：采用 #1178 的 `url()` 正则与回调，再串上 #1183 的字符串形式 `@import` 处理。
- #1174 与 #1180 都改 `fetchAssets` 的失败分支：三者叠加时由三方合并自动处理（#1180 先套用，#1174 后套用）。
- 测试文件里两个 PR 在同一位置追加用例（`event.test.ts` 的 #1171 与 #1184、`asset-cache.test.ts` 的 #1173 与 #1180）：双方用例都保留，`asset-cache.test.ts` 的导入行合并。

### D4：#1179、#1181 与本地增强并存

这两个 PR 的补丁与本地已改过的 `getEmbedHTML`、`template.ts` 冲突，手工并入：

- #1179：两处 `replace(symbol, 字符串)` 改为函数形式的替换；本地「内容为空时回退为 `<link>`」的分支保持不变，同样受益。
- #1181：在采集样式之前判断 `disabled` 属性，命中则返回补全了 `href` 的原始 link 标签，不进入内联流程。

### D5：#1176 的真实浏览器用例

jsdom 用例只验证「没有调用替换渲染函数」。集成用例在宿主里让子应用把路由同步成含 `http` 的路径，主应用推进一条历史记录后用浏览器回退，断言子应用容器里仍是 `wujie-app`、没有多出 iframe。回退用页面内的 `history.back()`，它与用户按浏览器后退是同一条路径；puppeteer 14.4.1 的 `page.goBack()` 在这个页面上同样能驱动 `popstate`（实施时实测，更正了最初「不触发 popstate」的说法）。注册在 `page.on("console")` 这类监听器一律在 `afterEach` 移除。

### D6：#1187 留待上游合并后再处理

#1187 是 #1168、#1177、#1179、#1181 的超集（标签属性交给浏览器解析、`<style>`/`<link>` 由 DOM 构造再序列化）。实测叠加后功能等价，但需要替换现有的 #1168 版本并适配 5 条本地测试的精确字符串断言。现在吸收 #1179 与 #1185 的同组小修复，不影响将来切换到 #1187。

## Risks / Trade-offs

- [上游 PR 未合并，之后可能变化] → 设计文档记录头提交；上游合并时用 `git diff upstream/pr/<n> <合并提交>` 核对。
- [#1185 的补全与上游 PR 不同] → 若上游合并的是原样实现，本分支保留补全，并把该场景反馈给上游。
- [#1184 改变了原有行为]原先首个异常会中止整个派发] → 属于有意的修复，由规范约束。异常仍被记录。
- [#1181 让禁用的 link 留在渲染根] → 它不进入内联与去重流程，子应用启用后由浏览器原生加载，入口里这类 link 很少。
- [上游 PR 自身留下的小缺口] → 按同步策略不在本地偏离，列为回馈上游的候选：#1183 的 `importReg` 不识别大写 `@IMPORT`（`/^data:/` 同样只匹配小写）；#1174 让脚本 HTTP 错误的日志不再带 `response`；#1172 没有同步更新 `updateSearch` 的说明注释。
- [集成用例的时序敏感] → 不依赖等待时间，只依赖浏览器回退事件本身；本地提交前重复运行确认稳定。

## Migration Plan

单次代码提交生效，无配置或数据迁移；回滚方式为 revert 对应提交。
