# Tasks

## 1. 核心规则与 Vue3 适配器核对

- [x] 1.1 对照 `v2.1.1` 标签内核心修复逐项核对 `effect/entry/iframe/proxy/sandbox/shadow/sync` 等当前实现与相关测试，区分已对齐、本地增强和确实缺失的行为；若缺失先更新本变更的规范与任务再补失败用例及实现，确认 CSS 去重、失败重试、空模板和跨域导航不回退；验证：`pnpm --dir packages/wujie-core run test:unit --runInBand` 退出码 0，核对结论写入实施记录。
- [x] 1.2 对照标签核对 Vue3 组件 props、refresh 队列、beforeUnmount 清理、API/类型导出与现有适配器测试；已有等价实现不重复改动；验证：Vue3 适配器相关用例和 `pnpm --dir packages/wujie-core run test:unit --runInBand` 退出码 0，核对结论写入实施记录。

## 2. 发布元数据与更新记录

- [x] 2.1 按标签更新 `wujie`/`wujie-vue3`、`examples/main-vue`、`docs` 和 `lerna.json` 的版本及 workspace 依赖范围，`examples/vue3`/`examples/vite` 版本不动；将上游两个保留包的 2.1.1 CHANGELOG 段落加入对应文件；验证：逐一对照 `git show v2.1.1:<path>` 和 `pnpm --dir packages/wujie-core run test:unit --runInBand` 退出码 0。
- [x] 2.2 用 pnpm 更新锁文件中的本地 workspace specifier，不引入无关依赖版本变化；验证：`pnpm install --lockfile-only --offline`（若离线不可用，再判断能否使用常规模式）、锁文件差异审查、`pnpm install --frozen-lockfile --offline` 和全量核心单测均退出码 0。

## 3. 集成验收与复审

- [x] 3.1 运行 Vue3-only 浏览器集成测试、核心类型检查及两包 `prepack`；确认样式去重/失败重试、空模板、路由与页面挂载行为，并再跑全量核心单测；验证：各命令退出码均为 0。
- [x] 3.2 完成等效代码复审（若可用则显式调用 `superpowers:requesting-code-review`），核对未引入标签后提交、非 Vue3 包或覆盖本地保护，且 `git diff --check` 与全量核心单测退出码均为 0；复审未通过则修复重测，不标记完成。

## Workflow follow-up

- 审核通过后，单独触发 OpenSpec 归档；此处不把归档计作实施完成条件。
