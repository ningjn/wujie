# Spec Delta

## ADDED Requirements

### Requirement: 脚本请求出错时只通知一次 loadError
系统 SHALL 在外链脚本请求返回 HTTP 错误时只调用一次 `loadError`，不得重复通知。

#### Scenario: 脚本返回错误状态码
- **WHEN** 外链脚本请求返回 HTTP 错误状态码
- **THEN** `loadError` SHALL 被调用一次
