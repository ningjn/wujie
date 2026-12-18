# Design

## Context

见 proposal.md。当前分支以 Vue 3 为唯一封装，已对齐 v2.1.1。`upstream/master` 截至 `775fb90` 对核心包的变更涉及 `common/entry/iframe/plugin/shadow/sync/template/utils`（13 个提交，均晚于 v2.1.1 打标签），并附带 14 个单测文件；部分提交与本地 `effect/entry/shadow/sync` 的改动路径交叉。直接合并会恢复已移除的框架并覆盖本地增强，因此以行为及测试为单位移植，而非将上游文件整体覆盖或直接 cherry-pick。

本地现状（2026-12-18）：

- 主规范已有 styles-loading、app-rendering、document-proxy。其中 app-rendering 于 2026-12-17 合并了 4 项重复渲染相关要求（元素补丁落在最终留在 DOM 的元素上、渲染根内只有一个 html 等）。
- `shadow.ts` 于 2026-12-17 重构：`renderTemplateToHtml` 的逐元素补丁（treewalker）排在「补齐 head/body → replaceHeadAndBody 或赋值」之后；`renderTemplateToShadowRoot` 追加新 html 前用 `removeStaleHtmlRoots` 清掉旧 html。`processCssLoaderForTemplate` 与上游一致。
- `effect.ts` 相对上游有三处差异：销毁后的空值守卫（本地独有）、显式取渲染根的去重查找域、一处等价的局部变量写法。后两处在运行时与上游等价：`iframe.contentDocument` 上的 `querySelectorAll` 会被 `patchDocumentEffect` 安装在 `Document.prototype` 上的 getter 经 `proxyDocument` 路由到渲染根（2026-12-17 真实浏览器并排实测）。
- 单测基线为 34 套件 / 216 用例，覆盖率可正常统计。

新行为详见本变更下对应 delta。

## Goals / Non-Goals

**Goals:**

- 移植 13 个尚未吸收的核心修复及上游配套单测，保持本地现有渲染根一致性、失败重试、空模板准备及 Vue 3 封装契约。
- 对上游 PR #1168 进行适配性吸收，并为 `srcset` 带逗号 URL 建立符合浏览器语义的回归保护。
- 把与上游运行时等价的本地差异收敛回官方写法，减少后续同步的冲突面。
- 每一行为组先验证红灯再做最小移植，相关测试和全量测试绿灯后才进入下一组。

**Non-Goals:**

- 不变更 `wujie-vue3` 的公有 API、包版本、锁文件、工作流或主应用其他框架支持。
- 不移植 PR #1170（已关闭未合入）的 `split(",")` 实现，不引入上游多框架示例、国际化文档。
- 不处理上游同样尚未修复的缺陷（清单见 proposal.md 的 What Changes）。

## Decisions

### D1：按行为组对照上游提交与本地实现

在 `HEAD` 上逐组参考上游提交及对应单测移植。同一段代码的取舍沿用本仓库的同步策略：本地修改与上游功能相同，以上游为准；本地独有的增强（空模板准备、失败重试、渲染根内只保留一个 html、Vue 3 封装的卸载清理），保留，只移植上游新增的行为。优先顺序：相对地址与模板、脚本与样式、路由、事件。这允许分组回归。替代方案是直接 merge/cherry-pick，风险是恢复多框架文件及覆盖本地增强。

### D2：相对资源地址复用上游统一属性映射，保留原生 srcset 候选规则

参考上游 `relativeUrlAttrMap` 和 `getAbsoluteSrcset`，覆盖动态赋值与 `innerHTML` 子树；使用 `new URL` 解析相对路径，对仅 fragment 与 data URL 保持原语义。上游初始扫描器对 `a.png,b.png` 整体解析为一个 URL；Chromium 实测请求 `/app/a.png,b.png`。PR #1170 将其拆成两条 URL，改变浏览器语义，因此不移植其补丁，反而为单 URL 加回归用例。模板 `baseURI` 缺失时采用上游安全回退，保留本地空模板准备流程。

上游 f44011e 同时删除 `shadow.ts` 中 `renderTemplateToHtml` treewalker 内的相对地址处理（改由统一的元素属性表处理）。本地的 treewalker 位置是 2026-12-17 修复的一部分，主规范 app-rendering 的「重复渲染后最终元素获得元素补丁」「重复渲染保留内联事件编译与相对地址绝对化」两项要求依赖它。移植时只删 treewalker 循环体里的相对地址几行，不动它与「补齐 head/body → replaceHeadAndBody 或赋值」的先后关系。

