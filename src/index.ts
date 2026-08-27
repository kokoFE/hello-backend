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
  const body = await c.req.json<{
    userId: number;
    teamId: number;
    roleId: number;
  }>();
  const team = await prisma.team.findUnique({ where: { id: body.teamId } });
  if (!team) return c.text("team not found", 404);

  const user = await prisma.user.findUnique({ where: { id: body.userId } });
  if (!user) return c.text("user not found", 404);

  const role = await prisma.role.findUnique({ where: { id: body.roleId } });
  if (!role) return c.text("role not found", 404);

  await prisma.teamMembership.upsert({
    where: { userId_teamId: { userId: body.userId, teamId: body.teamId } },
    create: { userId: body.userId, teamId: body.teamId, roleId: body.roleId },
    update: { roleId: body.roleId },
  });

  return c.text("ok");
});

serve(app);
