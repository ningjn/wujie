# relative-resource-urls Specification

## Purpose

规定子应用挂载在主文档中的 DOM 所使用的相对资源地址如何以子应用基准地址解析，并保持浏览器对响应式图片候选和特殊 URL 的原生解释，避免加载到主应用的错误资源。

## Requirements

### Requirement: 子应用资源属性以子应用地址解析
系统 SHALL 将子应用创建或插入的资源元素中需要补全的相对 URL 以子应用地址解析，不得错误地以主应用地址解析；绝对地址、仅 fragment 引用和数据地址 SHALL 保持原生语义。

#### Scenario: 动态元素和模板子树的地址一致
- **WHEN** 子应用通过属性赋值、`setAttribute` 或 `innerHTML` 插入含相对资源地址的图片、媒体、链接或 SVG image
- **THEN** 系统 SHALL 将对应资源地址解析到子应用基准地址

#### Scenario: 基准地址不可用
- **WHEN** 元素在尚无可用子应用基准地址时出现
- **THEN** 系统 SHALL 不因地址补全抛出异常或阻断模板渲染

### Requirement: srcset 地址补全保持候选语义
系统 SHALL 对 `srcset` 中真正的多个候选分别补全相对地址，且 SHALL 保留描述符、分隔符与数据 URL 的含义；不得把无空白的带逗号 URL 误拆成多个候选。

#### Scenario: 含空白分隔的多个候选
- **WHEN** `srcset` 为 `a.png, b.png 2x`
- **THEN** 系统 SHALL 分别补全两个候选 URL 并保留 `2x` 描述符

#### Scenario: 无空白的带逗号 URL
- **WHEN** `srcset` 为 `a.png,b.png`
- **THEN** 系统 SHALL 按浏览器解析结果保留为单个 URL，并以子应用基准地址整体补全

#### Scenario: data URL 中的逗号
- **WHEN** 候选 URL 是包含逗号的 `data:` URL
- **THEN** 系统 SHALL NOT 将 URL 中的逗号当作候选分隔符
