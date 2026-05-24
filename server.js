// ============================================================
//  LUXE CLOTHING STORE — BACKEND (server.js)
//  كل الـ Backend في ملف واحد: Firebase + Auth + Products + Orders + Users
//  Deploy على Railway مباشرة
// ============================================================

require("dotenv").config();
const express = require("express");
const cors = require("cors");
const admin = require("firebase-admin");
const { v4: uuidv4 } = require("uuid");

// ─── Firebase Init ───────────────────────────────────────────
if (admin.apps.length === 0) {
  admin.initializeApp({
    credential: admin.credential.cert({
      type: "service_account",
      project_id: process.env.FIREBASE_PROJECT_ID,
      private_key_id: process.env.FIREBASE_PRIVATE_KEY_ID,
      private_key: process.env.FIREBASE_PRIVATE_KEY?.replace(/\\n/g, "\n"),
      client_email: process.env.FIREBASE_CLIENT_EMAIL,
      client_id: process.env.FIREBASE_CLIENT_ID,
      auth_uri: "https://accounts.google.com/o/oauth2/auth",
      token_uri: "https://oauth2.googleapis.com/token",
    }),
  });
}
const db = admin.firestore();

// ─── App Setup ───────────────────────────────────────────────
const app = express();
app.use(cors({ origin: process.env.FRONTEND_URL || "*", methods: ["GET","POST","PUT","PATCH","DELETE"], allowedHeaders: ["Content-Type","Authorization"] }));
app.use(express.json({ limit: "10mb" }));

// ─── Middleware: Auth ─────────────────────────────────────────
const authenticate = async (req, res, next) => {
  const header = req.headers.authorization;
  if (!header?.startsWith("Bearer ")) return res.status(401).json({ error: "Unauthorized" });
  try {
    req.user = await admin.auth().verifyIdToken(header.split("Bearer ")[1]);
    next();
  } catch { res.status(401).json({ error: "Invalid token" }); }
};

const isAdmin = async (req, res, next) => {
  try {
    const doc = await db.collection("users").doc(req.user.uid).get();
    if (!doc.exists || doc.data().role !== "admin") return res.status(403).json({ error: "Admins only" });
    next();
  } catch { res.status(500).json({ error: "Server error" }); }
};

// ============================================================
//  PRODUCTS ROUTES
// ============================================================

// GET /api/products — عرض المنتجات (فلترة بالفئة والسعر)
app.get("/api/products", async (req, res) => {
  try {
    const { category, minPrice, maxPrice, size, limit = 24, lastDoc } = req.query;
    let q = db.collection("products").where("active", "==", true);
    if (category) q = q.where("category", "==", category);
    if (minPrice)  q = q.where("price", ">=", Number(minPrice));
    if (maxPrice)  q = q.where("price", "<=", Number(maxPrice));
    if (size)      q = q.where("sizes", "array-contains", size);
    q = q.orderBy("createdAt", "desc").limit(Number(limit));
    if (lastDoc) {
      const snap = await db.collection("products").doc(lastDoc).get();
      q = q.startAfter(snap);
    }
    const snapshot = await q.get();
    const products = snapshot.docs.map(d => ({ id: d.id, ...d.data() }));
    res.json({ products, lastDoc: snapshot.docs.at(-1)?.id || null, count: products.length });
  } catch (err) { console.error(err); res.status(500).json({ error: "Failed to fetch products" }); }
});

// GET /api/products/:id — منتج واحد
app.get("/api/products/:id", async (req, res) => {
  try {
    const doc = await db.collection("products").doc(req.params.id).get();
    if (!doc.exists) return res.status(404).json({ error: "Product not found" });
    res.json({ id: doc.id, ...doc.data() });
  } catch { res.status(500).json({ error: "Failed to fetch product" }); }
});

