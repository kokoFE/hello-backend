import "dotenv/config";
import { serve } from "@hono/node-server";
import { type Context, Hono, type Next } from "hono";
import { jwt, sign } from "hono/jwt";
import type { JwtVariables } from "hono/jwt";
import prisma from "./prisma.js";
import { ROLE_RANK } from "./const.js";
import bcrypt from "bcrypt";

// Specify the variable types to infer the `c.get('jwtPayload')`:
type Variables = JwtVariables<{ sub: string }>;

const JWT_SECRET = process.env.JWT_SECRET!;

const requireRole = (...allowed: string[])  => async (c: Context<{Variables: Variables}>, next: Next) => {
  const operatorId = Number(c.get("jwtPayload").sub);
  const teamId = Number(c.req.param("teamId"));
  const member = await getMemberRole(operatorId, teamId);

  if (!member || !allowed.includes(member.roleKey)) {
    return c.text("no permission", 403);
  }
  await next();
}

const app = new Hono<{ Variables: Variables }>();
app.get("/", (c) => c.text("Hello Node.js!"));

app.post("/user/login", async (c) => {
  const body = await c.req.json<{
    loginName: string;
    password: string;
  }>();

  const u = await prisma.user.findUnique({
    where: { loginName: body.loginName },
  });

  if (u && (await bcrypt.compare(body.password, u.password))) {
    const token = await sign(
      {
        sub: String(u.id),
        exp: Math.floor(Date.now() / 1000) + 60 * 60 * 12,
      },
      JWT_SECRET,
    );
    return c.json({ token });
  }
  return c.text("no auth", 401);
});

app.post("/user/create", async (c) => {
  const body = await c.req.json<{
    name: string;
    loginName: string;
    password: string;
  }>();
  const password = await bcrypt.hash(body.password, 10);
  await prisma.user.create({
    data: {
      name: body.name,
      loginName: body.loginName,
      password,
    },
  });

  return c.text("ok");
});

app.use("*", jwt({ secret: JWT_SECRET, alg: "HS256" }));

app.post("/user/edit", async (c) => {
  const body = await c.req.json<{
    id: number;
    name: string;
    password: string;
  }>();
  const password = await bcrypt.hash(body.password, 10);
  await prisma.user.update({
    where: {
      id: body.id,
    },
    data: { name: body.name, password },
  });

  return c.text("ok");
});

app.post("/user", async (c) => {
  const payload = c.get("jwtPayload");
  const userId = Number(payload.sub);

  const u = await prisma.user.findFirst({
    where: { id: userId },
    include: {
      memberships: {
        include: {
          team: true,
          role: true,
        },
      },
    },
  });

  return c.json(u);
});

async function getMemberRole(userId: number, teamId: number) {
  const membership = await prisma.teamMembership.findUnique({
    where: { userId_teamId: { userId, teamId } },
    include: { role: true },
  });
  if (!membership) return null;
  return {
    roleKey: membership?.role.roleKey,
    rank: ROLE_RANK[membership?.role.roleKey],
  };
}

app.post("/team/create", async (c) => {
  const payload = c.get("jwtPayload");
  const userId = Number(payload.sub);
  const body = await c.req.json<{ teamName: string }>();

  const ownerRole = await prisma.role.findUnique({
    where: { roleKey: "owner" },
  });
  if (!ownerRole) return c.text("owner role not found, run seed first", 500);

  const team = await prisma.$transaction(async (tx) => {
    const created = await tx.team.create({ data: { teamName: body.teamName } });
    await tx.teamMembership.create({
      data: { userId, teamId: created.id, roleId: ownerRole.id },
    });
    return created;
  });

  return c.json(team);
});

app.get("/team/list", async (c) => {
  const payload = c.get("jwtPayload");
  const userId = Number(payload.sub);

  const memberships = await prisma.teamMembership.findMany({
    where: { userId },
    include: { team: true, role: true },
  });

  return c.json(memberships);
});

app.get("/team/:teamId", async (c) => {
  const payload = c.get("jwtPayload");
  const userId = Number(payload.sub);
  const teamId = Number(c.req.param("teamId"));

  if (!Number.isInteger(teamId)) return c.text("invalid team id", 400);

  const membership = await prisma.teamMembership.findUnique({
    where: { userId_teamId: { userId, teamId } },
  });
  if (!membership) return c.text("no permission", 403);

  const team = await prisma.team.findUnique({
    where: { id: teamId },
    include: {
      members: {
        include: {
          user: { select: { id: true, name: true, loginName: true } },
          role: true,
        },
      },
    },
  });
  if (!team) return c.text("team not found", 404);

  return c.json(team);
});

app.post("/team/:teamId/edit", requireRole("owner", "admin"), async (c) => {
  const payload = c.get("jwtPayload");
  const operatorId = Number(payload.sub);
  const body = await c.req.json<{ teamName: string }>();
  const teamId = Number(c.req.param("teamId"))

  const team = await prisma.team.update({
    where: { id: teamId },
    data: { teamName: body.teamName },
  });

  return c.json(team);
});

app.post("/team/:teamId/delete", requireRole("owner"), async (c) => {
  const teamId = Number(c.req.param("teamId"))

  await prisma.team.delete({ where: { id: teamId } });

  return c.text("ok");
});

