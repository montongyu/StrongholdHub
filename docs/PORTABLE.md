# Windows x64 便携版

## 实时、回放与 AI

切到「回放」只改变查看的内容，监听和逐局保存继续进行。点「实时」返回当前对局。需要停止时，在实时页点「停止监听」。

商店规划按本回合各席最后一次完整持牌计算。全队同步建立快照，查看队友时收到的完整清单只更新对应席位。上阵名单不覆盖备战席。缺少完整清单时等待同步。刷新概率基于同步时刻的牌库，队友后续买卖会影响实际结果。

AI 代打优先使用当前监听到的同模式禁用阵营与附加盟约。联机赛前仅采用唯一一组，单人二选一等待确认。监听缺失时由开局画面识别兜底。中途接管若既无本局禁用数据也已错过开局画面，需等待同步。推荐参考远见、维多利亚及开局策略与已安装模型的兼容性，点击「选用」才切换模型。

窗口模式下，在「AI 代打」选择「整局」和「自动识别窗口」，启动后切回游戏。保持游戏在前台，按 F9 可急停。每次进入休整期，终端根据游戏内容区识别 90% 或 100% 界面缩放。识别不清时沿用同尺寸窗口上次的结果，首次未识别时暂用 100%。也可手动指定游戏内缩放。

从「确定自选编队」接管时，终端会确认当前选择并点击「准备就绪」，不会替你更换自选干员。血狼和变形者模型在对局、回合、余额、备战席占位一致时，可用本人的监听回执确认干员，否则仍会打开详情核对。操作状态和复核原因记录在 AI 目录下的 `stronghold_maa/debug/hub-rounds.log`。

整局和联机连打在完成布阵后会自动就绪。终端分别显示已点击、已发送请求和服务器已确认。只有监听持续正常、未收到本人就绪请求，且重新识别到同一回合的「准备就绪」按钮时，才会补点一次。监听不可用时只点一次。若提示未确认，请手动检查右上角按钮。单回合任务仍由你手动就绪。

## 自动倒转

请用管理员方式启动卫戍终端。

在「自动倒转」中先选识别方式，再进入「快捷」或「完整功能」。默认「自动」在启动倒转时优先读取本局实时商店，未同步时使用原版画面识别。「高速」要求本人的休整商店已同步，「兼容」只用画面。工作台空闲时可直接切换。自动和高速模式在商店已同步时可直接识别商店、盘点备战席和装备。

高速模式连续刷新时取消固定冷却。收到本次刷新回执后，若没有目标或保留项，持牌、装备、金币均未变化，且服务器确认刷新费用为零、免费次数大于零，即可继续按键刷新，无需识别 FREE 图标。命中目标、到达刷新上限或单次手动刷新时仍等待画面停稳。

使用监听时仍需保持游戏在前台。终端只读监听，键鼠操作后会核对回执。遇到监听中断、交易未确认或卡位不符，请先检查游戏再重新启动。按 F9 急停。

## EXE 安装版