// POST /api/products — إضافة منتج (Admin)
app.post("/api/products", authenticate, isAdmin, async (req, res) => {
  try {
    const { name, description, price, category, sizes, colors, images, stock } = req.body;
    if (!name || !price || !category) return res.status(400).json({ error: "name, price, category required" });
    const product = {
      name, description: description || "", price: Number(price), category,
      sizes: sizes || [], colors: colors || [], images: images || [],
      stock: stock || 0, active: true,
      createdAt: admin.firestore.FieldValue.serverTimestamp(),
      updatedAt: admin.firestore.FieldValue.serverTimestamp(),
    };
    const ref = await db.collection("products").add(product);
    res.status(201).json({ id: ref.id, ...product });
  } catch { res.status(500).json({ error: "Failed to create product" }); }
});

// PUT /api/products/:id — تعديل منتج (Admin)
app.put("/api/products/:id", authenticate, isAdmin, async (req, res) => {
  try {
    await db.collection("products").doc(req.params.id).update({ ...req.body, updatedAt: admin.firestore.FieldValue.serverTimestamp() });
    res.json({ message: "Product updated" });
  } catch { res.status(500).json({ error: "Failed to update product" }); }
});

// DELETE /api/products/:id — حذف منتج (Admin) — soft delete
app.delete("/api/products/:id", authenticate, isAdmin, async (req, res) => {
  try {
    await db.collection("products").doc(req.params.id).update({ active: false });
    res.json({ message: "Product deactivated" });
  } catch { res.status(500).json({ error: "Failed to delete product" }); }
});

// ============================================================
//  ORDERS ROUTES
// ============================================================

// POST /api/orders — إنشاء طلب جديد
app.post("/api/orders", authenticate, async (req, res) => {
  try {
    const { items, shippingAddress, paymentMethod, notes } = req.body;
    if (!items?.length)    return res.status(400).json({ error: "Order must have items" });
    if (!shippingAddress)  return res.status(400).json({ error: "Shipping address required" });

    let total = 0;
    const validatedItems = [];
    for (const item of items) {
      const pDoc = await db.collection("products").doc(item.productId).get();
      if (!pDoc.exists) return res.status(404).json({ error: `Product ${item.productId} not found` });
      const p = pDoc.data();
      if (!p.active) return res.status(400).json({ error: `${p.name} unavailable` });
      const subtotal = p.price * item.quantity;
      total += subtotal;
      validatedItems.push({ productId: item.productId, name: p.name, price: p.price, quantity: item.quantity, size: item.size || null, color: item.color || null, image: p.images?.[0] || null, subtotal });
    }

    const order = {
      orderNumber: `ORD-${uuidv4().slice(0, 8).toUpperCase()}`,
      userId: req.user.uid, userEmail: req.user.email,
      items: validatedItems, total,
      shippingAddress: { fullName: shippingAddress.fullName, phone: shippingAddress.phone, street: shippingAddress.street, city: shippingAddress.city, governorate: shippingAddress.governorate, postalCode: shippingAddress.postalCode || "" },
      paymentMethod: paymentMethod || "cash_on_delivery",
      status: "pending", notes: notes || "",
      createdAt: admin.firestore.FieldValue.serverTimestamp(),
      updatedAt: admin.firestore.FieldValue.serverTimestamp(),
    };
    const ref = await db.collection("orders").add(order);
    res.status(201).json({ id: ref.id, ...order });
  } catch (err) { console.error(err); res.status(500).json({ error: "Failed to create order" }); }
});

// GET /api/orders/my-orders — طلبات المستخدم الحالي
app.get("/api/orders/my-orders", authenticate, async (req, res) => {
  try {
    const snap = await db.collection("orders").where("userId", "==", req.user.uid).orderBy("createdAt", "desc").get();
    res.json(snap.docs.map(d => ({ id: d.id, ...d.data() })));
  } catch { res.status(500).json({ error: "Failed to fetch orders" }); }
});

