# Design

## Context

动机见 proposal.md。上游 master 仍是 `775fb90`，本次移植的开放 PR：

| PR | 头提交 | 改动文件（packages/wujie-core 下） |
|---|---|---|
| #1190 | `171b734` | `src/iframe.ts`、`__test__/unit/history-url-object.test.ts`（新增） |

现状：`patchIframeHistory` 在本分支与上游 master 逐字一致，它给沙箱窗口的 `pushState` / `replaceState` 换上包装函数，用 `url?.replace(appHostPath, "")` 取址，再把子应用 host 换成主应用 host 后调用原生方法，最后更新 `base` 并把路由同步到主应用地址。入参是 `URL` 对象时第一步就抛 `TypeError`，后面都不执行。

立项前在仓库外的临时副本上实测过（主仓库未动）：

- 真实浏览器（最小宿主页 + 子应用页）：修复前以 `URL` 对象调用两个方法都抛错，子应用路径与主应用同步参数都不变；修复后两者都更新，子应用保持挂载。
- 入参矩阵 16 种组合（省略、`null`、空串、相对地址、绝对地址、`URL` 对象、数字、带 `toString` 的对象 × 两个方法）：修复前后 10 种完全一致，变化的只有 `URL` 对象、数字与带 `toString` 的对象。
- 修复后全量单测无回归，`git apply --check` 可干净套用。

## Goals / Non-Goals

**Goals:**

- 子应用以 `URL` 对象调用 history 方法时，得到与等价地址字符串相同的结果，并在真实浏览器里锁定这一行为。
- 既有的字符串、`null`、省略入参的行为有用例守护。
- 与上游 PR 逐字一致，便于日后对照。

**Non-Goals:**

- 不改 history 方法的其它语义（例如对跨源地址的安全检查）。
- 不处理降级模式下的 history 行为。
- 不吸收 #1187，不改 `iframe.ts` 以外的源码。

## Decisions

### D1：按 PR 原样移植，分两步拿到真实的 RED

源码改动与 #1190 逐字一致：两处取址改为 `url?.toString().replace(appHostPath, "")`，类型标注放宽为 `string | URL`，并给 `patchIframeHistory` 加 `export`。可选链让 `undefined` 与 `null` 仍然短路，所以既有入参走的路径不变。

PR 的用例依赖新增的 `export`：源码未改时它不是运行失败，而是编译失败（`TS2459`，套件 0 条用例）。所以实施顺序是——先只加 `export`、不改逻辑，确认两条用例因 `TypeError: url.replace is not a function` 变红；再改取址逻辑转绿。直接把整个补丁套上去会跳过 RED。

备选 `String(url)`：对这些入参等价，为了与上游逐字一致不采用。备选「统一用 `new URL(url, base)` 解析」：改动更大，还会改变相对地址与空串的处理路径，不采用。

### D2：守护既有入参的用例单独成文件

新建 `__test__/unit/history-url-object-compat.test.ts`，覆盖省略入参与 `null` 入参（两个方法各两种），断言历史记录状态被写入而地址不变。这四条在修复前后都通过，属于特征测试，用来兑现「既有行为不变」的要求。上游用例原样保留在 `history-url-object.test.ts`，两边不混在一起，同步上游时容易区分。

### D3：真实浏览器集成用例

PR 没有集成测试。新建 `__test__/integration/history-url-object.test.ts`：进入 vite 子应用并等它挂载，取子应用的原始窗口（沙箱 iframe 的 `name` 就是应用名），用子应用 realm 的 `URL` 构造器创建对象后调用 history 方法，基准取子应用代码看到的 `location.href`（经代理、带子应用 host 前缀）——SvelteKit 这类路由库就是这样调用的，这样才会走到「剥离子应用 host」那条取址路径。以沙箱原始窗口的 `location` 为基准得到的是主应用 host 的绝对地址，走的是直通分支；这一点是复审时发现并更正的。依次验证：

1. 以字符串调用后，主应用地址上的 `vite` 参数变成该路径，确认同步通道可用；
2. 以 `URL` 对象调用后，参数变成新路径，子应用代码看到的自身地址同步更新；
3. 同一地址先后以 `URL` 对象与等价字符串到达，主应用的查询串与子应用地址完全相同；每次调用前地址都停在别处，调用生效才会等到期望值；
4. 以 `URL` 对象调用 `replaceState`，参数随之更新；
5. 子应用容器仍然挂载。

等待一律用 `waitForFunction` 轮询主应用参数，不依赖固定时长；console 监听在 `afterEach` 移除。修复前，页面内的调用抛出 `TypeError`，用例失败。

### D4：可字符串化的非字符串入参按原生语义处理

修复后数字、带 `toString` 的对象不再抛错，而是按字符串处理。这与原生方法一致（地址入参按字符串转换），予以接受，不为它们补用例。有两个极端例外：`Symbol` 入参原生会抛 `TypeError`，修复后得到字符串 `Symbol()` 并按地址解析；`toString()` 返回非字符串的对象修复后仍抛错，而原生会继续转换得到字符串。两者实践中不会出现，不处理。

备选「只放行 `URL` 对象，其余保持抛错」：会与原生语义不一致，而且跨 realm 的 `instanceof` 判断不可靠（本分支之前修过同类问题），不采用。

### D5：类型标注保持 PR 的写法

原生签名还允许 `null`，运行时已经支持；类型上不补 `null`，以与上游逐字一致，上游日后补上时再同步。

## Risks / Trade-offs

- [上游 PR 未合并，之后可能变化] → 设计文档记录头提交；上游合并时用 `git diff upstream/pr/1190 <合并提交>` 核对。
- [行为变化略大于 PR 的描述] → 数字等入参从抛错变为按字符串处理；与原生一致，已在 proposal 的兼容性里写明。
- [导出扩大了 `iframe.ts` 的模块面] → `index.ts` 不转出 `iframe.ts`，不进包的公开 API；该文件本来就导出多个内部函数，做法一致。
- [集成用例的时序敏感] → 只依赖主应用同步参数的变化；本地提交前重复运行确认稳定。

## Migration Plan

单次代码提交生效，无配置或数据迁移；回滚方式为 revert 对应提交。