双击 [StrongholdHub-Setup-x64.exe](https://github.com/montongyu/StrongholdHub/releases/download/hub-preview-3/StrongholdHub-Setup-x64.exe)，选择空目录，安装后从桌面或开始菜单打开「卫戍终端」。安装包内置应用、工具、模型和运行环境。安装无需管理员权限。启动后默认自动监听，Windows 可能要求授权。可在「策略偏好」关闭下次启动监听。卸载前请退出应用，卸载时保留个人回放。程序未签名，安装前请核对同目录的 SHA256SUMS.txt。

要直接运行解压目录中的 **卫戍终端.exe**，请保留同级的 StrongholdHub 和 Stronghold 文件夹。也可以用安装程序的静默解压模式。在命令提示符执行 `StrongholdHub-Setup-x64.exe /S /PORTABLE /D=C:\HubOffline`，会将程序写入指定空目录，不写卸载注册表项或创建快捷方式。

## ZIP 便携版

下载 [StrongholdHub-Windows-x64.zip](https://github.com/montongyu/StrongholdHub/releases/download/hub-preview-3/StrongholdHub-Windows-x64.zip)，在本地完整解压。顶层的「启动卫戍终端.cmd」打开独立窗口。「离线自检.cmd」使用模拟商店和合成图片检查倒转、识别、校位与模型加载。离线自检不启动监听，也不会请求提权。

建议使用较短的解压目录，避免 Windows 长路径限制。请保留相邻的两个文件夹。升级时解压到新目录，旧目录中的个人回放请自行备份。若缺少系统运行库，可从 [Microsoft](https://learn.microsoft.com/zh-cn/cpp/windows/latest-supported-vc-redist) 安装 x64 Visual C++ 运行库。

## 便携包布局

```text
启动卫戍终端.cmd
离线自检.cmd
StrongholdHub/
  src/  ui/  scripts/  vendor/  native/  dist/  bin/
  node_modules/electron/dist/
  runtime/python.exe
Stronghold/
  Core/stronghold-protocol-assistant/
  AI/arknights-stronghold-ai/
    stronghold_maa/models/
    stronghold_maa/resource/base/model/ocr/
    stronghold_rl_ai/
```

从 Git 克隆开发时，可将便携包的 Stronghold 目录放在克隆目录旁边，并将 StrongholdHub/runtime 复制到克隆目录内。也可以在小助手和 stronghold_maa 目录分别安装 .venv，依各自 requirements.txt 准备依赖与模型。保留原有 V8 通才权重与 OCR 资源。游戏适配版本为 2.8.01，数据版本 V3_1_1。

## 联机与多模型

当前开发版使用 [AI 主分支 812fcbf](https://github.com/bluenight258/arknights-stronghold-ai/tree/812fcbfd9e1719153bf7d0b659ef758d7c1c674b)，含 v0.8.39。Git 克隆版请将该提交置于同级 Stronghold/AI/arknights-stronghold-ai。已有新版完整包可直接使用，早期 hub-preview-1 不含本次联机适配和原生模型。

在终端源码根目录用 GitHub CLI、Python 3.11 或更新版本补齐原生模型。打包需要同样的三个上游原始归档。

```powershell
foreach ($v in 'v8.1', 'v8.2', 'v0.8.39') {
  gh release download "$v-2.8.01" -R bluenight258/arknights-stronghold-ai --pattern '*.zip' --dir release/coop-kit --skip-existing
}
python -B scripts/hub_models.py
```

[模型安装与选择代码](../scripts/hub_models.py) 按发布归档摘要、模型清单和上游逐文件校验核对资源。保留原权重和随附许可，运行 v0.8.39 统一 CPU 引擎。两版血狼在上游同名，破军单独安装在 models/hub-pojun/alphaark_bloodwolf，启用旧规则。以下为上游特定版本的配对测试记录，不能作为本终端的联机胜率。

| 来源 | 模型 | 局数 | R14 | R15 |
| --- | --- | ---: | ---: | ---: |
| [v8.2](https://github.com/bluenight258/arknights-stronghold-ai/tree/v8.2-2.8.01) | 血狼 P2 超叠 | 512 | 92.2% | 85.4% |
| [v8.1](https://github.com/bluenight258/arknights-stronghold-ai/tree/v8.1-2.8.01) | 血狼破军 | 504 | 93.06% | 84.13% |
| [v8.1](https://github.com/bluenight258/arknights-stronghold-ai/tree/v8.1-2.8.01) | 变形者集群专精 | 512 | 86.52% | 75.39% |

[联机适配](../scripts/hub_coop.py) 参考 [LaCampanella1811 的联机项目](https://github.com/LaCampanella1811/arknights-stronghold-coop-autopilot/tree/5ce3001c49e8515fd1fb49dc2ef40cfffec22ec9) 的大厅识别、队友栏过滤和超时检测（AGPL-3.0-only）。沿用新版的轮选和结算检查，增加按钮复核，卡住时停止。仅接入 PC 前台操作，不包含模拟器触控、自动重启游戏或自动确认限制提示。

## 来源和分发条件

本包供非商业交流。软件许可、权重条款与游戏素材权利分别适用。请保留原作者署名、许可和相关声明。模型按上游发布原件提供，终端的 GPL 许可不授予第三方权重和美术素材的商用权。

- [Arknights Live](https://github.com/c-x-b/arknights-live/tree/94b00b05748eb5ae4c2e958c161e96dd3194e90b) 和本终端按 [GPL-3.0-or-later](../LICENSE) 分发。见 [ASSETS.md](../ASSETS.md)、[StrongholdLab](../vendor/stronghold-lab/NOTICE.md)、[Stronghold-Protocol](../vendor/stronghold-sim/UPSTREAM.json)、[ArkWei](../vendor/arkwei/UPSTREAM.md) 和 [DPS 计算器](../vendor/stronghold-dps/UPSTREAM.md)。
- [Hidden-Player / 卫戍协议小助手 v2.1.7](https://github.com/Hidden-Player/stronghold-protocol-assistant/tree/d8a7b2ea7da09493a62da7c3974d37fcf6bed505)，MIT。通过独立进程使用原版工作台、识别、窗口控制和交易校验模块。终端从本地文件加载界面，不开启 HTTP 监听，不运行原版独立更新程序。
- [bluenight258 / Arknights Stronghold AI](https://github.com/bluenight258/arknights-stronghold-ai/tree/812fcbfd9e1719153bf7d0b659ef758d7c1c674b)，原创程序 AGPL-3.0-only，所含其他组件沿用[各自许可](https://github.com/bluenight258/arknights-stronghold-ai/blob/812fcbfd9e1719153bf7d0b659ef758d7c1c674b/NOTICE.md)。随包提供这两套外部工具对应的 Git 源码及许可。终端适配代码在 [hub-control.py](../scripts/hub-control.py)。打包时略去外部 AI 项目的预编译抓包程序，代打采用本地 OCR。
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
