import { audit } from "../shared/audit";
import { prisma } from "../shared/db";

// Makes an existing account an admin: npm run admin:grant -- name@rentrust.ng
// This is how a database with no seed data (production) gets its first admin. The person signs
// up and confirms their email in the app first, so no password is ever typed into a terminal.
async function main() {
  const email = process.argv[2]?.trim().toLowerCase();
  if (!email) throw new Error("Usage: npm run admin:grant -- <email>");
  const user = await prisma.user.findUnique({ where: { email } });
  if (!user || user.deletedAt) throw new Error(`No account for ${email}. Sign up in the app first.`);
  if (!user.emailVerified) throw new Error(`${email} has not confirmed that email yet. Confirm it in the app first.`);

  await prisma.$transaction(async (tx) => {
    const role = await tx.role.upsert({ where: { name: "ADMIN" }, update: {}, create: { name: "ADMIN" } });
    const key = { userId: user.id, roleId: role.id };
    if (await tx.userRole.findUnique({ where: { userId_roleId: key } })) return console.log(`${email} is already an admin.`);
    await tx.userRole.create({ data: key });
    await audit(tx, { actorId: null, action: "user.admin_granted", entityType: "User", entityId: user.id });
    console.log(`${email} is now an admin.`);
  });
}

main()
  .catch((err: Error) => {
    console.error(err.message);
    process.exitCode = 1;
  })
  .finally(() => prisma.$disconnect());
