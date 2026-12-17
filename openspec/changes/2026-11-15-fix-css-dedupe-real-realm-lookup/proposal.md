# Proposal

## Why

本变更的直接起因是单测 `css-dedupe-render-scope.test.ts` 的夹具改造：渲染根的 head/body 改由 sandbox iframe 的文档创建、并安装真实的 `getRootNode` 补丁之后，「渲染根内的外链样式按绝对地址去重」的场景断言失败。原因是 `effect.ts` 当时的 `getRenderRoot` 用插入点的 `getRootNode()` 推断查找域，而该补丁会把渲染根节点的根查询改写为 sandbox iframe 文档。本变更据此把查找域改为直接取 sandbox 持有的渲染根引用，并顺带补上 `entry.ts` 回退 `<link>` 的属性转义与绝对化。

> **更正（2026-12-17）**：本变更最初把上述单测失败推断为「上游写法在非降级模式真实运行时去重恒不命中、issue #1108 照旧复现」，该推断**不成立**。
>
> 真实浏览器并排实测（本分支与上游 v2.1.1 分别构建，同一场景：入口 link 内联后再动态插入同地址 link）显示上游的去重可以命中：1 个带去重标记的 `<style>`、0 个原生 `<link>`、1 次请求。机制是 `patchDocumentEffect` 在 iframe 的 `Document.prototype` 上安装了 `querySelectorAll` 的 getter，经 `proxyDocument` 把 iframe 文档上的查询路由到 shadowRoot（实测经该补丁查到 3 个 `<style>`，原生查询为 0）。单测失败是因为 jsdom 夹具没有安装这层原型补丁。
>
> 因此本变更的代码改动定位为**等价重写**：运行时行为与上游一致，区别只在查找域不依赖原型补丁是否安装。

同时 `entry.ts` 内联失败回退分支输出的 `<link href>` 未做属性转义与绝对化，与相邻 style 分支处理不一致。

## What Changes

- `effect.ts`：删除 `getRenderRoot`（getRootNode 推断），去重查找域改为直接取 sandbox 持有的渲染根引用 `sandbox.degrade ? sandbox.document : sandbox.shadowRoot`，sandbox iframe 文档保留为兜底查找域。运行时行为不变（见 Why 的更正）。
- `iframe.ts`：从 `patchNodeEffect` 中抽出 `patchGetRootNode(iframeWindow)` 并导出（`patchNodeEffect` 内部调用，运行时行为不变），供测试安装真实 getRootNode 补丁。
- `__test__/unit/css-dedupe-render-scope.test.ts`：渲染根构造改为 iframe realm 创建 head/body + 安装真实 `patchGetRootNode` 补丁。该夹具仍未安装 `patchDocumentEffect`，用例通过说明的是「查找域不依赖 getRootNode 推断、也不依赖原型补丁」，不能据此推断上游写法在真实运行时失效。
- `entry.ts`：内联失败回退分支 `<link href>` 改用已计算的 `hrefAttr`（属性转义 + 绝对化），与 style 分支一致。
- 不改变去重语义本身（pending/waiter/空占位重试策略不变）。

## Capabilities

### New Capabilities

（无）

### Modified Capabilities

- `styles-loading`：「渲染根内的外链样式按绝对地址去重」的要求文本增加「去重查找域由系统持有的渲染根身份决定，SHALL NOT 依赖插入点在子应用侧可见的节点根查询结果推断」，并补充「子应用侧根查询被改写时查找域仍为渲染根」场景；「加载失败的样式不阻断后续重试」的「入口 HTML 内联失败时不得留下已加载标记」场景补充回退 `<link>` href 转义+绝对化断言。

## Impact

- 代码：`packages/wujie-core/src/effect.ts`（getRenderRoot 删除与调用点替换）、`packages/wujie-core/src/iframe.ts`（补丁函数抽取导出）、`packages/wujie-core/src/entry.ts`（回退分支 href）。
- 测试：`packages/wujie-core/__test__/unit/css-dedupe-render-scope.test.ts`（渲染根构造方式重写）。
- 兼容性：无对外 API 变更；`patchGetRootNode` 为新增导出（模块内部补丁函数拆分），不引入破坏性变更。
- 与上游的关系：上游 v2.1.1 的去重在真实运行时可用，无需向上游反馈。本地这处显式的渲染根引用是与上游的小差异，运行时冗余但无害，同步上游时按本地保留清单处理。
- 范围外：P1（renderTemplateToHtml treewalker 顺序）、P2（documentElement 与 head/body 来源错位）、P4（shadow.ts 注释与上游事实不符）——已由变更 `fix-rerender-patch-order-and-root-consistency` 承接。
