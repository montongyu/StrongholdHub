# Windows x64 便携版

## 预览版 5

点顶部齿轮或按 Ctrl+, 打开设置。窄窗口下先点左上角按钮展开导航。通用页可调整监听、动效、外观、布局和策略。「关于 → 检查更新」只在手动点击后查询 GitHub 发布列表，忽略草稿和缺少安装包或校验文件的版本。请在发布页下载，核对 SHA256 后再安装。

在「设置 → 调色盘」选择强调色、字号和圆角。可在本机保存最多 8 套主题。AI 内嵌页、独立作战台和完整倒转会同步这些外观参数。主窗口还可单独调整玻璃不透明度。

## 实时、回放与 AI

切到「回放」只改变查看的内容，监听和逐局保存继续进行。点「实时」返回当前对局。需要停止时，在实时页点「停止监听」。

商店规划按本回合各席最后一次完整持牌计算。全队同步建立快照，查看队友时收到的完整清单只更新对应席位。上阵名单不覆盖备战席。缺少完整清单时等待同步。刷新概率基于同步时刻的牌库，队友后续买卖会影响实际结果。

按 **Ctrl+I** 打开原版作战台。首次使用默认选 0.8.41。先选设备、用「校准」检查识别区域，再做「画面自检」和「演练预览」。需要实际执行时才选择单回合辅助或自动托管。只打一局请先关闭「自动连打」。手操监听、预设、榜单、自动表情和恢复选项以当前版本界面为准。

切回终端、切换查看页面或关闭独立窗口不会停止托管。按 **F9** 或点「停止代打」，待任务结束后再切版本。终端会记住版本。点「独立窗口」可以完整显示作战台和原版确认弹窗，关闭该窗口会嵌回终端。终端不主动开启游戏悬浮窗。

作战台显示终端监听到的本局禁用、就绪和交易状态。触发模式冲突、未完成交易或单轮已就绪保护后，等状态恢复再启动。推荐模型需手动选用。终端自带的实时监听与原版 AI 的感知设置各自独立。原版默认使用 AI 识图，需要抓包时在作战台选择「抓包加速」，按原版提示以管理员身份运行。Ban 位、窗口缩放、策略、就绪和连打按作者实现运行，终端不额外补点、不自动替换模型。请在本机确认识别结果和所选设备，尤其注意联机会影响队友。

## 自动倒转

请用管理员方式启动卫戍终端。

在「自动倒转」中先选识别方式，再进入「快捷」或「完整功能」。默认「自动」在启动倒转时优先读取本局实时商店，未同步时使用原版画面识别。「高速」要求本人的休整商店已同步，「兼容」只用画面。工作台空闲时可直接切换。自动和高速模式在商店已同步时可直接识别商店、盘点备战席和装备。

高速模式连续刷新时取消固定冷却。收到本次刷新回执后，若没有目标或保留项，持牌、装备、金币均未变化，且服务器确认刷新费用为零、免费次数大于零，即可继续按键刷新，无需识别 FREE 图标。命中目标、到达刷新上限或单次手动刷新时仍等待画面停稳。

快捷模式只做单张买卖。按赛季核对合成张数，星极等二合一干员若即将合成，会先暂停，请手动处理后重新同步。监听确认已有两张同名普通干员时，会在买入第三张前停下。需要处理三连奖励时请使用「完整功能」。余额保护的补金币主目标在「倒转计划 → 运营」中设置，目标失效时请重新选择。

使用监听时仍需保持游戏在前台。终端只读监听，键鼠操作后会核对回执。交易未确认或装备正在补位时，请等待「商店已同步」再盘点。若超时暂停，请先检查游戏再重新启动。按 F9 急停。

## EXE 安装版

双击本次构建的 StrongholdHub-Setup-x64.exe，选择空目录，安装后从桌面或开始菜单打开「卫戍终端」。安装包内置应用、工具、模型和运行环境。安装无需管理员权限。启动后默认自动监听，Windows 可能要求授权。可在「设置 → 通用」关闭下次启动监听。卸载前请退出应用，卸载时保留个人回放。程序未签名，安装前请核对同目录的 SHA256SUMS.txt。

要直接运行解压目录中的 **卫戍终端.exe**，请保留同级的 StrongholdHub 和 Stronghold 文件夹。也可以用安装程序的静默解压模式。在命令提示符执行 `StrongholdHub-Setup-x64.exe /S /PORTABLE /D=C:\HubOffline`，会将程序写入指定空目录，不写卸载注册表项或创建快捷方式。

## ZIP 便携版（提供 ZIP 的旧版）

取得对应版本的 StrongholdHub-Windows-x64.zip，在本地完整解压。顶层的「启动卫戍终端.cmd」打开独立窗口。「离线自检.cmd」使用模拟商店和合成图片检查倒转、识别、校位与模型加载。离线自检不启动监听，也不会请求提权。

