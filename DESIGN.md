# 卫戍终端界面约定

终端在独立窗口里展示对局。棋盘保持最高视觉优先级，侧栏收纳入口，不在游戏内追加界面。

## 画面与信息

- 用原始地图、干员头像和阶数徽章表达站位和牌面。商店左上显示阶数，右下显示价格，名字始终可见。棋盘坐标来自快照。
- 浅色使用瓷白背景，深色使用石墨灰。靛蓝表示当前选择或主要操作。生命、金币和盟约增减同时保留图标、数字或文字。
- 侧栏只放文字品牌。分组用留白和细线。标题与当下能做的操作同行。长解释放进按需展开的区域。
- 控件圆角 10–12 px，浮层和内容区 15–20 px。玻璃效果用于临时浮层。选项列表使用实色背景，避免上下两层文字重叠。

## 交互

- 悬停或键盘聚焦预览，点击固定，Esc 取消。预览与原始快照分离。切换工具、回合时清除旧的关联提示。
- 简短选项使用原生 select 和自定义菜单样式。长名单用 Finder 搜索、方向键浏览和回车确认，中文输入法组词期间不提交。回放跳转只在回放模式提供。
- 选中底、头像和数字就地变化。尊重减少动效、减少透明度与高对比度设置。缩放后保留键盘导航和可见焦点。
- 颜色在 ui/hub/hub.css 和 interaction.css 定义。修改后运行 node scripts/hub-contrast.mjs。构建后运行 npm run check:hub 查看浅色、深色、窄窗口和缩放截图。

## 参考

[awesome-design-md](https://github.com/VoltAgent/awesome-design-md) 中的 [Apple](https://github.com/VoltAgent/awesome-design-md/blob/main/design-md/apple/DESIGN.md) 用图像建立阅读顺序，[Linear](https://github.com/VoltAgent/awesome-design-md/blob/main/design-md/linear.app/DESIGN.md) 用低对比边界组织工作区，[Raycast](https://github.com/VoltAgent/awesome-design-md/blob/main/design-md/raycast/DESIGN.md) 用搜索和键盘快捷操作缩短路径。
