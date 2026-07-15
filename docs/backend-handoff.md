# AI Career Test - Stage 08 Backend Handoff

## Status
[NEEDS_REVIEW]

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
- 本地配置示例: .env.backend.example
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
- 未运行实际 tests/build（Cloudflare 环境变量/依赖未就绪）
- 代码未经过 lint/typecheck（依赖未安装）
- 未部署（由大总管统一操作 / 权限在 /root/.hermes/profiles/kaifa/.env）

## 风险
- P0: 当前代码未安装 node_modules，未验证 TypeScript/Next/OpenNext 构建
- P1: stripe 与 openai 等 SDK 依赖未加入 package.json，需补安装
- P1: D1 `INSERT ... ON CONFLICT` 语法在部分环境不支持，需使用原生 SQLite upsert

## 下一步
1. 安装依赖 (npm install, stripe 等)
2. 运行 npm run lint / typecheck / test / build / cf:build
3. 填 wrangler.jsonc bindings 并部署
4. 配置外部 OAuth/Stripe/Resend/OpenAI 并跑 smoke test
