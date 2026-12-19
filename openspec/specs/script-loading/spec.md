# script-loading Specification

## Purpose

约束子应用脚本资源在被配置为忽略时的加载行为，使异步、延迟与普通脚本遵循同一优先级，避免框架意外重复获取或执行本应由子应用自行处理的脚本。

## Requirements

### Requirement: 脚本忽略规则优先于异步加载标记
系统 SHALL 在脚本被配置为忽略时不主动拉取或执行其内容，`async` 与 `defer` 标记不得改变忽略规则的优先级。

#### Scenario: 忽略异步脚本
- **WHEN** 子应用外链脚本同时带有 `async` 且命中忽略配置
- **THEN** 系统 SHALL NOT 通过框架资源加载器请求或执行该脚本

#### Scenario: 忽略延迟脚本
- **WHEN** 子应用外链脚本同时带有 `defer` 且命中忽略配置
- **THEN** 系统 SHALL NOT 通过框架资源加载器请求或执行该脚本

#### Scenario: 未忽略脚本维持原行为
- **WHEN** `async` 或 `defer` 脚本没有命中忽略配置
- **THEN** 系统 SHALL 继续按现有加载顺序获取其内容

### Requirement: 脚本请求出错时只通知一次 loadError
系统 SHALL 在外链脚本请求返回 HTTP 错误时只调用一次 `loadError`，不得重复通知。

#### Scenario: 脚本返回错误状态码
- **WHEN** 外链脚本请求返回 HTTP 错误状态码
- **THEN** `loadError` SHALL 被调用一次
