# asset-loading Specification

## Purpose

定义无界框架在加载子应用入口 HTML 与外链资源时的缓存与过滤规则契约：失败的加载不得让后续重试读到空结果，也不得清掉更新的缓存；资源过滤规则对每个地址独立判定。

## Requirements

### Requirement: 入口 HTML 请求失败后可重试
系统 SHALL 在子应用入口 HTML 请求返回 HTTP 错误或网络失败时清除该地址的缓存项，使后续以同一地址启动时重新发起请求；迟到的失败 SHALL NOT 清除其后新请求写入的缓存项。

#### Scenario: 入口返回 HTTP 错误后重试
- **WHEN** 入口 HTML 请求返回 HTTP 错误状态码，随后服务恢复并再次启动同一地址
- **THEN** 系统 SHALL 重新请求入口 HTML
- **AND** 新的解析结果 SHALL 被缓存

#### Scenario: 迟到的失败不清掉更新的请求
- **WHEN** 某地址的旧请求在缓存被清理并重新发起请求之后才失败
- **THEN** 系统 SHALL NOT 清除新请求写入的缓存项

### Requirement: 资源过滤规则对每个地址独立判定
系统 SHALL 保证 `jsExcludes`、`cssExcludes`、`jsIgnores`、`cssIgnores` 等过滤规则对每个资源地址独立判定；使用带 `g` 或 `y` 标志的正则时，匹配结果 SHALL NOT 受前一次匹配留下的 `lastIndex` 影响，且 SHALL NOT 改变调用方所持正则的 `lastIndex`。

#### Scenario: 全局正则连续匹配
- **WHEN** 以 `/.js$/g` 作为过滤规则连续匹配多个资源地址
- **THEN** 每个地址 SHALL 按其自身是否以 `.js` 结尾被判定

#### Scenario: 粘性正则连续匹配
- **WHEN** 以 `/^https:/y` 作为过滤规则连续匹配多个资源地址
- **THEN** 每个地址的判定结果 SHALL 与 `lastIndex` 为零时一致
- **AND** 调用方所持正则的 `lastIndex` SHALL 保持不变
