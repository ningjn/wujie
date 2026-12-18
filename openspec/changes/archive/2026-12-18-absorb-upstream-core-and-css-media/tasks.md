# Tasks

## 1. 资源地址与模板规则（核心底层）

- [x] 1.1 先为子应用资源属性、`innerHTML` 子树及 `srcset` 候选补测试，再移植上游 #1140、#1162 在 `common.ts`、`utils.ts`、`iframe.ts` 的相对地址处理；可参照上游单测 `relative-url-attrs.test.ts`、`utils-helpers.test.ts`（#1139）。`shadow.ts` 同步删除 `renderTemplateToHtml` treewalker 循环体里的相对地址处理，但必须保持 2026-12-17 之后的结构：treewalker 仍排在「补齐 head/body → replaceHeadAndBody 或赋值」之后，`removeStaleHtmlRoots` 不变。增加 `a.png,b.png` 作为单个 URL 的浏览器语义断言，明确不引入 PR #1170；验证：新增用例、`rerender-patch-consistency`（含「再次渲染保留内联事件编译与相对地址绝对化」）与 `pnpm --dir packages/wujie-core run test:unit --runInBand` 退出码 0。
- [x] 1.2 先补基准地址缺失时非空模板不崩溃的失败用例，再移植上游 #1133 在 `template.ts` 的安全回退（可参照上游单测 `template.test.ts`），保留本地空模板守卫；验证：`template`、`empty-template-render-root` 相关用例与全量单测退出码 0。

## 2. 脚本与样式规则（核心底层）

- [x] 2.1 为 ignore + async/defer 脚本先写失败用例，再移植上游 #1135 在 `entry.ts` 的 ignore 优先级修复（可参照上游单测 `external-scripts.test.ts`）；验证：忽略脚本不被拉取、普通 async/defer 不回退，相关用例和全量单测退出码 0。
- [x] 2.2 为 CSS `url(#id)` 原样保持先补用例，再移植上游 #1137 在 `plugin.ts` 的修复（可参照上游单测 `plugin-loader.test.ts`）；验证：本地 fragment 与其他相对 URL 用例及全量单测退出码 0。
- [x] 2.3 为入口 `<link media>`、内联 `<style media>` 及无 media 的基线先写测试，再整合上游 #1159 与 PR #1168 在 `template.ts`/`entry.ts` 的 media 透传（可参照上游单测 `link-media-preserved.test.ts`）；成功内联的 `<style>` 与失败/ignore 回退的 `<link>`（按 href 重建、转义并绝对化、无去重标记）都带上原 `<link>` 的 `media`，CSS 去重行为不变；验证：成功、失败与 ignore 三个分支均断言 media，全量单测退出码 0。
- [x] 2.4 `effect.ts` 的 CSS 去重查找域回到上游写法：先让 jsdom 夹具 `css-dedupe-render-scope.test.ts` 复刻运行时的查询路由并加元断言（经 sandbox iframe 文档能查到渲染根内的样式；无法复刻的场景改为浏览器集成用例），确认既有用例仍通过；再把实现改为只查 sandbox iframe 文档，`findStylesByCssHref` 的参数类型收回为 `Document | null`，使 `effect.ts` 相对上游只剩销毁后空值守卫一处代码差异（另在查找点留一段说明查询路由的注释）；验证：`css-dedupe-render-scope`、`css-href-dedupe`、`defer-style-href` 用例与全量单测退出码 0，并在真实浏览器里确认「入口 link 内联后再动态插入同地址 link」只产生一份样式。

## 3. 渲染与路由编排（沙箱）

