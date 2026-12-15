/**
 * Creates the Class 2 Lime Safety Vest in WooCommerce (as a DRAFT).
 *
 *   node scripts/add-safety-vest.mjs            # create the draft product
 *   node scripts/add-safety-vest.mjs --publish  # create it already published
 *
 * Reads WC_STORE_DOMAIN / WC_CONSUMER_KEY / WC_CONSUMER_SECRET from .env.local.
 * Safe to re-run: exits without changes if the slug already exists.
 *
 * Notes:
 * - Tagged "Apparel" so the storefront PDP sells it per-vest (qty step 1)
 *   instead of in 100-bag cases.
 * - Each variation gets an explicit flat _tiered_pricing band so the theme's
 *   site-wide default (5% off at 100+, inc/bulk-pricing.php) doesn't apply.
 * - Images aren't uploaded (WC REST can only sideload public URLs). The PDP
 *   gallery is per-variation, so set the image on EVERY variation in admin.
 */

import { readFileSync, existsSync } from "fs";
import { fileURLToPath } from "url";
import { dirname, resolve } from "path";

const __dirname = dirname(fileURLToPath(import.meta.url));
const envFile = resolve(__dirname, "../.env.local");
if (existsSync(envFile)) {
  for (const line of readFileSync(envFile, "utf-8").split("\n")) {
    const trimmed = line.trim();
    if (!trimmed || trimmed.startsWith("#")) continue;
    const eq = trimmed.indexOf("=");
    if (eq === -1) continue;
    const key = trimmed.slice(0, eq).trim();
    const val = trimmed.slice(eq + 1).trim().replace(/^["']|["']$/g, "");
    if (!(key in process.env)) process.env[key] = val;
  }
}

const { WC_STORE_DOMAIN, WC_CONSUMER_KEY, WC_CONSUMER_SECRET } = process.env;
if (!WC_STORE_DOMAIN || !WC_CONSUMER_KEY || !WC_CONSUMER_SECRET) {
  console.error("Missing env vars: WC_STORE_DOMAIN, WC_CONSUMER_KEY, WC_CONSUMER_SECRET");
  process.exit(1);
}

const BASE = `https://${WC_STORE_DOMAIN}/wp-json/wc/v3`;
const AUTH = `Basic ${Buffer.from(`${WC_CONSUMER_KEY}:${WC_CONSUMER_SECRET}`).toString("base64")}`;
const PUBLISH = process.argv.includes("--publish");

async function wc(method, path, body, params = {}) {
  const url = new URL(`${BASE}${path}`);
  Object.entries(params).forEach(([k, v]) => url.searchParams.set(k, v));
  const res = await fetch(url, {
    method,
    headers: { "Content-Type": "application/json", Authorization: AUTH },
    body: body ? JSON.stringify(body) : undefined,
  });
  const text = await res.text();
  if (!res.ok) throw new Error(`${method} ${path} → ${res.status}: ${text}`);
  return JSON.parse(text);
}

// ---------------------------------------------------------------------------
// Product data
// ---------------------------------------------------------------------------

const SLUG = "class-2-hi-vis-zipper-lime-safety-vest";
const NAME = "Class 2 Standard Hi-Vis Zipper Lime Safety Vest with 3 Pockets";
const PRICE = "5.99";
const CATEGORY = "Safety Vests";

const SIZES = [
  { size: "M", length: '26"', chest: '40–42"' },
  { size: "L", length: '27"', chest: '44–46"' },
  { size: "XL", length: '27"', chest: '48–50"' },
  { size: "2X", length: '28"', chest: '52–54"' },
  { size: "3X", length: '29"', chest: '56–58"' },
  { size: "4X", length: '29"', chest: '60–62"' },
];

const description = `<ul>
<li>ANSI/ISEA 107-2015 / ANSI/ISEA 107-2020 Type R | Class 2</li>
<li>Breathable polyester mesh.</li>
<li>Zipper front closure.</li>
<li>2 inside pockets, 1 outside pocket.</li>
<li>Machine washable.</li>
</ul>
<h4>Size Chart</h4>
<table>
<thead><tr><th>Size</th><th>Length</th><th>Chest</th></tr></thead>
<tbody>
${SIZES.map((s) => `<tr><td>${s.size}</td><td>${s.length}</td><td>${s.chest}</td></tr>`).join("\n")}
</tbody>
</table>`;

// ---------------------------------------------------------------------------

const existing = await wc("GET", "/products", null, { slug: SLUG, status: "any" });
if (existing.length) {
  console.log(`⚠ "${SLUG}" already exists (ID ${existing[0].id}, ${existing[0].status}). Nothing done.`);
  process.exit(0);
}

let [category] = await wc("GET", "/products/categories", null, { search: CATEGORY });
if (!category || category.name !== CATEGORY) {
  category = await wc("POST", "/products/categories", { name: CATEGORY });
  console.log(`✓ Created category "${CATEGORY}" (ID ${category.id})`);
}

const product = await wc("POST", "/products", {
  name: NAME,
  slug: SLUG,
  type: "variable",
  status: PUBLISH ? "publish" : "draft",
  description,
  catalog_visibility: "visible",
  categories: [{ id: category.id }],
  tags: [{ name: "Apparel" }],
  attributes: [
    { name: "Size", position: 0, visible: true, variation: true, options: SIZES.map((s) => s.size) },
  ],
  default_attributes: [{ name: "Size", option: "M" }],
});
console.log(`✓ Product created — ID ${product.id} (${product.status})`);

const { create } = await wc("POST", `/products/${product.id}/variations/batch`, {
  create: SIZES.map(({ size }) => ({
    sku: `SS-C2VEST-LIME-${size}`,
    regular_price: PRICE,
    stock_status: "instock",
    manage_stock: false,
    attributes: [{ name: "Size", option: size }],
    meta_data: [
      { key: "_tiered_pricing", value: JSON.stringify([{ minQty: 1, maxQty: null, price: PRICE }]) },
    ],
  })),
});
for (const v of create) {
  if (v.error) console.error(`  ✗ Variation failed: ${v.error.message}`);
  else console.log(`  ✓ ${v.sku} (ID ${v.id})`);
}

console.log(`\nEdit in admin: https://${WC_STORE_DOMAIN}/wp-admin/post.php?post=${product.id}&action=edit`);
