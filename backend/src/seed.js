import bcrypt from "bcryptjs";
import mongoose from "mongoose";
import { z } from "zod";
import { getConfig } from "./config.js";
import { Inventory, Order, Product, User, Variant } from "./models/index.js";

const config = getConfig();
const adminEmail = process.env.SEED_ADMIN_EMAIL?.trim().toLowerCase();
const adminPassword = process.env.SEED_ADMIN_PASSWORD;

const catalogSeeds = [
  {
    slug: "purecap-one",
    title: "PureCap One",
    shortDescription: "A vacuum-insulated steel bottle with a one-touch, closed-cap UV-C cycle.",
    description: "A simple bottle for your commute, desk or gym bag. Fill it from a source you already trust, close the cap and start the cycle with one touch.",
    backdropColor: "#9BB89F",
    gallery: [{ url: "/images/purecap-hero.webp", alt: "Forest green bottle concept in a warm studio" }],
    specs: { Capacity: "500 mL nominal", Body: "Vacuum-insulated stainless steel", Charging: "USB-C", Cycle: "Manual with cap fully seated" },
    sku: "PC-ONE-500-FOREST",
    capacityMl: 500,
    color: "Forest",
    colorCode: "#2d4c37",
    pricePaise: 299900,
    lotCode: "DEMO-LOT",
    onHand: 8,
  },
  {
    slug: "purecap-pro",
    title: "PureCap Pro",
    shortDescription: "High-capacity 750 mL insulated UV-C bottle built for long travel and trails.",
    description: "Extra capacity with a closed-cap UV-C cycle for long commutes, flights, and outdoor days with potable water.",
    backdropColor: "#9EB4C7",
    gallery: [{ url: "/images/purecap-hero.webp", alt: "Slate blue PureCap Pro bottle" }],
    specs: { Capacity: "750 mL nominal", Body: "Vacuum-insulated stainless steel", Charging: "USB-C", Cycle: "Manual with cap fully seated" },
    sku: "PC-PRO-750-SLATE",
    capacityMl: 750,
    color: "Slate",
    colorCode: "#39566e",
    pricePaise: 349900,
    lotCode: "PRO-LOT-1",
    onHand: 12,
  },
  {
    slug: "purecap-mini",
    title: "PureCap Mini",
    shortDescription: "Compact 350 mL insulated UV-C bottle sized for everyday totes and daypacks.",
    description: "Lightweight pocket-friendly hydration with a one-touch UV-C cap and removable silicone gasket for daily city refills.",
    backdropColor: "#E8D494",
    gallery: [{ url: "/images/purecap-hero.webp", alt: "Sunburst yellow PureCap Mini bottle" }],
    specs: { Capacity: "350 mL nominal", Body: "Vacuum-insulated stainless steel", Charging: "USB-C", Cycle: "Manual with cap fully seated" },
    sku: "PC-MINI-350-YELLOW",
    capacityMl: 350,
    color: "Yellow",
    colorCode: "#e2b22c",
    pricePaise: 229900,
    lotCode: "MINI-LOT-1",
    onHand: 15,
  },
  {
    slug: "purecap-go",
    title: "PureCap Go",
    shortDescription: "Balanced 500 mL everyday bottle with slim grip finish and USB-C UV-C cap.",
    description: "Built for cup-holders, gym lockers, and flights, with a double-wall steel body for already potable drinking water.",
    backdropColor: "#E3A9B4",
    gallery: [{ url: "/images/purecap-hero.webp", alt: "Dusty rose PureCap Go bottle" }],
    specs: { Capacity: "500 mL nominal", Body: "Vacuum-insulated stainless steel", Charging: "USB-C", Cycle: "Manual with cap fully seated" },
    sku: "PC-GO-500-ROSE",
    capacityMl: 500,
    color: "Rose",
    colorCode: "#9c5666",
    pricePaise: 269900,
    lotCode: "GO-LOT-1",
    onHand: 10,
  },
];

