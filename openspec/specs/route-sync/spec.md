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
