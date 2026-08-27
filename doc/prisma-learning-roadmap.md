# Prisma 学习路线

> 基于当前 `hello-backend` 项目（Hono + Prisma + SQLite，用户/团队/角色 + JWT 鉴权）整理。

## 已掌握：Schema 建模

通过项目实践，以下内容已经基本掌握，可以快速回顾而非从头学习：

- 字段类型、`@id`、`@default`、`@unique`、`@@unique`
- 关系：一对多、多对多、`@relation`（`fields` / `references`）
- 中间表（带属性的多对多，如 `TeamMembership`）
- `enum`
- `onDelete`：`Cascade` vs `Restrict`

## 接下来按此顺序学习

### 1. CRUD（基础）

单表操作，目标是不用查文档就能写：

- `create`
- `findUnique` / `findFirst` / `findMany`
- `update` / `updateMany`
- `delete` / `deleteMany`
- `upsert`

### 2. 过滤、排序、分页（日常最高频）

- `where` 条件：`equals`、`in`、`contains`、`gt`/`lt`、`AND`/`OR`/`NOT`
- `orderBy` 排序
- `skip` / `take` 分页

### 3. 选择字段 + 关系查询

- `select`：只取部分字段，减小返回体
- `include`：带出关联数据
- 嵌套 `include`：如 `memberships.include.{ role, team }`

### 4. 嵌套写入（做关联数据必用）

- nested `create` / `connect` / `set`
- 一次请求同时写多张表，如「创建团队 + 加队长」

### 5. 进阶（遇到具体场景再学）

- 事务：`$transaction`
- 聚合：`aggregate` / `groupBy`
- 中间件
- Raw SQL

## 学习建议

1. **不要通读文档**——Prisma 文档很大，通读效率低。边做项目边查。
2. 以 `hello-backend` 为练习场：适配新 schema 接口的过程，会自然用到 1～4 全部内容，遇到哪个不熟就查哪块。
3. 每个方法先看官方文档里对应的**可运行示例**，比读概念快。

## 常见查询速查（对应本项目中间表结构）

```ts
// 查某用户在所有团队里的角色
prisma.user.findUnique({
  where: { id: 1 },
  include: { memberships: { include: { role: true, team: true } } },
});

// 查某团队的所有成员及角色
prisma.team.findUnique({
  where: { id: 1 },
  include: { members: { include: { user: true, role: true } } },
});

// 用复合唯一键判断某人在某队是不是队长
const m = await prisma.teamMembership.findUnique({
  where: { userId_teamId: { userId: 1, teamId: 1 } },
  include: { role: true },
});
// m?.role.roleKey === 'leader'

// 加人进团队
prisma.teamMembership.create({ data: { userId, teamId, roleId } });
```
