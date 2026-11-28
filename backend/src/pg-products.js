import { randomUUID } from "node:crypto";
import pg from "pg";
import { z } from "zod";
import { ApiError } from "./http.js";

const { Pool } = pg;

let pool = null;
let poolUrl = "";
let initialized = false;

export const productInputSchema = z.object({
  title: z.string().trim().min(1).max(120),
  slug: z.string().trim().min(1).max(100).regex(/^[a-z0-9]+(?:-[a-z0-9]+)*$/).optional(),
  shortDescription: z.string().trim().min(1).max(300).default("Vacuum-insulated stainless steel bottle with closed-cap UV-C cycle."),
  description: z.string().trim().min(1).max(2000).optional(),
  featured: z.boolean().default(true),
  color: z.string().trim().min(1).max(40).default("Forest"),
  colorCode: z.string().trim().regex(/^#[0-9a-fA-F]{6}$/).default("#2d4c37"),
  backdropColor: z.string().trim().regex(/^#[0-9a-fA-F]{6}$/).default("#9BB89F"),
  capacityMl: z.coerce.number().int().min(100).max(5000).default(500),
  pricePaise: z.coerce.number().int().min(100).max(100_000_000),
  availableQuantity: z.coerce.number().int().min(0).max(100_000).default(12),
  imageUrl: z.string().trim().min(1).max(500).default("/images/purecap-hero.webp"),
}).strict();

export const productPatchSchema = productInputSchema.partial().strict();

const SEED_PRODUCTS = [
  {
    id: "pg-purecap-one",
    slug: "purecap-one",
    title: "PureCap One",
    shortDescription: "A vacuum-insulated steel bottle with a one-touch, closed-cap UV-C cycle.",
    description: "A simple bottle for your commute, desk or gym bag. Fill it from a source you already trust, close the cap and start the cycle with one touch.",
    featured: true,
    color: "Forest",
    colorCode: "#2d4c37",
    backdropColor: "#9BB89F",
    capacityMl: 500,
    pricePaise: 299900,
    availableQuantity: 12,
    imageUrl: "/images/purecap-hero.webp",
  },
  {
    id: "pg-purecap-pro",
    slug: "purecap-pro",
    title: "PureCap Pro",
    shortDescription: "Extended 750 mL insulated flask with reinforced UV-C cap for all-day travel.",
    description: "Built for long commutes, flights and gym sessions with a 750 mL vacuum-insulated body and replaceable USB-C UV-C cap.",
    featured: true,
    color: "Slate",
    colorCode: "#39566e",
    backdropColor: "#9EB4C7",
    capacityMl: 750,
    pricePaise: 349900,
    availableQuantity: 9,
    imageUrl: "/images/purecap-hero.webp",
  },
  {
    id: "pg-purecap-mini",
    slug: "purecap-mini",
    title: "PureCap Mini",
    shortDescription: "Compact 350 mL insulated UV-C bottle sized for small bags and desk hydration.",
    description: "Lighter everyday carry with the same closed-cap UV-C cycle and removable food-grade silicone gasket.",
    featured: true,
    color: "Butter Yellow",
    colorCode: "#e2b22c",
    backdropColor: "#E8D494",
    capacityMl: 350,
    pricePaise: 249900,
    availableQuantity: 15,
    imageUrl: "/images/purecap-hero.webp",
  },
  {
    id: "pg-purecap-go",
    slug: "purecap-go",
    title: "PureCap Go",
    shortDescription: "Everyday 500 mL commuter edition in warm matte rose with rapid USB-C charging.",
    description: "Designed for daily refills from known potable water sources, featuring tactile one-button cycle feedback.",
    featured: true,
    color: "Rose",
    colorCode: "#9c5666",
    backdropColor: "#E3A9B4",
    capacityMl: 500,
    pricePaise: 299900,
    availableQuantity: 8,
    imageUrl: "/images/purecap-hero.webp",
  },
];

function getPool(databaseUrl) {
  if (!databaseUrl) return null;
  if (!pool || poolUrl !== databaseUrl) {
    pool = new Pool({ connectionString: databaseUrl });
    poolUrl = databaseUrl;
    initialized = false;
  }
  return pool;
}

async function ensureReady(databaseUrl) {
  const client = getPool(databaseUrl);
  if (!client) {
    throw new ApiError(503, "DB_UNAVAILABLE", "PostgreSQL DATABASE_URL is not configured.");
  }
  if (!initialized) {
    await client.query(`
      CREATE TABLE IF NOT EXISTS products (
        id TEXT PRIMARY KEY,
        slug TEXT UNIQUE NOT NULL,
        title TEXT NOT NULL,
        short_description TEXT NOT NULL,
        description TEXT NOT NULL,
        featured BOOLEAN NOT NULL DEFAULT true,
        color TEXT NOT NULL DEFAULT 'Forest',
        color_code TEXT NOT NULL DEFAULT '#2d4c37',
        backdrop_color TEXT NOT NULL DEFAULT '#9BB89F',
        capacity_ml INTEGER NOT NULL DEFAULT 500,
        price_paise INTEGER NOT NULL DEFAULT 299900,
        available_quantity INTEGER NOT NULL DEFAULT 12,
        image_url TEXT NOT NULL DEFAULT '/images/purecap-hero.webp',
        created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
        updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
      );
    `);
    const { rows } = await client.query("SELECT COUNT(*)::int AS count FROM products");
    if (rows[0].count === 0) {
      for (const item of SEED_PRODUCTS) {
        await client.query(
          `INSERT INTO products (
            id, slug, title, short_description, description, featured,
            color, color_code, backdrop_color, capacity_ml, price_paise, available_quantity, image_url
          ) VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13)
          ON CONFLICT (slug) DO NOTHING`,
          [
            item.id, item.slug, item.title, item.shortDescription, item.description, item.featured,
            item.color, item.colorCode, item.backdropColor, item.capacityMl, item.pricePaise,
            item.availableQuantity, item.imageUrl,
          ]
        );
      }
    }
    initialized = true;
  }
  return client;
}

function toProduct(row) {
  return {
    id: row.id,
    slug: row.slug,
    title: row.title,
    shortDescription: row.short_description,
    description: row.description,
    featured: row.featured,
    backdropColor: row.backdrop_color,
    gallery: [{ url: row.image_url, alt: `${row.title} in ${row.color}` }],
    specs: {
      Capacity: `${row.capacity_ml} mL nominal`,
      Body: "Vacuum-insulated stainless steel",
      Charging: "USB-C",
      Cycle: "Manual, closed-cap UV-C",
    },
    approvedClaims: [],
    relatedProducts: [],
    seo: { title: row.title, description: row.short_description },
    variants: [
      {
        id: `${row.id}-v1`,
        sku: `${row.slug.toUpperCase()}-${row.capacity_ml}`,
        capacityMl: row.capacity_ml,
        color: row.color,
        colorCode: row.color_code,
        pricePaise: row.price_paise,
        currency: "INR",
        availableQuantity: row.available_quantity,
      },
    ],
  };
}

function slugify(text) {
  return text
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, 80) || `bottle-${Date.now()}`;
}

export async function listPgProducts(databaseUrl, input = {}) {
  const client = await ensureReady(databaseUrl);
  const { rows } = await client.query("SELECT * FROM products ORDER BY featured DESC, created_at ASC");
  let list = rows.map(toProduct);

  const capacity = input.capacityMl ?? input.capacity;
  if (input.q) {
    const q = input.q.toLowerCase();
    list = list.filter((p) => `${p.title} ${p.shortDescription} ${p.description}`.toLowerCase().includes(q));
  }
  if (capacity !== undefined) {
    list = list.filter((p) => p.variants.some((v) => v.capacityMl === capacity));
  }
  if (input.color) {
    const c = input.color.toLowerCase();
    list = list.filter((p) => p.variants.some((v) => v.color.toLowerCase() === c));
  }
  if (input.minPricePaise !== undefined) {
    list = list.filter((p) => p.variants[0].pricePaise >= input.minPricePaise);
  }
  if (input.maxPricePaise !== undefined) {
    list = list.filter((p) => p.variants[0].pricePaise <= input.maxPricePaise);
  }

  if (input.sort === "price-asc") list.sort((a, b) => a.variants[0].pricePaise - b.variants[0].pricePaise);
  else if (input.sort === "price-desc") list.sort((a, b) => b.variants[0].pricePaise - a.variants[0].pricePaise);
  else if (input.sort === "newest") list.reverse();

  const page = input.page ?? 1;
  const limit = input.limit ?? 20;
  const total = list.length;
  const paged = list.slice((page - 1) * limit, page * limit);
  return { items: paged, meta: { page, limit, total } };
}

export async function getPgProduct(databaseUrl, slugValue) {
  const client = await ensureReady(databaseUrl);
  const { rows } = await client.query("SELECT * FROM products WHERE slug = $1 LIMIT 1", [slugValue]);
  if (!rows[0]) throw new ApiError(404, "PRODUCT_NOT_FOUND", "Product not found.");
  return toProduct(rows[0]);
}

export async function createPgProduct(databaseUrl, rawBody) {
  const client = await ensureReady(databaseUrl);
  const input = productInputSchema.parse(rawBody);
  const id = `pg-${randomUUID().slice(0, 8)}`;
  const productSlug = input.slug || slugify(input.title);
  const description = input.description || input.shortDescription;

  try {
    const { rows } = await client.query(
      `INSERT INTO products (
        id, slug, title, short_description, description, featured,
        color, color_code, backdrop_color, capacity_ml, price_paise, available_quantity, image_url
      ) VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13)
      RETURNING *`,
      [
        id, productSlug, input.title, input.shortDescription, description, input.featured,
        input.color, input.colorCode, input.backdropColor, input.capacityMl,
        input.pricePaise, input.availableQuantity, input.imageUrl,
      ]
    );
    return toProduct(rows[0]);
  } catch (err) {
    if (err.code === "23505") {
      throw new ApiError(409, "CONFLICT", "A product with this slug already exists.");
    }
    throw err;
  }
}

export async function updatePgProduct(databaseUrl, id, rawBody) {
  const client = await ensureReady(databaseUrl);
  const input = productPatchSchema.parse(rawBody);
  const { rows: existing } = await client.query("SELECT * FROM products WHERE id = $1", [id]);
  if (!existing[0]) throw new ApiError(404, "PRODUCT_NOT_FOUND", "Product not found.");
  const cur = existing[0];

  const { rows } = await client.query(
    `UPDATE products SET
      title = $2,
      short_description = $3,
      description = $4,
      featured = $5,
      color = $6,
      color_code = $7,
      backdrop_color = $8,
      capacity_ml = $9,
      price_paise = $10,
      available_quantity = $11,
      image_url = $12,
      updated_at = NOW()
    WHERE id = $1
    RETURNING *`,
    [
      id,
      input.title ?? cur.title,
      input.shortDescription ?? cur.short_description,
      input.description ?? cur.description,
      input.featured ?? cur.featured,
      input.color ?? cur.color,
      input.colorCode ?? cur.color_code,
      input.backdropColor ?? cur.backdrop_color,
      input.capacityMl ?? cur.capacity_ml,
      input.pricePaise ?? cur.price_paise,
      input.availableQuantity ?? cur.available_quantity,
      input.imageUrl ?? cur.image_url,
    ]
  );
  return toProduct(rows[0]);
}

export async function deletePgProduct(databaseUrl, id) {
  const client = await ensureReady(databaseUrl);
  const { rowCount } = await client.query("DELETE FROM products WHERE id = $1", [id]);
  if (!rowCount) throw new ApiError(404, "PRODUCT_NOT_FOUND", "Product not found.");
  return { deleted: true, id };
}