建议使用较短的解压目录，避免 Windows 长路径限制。请保留相邻的两个文件夹。升级时解压到新目录，旧目录中的个人回放请自行备份。若缺少系统运行库，可从 [Microsoft](https://learn.microsoft.com/zh-cn/cpp/windows/latest-supported-vc-redist) 安装 x64 Visual C++ 运行库。

## 便携包布局

```text
启动卫戍终端.cmd
离线自检.cmd
StrongholdHub/
  src/  ui/  scripts/  vendor/  native/  dist/  bin/
  node_modules/electron/dist/
  runtime/python.exe
  workbench.zip  workbench.sha256
Stronghold/
  Core/stronghold-protocol-assistant/
  AI/arknights-stronghold-ai/
    stronghold_maa/models/
    stronghold_maa/resource/base/model/ocr/
    stronghold_rl_ai/
```

从 Git 克隆开发时，可将便携包的 Stronghold 目录放在克隆目录旁边，并将 StrongholdHub/runtime 复制到克隆目录内。也可以在小助手和 stronghold_maa 目录分别安装 .venv，依各自 requirements.txt 准备依赖与模型。保留原有 V8 通才权重与 OCR 资源。游戏适配版本为 2.8.01，数据版本 V3_1_1。

## 联机与多模型

工作台按版本使用各自的原版程序、运行库、配置和模型。同名权重也可能不同。表内为初始可选项数，包含路由和不同策略，不能相加作为独立模型数量。

| 作战台 | 单人 | 联机 | 代表选项 |
| --- | ---: | ---: | --- |
| [0.8.41](https://github.com/bluenight258/arknights-stronghold-ai/releases/tag/v0.8.41-2.8.01) | 7 | 7 | AlphaArk 0.4.0、MetaV3-Split D2、啊噗噜派、幻雨之秋、叙拉古 V23、维多利亚 V1、V8 通才 |
| [0.8.39](https://github.com/bluenight258/arknights-stronghold-ai/releases/tag/v0.8.39-2.8.01) | 10 | 10 | 血狼 P2、通用条件、MetaV3 上限、兜底 V2、智能路由、Solo20 七套盟约权重 |
| [0.8.38](https://github.com/bluenight258/arknights-stronghold-ai/releases/tag/v0.8.38-2.8.01) | 13 | 11 | 低换位、四策略、阿米娅与复奏 V4、旧版 MetaV3 兜底 |
| 8.2 | 5 | 5 | 血狼 P2 超叠、Tiny3 |
| 8.1 | 5 | — | 血狼破军、变形者集群专精 |

0.8.41 和 0.8.39 的「经济权重」另有 Garrison SP3 和 AlphaStronghold v440 重排器。原版模型库保留导入入口，社区目录中的未适配项目无法直接托管。外部大模型需要自行配置服务和凭据。不要分享含密钥的个人配置。

完整包首次打开某版会校验并解压到 `%APPDATA%\StrongholdHub\AI\original-2\版本编号`，例如 41 表示 0.8.41。版本间分别保存数据，升级前请备份。作战台服务只绑定本机 127.0.0.1。打开「AI 代打」不会启动实战。终端负责启停和与倒转互斥，任务参数交给原版控制器。

从源码构建时，同级 Stronghold/AI/arknights-stronghold-ai 保留 [812fcbf](https://github.com/bluenight258/arknights-stronghold-ai/tree/812fcbfd9e1719153bf7d0b659ef758d7c1c674b) 及上述 V8 文件，供 V8 导入、旧版回归测试与打包使用。将 workbench.zip 和 workbench.sha256 从完整包复制到项目根目录，或在 Windows x64、Python 3.11+ 环境执行以下命令。构建工具会下载缺失的发行包、校验 SHA-256，生成去重归档至 release/coop-kit。打包需要保留原归档。

```powershell
python -B scripts/bundle-workbench.py --download
python -B scripts/hub_models.py
node scripts/start.js --hub --hub-check --coop-only --all-workbenches
```

以下为上游特定版本的配对测试记录，不能作为本终端的联机胜率。

| 来源 | 模型 | 局数 | R14 | R15 |
| --- | --- | ---: | ---: | ---: |
| [v8.2](https://github.com/bluenight258/arknights-stronghold-ai/tree/v8.2-2.8.01) | 血狼 P2 超叠 | 512 | 92.2% | 85.4% |
| [v8.1](https://github.com/bluenight258/arknights-stronghold-ai/tree/v8.1-2.8.01) | 血狼破军 | 504 | 93.06% | 84.13% |
| [v8.1](https://github.com/bluenight258/arknights-stronghold-ai/tree/v8.1-2.8.01) | 变形者集群专精 | 512 | 86.52% | 75.39% |

旧版[联机适配](../scripts/hub_coop.py) 参考 [LaCampanella1811 的联机项目](https://github.com/LaCampanella1811/arknights-stronghold-coop-autopilot/tree/5ce3001c49e8515fd1fb49dc2ef40cfffec22ec9) 的大厅识别、队友栏过滤和超时检测（AGPL-3.0-only）。沿用新版的轮选和结算检查，增加按钮复核，卡住时停止。上述旧版逻辑只留作回归对照，当前作战台没有调用。

## 来源和分发条件

本包供非商业交流。软件许可、权重条款与游戏素材权利分别适用。请保留原作者署名、许可和相关声明。模型按上游发布原件提供，终端的 GPL 许可不授予第三方权重和美术素材的商用权。

- [Arknights Live](https://github.com/c-x-b/arknights-live/tree/94b00b05748eb5ae4c2e958c161e96dd3194e90b) 和本终端按 [GPL-3.0-or-later](../LICENSE) 分发。见 [ASSETS.md](../ASSETS.md)、[StrongholdLab](../vendor/stronghold-lab/NOTICE.md)、[Stronghold-Protocol](../vendor/stronghold-sim/UPSTREAM.json)、[ArkWei](../vendor/arkwei/UPSTREAM.md) 和 [DPS 计算器](../vendor/stronghold-dps/UPSTREAM.md)。
- [Hidden-Player / 卫戍协议小助手 v2.1.8](https://github.com/Hidden-Player/stronghold-protocol-assistant/tree/7eb533387af674f66bd2ed94df4d30bd37c2b9e7)，MIT。通过独立进程使用原版工作台、识别、窗口控制和交易校验模块。终端从本地文件加载界面，不开启 HTTP 监听，不运行原版独立更新程序。
- [bluenight258 / Arknights Stronghold AI](https://github.com/bluenight258/arknights-stronghold-ai/tree/v0.8.41-2.8.01)，原创程序 AGPL-3.0-only，所含其他组件沿用[各自许可](https://github.com/bluenight258/arknights-stronghold-ai/blob/v0.8.41-2.8.01/NOTICE.md)。原版发行包、[8.3.5.2 可选 Node 后端](https://github.com/bluenight258/arknights-stronghold-ai/releases/tag/v8.3.5.2-2.8.01)、[ArkHarness v0.7.0](https://github.com/ArkStrongholdRL/ArkHarness/releases/tag/v0.7.0) 导入来源和摘要见 [bundle-workbench.py](../scripts/bundle-workbench.py)。终端入口见 [workbench.ts](../src/hub/workbench.ts) 和 [workbench_host.py](../scripts/workbench_host.py)。
- V8 通才、备用模型及 PP-OCRv4 来自 [bluenight258 发布的 v8.0-2.8.01](https://github.com/bluenight258/arknights-stronghold-ai/releases/tag/v8.0-2.8.01)。按原始 SHA256SUMS.txt 校验，通才文件 generalist_v7_2801.onnx 在本包中命名为 local_solo2801.onnx，内容未经修改。备用 best.onnx 保留原名。模型再利用请核对[上游声明](https://github.com/bluenight258/arknights-stronghold-ai/blob/812fcbfd9e1719153bf7d0b659ef758d7c1c674b/NOTICE.md)和[模型库声明](https://github.com/bluenight258/arknights-stronghold-models/blob/main/NOTICE.md)。对适用 [CC BY-NC 4.0](https://creativecommons.org/licenses/by-nc/4.0/) 的权重须署名、注明改动且仅限非商业用途。
- [Python 3.12.10](https://www.python.org/downloads/release/python-31210/) 使用 Windows 嵌入版。[Electron 45.3.2](https://github.com/electron/electron/releases/tag/v45.3.2) 运行库附带 LICENSE 及 Chromium 许可。界面依赖的许可在便携版 StrongholdHub/notices 目录。
- [MaaFramework v6.0.0 源码及构建说明](https://github.com/MaaXYZ/MaaFramework/tree/20a8a4a0729a95d6d4b4347e2c86927eacae4b23)，LGPLv3。运行库以独立文件随 Python 包提供，可替换。仅使用桌面输入组件。OCR 组件来自 [RapidOCR](https://github.com/RapidAI/RapidOCR) 和 [PaddleOCR](https://github.com/PaddlePaddle/PaddleOCR)。Python 组件版本、来源和许可见 runtime/Lib/site-packages 下各 dist-info。

## 构建便携版

在干净的 Windows x64 工作区按首页构建，使用以上固定版本的两个 Git 仓库和上游对应的模型文件。使用 Python 3.12 x64，准备 release/hub-kit/python.zip（官方 python-3.12.10-embed-amd64.zip）和独立安装的 wheel 目录。

```powershell
python -m pip install --only-binary=:all: --no-compile --target release/hub-kit/site-packages -r scripts/portable-requirements.txt
python scripts/pack-hub.py
```

脚本只从固定提交导出源码，额外复制构建目录、运行库、指定权重及许可证。每次请使用新的输出路径。GitHub 发布附件另附 SHA256SUMS.txt。

构建 EXE 需要 x64 MinGW-w64 的 gcc、windres 和 [NSIS 3.0.4.1](https://github.com/electron-userland/electron-builder-binaries/releases/download/nsis-3.0.4.1/nsis-3.0.4.1.7z)。工具包 SHA-256 为 9877df902530f96357d13a7a31ae2b9df67f48b11ffc9a1700a7c961574ec5fa。核对后将 NSIS 解压至 release/hub-kit/nsis，用以下命令生成安装程序、完整运行目录和校验文件。

```powershell
python scripts/pack-hub.py windows --setup
```