// GET /api/orders — كل الطلبات (Admin)
app.get("/api/orders", authenticate, isAdmin, async (req, res) => {
  try {
    const { status, limit = 50 } = req.query;
    let q = db.collection("orders").orderBy("createdAt", "desc").limit(Number(limit));
    if (status) q = db.collection("orders").where("status", "==", status).orderBy("createdAt", "desc");
    const snap = await q.get();
    res.json(snap.docs.map(d => ({ id: d.id, ...d.data() })));
  } catch { res.status(500).json({ error: "Failed to fetch orders" }); }
});

// GET /api/orders/:id — طلب واحد (صاحب الطلب أو Admin)
app.get("/api/orders/:id", authenticate, async (req, res) => {
  try {
    const doc = await db.collection("orders").doc(req.params.id).get();
    if (!doc.exists) return res.status(404).json({ error: "Order not found" });
    const order = { id: doc.id, ...doc.data() };
    const uDoc = await db.collection("users").doc(req.user.uid).get();
    const adminUser = uDoc.exists && uDoc.data().role === "admin";
    if (order.userId !== req.user.uid && !adminUser) return res.status(403).json({ error: "Forbidden" });
    res.json(order);
  } catch { res.status(500).json({ error: "Failed to fetch order" }); }
});

// PATCH /api/orders/:id/status — تغيير حالة الطلب (Admin)
app.patch("/api/orders/:id/status", authenticate, isAdmin, async (req, res) => {
  try {
    const valid = ["pending","confirmed","processing","shipped","delivered","cancelled"];
    if (!valid.includes(req.body.status)) return res.status(400).json({ error: "Invalid status" });
    await db.collection("orders").doc(req.params.id).update({ status: req.body.status, updatedAt: admin.firestore.FieldValue.serverTimestamp() });
    res.json({ message: "Status updated" });
  } catch { res.status(500).json({ error: "Failed to update status" }); }
});

// ============================================================
//  USERS ROUTES
// ============================================================

// POST /api/users/register — تسجيل مستخدم جديد بعد Firebase Auth
app.post("/api/users/register", authenticate, async (req, res) => {
  try {
    const { displayName, phone } = req.body;
    const ref = db.collection("users").doc(req.user.uid);
    const existing = await ref.get();
    if (existing.exists) return res.json({ message: "Already registered", user: existing.data() });
    const userData = { uid: req.user.uid, email: req.user.email, displayName: displayName || req.user.name || "", phone: phone || "", role: "customer", addresses: [], createdAt: admin.firestore.FieldValue.serverTimestamp(), updatedAt: admin.firestore.FieldValue.serverTimestamp() };
    await ref.set(userData);
    res.status(201).json({ message: "User created", user: userData });
  } catch (err) { console.error(err); res.status(500).json({ error: "Failed to register" }); }
});

// GET /api/users/me — بيانات المستخدم الحالي
app.get("/api/users/me", authenticate, async (req, res) => {
  try {
    const doc = await db.collection("users").doc(req.user.uid).get();
    if (!doc.exists) return res.status(404).json({ error: "User not found" });
    res.json({ id: doc.id, ...doc.data() });
  } catch { res.status(500).json({ error: "Failed to fetch user" }); }
});

// PUT /api/users/me — تعديل بيانات المستخدم
app.put("/api/users/me", authenticate, async (req, res) => {
  try {
    const { displayName, phone, addresses } = req.body;
    const updates = { updatedAt: admin.firestore.FieldValue.serverTimestamp() };
    if (displayName) updates.displayName = displayName;
    if (phone)       updates.phone = phone;
    if (addresses)   updates.addresses = addresses;
    await db.collection("users").doc(req.user.uid).update(updates);
    res.json({ message: "Profile updated" });
  } catch { res.status(500).json({ error: "Failed to update profile" }); }
});

// ─── Health Check ─────────────────────────────────────────────
app.get("/", (_, res) => res.json({ status: "ok", message: "LUXE API running 🛍️" }));
app.use((_, res) => res.status(404).json({ error: "Not found" }));
app.use((err, _, res) => { console.error(err); res.status(500).json({ error: "Server error" }); });

const PORT = process.env.PORT || 5000;
app.listen(PORT, () => console.log(`🚀 LUXE API on port ${PORT}`));
