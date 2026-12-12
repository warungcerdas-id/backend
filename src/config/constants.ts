export const PRODUCT_CATEGORIES = [
  'Beras & Biji-bijian',
  'Minyak, Gula & Tepung',
  'Telur & Produk Segar',
  'Mie & Makanan Instan',
  'Bumbu Dapur & Penyedap',
  'Minuman Kemasan & Botol',
  'Kopi, Teh & Seduhan',
  'Makanan Ringan & Biskuit',
  'Roti & Kue Kemasan',
  'Sabun, Sampo & Perawatan Diri',
  'Detergen & Kebersihan Rumah',
  'Kebutuhan Bayi & Kesehatan',
  'Rokok & Korek Api',
  'Gas, Galon & Perlengkapan Umum',
] as const;

export type ProductCategory = (typeof PRODUCT_CATEGORIES)[number];

export const PRODUCT_UNITS = [
  'pcs',
  'pak',
  'renteng',
  'dus',
  'bal',
  'karung',
  'botol',
  'kaleng',
  'kg',
  'gram',
  'liter',
  'tabung',
  'galon',
] as const;

export type ProductUnit = (typeof PRODUCT_UNITS)[number];

export const MUTATION_TYPES = [
  'IN',
  'SALE',
  'CORRECTION',
  'SEPARATE',
  'RETURN',
] as const;

export type MutationType = (typeof MUTATION_TYPES)[number];