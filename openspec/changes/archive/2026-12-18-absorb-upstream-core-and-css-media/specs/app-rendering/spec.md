# Spec Delta

## ADDED Requirements

### Requirement: 模板基准地址不可用时安全退化
系统 SHALL 在解析子应用非空模板时允许 `baseURI` 暂时不可用，不得因此中断模板解析或留下无法继续挂载的半初始化渲染根。

#### Scenario: 非空模板没有可用 baseURI
- **WHEN** 子应用非空模板的资源解析阶段无法取得有效的 `baseURI`
- **THEN** 系统 SHALL 继续处理模板并完成可用的渲染根准备

#### Scenario: 正常基准地址保持原行为
- **WHEN** 子应用有可用的基准地址且收到非空模板
- **THEN** 系统 SHALL 保持现有模板资源解析和渲染结果
