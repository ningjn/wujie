# Proposal

## Why

当前 Vue3-only 分支的核心与适配器版本仍为 2.1.0，尽管已经吸收不少截至上游 `v2.1.1`（`89e487d`，2026-11-23）的修复。需要以该标签为明确基线核对差异并同步发布元数据，减少以后核对上游变更的成本，同时保留本地已验证的增强。

## What Changes

- 对照 `v2.1.1` 的每项核心与 Vue3 修复以及当前测试：已具备同等行为的修复不重复移植；确有缺失时先更新本变更制品再实现。
- 保留 Vue3-only 结构、本地渲染根 CSS 去重/失败重试、空模板准备、销毁竞态等增强；不以覆盖标签文件的方式删除它们，也不重写本地 git 历史。
- 对照标签同步核心包、Vue3 包、主应用示例及文档包的版本、工作区依赖、Lerna 版本和锁文件；标签中仍为 2.1.0 的独立 `examples/vue3` 不做无依据的版本改写。引入仅对应本地保留包的上游 2.1.1 更新记录。
- 不吸收 `v2.1.1` 标签以后的上游提交、PR #1168/#1170 或被移除的其他框架；原 `absorb-upstream-core-and-css-media` 提案保持原样，另行决定是否继续。

## Capabilities

### New Capabilities

无。现有行为先按上游标签及本地测试逐项核对；不在尚未发现行为缺口时虚构新需求。

### Modified Capabilities

无。现有 `styles-loading`、`app-rendering` 和 `document-proxy` 契约保持有效；本次版本和元数据对齐不改变其 REQUIREMENTS。若实施中发现确有行为差异，先补相应规范再修改运行时代码。

## Impact

`packages/wujie-core`、`packages/wujie-vue3` 的版本与 CHANGELOG，`examples/main-vue/package.json`、`docs/package.json`、`lerna.json`、`pnpm-lock.yaml`；必要时补充标签行为覆盖的测试。不存在新公开 API 或额外框架依赖。
