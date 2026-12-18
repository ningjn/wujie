# app-rendering Specification

## Purpose

定义无界框架把子应用模板构建为可运行渲染根的完整流程契约：渲染根的准备（head/body 归属、DOM 副作用劫持安装、相对路径基准注入）与模板内容的渲染是两个独立职责，任一方失败或缺省都不应让另一方留下半初始化状态。

## Requirements

### Requirement: 渲染根准备独立于模板内容
系统 SHALL 保证无论模板内容是否为空，渲染根都完成 head/body 赋值与 DOM 副作用劫持的安装，使子应用运行期动态注入的样式与脚本始终被 wujie 接管。

#### Scenario: 模板为空时渲染根仍完成 head/body 赋值
- **WHEN** 系统在模板为空的情况下准备渲染根
- **THEN** 系统 SHALL 仍为渲染根的 head 与 body 建立可用的引用
- **AND** 子应用运行期向该 head 插入样式元素时，系统 SHALL 按非空模板的同等路径接管该元素

#### Scenario: 模板为空时仍安装副作用劫持
- **WHEN** 系统在模板为空的情况下准备渲染根
- **THEN** 系统 SHALL 仍对渲染根的 head/body 安装 appendChild、insertBefore 等副作用劫持
- **AND** 子应用运行期插入的外链样式 SHALL 被转换为 `<style>` 而非原样插入

#### Scenario: 降级模式同样完成渲染根准备
- **WHEN** 系统在模板为空的情况下准备降级渲染的 iframe 文档
- **THEN** 系统 SHALL 仍为该文档安装副作用劫持
- **AND** 系统 SHALL 仍完成相对路径基准的注入

### Requirement: 空模板不产生字面量 undefined 文本
系统 SHALL 在模板为空或未定义时跳过模板内容的渲染，不得把字符串 `undefined` 渲染进渲染根或渲染 iframe 文档。

#### Scenario: 渲染根中不出现 undefined 文本
- **WHEN** 系统在模板为空的情况下准备渲染根
- **THEN** 系统 SHALL NOT 在渲染根中渲染出 `undefined` 文本

#### Scenario: 渲染 iframe 文档中不出现 undefined 文本
- **WHEN** 系统在模板为空的情况下准备降级渲染的 iframe 文档
- **THEN** 系统 SHALL NOT 在该文档中渲染出 `undefined` 文本

### Requirement: 空模板给出可观测告警
系统 SHALL 在因模板为空而跳过内容渲染时输出一次告警，说明子应用标识与被跳过的原因。

#### Scenario: 空模板触发告警
- **WHEN** 系统因模板为空而跳过内容渲染
- **THEN** 系统 SHALL 输出包含子应用标识的告警信息

### Requirement: 非空模板的渲染行为保持不变
系统 SHALL 在模板非空时，按既有流程完成模板解析、样式补丁处理与内容渲染。

#### Scenario: 正常模板完成渲染
- **WHEN** 系统收到非空模板
- **THEN** 系统 SHALL 将模板渲染进渲染根
- **AND** 系统 SHALL 完成渲染根的 head/body 赋值与副作用劫持安装

### Requirement: 重复渲染后最终元素获得元素补丁
系统 SHALL 保证在子应用再次渲染（非保活且已执行过脚本的子应用携带生命周期改造再次进入）时，元素补丁作用于最终留在渲染根中的元素，使其与首次渲染一样具备 `ownerDocument`、`baseURI` 语义；此前未带补丁的元素 SHALL 触发插件钩子 `patchElementHook`，复用而来、已带补丁的元素（如恒定的 head 与 body）不重复触发。shadow-root 模式与降级模式行为一致。

#### Scenario: shadow-root 模式再次渲染后的元素
- **WHEN** 非保活且已执行过脚本、携带生命周期改造的子应用再次进入，渲染根被再次渲染
- **THEN** 系统 SHALL 对最终留在渲染根中、此前未带补丁的每个元素触发插件钩子 `patchElementHook`
- **AND** 最终留在渲染根中的全部元素 SHALL 具备元素补丁提供的 `ownerDocument` 与 `baseURI` 语义，复用而来的 head 与 body 沿用首次渲染的补丁

