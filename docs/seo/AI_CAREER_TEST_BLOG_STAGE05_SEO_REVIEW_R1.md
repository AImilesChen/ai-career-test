# AI Career Test Blog — 第5步 SEO 专项复核 R1

- 范围：仅 `feat/blog-stage4-additive` 的 Blog 增量代码
- 基线提交：`b453c1f4041ae0b186df841351d5497266bd95f2`
- 复核依据：Blog 增量 PRD R1、内容规范 R1、SEO 上线复核合同
- 结论：**GO（代码级 SEO 闸门）**
- 生产影响：无；本阶段未合并、未部署、未提交 GSC/Bing、未发布文章

## 1. 范围保护

本次未重做前4步，未改测评、登录、报告、Growth、职业库、面试库、简历、定价、订单、Stripe、现有页面文案或视觉。只检查 Blog 增量的 indexability、sitemap、canonical、metadata、结构化数据及搜索意图发布门禁。

## 2. 通过项

- `/blog` 可索引；分页和分类查询参数为 `noindex,follow`，canonical 固定 `/blog`。
- 草稿、审核中、定时未到、归档及未知文章公开地址返回404；已下线且有历史公开版本的地址返回410，并携带 `X-Robots-Tag: noindex, nofollow`。
- `/admin/blog*` 同时具备页面级 `noindex,nofollow,noarchive`、响应头级 `X-Robots-Tag`、`private,no-store`，并被 robots 禁止抓取。
- sitemap 仅在 Blog flag 开启时追加 `/blog`；文章查询只选择 `published`、存在 `published_revision_id` 且发布时间已到的记录。
- Blog查询失败时返回原有完整 sitemap，不会清空或删减既有URL。
- 已发布文章使用自指 canonical、唯一H1、SEO title、meta description、OG/Twitter、BlogPosting与BreadcrumbList。
- 发布门禁要求 `primary_query_intent` 与 `intent_conflict_checked_at`，因此未做现有 Guides、ATS Resources、Careers、Interview Prep、Resume Templates 意图比对的文章无法发布。

## 3. 本轮必要修复

仅修复已发现的4个SEO合同缺口：

1. 文章 SEO title 改为 absolute title，避免根布局模板再次追加品牌造成双品牌。
2. Open Graph 增加文章自指 URL，并实际读取可选 `og_title`、`og_description`、`og_image_key`；未配置时回退SEO字段与封面。
3. 补齐 `BreadcrumbList`，并让可见面包屑末级与文章标题一致。
4. 页面可见区域显示真实更新时间（仅在不同于发布时间时出现），与 `dateModified` 保持一致。

## 4. 验证证据

- Blog定向测试：1个文件、6项测试全部通过。
- TypeScript：通过。
- Next.js生产构建：通过；`/blog`、`/blog/[slug]`、Blog API与后台路由均进入构建路由清单。
- `git diff --check`：通过。

## 5. 尚未声称完成的事项

- 未部署生产，因此本报告不把源码/构建通过冒充线上响应通过。
- 未提交 GSC/Bing；Blog 尚未生产上线，也没有可提交的新URL。
- 生产双端、真实发布生命周期、控制台/网络和现有核心功能回归属于第6步生产QA，不在本阶段重复执行。

## 6. 下游交接

下一步：将第4步开发与本轮SEO窄修合并为同一待上线版本，完成生产部署后进入第6步生产QA。生产QA未GO前，不发布种子文章。

[DONE]
