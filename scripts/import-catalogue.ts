/**
 * One-time catalogue importer.
 *
 *   1. npm run catalogue:build   # parse the Excel files -> src/lib/catalogue.json
 *   2. npm run db:push           # apply the schema (adds the new product fields)
 *   3. npm run db:import         # this script: validate + upsert into Postgres
 *
 * Prices and stock are NOT in the source files, so every product is imported
 * with costPrice/sellingPrice 0 and quantity 0 — set them afterwards.
 */
import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { PrismaClient } from "@prisma/client";

const prisma = new PrismaClient();
const BUSINESS_ID = "demo-business";

interface CatalogueItem {
  code: string;
  name: string;
  department: string | null;
  category: string;
  subCategory: string | null;
  brand: string | null;
  specifications: string | null;
  unitSize: string | null;
  unitOfMeasure: string | null;
  packaging: string | null;
  source: string;
}

async function main() {
  const raw = readFileSync(resolve(process.cwd(), "src/lib/catalogue.json"), "utf-8");
  const items: CatalogueItem[] = JSON.parse(raw);

  // --- validation -----------------------------------------------------------
  const errors: string[] = [];
  const seen = new Set<string>();
  const valid = items.filter((it, i) => {
    const where = it.code || `row ${i + 1}`;
    if (!it.name) errors.push(`${where}: missing name`);
    if (!it.category) errors.push(`${where}: missing category`);
    if (!it.code) errors.push(`${where}: missing code`);
    if (it.code && seen.has(it.code)) errors.push(`${where}: duplicate code`);
    if (it.code) seen.add(it.code);
    return it.name && it.category && it.code && seen.has(it.code);
  });

  console.log(`Read ${items.length} items, ${valid.length} valid, ${errors.length} issue(s).`);
  errors.slice(0, 20).forEach((e) => console.log(`  ! ${e}`));
  if (errors.length > 20) console.log(`  … and ${errors.length - 20} more`);
  if (valid.length === 0) {
    console.log("Nothing to import.");
    return;
  }

  // --- business + categories ------------------------------------------------
  await prisma.business.upsert({
    where: { id: BUSINESS_ID },
    update: {},
    create: { id: BUSINESS_ID, name: "BusinessFlow Demo", currency: "GHS" },
  });

  const categoryNames = [...new Set(valid.map((v) => v.category))];
  const categoryId = new Map<string, string>();
  for (const name of categoryNames) {
    const cat = await prisma.category.upsert({
      where: { businessId_name: { businessId: BUSINESS_ID, name } },
      update: {},
      create: { businessId: BUSINESS_ID, name },
    });
    categoryId.set(name, cat.id);
  }
  console.log(`Upserted ${categoryNames.length} categories.`);

  // --- products -------------------------------------------------------------
  let count = 0;
  for (const it of valid) {
    const data = {
      name: it.name,
      brand: it.brand,
      subCategory: it.subCategory,
      specifications: it.specifications,
      unitOfMeasure: it.unitOfMeasure ?? it.unitSize,
      packaging: it.packaging,
      department: it.department,
      source: it.source,
      categoryId: categoryId.get(it.category) ?? null,
    };
    await prisma.product.upsert({
      where: { businessId_sku: { businessId: BUSINESS_ID, sku: it.code } },
      update: data,
      create: {
        businessId: BUSINESS_ID,
        sku: it.code,
        costPrice: 0,
        sellingPrice: 0,
        quantity: 0,
        reorderLevel: 5,
        ...data,
      },
    });
    count += 1;
  }
  console.log(`Upserted ${count} products. Remember to set prices and stock.`);
}

main()
  .catch((e) => {
    console.error(e);
    process.exit(1);
  })
  .finally(() => prisma.$disconnect());
