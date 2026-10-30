# RC47 本地合并与验收记录

2026-10-30，本地升级和下述验收已完成。生产环境未改动。

## 版本与变更

- 工作区：`/Users/eway/.codex/worktrees/rc47-upgrade/Eway-AI`
- 分支：`codex/custom-rc47-20261030`
- 起点：`b7be7f378dd393fd240bb463bf8d0fc3e69278e7`（RC46 定制版）
- 上游标签：`v1.0.0-rc.47`，固定 SHA `e835b1bfc43b565d625537830dbfb19328925134`
- 邀请修复提交：`dccf0ee17`；RC47 合并提交：`03f0e530f`
- 构建版本：`custom-rc47-20261030`，前后端及实际运行页面一致。

完整合并上游标签，无文本冲突。保留钱包、邀请返佣、仪表盘、兑换页面、提醒、缓存统计、通知和界面等定制。七种语言逐键三方比较：原定制值与非冲突 RC47 更新均无丢失，每种语言 7440 个键。

升级适配只额外调整两个前端测试文件：本站日期按钮的可访问名称来自“Expiration Time”字段标签，“Never expires”是按钮显示的状态文本；测试改为按字段标签查找，并继续检查显示文本、时间输入禁用状态和提交的永久有效值。未替换公共组件或改变到期业务逻辑。

邀请测试继续集中在 `model/user_update_test.go`：合并原三个用例为 18 个真实数据库场景，覆盖普通注册、OAuth、无邀请人、邀请人不存在、OAuth 外层绑定失败。失败场景启用非零赠送设置，并断言邀请人数、余额、待领额度、历史奖励不受影响，失败用户不存在。

## 构建与自动化验收

环境：macOS arm64，Go 1.26.10，Bun 1.4.4。构建是本机原生程序，未构建生产 Docker 镜像。

| 检查 | 实际命令 | 结果 |
| --- | --- | --- |
| 后端全量 | `go test ./... -count=1`，配置下述两个本地测试 DSN | 最终 47 个含测试包通过 |
| 根模块构建 | `GOWORK=off go build -ldflags '-X github.com/QuantumNous/new-api/common.Version=custom-rc47-20261030' -o /private/tmp/eway-rc47-db/rc47 .` | 通过 |
| relaykit 独立验证 | 在 `relaykit/` 运行 `GOWORK=off go test ./... -count=1`、`GOWORK=off go build ./...` | 通过 |
| tokenkit 独立验证 | 在 `tokenkit/` 运行上述两个独立命令 | 通过 |
| 前端依赖 | 在 `web/` 运行 `bun install --frozen-lockfile` | 1183 个包，锁文件无需改写 |
| 类型 | `bun check -b` | 1417 文件、2 个项目，无类型错误 |
| 前端全量 | `bun run test` | 219 文件、2531 测试通过 |
| 前端构建 | `VITE_REACT_APP_VERSION=custom-rc47-20261030 bun run build` | 通过 |
| 变更文件 lint | `node_modules/.bin/oxlint -c .oxlintrc.json <56 个变更 TS/TSX 文件>` | 退出码 0 |
| 两个适配测试格式 | `node_modules/.bin/oxfmt --check <两个适配测试文件>` | 通过 |
| 补丁格式 | `git diff --check`、`git diff --cached --check` | 通过 |

初次升级验收时，全库 `bun run lint` **未通过**：合并后有 123 个原有错误，分布在 76 个未改动文件；同工具检查 RC46 副本为 126 个错误。逐项比较无新增错误，上游消除了其中三个。未把这次升级扩大为全库 lint 清理。完整 Vitest 输出包含 jsdom 对 canvas/scrollTo 的实现缺失提示，但无失败测试。

邀请回归证据：先只带入原有测试，在旧实现上观察到三个预期失败；带入修复后 `go test ./model -count=1` 通过。三数据库矩阵也用旧实现确认在三个引擎上失败，再恢复修复通过。独立复核补强的余额断言另用“失败后误增加额度”的临时变异验证可失败，恢复业务源码后最终全量后端回归通过。变异代码未提交。

## 真实数据库验证

