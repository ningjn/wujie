# Design

## Context

非降级（shadow-root）模式下的渲染链路存在两个 realm：

```
  主应用 realm                          sandbox iframe realm
  +------------------+                 +-----------------------------+
  | <wujie-app>      |                 |  运行子应用 JS               |
  |   shadowRoot ----+--渲染根----------+-- head/body 由 iframe 文档   |
  |                  |                 |   createElement/innerHTML 产出 |
  +------------------+                 |  Node.prototype.getRootNode  |
                                       |  被补丁改写:                 |
                                       |  shadowRoot -> iframe.document|
                                       +-----------------------------+
```

- 渲染根 head/body 归属 iframe realm（`shadow.ts` `renderTemplateToHtml`），原型链上的 `getRootNode` 被 `iframe.ts` `patchNodeEffect` 改写为返回 sandbox iframe 文档——这是给子应用 JS 的身份语义，属于设计内行为。
- `effect.ts` 当时的 `getRenderRoot` 用插入点的 `getRootNode()` 推断查找域，推断结果恒为 sandbox iframe 文档（与兜底域相同）。
- **在真实运行时这不影响命中**（2026-12-17 实测更正）：`patchDocumentEffect` 在 iframe 的 `Document.prototype` 上安装了 `querySelectorAll` 等 getter，经 `proxyDocument` 把 iframe 文档上的查询路由到 shadowRoot，上游只查 iframe 文档的写法同样能找到入口内联的 `<style data-wujie-css-href>`。真正的脆弱点是查找域的正确性完全寄存在这层原型补丁上，补丁缺席的环境（如 jsdom 夹具）里就查不到。
- 单测的成败取决于夹具装了哪些补丁：改造前的夹具（主 realm 构造渲染根）与改造后的夹具（iframe realm + getRootNode 补丁）都没有安装 `patchDocumentEffect`，不能据此推断真实运行时的命中情况。

约束：本仓库为 TS 项目，模块分层为 `entry`（入口 HTML 处理）→ `shadow`（渲染根装配）→ `iframe`（realm 补丁）→ `effect`（动态插入劫持）；不涉及 Java/Spring 的 ECC 三层模板。

## Goals / Non-Goals

**Goals:**

- 去重查找域在任何 realm 组合下、不依赖原型补丁是否安装，都直接指向 sandbox 持有的渲染根。
- 单测复刻 getRootNode 补丁生效的条件，使「查找域不依赖根查询推断」有回归保护。
- `entry.ts` 回退 `<link>` 的 href 与 style 分支采用同一套转义+绝对化处理。

**Non-Goals:**

- 不改去重语义（pending/waiter 登记派发、空占位重试策略，见 specs 既有 requirement）。
- 不处理 P1/P2/P4（`renderTemplateToHtml` treewalker 顺序、`documentElement` 错位、注释失实）——已由变更 `fix-rerender-patch-order-and-root-consistency` 承接。
- 不调整 `getRootNode` 补丁本身的子应用侧语义。

## Decisions

### D1：查找域改为 sandbox 权威引用，删除 getRootNode 推断

`rewriteAppendOrInsertChild` 的 LINK 分支中，`renderRoot` 改为：

```ts
const renderRoot = sandbox.degrade ? sandbox.document : sandbox.shadowRoot;
```

并删除 `getRenderRoot`（仅此一处调用）。

理由与备选：

| 方案 | 结论 |
|---|---|
| A. sandbox 权威引用（采纳） | `sandbox.shadowRoot`（`shadow.ts` webComponent `connectedCallback` 赋值）与 `sandbox.document`（降级渲染 iframe 的 `contentDocument`）正是 `patchRenderEffect` 安装劫持的两棵树，与插入点所在树严格一一对应；确定性、跨 realm 免疫。需要说明的是：上游只查 iframe 文档的写法在真实运行时同样能命中，A 的价值在于不依赖 `patchDocumentEffect` 的原型补丁，而不是修复一个运行时缺陷 |
| B. 暴露 rawGetRootNode 绕过补丁 | 依赖补丁内部实现细节，新增跨模块耦合面 |
| C. 沿 parentNode 手动爬根 | 重新实现 getRootNode，还需处理 parentNode 补丁，复杂度无收益 |

兜底域保留：`findStylesByCssHref(iframeDocument, ...)` 仍执行（历史行为：样式可能落在 sandbox iframe 文档），查找域数组语义不变。运行时这个查询同样被原型补丁路由到渲染根，只有在未安装该补丁的环境（如 jsdom 夹具）里它才是独立的第二查找域。

destroy 安全性：`sandbox.shadowRoot`/`sandbox.document` destroy 时置 null，`findStylesByCssHref(null)` 返回空数组，不抛错。

### D2：抽出 `patchGetRootNode` 导出，测试安装真实补丁

