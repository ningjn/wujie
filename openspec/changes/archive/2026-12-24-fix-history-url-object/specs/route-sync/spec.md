# Spec Delta

## ADDED Requirements

### Requirement: 子应用 history 方法接受 URL 对象
系统在接管子应用的 `history.pushState` 与 `history.replaceState` 时，SHALL 接受与浏览器原生方法一致的 `URL` 对象作为地址入参，且 SHALL NOT 因此抛出异常；传入 `URL` 对象与传入其等价地址字符串 SHALL 得到相同结果：子应用地址 SHALL 更新，主应用地址上的同步参数 SHALL 随之更新。

#### Scenario: URL 对象与等价字符串结果一致
- **WHEN** 子应用先后以地址字符串和指向同一地址的 `URL` 对象调用 `pushState`（或 `replaceState`）
- **THEN** 两次调用后的子应用地址 SHALL 相同
- **AND** 主应用地址上的同步参数 SHALL 相同

#### Scenario: 字符串与 URL 对象交替调用
- **WHEN** 子应用以字符串调用之后，再以 `URL` 对象调用另一个地址
- **THEN** 子应用地址与主应用同步参数 SHALL 更新为新地址

### Requirement: history 方法的既有入参保持原行为
系统在接管子应用的 history 方法时，SHALL 保持既有的字符串入参、`null` 入参与省略入参的行为不变；省略地址或传入 `null` 时 SHALL 写入历史记录状态，而地址 SHALL 保持不变。

#### Scenario: 省略地址入参
- **WHEN** 子应用调用 `pushState` 或 `replaceState` 时只传入状态与标题
- **THEN** 历史记录状态 SHALL 被写入
- **AND** 子应用地址 SHALL 保持不变

#### Scenario: 传入 null
- **WHEN** 子应用调用 `pushState` 或 `replaceState` 时地址入参为 `null`
- **THEN** 历史记录状态 SHALL 被写入
- **AND** 子应用地址 SHALL 保持不变
