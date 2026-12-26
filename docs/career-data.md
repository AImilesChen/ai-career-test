# AI Career Test · 职业匹配数据与版本记录

## 版本边界

本轮更新本地 Next.js 项目的题库、匹配索引、API、结果说明和报告数据通路。题库为 question-bank-v3.0.0，计分为 career-fit-v2.0.0，职业索引为 onet-us-31.1-r1。职业库用于匹配，独立发布的职业指南和第五套静态设计原型仍按各自版本管理。没有新增 D1 字段。

新客户端创建草稿、更新草稿和提交时在 JSON 中携带 dataVersion。新草稿标识以 draft_v3_ 开头。未带版本的旧客户端仍按旧版 40 题和 10 职业评分，明确的未知版本与跨版本草稿返回 409。旧结果直接读取已存的 result_json 和版本。不要把旧答案改标为新版后重算。部署时需同时发布前后端。外部调用方必须携带新版 dataVersion 才使用新引擎。

## 数据源与商业使用

Includes information adapted from the [O*NET® 31.1 Database](https://www.onetcenter.org/database.html) by the U.S. Department of Labor, Employment and Training Administration (USDOL/ETA). Used under [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/). AI Career Test selected, joined, filtered and rescaled the data and developed its own matching method. USDOL/ETA has not approved, endorsed, or tested these modifications. O*NET® is a trademark of USDOL/ETA.

- [职业数据库许可和例外](https://www.onetcenter.org/license_db.html) 适用于本次使用的官方下载文件。转载或商用分发时保留来源、版本、许可链接和修改说明。网站署名位于 /methodology#data-sources，首页、结果页提供入口，新版报告 PDF 包含来源说明。
- [IPIP 官方公共领域声明](https://ipip.ori.org/) 允许使用、编辑、翻译题项。基于 [ORVIS 计分键](https://ipip.ori.org/newORVISKey.htm) 改写 17 个活动题，源编号在 src/lib/question-bank.ts 中。第 21 题沿用项目原有题目。另有 5 个改写自 [Big-Five Factor Markers](https://ipip.ori.org/newBigFive5broadKey.htm) 的单项工作风格提示，以及 17 个项目价值观、技能和 AI 题。共 22 题有 IPIP 来源，18 题来自项目。
- ORVIS 原有八类兴趣，本项目按活动内容另行映射到六类，未继承原量表的验证结论。未复制或改编 [O*NET Interest Profiler 测评工具](https://www.onetcenter.org/license_tools.html)。其许可与职业数据库不同。
- 这些说明仅覆盖本次引入的数据和题项。不得用官方名称暗示产品获政府认可。未引入第三方在线测评服务，也不向数据源发送答卷。

## 可复现构建

在仓库根目录执行 `python scripts/build-occupation-index.py ../.compass-tools/upgrade`。仅使用 Python 标准库。脚本优先读取本地缓存，缺少文件时下载并验证脚本固定的 SHA-256。发布产物只需仓库中的 src/lib/occupation-index.json。数据源发生变化时先审查新版本和授权再修改校验值。

五份 CSV 分别为 occupation_data、career_interest_types、work_styles、essential_skills 和 transferable_skills。职业名称、说明和编码来自 occupation_data。以 O*NET-SOC 编码连接，仅取六项职业兴趣 OI、五项工作风格影响 WI、五项技能重要性 IM 都齐全的记录，排除建议抑制的值。923 条有兴趣数据，891 条有工作风格数据，最终交集 878 条。职业分布不均，职业类别多并不等同于推荐质量高。

## 计分与局限

- 每项兴趣含三道题。用户 1–5 档按平均值线性转换成 0–100。职业 OI 从 1–7 转到 0–100。兴趣分由六项绝对接近度的 60% 与中心化余弦相似度的 40% 组成。绝对接近度为 100 减去均方根差，余弦从 -1 到 1 映射至 0–100。
- 工作风格按创新、细节、社交、共情、压力承受顺序对照。技能按口头表达、批判性思考、编程、时间管理、主动学习顺序对照。职业属性按各自分布取并列中位百分位，用户自评为线性分，两者比较仅用于探索。职业重要性无法直接测量个人专业能力。
- 综合分按兴趣 65%、工作风格 20%、技能 15% 计算，用未四舍五入分数排序，同分按职业编码。同一 SOC 编码前五字符最多两项。技能代理只覆盖五项，手工、体力、空间等能力未单独估计。权重、阈值与职业多样性规则均为产品假设。
- 六类兴趣极差小于 25 或最高分低于 50 时显示五项固定、不排名的跨领域示例，不显示匹配分，不将示例作为教练和职位推送的首选。付费报告只获得经过白名单处理的摘要和低区分标记。
- 工作价值观高于或等于 75 时给出对应核实问题，包含薪酬、工时、自主、成长、创意、影响。AI 偏好给出实践建议。这些信息不计入排名。不要把美国职业数据外推成特定地区工资或岗位的 AI 使用比例。
- 建议正式推广前用目标用户做题意访谈、间隔复测与推荐相关性评价。比较不同职业背景的覆盖、首选稳定性和各类流失率。工程测试不能替代信度、效度及公平性验证。
