# Design

## Context

动机见 proposal.md 的 Why。这里只说明决定方案的现状与约束。

```
renderTemplateToHtml（当前顺序）                replaceHeadAndBody（二次渲染时）
+----------------------------------------+     +---------------------------------------------+
| 新 html#2 = innerHTML(template)         |     | head#2/body#2 的子节点 cloneNode(true)       |
| treewalker：给 html#2 的节点打补丁  (*)  |     |   -> 追加进旧的 head#1/body#1                 |
| 补齐 head/body                           | --> | html#2 里的 head#2/body#2 被 head#1/body#1 替换 |
| 二次渲染：replaceHeadAndBody(html#2,     |     |                                             |
|           head#1, body#1)                |     | 最终 DOM = 克隆体（没有补丁）                  |
+----------------------------------------+     +---------------------------------------------+
(*) 上游 v2.1.1 与基线 v2.1.0 的这一步排在 replaceHeadAndBody 之后
```

二次渲染的触发路径是 `!alive && execFlag`：非保活、做了生命周期改造（存在 `__WUJIE_MOUNT`）的子应用再次进入时，`startApp` 复用 sandbox 并调用 `active` 重新渲染模板。降级模式走 `renderTemplateToIframe`，同样经过 `renderTemplateToHtml`。

渲染根被再次渲染后，旧的 html 失去 head/body，成为空壳留在渲染根里，渲染根内同时存在「空壳 html#1」与「内容 html#2」。有三处调用点用 `shadowRoot.firstElementChild` 代指「渲染根的 html」：`proxy.ts` 的 `documentElement` / `scrollingElement`、`iframe.ts` 的 `document` 事件处理属性、`shadow.ts` 的 html 元素补丁。它们在二次渲染后全部指向空壳。

约束：

- 保留已归档规范 `app-rendering`「渲染根准备独立于模板内容」的行为：`sandbox.head` / `sandbox.body` 恒定且非空，空模板路径同样可用。
- `proxy.ts`、`iframe.ts` 与上游保持逐字一致（本地保留清单里只有注释级差异）。
- 不改变对外 API。

## Goals / Non-Goals

**Goals:**

- 任何渲染路径下，元素补丁（`ownerDocument` / `baseURI` / `_hasPatch`）、插件钩子 `patchElementHook`、内联事件编译、相对地址绝对化都作用在最终留在 DOM 的元素上。
- 每次真实渲染后渲染根内只有一个 html，使按 `firstElementChild` 取值的调用点无需修改即可正确。
- 新增在修复前失败、修复后通过的回归用例，shadow-root 模式与降级模式各覆盖一份。

**Non-Goals:**

- 跨次渲染复用同一个 html 元素。变更后 `document.documentElement` 指向新的内容 html；子应用离开前持有的旧 html 引用在再次进入后脱离文档。
- 真实渲染进行中并发到达空模板渲染时，`ensureEmptyRenderRoot` 会把 head/body 搬离尚未追加的 html。这是既有的并发问题，本次不处理。
- 继承自上游的生命周期时序、同步参数清理等缺陷（见 proposal.md 的范围外清单）。

## Decisions

### D1：顺序改为「补齐 head/body → replace 或赋值 → treewalker」

| 方案 | 结论 |
|---|---|
| A. 补齐 → replace 或赋值 → treewalker（采纳） | treewalker 遍历的就是最终留在 DOM 的节点；与上游「先 replace 再逐元素补丁」的语义一致；保留本地「`sandbox.head` / `sandbox.body` 恒定且非空」 |
| B. 回到上游原顺序（replace → treewalker → 补齐） | 上游把 `sandbox.head = html.querySelector("head")` 放在补齐之前，模板残缺或为空时会赋成 null，重新引入已归档变更 `fix-empty-template-partial-init` 修掉的半初始化问题 |
| C. 保持现顺序，在 replace 之后再遍历一次 | 两次遍历重复打补丁；第一次遍历还会对随后被丢弃的节点触发 `patchElementHook`，插件被重复通知 |

treewalker 内部的相对地址处理不受顺序影响：克隆体带 `_hasPatch` 的 `baseURI` getter 在同一轮遍历里先于地址换算安装。

### D2：追加新 html 之前清掉渲染根内已有的 html