### D3：CSS 去重查找域回到上游写法，贯通 media 的全部入口

去重查找域：`effect.ts` 改回只查 sandbox iframe 文档，`findStylesByCssHref` 的参数类型收回为 `Document | null`。运行时该查询经 `proxyDocument` 落在 sandbox 持有的渲染根上（shadow-root 模式是 `sandbox.shadowRoot`，降级模式是 `sandbox.document`），行为不变；未归档变更 2026-11-15-fix-css-dedupe-real-realm-lookup 对 styles-loading 的要求（查找域由系统持有的渲染根身份决定、不依赖插入点的根查询推断）对官方写法同样成立。收敛后 `effect.ts` 相对上游只剩销毁后空值守卫一处差异。本地的失败后清除空占位、同地址重试行为不变。

media：以上游 #1159 为入口，`StyleObject` → `getExternalStyleSheets` → `processCssLoader` → `getEmbedHTML` 传递 `media`，并在成功内联时设置 `<style media>`。失败或 ignore 分支：本地回退输出的是按 href 重建的 `<link>`（转义并绝对化、无去重标记）；上游 #1159 只在成功内联的 `<style>` 上写 `media`，回退分支不带。本变更让回退的 `<link>` 也带上原 `<link>` 的 `media`，避免打印样式等条件在回退后丢失。结合 PR #1168 透传内联 `<style>` 和 cssBefore/cssAfter 插件样式的 media；无条件时省略属性。默认 CSS loader 的 `url(#id)` 修复按上游独立移植。

### D4：主应用 URL 更新最小化，文档事件按原监听位置派发

参考上游路由修复，仅改写所属子应用查询参数，`replaceState` 传入现有 `window.history.state`；保留本地 href 跳转和空模板守卫。事件按 `patchDocumentEffect` 原监听分派到主文档、ShadowRoot 或降级文档，原生保留 `dispatchEvent` 返回值；跨 realm 的 `timeStamp` 用每个事件独立缓存保证多次读取稳定。

### D5：ECC 分层适用性

本项目为 TypeScript/JavaScript 浏览器库，没有 Java/Spring 的 HTTP Control、Service Component、POJO Entity，故不新建虚假的三层。对应职责是：核心规则（`utils/template/entry`）→ sandbox/DOM 编排（`iframe/shadow/sync`）→ Vue 3 适配器（保持不变）。一次请求/交互的数据流：Vue 3 主应用 → wujie-vue3 → 核心 startApp → 沙箱及 iframe → 渲染根资源和路由；变更仅作用于核心包。

## Risks / Trade-offs

- [上游代码依赖多框架测试或重写本地补丁] → 对照单个行为移植；按 Vue3-only 目录调整测试并运行回归。
- [移植 f44011e 时破坏重复渲染契约] → 该提交删除 treewalker 内的相对地址处理，而 treewalker 的位置是 2026-12-17 修复的一部分；移植后 `rerender-patch-consistency` 单测与 `rerender` 集成用例必须保持通过。
- [媒体条件在 CSS 失败回退时丢失] → 测试成功、失败与 ignore 三个分支，断言回退的 `<link>` 带有与原 `<link>` 相同的 media。
- [jsdom 夹具缺少运行时的原型补丁] → 本仓库 2026-12-17 刚因此出过一次假阳性。`effect.ts` 回到上游写法后，去重是否命中取决于 `patchDocumentEffect` 安装的查询路由；夹具须复刻该路由并加元断言（经 iframe 文档能查到渲染根内的样式），无法复刻的场景改由浏览器集成用例覆盖。
- [jsdom 与浏览器 srcset 解析不一致] → 除纯函数测试外使用 Puppeteer 验证无空白逗号 URL 的浏览器请求行为。

## Migration Plan

变更只修改浏览器库行为，无数据迁移；合并前先重建 `esm` 产物（宿主应用使用该产物），再运行核心全量单测、Vue3-only 浏览器集成测试、类型检查及双包 prepack，确认发行包可构建；回滚通过撤销该变更的代码提交完成。版本号与发布由后续独立决策处理。
