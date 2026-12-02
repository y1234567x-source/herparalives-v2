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
