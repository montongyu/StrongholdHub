# ArkWei 叠层模型

- 来源为 [ArkWei-Desktop](https://github.com/xiaozhi309/ArkWei-Desktop/tree/27e27ccc09d948f0cd143ccdd775bfbf455dafcb/vendor/arkwei-core)，提交 `27e27ccc09d948f0cd143ccdd775bfbf455dafcb`。
- 保留上游 `engine.mjs`、`maps.mjs`、`data.mjs`，数据版本 V3_1_1，补丁 1.0.1。源码按上游 Apache-2.0 使用。随附 LICENSE、LICENSE.upstream、NOTICE、ASSETS.md。游戏素材和数据权利归原权利人。
- 终端在 `src/hub/placement.ts` 实现已占用格之间的双人互换搜索，调用上游 simulateRound 对候选排序。实际比较使用 Live 内置战斗引擎。未引入窗口停靠、识别模型、浮层或桌面程序。
