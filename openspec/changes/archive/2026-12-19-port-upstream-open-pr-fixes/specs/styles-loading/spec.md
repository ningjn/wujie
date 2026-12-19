# Spec Delta

## ADDED Requirements

### Requirement: CSS url 函数的大小写与空白变体
默认 CSS loader SHALL 识别 `url()` 的大小写变体（如 `URL(`）以及括号内引号两侧的 CSS 空白；补全相对地址时 SHALL 保留原有的引号与空白。空地址、`data:` 地址与仅 fragment 的引用 SHALL 保持原样。

#### Scenario: 大写 URL 与引号两侧带空白
- **WHEN** 样式内容为 `URL( "a.png" )` 且存在基准地址
- **THEN** 输出 SHALL 为 `URL( "<补全后的绝对地址>" )`

#### Scenario: 带空白的文档内引用与 data 地址
- **WHEN** 样式内容为 `url( #grad )` 或 `URL( data:image/png;base64,AA )`
- **THEN** 输出 SHALL 与原文一致

### Requirement: 字符串形式的 @import 按子应用地址解析
默认 CSS loader SHALL 把字符串形式的 `@import "x.css"` 与 `@import 'x.css'` 中的相对地址按子应用基准地址补全；`@import url(...)` 形式 SHALL 只被改写一次。

#### Scenario: 内联样式中的字符串形式 import
- **WHEN** 子应用样式含 `@import "theme.css";`
- **THEN** 输出中的地址 SHALL 为按子应用基准地址补全后的绝对地址

#### Scenario: 带媒体查询的 import
- **WHEN** 样式含 `@import 'print.css' print;`
- **THEN** 地址 SHALL 被补全
- **AND** 媒体查询 SHALL 保持不变

#### Scenario: url 形式的 import 不重复改写
- **WHEN** 样式同时含 `url(#id)` 与 `@import`
- **THEN** 文档内引用 SHALL 保持原样

### Requirement: 样式内容按字面嵌入
系统 SHALL 在把样式内容写入模板时按字面写入；内容中的 `$&`、`$$`、`` $` ``、`$'` 等字符序列 SHALL NOT 被当作字符串替换指令。

#### Scenario: 外链样式内容含美元序列
- **WHEN** 入口外链样式的内容含 `content: "$&"`，且被转换为内联 `<style>`
- **THEN** 渲染出的样式文本 SHALL 与原文一致

#### Scenario: 内联样式内容含美元序列
- **WHEN** 入口内联 `<style>` 的内容含 `content: "$'"`
- **THEN** 渲染出的样式文本 SHALL 与原文一致

### Requirement: 禁用的样式表保持为原生 link
系统 SHALL 把入口 HTML 中带 `disabled` 属性的样式表 `<link>` 保留为原生 `<link>`，补全其相对 `href` 并保留其它属性，不转换为内联 `<style>`；引号值中的 `disabled` SHALL NOT 被误判为属性。

#### Scenario: disabled 样式表
- **WHEN** 入口含 `<link rel="stylesheet" disabled href="a.css">`
- **THEN** 渲染根中 SHALL 出现一个带 `disabled` 的 `<link>`
- **AND** 其 `href` SHALL 为补全后的绝对地址
- **AND** 该样式表 SHALL NOT 被转换为内联 `<style>`

#### Scenario: 引号内的 disabled
- **WHEN** 入口含 `<link rel="stylesheet" title="not disabled" href="a.css">`
- **THEN** 该样式表 SHALL 按普通样式表处理，转换为内联 `<style>`
