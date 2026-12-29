# 阅读任务前端设计规范

以 [Ant Design React 组件总览](https://ant.design/components/overview-cn/) 和 web/package.json 中安装的版本为准。配置入口为 web/src/main.tsx。统一使用 ConfigProvider、简体中文 locale 和 Ant Design App。

## 组件与主题

- 导航使用 Layout、Menu 和 React Router 的 Link。顶部保留当前角色和退出入口，学生可在班级与学习之间切换。
- 表单使用 Input、Input.Password、Input.TextArea 和 Button。提交按钮明确设置 htmlType="submit"。弹窗使用 Modal，保留取消、确认、提交中禁用及键盘操作。
- 统计使用 Table、Statistic、Tag。通用提示、分页、保存状态和加载态复用 web/src/components/common/ui.tsx。
- 优先使用组件默认样式和语义化主题变量。共享样式在 web/src/App.css，页面专属规则就近维护。避免全局覆盖组件内部的按钮、输入框和表格。
- 使用默认蓝色主色、浅灰工作区与白色内容面板。主题调整集中在 ConfigProvider。界面文字至少 12px，统计表头 12px、数据 14px。

## 桌面布局

- 主内容最大宽度 1280px，桌面左右留白 32px，窄屏 16px。自定义 margin、padding、gap 和 gutter 取 4px 或 6px 的倍数。
- 班级标题与创建按钮同排两端对齐。任务列表给标题和日期足够宽度，操作按内容占宽。
- 教师编辑表单按标题、正文、阅读要求单栏排列。学生阅读页左侧正文，右侧阅读要求和操作提示，间隔 24px。词典使用选区旁的 Ant Design Popover。宽度不超过 960px 时折为单栏。
- 先检查桌面，再检查窄屏下长标题、换行、滚动、弹窗、表格和焦点。确认内容不贴边，页面不横向溢出，键盘可完成主要操作。
