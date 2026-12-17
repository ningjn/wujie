# Spec Delta

## ADDED Requirements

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
