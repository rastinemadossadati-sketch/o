const express = require('express');
const multer = require('multer');
const crypto = require('crypto');
const fs = require('fs');
const path = require('path');

const PORT = process.env.PORT || 3000;
const SECRET = process.env.SECRET || 'CHANGE-ME-SECRET';
const ADMIN_USER = process.env.ADMIN_USER || 'admin';
const ADMIN_PASS = process.env.ADMIN_PASS || '1590';
const SECURE = process.env.COOKIE_SECURE === '1'; // وقتی HTTPS دارید 1 بگذارید
const DATA = process.env.DATA_DIR || path.join(__dirname, 'data');
const UP = path.join(DATA, 'uploads');
const DBF = path.join(DATA, 'db.json');
fs.mkdirSync(UP, { recursive: true });

let db = fs.existsSync(DBF) ? JSON.parse(fs.readFileSync(DBF, 'utf8')) : { users: [] };
const save = () => { fs.writeFileSync(DBF + '.tmp', JSON.stringify(db)); fs.renameSync(DBF + '.tmp', DBF); };

// ---------- ابزارها ----------
const fa2en = s => String(s || '').replace(/[۰-۹]/g, d => '۰۱۲۳۴۵۶۷۸۹'.indexOf(d)).replace(/[٠-٩]/g, d => '٠١٢٣٤٥٦٧٨٩'.indexOf(d)).trim();
const validNid = c => {
  if (!/^\d{10}$/.test(c) || /^(\d)\1{9}$/.test(c)) return false;
  let s = 0; for (let i = 0; i < 9; i++) s += +c[i] * (10 - i);
  const r = s % 11; return r < 2 ? +c[9] === r : +c[9] === 11 - r;
};
const validMobile = m => /^09\d{9}$/.test(m);
const sign = o => { const p = Buffer.from(JSON.stringify(o)).toString('base64url'); return p + '.' + crypto.createHmac('sha256', SECRET).update(p).digest('base64url'); };
const verify = t => {
  if (!t) return null; const [p, s] = t.split('.'); if (!p || !s) return null;
  const e = crypto.createHmac('sha256', SECRET).update(p).digest('base64url');
  if (s.length !== e.length || !crypto.timingSafeEqual(Buffer.from(s), Buffer.from(e))) return null;
  const o = JSON.parse(Buffer.from(p, 'base64url').toString()); return o.exp > Date.now() ? o : null;
};
const cookie = req => Object.fromEntries((req.headers.cookie || '').split(';').map(c => c.trim().split('=')).filter(x => x[0]).map(([k, ...v]) => [k, v.join('=')]));
const setSession = (res, o) => res.setHeader('Set-Cookie', `s=${sign({ ...o, exp: Date.now() + 7 * 864e5 })}; HttpOnly; SameSite=Strict; Path=/; Max-Age=604800${SECURE ? '; Secure' : ''}`);
const auth = (req, _res, next) => { req.sess = verify(cookie(req).s); next(); };
const needAdmin = (req, res, next) => req.sess?.role === 'admin' ? next() : res.status(401).json({ error: 'دسترسی مدیر لازم است' });
const hits = new Map();
const limit = (req, res, next) => {
  const k = req.ip + req.path, now = Date.now(), a = (hits.get(k) || []).filter(t => now - t < 6e5);
  if (a.length >= 20) return res.status(429).json({ error: 'تعداد تلاش بیش از حد است. چند دقیقه بعد دوباره امتحان کنید.' });
  a.push(now); hits.set(k, a); next();
};
const rm = (...fs_) => fs_.filter(Boolean).forEach(f => fs.unlink(path.join(UP, f), () => {}));

const upload = multer({
  storage: multer.diskStorage({
    destination: UP,
    filename: (_r, f, cb) => cb(null, crypto.randomBytes(16).toString('hex') + path.extname(f.originalname).toLowerCase().replace(/[^.a-z0-9]/g, '')),
  }),
  limits: { fileSize: 60 * 1024 * 1024, files: 2 },
  fileFilter: (_r, f, cb) => cb(null, (f.fieldname === 'photo' && f.mimetype.startsWith('image/')) || (f.fieldname === 'video' && f.mimetype.startsWith('video/'))),
});

const app = express();
app.set('trust proxy', 1);
app.use(express.json());
app.use(auth);
app.use(express.static(path.join(__dirname, 'public')));

