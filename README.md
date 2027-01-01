# 卫戍终端 · StrongholdHub

《明日方舟》卫戍协议的 Windows 桌面工具。在独立窗口里查看实时阵容、回放对局、规划商店和推演站位，游戏画面上不叠加界面。

> 当前源码版支持右键头像查资料、预演 Boss 路线、放大棋盘、切换地形、点选禁用盟约和键盘浏览商店。调色盘、明暗切换和设置在右上角。下方截图来自源码版，预览版 5 安装包的界面略有不同。

**[Windows x64 下载与校验](https://github.com/montongyu/StrongholdHub/releases)** · [使用说明](使用说明.md) · [组件、模型和许可](docs/PORTABLE.md)

![卫戍终端打开单人示例第 8 回合，显示棋盘、备战席、商店和换人建议](docs/hub-preview.png)

[工具箱](docs/hub-tools-home.png) · [吞噬计算器](docs/hub-devour.png) · [技能时间轴](docs/hub-timeline.png) · [阵容编辑器](docs/hub-tools-editor.png) · [转职球规划](docs/hub-tools-morph.png) · [装备实验室](docs/hub-tools-gear.png) · [查看深色模式](docs/hub-dark.png) · [卫戍百科](docs/hub-atlas.png) · [干员详情](docs/hub-atlas-detail.png) · [装备搭配](docs/hub-atlas-item.png) · [Boss 路线与攻击覆盖](docs/hub-patrol.png) · [双侧全场](docs/hub-patrol-wide.png) · [Ban 位检测](docs/hub-bans.png) · [招募组合](docs/hub-combos.png) · [通用设置](docs/hub-settings.png) · [调色盘](docs/hub-palette.png) · [快捷倒转](docs/hub-quick.png) · [完整倒转](docs/hub-full.png) · [AI 代打](docs/hub-ai.png) · [战术分析](docs/hub-tactics.png) · [商店规划](docs/hub-market.png) · [DPS 计算器](docs/hub-dps.png) · [助战档案](docs/hub-support.png) · [历史对局](docs/hub-library.png)

历史对局截图使用模拟文件名，展示结果筛选和续看进度。

## 第一次使用

1. 下载 **StrongholdHub-Setup-x64.exe** 安装，或按[便携版说明](docs/PORTABLE.md)解压到本地空目录。便携版请保留同级的 StrongholdHub 和 Stronghold 文件夹。
2. 打开 **卫戍终端.exe**。安装包内置 Electron、Python、倒转工具、AI 运行环境与本地模型，无需另装开发环境。
3. 终端默认启动实时监听，可先于游戏打开。若 Windows 请求权限，请在匹配前确认，等界面显示「等待进入卫戍协议对局」。各局回放保存在本地，不录像。手动停止后可查看示例或导入 JSONL。在「设置 → 通用」中可关闭「启动时自动监听」。

## 常用入口

| 入口 | 快捷键 | 用途 |
| --- | --- | --- |
| 设置 | Ctrl+, | 外观、调色盘、自动监听、策略、快捷键和手动检查更新 |
| 快捷查找 | Ctrl+K | 搜索工具、干员和回合 |
| 全部工具 | Ctrl+T | 搜索、收藏、排序和最近使用 |
| 运行诊断 | 工具箱 → 资料与记录 | 检查游戏窗口、后台监听、AI 与倒转状态 |
| 阿戈尔吞噬计算器 | 工具箱 → 阵容与战术 | 调整站位和方向，查看开场标记、属性与预增层数 |
| 技能时间轴 | 工具箱 → 阵容与战术 | 对照开技事件与逐秒累计伤害 |
| 个人数据中心 | 工具箱 → 资料与记录 | 本地回放通关率、止步回合与筛选回看 |
| 商店概率实验室 | 工具箱 → 装备与运营 | 导入牌库或手动试算，查看预算内概率和目标刷数 |
| 三连收益计算器 | 工具箱 → 装备与运营 | 比较直接出售与补齐晋升后出售的金币差额 |
| 阵容编辑器 | Ctrl+R | 复制局面、调整棋盘与备战席、保存或分享草稿 |
| 转职球规划 | Ctrl+Y | 按目标盟约与人数规划变形同构体，对照闲置装备 |
| 装备实验室 | Ctrl+Q | 锁定装备，比较不同配装的模拟单体输出 |
| 卫戍百科 | Ctrl+L | 搜索八类离线资料，按阶数、伤害类型和本局牌库筛选干员 |
| 头像详情 | 右键或 Shift+F10 | 对照普通与精锐形态，查看装备来源和本局持牌 |
| 阵容建议 | Ctrl+1 | 预览换人、查看盟约成员、把商店干员加入预算 |
| Boss 路线 | 棋盘右上角「路线」 | 预演一圈巡逻、比较攻击覆盖、在总览棋盘显示路线 |
| Ban 位检测 | Ctrl+2 | 对照可招募和已移出卡池的干员 |
| 招募组合 | Ctrl+3 | 按道具、商店等级、携带者、招募目标或盟约查找组合 |
| 盟约叠层 | Ctrl+5 | 按激活状态和增量筛选，展开查看来源 |
| 商店规划 | Ctrl+E | 规划购买顺序、估算找牌概率 |
| 倒转预览 | Ctrl+D | 试算收益、维护保留名单 |
| 自动倒转 | Ctrl+U | 按阶数或盟约选人、快捷买卖、完整倒转策略、装备和信标 |
| AI 代打 | Ctrl+I | 原版作战台、跨版本模型搜索与收藏、预设、校准、单人和联机托管 |

在 **自动倒转** 页选择识别方式，再进入快捷倒转或完整功能。请用管理员方式启动卫戍终端。完整工作台空闲时可直接切换模式。运行时请先按 F9 停止。监听已同步时，自动和高速模式可以直接读取商店、备战席及可确认的装备格，无需逐格点击。

- **自动** 在启动倒转时优先使用实时商店，未同步时本次使用画面识别。
- **装备同步** 自动和高速模式接入监听后，按装备编号、格位和等级盘点。购买、合成、拖动使用和存入装备仓都核对服务器回执。使用盟约之币还会核对金币增量。回执缺失时暂停，不会重复拖动。
- **高速** 需要本人休整商店已同步。共用终端只读监听，仍由前台键鼠操作。连续刷新按服务器回执判断费用和免费次数。未命中目标时，按键续刷无需识别 FREE 图标。商品和价格由监听提供，命中后等卡片落位再购买。卖出时按编号、格位和星级核对持牌，选中后核对详情。仅当同名干员星级不同时才需额外识别选中对象的星级。监听中断或回执不符时暂停，请先核对游戏状态。
- **兼容** 全程使用原版画面识别。回放数据不会用于自动操作。

**自动操作为实验功能。** Ctrl+U 和 Ctrl+I 只打开页面。完整倒转使用独立配置，F8 可在前台游戏中启动或暂停。启动后，即使正在看回放，切回前台官服 PC 游戏也会接管键鼠。按 **F9** 急停。AI 请先做画面自检，只打一局时关闭「自动连打」。切出游戏或关闭独立窗口不能代替停止。自动倒转和 AI 代打互斥。已做离线与模拟验证，尚未完成实机整局验证。识别错误可能造成误买、误卖或合成，请遵守游戏规则并考虑账号风险。

联机与多模型功能见[当前源码的组件安装说明](docs/PORTABLE.md#联机与多模型)。早期 hub-preview-1 下载包仅含单人 AI。

## 源码开发

GitHub 的 Source code 压缩包和 Git 克隆包含终端源码。运行环境、外部工具和模型随便携包提供。Windows x64 开发环境需要 Git、Node.js 22、npm 和 MinGW-w64 或 MSVC。

```powershell
git clone https://github.com/montongyu/StrongholdHub.git
cd StrongholdHub
npm.cmd ci
node node_modules/electron/install.js
npm.cmd run build:native
npm.cmd run build
python -B scripts/bundle-workbench.py --download
npm.cmd run hub
```

主进程在 [src/hub](src/hub)，界面在 [ui/hub](ui/hub)。执行 `npm.cmd run verify:hub` 进行构建、专项测试和隐藏窗口回归。反馈问题时请先移除账号信息和原始对局记录。

## 来源与许可

基于 [c-x-b / Arknights Live](https://github.com/c-x-b/arknights-live/tree/94b00b05748eb5ae4c2e958c161e96dd3194e90b) 二次开发，保留[原项目说明](README.upstream.md)。终端代码沿用 [GPL-3.0-or-later](LICENSE)。其他组件、权重和数据保留各自许可，详见[分发说明](docs/PORTABLE.md)及[素材来源](ASSETS.md)。

免费、非商业的玩家自制工具，与鹰角网络及相关发行方无隶属关系。游戏图像、文字与数据的权利归各自权利人。