app.post("/team/:teamId/invite", requireRole("owner", "admin"), async (c) => {
  const payload = c.get("jwtPayload");
  const teamId = Number(c.req.param("teamId"))
  const inviterId = Number(payload.sub);
  const body = await c.req.json<{
    userId: number;
    roleId: number;
  }>();

  const user = await prisma.user.findUnique({ where: { id: body.userId } });
  if (!user) return c.text("user not found", 404);

  const role = await prisma.role.findUnique({ where: { id: body.roleId } });
  if (!role) return c.text("role not found", 404);

  // 校验用户是否已在队里
  const existing = await prisma.teamMembership.findUnique({
    where: { userId_teamId: { userId: body.userId, teamId } },
  });
  if (existing) return c.text("already in team", 400);

  // 创建邀请（已拒绝过的再次邀请会重置为 PENDING）
  await prisma.invitation.upsert({
    where: {
      teamId_inviteeId: { teamId, inviteeId: body.userId },
    },
    create: {
      teamId,
      inviterId,
      inviteeId: body.userId,
      roleId: body.roleId,
    },
    update: {
      inviterId,
      roleId: body.roleId,
      status: "PENDING",
    },
  });

  return c.text("ok");
});

app.get("/team/invite", async (c) => {
  const payload = c.get("jwtPayload");
  const userId = Number(payload.sub);

  const invitations = await prisma.invitation.findMany({
    where: { inviteeId: userId, status: "PENDING" },
    include: {
      team: true,
      inviter: true,
      role: true,
    },
  });

  return c.json(invitations);
});

app.post("/team/invite/accept", async (c) => {
  const payload = c.get("jwtPayload");
  const userId = Number(payload.sub);
  const body = await c.req.json<{ invitationId: number }>();

  const invitation = await prisma.invitation.findUnique({
    where: { id: body.invitationId },
  });

  if (
    !invitation ||
    invitation.inviteeId !== userId ||
    invitation.status !== "PENDING"
  ) {
    return c.text("invitation not found", 404);
  }

  // 事务：入队 + 更新邀请状态，保证原子性
  await prisma.$transaction(async (tx) => {
    await tx.teamMembership.create({
      data: {
        userId,
        teamId: invitation.teamId,
        roleId: invitation.roleId,
      },
    });
    await tx.invitation.update({
      where: { id: invitation.id },
      data: { status: "ACCEPTED" },
    });
  });

  return c.text("ok");
});

app.post("/team/invite/reject", async (c) => {
  const payload = c.get("jwtPayload");
  const userId = Number(payload.sub);
  const body = await c.req.json<{ invitationId: number }>();

  const invitation = await prisma.invitation.findUnique({
    where: { id: body.invitationId },
  });

  if (
    !invitation ||
    invitation.inviteeId !== userId ||
    invitation.status !== "PENDING"
  ) {
    return c.text("invitation not found", 404);
  }

  await prisma.invitation.update({
    where: { id: invitation.id },
    data: { status: "REJECTED" },
  });

  return c.text("ok");
});

app.post("/team/:teamId/member/remove", requireRole("owner", "admin"), async (c) => {
  const operatorId = Number(c.get("jwtPayload").sub);
  const teamId = Number(c.req.param("teamId"))
  const { userId: targetUserId } = await c.req.json<{
    userId: number;
  }>();

  const operator = await getMemberRole(operatorId, teamId);

  if (operatorId === targetUserId) return c.text("cannot remove self", 400);

  const target = await getMemberRole(targetUserId, teamId);
  if (!target) return c.text("member not in team", 400);

  if (operator!.rank <= target.rank) return c.text("no permission", 403);

  await prisma.teamMembership.delete({
    where: { userId_teamId: { userId: targetUserId, teamId } },
  });

  return c.text("ok");
});

app.post("/team/:teamId/member/role", requireRole("owner", "admin"), async (c) => {
  const operatorId = Number(c.get("jwtPayload").sub);
  const teamId = Number(c.req.param("teamId"))
  const { userId: targetUserId, roleId } = await c.req.json<{
    userId: number; roleId: number;
  }>();

  const operator = await getMemberRole(operatorId, teamId);

  if (operatorId === targetUserId) return c.text("cannot change self role", 400);

  const target = await getMemberRole(targetUserId, teamId);
  if (!target) return c.text("member not in team", 400);

  if (operator!.rank <= target.rank) return c.text("no permission", 403);

  const newRole = await prisma.role.findUnique({ where: { id: roleId } });
  if (!newRole) return c.text("role not found", 404);
  if (ROLE_RANK[newRole.roleKey] > operator!.rank) return c.text("no permission", 403);

  if (target.roleKey === "owner" && newRole.roleKey !== "owner") {
    const ownerCount = await prisma.teamMembership.count({
      where: { teamId, role: { roleKey: "owner" } },
    });
    if (ownerCount <= 1) return c.text("cannot demote last owner", 400);
  }

  await prisma.teamMembership.update({
    where: { userId_teamId: { userId: targetUserId, teamId } },
    data: { roleId },
  });

  return c.text("ok");
});

serve(app);
