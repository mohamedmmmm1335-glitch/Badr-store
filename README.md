# LUXE — متجر الأزياء 🛍️

## الملفات

| الملف | الوصف |
|-------|-------|
| `server.js` | كل الـ Backend (API) في ملف واحد |
| `package.json` | مكتبات الـ Backend |
| `index.html` | كل الـ Frontend في ملف واحد |
| `README.md` | هذا الملف |

---

## خطوة 1 — إنشاء مشروع Firebase

1. اذهب لـ https://console.firebase.google.com
2. **New Project** → اسم المشروع
3. **Authentication** → Get started → Email/Password ✅ + Google ✅
4. **Firestore Database** → Create database → Production mode → اختر region

### Firestore Security Rules:
```
rules_version = '2';
service cloud.firestore {
  match /databases/{database}/documents {
    match /{document=**} {
      allow read, write: if false;
    }
  }
}
```
*(الـ API بيتعامل مع Firestore عن طريق Admin SDK — مش محتاج rules للـ client)*

---

## خطوة 2 — إعداد server.js على Railway

### افتح server.js وهتلاقي في الأول:
كل حاجة بتيجي من Environment Variables — مش هتعدل في الكود.

### على Railway:
1. ارفع `server.js` و `package.json` على GitHub repo جديد
2. https://railway.app → New Project → Deploy from GitHub → اختر الـ repo
3. في الـ Settings → **Variables** أضف:

```
PORT=5000
FRONTEND_URL=*

FIREBASE_PROJECT_ID=your-project-id
FIREBASE_PRIVATE_KEY_ID=xxxxxxxxxxxx
FIREBASE_PRIVATE_KEY="-----BEGIN PRIVATE KEY-----\nABC...\n-----END PRIVATE KEY-----\n"
FIREBASE_CLIENT_EMAIL=firebase-adminsdk-xxxxx@your-project.iam.gserviceaccount.com
FIREBASE_CLIENT_ID=123456789
```

### إزاي تجيب بيانات Firebase Admin SDK:
- Firebase Console → ⚙️ Project Settings → **Service accounts**
- اضغط **Generate new private key** → هينزل ملف JSON
- افتح الـ JSON وانسخ القيم منه

### بعد الـ Deploy هتاخد URL مثل:
`https://your-app.up.railway.app`

---

## خطوة 3 — إعداد index.html

افتح `index.html` في أي editor وادور على السطرين دول في الأول:

```javascript
const FIREBASE_CONFIG = {
  apiKey:            "YOUR_API_KEY",        // ← غير ده
  authDomain:        "YOUR_PROJECT.firebaseapp.com",
  projectId:         "YOUR_PROJECT",
  storageBucket:     "YOUR_PROJECT.appspot.com",
  messagingSenderId: "YOUR_SENDER_ID",
  appId:             "YOUR_APP_ID",
};
const API_URL = "https://YOUR_RAILWAY_BACKEND_URL"; // ← غير ده
```

### إزاي تجيب Firebase Client Config:
- Firebase Console → ⚙️ Project Settings → General
- Scroll لـ **Your apps** → Web app (</>) → Register app
- هيديك الـ firebaseConfig — انسخها

---

## خطوة 4 — رفع index.html على GitHub Pages

1. ارفع `index.html` على GitHub repo جديد (ممكن نفس الـ repo أو غيره)
2. Settings → Pages → Source: **Deploy from branch** → `main` → `/root`
3. هتاخد URL مثل: `https://username.github.io/repo-name`

---

## خطوة 5 — تحديث CORS

بعد ما معاك URL الـ Frontend، روح Railway → Variables → غير:
```
FRONTEND_URL=https://username.github.io
```

---

## إضافة Admin

لجعل مستخدم Admin:
1. المستخدم يسجل دخول في الموقع الأول
2. روح Firestore Console → collection `users`
3. افتح document المستخدم → غير `role` من `"customer"` لـ `"admin"`

### Admin يقدر يعمل:
- إضافة منتجات: `POST /api/products` مع Bearer token
- تعديل حالة الطلب: `PATCH /api/orders/:id/status`

---

## API Routes

```
GET    /api/products              ← عرض المنتجات
GET    /api/products/:id          ← منتج واحد
POST   /api/products              ← إضافة منتج (Admin)
PUT    /api/products/:id          ← تعديل منتج (Admin)
DELETE /api/products/:id          ← حذف منتج (Admin)

POST   /api/orders                ← إنشاء طلب (User)
GET    /api/orders/my-orders      ← طلباتي (User)
GET    /api/orders/:id            ← طلب واحد (User/Admin)
GET    /api/orders                ← كل الطلبات (Admin)
PATCH  /api/orders/:id/status     ← تغيير حالة (Admin)

POST   /api/users/register        ← تسجيل (User)
GET    /api/users/me              ← بياناتي (User)
PUT    /api/users/me              ← تعديل (User)
```

---

## صفحات الموقع

| الصفحة | الرابط |
|--------|--------|
| الرئيسية | `#/` |
| المتجر | `#/shop` |
| منتج | `#/product/:id` |
| السلة | `#/cart` |
| إتمام الطلب | `#/checkout` |
| تسجيل الدخول | `#/login` |
| إنشاء حساب | `#/register` |
| الملف الشخصي | `#/profile` |
| طلباتي | `#/orders` |
| تفاصيل طلب | `#/orders/:id` |
