# Tasks

## 1. 用例先行（修复前确认缺陷）

- [x] 1.1 放入 PR #1190 的单元用例 `packages/wujie-core/__test__/unit/history-url-object.test.ts`，并只给 `patchIframeHistory` 加上 `export`、不改逻辑；验证：两条用例 RED，失败原因是 `TypeError: url.replace is not a function`（不是编译失败）。
- [x] 1.2 新建 `packages/wujie-core/__test__/unit/history-url-object-compat.test.ts`，覆盖省略入参与 `null` 入参（`pushState`、`replaceState` 各两种）；验证：四条用例在修复前 GREEN，历史记录状态被写入而地址不变。
- [x] 1.3 新建 `packages/wujie-core/__test__/integration/history-url-object.test.ts`：进入 vite 子应用并等它挂载，在子应用 realm 里用 `URL` 对象调用 `pushState`、`replaceState`，断言主应用同步参数随之更新、与等价字符串的结果相同、子应用保持挂载；验证：重建 `esm` 产物后对当前实现失败（页面内抛 `TypeError`、同步参数不变）。

## 2. 修复

- [x] 2.1 移植 `packages/wujie-core/src/iframe.ts` 的改动：两处取址改为 `url?.toString().replace(appHostPath, "")`、类型标注放宽为 `string | URL`；验证：1.1 的两条用例与 1.2 的四条用例 GREEN，全量单测退出码 0。

## 3. 跨模块验收

- [x] 3.1 重建 `esm` 产物后运行 1.3 的集成用例，连续 5 次通过；再运行全部单测、全套浏览器集成测试、核心类型检查、集成测试目录的类型检查、ESLint、本地新写测试文件的 prettier 检查、两个包的 prepack，且每条命令退出码均为 0。
- [x] 3.2 完成代码复审，确认修复与上游 PR 逐字一致、用例成对落地、既有入参行为未变；有问题则修复并重跑全量测试，验证：复审通过及 `git diff --check` 退出码 0。

## Workflow follow-up

- 所有任务及代码复审完成后，单独触发 OpenSpec 归档；本任务列表不把归档计作实施完成条件。
- 代码提交由开发者确认后执行。
