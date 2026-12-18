# Spec Delta

## ADDED Requirements

### Requirement: 入口和插件样式保留 media 条件
系统 SHALL 在将入口 HTML 外链样式、内联样式或插件前后置样式转换为渲染用的 `<style>` 时保留原有 `media` 条件；不存在 `media` 时 SHALL 不添加该属性。入口外链样式因加载失败或被忽略而回退为 `<link>` 时，该 `<link>` 同样 SHALL 保留原有 `media` 条件。

#### Scenario: 入口外链样式的 media
- **WHEN** 子应用入口含 `<link rel="stylesheet" media="print">` 且 CSS 加载成功
- **THEN** 生成的样式 SHALL 仅在 `print` 媒体条件下生效

#### Scenario: 入口内联样式的 media
- **WHEN** 子应用入口含 `<style media="(max-width: 600px)">`
- **THEN** 渲染出的样式 SHALL 保留完整的媒体条件

#### Scenario: 插件前后置样式的 media
- **WHEN** CSS 前置或后置插件提供内联或外链样式及 `media` 条件
- **THEN** 注入的样式 SHALL 保留该条件

#### Scenario: 失败回退时保留加载语义
- **WHEN** 入口外链样式加载失败或被配置为忽略
- **THEN** 系统 SHALL 输出指向该地址的 `<link>` 交给浏览器加载或重试，且 SHALL NOT 留下已加载去重标记
- **AND** 原 `<link>` 带 `media` 时，输出的 `<link>` SHALL 带有相同的 `media`

### Requirement: CSS 本地 fragment 引用不得改写成外链资源
系统 SHALL 在改写 CSS 中的相对 URL 时保留仅 fragment 的本地引用，不得将其补成外部资源地址。

#### Scenario: SVG 渐变引用
- **WHEN** CSS 中使用 `url(#gradient)` 引用当前资源内的渐变
- **THEN** 输出的引用 SHALL 保持 `url(#gradient)` 的本地语义
