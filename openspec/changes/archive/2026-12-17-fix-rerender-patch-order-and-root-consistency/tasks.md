# Tasks

## 1. 回归用例（TDD RED）

- [x] 1.1 新增 `packages/wujie-core/__test__/unit/rerender-patch-consistency.test.ts` 的夹具与「首次渲染」基线用例：渲染根的 html/head/body 由 sandbox iframe 的文档创建，通过插件 `patchElementHook` 记录到达的元素；验证：`npm run test:unit` 中基线用例 PASS（夹具能观测到补丁，避免后续用例因夹具失效而假阴性）。
- [x] 1.2 补「重复渲染后最终元素获得元素补丁」用例，shadow-root 模式与降级模式各一条：`execFlag=true` 后再次渲染，断言最终的 `#img2` 及其父元素被 `patchElementHook` 收到且带 `_hasPatch`；验证：两条用例对当前实现 RED（钩子未到达、`_hasPatch` 为假）。
- [x] 1.3 补「重复渲染保留内联事件编译与相对地址绝对化」「渲染根内只保留一个 html」「渲染根 html 元素的能力指向内容承载元素」用例：断言再次渲染后 `onerror` 为已编译形态、`src` 为绝对地址，渲染根内只有一个 html、首个子元素含本次 head 与 body 且自身带 `parentNode` 与 `getBoundingClientRect` 补丁；验证：「只保留一个 html」与「内容承载元素具备 html 补丁」两条对当前实现 RED（渲染根内 2 个 html），内联事件与地址用例的状态如实记录。
- [x] 1.4 新增 `packages/wujie-core/__test__/integration/rerender.test.ts`：在宿主里进入 vite 子应用 → 切到 vue3 → 再次进入 vite，断言 `wujie-app[data-wujie-id="vite"]` 的渲染根内只有一个 html，head 内静态元素与 `#app` 均带 `_hasPatch`；验证：对当前实现单独运行该文件，`_hasPatch` 断言 RED（带补丁的静态元素数为 0）。

## 2. 渲染顺序

- [x] 2.1 在 `packages/wujie-core/src/shadow.ts` 的 `renderTemplateToHtml` 中把 treewalker 段移到「补齐 head/body → replace 或赋值」之后，并更新注释说明顺序约束（treewalker 必须遍历最终留在 DOM 的节点）；验证：1.2 的两条用例转 GREEN，`empty-template-render-root.test.ts` 与 `upstream-fixes.test.ts` 全文件保持 PASS，`npm run test:unit` 退出码 0。

## 3. 渲染根单一 html

- [x] 3.1 在 `renderTemplateToShadowRoot` 中新增 `removeStaleHtmlRoots` 替换 `removeEmptyRenderRoot`：追加新 html 之前移除渲染根内所有 html，用 `remove()`，与追加在同一个同步段内相邻执行；验证：1.3 中「只保留一个 html」的用例转 GREEN，`empty-template-render-root.test.ts` 中「空模板后再真实渲染：渲染根内只有一个 <html>」保持 PASS，`npm run test:unit` 退出码 0。
- [x] 3.2 html 元素补丁改为显式打到刚追加的 `processedHtml` 上，并更正 `ensureEmptyRenderRoot` 与 `renderTemplateToShadowRoot` 中「真实渲染每次都追加新 html、可能残留旧 html」的注释；验证：1.3 中「内容承载元素具备 html 补丁」的用例转 GREEN，`npm run test:unit` 退出码 0。

## 4. 注释更正

- [x] 4.1 把 `shadow.ts` 空模板分支与 `empty-template-render-root.test.ts` 文件头中「上游 PR #1112」的表述更正为「PR #1112（本地 cherry-pick，未合入 upstream/master）」；验证：`grep -n "PR #1112"` 的两处命中均为新表述，`npm run test:unit` 退出码 0。

## 5. 全量验证

- [x] 5.1 运行 `npm run test:unit`（wujie-core），确认全部套件通过且退出码 0；验证：jest 输出 `Test Suites: N passed`、无 failed。
- [x] 5.2 运行类型检查与 ESLint（`tsc --noEmit --emitDeclarationOnly false`、`eslint --ext .ts ./src`）；验证：两条命令退出码均为 0。
- [x] 5.3 重新构建 `esm` 产物后运行浏览器集成测试（容器环境，注意先执行 kill-integration-ports 陷阱规避步骤，勿覆盖 jest-puppeteer 配置）；验证：集成套件全部 PASS、退出码 0，1.4 的新用例转 GREEN，结束后 7300/7500/8000 端口无残留监听。

## Workflow follow-up

- 所有 task 完成后，调用 `superpowers:requesting-code-review` 质量门禁（节点二），通过后输出 ready to archive。
- review 发现问题 → 修复 → 重跑全量测试 → 再 review，循环直到通过。
- 代码提交与 OpenSpec 归档由开发者单独触发（节点三）；本任务清单不把提交与归档计作实施完成条件。
