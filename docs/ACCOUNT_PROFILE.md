# 账号资料 V0.1

仅提供选填昵称，不收集手机号、邮箱、人口属性或私人故事内容；不影响登录和故事体验。此 API 不包含用户注销、商业化权益或行为数据。

| 调用 | 请求 | 成功 |
| --- | --- | --- |
| `GET /api/profile` | 现有短信登录会话 | `{"profile":{"nickname":null}}` 或已保存昵称；不自动建资料行。 |
| `PATCH /api/profile` | 同源、现有登录会话、JSON `{"nickname":"栖光"}` | `{"profile":{"nickname":"栖光"}}` |
| 清空 | `PATCH /api/profile` + `{"nickname":null}`（空白字符串同样可清空） | `{"profile":{"nickname":null}}` |

昵称去除首尾空白，至多 24 个字符，不接受控制字符。后台从会话推断所有者，不接收调用方传入的账号 ID。一般错误为 400（格式）、401（需要登录）、403（来源无效）、413/415（请求大小/类型）、503（暂不可用）；响应不进缓存。前端将昵称作为文本渲染，不要当 HTML；不要把昵称发进埋点。页面、设计及埋点由 C 接入。

使用登录用户自身的 Supabase JWT，不使用 service-role 密钥。迁移加 RLS，限制同账号读写；Auth 账号被合法删除后该行随之删除。不要把账号注销等同于清空昵称。

部署前把新迁移应用到独立测试环境，并运行 `supabase/tests/profile_rls.sql`。构建后从仓库根目录运行 `node scripts/test-profile-integration.mjs`。没有迁移的环境接口返回 503。不得将测试迁移直接用在正在使用的数据库。
