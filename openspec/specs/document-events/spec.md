# document-events Specification

## Purpose

定义子应用代理文档事件的派发位置与监听位置必须一致，以及跨 iframe 渲染时事件时间戳的稳定性，使 Vue 3 子应用的自定义事件和事件处理遵循可预期的浏览器语义。

## Requirements

### Requirement: 文档事件派发至对应监听目标
系统 SHALL 使子应用侧 `document.dispatchEvent` 的事件到达同类型 `document.addEventListener` 实际注册的目标，且 SHALL 保留 DOM 原生 `dispatchEvent` 返回值。

#### Scenario: 非降级模式的子应用自定义事件
- **WHEN** 子应用使用 `document.addEventListener` 注册自定义事件并对 `document` 派发该事件
- **THEN** 已注册监听 SHALL 收到该事件一次

#### Scenario: 降级模式的子应用自定义事件
- **WHEN** 降级模式的子应用在文档上注册并派发同一个自定义事件
- **THEN** 已注册监听 SHALL 收到该事件一次

#### Scenario: 主文档转发的事件
- **WHEN** 子应用派发的事件属于主文档监听目标所处理的事件类型
- **THEN** 主文档注册的对应监听 SHALL 收到该事件

### Requirement: 同一事件的时间戳保持稳定
系统 SHALL 在跨 iframe 修正事件时间戳后，对同一个事件对象的重复读取返回相同数值。

#### Scenario: 重复读取事件时间戳
- **WHEN** 同一个事件对象的 `timeStamp` 在跨 iframe 渲染中被连续读取
- **THEN** 每次读取的值 SHALL 相同