`patchNodeEffect` 中的 getRootNode 补丁段抽为独立导出函数 `patchGetRootNode(iframeWindow)`，`patchNodeEffect` 内部调用之，运行时行为不变。

备选：测试内手写同款补丁（与真实补丁可能漂移，测试通过不代表运行时成立）；导出整个 `patchNodeEffect`（额外引入 ownerDocument/appendChild/removeChild 补丁，干扰断言）。采纳抽取方案：测试安装的正是产线运行的代码。

### D3：单测渲染根构造改为 iframe realm

`css-dedupe-render-scope.test.ts` 的 `createShadowRender` 重构：

1. 渲染根 html/head/body 用 sandbox iframe 的 `document.createElement` 创建并装配进 shadowRoot；
2. `iframeWindow.__WUJIE = { shadowRoot, ... }` 后调用真实 `patchGetRootNode`；
3. 加一条元断言：`renderHead.getRootNode() === iframeDocument` 成立（证明补丁已生效，测试环境未失真——防 jsdom realm 差异再度引入假阳性）。

jsdom 的 iframe `contentWindow` 具备独立原型链（explore 阶段已独立实证），能复刻「补丁改写根查询」的运行时行为。

夹具的边界（2026-12-17 更正）：它没有安装 `patchDocumentEffect`，不能复刻「iframe 文档上的查询被路由到 shadowRoot」。因此 RED 阶段（tasks 2.2）的失败只说明查找域依赖 getRootNode 推断，不说明上游写法在真实运行时失效；后者须以真实浏览器实测为准。

### D4：`entry.ts` 回退 link 使用 `hrefAttr`

内联失败/ignore 分支输出 `<link href="${hrefAttr}" ...>`（117 行已计算的转义+绝对化值）。

回退输出的是按 `href` 重建的 `<link>`，只保留 `href`：原 `<link>` 的 `media`、`crossorigin` 等属性不会带入（上游 ignore 分支同样只保留 href）。

绝对化理由：相对 href 的解析依赖 iframe 文档 `<base>` 注入等间接机制；绝对地址与 style 分支一致、确定性强。

可达路径与边界（review 复审后修正）：

- 该回退分支主链路可达条件有二：**`cssIgnores` 命中**（`importHTML` 阶段对样式打 ignore 标记，`getExternalStyleSheets` 对 ignore 直接 resolve 空内容）与**请求失败**（`!content`）。HTML 属性式 `<link ignore>` 才在 `processTpl` 被 `genIgnoreAssetReplaceSymbol` 拦截（`template.ts` `LINK_IGNORE_REGEX` 匹配的是标签上的 ignore 属性），不进本分支。`cssExcludes` 命中的样式在 `importHTML` 即被 filter，与此分支无关。
- 用户可见影响（cssIgnores 主链路用户）：保留 link 的 href 由原始串变为 URL 规范化+转义后的串——资源不变，形态可能变化（如引号→`%22`）。cssIgnores 的匹配发生在 `importHTML`（对原始 src 判定），不受回退 href 形态影响。
- `getAbsolutePath(src, src)` 以 src 自身为 base，相对 src 是非法 base，URL 构造抛错后 catch 返回原值——**相对 src 不被绝对化，仅做属性转义**。主链路 src 已在 `processTpl` 经 `getEntirePath` 绝对化，进入 `getEmbedHTML` 的 src 恒为绝对地址，spec 场景「以绝对地址输出」自洽；相对形态行为与旧版一致（无回归），已由「相对地址保持相对形态」用例锁死。

## Risks / Trade-offs

- [以夹具内的失败推断真实运行时行为] → 本变更的立论即由此出错，已用两份构建的真实浏览器并排实测纠正（见 proposal.md 的更正）。今后判断上游是否存在缺陷，以真实浏览器实测为准；jsdom 夹具缺补丁时的结论不可外推到运行时。
- [jsdom 与真实浏览器的 realm 细节差异] → D3 的元断言直接验证补丁生效这一前提本身，而非默认环境行为。
- [沙箱未完成初始化时 hijack 先触发（shadowRoot 为 null）] → 渲染根为 null 时 `findStylesByCssHref` 返回空数组，行为等同「查不到」，退回正常加载路径；劫持安装时序上晚于 shadowRoot 赋值（`connectedCallback` → 渲染 → `patchRenderEffect`），正常链路不触发。
- [回退 link 绝对化改变 cssIgnores 场景的 URL 形态] → 同一资源，加载结果不变；cssIgnores 的匹配在 `importHTML` 对原始 src 判定，不受回退 href 形态影响（形态变化仅限浏览器加载时的 URL 表示），风险极低。

## Migration Plan

单次代码提交即可切换，无配置与数据迁移；回滚 = revert 对应提交。测试随提交更新，不依赖执行顺序。

## Open Questions

（无）