async function ensureDemoCatalog() {
  const created = [];
  for (const item of catalogSeeds) {
    const product = await Product.findOneAndUpdate({ slug: item.slug }, {
      $set: { backdropColor: item.backdropColor, featured: true, status: "published" },
      $setOnInsert: {
        slug: item.slug,
        title: item.title,
        shortDescription: item.shortDescription,
        description: item.description,
        gallery: item.gallery,
        specs: item.specs,
        usage: "Fill only from a source you already know is safe to drink.",
        care: "Wash and dry the bottle and cap according to the care instructions."
      }
    }, { returnDocument: "after", upsert: true, runValidators: true });

    const variant = await Variant.findOneAndUpdate({ sku: item.sku }, {
      $setOnInsert: {
        productId: product._id,
        sku: item.sku,
        capacityMl: item.capacityMl,
        color: item.color,
        colorCode: item.colorCode,
        pricePaise: item.pricePaise,
        currency: "INR",
        status: "active"
      }
    }, { returnDocument: "after", upsert: true, runValidators: true });
    if (!variant.productId.equals(product._id)) throw new Error(`SKU ${item.sku} belongs to a different product.`);

    await Inventory.updateOne({ variantId: variant._id, lotCode: item.lotCode }, {
      $setOnInsert: { kind: "sellable", onHand: item.onHand, reserved: 0, held: 0, status: "available" }
    }, { upsert: true, runValidators: true });

    created.push({ product, variant, item });
  }

  for (const { product } of created) {
    const relatedIds = created.filter((entry) => !entry.product._id.equals(product._id)).map((entry) => entry.product._id);
    await Product.updateOne({ _id: product._id }, { $set: { relatedProductIds: relatedIds } });
  }

  return created[0];
}

async function ensureDemoOrder(product, variant, sku, pricePaise) {
  await Order.updateOne({ reference: "DEMO-0001" }, {
    $setOnInsert: {
      guestEmail: "orders@example.invalid",
      shippingAddress: {
        name: "Demo Recipient",
        phone: "0000000000",
        line1: "Development fixture",
        city: "New Delhi",
        state: "Delhi",
        pincode: "110001",
        country: "IN"
      },
      items: [{
        productId: product._id,
        variantId: variant._id,
        sku,
        title: product.title,
        capacityMl: variant.capacityMl,
        color: variant.color,
        quantity: 1,
        unitPricePaise: pricePaise,
        totalPaise: pricePaise
      }],
      subtotalPaise: pricePaise,
      totalPaise: pricePaise,
      paymentStatus: "unpaid",
      fulfillmentStatus: "processing",
      isDevelopmentFixture: true
    }
  }, { upsert: true, runValidators: true });
}

async function ensureSuperAdmin() {
  if (!adminEmail) return;
  const user = await User.findOneAndUpdate({ email: adminEmail }, {
    $setOnInsert: {
      name: "Development Super Admin",
      accountType: "staff",
      role: "super_admin",
      passwordHash: await bcrypt.hash(adminPassword, 12),
      verifiedAt: new Date()
    }
  }, { returnDocument: "after", upsert: true, runValidators: true });
  if (user.accountType !== "staff" || user.role !== "super_admin") {
    throw new Error("The seed email is already assigned to a different account.");
  }
}

try {
  if (config.production) throw new Error("Use a dedicated development database for demo fixtures.");
  if (!config.mongoUri) throw new Error("Set MONGODB_URI to your development database.");
  if (adminEmail || adminPassword) {
    if (!z.string().email().max(254).safeParse(adminEmail).success ||
        !adminPassword || adminPassword.length < 8 || Buffer.byteLength(adminPassword, "utf8") > 72) {
      throw new Error("Provide a valid seed admin email and a password with at least 8 characters and at most 72 UTF-8 bytes.");
    }
  }

  await mongoose.connect(config.mongoUri, { serverSelectionTimeoutMS: 5000 });
  await ensureSuperAdmin();
  const { product, variant, item } = await ensureDemoCatalog();
  await ensureDemoOrder(product, variant, item.sku, item.pricePaise);
  console.log(`Seeded ${catalogSeeds.length} products and unpaid order DEMO-0001.`);
  if (adminEmail) console.log("Development super admin is available.");
} catch (error) {
  console.error("Seed failed:", error instanceof mongoose.Error ? error.name : error.message);
  process.exitCode = 1;
} finally {
  await mongoose.disconnect();
}
