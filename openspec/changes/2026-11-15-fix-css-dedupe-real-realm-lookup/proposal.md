# Proposal

## Why

归档变更 2026-11-09-fix-css-dedupe-render-scope 声明的「同一渲染根内同地址外链样式只生成一份 `<style>`」在非降级模式真实运行时并未兑现：渲染根 head/body 是 iframe realm 节点，`iframe.ts` 的 getRootNode 补丁（为子应用 JS 提供文档身份）把 `effect.ts` 中 `getRenderRoot` 的根推断恒定改写为 sandbox iframe 文档，去重查找域退回修复前状态，issue #1108（Vite 重复注入 CSS）照旧复现；现有单测因用主 realm 构造渲染根而假阳性。同时 `entry.ts` 内联失败回退分支输出的 `<link href>` 未做属性转义与绝对化，与相邻 style 分支处理不一致。

## What Changes

- `effect.ts`：删除 `getRenderRoot`（getRootNode 推断），去重查找域改为直接取 sandbox 的权威渲染根引用 `sandbox.degrade ? sandbox.document : sandbox.shadowRoot`，sandbox iframe 文档保留为兜底查找域。
- `iframe.ts`：从 `patchNodeEffect` 中抽出 `patchGetRootNode(iframeWindow)` 并导出（`patchNodeEffect` 内部调用，运行时行为不变），供测试安装真实 getRootNode 补丁。
- `__test__/unit/css-dedupe-render-scope.test.ts`：渲染根构造改为 iframe realm 创建 head/body + 安装真实 `patchGetRootNode` 补丁，复刻运行时契约，消除假阳性。
- `entry.ts`：内联失败回退分支 `<link href>` 改用已计算的 `hrefAttr`（属性转义 + 绝对化），与 style 分支一致。
- 不改变去重语义本身（pending/waiter/空占位重试策略不变）。

## Capabilities

### New Capabilities

（无）

### Modified Capabilities

- `styles-loading`：既有 requirement 文本不变；「渲染根内的外链样式按绝对地址去重」补充真实 realm 回归场景（getRootNode 补丁生效的链路下查找域仍为渲染根），「加载失败的样式不阻断后续重试」的「入口 HTML 内联失败时不得留下已加载标记」场景补充回退 `<link>` href 转义+绝对化断言。

## Impact

- 代码：`packages/wujie-core/src/effect.ts`（getRenderRoot 删除与调用点替换）、`packages/wujie-core/src/iframe.ts`（补丁函数抽取导出）、`packages/wujie-core/src/entry.ts`（回退分支 href）。
- 测试：`packages/wujie-core/__test__/unit/css-dedupe-render-scope.test.ts`（渲染根构造方式重写）。
- 兼容性：无对外 API 变更；`patchGetRootNode` 为新增导出（模块内部补丁函数拆分），不引入破坏性变更。
- 范围外：P1（renderTemplateToHtml treewalker 顺序）、P2（documentElement 与 head/body 来源错位）、P4（shadow.ts 注释与上游事实不符）——留待后续「渲染管线顺序与一致性」变更处理。
