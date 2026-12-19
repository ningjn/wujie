# Tasks

## 1. 事件总线（src/event.ts）

- [x] 1.1 放入 #1171、#1184、#1185 的回归用例（`__test__/unit/event.test.ts` 里 #1171 与 #1184 在同一位置追加的用例都保留；#1185 的用例在 `event-leak.test.ts`），确认这些新增用例对当前实现失败；验证：三组新增用例 RED。
- [x] 1.2 移植 #1171、#1184、#1185 在 `packages/wujie-core/src/event.ts` 的改动（#1185 先按原样移植）；验证：三组新增用例 GREEN，全量单测退出码 0。
- [x] 1.3 新建 `packages/wujie-core/__test__/unit/event-bus-recreate.test.ts`，补「新实例先创建、旧实例销毁后才完成」与「新实例不继承旧实例监听」两条用例；验证：前者对 #1185 原样实现 RED，后者 GREEN。
- [x] 1.4 补全 #1185：构造函数改为每个实例新建监听表并替换全局记录，不再复用旧实例的表；验证：1.3 两条用例 GREEN，`event.test.ts`、`event-leak.test.ts` 与全量单测退出码 0。

## 2. 资源加载（src/entry.ts）

- [x] 2.1 放入 #1173、#1180、#1174 的回归用例（`asset-cache.test.ts` 的导入行合并，两个 PR 的用例都保留）；验证：三组新增用例 RED。
- [x] 2.2 移植 #1173、#1180、#1174 在 `packages/wujie-core/src/entry.ts` 的改动；验证：三组新增用例 GREEN，全量单测退出码 0。

## 3. 过滤规则与 CSS loader（src/plugin.ts）

- [x] 3.1 放入 #1175、#1178、#1183 的回归用例；验证：三组新增用例 RED。
- [x] 3.2 移植三个 PR 在 `packages/wujie-core/src/plugin.ts` 的改动，其中 #1178 与 #1183 改同一个函数，手工合并为「#1178 的 `url()` 处理，再串上 #1183 的字符串形式 `@import` 处理；验证：三组新增用例 GREEN，全量单测退出码 0。

## 4. 路由同步（src/sync.ts、src/utils.ts）

- [x] 4.1 放入 #1172、#1176、#1182 的回归用例；验证：三组新增用例 RED。
- [x] 4.2 新建 `packages/wujie-core/__test__/integration/route-sync-http.test.ts`：进入 vite 子应用，让其路由同步为含 `http` 子串的普通路径，主应用推入一条历史记录后用页面内的 `history.back()` 回退；断言子应用容器里仍是 `wujie-app`、没有多出 iframe；验证：对当前实现失败（容器被清空或出现 iframe）。
- [x] 4.3 移植三个 PR 的源码改动；验证：4.1 的用例与 4.2 的集成用例 GREEN，全量单测退出码 0。

## 5. 模板与内联样式（src/entry.ts、src/template.ts）

- [x] 5.1 放入 #1179、#1181 的回归用例；验证：两组新增用例 RED。
- [x] 5.2 手工并入两个 PR：`getEmbedHTML` 的两处占位替换改为函数形式；`processTpl` 采集样式前判断 `disabled` 属性，命中则返回补全了 `href` 的原始 link；本地「内容为空时回退为 `<link>`」的分支保持不变；验证：两组新增用例 GREEN，`link-media-fallback.test.ts`、`css-dedupe-render-scope.test.ts` 与全量单测退出码 0。

## 6. 跨模块验收

- [x] 6.1 重建 `esm` 产物后运行全部单测、浏览器集成测试、核心类型检查、集成测试目录的类型检查、ESLint、本地新写测试文件的 prettier 检查、两个包的 prepack，且每条命令退出码均为 0。
- [x] 6.2 完成代码复审，确认 14 个 PR 的修复与各自用例成对落地、本地增强（加载失败回退为 link、渲染管线）未回退；有问题则修复并重跑全量测试，验证：复审通过及 `git diff --check` 退出码 0。

## Workflow follow-up

- 所有任务及代码复审完成后，单独触发 OpenSpec 归档；本任务列表不把归档计作实施完成条件。
- 代码提交由开发者确认后执行。
