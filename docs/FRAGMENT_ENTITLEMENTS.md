# 碎片兑换试点接口

此试点在「我的平行人生」入口及开启弹窗显示可兑换余额与所缺种类。不要替换「我的」现有收藏总数，不要把个人故事碎片混入公共兑换余额。未登录、未同步的浏览器记录不能参加试点兑换。没有支付或历史奖励迁移。

- 默认关闭；仅本地或独立测试部署设置 `FRAGMENT_REDEMPTION_ENABLED=true`，再应用本迁移。Vercel Production 即使误设变量也不会开放。
- `GET /api/entitlements`：当前账号可兑换的五种碎片余额（`available`）和个人故事创作次数（`remaining`）。
- `POST /api/entitlements`：同源 JSON `{"requestId":"<UUID>"}`。每次真实点击生成一个 UUID；同一次网络重试必须复用该 UUID。返回 `redeemed`、`duplicate` 或 HTTP 409 `insufficient`。按钮按服务端结果更新，不预先扣除。
- 后端从该账号同步到云端的公共故事记录还原实际章节；完全相同的故事选择前缀只算一次。无效路径不统计。一次扣五种各一枚、增加一次现有创作次数，同一事务完成。未识别记录不删除。
- 当前历史完整性检查上限 500 条；到达上限会阻止兑换并提示，不用不完整记录算钱或发权益。内容调整可能影响旧路径可兑换性；正式版需要可追溯、版本化的服务端奖励记录。
- 正式开放前要定好回放奖励规则和每日上限，且不能把当前可由客户端回传的历史记录直接当成有经济价值的奖励来源。迁移和 API 测试只用隔离数据库及虚构账号。

仍未做：四故事保底、人工赠送、支付宝订单、退费与支付回调。现有生成任务保留自己的扣次和失败返还逻辑；本改动不改 B 的生成代码。

构建后可运行 `node --experimental-strip-types scripts/test-fragment-entitlements.mjs` 做隔离 HTTP 回归。

### 在隔离环境回归

- 从个人故事入口打开页面，不需要支付宝或百炼测试密钥就能试点兑换。请仅对合成账号使用，不把展示余额作为正式可变现资产。
- 本地：先运行 `npm run build`。在单独测试工具目录安装 `@electric-sql/pglite` 和 `playwright` 并安装 Playwright Chromium，再运行 `HPL_TEST_TOOLS=/absolute/path/to/test-tools node scripts/test-fragment-preview.mjs`。脚本用临时 Postgres、测试身份和本机服务；不使用托管数据库或真实账号。
- 实测目标：五种各扣一枚，开启次数只增加一次。模拟首次成功响应丢失，再以同一个请求重试；第二个账号不能读到第一个账号的余额。