// ---------- کاربر ----------
app.post('/api/register', limit, upload.fields([{ name: 'photo', maxCount: 1 }, { name: 'video', maxCount: 1 }]), (req, res) => {
  const photo = req.files?.photo?.[0]?.filename, video = req.files?.video?.[0]?.filename;
  const fail = (code, error) => { rm(photo, video); res.status(code).json({ error }); };
  const nid = fa2en(req.body.nationalId), mobile = fa2en(req.body.mobile), name = String(req.body.fullName || '').trim().slice(0, 80);
  if (name.length < 3) return fail(400, 'نام و نام خانوادگی را وارد کنید.');
  if (!validNid(nid)) return fail(400, 'کد ملی معتبر نیست.');
  if (!validMobile(mobile)) return fail(400, 'شماره موبایل باید مثل 09123456789 باشد.');
  if (!photo) return fail(400, 'عکس فرد الزامی است (فقط فایل تصویر).');
  if (!video) return fail(400, 'فیلم فرد الزامی است (فقط فایل ویدیو).');
  if (db.users.some(u => u.nationalId === nid || u.mobile === mobile)) return fail(409, 'با این کد ملی یا شماره موبایل قبلا ثبت‌نام شده است.');
  const user = { id: crypto.randomUUID(), fullName: name, nationalId: nid, mobile, photo, video, status: 'pending', reason: '', createdAt: new Date().toISOString() };
  db.users.push(user); save();
  res.json({ ok: true });
});

app.post('/api/login', limit, (req, res) => {
  const nid = fa2en(req.body.nationalId), mobile = fa2en(req.body.mobile);
  const u = db.users.find(x => x.nationalId === nid && x.mobile === mobile);
  if (!u) return res.status(401).json({ error: 'کد ملی یا شماره موبایل اشتباه است.' });
  setSession(res, { role: 'user', id: u.id });
  res.json({ ok: true });
});

const pub = u => ({ id: u.id, fullName: u.fullName, nationalId: u.nationalId, mobile: u.mobile, photo: u.photo, video: u.video, status: u.status, reason: u.reason, createdAt: u.createdAt });
app.get('/api/me', (req, res) => {
  if (req.sess?.role === 'admin') return res.json({ role: 'admin' });
  const u = req.sess?.role === 'user' && db.users.find(x => x.id === req.sess.id);
  u ? res.json({ role: 'user', user: pub(u) }) : res.json({ role: null });
});
app.post('/api/logout', (_req, res) => { res.setHeader('Set-Cookie', 's=; Max-Age=0; Path=/'); res.json({ ok: true }); });

// ---------- مدیر ----------
app.post('/api/admin/login', limit, (req, res) => {
  const ok = (a, b) => { const x = crypto.createHash('sha256').update(String(a)).digest(), y = crypto.createHash('sha256').update(String(b)).digest(); return crypto.timingSafeEqual(x, y); };
  if (!ok(req.body.username, ADMIN_USER) || !ok(req.body.password, ADMIN_PASS)) return res.status(401).json({ error: 'نام کاربری یا رمز عبور اشتباه است.' });
  setSession(res, { role: 'admin' }); res.json({ ok: true });
});
app.get('/api/admin/users', needAdmin, (_req, res) => res.json(db.users.map(pub).reverse()));
app.post('/api/admin/users/:id/status', needAdmin, (req, res) => {
  const u = db.users.find(x => x.id === req.params.id);
  if (!u) return res.status(404).json({ error: 'کاربر پیدا نشد.' });
  if (!['approved', 'rejected', 'pending'].includes(req.body.status)) return res.status(400).json({ error: 'وضعیت نامعتبر است.' });
  u.status = req.body.status; u.reason = u.status === 'rejected' ? String(req.body.reason || '').slice(0, 200) : '';
  save(); res.json({ ok: true });
});
app.delete('/api/admin/users/:id', needAdmin, (req, res) => {
  const i = db.users.findIndex(x => x.id === req.params.id);
  if (i < 0) return res.status(404).json({ error: 'کاربر پیدا نشد.' });
  const [u] = db.users.splice(i, 1); rm(u.photo, u.video); save(); res.json({ ok: true });
});

// ---------- فایل‌ها (فقط مدیر یا صاحب فایل) ----------
app.get('/files/:name', (req, res) => {
  const name = path.basename(req.params.name);
  const u = db.users.find(x => x.photo === name || x.video === name);
  const allowed = req.sess?.role === 'admin' || (u && req.sess?.role === 'user' && req.sess.id === u.id);
  if (!u || !allowed) return res.status(403).end();
  res.sendFile(name, { root: UP });
});

app.use((err, _req, res, _next) => res.status(400).json({ error: err.code === 'LIMIT_FILE_SIZE' ? 'حجم فایل بیش از ۶۰ مگابایت است.' : 'خطا در ارسال فایل.' }));
app.listen(PORT, () => console.log('Running on port ' + PORT));