#### Scenario: 降级模式再次渲染后的元素
- **WHEN** 非保活且已执行过脚本、携带生命周期改造的子应用在降级模式下再次进入，渲染文档被再次渲染
- **THEN** 系统 SHALL 对最终留在渲染文档中、此前未带补丁的每个元素触发插件钩子 `patchElementHook`
- **AND** 最终留在渲染文档中的全部元素 SHALL 具备元素补丁提供的 `ownerDocument` 与 `baseURI` 语义，复用而来的 head 与 body 沿用首次渲染的补丁

#### Scenario: 首次渲染的元素同样获得补丁
- **WHEN** 子应用首次渲染
- **THEN** 系统 SHALL 对渲染根中的每个元素触发插件钩子 `patchElementHook`
- **AND** 这些元素 SHALL 具备元素补丁提供的 `ownerDocument` 与 `baseURI` 语义

### Requirement: 重复渲染保留内联事件编译与相对地址绝对化
系统 SHALL 保证再次渲染后，最终留在渲染根中的元素的内联事件属性已完成子应用作用域编译，相对资源地址已转换为绝对地址，与首次渲染一致。

#### Scenario: 再次渲染后的内联事件与资源地址
- **WHEN** 携带内联事件属性与相对资源地址的模板被再次渲染
- **THEN** 最终留在渲染根中的对应元素的内联事件属性 SHALL 为已编译形态
- **AND** 其资源地址属性 SHALL 为绝对地址

### Requirement: 渲染根内只保留一个 html 元素
系统 SHALL 在每次真实渲染后保证渲染根内只存在一个 html 元素，且该元素承载本次渲染的内容；此前因模板为空或历次渲染留下的 html 元素 SHALL 被移除。

#### Scenario: 空骨架被真实渲染替换
- **WHEN** 渲染根因模板为空而留有空骨架，随后收到非空模板
- **THEN** 渲染根内 SHALL 只有一个 html 元素
- **AND** 该元素 SHALL 包含本次渲染的 head 与 body

#### Scenario: 再次渲染不残留空壳
- **WHEN** 非保活且已执行过脚本、携带生命周期改造的子应用再次进入，渲染根被再次渲染
- **THEN** 渲染根内 SHALL 只有一个 html 元素
- **AND** 该元素 SHALL 包含本次渲染的内容

### Requirement: 渲染根 html 元素的能力指向内容承载元素
系统 SHALL 保证子应用侧依赖渲染根 html 元素的能力——`document.documentElement`、`document.scrollingElement` 以及 html 元素的 `parentNode` 与 `getBoundingClientRect` 补丁——在每次渲染后都作用于承载当前内容的 html 元素。

#### Scenario: 再次渲染后 documentElement 即内容承载元素
- **WHEN** 渲染根被再次渲染，子应用读取 `document.documentElement`
- **THEN** 系统 SHALL 返回承载本次内容的 html 元素
- **AND** 该元素的 `parentNode` SHALL 为子应用脚本所在的文档

#### Scenario: 再次渲染后内容承载元素具备 html 补丁
- **WHEN** 渲染根被再次渲染
- **THEN** 承载本次内容的 html 元素 SHALL 具备 `parentNode` 与 `getBoundingClientRect` 补丁

### Requirement: 模板基准地址不可用时安全退化
系统 SHALL 在解析子应用非空模板时允许 `baseURI` 暂时不可用，不得因此中断模板解析或留下无法继续挂载的半初始化渲染根。

#### Scenario: 非空模板没有可用 baseURI
- **WHEN** 子应用非空模板的资源解析阶段无法取得有效的 `baseURI`
- **THEN** 系统 SHALL 继续处理模板并完成可用的渲染根准备

#### Scenario: 正常基准地址保持原行为
- **WHEN** 子应用有可用的基准地址且收到非空模板
- **THEN** 系统 SHALL 保持现有模板资源解析和渲染结果