| 方案 | 结论 |
|---|---|
| A. 渲染根内只留一个 html（采纳） | 只改 `shadow.ts` 一处，同时修正 `documentElement` / `scrollingElement`、`document` 事件处理属性、html 元素补丁三个调用点；`proxy.ts`、`iframe.ts` 保持与上游一致；空壳不再随渲染次数累积 |
| B. 三处调用点改为取「最后一个 html」 | 改动分散到 `proxy.ts`、`iframe.ts`，扩大与上游的分叉；空壳仍留在 DOM；空骨架与内容 html 并存的异常状态下「最后一个」不可靠 |
| C. 跨次渲染复用同一个 html 元素 | 可以让子应用挂在 `document.documentElement` 上的引用与监听跨次存活，但要改变 `renderTemplateToHtml` 的构建方式和 `patchRenderEffect` 的前提，风险与收益不匹配，列为 Non-Goal |

实现要点：

- 新增 `removeStaleHtmlRoots(shadowRoot)`，在 `renderTemplateToShadowRoot` 追加新 html 之前移除渲染根内所有 html 元素。此时渲染根内的 html 都已过期：空模板路径留下的空骨架（带 `WUJIE_EMPTY_SKELETON_FLAG`）或历次渲染留下的空壳。现有 `removeEmptyRenderRoot` 删的是同一个集合的子集，并入后删除。
- 清理与追加必须在同一个同步段内相邻执行（中间不能有 await），否则并发的空模板渲染会重新创建骨架。
- 必须用 `remove()` 而不是 `parentNode.removeChild`：html 元素带 `parentNode` 补丁，取到的父节点不是真实父节点。
- html 元素补丁改为显式打到刚追加的 `processedHtml` 上，不再依赖 `firstElementChild`。
- `ensureEmptyRenderRoot` 的查找逻辑不变，只更正注释：真实渲染路径不再留下旧 html。

### D3：`proxy.ts`、`iframe.ts` 不改

在 D2 的不变量（渲染根内只有一个 html）之下，`shadowRoot.firstElementChild` 就是内容 html，现有写法自然正确。不改的好处是与上游零分叉；代价是这两个调用点的正确性依赖 `shadow.ts` 维护的不变量，由回归用例守住。

### D4：测试策略

- 新增单测文件 `rerender-patch-consistency.test.ts`，直接驱动真实的 `renderTemplateToShadowRoot` 与 `renderTemplateToIframe`。渲染根的 head/body 由 sandbox iframe 的文档创建，与运行时的 realm 关系一致（沿用 `empty-template-render-root.test.ts` 的夹具做法），并通过插件注入 `patchElementHook` 观测钩子是否到达最终元素。
- 文件内保留「首次渲染」的基线用例作为元断言：夹具失效时基线会先失败，避免回归用例因夹具失效而假阴性。
- 不只依赖集成测试的原因：示例子应用里只有 vite 带生命周期钩子，且同时导出了 `__WUJIE_UNMOUNT`，卸载时会把整个渲染根清空，空壳路径在集成测试里走不到。
- 现有 `empty-template-render-root.test.ts` 的 head/body 复用与空模板用例作为安全网，必须保持通过。
- 本项目为 TypeScript 库，不涉及 Java/Spring 的三层模板；用例为 jsdom 纯单元测试，不启动浏览器。

## Risks / Trade-offs

- [子应用持有旧 html 元素的引用] → 再次进入后该引用脱离文档。修复前它是留在文档里的空壳，同样无法用于查询和 CSS 变量，可用性没有变差；已在提案的兼容性说明里写明。
- [`remove()` 依赖未被改写的 `Element.prototype.remove`] → 无界只改写被接管的 script/link 的 `remove`，html 元素不受影响；与现有 `removeEmptyRenderRoot` 的用法一致。
- [真实渲染进行中旧 html 已失去 head/body] → `await processCssLoaderForTemplate` 期间旧 html 留在渲染根里但没有内容。该间隙只跨微任务且是既有行为，本变更不扩大。
- [上游同步成本] → D1 让本分支回到上游语义，冲突只会出现在本地新增的「补齐 head/body」一段；D2 是 `shadow.ts` 内的本地增强，同步上游时按本地保留清单处理。
- [集成测试覆盖不到空壳路径] → 由单测直接覆盖渲染函数；集成测试用于确认示例子应用的首次渲染与再次进入没有回归。

## Migration Plan

单次代码提交生效，无配置或数据迁移；回滚方式为 revert 对应提交。

## Open Questions

（无）
