# 实施记录

## 基线

- 上游基线：`v2.1.1` (`89e487d1de319cfae4d1dfebf5f26837bb9aeee9`)；只核对标签以内的提交。
- 当前分支：`keep-vue3-only`。对比 `git diff v2.1.1 HEAD -- packages/wujie-core/src packages/wujie-vue3/index.js packages/wujie-vue3/index.d.ts`。

## 核心行为核对

- 已对齐：`#1117` 无 href 的 a、`#1062` adoptedStyleSheets、`#1051` modulepreload、`#942` cloneNode、`#997` 降级保活事件、`#1120` 事件监听恢复、`#1121` 被接管节点锚点、`#1124` href 导航恢复、`#575` 跨域 replace、`#822/#843` 文档 script 查询、`#1109` 相同 CSS href 去重。本地提交中均有对应实现；`src/common.ts`、`src/sync.ts` 与标签完全一致，其他核心文件的剩余差异已逐块复核。
- 保留的本地增强：`effect.ts` 按实际渲染根查重并保护销毁后的补丁；`entry.ts` 对加载失败的样式不留下去重标记且回退 link 做属性转义；`shadow.ts`/`sandbox.ts` 保证空模板渲染根及样式规则的准备和重试；`iframe.ts` 仅抽出等价的 `getRootNode` 补丁供测试；`proxy.ts` 与 `constant.ts` 的其他差异为注释/告警文字。
- 核心全量单测：`pnpm --dir packages/wujie-core run test:unit --runInBand`，33 个测试集、209 项通过（升级版本前）。涵盖 CSS 同 href 去重/失败重试、空模板、路由跳转、事件恢复、script 查询、modulepreload 等。

## Vue3 适配器核对

- `git diff --exit-code v2.1.1 HEAD -- packages/wujie-vue3/index.js packages/wujie-vue3/index.d.ts` 退出码 0；props 原样透传（容器属性除外）、refresh 队列重置、beforeUnmount 清理、`clearAssetsCache` 导出及 `startOptions` 派生类型均已对齐，无需移植。
- 定向测试 `wujie-vue3-unmount`、`vue-wrapper-props`、`upstream-fixes` 共 11 项通过；再次运行核心全量单测 33 个测试集、209 项通过。

## 发布与验收

- 核心包、Vue3 包、主应用、文档包、Lerna 的版本与标签一致；两个包的 CHANGELOG 与标签完全一致。`examples/vue3`/`examples/vite` 按标签保持原版本。
- `pnpm install --lockfile-only --offline` 更新 3 个 workspace specifier，无第三方依赖漂移；`pnpm install --frozen-lockfile --offline` 退出码 0。
- `pnpm --dir packages/wujie-core exec tsc --noEmit --emitDeclarationOnly false`、两包 `prepack` 均成功。
- `PUPPETEER_LAUNCH_ARGS=--no-sandbox pnpm --dir packages/wujie-core run test:integration`：10 个测试集、19 项通过，含路由、href、降级、生命周期和挂载。集成测试后 7300/7500/8000 端口均无遗留监听进程。
- 最终验收阶段再跑核心单测：33 个测试集、209 项通过。

## 复审

- 复核此次源码没有改动，版本/CHANGELOG 与标签一致，锁文件仅有 3 个 workspace specifier 更新；未新增 Vue3 以外的框架包，也未吸收标签后的运行时修复。
- 本地 `.agents/skills`、旧变更任务清单、`.claude/` 和另一份上游吸收提案是既有工作区修改，本次未修改。
- `git diff --check` 和 `openspec validate align-vue3-only-with-wujie-2-1-1 --strict` 均退出码 0；最后一次核心全量单测 209/209 通过。原上游吸收提案若以后实施，须按此基线再删去已包含的任务。
