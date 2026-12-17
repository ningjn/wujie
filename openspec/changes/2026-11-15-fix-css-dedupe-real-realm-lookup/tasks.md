# Tasks

## 1. 测试基座：真实 getRootNode 补丁可安装（iframe.ts，纯重构）

- [x] 1.1 从 `packages/wujie-core/src/iframe.ts` 的 `patchNodeEffect` 中把 getRootNode 补丁段抽为导出函数 `patchGetRootNode(iframeWindow: Window)`（`patchNodeEffect` 内部改为调用它，逻辑原文搬移不改行为）；验证方式：`pnpm run test:unit` 全量通过且退出码 0（纯重构，既有套件为安全网）

## 2. 真实 realm 失败测试（TDD RED）

- [x] 2.1 改造 `packages/wujie-core/__test__/unit/css-dedupe-render-scope.test.ts` 的 `createShadowRender`：渲染根 html/head/body 改由 sandbox iframe 的 `document.createElement` 创建并装配进 shadowRoot，设置 `iframeWindow.__WUJIE = { shadowRoot, ... }` 后调用真实 `patchGetRootNode`；新增元断言 `renderHead.getRootNode() === iframeDocument`（证明补丁已生效、测试环境复刻了运行时契约，防 jsdom realm 失真再度引入假阳性）；验证方式：元断言用例 PASS
- [x] 2.2 运行改造后的 shadow 模式去重用例（对应 spec 场景「子应用侧根查询被改写时查找域仍为渲染根」），确认对当前实现失败：shadowRoot 内 `style[data-wujie-css-href]` 数量为 2 而非 1；验证方式：观察到该用例 RED（数量 2），失败原因与 P0 机制一致
- [x] 2.3 复跑该文件其余用例（降级模式、load 补发、失败重试、不同地址互不影响），确认改造渲染根构造后仅 2.2 用例 RED、其余保持 PASS（降级用例按原结构不动）；验证方式：jest 输出中仅预期用例失败

## 3. 查找域修复（effect.ts，TDD GREEN）

- [x] 3.1 在 `packages/wujie-core/src/effect.ts` 的 `loadStyleSheet` 中把 `getRenderRoot(this, iframeDocument)` 替换为 `sandbox.degrade ? sandbox.document : sandbox.shadowRoot`，删除 `getRenderRoot` 函数（仅此一处调用）；sandbox iframe 文档保留为兜底查找域（既有数组语义不变）；验证方式：2.2 用例转 GREEN
- [x] 3.2 跑 `css-dedupe-render-scope.test.ts` 全文件与 `css-href-dedupe.test.ts`、`defer-style-href.test.ts`，确认无回归；验证方式：相关 suite 全部 PASS

## 4. entry.ts 回退 link 转义+绝对化（TDD）

- [x] 4.1 先改测试：在「入口 HTML 内联失败时不得留下已加载标记」describe 中，把回退 `<link>` 的断言改为「href 为转义+绝对化形态」（对应 spec 场景新增 AND 断言），并补一条 src 含 `"` 与相对路径的用例（断言属性不被截断且输出绝对地址）；验证方式：对当前实现 RED（现状输出裸 `styleResult.src`）
- [x] 4.2 把 `packages/wujie-core/src/entry.ts` 内联失败/ignore 回退分支的 `<link href="${styleResult.src}">` 改为使用已计算的 `hrefAttr`；验证方式：4.1 用例转 GREEN，`内容非空时仍然输出带标记的 style` 用例不回归

## 5. 全量验证与提交

- [x] 5.1 运行 `pnpm run test:unit`，确认 `packages/wujie-core` 全部单测通过且退出码 0；验证方式：jest 输出 `Test Suites: N passed`、无 failed
- [x] 5.2 运行集成测试（容器环境，注意先执行 `kill-integration-ports` 陷阱规避步骤，勿覆盖 jest-puppeteer 配置）：`npm run test:integration` 退出码 0；验证方式：集成套件全部 PASS
- [x] 5.3 对改动文件运行 eslint（`effect.ts`、`iframe.ts`、`entry.ts`、测试文件），确认无告警；验证方式：eslint 输出为空
- [x] 5.4 以中文提交信息 `fix: CSS 去重查找域改用 sandbox 渲染根引用，修复真实运行时重复注入` 提交本次改动；验证方式：`git log --oneline -1` 显示新提交

## Workflow follow-up

- 所有 task 完成后，调用 `superpowers:requesting-code-review` 质量门禁（节点二），通过后方可进入归档流程
- review 发现问题 → 修复 → 重跑全量测试 → 再 review，循环直到通过
- review 通过后经 `/opsx:archive` 归档（节点三：review 未通过则拒绝归档）
