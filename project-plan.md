# 多租户表单收集与分析平台 —— 项目规划文档

> 一个用于练习全栈开发的 SaaS API 项目，覆盖现代后端开发的完整链路。

---

## 一、项目概述

### 1.1 背景与目标

本项目是一个**多租户表单收集与分析平台**（类似金数据/腾讯问卷企业版的后端），旨在通过真实业务场景练习以下能力：

- 从 0 到 1 设计并交付一个完整的 SaaS API
- 掌握 TypeScript 全栈开发（Hono + Prisma + PostgreSQL + Redis）
- 理解认证授权、多租户隔离、高并发防御等后端核心概念
- 建立工程化意识（测试、CI/CD、监控、日志）

### 1.2 核心原则

1. **业务驱动技术**：每一个技术选型都必须服务于真实业务约束
2. **渐进式复杂度**：先跑通核心链路，再叠加工程化能力
3. **可部署、可演示**：最终产物是一个能上线、能给面试官演示的完整产品

---

## 二、技术栈

| 层级 | 技术 | 选型理由 |
|------|------|----------|
| **运行时** | Node.js + TypeScript | 前端最熟悉的语言，心智负担最低 |
| **Web 框架** | Hono | 轻量、TypeScript 原生、支持 Edge、接近 Express 语法 |
| **ORM** | Prisma | 类型安全、迁移管理友好、JSONB 支持完善 |
| **数据库** | PostgreSQL | SaaS 标配，JSONB 字段适合动态表单结构 |
| **缓存/队列** | Redis | 限流、异步任务队列、未读计数 |
| **认证** | JWT (Access Token) | 无状态、易集成，前期先不做 Refresh Token |
| **测试** | Vitest + Supertest | 比 Jest 更快，Hono 社区主流选择 |
| **容器化** | Docker + Docker Compose | 本地一键起全套环境 |
| **CI/CD** | GitHub Actions | 自动测试、构建镜像、部署 |
| **监控** | Sentry | 错误追踪，区分"玩具"与"产品" |
| **日志** | Pino | 结构化日志，便于后续聚合分析 |

> ⚠️ **注意**：前期开发先用 SQLite 跑通业务逻辑，Phase 3 再切 PostgreSQL + Docker。

---

## 三、功能模块

### 3.1 多租户团队系统

- 用户注册/登录（JWT 签发）
- 创建团队（Team），自动生成唯一标识
- 邀请码机制加入团队
- **RBAC 角色体系**：
  - `Owner`：全部权限，可删除团队
  - `Admin`：成员管理、表单管理
  - `Editor`：创建/编辑表单、查看数据
  - `Viewer`：仅查看数据
- **资源隔离铁律**：所有 API 必须校验 `teamId`，确保 A 团队无法访问 B 团队资源

### 3.2 动态表单构建器

- 表单定义用 **JSON Schema** 存储于 PostgreSQL JSONB 字段
- 支持字段类型：
  - 单行文本（text）
  - 多行文本（textarea）
  - 数字（number）
  - 邮箱（email）
  - 单选（radio）
  - 多选（checkbox）
  - 日期（date）
- **服务端 JSON Schema 校验**：不信任前端传来的数据结构，后端必须重新校验
- 表单启停控制（是否接受新提交）

### 3.3 表单提交与收集

- **公开收集链接**：生成随机 token 的公开 URL，无需登录即可提交
- **防刷机制**：
  - 同一 IP + 同一表单，Redis 限流（如 1 分钟最多 5 次）
  - 总提交量上限（如收满 1000 份自动关闭）
- 提交数据落库，按 `(formId, createdAt)` 建立复合索引

### 3.4 数据管理与分析

- 提交数据列表 + 多维度筛选（按字段值、时间范围）
- **统计聚合**：利用 PG JSONB 提取 + `GROUP BY`，输出单选/多选字段的分布数据（供前端绘制饼图/柱状图）
- **数据导出 CSV**：走异步任务队列，大表单导出不阻塞主线程

### 3.5 Webhook 与通知

- 表单提交后触发用户配置的 Webhook URL
- **失败重试机制**：Redis 记录重试次数，指数退避（1min → 5min → 30min）
- **Webhook 签名验证**：HMAC-SHA256，接收方可验明身份
- 团队成员**未读通知计数**（Redis `INCR` / `DECR`）

---

## 四、开发阶段（Phase 规划）

### Phase 1：骨架跑通（Week 1）

**目标**：用户能注册、登录、创建团队、邀请成员，API 返回 JSON。

- [ ] 项目初始化（Hono + TypeScript + Prisma + SQLite）
- [ ] 用户注册/登录 API，返回 JWT
- [ ] 团队（Team）CRUD
- [ ] 邀请码加入团队
- [ ] 基础 RBAC 中间件（校验 role）
- [ ] 所有 API 强制校验 `teamId` 隔离