| 引擎 | 实际版本 | 首次启动与重复启动 | RC46 定制数据升级 | 日志库 |
| --- | --- | --- | --- | --- |
| SQLite | 3.50.4（应用实际驱动） | 通过 | 通过 | 与主库共库 |
| MySQL | 8.4.13 Homebrew | 通过 | 通过 | 单独配置的 MySQL 日志库通过 |
| PostgreSQL | 15.19 Homebrew | 通过 | 通过 | 单独配置的 PostgreSQL 日志库通过 |

MySQL / PostgreSQL 使用本机临时实例，未作为系统服务启用：

```text
TEST_MYSQL_DSN=root@tcp(127.0.0.1:13347)/rc47_test?parseTime=true
TEST_POSTGRES_DSN=postgresql://rc47@127.0.0.1:15447/rc47_test?sslmode=disable
```

这些 DSN 仅用于隔离测试。实际运行了项目现有的渠道优先级、设置读写、迁移稳定性、请求策略、充值返佣、余额提醒矩阵，以及新增的邀请创建矩阵。邀请矩阵 3 引擎 × 6 场景，18 场景均通过。

启动预演命令：`python3 /private/tmp/eway-rc47-db/acceptance.py`。

共六组本地场景：每种引擎各运行“RC47 空库初始化”和“RC46 定制基线初始化后升级”。每组都初始化管理员、通过真实注册接口生成受邀用户，写入余额、自定义价格、消费日志哨兵数据，再运行 RC47 两次。每次核对用户/额度/邀请计数、管理员价格配置、日志数据以及完整表/索引/约束定义，全部保持一致；HTTP 健康、首页与未认证模型接口 401 均通过。比较 MySQL schema 时仅归一化自增序列当前位置；PostgreSQL 仅移除 pg_dump 的随机 restrict 标记。

RC46 基线二进制只用于数据库预演，嵌入最小 HTML；RC47 二进制嵌入完整前端生产构建。预演使用代表性本地数据，未导入生产备份。

## 浏览器验收

使用隔离测试账户实际登录本地站点，确认：

- 顶部版本为 `custom-rc47-20261030`，概览和原定制入口正常显示。
- 密钥表单默认永久有效；点击“1 个月”后时间输入启用，点击 Clear 后恢复永久有效且时间输入禁用。未保存新 API 密钥。
- 钱包余额与测试数据库相符，钱包流水筛选/加载正常。
- 推荐计划显示邀请人数 1，与数据库关系一致。
- 系统设置页正常打开。浏览器捕获的 error 级控制台日志为空。

[钱包截图](/Users/eway/.codex/visualizations/2026/10/29/01a1866c-997d-7880-9858-c376113c7bed/rc47-wallet.jpg) · [邀请页截图](/Users/eway/.codex/visualizations/2026/10/29/01a1866c-997d-7880-9858-c376113c7bed/rc47-referrals.jpg)

## 独立复核、裁定与边界

独立只读复核覆盖 `b7be7f378..03f0e530f`，未发现可确认的运行时回归。提出的一项余额回滚验证缺口已在同一测试文件补齐，并通过最终全量测试；没有再次扩大审查或添加业务功能。

本次执行裁定：

1. 只执行本地合并和验收；生产配置、备份恢复、制品发布和部署另行处理，当前证据不能证明生产配置兼容。
2. 执行分支和构建日期使用 2026-10-30；原方案保留 10 月 29 日的历史检查信息。
3. 保留已有修复与上游代码/测试，不重写这些功能；新适配通过实际失败和恢复通过的回归验证。
4. 固定 RC47 标签，不自动纳入 main 后续补丁；例如兼容上游 `cache_creation_input_tokens` 的后续修复仍在方案待评估项中，实际使用该格式前须核查。
5. 本机没有 Docker 引擎，采用真实原生数据库实例完成本地矩阵；未因此声称完成生产镜像或 Linux amd64 运行验收。
6. 浏览器由主执行者操作；独立代码复核没有重复浏览器操作。实际供应商请求、持续负载、最低版本数据库、ClickHouse 及完整认证合规审计均不在本次证据范围，不能据此推定已通过。
7. 保留升级分支和工作区，未推送远端；原 `/Users/eway/项目/Eway-AI` 的两处未提交业务改动经字节比较保持不变。

