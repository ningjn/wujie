# route-sync Specification

## Purpose

定义子应用路由与主应用 URL 同步时对主应用原有地址、历史记录状态及短路径映射的保护边界，避免微前端的路由更新改变主应用自身的导航语义。

## Requirements

### Requirement: 同步仅修改所属子应用的查询参数
系统 SHALL 在写入或清除子应用路由参数时保留主应用其余查询参数的原始文本，包括重复参数、`+`、无值标志及编码形式；所有参数清空后 SHALL 不留下孤立的 `?`。

#### Scenario: 主应用已有复杂查询参数
- **WHEN** 主应用 URL 含重复键、无值标志和编码后的参数，子应用同步或清理其路由参数
- **THEN** 系统 SHALL 只更新该子应用参数，其他片段 SHALL 保持原文

#### Scenario: 清除最后一个参数
- **WHEN** 子应用参数是查询串的最后一个参数且被清理
- **THEN** 主应用 URL SHALL 不含孤立的 `?`

### Requirement: 路由同步保留主应用历史状态
系统 SHALL 在同步或清理子应用路由参数时保留当前 `history.state`，以维持主应用路由及滚动恢复所需的数据。

#### Scenario: 主应用路由已有状态
- **WHEN** 主应用当前历史记录带有非空 `history.state` 且子应用触发路由同步
- **THEN** 同一历史记录的 `history.state` SHALL 保持不变

### Requirement: 不可解析的短路径安全回退
系统 SHALL 在同步路径中的短路径前缀找不到映射时回退到子应用的原始地址，不得将字符串 `undefined` 写入路径；子应用跨域 href 跳转后前进后退 SHALL 保持可恢复性。

#### Scenario: 未知短路径前缀
- **WHEN** 主应用保存的子应用路由含未知短路径前缀
- **THEN** 子应用 SHALL 使用原始配置地址且路径 SHALL 不含 `undefined`

#### Scenario: 跨域跳转后后退
- **WHEN** 子应用通过 href 导航到其他域名后浏览器返回上一条历史记录
- **THEN** 系统 SHALL 恢复子应用容器而不留下空白渲染区域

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