### Phase 2：核心链路（Week 2）

**目标**：能创建表单、生成公开链接、接收提交、服务端校验。

- [ ] 表单（Form）CRUD，JSON Schema 定义存储
- [ ] 服务端 JSON Schema 校验逻辑
- [ ] 公开提交链接（随机 token）
- [ ] 提交数据（Submission）落库
- [ ] 表单启停控制

### Phase 3：防御与数据（Week 3）

**目标**：接入 PostgreSQL + Redis，有基本的防御能力。

- [ ] SQLite → PostgreSQL 迁移
- [ ] Docker Compose 编排（app + pg + redis）
- [ ] Redis 限流中间件（IP + formId）
- [ ] 提交数据列表/筛选 API
- [ ] PG 聚合统计 API（JSONB 提取 + GROUP BY）

### Phase 4：工程化（Week 4）

**目标**：有测试覆盖，代码质量可维护。

- [ ] 单元测试（Vitest）：JSON Schema 校验、工具函数、RBAC 边界
- [ ] 集成测试（Supertest）：完整 API 链路（注册 → 建团队 → 建表单 → 提交 → 查数据）
- [ ] 并发测试：验证 Redis 限流是否生效
- [ ] Pino 结构化日志替换所有 `console.log`

### Phase 5：异步与监控（Week 5）

**目标**：生产级能力。

- [ ] 导出 CSV 异步队列（Redis + Worker）
- [ ] Webhook 触发 + 失败重试
- [ ] Webhook HMAC 签名
- [ ] Sentry 错误监控接入
- [ ] 未读通知计数（Redis）

### Phase 6：CI/CD 与部署（Week 6）

**目标**：自动化部署，项目可演示。

- [ ] GitHub Actions：push 触发测试 → build Docker 镜像 → push 镜像仓库
- [ ] 部署到 Render / Railway / Fly.io
- [ ] 环境变量管理（dev / prod）
- [ ] README 完善 + API 文档（可导出 Postman Collection）

> ⏱️ **如果超时，先砍掉**：Webhook 失败重试（保留单次触发）、CSV 异步导出（改同步，限制 1000 条）、表单版本管理。

---

## 五、技术亮点与后端思维

### 5.1 JSON Schema 服务端校验

前端传什么字段、什么类型，后端必须按 Schema 重新校验。这是前端转后端最容易忽略的安全底线。

### 5.2 多租户查询隔离

每个 Service 层函数第一行校验 `teamId`，或写中间件自动注入，防止任何漏掉的场景。

### 5.3 Redis 限流的并发验证

用脚本或压测工具并发提交 1000 次，验证限流是否生效、PG 是否被打挂。

### 5.4 Webhook 签名机制

用 HMAC-SHA256 生成签名，接收方验签——SaaS 集成的标准安全实践。

---

## 六、手写代码 vs Vibe Coding 策略

本项目建议采用**分层策略**，不是非黑即白：

| 层级 | 建议方式 | 原因 |
|------|----------|------|
| **架构设计** | ✅ 手写/深度参与 | 数据库 Schema、API 路由设计、RBAC 策略，必须自己理解 |
| **核心逻辑** | ✅ 手写 | 多租户隔离、JSON Schema 校验、JWT 签发与校验——这些是后端思维的核心 |
| **样板代码** | 🤖 AI 辅助 | Dockerfile、CI/CD YAML、重复 CRUD 模板——用 AI 加速，但要看懂 |
| **测试** | ✅ 手写 | 测试是理解系统的最好方式，也是面试必问环节 |
| **调试与排错** | ✅ 手写 | 遇到 Bug 先自己定位，再让 AI 辅助，不要直接扔给 AI |

### 原则

1. **AI 是杠杆，不是拐杖**：用 AI 写 80% 的样板代码，但 20% 的核心逻辑必须自己掌握
2. **先手写，再 AI 优化**：第一版核心逻辑自己写，跑通后再让 AI 帮你重构、补边界 case
3. **测试必须自己写**：如果测试都交给 AI，你永远不会理解系统行为
4. **能讲清楚才算会**：任何一段 AI 生成的代码，你必须能向面试官解释清楚为什么这样写

---

## 七、参考资源

- [Hono 官方文档](https://hono.dev/)
- [Prisma 文档](https://www.prisma.io/docs/)
- [PostgreSQL JSONB 操作](https://www.postgresql.org/docs/current/datatype-json.html)
- [Redis 限流模式](https://redis.io/docs/manual/patterns/distributed-locks/)
- [Vitest 测试框架](https://vitest.dev/)

---

*文档创建时间：2026-08-24*
*目标完成时间：6 周内*
