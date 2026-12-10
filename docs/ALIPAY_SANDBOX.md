# 支付宝 Vibe Pay 网页支付沙箱

此补丁仅支持 PC 网页沙箱下单、查本地订单与验签回调，不是正式收款。默认关闭；即使误配开关，Vercel Production 也禁用。只在独立测试 Supabase 和隔离的预览使用，不要连已在用的数据库。沙箱网关在代码内固定，密钥不要写入仓库、日志或聊天。

官方手册：https://aipay.alipay.com/docs/vibe-pay/ai-web-app-payment-qianyi/ai-web-app-payment-integration-guide.html

官方 Node SDK：https://github.com/alipay/alipay-sdk-nodejs-all

## 在独立环境配置

启用 `ALIPAY_SANDBOX_ENABLED=true`。配置 `ALIPAY_SANDBOX_APP_ID`、`ALIPAY_SANDBOX_SELLER_ID`、`ALIPAY_SANDBOX_PRIVATE_KEY`（PKCS8）、`ALIPAY_SANDBOX_ALIPAY_PUBLIC_KEY`、`ALIPAY_SANDBOX_PRICE_FEN`（仅沙箱，分为单位）和 `ALIPAY_SANDBOX_ORIGIN`（HTTPS 源，不带路径）。不要复用生产密钥。确认支付宝可访问异步回调，否则不能完成沙箱验收；不要为了回调而开放本来受保护的私人数据页面。

## 前后端交接

- `POST /api/payments/alipay-sandbox`：已登录、同源；传 `{"requestId":"<UUID>"}`。服务器定价，每次点击使用新 UUID，同次重试用同一 UUID。返回订单 ID、沙箱标识、状态和支付链接。
- `GET /api/payments/alipay-sandbox?orderId=<UUID>`：只查自己订单。浏览器从收银台返回后仍可能处理中，不以返回参数判定成功；UI 不在此补丁内。
- `POST /api/payments/alipay-sandbox/notify`：用支付宝沙箱公钥验签，核验应用、卖家、已支付交易状态与原定金额，成功后由事务发放一次个人创作权益。重复通知不会重复发放；跨订单重复的支付宝交易号会拒绝。
- 此版本不主动询问支付宝交易、不自动处理取消、关单或退款。未收到确证时保持 pending。正式上线前，补真实沙箱联调、H5 或赛道指定入口、关单/查单/退款、回跳体验、产品审核与交易对账。

构建后，运行 `node scripts/test-alipay-sandbox-http.mjs` 可用临时 RSA 密钥与本机模拟服务验证。

### 受保护的独立预览

支付宝通知不使用浏览器会话。预览仍需要 Vercel 登录，只在隔离的测试 Supabase 部署本仓库 `alipay-sandbox-notify` Edge Function，保持其他函数的 JWT 验证。该函数不读取数据库密钥、不访问数据库，也不发权益，只以固定目的地转发原表单。它只把 Vercel 的自动化访问令牌作为服务端 HTTP 请求头发给原 A4 路由，绝不要把令牌放进通知 URL、订单链接、Git 或聊天。A4 仍负责真正的 RSA2 验签、订单金额和防重放处理。

- Edge Function secrets：`HPL_SANDBOX_VERCEL_ORIGIN` 必须为独立预览的固定域名（见 relay），`HPL_SANDBOX_VERCEL_BYPASS` 为这个测试 Vercel 项目的自动化访问令牌。
- Vercel Preview 的 `ALIPAY_SANDBOX_NOTIFY_URL` 为同一个测试 Supabase 的 `https://<ref>.supabase.co/functions/v1/alipay-sandbox-notify`，不带查询串或秘钥。`ALIPAY_SANDBOX_ORIGIN` 仍设为 Vercel 预览，供浏览器回跳。
- 首次付款前先预检：部署通知入口后，无签名的请求应被拒绝；配齐开关、凭证后，经转发递交的无效 RSA2 签名也须被 Vercel 应用拒绝。随后只用独立账号与真正的支付宝沙箱买方完成付款、异步通知、一次到账。关闭或轮换测试令牌不要影响生产。
- 本地无外部流量回归：`node --test scripts/test-alipay-notify-relay.mjs`；路由原有签名验收继续使用 `node scripts/test-alipay-sandbox-http.mjs`。

### 只验通知，不创建订单

在隔离 Preview 配齐沙箱参数后，可设置 `ALIPAY_SANDBOX_PREFLIGHT_ONLY=true` 并保持 `ALIPAY_SANDBOX_ENABLED=false`。订单接口仍关闭；回调验签并检查交易字段，但不会结算或发权益。无效签名应返回 400；即使签名有效也返回非成功响应，不让支付宝误判为已结算。需要开始实际沙箱联调时，先关闭预检，再由负责人在隔离 Preview 单独打开沙箱付款。正式环境始终关闭。

构建后运行 `node scripts/test-alipay-sandbox-http.mjs --preflight` 验证预检。
