import "dotenv/config";
import { serve } from "@hono/node-server";
import { Hono } from "hono";
import { jwt, sign } from "hono/jwt";
import type { JwtVariables } from "hono/jwt";
import prisma, { Prisma } from "./prisma.js";
import bcrypt from "bcrypt";

// Specify the variable types to infer the `c.get('jwtPayload')`:
type Variables = JwtVariables<{ sub: string }>;

const JWT_SECRET = process.env.JWT_SECRET!;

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

app.use("*", jwt({ secret: JWT_SECRET, alg: "HS256" }));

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

app.post("/team/create", async (c) => {
  const body = await c.req.json<{
    teamName: string;
  }>();
  await prisma.team.create({ data: body });

  return c.text("ok");
});

app.post("/team/edit", async (c) => {
  const body = await c.req.json<{
    id: number;
    teamName: string;
  }>();
  await prisma.team.update({
    where: {
      id: body.id,
    },
    data: { ...body },
  });

  return c.text("ok");
});

app.post("/team/invite", async (c) => {
  const payload = c.get("jwtPayload");
  const inviterId = Number(payload.sub);
  const body = await c.req.json<{
    userId: number;
    teamId: number;
    roleId: number;
  }>();

  // 校验邀请者是该团队的队长
  const membership = await prisma.teamMembership.findUnique({
    where: {
      userId_teamId: { userId: inviterId, teamId: body.teamId },
    },
    include: { role: true },
  });
  if (!membership || membership.role.roleKey !== "leader") {
    return c.text("no permission", 403);
  }

  const user = await prisma.user.findUnique({ where: { id: body.userId } });
  if (!user) return c.text("user not found", 404);

  const role = await prisma.role.findUnique({ where: { id: body.roleId } });
  if (!role) return c.text("role not found", 404);

  // 校验用户是否已在队里
  const existing = await prisma.teamMembership.findUnique({
    where: { userId_teamId: { userId: body.userId, teamId: body.teamId } },
  });
  if (existing) return c.text("already in team", 400);

  // 创建邀请（已拒绝过的再次邀请会重置为 PENDING）
  await prisma.invitation.upsert({
    where: {
      teamId_inviteeId: { teamId: body.teamId, inviteeId: body.userId },
    },
    create: {
      teamId: body.teamId,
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

  if (!invitation || invitation.inviteeId !== userId || invitation.status !== "PENDING") {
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

  if (!invitation || invitation.inviteeId !== userId || invitation.status !== "PENDING") {
    return c.text("invitation not found", 404);
  }

  await prisma.invitation.update({
    where: { id: invitation.id },
    data: { status: "REJECTED" },
  });

  return c.text("ok");
});

serve(app);
