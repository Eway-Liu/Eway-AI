# Eway-AI v1.0.0-rc.51 升级方案

2026-11-19。从本地 RC49 定制版直接合并上游 RC.51 固定标签，构建 Eway-AI 定制镜像。在生产备份的隔离副本上验证迁移、账务和回滚后，于维护窗口只切换 `new-api` 服务。实际执行结果见文末。

## 已核实的基线

| 项目 | 结果 |
| --- | --- |
| 当前生产 | `ewayai/new-api:rc49-cancel-retry-20261111`，应用版本 `custom-rc49-cancel-retry-20261111`，`linux/amd64`，容器 `healthy`。宿主 CPU 有 AES 和 AVX。 |
| 生产镜像 ID | `sha256:71fbd6724e2e9db73d455c8a2033017598525a46c702f53a510aad085065dbb8`。上线前复查运行 ID 并保存可离线加载的旧镜像。 |
| 生产部署 | Compose 项目 `new-api`，目录 `/home/ubuntu/new-api`，依次使用 `docker-compose.yml`、`docker-compose.override.yml`。Compose 5.5.1，当前有 `new-api`、`postgres`、`redis` 三个运行中的容器。应用挂载 `/data`、`/app/logs`。 |
| 生产数据与配置 | PostgreSQL 15.19、Redis 8.10.1。应用有 `SQL_DSN`、`REDIS_CONN_STRING`、`SESSION_SECRET`、`CRYPTO_SECRET`，容器环境未设置 `LOG_SQL_DSN`。只读查询时旧敏感词开关均未开启、词表为空，未配置任务历史保留天数。按 RC.51 的默认清理条件，当前符合条件的系统任务为 0，待执行或运行中的系统任务也为 0。异步媒体任务须在切换前另查。 |
| 生产源码 | 镜像的 OCI revision 是 `8c6fbed7b606d3b4ee0c70f7b4dec18ec7a2f0da`。服务器部署目录 Git HEAD 是 `b2ac6d3ad208c46d169099739d3d8d83011d5c67`，有 193 条工作区状态。镜像标签有取消重试热修复标识，而本地这组代码改动出现在 OCI revision 之后。镜像标签和服务器部署目录均不足以还原实际构建输入。 |
| 本地候选起点 | `main` / `21b4fca56d69787c644a41201afadab0b3f1531f`，检查时干净，`VERSION` 为 `custom-rc49-20261110`，含取消重试修复、分组状态和钱包历史改进。 |
| 上游固定目标 | `v1.0.0-rc.51` / `c9c6da2786b6a0912215127e78e28fbc6650c85f`。相对共同基线 RC.49 有 15 个提交、463 个文件，和本站修改同时涉及 34 个文件。 |
| 试合并 | 临时仓库执行 `git merge-tree --write-tree HEAD v1.0.0-rc.51` 返回 1，16 个文件有内容冲突。主工作区未执行合并。 |

