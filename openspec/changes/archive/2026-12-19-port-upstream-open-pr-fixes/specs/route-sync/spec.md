# Spec Delta

## ADDED Requirements

### Requirement: 同步参数键名按应用名编码
系统 SHALL 在写入或更新子应用的路由参数时对参数键名（即应用名）做 URL 编码，使含 `+`、`&`、`=` 等字符的应用名经查询串往返后保持原值。

#### Scenario: 应用名含加号
- **WHEN** 应用名为 `reports+archive` 且开启路由同步
- **THEN** 主应用 URL 中的参数键 SHALL 为 `reports%2Barchive`
- **AND** 页面刷新后 SHALL 能还原该应用的路由

#### Scenario: 其它参数保持原文
- **WHEN** 主应用 URL 含 `filter=one+two` 且子应用同步路由
- **THEN** 该参数 SHALL 保持原文不变

### Requirement: 含 http 子串的普通路由不按整页跳转处理
系统 SHALL 仅在同步的子应用地址以 `http://` 或 `https://` 开头（不区分大小写）时才按整页跳转处理；路由路径或查询参数中仅含 `http` 子串的普通路由 SHALL 保持为子应用路由。

#### Scenario: 路由路径含 http
- **WHEN** 同步的子应用路由为 `/http-cache` 且浏览器进行前进或后退
- **THEN** 系统 SHALL NOT 创建替换子应用的 iframe
- **AND** 子应用容器 SHALL 保持可用

#### Scenario: 查询参数含链接
- **WHEN** 同步的子应用路由为 `/login?redirect=http://x.y/z` 且浏览器进行前进或后退
- **THEN** 系统 SHALL NOT 按整页跳转处理

#### Scenario: 完整的 http 地址仍按整页跳转处理
- **WHEN** 同步的子应用地址为 `https://other.app/page` 且浏览器进行前进或后退
- **THEN** 系统 SHALL 按整页跳转处理

### Requirement: 短路径配置按原文还原
系统 SHALL 在按短路径前缀还原子应用路由时按原文使用配置的路径，不得把其中的 `$&`、`$$`、`` $` ``、`$'` 等字符序列当作字符串替换指令。

#### Scenario: 配置路径含美元序列
- **WHEN** 短路径配置的路径为 `/prices/$&` 且主应用 URL 保存的路由为 `{catalog}/details`
- **THEN** 还原结果 SHALL 为 `/prices/$&/details`
