# 卫戍协议 DPS 计算器

- 来源为 [stronghold-dps-calculator](https://github.com/qingjingshenghuo/stronghold-dps-calculator/tree/97361fcdf98e386f7320777afdc3b25ed1461a3a/src)，提交 `97361fcdf98e386f7320777afdc3b25ed1461a3a`。
- 选取上游 `src/engine` 的非测试 TypeScript 文件和 `src/data/generated`。源码按 MIT 许可使用，版权声明见 LICENSE。未引入上游界面或图片。
- 数据版本 V3_1_1，来源 Kengxxiao/ArknightsGameData，具体版本见 data/generated/meta.json。明日方舟数据、文本、角色名称和美术权利归上海鹰角网络科技有限公司及相关权利人所有，不在代码许可范围内。仅供本地非商业粉丝工具使用。
- 终端在 `ui/hub/dps-worker.ts` 独立加载 calculate，交互和结果展示见 `ui/hub/dps.tsx`。
- 本地在 `engine/calc.ts` 增加 `traceSkill`，供无盟约的技能时间轴读取开技、结束事件及逐秒累计伤害。原 `calculate` 入口不采样，计算规则保持不变。
