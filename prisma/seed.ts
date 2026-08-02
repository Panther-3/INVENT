import { PrismaClient, Role } from "@prisma/client";
import { hashPassword } from "../src/lib/auth";

const prisma = new PrismaClient();

async function main() {
  const business = await prisma.business.upsert({
    where: { id: "demo-business" },
    update: {},
    create: { id: "demo-business", name: "Demo Shop", currency: "GHS" },
  });

  const owner = await prisma.user.upsert({
    where: { email: "owner@demo.shop" },
    update: {},
    create: {
      businessId: business.id,
      name: "Demo Owner",
      email: "owner@demo.shop",
      passwordHash: await hashPassword("demo1234"),
      role: Role.BUSINESS_OWNER,
    },
  });

  const beverages = await prisma.category.upsert({
    where: { businessId_name: { businessId: business.id, name: "Beverages" } },
    update: {},
    create: { businessId: business.id, name: "Beverages" },
  });

  await prisma.product.upsert({
    where: { businessId_sku: { businessId: business.id, sku: "BEV-001" } },
    update: {},
    create: {
      businessId: business.id,
      categoryId: beverages.id,
      name: "Coca-Cola 500ml",
      sku: "BEV-001",
      costPrice: 3.5,
      sellingPrice: 5.0,
      quantity: 240,
      reorderLevel: 50,
    },
  });

  console.log("Seeded business %s and owner %s", business.name, owner.email);
}

main()
  .catch((e) => {
    console.error(e);
    process.exit(1);
  })
  .finally(() => prisma.$disconnect());
