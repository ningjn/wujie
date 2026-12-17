# Spec Delta

## MODIFIED Requirements

### Requirement: 渲染根内的外链样式按绝对地址去重
系统 SHALL 在同一渲染根（shadow-root 模式的 ShadowRoot，或降级模式的渲染 iframe 文档）内，对绝对地址相同的外链样式只生成一份 `<style>` 元素。去重查找域 SHALL 由系统持有的渲染根身份决定，SHALL NOT 依赖插入点在子应用侧可见的节点根查询结果推断。

#### Scenario: 入口 HTML 已内联同地址样式时不再重复注入
- **WHEN** 子应用运行时向渲染根动态插入 `<link rel="stylesheet" href="X">`，且该渲染根内已存在绝对地址为 X 的 `<style>`
- **THEN** 系统 SHALL 不为 X 生成第二份 `<style>`
- **AND** 系统 SHALL 将该 `<link>` 从渲染根中移除（沿用既有的注释占位策略）

#### Scenario: 子应用侧根查询被改写时查找域仍为渲染根
- **WHEN** 子应用在 shadow-root 模式向渲染根动态插入 `<link rel="stylesheet" href="X">`，渲染根内已存在绝对地址为 X 的 `<style>`，且插入点节点在子应用侧调用 `getRootNode()` 返回的是运行 JS 的 sandbox iframe 文档（节点根查询已被框架改写）而非渲染根本身
- **THEN** 系统 SHALL 不为 X 生成第二份 `<style>`

#### Scenario: 降级模式下同样按渲染根去重
- **WHEN** 降级渲染场景下子应用向渲染 iframe 文档动态插入 `<link rel="stylesheet" href="X">`，且该文档内已存在绝对地址为 X 的 `<style>`
- **THEN** 系统 SHALL 不为 X 生成第二份 `<style>`

#### Scenario: 不同地址的样式互不影响
- **WHEN** 渲染根内已存在绝对地址为 X 的 `<style>`，子应用插入绝对地址为 Y 的 `<link>`
- **THEN** 系统 SHALL 为 Y 正常生成 `<style>` 并加载其内容

### Requirement: 加载失败的样式不阻断后续重试
系统 SHALL 仅在该绝对地址的样式内容实际存在时，才把该地址视为「已加载」；当样式请求失败、内容为空时，系统 SHALL NOT 保留该地址的去重标记，使得后续对同一地址的插入能够重新加载并注入内容。

#### Scenario: 首次加载失败后再次插入同一地址
- **WHEN** 子应用首次插入的 `<link>` 指向的 CSS 请求失败，且随后再次插入同一地址的 `<link>`
- **THEN** 系统 SHALL 重新请求该地址的 CSS
- **AND** 系统 SHALL 将请求到的 CSS 内容注入渲染根

#### Scenario: 入口 HTML 内联失败时不得留下已加载标记
- **WHEN** 入口 HTML 中的外链 CSS 加载失败、内容为空
- **THEN** 系统 SHALL NOT 在渲染根内留下带该地址去重标记的样式元素
- **AND** 系统 SHALL 输出一个指向该地址的 `<link>`（按 `href` 重建）交给浏览器自行重试
- **AND** 该 `<link>` 的 `href` SHALL 经属性转义并以绝对地址输出