[RC.51 发布说明](https://github.com/QuantumNous/new-api/releases/tag/v1.0.0-rc.51) · [RC.49 到 RC.51 的完整差异](https://github.com/QuantumNous/new-api/compare/v1.0.0-rc.49...v1.0.0-rc.51)

## 1. 准备候选分支

- [ ] 在隔离工作区从已核实的本地 `main` 建立 `codex/custom-rc51-20261119`，从官方仓库取 RC.51 标签并验证完整 SHA。合并该标签，记录候选提交、所带本站补丁和生成的锁文件。生产部署目录继续保留已有工作区内容。
- [ ] 核对现网热修复构建记录或补丁。本地取消重试改动收在 `503528517`，以这组改动和旧镜像的行为对照来确认候选覆盖现网修复。若原始构建补丁不可追溯，在隔离环境使用旧镜像复现取消和重试行为，以下述回归作为上线门槛。把本地新增的分组状态、钱包改进一并列入本次发布范围。
- [ ] 解完冲突后检查自动合并的 `main.go`、`router/api-router.go`、`controller/option.go`、`model/option.go`、`relay/channel/api_request.go`、`service/quota.go` 和 `service/task_billing.go`。重点核对现有钱包定时快照、API 权限、选路、日志和账务入口。更新 `VERSION` 为实际构建标识，例如 `custom-rc51-20261119`，验证后端版本和 Web 构建版本一致。

| 冲突 | 处理及验收 |
| --- | --- |
| `controller/relay.go` | 保留本站预扣前、重试轮次开始、调用上游前的取消检查，再接入 RC.51 的回复检查和收尾。确认已取消请求停止发送、重试和通道故障归因，HTTP / 表单转发传递请求 context。正常流和普通上游故障仍可按规则完成或重试。 |
| `i18n/locales/{en,zh-CN,zh-TW}.yaml`，`web/src/i18n/locales/` 全七语 | 逐键合并保留本站钱包、返佣、分组状态、Codex 文案和上游新增文案。检查重复键、缺键和插值参数。 |
| `web/package.json`、`web/bun.lock` | 合入 RC.51 的依赖和 TanStack Router 版本配套。本站已移除 Lora 和 Public Sans 两个直接依赖，确认无引用后继续移除。使用 Bun 1.4.4 对齐锁文件，验证 `bun install --frozen-lockfile`。 |
| `web/src/components/confirm-dialog.tsx`、`web/src/components/risk-acknowledgement-dialog.tsx` | 保留本站可访问性和确认逻辑，合入上游输入法组合事件修复。浏览器实测中文输入、失焦、键盘确认及锁定状态。 |
| `web/src/routeTree.gen.ts` | 保留实际路由源码，用仓库现有 TanStack 生成流程重建。验证分组状态及布尔 `demo` 参数、邀请和兑换路由，以及上游新增插件页面。 |

## 2. 构建和功能回归

- [ ] 使用 Go 1.26.10 / Bun 1.4.4。先构建 Web 生成 `web/dist`，再运行含嵌入资源的根模块命令。本机当前可用 Go 1.26.10，Bun 未检出，Docker 默认引擎不可用。候选镜像使用可用的独立 `linux/amd64` 构建器，验证 RC.51 的 `MoeForge/moejs v0.1.0`、`moego v0.1.0-alpha.3` 和 Dockerfile 中新版 PGO 路径。

```bash
(cd web && bun install --frozen-lockfile)
(cd web && VITE_REACT_APP_VERSION="$(cat ../VERSION)" bun run build)
(cd web && bun run typecheck && bun run test && bun run lint)
GOWORK=off go test ./... -count=1
GOWORK=off go build ./...
(cd relaykit && GOWORK=off go test ./... -count=1 && GOWORK=off go build ./...)
(cd tokenkit && GOWORK=off go test ./... -count=1 && GOWORK=off go build ./...)
git diff --check
```

| 验收对象 | 放行条件 |
| --- | --- |
| 转发与热修复 | 复用 `TestRelayRetryHonorsClientCancellation`、`TestRelayHTTPRequestsHonorClientCancellation`、`TestRelayCancellationStopsAttemptsAndPreservesAccounting` 和任务取消用例。对照旧镜像和候选验证 SSE / 非流 / 表单 / 异步任务。真取消后停止上游与重试，正常重试时透传体完整，超限返回 413。完成请求继续正确结算，失败及退款只执行一次，客户端断开不会误触发渠道失败或熔断。 |
| 图片计费与本地账务 | 按最终发出的请求核对预扣，覆盖 SiliconFlow `batch_size`、Imagen `sampleCount` 缺省 4、Replicate `num_outputs`、渠道或插件覆写、越界拒绝和上游回报张数变化。用固定输入记录旧版与新版的预扣、扣款、退款、消费日志和实际钱包差额。验证现有缓存计费、订阅额度、邀请返佣、兑换、历史流水及日余额快照。 |
| 插件、渠道和定时任务 | 用生产实际启用的渠道和插件清单验证导入的版本、模型、加载结果、原生路径、任务轮询和留存。验证过滤规则的启用、禁用、命中和试运行，命中时检查 `400 request_rejected`。检查提供商插件管理权限和渠道余额任务。使用 Vertex 视频的渠道逐一验证 1.3.1 对所配置区域的支持。生产窗口采用已有插件配置和价格，插件市场安装或批量启用待独立验证。 |
| 账号、令牌和 Web | 回归登录、密码长度的服务端限制、实际启用的 OAuth/MFA、会话和 API Key 权限。验证 Codex 配置生成和模型选择，`cc-lite`、`cc`、`cc-pro`、`cc-promax` 的令牌仍不显示 Codex 一键配置入口。使用测试 Key 验证一次模型目录和真实 Responses 请求。验收分组状态、钱包/邀请和兑换页面、仪表盘、渠道插件长内容滚动。合并若需调整认证逻辑，先核对适用的 ASVS 5.0.0 控制及认证和会话指南，记录需求编号和实际结果。 |
| 支付 | 保持现网签名方式。在隔离环境回归现有支付回调、错误签名拒绝、重复通知幂等及充值到账。易支付 RSA 签名从 RC.50 引入，启用另行安排。 |

[OWASP ASVS 5.0.0](https://asvs.owasp.org/) · [认证指南](https://cheatsheetseries.owasp.org/cheatsheets/Authentication_Cheat_Sheet.html) · [会话管理指南](https://cheatsheetseries.owasp.org/cheatsheets/Session_Management_Cheat_Sheet.html)

## 3. 数据库、备份与迁移预演

- [ ] 三个真实引擎分别验证 SQLite、MySQL、PostgreSQL。每类覆盖空库、官方 RC.50 创建的代表性库和本站 RC49 数据，再用候选连续启动两次。优先跑 `TestMigrationSchemaStability`、`TestDeleteFinishedSystemTasksDatabaseMatrix`、`TestReferralCreationDatabaseMatrix`、`TestWalletBalanceChangesDatabaseMatrix` 和鉴权缓存矩阵。填入实际测试库 DSN，钱包矩阵还需要单独的测试日志库 DSN。检查测试输出的 SKIP，另外用真实应用流程覆盖单测默认走 SQLite 的敏感词迁移。
- [ ] 对比升级前后数据库的表、索引、约束、唯一性和关键业务数据，重点检查 `system_tasks` 的 `(type, id)` 索引、每类保留最新记录的清理逻辑及锁。核心 GORM 和数据库驱动在上游差异中保持原版本。确认第二次启动无重复迁移、重复过滤实例或任务回放。记录引擎版本、命令与结果。如执行时发现使用独立日志库，也验证其写入与读取。
- [ ] 有旧词表的样本验证首启迁移及恢复。`MigrateSensitiveWords` 将词表迁成全局 `request-filter`，两个旧开关都为真时才启用；同事务删除 `CheckSensitiveEnabled`、`CheckSensitiveOnPromptEnabled`、`StopOnSensitiveEnabled`、`SensitiveWords`、`StreamCacheQueueLength`。迁移错误会记日志，需要显式检查。当前生产词表为空，切换前再复核。系统任务默认保留 30 天，若需更久，在首次启动候选前预置经验证的 `system_task_setting.retention_days` 或导出历史。
- [ ] 备份生产 PostgreSQL（建议 `pg_dump -Fc`，有归档时记录可恢复时间点）、应用挂载内参与运行的文件、插件及设置、两份 Compose 文件、环境配置和旧镜像。密钥、旧敏感词配置及数据库备份只保存在受控备份内。确认数据库角色和权限可复用，单独记录当前任务与支付待处理项。保留 Redis 连接和命名空间，在隔离库验证缓存行为，避免全量清空生产 Redis。
- [ ] 用备份做一次完整隔离恢复，禁用真实上游、支付回调和通知目标，使用测试替身。让旧镜像从备份可用，再试 RC.51 启动两次。检查用户、令牌、渠道与定价、余额、返佣、订阅、使用日志、异步任务和迁移后的过滤行为。分别演练旧镜像读取候选迁移后的数据库，以及旧镜像读取升级前恢复库，记录用时、损失的数据范围和实际可用的回滚路径。

[敏感词迁移实现](https://github.com/QuantumNous/new-api/blob/v1.0.0-rc.51/model/sensitive_word_migration.go) · [系统任务模型与清理实现](https://github.com/QuantumNous/new-api/blob/v1.0.0-rc.51/model/system_task.go)

## 4. 切换和回滚

- [ ] **切换前**。以干净的候选提交执行下列构建，记录候选 Git SHA、镜像 ID、平台和可用的仓库 digest。生产装载后核对 ID。保存现网镜像和原 Compose 配置。结合实际流量记录 5xx、延迟、请求取消、余额/退款和任务积压基线。维护窗口从入口暂缓新请求、写入和管理变更，排空在途调用，核对回调重投策略及未完成任务。停止旧应用后取得最终一致备份，核对无旧实例或其他写入方在后台并行处理任务。

```bash
candidate_image="ewayai/new-api:$(cat VERSION)"
docker buildx build --platform linux/amd64 --load -t "$candidate_image" \
  --label "org.opencontainers.image.revision=$(git rev-parse HEAD)" .
docker image inspect --format '{{.Id}} {{.Os}}/{{.Architecture}}' "$candidate_image"
```

- [ ] **启动候选**。在 `/home/ubuntu/new-api` 按现有 Compose 文件顺序，再加一份临时覆盖文件固定 `services.new-api.image` 和 `environment.VERSION`。预先核对 Compose 解析出的镜像和版本，并用 `docker image inspect` 核对候选镜像 ID。现网的 `VERSION` 会覆盖构建时嵌入的版本。健康验证通过后，在原覆盖文件中持久化这两项。保持挂载、端口、密钥、数据库和 Redis 连接一致，保留原覆盖文件和旧镜像供回滚。

```bash
cd /home/ubuntu/new-api
docker compose -p new-api -f docker-compose.yml -f docker-compose.override.yml \
  -f "$RC51_IMAGE_OVERRIDE" up -d --no-deps --no-build --pull never new-api
docker compose -p new-api -f docker-compose.yml -f docker-compose.override.yml \
  -f "$RC51_IMAGE_OVERRIDE" ps new-api
docker exec new-api /new-api --version
```

- [ ] **恢复流量**。先验证容器健康和 `/api/status`，查看数据库迁移和插件加载结果，再用小流量检查登录、模型目录、Responses 流、取消请求、图片计费、钱包读写和支付回调状态。验证后恢复入口，建议观察 30 分钟，比较 5xx、延迟、渠道误标、账务及待处理任务。
- [ ] **停止放量的条件**。进程崩溃或反复重启、关键路径连续失败、过滤模式与预期不符、鉴权异常、漏扣或重复扣款、重复退款、任务重复提交、持续的 5xx 或延迟恶化。出现账务或迁移异常立即暂停新写入，保留日志和任务记录。
- [ ] **镜像回退**。旧镜像已在恢复演练中证明能读写迁移后的数据、且生产故障可由二进制切换修复时，停止候选容器，用原 Compose 配置和已核实的旧镜像 ID 启动 `new-api`。如原配置的旧标签会变，追加仅指定旧镜像的覆盖文件。旧敏感词规则曾启用时，从备份恢复 RC49 识别的旧设置后再恢复流量。核对 `/api/status`、登录、模型、扣费和待处理任务。
- [ ] **数据回退**。若模式或数据与旧版不兼容，先冻结写入并保全故障库及日志。恢复升级前备份到经验证的数据库并接回旧镜像。在重新开放前，按持久记录对账和补偿切换后产生的支付、充值、退款和异步任务，确认回调去重和任务状态。已经发生的外部扣费或任务提交需要单独处理。单独回退镜像无法找回已清理的任务记录。

## 执行记录（2026-11-19）

- 本地 `main` 已快进到 `8de0d979d3469785f798a118a477ea808ef7e7b2`。合并提交 `16f91c13a` 解决 16 个文件的冲突。Go 回归发现本站 `/group-status`、`/redeem-shop`、`/referrals` 需要加入插件保留路由，已修复并复跑。七个前端语言文件均有 7,875 个翻译键。
- 使用 Go 1.26.10 和 Bun 1.4.4。`bun install --frozen-lockfile`、`bun run build`、`bun run typecheck`、`bun run lint`、`bun run test` 通过，前端 264 个文件、3,020 个测试通过。Chromium 实测登录、分组状态布尔参数、邀请页、请求处理页和中文输入合成事件。`GOWORK=off go build ./...`、`GOWORK=off go test -p 8 -json ./... -count=1` 通过，50 个含测试包通过。`relaykit` 和 `tokenkit` 的 `GOWORK=off go test ./... -count=1` 和 `GOWORK=off go build ./...` 分别通过。生产 Linux amd64 二进制使用 Dockerfile 中相同的 PGO 文件构建，并用对应运行时镜像打包。
- SQLite 3.50.4、MySQL 8.4.13、PostgreSQL 15.19 均通过。`python3 /private/tmp/eway-rc51.yDswFy/test-matrix.py` 对 `controller`、`model`、`service` 和 `pkg/perf_metrics` 使用独立测试库运行回归，包含独立日志库。`python3 /private/tmp/eway-rc51.yDswFy/db-acceptance.py` 验证三引擎各自的空库、定制 RC49、官方 RC.50 共九组。每组连续启动候选两次，验证模式稳定、任务记录和业务数据保留，并在带旧词表的样本中确认仅生成一个过滤实例。
- 在生产宿主的隔离 Docker 网络中，以备份恢复出的 PostgreSQL 15.19 与独立 Redis 8.10.1 完成旧镜像启动、候选启动两次和旧镜像回退。用户余额、令牌额度、渠道、价格配置、任务和充值的校验值一致。生产最终备份和旧镜像归档保存在 `/home/ubuntu/eway-rc51-8de0d979d346/recovery/`。
- 首次切换时原 Compose 的 `VERSION` 仍是 RC49，版本探针触发自动回滚并恢复旧服务和公网入口。第二次在切换前校验候选镜像和解析出的 `VERSION`，上线后在 Compose 覆盖文件中持久化这两项。北京时间 23:30:57 完成切换，生产容器健康，镜像为 `ewayai/new-api:rc51-20261119-8de0d979d346`，ID `sha256:6af302f69a98de6873021abac734c8ddc36ab3f53afda619721a11782db57f6e`。四个公网 HTTPS 域名的 `/api/status` 均返回 `200` 和 `custom-rc51-20261119`。
