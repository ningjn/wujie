# Proposal

## Why

本分支为修复空模板渲染根问题调整了 `renderTemplateToHtml` 的步骤顺序，把逐元素补丁（treewalker）挪到了 `replaceHeadAndBody` 之前，引入了一处上游没有的回归：非保活且做了生命周期改造的子应用再次进入时，最终留在 DOM 的是 `cloneNode` 生成的元素，而补丁打在了随后被丢弃的原始节点上。2026-12-17 的代码审核用同一条用例分别加载本分支与上游 v2.1.1 做了并排实测：上游的最终元素都收到 `patchElementHook` 并带实例补丁，本分支两项皆无。

同一轮评审还确认：再次渲染后渲染根内残留旧的空壳 html，使 `document.documentElement`、`scrollingElement`、`document.on*` 以及 html 元素补丁这些按首个子元素取值的能力全部指向过期节点；另有两处注释把本地 cherry-pick 的行为误记为上游行为。主规范 `app-rendering` 目前没有任何针对重复渲染的要求，这类回归既没有被规范约束，也没有被测试拦住。

## What Changes

- `renderTemplateToHtml` 的步骤顺序改为：补齐 head/body → 复用 head/body（或赋值 `sandbox.head` / `sandbox.body`）→ 逐元素补丁。补丁、插件钩子 `patchElementHook`、内联事件编译因此都作用在最终留在 DOM 的元素上，shadow-root 模式与降级模式同时生效。
- 真实渲染在追加新 html 之前清掉渲染根内已有的 html（空模板路径留下的空骨架、历次渲染留下的空壳），保证渲染根内只有一个 html；html 元素的 `parentNode` / `getBoundingClientRect` 补丁改为打到刚追加的元素上。现有的空骨架清理并入这一步。
- 更正 `shadow.ts` 与 `empty-template-render-root.test.ts` 中关于「上游 PR #1112」的注释。
- 不改变 `proxy.ts`、`iframe.ts` 中按 `firstElementChild` 取渲染根 html 的写法；不涉及上游 37 个未吸收提交里的其它缺陷。

## Capabilities

### New Capabilities

（无）

### Modified Capabilities

- `app-rendering`: 新增「重复渲染后最终元素获得完整补丁」与「渲染根内只保留一个 html」两项要求，覆盖非保活单例模式再次渲染这条此前没有规范约束的路径。

## Impact

- 代码：`packages/wujie-core/src/shadow.ts`（`renderTemplateToHtml` 顺序、`renderTemplateToShadowRoot` 的清理与补丁目标、注释）。`proxy.ts`、`iframe.ts` 不改。
- 测试：新增 `packages/wujie-core/__test__/unit/rerender-patch-consistency.test.ts`；`empty-template-render-root.test.ts` 只更新注释。
- 兼容性：无对外 API 变更。子应用再次进入后通过 `document.documentElement` 取到的元素从空壳变为承载内容的 html；子应用若在离开前持有旧 html 元素的引用，该引用在再次进入后不再挂在 DOM 上（此前虽然挂在 DOM 上，但已是空壳，同样不可用）。
- 与上游的关系：顺序调整使本分支回到上游「先复用 head/body 再逐元素补丁」的语义；清理空壳属于本地增强，上游在再次渲染后会保留空壳。
- 范围外：预加载与保活的生命周期时序、同步参数清理、`innerWidth` 快照等继承自上游的缺陷；容器脱离文档后留下孤儿沙箱的问题。
