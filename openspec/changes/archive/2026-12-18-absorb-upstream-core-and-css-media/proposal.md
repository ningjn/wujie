# Proposal

## Why

当前 Vue3-only 分支已对齐 v2.1.1，与 Tencent/wujie 的 `upstream/master`（`775fb90`）分叉：上游在 v2.1.1 之后又合入了 13 个核心修复（#1129 ~ #1164），尚未发版，本分支一个都没有。直接合并会恢复已移除的框架并覆盖本地增强，需要按契约选择性移植；开放 PR #1168 的 `media` 丢失问题也适合与上游入口样式修复一起处理。

基线复核（2026-12-18）：上游 master 仍为 `775fb90`；这 13 个提交合入于 v2.1.1 打标签（2026-11-23）之后，npm 上发布的 2.1.1 不含它们；PR #1168 仍为 open，PR #1170 已关闭未合入。

## What Changes

- 移植上游截至 `775fb90` 的 13 个尚未吸收的核心修复及配套单测（上游新增 14 个单测文件）：相对资源地址（包括 `innerHTML`、`srcset`）、路由同步与历史状态、脚本 ignore、CSS fragment URL、模板基准地址、文档事件及事件时间戳。
- 吸收入口 `<link media>` 修复与 PR #1168：入口外链、内联 `<style>` 及插件 `cssBeforeLoaders/cssAfterLoaders` 生成的样式保留 `media`；因加载失败或被忽略而回退为 `<link>` 时，该 `<link>`（按 href 重建）同样保留 `media`。
- `effect.ts` 的 CSS 去重查找域回到上游写法。2026-12-17 的真实浏览器并排实测表明，本地显式取渲染根的写法在运行时与上游等价（iframe 文档上的查询会被路由到渲染根），按「同功能修改优先官方版」的同步策略收敛；本地的失败重试与销毁后空值守卫保留。
- 保持本地 CSS 去重行为、失败后重试、空模板准备、重复渲染契约（2026-12-17 归档）、Vue 3 封装和卸载清理不回退，并为交叉路径补回归测试。
- **不吸收 PR #1170** 的 `srcset` 按逗号无条件拆分：`a.png,b.png` 为一个合法的含逗号 URL；补符合浏览器行为的测试。
- 不合并上游 Vue 2/React/Angular 包与示例、双语文档或本地 OpenSpec 工作流文件；本变更不改包版本或发布流程。
- 不处理上游同样尚未修复的缺陷（2026-12-17 在本分支真实浏览器里复现过），它们不属于「吸收上游」：非保活重建模式下离开后同步参数残留、预加载失败后同名 `startApp` 持续失败、预加载的保活应用进入时误发 `deactivated`、保活应用首次进入 `activated` 触发两次、同一 tick 内离开并重进同名应用后总线通信失效、路由参数含 `http` 子串时回退被误判为整页跳转、子应用读到的 `innerWidth` 是快照、入口含空 `<style>` 时请求主应用页面。

## Capabilities

### New Capabilities

- `relative-resource-urls`：子应用 DOM、模板和 `srcset` 的相对资源地址补全与原生候选解析语义。
- `route-sync`：同步路由时无损保留主应用查询参数及 `history.state`，并正确处理前进后退与 prefix。
- `script-loading`：忽略脚本的加载优先级及脚本请求行为。
- `document-events`：代理文档事件派发与事件时间戳的一致性。

### Modified Capabilities

- `styles-loading`：入口及插件插入的 CSS 保留 `media`（回退为 `<link>` 时亦然），CSS URL fragment 不应被误重写，同时维持现有去重与失败回退规则。
- `app-rendering`：模板中基准地址不可用时仍能继续解析和渲染，空模板准备与重复渲染契约不变。

## Impact

- 核心包：`packages/wujie-core/src/{common,entry,iframe,plugin,shadow,sync,template,utils}.ts`；`effect.ts` 的去重查找域收敛为上游写法；相关单测（含移植上游 14 个单测文件并按 Vue3-only 目录调整）与浏览器集成测试。
- `shadow.ts` 已于 2026-12-17 重构（treewalker 位置、渲染根内只保留一个 html）：上游 f44011e 与 PR #1168 的改动须落在该结构上。
- Vue3-only 包、示例与其依赖/锁文件原则上保持不变；仅在上述核心行为确需适配现有 Vue 3 集成用例时修改相关测试。
- 不新增公开配置；新增或修正 DOM、路由、样式与脚本运行期的对外行为。
