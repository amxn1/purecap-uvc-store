import bcrypt from "bcryptjs";
import mongoose from "mongoose";
import { z } from "zod";
import { getConfig } from "./config.js";
import { Inventory, Order, Product, User, Variant } from "./models/index.js";

const config = getConfig();
const slug = "purecap-one";
const sku = "PC-ONE-500-FOREST";
const pricePaise = 299900;
const adminEmail = process.env.SEED_ADMIN_EMAIL?.trim().toLowerCase();
const adminPassword = process.env.SEED_ADMIN_PASSWORD;

async function ensureDemoCatalog() {
  const product = await Product.findOneAndUpdate({ slug }, {
    $setOnInsert: {
      slug,
      title: "PureCap One",
      shortDescription: "A vacuum-insulated steel bottle with a one-touch, closed-cap UV-C cycle.",
      description: "Development concept for daily refills from a known drinking-water source.",
      status: "published",
      featured: true,
      gallery: [{ url: "/images/purecap-hero.webp", alt: "Forest green bottle concept in a warm studio" }],
      specs: {
        Capacity: "500 mL nominal",
        Body: "Vacuum-insulated stainless steel",
        Charging: "USB-C",
        Cycle: "Manual with cap fully seated"
      },
      usage: "Fill only from a source you already know is safe to drink.",
      care: "Wash and dry the bottle and cap according to the care instructions."
    }
  }, { new: true, upsert: true, runValidators: true });

  const variant = await Variant.findOneAndUpdate({ sku }, {
    $setOnInsert: {
      productId: product._id,
      sku,
      capacityMl: 500,
      color: "Forest",
      colorCode: "#48604a",
      pricePaise,
      currency: "INR",
      status: "active"
    }
  }, { new: true, upsert: true, runValidators: true });
  if (!variant.productId.equals(product._id)) throw new Error("The demo SKU belongs to a different product.");

  await Inventory.updateOne({ variantId: variant._id, lotCode: "DEMO-LOT" }, {
    $setOnInsert: { onHand: 8, reserved: 0, held: 0, status: "available" }
  }, { upsert: true, runValidators: true });
  return { product, variant };
}

async function ensureDemoOrder(product, variant) {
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
  }, { new: true, upsert: true, runValidators: true });
  if (user.accountType !== "staff" || user.role !== "super_admin") {
    throw new Error("The seed email is already assigned to a different account.");
  }
}

try {
  if (config.production) throw new Error("Use a dedicated development database for demo fixtures.");
  if (!config.mongoUri) throw new Error("Set MONGODB_URI to your development database.");
  if (adminEmail || adminPassword) {
    if (!z.string().email().max(254).safeParse(adminEmail).success ||
        !adminPassword || adminPassword.length < 12 || Buffer.byteLength(adminPassword, "utf8") > 72) {
      throw new Error("Provide a valid seed admin email and a password with at least 12 characters and at most 72 UTF-8 bytes.");
    }
  }

  await mongoose.connect(config.mongoUri, { serverSelectionTimeoutMS: 5000 });
  await ensureSuperAdmin();
  const { product, variant } = await ensureDemoCatalog();
  await ensureDemoOrder(product, variant);
  console.log(`Seeded ${slug} and unpaid order DEMO-0001.`);
  if (adminEmail) console.log("Development super admin is available.");
} catch (error) {
  console.error("Seed failed:", error instanceof mongoose.Error ? error.name : error.message);
  process.exitCode = 1;
} finally {
  await mongoose.disconnect();
}
