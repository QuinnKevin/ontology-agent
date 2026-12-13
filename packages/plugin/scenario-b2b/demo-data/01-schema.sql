-- 外贸 B2B 演示数据库 建表脚本（FR-007 模拟数据集）
-- 口径：10 张业务表 + 7 张字典表，主外键关系见 research/外贸B2B演示素材调研报告.md 第 2 节。
-- 数据均为模拟值；阈值（5%/10%/10 万美元等）为演示建议值。
PRAGMA foreign_keys = ON;

CREATE TABLE dim_country (country_code TEXT PRIMARY KEY, name_cn TEXT NOT NULL, name_en TEXT NOT NULL);
CREATE TABLE dim_currency (currency_code TEXT PRIMARY KEY, name_cn TEXT NOT NULL);
CREATE TABLE dim_payment_term (term_code TEXT PRIMARY KEY, name TEXT NOT NULL, description TEXT);
CREATE TABLE dim_incoterm (incoterm_code TEXT PRIMARY KEY, name TEXT NOT NULL, meaning TEXT);
CREATE TABLE dim_customer_level (level_code TEXT PRIMARY KEY, name TEXT NOT NULL, criteria TEXT, allowed_payment_terms TEXT);
CREATE TABLE dim_order_status (status_code TEXT PRIMARY KEY, name TEXT NOT NULL, meaning TEXT);
CREATE TABLE dim_product_category (category_code TEXT PRIMARY KEY, name TEXT NOT NULL);

CREATE TABLE customer (
  customer_id TEXT PRIMARY KEY,
  customer_name TEXT NOT NULL,
  country_code TEXT REFERENCES dim_country(country_code),
  customer_level TEXT REFERENCES dim_customer_level(level_code),
  default_currency TEXT REFERENCES dim_currency(currency_code),
  credit_limit_usd TEXT NOT NULL,
  preferred_payment_term TEXT REFERENCES dim_payment_term(term_code),
  source_channel TEXT,
  owner TEXT,
  created_at TEXT
);
CREATE TABLE product (
  product_id TEXT PRIMARY KEY,
  product_name TEXT NOT NULL,
  category_code TEXT REFERENCES dim_product_category(category_code),
  unit TEXT,
  unit_price_usd TEXT NOT NULL,
  moq INTEGER,
  hs_code TEXT
);
CREATE TABLE inquiry (
  inquiry_id TEXT PRIMARY KEY,
  customer_id TEXT REFERENCES customer(customer_id),
  product_id TEXT REFERENCES product(product_id),
  quantity INTEGER,
  target_price_usd TEXT,
  source_channel TEXT,
  received_date TEXT,
  status TEXT,
  owner TEXT
);
CREATE TABLE quotation (
  quotation_id TEXT PRIMARY KEY,
  quote_no TEXT NOT NULL,
  inquiry_id TEXT REFERENCES inquiry(inquiry_id),
  customer_id TEXT REFERENCES customer(customer_id),
  incoterm_code TEXT REFERENCES dim_incoterm(incoterm_code),
  payment_term TEXT REFERENCES dim_payment_term(term_code),
  validity_days INTEGER,
  issue_date TEXT,
  valid_until TEXT,
  total_amount_usd TEXT NOT NULL,
  discount_rate TEXT,
  status TEXT,
  approved_by TEXT
);
CREATE TABLE quotation_item (
  item_id TEXT PRIMARY KEY,
  quotation_id TEXT REFERENCES quotation(quotation_id),
  product_id TEXT REFERENCES product(product_id),
  quantity INTEGER,
  unit_price_usd TEXT,
  line_amount_usd TEXT
);
CREATE TABLE sales_order (
  order_id TEXT PRIMARY KEY,
  order_no TEXT NOT NULL,
  quotation_id TEXT REFERENCES quotation(quotation_id),
  customer_id TEXT REFERENCES customer(customer_id),
  order_date TEXT,
  incoterm_code TEXT REFERENCES dim_incoterm(incoterm_code),
  payment_term TEXT REFERENCES dim_payment_term(term_code),
  total_amount_usd TEXT NOT NULL,
  deposit_ratio TEXT,
  deposit_amount_usd TEXT,
  balance_amount_usd TEXT,
  status TEXT REFERENCES dim_order_status(status_code),
  delivery_date TEXT,
  port_of_loading TEXT,
  port_of_destination TEXT,
  credit_days INTEGER,
  owner TEXT
);
CREATE TABLE order_item (
  item_id TEXT PRIMARY KEY,
  order_id TEXT REFERENCES sales_order(order_id),
  product_id TEXT REFERENCES product(product_id),
  quantity INTEGER,
  unit_price_usd TEXT,
  line_amount_usd TEXT
);
CREATE TABLE shipment (
  shipment_id TEXT PRIMARY KEY,
  shipment_no TEXT,
  order_id TEXT REFERENCES sales_order(order_id),
  bl_no TEXT,
  port_of_loading TEXT,
  port_of_destination TEXT,
  vessel TEXT,
  etd TEXT,
  eta TEXT,
  gross_weight_kg REAL,
  volume_cbm REAL,
  container_info TEXT,
  status TEXT,
  customs_decl_no TEXT
);
CREATE TABLE payment (
  payment_id TEXT PRIMARY KEY,
  payment_no TEXT,
  order_id TEXT REFERENCES sales_order(order_id),
  payment_type TEXT,
  amount_usd TEXT NOT NULL,
  payment_method TEXT,
  bank_ref_no TEXT,
  client_slip_date TEXT,
  bank_credit_date TEXT,
  verified INTEGER NOT NULL,
  note TEXT
);
CREATE TABLE reconciliation (
  recon_id TEXT PRIMARY KEY,
  statement_no TEXT,
  order_id TEXT REFERENCES sales_order(order_id),
  period TEXT,
  invoice_amount_usd TEXT,
  received_amount_usd TEXT,
  balance_usd TEXT,
  status TEXT,
  reconciled_date TEXT
);