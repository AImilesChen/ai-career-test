# AI Career Test - Stage 08 Backend Handoff

## Status
[DONE]

## 分支
feat/stage08-backend (from main 1ad3cb3)

## 已交付
- D1 schema / migrations: `migrations/0001_initial.sql`
- 同源 Next.js API routes 实现 (src/app/api/v1/...)
  - health/integrations, auth/google, session
  - assessment-drafts, assessments, report-jobs, report 下载/重发
  - checkout/sessions, orders/by-checkout-session, webhooks/stripe
- 服务端库 (src/lib/server/)
  - env.ts (Cloudflare env 类型), crypto.ts, session.ts, oauth.ts, http.ts
  - assessments.ts, orders.ts, reports.ts, ratelimit.ts, stripe.ts, request.ts
- 测试: src/test/server/crypto.test.ts, assessments.test.ts, http.test.ts
- 本地配置示例: .env.example
- 更新 vitest.config.ts 包含 server 测试

## 外部配置清单（仅变量名/动作）
- GOOGLE_CLIENT_ID / GOOGLE_CLIENT_SECRET: Google Cloud Console OAuth 2.0 凭据
- GOOGLE_REDIRECT_URI: 设为 Worker 域名 /v1/auth/google/callback
- Google Console 已授权该 redirect URI 与前端 origin
- STRIPE_TEST_SECRET_KEY / STRIPE_TEST_WEBHOOK_SECRET: Stripe Test 模式
- STRIPE_TEST_PRICE_REPORT / STRIPE_TEST_PRICE_RESUME: Stripe Test 一次性 Price ID
- OPENAI_API_KEY: OpenAI 平台
- RESEND_API_KEY / RESEND_FROM: Resend 已验证发信域名
- Cloudflare Dashboard: 绑定 D1 database `ai_career_test` 与 R2 bucket `ai-career-test-reports`
- wrangler.jsonc 已添加 bindings 占位，需按实际 ID 填

## 质量自检
- lint: 0 errors 0 warnings
- typecheck: 通过
- tests: 34 passed
- npm run build: 通过
- npm run cf:build (OpenNext): 通过
- secret scan: 源码无真实密钥值，仅变量名
- 未部署（按任务要求由大总管统一操作 / 权限在 /root/.hermes/profiles/kaifa/.env）

## 风险
- P0: 无。当前构建和测试已通过；部署与外部 secret 配置由建哥/大总管单独操作。
- P1: OAuth/Stripe/OpenAI/Resend 真实 key 与回调需在生产上线前配置并冒烟测试。
- P2: 当前 R2 报告以 markdown 文本存储；如需真正 PDF，需后续引入 pdf 生成库。

## 下一步
1. 大总管/建哥配置 Worker secrets 并部署（权限在 /root/.hermes/profiles/kaifa/.env）
2. 运行 D1 migration 到远程数据库
3. 配置 Google Console redirect URI / Stripe webhook endpoint / Resend 发信域
4. 冒烟测试：anonymous session → 40题 → 提交 → checkout → webhook → report download
