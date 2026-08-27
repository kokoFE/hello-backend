import { PrismaClient, Prisma } from "./generated/prisma/client.js";
import dotenv from "dotenv";

// 加载环境变量
dotenv.config();

const prisma = new PrismaClient();

export default prisma;

export { Prisma }