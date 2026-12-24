# Proposal

## Why

无界接管子应用的 `history.pushState` 与 `history.replaceState` 时假定地址入参是字符串：传入 `URL` 对象会抛出 `TypeError: url.replace is not a function`，导航不发生。浏览器原生方法两者都接受，SvelteKit 等路由库会直接传 `URL` 对象（上游 PR 自述），这类子应用在无界里切换不了路由。上游开放 PR #1190 给出了修复，本分支同样有这个缺陷，已在真实浏览器里复现。

## What Changes

- 接管子应用的 history 方法时按字符串读取地址入参：传入 `URL` 对象与传入其等价地址字符串得到相同结果——子应用地址更新，主应用地址上的同步参数随之更新，不再抛错。
- 既有的字符串入参、`null` 与省略入参的行为保持不变。
- 导出 `patchIframeHistory` 供单元测试直接调用；不进入包的公开 API。
- 移植上游 PR #1190 的单元用例，补充省略与 `null` 入参的本地用例，并新增一条真实浏览器集成用例（PR 自身没有集成测试）。

## Capabilities

### New Capabilities

无。

### Modified Capabilities

- `route-sync`：新增「子应用 history 方法接受 URL 对象」要求——被接管的 `pushState`、`replaceState` 接受与原生方法一致的 `URL` 对象入参，结果与等价字符串相同；既有的省略与 `null` 入参行为不变。

## Impact

- 核心包源码：仅 `packages/wujie-core/src/iframe.ts` 的 `patchIframeHistory`（两处取址逻辑、类型标注、增加导出）。不改其它源码文件，不吸收 #1187。
- 测试：移植 `__test__/unit/history-url-object.test.ts`；新增本地用例 `__test__/unit/history-url-object-compat.test.ts` 与集成用例 `__test__/integration/history-url-object.test.ts`。
- 兼容性：无对外 API 变更。可字符串化的非字符串入参（如数字）原先同样抛错，修复后与原生方法一致按字符串处理，属有意的对齐。
- 与上游的关系：PR #1190 尚未合并，头提交记录在设计文档里，日后上游合并时按提交核对差异。
- 范围外：子应用 history 方法的其它原生语义（如跨源地址的安全检查）与降级模式下的 history 行为不在本次范围内。