- [x] 3.1 为 cssBefore/cssAfter 插件的内联与外链 media 先写失败用例，再移植 PR #1168 在 `shadow.ts` `processCssLoaderForTemplate` 的样式注入行为（该函数与上游一致，改动不涉及 treewalker 位置与 `removeStaleHtmlRoots`）；验证：插件 media 测试、本地样式去重/重试/空模板测试、`rerender-patch-consistency` 及全量单测退出码 0。
- [x] 3.2 为复杂主应用查询串、无查询参数尾随 `?`、未知短路径、`history.state` 与 href 后退先补测试，再移植上游 #1129、#1131、#1147、#1144、#1149 在 `sync.ts`/`utils.ts` 的更新（可参照上游单测 `get-sync-url`、`sync-url-query`、`sync-href-jump`、`history-state-preserve`、`sync-url-to-iframe`（#1146）），保留本地容器恢复逻辑；上游未修的缺陷（如路由参数含 `http` 子串被误判为整页跳转、离开后同步参数残留）不在本任务范围；验证：路由相关用例及全量单测退出码 0。
- [x] 3.3 为自定义文档事件在正常/降级模式派发目标、`dispatchEvent` 返回值及事件 `timeStamp` 稳定性先补测试，再移植上游 #1161、#1164 在 `iframe.ts` 的修复（可参照上游单测 `event-timestamp-patch`、`document-dispatch-event`）；验证：事件相关用例及全量单测退出码 0。
- [x] 3.4 移植上游 #1142 的 `shadow-loading.test.ts`（加载时的挂载与恢复、`:root` 迁移），按本地 `shadow.ts` 的结构（空模板准备、渲染根内只保留一个 html）调整夹具与断言；出现与上游行为不一致的断言时先记录再决定取舍，不为了通过用例改动本地行为；验证：该套件与全量单测退出码 0。

## 4. 跨模块验收

- [x] 4.1 在 Vue3-only 环境先重建 `esm` 产物，再运行全部单测、浏览器集成测试、核心类型检查与两个包的 prepack（基线：改动前 34 套件 / 216 用例单测、11 套件 / 20 用例集成测试）；核对运行时样式去重、失败重试、路由、重复渲染及页面挂载行为，且每条命令退出码均为 0。
- [x] 4.2 完成代码复审（可用 `superpowers:requesting-code-review` 时显式调用；不可用时执行等效人工复审），确认 PR #1170 未引入、Vue 3 封装及本地增强未回退、未新增其他框架目录、`effect.ts` 相对上游只剩销毁后空值守卫一处差异；有问题则修复并重跑全量测试，验证：复审通过及 `git diff --check` 退出码 0。

## Workflow follow-up

- 所有任务及代码复审完成后，单独触发 OpenSpec 归档；本任务列表不把归档计为实施完成条件。
- 代码提交由开发者确认后执行。

## 实施记录（2026-12-18）

- 移植方式：每组先放入上游测试确认失败，再用三方合并套用上游提交的源码部分（`entry.ts` 的 media 部分手工合并），逐组跑全量单测。
- 与上游的差异：`common.ts`、`utils.ts`、`sync.ts`、`plugin.ts` 与 `upstream/master` 逐字一致；`template.ts` 与 PR #1168 一致；`effect.ts` 只剩销毁后空值守卫一处代码差异，另有查找点的一段说明注释；`iframe.ts`、`entry.ts`、`shadow.ts` 只剩本地增强。
- 两处夹具随实现调整（断言未放宽）：`css-dedupe-render-scope.test.ts` 安装运行时同款的文档查询路由；`rerender-patch-consistency.test.ts` 安装运行时同款的相对地址补全。
- 新增本地测试：`link-media-fallback.test.ts`、`relative-url-mounted.test.ts`、集成用例 `relative-url.test.ts` 与 `css-dedupe.test.ts`。
- 复审结论：首轮 With fixes（无 Critical，2 条 Important），修复后增量复审结论为 Ready to merge: Yes。已处理：提交前完整暂存；为「已挂载节点写 innerHTML 先补全再写入」补单测与集成用例（Chromium 实测 object data、iframe src 在插入瞬间即发请求，img 与 video poster 的请求是异步的）；并按复审的小点格式化本地新写的测试文件、加固集成用例的断言与监听器清理。
- 复审中更正的两点：子应用运行期动态插入的 `<link media>` 其实在 `effect.ts` 里经属性整体复制得以保留，并非缺口；本分支在 `sync.ts`、`utils.ts` 上原本就没有本地改动。