涉及认证的改动范围限于已有注册/OAuth 邀请关系的事务持久化，未修改凭据检查或会话协议。已核对最新稳定 [OWASP ASVS 5.0.0](https://asvs.owasp.org/)，并阅读 [Authentication](https://cheatsheetseries.owasp.org/cheatsheets/Authentication_Cheat_Sheet.html) 和 [Session Management](https://cheatsheetseries.owasp.org/cheatsheets/Session_Management_Cheat_Sheet.html)；保持服务端验证、凭据保密、会话与 OAuth 验证边界，完整根模块认证回归通过。本地 HTTP 运行使用项目开发兼容模式，不代表生产 Cookie/Origin 配置已验证，也不作整体 ASVS 合规声明。

新增缓存内置价格另核对了 [OpenAI Prompt caching](https://developers.openai.com/api/docs/guides/prompt-caching) 的 12h 写入 2.5 倍输入价及 [GPT-6 Astra](https://developers.openai.com/api/docs/models/gpt-6-astra) 的上下文价格规则；未批量覆盖管理员定价。

完整测试输出、临时预演脚本及数据库结果：[本地验收证据目录](/Users/eway/.codex/visualizations/2026/10/29/01a1866c-997d-7880-9858-c376113c7bed/rc47-evidence)。其中数据均为隔离测试数据。

验收结束后已关闭本次创建的临时站点、MySQL 和 PostgreSQL 进程，未启用持久系统服务。


## 2026-10-30 后续：全库 lint 错误修复

按用户追加指令，在本地清理上述 123 个前端 lint error。原有 76 个文件均已修复，另新增 5 个测试文件、9 个回归用例；没有修改 lint 配置、关闭规则或新增忽略注释，依赖与锁文件没有变化。

修改以类型导入、`replaceAll`、数组写法、花括号和条件分支展开为主。列表改用内容标识；重复确认片段和重复日志通过内容与同内容出现次数区分。确认输入框插入静态说明后保持光标位置；附件转换和同步/异步提交失败均被处理，附件可重试，成功后清空。语音识别结果保持兼容仅支持索引访问的浏览器列表。

两个 iframe 修改需要单独注意：聊天路由补充沙箱，WebPreview 默认沙箱移除 `allow-same-origin`，保留脚本与表单能力。嵌入内容会使用不透明来源；依赖 Cookie、localStorage 或特定 CORS 来源的外部聊天/预览可能受影响。本轮只用组件测试验证权限属性和链接生成，尚未实测这些第三方页面的登录、存储、上传、下载和音视频行为。

最新验证：

| 检查 | 命令 | 结果 |
| --- | --- | --- |
| 全库 lint | `bun run lint` | 退出码 0；123 → 0 error，64 个原有 warning 保持一致 |
| 类型检查 | `bun check -b` | 1422 文件、2 项目，无错误 |
| 前端全量测试 | `bun run test` | 224 文件、2540 测试全部通过 |
| 生产构建 | `VITE_REACT_APP_VERSION=custom-rc47-20261030 bun run build` | 通过 |
| 修改文件格式 | `oxfmt -c .oxfmtrc.json --check <81 个修改或新增前端文件>`，检查时暂存并恢复受保护版权头 | 通过；原版权头逐字保留 |
| 补丁检查 | `git diff --check` | 通过 |

新增回归先验证了旧代码的预览 iframe 权限断言失败、附件转换失败产生未处理拒绝，以及确认框插入静态说明后光标位置丢失；修复后全部通过。全量测试仍包含既有 jsdom canvas/scrollTo 未实现提示，没有失败测试。

认证工具函数仅做全局替换写法的等价调整，备份码清理、长度和验证规则保持原语义。已重新读取 OWASP 官方 Authentication / Session Management 指南，保留服务端验证与敏感信息保密边界；不据此声明完整认证合规。

本轮仅修改前端和验收记录，未重复后端/数据库矩阵，未发布到生产。最新前端构建尚未重新嵌入 Go 二进制，先前生成的后端验收程序不包含此次前端修改。本轮修复随验收记录一并提交；后续部署需重新构建后端制品。

[本轮 lint 修复证据](/Users/eway/.codex/visualizations/2026/10/29/01a1866c-997d-7880-9858-c376113c7bed/rc47-evidence/lint-fix-20261030)：包含前后 lint、类型、全量测试、构建、回归失败/通过记录和代码补丁。
