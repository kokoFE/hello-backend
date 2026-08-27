import prisma from "../src/prisma.js";

const roles = [
  { roleName: "Owner", roleKey: "owner" },
  { roleName: "Admin", roleKey: "admin" },
  { roleName: "Editor", roleKey: "editor" },
  { roleName: "Viewer", roleKey: "viewer" },
];

async function main() {
  for (const role of roles) {
    await prisma.role.upsert({
      where: { roleKey: role.roleKey },
      update: { roleName: role.roleName },
      create: role,
    });
  }
  console.log("Seeded roles:", roles.map((r) => r.roleKey).join(", "));
}

main()
  .catch((e) => {
    console.error(e);
    process.exit(1);
  })
  .finally(() => prisma.$disconnect());
