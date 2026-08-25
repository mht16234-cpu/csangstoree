const http = require("http");
const fs = require("fs");
const path = require("path");
const crypto = require("crypto");
const url = require("url");

const ROOT = __dirname;
const PUBLIC = path.join(ROOT, "public");
const DATA_DIR = process.env.DATA_DIR ? path.resolve(process.env.DATA_DIR) : ROOT;
const DB_FILE = process.env.DB_FILE ? path.resolve(process.env.DB_FILE) : path.join(DATA_DIR, "db.json");
const PORT = Number(process.env.PORT || 3000);
const HOST = process.env.HOST || "0.0.0.0";

if (!fs.existsSync(DATA_DIR)) fs.mkdirSync(DATA_DIR, { recursive: true });
if (!fs.existsSync(DB_FILE)) {
  const seed = path.join(ROOT, "db.json");
  if (DB_FILE !== seed && fs.existsSync(seed)) fs.copyFileSync(seed, DB_FILE);
}

const sessions = new Map();
const captchaStore = new Map();
const csrfStore = new Map();
const rateStore = new Map();
const globalRateStore = new Map();
const qrIntentStore = new Map();

const RATE_LIMITS = {
  '/api/login': [10, 5 * 60 * 1000],
  '/api/register': [8, 10 * 60 * 1000],
  '/api/orders': [30, 60 * 1000],
  '/api/topup': [20, 10 * 60 * 1000],
  '/api/admin/': [120, 60 * 1000]
};

function rateLimited(req, route) {
  const ip = clientIp(req);
  let rule = RATE_LIMITS[route];
  if (!rule && route.startsWith('/api/admin/')) rule = RATE_LIMITS['/api/admin/'];
  if (!rule) return false;
  const key = `${route}:${ip}`;
  const now = Date.now();
  const entry = rateStore.get(key) || {count:0, start:now};
  if (now - entry.start >= rule[1]) { entry.count = 0; entry.start = now; }
  entry.count += 1;
  rateStore.set(key, entry);
  return entry.count > rule[0];
}
function csrfForSession(sid) {
  if (!sid) return null;
  let token = csrfStore.get(sid);
  if (!token) { token = crypto.randomBytes(32).toString('hex'); csrfStore.set(sid, token); }
  return token;
}
function requireCsrf(req, res) {
  const sid = parseCookies(req).sid;
  const session = sid ? sessions.get(sid) : null;
  if (!session) return true;
  const expected = csrfStore.get(sid);
  const actual = String(req.headers['x-csrf-token'] || '');
  if (!expected || !actual || expected.length !== actual.length || !crypto.timingSafeEqual(Buffer.from(expected), Buffer.from(actual))) {
    json(res, 403, {error:'Yêu cầu bảo mật không hợp lệ. Hãy tải lại trang rồi thử lại.'});
    return false;
  }
  return true;
}
const ORDER_CREDENTIAL_SECRET = process.env.ORDER_CREDENTIAL_KEY || (process.env.NODE_ENV === "production" ? "" : "CSANGSTORE-local-dev-change-this");
if (process.env.NODE_ENV === "production" && !ORDER_CREDENTIAL_SECRET) throw new Error("ORDER_CREDENTIAL_KEY is required in production.");
const ORDER_KEY = crypto.createHash("sha256").update(ORDER_CREDENTIAL_SECRET).digest();
const TURNSTILE_SITE_KEY = String(process.env.CLOUDFLARE_TURNSTILE_SITE_KEY || "").trim();
const TURNSTILE_SECRET_KEY = String(process.env.CLOUDFLARE_TURNSTILE_SECRET_KEY || "").trim();
// Optional Cloudflare origin lock: when configured, Cloudflare must add this
// secret request header before traffic reaches Node. Direct origin requests
// without the header are rejected, which helps keep the origin endpoint private.
const ORIGIN_GATE_SECRET = String(process.env.ORIGIN_GATE_SECRET || "").trim();
const ORIGIN_GATE_HEADER = String(process.env.ORIGIN_GATE_HEADER || "x-origin-gate").trim().toLowerCase();
const TURNSTILE_ENABLED = Boolean(TURNSTILE_SITE_KEY && TURNSTILE_SECRET_KEY);
function encryptSecret(value) {
  if (!value) return "";
  const iv = crypto.randomBytes(12);
  const cipher = crypto.createCipheriv("aes-256-gcm", ORDER_KEY, iv);
  const encrypted = Buffer.concat([cipher.update(String(value), "utf8"), cipher.final()]);
  return [iv.toString("base64url"), cipher.getAuthTag().toString("base64url"), encrypted.toString("base64url")].join(".");
}
function decryptSecret(value) {
  if (!value) return "";
  try {
    const [ivRaw, tagRaw, dataRaw] = String(value).split(".");
    const decipher = crypto.createDecipheriv("aes-256-gcm", ORDER_KEY, Buffer.from(ivRaw, "base64url"));
    decipher.setAuthTag(Buffer.from(tagRaw, "base64url"));
    return Buffer.concat([decipher.update(Buffer.from(dataRaw, "base64url")), decipher.final()]).toString("utf8");
  } catch { return ""; }
}

async function verifyTurnstile(token, remoteip) {
  if (!TURNSTILE_ENABLED) return {ok:false, skipped:true};
  const body = new URLSearchParams({secret:TURNSTILE_SECRET_KEY,response:String(token||"")});
  if (remoteip && remoteip !== "unknown") body.set("remoteip", remoteip);
  try {
    const r = await fetch("https://challenges.cloudflare.com/turnstile/v0/siteverify", {
      method:"POST", headers:{"Content-Type":"application/x-www-form-urlencoded"}, body
    });
    const d = await r.json();
    return {ok:Boolean(d.success), errors:Array.isArray(d["error-codes"])?d["error-codes"]:[]};
  } catch {
    return {ok:false, errors:["turnstile-network-error"]};
  }
}
function isGameService(service) { return service?.category === "PC Game"; }
function needsLoginCredentials(service) { return isGameService(service); }
function isRegmouse(service) { return service?.category === "Regedit" || /regmouse/i.test(service?.name || ""); }
function regFileForService(service) {
  const v2 = /v2/i.test(service?.name || "");
  const title = service?.name || "CSANGSTORE Regmouse";
  const values = v2
    ? { sensitivity: "10", speed: "0", threshold1: "0", threshold2: "0" }
    : { sensitivity: "10", speed: "1", threshold1: "6", threshold2: "10" };
  return `Windows Registry Editor Version 5.00

; CSANGSTORE - ${title}
; Regmouse preset for current Windows user.

[HKEY_CURRENT_USER\Control Panel\Mouse]
"MouseSensitivity"="${values.sensitivity}"
"MouseSpeed"="${values.speed}"
"MouseThreshold1"="${values.threshold1}"
"MouseThreshold2"="${values.threshold2}"
`;
}

function readDB() { return JSON.parse(fs.readFileSync(DB_FILE, "utf8")); }
function writeDB(db) {
  db.topupRequests = Array.isArray(db.topupRequests) ? db.topupRequests : [];
  const tmp = DB_FILE + ".tmp";
  fs.writeFileSync(tmp, JSON.stringify(db, null, 2), "utf8");
  fs.renameSync(tmp, DB_FILE);
}

function json(res, status, data) {
  const body = JSON.stringify(data);
  res.writeHead(status, {"Content-Type":"application/json; charset=utf-8","Cache-Control":"no-store","Content-Length":Buffer.byteLength(body)});
  res.end(body);
}
function parseCookies(req) {
  const out = {};
  for (const part of (req.headers.cookie || "").split(";")) {
    const i = part.indexOf("=");
    if (i > -1) out[part.slice(0,i).trim()] = decodeURIComponent(part.slice(i+1).trim());
  }
  return out;
}
function sessionUser(req) {
  const sid = parseCookies(req).sid;
  return sid ? sessions.get(sid) : null;
}
function newSession(user) {
  const sid = crypto.randomBytes(32).toString("hex");
  sessions.set(sid, user);
  csrfForSession(sid);
  return sid;
}
function safeUser(u) {
  return {username:u?.username || "", role:u?.role || "user", phone:u?.phone || "", email:u?.email || "", balance:Number(u?.balance || 0)};
}
function safeOrder(o) {
  if (!o) return null;
  const {gameAccount, gamePassword, credentialAccount, credentialPassword, ...publicOrder} = o;
  const hasCredentials = !!(gameAccount || gamePassword || credentialAccount || credentialPassword || o.socialIdentifier);
  return {...publicOrder, hasCredentials, hasGameCredentials:hasCredentials};
}
function currentAccount(req, db) {
  const s = sessionUser(req);
  if (!s) return null;
  if (s.role === "admin") return {...s, balance:null};
  const u = db.users.find(x => x.username === s.username);
  return u ? {...u, role:"user"} : null;
}
function parseVnd(value) {
  const m = String(value ?? "").replace(/,/g, ".").match(/\d+(?:\.\d+)?/);
  return m ? Number(m[0].replace(/\./g, "")) : 0;
}
function packageOptionsFor(service) {
  if (!service) return [];
  if (Array.isArray(service.packages) && service.packages.length) {
    return service.packages.map(p => [String(p.name || "Gói dịch vụ"), Number(p.price || 0)]);
  }
  if (service.category === "PC Game" || service.id === "ff-panel") {
    return [
      ["KEY 1 NGÀY", 20000], ["KEY 3 NGÀY", 60000], ["KEY 1 TUẦN", 150000],
      ["KEY 14 NGÀY", 199000], ["KEY 1 THÁNG", 350000], ["KEY VĨNH VIỄN", 1200000]
    ];
  }
  const raw = String(service.price || "").replace(/,/g, ".");
  const nums = (raw.match(/\d+(?:\.\d+)?/g) || []).map(Number).filter(Number.isFinite);
  if (!nums.length) return [];
  const min = nums[0];
  const max = nums.length > 1 ? nums[1] : min;
  if (min === max) return [["GÓI CƠ BẢN", min], ["GÓI TIÊU CHUẨN", min], ["GÓI NÂNG CAO", min]];
  const mid = Math.round(((min + max) / 2) * 10) / 10;
  return [["GÓI CƠ BẢN", min], ["GÓI TIÊU CHUẨN", mid], ["GÓI NÂNG CAO", max]];
}
function hashPassword(password, saltHex) {
  const salt = saltHex ? Buffer.from(saltHex, "hex") : crypto.randomBytes(16);
  const hash = crypto.scryptSync(password, salt, 64);
  return {salt:salt.toString("hex"), hash:hash.toString("hex")};
}
function verifyPassword(password, record) {
  const actual = crypto.scryptSync(password, Buffer.from(record.salt, "hex"), 64);
  const expected = Buffer.from(record.hash, "hex");
  return actual.length === expected.length && crypto.timingSafeEqual(actual, expected);
}
function body(req) {
  return new Promise((resolve,reject)=>{
    let data = ""; let tooLarge = false;
    req.on("data", c => { data += c; if (data.length > 4_000_000) tooLarge = true; });
    req.on("end", ()=>{
      if (tooLarge) return reject(Object.assign(new Error("Payload quá lớn."), {statusCode:413}));
      try { resolve(data ? JSON.parse(data) : {}); } catch(e){ reject(e); }
    });
    req.on("error", reject);
  });
}
function requireAdmin(req,res) {
  const u = sessionUser(req);
  if (!u || u.role !== "admin") { json(res,403,{error:"Bạn cần đăng nhập admin."}); return null; }
  return u;
}
function clientIp(req) {
  const cf = String(req.headers["cf-connecting-ip"] || "").trim();
  if (cf) return cf;
  if (process.env.TRUST_PROXY === "1") {
    const forwarded = String(req.headers["x-forwarded-for"] || "").split(",")[0].trim();
    if (forwarded) return forwarded;
  }
  return req.socket.remoteAddress || "unknown";
}
function globalRateLimited(req) {
  const ip = clientIp(req), now = Date.now(), windowMs = 60 * 1000, limit = 300;
  const entry = globalRateStore.get(ip) || {count:0,start:now};
  if (now-entry.start >= windowMs) { entry.count=0; entry.start=now; }
  entry.count += 1; globalRateStore.set(ip,entry);
  if (globalRateStore.size > 5000) {
    for (const [k,v] of globalRateStore) if (now-v.start >= windowMs) globalRateStore.delete(k);
  }
  return entry.count > limit;
}
function recordVisit(req, db) {
  if (!Array.isArray(db.visits)) db.visits = [];
  const account = sessionUser(req);
  db.visits.unshift({
    id: crypto.randomUUID(),
    at: new Date().toISOString(),
    username: account?.username || "",
    role: account?.role || "guest",
    ip: clientIp(req),
    path: String(req.headers["x-page"] || "/"),
    userAgent: String(req.headers["user-agent"] || "").slice(0, 240)
  });
  if (db.visits.length > 5000) db.visits.length = 5000;
  writeDB(db);
}
function publicDB(db) {
  const reviews = Array.isArray(db.reviews) ? db.reviews.filter(x=>x.status !== "hidden").slice(0, 1000).map(r=>({
    id:r.id, serviceId:r.serviceId, username:r.username, rating:Number(r.rating||0), text:r.text||"", image:r.image||"", createdAt:r.createdAt||""
  })) : [];
  return {
    settings: db.settings,
    services: db.services.filter(x=>x.status !== "hidden"),
    downloads: db.downloads.filter(x=>x.status !== "hidden"),
    articles: db.articles.filter(x=>x.status !== "hidden"),
    reviews
  };
}
function sendFile(res, filePath) {
  const ext = path.extname(filePath).toLowerCase();
  const types = {".html":"text/html; charset=utf-8",".css":"text/css; charset=utf-8",".js":"application/javascript; charset=utf-8",".json":"application/json; charset=utf-8",".png":"image/png",".jpg":"image/jpeg",".jpeg":"image/jpeg",".svg":"image/svg+xml",".ico":"image/x-icon",".mp3":"audio/mpeg",".mp4":"video/mp4"};
  fs.readFile(filePath,(err,data)=>{
    if(err){ res.writeHead(404); return res.end("Not found"); }
    res.writeHead(200,{"Content-Type":types[ext] || "application/octet-stream"});
    res.end(data);
  });
}

const server = http.createServer(async (req,res)=>{
  res.setHeader("X-Content-Type-Options","nosniff");
  res.setHeader("X-Frame-Options","DENY");
  res.setHeader("Referrer-Policy","strict-origin-when-cross-origin");
  res.setHeader("Permissions-Policy","camera=(), microphone=(), geolocation=()");
  res.setHeader("Cross-Origin-Opener-Policy","same-origin");
  res.setHeader("Cross-Origin-Resource-Policy","same-origin");
  res.setHeader("X-DNS-Prefetch-Control","off");
  // If ORIGIN_GATE_SECRET is set, only requests carrying the matching
  // Cloudflare-added header are allowed to reach the application.
  // /health remains public so managed hosts can perform health checks.
  if (ORIGIN_GATE_SECRET && req.url !== "/health") {
    const supplied = String(req.headers[ORIGIN_GATE_HEADER] || "");
    if (!supplied || supplied.length !== ORIGIN_GATE_SECRET.length ||
        !crypto.timingSafeEqual(Buffer.from(supplied), Buffer.from(ORIGIN_GATE_SECRET))) {
      res.setHeader("Cache-Control","no-store");
      return json(res, 403, {error:"Origin access denied."});
    }
  }
  if (process.env.NODE_ENV === "production" || req.headers["x-forwarded-proto"] === "https") res.setHeader("Strict-Transport-Security","max-age=31536000; includeSubDomains; preload");
  if (req.headers.host) res.setHeader("Content-Security-Policy","default-src 'self'; img-src 'self' data: https://img.vietqr.io https://challenges.cloudflare.com; style-src 'self' 'unsafe-inline'; script-src 'self' 'unsafe-inline' https://challenges.cloudflare.com; connect-src 'self' https://challenges.cloudflare.com; frame-src 'self' https://challenges.cloudflare.com; media-src 'self'; font-src 'self' data:; frame-ancestors 'none'; base-uri 'self'; form-action 'self'");
  if (globalRateLimited(req)) {
    res.setHeader("Retry-After","60");
    return json(res,429,{error:"Lưu lượng quá cao từ địa chỉ của bạn. Vui lòng thử lại sau."});
  }
  const parsed = url.parse(req.url,true);
  const p = parsed.pathname;

  if (p === "/health") return json(res, 200, { ok: true, service: "CSANGSTORE" });

  if (p.startsWith("/api/")) {
    try {
      const rateRoute = p.startsWith("/api/admin/") ? "/api/admin/" : p;
      if (req.method !== "GET" && rateLimited(req, rateRoute)) return json(res, 429, {error:"Bạn thao tác quá nhanh. Vui lòng thử lại sau."});
      let db = readDB();
      if (req.method === "GET" && p === "/api/csrf") {
        const sid=parseCookies(req).sid;
        if(!sid || !sessions.has(sid)) return json(res,401,{error:"Đăng nhập để nhận mã bảo mật."});
        return json(res,200,{token:csrfForSession(sid)});
      }
      if (req.method !== "GET" && !["/api/login","/api/register"].includes(p) && !requireCsrf(req,res)) return;
      if (req.method === "POST" && p === "/api/visit") {
        recordVisit(req, db);
        return json(res, 200, {ok:true});
      }
      if (req.method === "GET" && p === "/api/bootstrap") { const u=currentAccount(req,db); return json(res,200,{...publicDB(db), user:u?safeUser(u):null}); }
      if (req.method === "GET" && p === "/api/me") {
        const u=currentAccount(req,db); return json(res,200,{user:u?safeUser(u):null});
      }
      if (req.method === "GET" && p === "/api/security-config") {
        return json(res,200,{turnstileEnabled:TURNSTILE_ENABLED,turnstileSiteKey:TURNSTILE_ENABLED?TURNSTILE_SITE_KEY:""});
      }
      if (req.method === "GET" && p === "/api/captcha") {
        const a=crypto.randomInt(1,10), b=crypto.randomInt(1,10);
        const id=crypto.randomBytes(16).toString("hex");
        captchaStore.set(id,{answer:String(a+b),expires:Date.now()+5*60*1000});
        for(const [key,value] of captchaStore){if(value.expires<Date.now()) captchaStore.delete(key)}
        return json(res,200,{id,question:`${a} + ${b} = ?`});
      }
      if (req.method === "POST" && p === "/api/register") {
        const b=await body(req);
        if (TURNSTILE_ENABLED) {
          const turnstile=await verifyTurnstile(String(b.turnstileToken||""), clientIp(req));
          if (!turnstile.ok) return json(res,400,{error:"Xác minh Cloudflare chống bot thất bại. Hãy thử lại."});
        } else {
          const captchaId=String(b.captchaId||"");
          const captchaAnswer=String(b.captchaAnswer||"").trim().replace(/[０-９]/g, d => String("０１２３４５６７８９".indexOf(d)));
          const captcha=captchaStore.get(captchaId);
          if(!captcha || captcha.expires<Date.now() || captcha.answer!==captchaAnswer){
            if(captchaId) captchaStore.delete(captchaId);
            return json(res,400,{error:"Kiểm tra chống bot không đúng hoặc đã hết hạn. Hãy tải lại phép tính rồi nhập lại."});
          }
          captchaStore.delete(captchaId);
        }
        const username=String(b.username||"").trim().toLowerCase();
        if(!/^[a-z0-9_.-]{3,30}$/.test(username)) return json(res,400,{error:"Tên đăng nhập 3-30 ký tự, chỉ dùng a-z, 0-9, _, ., -."});
        if(String(b.password||"").length < 6) return json(res,400,{error:"Mật khẩu tối thiểu 6 ký tự."});
        if(db.users.some(x=>x.username===username)||db.admins.some(x=>x.username===username)) return json(res,409,{error:"Tên đăng nhập đã tồn tại."});
        const u={username, phone:String(b.phone||""), email:String(b.email||""), balance:0, password:hashPassword(String(b.password)), createdAt:new Date().toISOString()};
        db.users.push(u); writeDB(db);
        const sid=newSession({username,role:"user",phone:u.phone,email:u.email});
        res.setHeader("Set-Cookie",`sid=${sid}; HttpOnly; SameSite=Lax; Path=/; Max-Age=604800${(process.env.NODE_ENV === "production" || req.headers["x-forwarded-proto"] === "https") ? "; Secure" : ""}`);
        return json(res,201,{user:safeUser(u)});
      }
      if (req.method === "POST" && p === "/api/login") {
        const b=await body(req), username=String(b.username||"").trim().toLowerCase(), password=String(b.password||"");
        const admin=db.admins.find(x=>x.username===username), user=db.users.find(x=>x.username===username);
        if(admin && verifyPassword(password,admin.password)) {
          const sid=newSession({username,role:"admin"}); res.setHeader("Set-Cookie",`sid=${sid}; HttpOnly; SameSite=Lax; Path=/; Max-Age=604800${(process.env.NODE_ENV === "production" || req.headers["x-forwarded-proto"] === "https") ? "; Secure" : ""}`);
          return json(res,200,{user:{username,role:"admin"}});
        }
        if(user && verifyPassword(password,user.password)) {
          if (user.balance == null) user.balance = 0;
          const sid=newSession({username,role:"user",phone:user.phone,email:user.email}); res.setHeader("Set-Cookie",`sid=${sid}; HttpOnly; SameSite=Lax; Path=/; Max-Age=604800${(process.env.NODE_ENV === "production" || req.headers["x-forwarded-proto"] === "https") ? "; Secure" : ""}`);
          return json(res,200,{user:safeUser(user)});
        }
        return json(res,401,{error:"Sai tên đăng nhập hoặc mật khẩu."});
      }
      if (req.method === "POST" && p === "/api/change-password") {
        const s=sessionUser(req); if(!s || s.role!=='user') return json(res,401,{error:"Đăng nhập tài khoản khách để đổi mật khẩu."});
        const b=await body(req); const oldPassword=String(b.oldPassword||""), newPassword=String(b.newPassword||"");
        if(newPassword.length<6) return json(res,400,{error:"Mật khẩu mới phải có ít nhất 6 ký tự."});
        const u=db.users.find(x=>x.username===s.username); if(!u) return json(res,404,{error:"Không tìm thấy tài khoản."});
        if(!verifyPassword(oldPassword,u.password)) return json(res,400,{error:"Mật khẩu hiện tại không đúng."});
        u.password=hashPassword(newPassword); writeDB(db);
        return json(res,200,{ok:true,message:"Đổi mật khẩu thành công."});
      }
      if (req.method === "POST" && p === "/api/profile") {
        const s=sessionUser(req); if(!s || s.role!=="user") return json(res,401,{error:"Đăng nhập tài khoản khách để cập nhật thông tin."});
        const b=await body(req);
        const u=db.users.find(x=>x.username===s.username); if(!u) return json(res,404,{error:"Không tìm thấy tài khoản."});
        const phone=String(b.phone||"").trim();
        const email=String(b.email||"").trim();
        if(phone.length>30) return json(res,400,{error:"Số điện thoại quá dài."});
        if(email.length>120) return json(res,400,{error:"Email quá dài."});
        u.phone=phone; u.email=email; writeDB(db);
        return json(res,200,{ok:true,user:safeUser(u)});
      }
      if (req.method === "POST" && p === "/api/profile") {
        const s=sessionUser(req); if(!s || s.role!=="user") return json(res,401,{error:"Đăng nhập tài khoản khách để cập nhật thông tin."});
        const b=await body(req); const u=db.users.find(x=>x.username===s.username); if(!u) return json(res,404,{error:"Không tìm thấy tài khoản."});
        const phone=String(b.phone||"").trim(), email=String(b.email||"").trim();
        if(phone.length>30) return json(res,400,{error:"Số điện thoại quá dài."});
        if(email.length>120) return json(res,400,{error:"Email quá dài."});
        u.phone=phone; u.email=email; writeDB(db); return json(res,200,{ok:true,user:safeUser(u)});
      }
      if (req.method === "POST" && p === "/api/logout") {
        const sid=parseCookies(req).sid; if(sid) { sessions.delete(sid); csrfStore.delete(sid); }
        res.setHeader("Set-Cookie","sid=; HttpOnly; SameSite=Lax; Path=/; Max-Age=0");
        return json(res,200,{ok:true});
      }
      if (req.method === "GET" && p === "/api/topup/qr") {
        const u=sessionUser(req);
        if(!u || u.role!=="user") return json(res,401,{error:"Đăng nhập để tạo mã QR nạp tiền."});
        const amount=Math.floor(Number(parsed.query.amount||0));
        if(!Number.isFinite(amount) || amount<1000 || amount>9999999999999) {
          return json(res,400,{error:"Số tiền QR không hợp lệ."});
        }
        const bankId=String(db.settings.qrBankId||"970436").trim();
        const accountNo=String(db.settings.qrAccountNo||"1066239879").trim();
        const accountName=String(db.settings.qrAccountName||"PHAM KHANH HUNG").trim();
        const token=crypto.randomBytes(4).toString("hex").toUpperCase();
        const addInfo=`CSANG ${token}`;
        qrIntentStore.set(token,{username:u.username,amount,expires:Date.now()+15*60*1000});
        for(const [key,value] of qrIntentStore){if(value.expires<Date.now()) qrIntentStore.delete(key)}
        const qrUrl=`https://img.vietqr.io/image/${encodeURIComponent(bankId)}-${encodeURIComponent(accountNo)}-compact2.png?amount=${amount}&addInfo=${encodeURIComponent(addInfo)}&accountName=${encodeURIComponent(accountName)}`;
        return json(res,200,{ok:true,amount,content:addInfo,qrUrl,accountName});
      }
      if (req.method === "GET" && p === "/api/topup") {
        const u=sessionUser(req); if(!u || u.role!=='user') return json(res,401,{error:"Đăng nhập để xem lịch sử nạp."});
        const requests=(db.topupRequests||[]).filter(x=>x.username===u.username).slice(0,100).map(x=>({id:x.id,method:x.method,amount:Number(x.amount||0),provider:x.provider||"",serial:x.method==="card"?"••••"+decryptSecret(x.serial).slice(-4):"",reference:x.reference||"",status:x.status||"pending",createdAt:x.createdAt}));
        return json(res,200,{requests});
      }
      if (req.method === "POST" && p === "/api/topup") {
        const u=sessionUser(req); if(!u) return json(res,401,{error:"Đăng nhập để gửi yêu cầu nạp tiền."});
        const b=await body(req);
        const method=String(b.method||"").trim();
        const amount=Math.max(0,Number(b.amount||0));
        if(!["bank_qr","card"].includes(method) || amount<=0) return json(res,400,{error:"Thông tin nạp tiền không hợp lệ."});
        let faceValue=0, feeRate=0, netAmount=amount, qrContent=String(b.qrContent||"").trim();
        if(method==='bank_qr'){
          const reference=String(b.reference||"").trim();
          if(!/^CSANG\s+[A-Z0-9]{8}$/.test(qrContent)) return json(res,400,{error:"Nội dung chuyển khoản không đúng mã QR do hệ thống tạo."});
          if(!reference) return json(res,400,{error:"Vui lòng nhập mã giao dịch sau khi chuyển khoản."});
          const qrToken=qrContent.split(/\s+/)[1];
          const intent=qrIntentStore.get(qrToken);
          if(!intent || intent.expires<Date.now() || intent.username!==u.username || Number(intent.amount)!==Math.floor(amount)) return json(res,400,{error:"Số tiền hoặc mã QR không khớp với yêu cầu đã tạo."});
          qrIntentStore.delete(qrToken);
        }
        if(method==='card'){
          const serial=String(b.serial||"").trim();
          const code=String(b.code||"").trim();
          faceValue=Math.floor(Number(b.faceValue||0));
          feeRate=Number(db.settings.cardFeeRate||16.5);
          const allowedCardValues=[10000,20000,30000,50000,100000,200000,300000,500000,1000000];
          netAmount=Math.max(0,Math.floor(faceValue*(1-feeRate/100)));
          if(!allowedCardValues.includes(faceValue) || netAmount<=0) return json(res,400,{error:"Mệnh giá thẻ không hợp lệ. Hãy chọn đúng mệnh giá."});
          if(!/^[A-Za-z0-9]{6,30}$/.test(serial)) return json(res,400,{error:"Serial thẻ phải gồm 6-30 ký tự chữ/số."});
          if(!/^[A-Za-z0-9]{6,30}$/.test(code)) return json(res,400,{error:"Mã thẻ phải gồm 6-30 ký tự chữ/số."});
          if(serial.toUpperCase()===code.toUpperCase()) return json(res,400,{error:"Serial và mã thẻ không được giống nhau."});
          const duplicate=(db.topupRequests||[]).find(x=>x.method==='card' && x.provider===String(b.provider||'') && decryptSecret(x.serial).toUpperCase()===serial.toUpperCase() && decryptSecret(x.code).toUpperCase()===code.toUpperCase() && x.status!=='rejected');
          if(duplicate) return json(res,409,{error:"Thẻ này đã được gửi trước đó và đang chờ/đã được xử lý."});
        }
        const reqItem={id:crypto.randomUUID(),username:u.username,method,amount:netAmount,faceValue:method==='card'?faceValue:amount,feeRate:method==='card'?feeRate:0,provider:String(b.provider||""),serial:method==="card"&&b.serial?encryptSecret(String(b.serial||"")):"",code:method==="card"&&b.code?encryptSecret(String(b.code||"")):"",reference:String(b.reference||""),qrContent:method==='bank_qr'?qrContent:"",status:"pending",createdAt:new Date().toISOString()};
        db.topupRequests=Array.isArray(db.topupRequests)?db.topupRequests:[]; db.topupRequests.unshift(reqItem); writeDB(db);
        return json(res,201,{ok:true,request:reqItem,message:"Đã ghi nhận yêu cầu. Admin sẽ đối soát trước khi cộng số dư."});
      }
      if (req.method === "GET" && p === "/api/reviews") {
        const serviceId=String(parsed.query.serviceId||"");
        const reviews=(db.reviews||[]).filter(r=>r.status!=="hidden" && (!serviceId || r.serviceId===serviceId)).slice(0,200).map(r=>({id:r.id,serviceId:r.serviceId,username:r.username,rating:Number(r.rating||0),text:r.text||"",image:r.image||"",createdAt:r.createdAt||""}));
        return json(res,200,{reviews});
      }
      if (req.method === "POST" && p === "/api/reviews") {
        const u=sessionUser(req); if(!u || u.role!=="user") return json(res,401,{error:"Đăng nhập để đánh giá dịch vụ."});
        const b=await body(req), serviceId=String(b.serviceId||"").trim();
        const service=db.services.find(x=>x.id===serviceId); if(!service) return json(res,404,{error:"Không tìm thấy dịch vụ."});
        const rating=Math.max(1,Math.min(5,Math.floor(Number(b.rating||0))));
        const text=String(b.text||"").trim().slice(0,1200);
        if(!text) return json(res,400,{error:"Vui lòng nhập nội dung đánh giá."});
        const hasPurchase=(db.orders||[]).some(o=>o.username===u.username && o.serviceId===serviceId && ["approved","processing","completed","paid_balance"].includes(o.status));
        if(!hasPurchase) return json(res,403,{error:"Bạn cần có đơn đã thanh toán/duyệt của dịch vụ này trước khi đánh giá."});
        const existing=(db.reviews||[]).find(r=>r.username===u.username && r.serviceId===serviceId && r.status!=="hidden");
        if(existing) return json(res,409,{error:"Bạn đã đánh giá dịch vụ này rồi."});
        let image="";
        const rawImage=String(b.imageData||"");
        if(rawImage){
          const m=rawImage.match(/^data:(image\/(?:png|jpeg|webp));base64,([A-Za-z0-9+/=]+)$/i);
          if(!m) return json(res,400,{error:"Ảnh đánh giá phải là PNG, JPG/JPEG hoặc WebP."});
          const buf=Buffer.from(m[2],"base64");
          if(buf.length>1_500_000) return json(res,413,{error:"Ảnh đánh giá tối đa 1,5MB."});
          const ext=m[1].toLowerCase().includes("png")?"png":m[1].toLowerCase().includes("webp")?"webp":"jpg";
          const dir=path.join(PUBLIC,"uploads","reviews"); fs.mkdirSync(dir,{recursive:true});
          const name=`${crypto.randomUUID()}.${ext}`; fs.writeFileSync(path.join(dir,name),buf); image=`/uploads/reviews/${name}`;
        }
        db.reviews=Array.isArray(db.reviews)?db.reviews:[];
        const review={id:crypto.randomUUID(),serviceId,username:u.username,rating,text,image,status:"active",createdAt:new Date().toISOString()};
        db.reviews.unshift(review); writeDB(db);
        return json(res,201,{ok:true,review:{id:review.id,serviceId,rating,text,image,username:u.username,createdAt:review.createdAt}});
      }
      if (req.method === "GET" && p === "/api/orders") {
        const u=sessionUser(req); if(!u) return json(res,401,{error:"Đăng nhập để xem đơn hàng."});
        return json(res,200,{orders:(db.orders||[]).filter(o=>o.username===u.username).map(safeOrder)});
      }
      if (req.method === "POST" && p === "/api/orders") {
        const u=sessionUser(req); if(!u) return json(res,401,{error:"Đăng nhập để đặt sản phẩm."});
        const account=db.users.find(x=>x.username===u.username); if(!account) return json(res,401,{error:"Không tìm thấy tài khoản."});
        if (account.balance == null) account.balance = 0;
        const b=await body(req); const service=db.services.find(x=>x.id===b.serviceId);
        if(!service) return json(res,404,{error:"Không tìm thấy dịch vụ."});
        const requestedQuantity=Math.floor(Number(b.quantity||1));
        const minQuantity=Math.max(1,Math.floor(Number(service.minQuantity||1)));
        const quantity=Math.max(minQuantity,Math.min(99999,Number.isFinite(requestedQuantity)?requestedQuantity:minQuantity));
        const packageName=String(b.package||"");
        const packageOptions=packageOptionsFor(service);
        const selectedPackage=packageOptions.find(x=>x[0]===packageName);
        if(!selectedPackage) return json(res,400,{error:"Gói dịch vụ không hợp lệ hoặc giá đã thay đổi. Vui lòng mở lại cửa sổ MUA."});
        const unitPrice=Number(selectedPackage[1]);
        const packagePriceRaw=unitPrice.toLocaleString("vi-VN")+"đ";
        const total=unitPrice*quantity;
        if(Number(account.balance) < total) return json(res,400,{error:`Số dư không đủ. Cần ${total.toLocaleString("vi-VN")}đ, số dư hiện tại ${Number(account.balance).toLocaleString("vi-VN")}đ.`});
        const needsCredentials = needsLoginCredentials(service);
        const credentialAccount = String(b.credentialAccount || "").trim();
        const credentialPassword = needsCredentials ? String(b.credentialPassword || "") : "";
        if (needsCredentials && (!credentialAccount || !credentialPassword)) {
          return json(res,400,{error:"Vui lòng nhập đủ tài khoản và mật khẩu game."});
        }
        // Facebook/TikTok chỉ nhận thông tin định danh; không lưu mật khẩu/OTP mạng xã hội.
        const socialIdentifier = ["Facebook","TikTok","Instagram","Telegram","Zalo"].includes(service.category) ? credentialAccount : "";
        const instantReg = isRegmouse(service);
        const instantDownloadUrl = String(service.downloadUrl || "").trim();
        // Kiểm tra số dư và giữ tiền ngay khi khách bấm MUA.
        // Đơn thường chuyển sang chờ Admin xử lý; nếu Admin từ chối, tiền sẽ được hoàn lại.
        account.balance = Number(account.balance || 0) - total;
        const order={id:crypto.randomUUID(),username:u.username,serviceId:service.id,serviceName:service.name,price:packagePriceRaw,unitPrice,total,note:String(b.note||"").slice(0,4000),contact:String(b.contact||"").slice(0,200),customerKey:String(b.customerKey||"").trim().slice(0,300),credentialType:isGameService(service)?"ff":(["Facebook","TikTok"].includes(service.category)?"social":""),socialIdentifier:socialIdentifier,package:packageName,quantity,status:(instantReg||!!instantDownloadUrl)?"approved":"pending_admin",paymentStatus:"paid_balance",createdAt:new Date().toISOString(),approvedAt:(instantReg||!!instantDownloadUrl)?new Date().toISOString():null,adminNote:(instantReg||!!instantDownloadUrl)?"Thanh toán tự động bằng số dư.":"Đã trừ số dư, chờ Admin xử lý.",downloadUrl:instantDownloadUrl,credentialAccount:credentialAccount?encryptSecret(credentialAccount):"",credentialPassword:credentialPassword?encryptSecret(credentialPassword):""};
        if (instantReg) {
          const serviceRef=db.services.find(x=>x.id===service.id);
          if(serviceRef){ serviceRef.sold=Number(serviceRef.sold||0)+quantity; if(serviceRef.stock!=null) serviceRef.stock=Math.max(0,Number(serviceRef.stock)-quantity); }
        }
        db.orders=db.orders||[]; db.orders.unshift(order); writeDB(db);
        return json(res,201,{order,balance:account.balance,user:safeUser(account),downloadUrl:instantReg?`/api/orders/${order.id}/reg`:(instantDownloadUrl||null),message:instantReg?"Mua thành công. File REG đã sẵn sàng để tải.":(instantDownloadUrl?"Mua thành công. File đã sẵn sàng để tải.":"Mua thành công. Đã kiểm tra số dư, trừ tiền và gửi đơn cho Admin xử lý.")});
      }
      if (req.method === "GET" && /^\/api\/orders\/[^/]+\/reg$/.test(p)) {
        const u=sessionUser(req); if(!u) return json(res,401,{error:"Đăng nhập để tải file."});
        const orderId=p.split("/")[3]; const order=(db.orders||[]).find(o=>o.id===orderId && o.username===u.username);
        if(!order) return json(res,404,{error:"Không tìm thấy đơn hàng."});
        const service=db.services.find(x=>x.id===order.serviceId);
        if(!isRegmouse(service) || !["approved","processing","completed","paid_balance"].includes(order.status)) return json(res,403,{error:"Đơn hàng chưa có file REG để tải."});
        const filename=(service.name||"regmouse").toLowerCase().replace(/[^a-z0-9]+/g,"-").replace(/^-|-$/g,"")+".reg";
        const content=regFileForService(service);
        res.writeHead(200,{"Content-Type":"application/reg","Content-Disposition":`attachment; filename="${filename}"`,"Cache-Control":"no-store"});
        return res.end(content);
      }
      if (req.method === "POST" && p === "/api/ai/image") {
        const u=sessionUser(req); if(!u) return json(res,401,{error:"Đăng nhập để dùng tạo ảnh AI."});
        if(!process.env.OPENAI_API_KEY) return json(res,503,{error:"Tính năng AI chưa được cấu hình OPENAI_API_KEY trên server."});
        const b=await body(req), prompt=String(b.prompt||"").trim();
        if(!prompt || prompt.length>1000) return json(res,400,{error:"Mô tả ảnh phải từ 1-1000 ký tự."});
        const payload=JSON.stringify({model:process.env.OPENAI_IMAGE_MODEL||"gpt-image-2",prompt,size:"1024x1024"});
        const https=require("https");
        const result=await new Promise((resolve,reject)=>{
          const r=https.request({hostname:"api.openai.com",path:"/v1/images/generations",method:"POST",headers:{"Authorization":`Bearer ${process.env.OPENAI_API_KEY}`,"Content-Type":"application/json","Content-Length":Buffer.byteLength(payload)}},rr=>{
            let raw=""; rr.on("data",c=>raw+=c); rr.on("end",()=>{try{resolve({status:rr.statusCode,data:JSON.parse(raw)})}catch{resolve({status:rr.statusCode,data:{}})}})
          });
          r.on("error",reject); r.setTimeout(90000,()=>{r.destroy(new Error("AI image timeout"))}); r.write(payload); r.end();
        });
        if(result.status<200 || result.status>=300) return json(res,result.status||502,{error:result.data?.error?.message||"AI image service lỗi."});
        const b64=result.data?.data?.[0]?.b64_json;
        if(!b64) return json(res,502,{error:"AI không trả về ảnh."});
        return json(res,200,{image:`data:image/png;base64,${b64}`});
      }
      if (req.method === "GET" && p === "/api/chat") {
        const u=sessionUser(req); if(!u) return json(res,401,{error:"Đăng nhập để chat với admin."});
        const chats=Array.isArray(db.chats)?db.chats:[];
        chats.filter(m=>m.username===u.username && m.sender==="admin").forEach(m=>m.readByUser=true);
        return json(res,200,{messages:chats.filter(m=>m.username===u.username).slice(0,200)});
      }
      if (req.method === "POST" && p === "/api/chat") {
        const u=sessionUser(req); if(!u) return json(res,401,{error:"Đăng nhập để chat với admin."});
        const b=await body(req); const message=String(b.message||"").trim();
        if(!message || message.length>2000) return json(res,400,{error:"Tin nhắn không hợp lệ (1-2000 ký tự)."});
        db.chats=Array.isArray(db.chats)?db.chats:[];
        const item={id:crypto.randomUUID(),username:u.username,sender:"user",message,createdAt:new Date().toISOString(),readByAdmin:false,readByUser:true};
        db.chats.unshift(item); if(db.chats.length>5000) db.chats.length=5000; writeDB(db);
        return json(res,201,{message:item});
      }
      if (req.method === "GET" && p === "/api/chat/notifications") {
        const u=sessionUser(req); if(!u) return json(res,401,{error:"Đăng nhập để nhận thông báo."});
        const since=String(parsed.query.since||"");
        const chats=Array.isArray(db.chats)?db.chats:[];
        const messages=chats.filter(m=>m.username===u.username && m.sender==="admin" && (!since || String(m.createdAt)>since)).sort((a,b)=>String(a.createdAt).localeCompare(String(b.createdAt)));
        const latestAdmin=chats.filter(m=>m.username===u.username && m.sender==="admin").sort((a,b)=>String(b.createdAt).localeCompare(String(a.createdAt)))[0];
        return json(res,200,{messages,latestAt:latestAdmin?.createdAt||""});
      }
      if (req.method === "GET" && p === "/api/admin/chat/notifications") {
        if(!requireAdmin(req,res)) return;
        const since=String(parsed.query.since||"");
        const chats=Array.isArray(db.chats)?db.chats:[];
        const userMessages=chats.filter(m=>m.sender==='user' && (!since || String(m.createdAt)>since)).sort((a,b)=>String(a.createdAt).localeCompare(String(b.createdAt)));
        const latestUser=chats.filter(m=>m.sender==='user').sort((a,b)=>String(b.createdAt).localeCompare(String(a.createdAt)))[0];
        return json(res,200,{messages:userMessages.slice(-50),latestAt:latestUser?.createdAt||""});
      }
      if (req.method === "POST" && p === "/api/admin/chat") {
        if(!requireAdmin(req,res)) return;
        const b=await body(req); const username=String(b.username||"").trim().toLowerCase(); const message=String(b.message||"").trim();
        if(!username || !message || message.length>2000) return json(res,400,{error:"Thông tin tin nhắn không hợp lệ."});
        db.chats=Array.isArray(db.chats)?db.chats:[];
        const item={id:crypto.randomUUID(),username,sender:"admin",message,createdAt:new Date().toISOString(),readByAdmin:true,readByUser:false};
        db.chats.unshift(item); if(db.chats.length>5000) db.chats.length=5000; writeDB(db);
        return json(res,201,{message:item});
      }
      if (req.method === "GET" && /^\/api\/admin\/orders\/[^/]+\/credentials$/.test(p)) {
        if(!requireAdmin(req,res)) return;
        const orderId=p.split("/")[4]; const order=(db.orders||[]).find(o=>o.id===orderId);
        if(!order) return json(res,404,{error:"Không tìm thấy đơn hàng."});
        return json(res,200,{serviceName:order.serviceName||"",username:order.socialIdentifier || decryptSecret(order.credentialAccount || order.gameAccount),contact:order.contact||"",note:order.note||"",customerKey:order.customerKey||"",package:order.package||"",quantity:Number(order.quantity||1),unitPrice:Number(order.unitPrice||0),total:Number(order.total||0),password:order.credentialType === "ff" ? decryptSecret(order.credentialPassword || order.gamePassword) : "",type:order.credentialType || "login"});
      }
      if (req.method === "POST" && p === "/api/admin/users/save") {
        if(!requireAdmin(req,res)) return;
        const b=await body(req);
        if(!Array.isArray(b.users)) return json(res,400,{error:"Danh sách users không hợp lệ."});
        const old=new Map(db.users.map(u=>[u.username,u]));
        db.users=b.users.map(x=>{
          const username=String(x.username||"").trim().toLowerCase();
          const prev=old.get(username);
          return {username,phone:String(x.phone||""),email:String(x.email||""),balance:Math.max(0,Number(x.balance||0)),password:prev?.password||hashPassword(crypto.randomBytes(12).toString("hex")),createdAt:prev?.createdAt||new Date().toISOString()};
        }).filter(x=>/^[a-z0-9_.-]{3,30}$/.test(x.username));
        writeDB(db); return json(res,200,{ok:true,users:db.users.map(u=>({username:u.username,phone:u.phone,email:u.email,balance:u.balance,createdAt:u.createdAt}))});
      }
      if (req.method === "POST" && p === "/api/admin/services") {
        if(!requireAdmin(req,res)) return;
        const b=await body(req), action=String(b.action||""); db.services=Array.isArray(db.services)?db.services:[];
        if(action==="delete"){
          const id=String(b.id||""); const before=db.services.length; db.services=db.services.filter(x=>x.id!==id);
          if(db.services.length===before) return json(res,404,{error:"Không tìm thấy dịch vụ."}); writeDB(db); return json(res,200,{ok:true});
        }
        if(action==="save"){
          const data=b.service||{}; const id=String(data.id||"").trim();
          if(!/^[a-z0-9][a-z0-9_.-]{1,80}$/i.test(id)) return json(res,400,{error:"ID dịch vụ không hợp lệ."});
          const name=String(data.name||"").trim().slice(0,120), category=String(data.category||"").trim().slice(0,60);
          if(!name||!category) return json(res,400,{error:"Tên và danh mục là bắt buộc."});
          const price=String(data.price||"").trim().slice(0,100); if(!price) return json(res,400,{error:"Giá dịch vụ là bắt buộc."});
          const clean={id,name,category,price,description:String(data.description||"").trim().slice(0,2000),details:String(data.details||"").trim().slice(0,4000),status:data.status==="hidden"?"hidden":"active",tags:Array.isArray(data.tags)?data.tags.map(x=>String(x).slice(0,40)).slice(0,8):[],image:String(data.image||"").trim().slice(0,300),stock:Math.max(0,Number(data.stock??99)),sold:Math.max(0,Number(data.sold??0)),minQuantity:Math.max(1,Math.floor(Number(data.minQuantity||1))),pinned:Boolean(data.pinned)};
          if(Array.isArray(data.packages)) clean.packages=data.packages.map(x=>({name:String(x.name||"").slice(0,100),price:Number(x.price||0),note:String(x.note||"").slice(0,200)})).filter(x=>x.name&&Number.isFinite(x.price)&&x.price>=0).slice(0,30);
          if(String(data.downloadUrl||"").trim()) clean.downloadUrl=String(data.downloadUrl).trim().slice(0,500);
          const i=db.services.findIndex(x=>x.id===id); if(i>=0) db.services[i]={...db.services[i],...clean}; else db.services.push(clean);
          writeDB(db); return json(res,200,{ok:true,service:clean});
        }
        return json(res,400,{error:"Thao tác dịch vụ không hợp lệ."});
      }
      if (req.method === "POST" && p === "/api/admin/save") {
        if(!requireAdmin(req,res)) return;
        const b=await body(req);
        if(b.settings) db.settings={...db.settings,...b.settings};
        if(Array.isArray(b.services)) db.services=b.services;
        if(Array.isArray(b.downloads)) db.downloads=b.downloads;
        if(Array.isArray(b.articles)) db.articles=b.articles;
        writeDB(db); return json(res,200,{ok:true});
      }
      if (req.method === "GET" && p === "/api/admin/data") {
        if(!requireAdmin(req,res)) return;
        const visits = Array.isArray(db.visits) ? db.visits : [];
        const orders = Array.isArray(db.orders) ? db.orders : [];
        const paidOrders = orders.filter(o=>o.status === "paid_balance" || o.status === "paid" || o.status === "approved");
        const revenue = paidOrders.reduce((n,o)=>n+Number(o.total||0),0);
        const uniqueVisitors = new Set(visits.map(v=>v.ip).filter(Boolean)).size;
        const today = new Date().toISOString().slice(0,10);
        const todayVisits = visits.filter(v=>String(v.at||"").slice(0,10)===today).length;
        return json(res,200,{...db,
          users:db.users.map(u=>({username:u.username,phone:u.phone,email:u.email,balance:Number(u.balance||0),createdAt:u.createdAt})),
          admins:db.admins.map(a=>({username:a.username,role:a.role})),
          analytics:{users:db.users.length,orders:orders.length,paidOrders:paidOrders.length,revenue,visits:visits.length,uniqueVisitors,todayVisits},
          visits:visits.slice(0,300),
          orders:orders.slice(0,500).map(safeOrder),topupRequests:(db.topupRequests||[]).slice(0,500).map(x=>({...x,serial:x.method==="card"?"••••"+decryptSecret(x.serial).slice(-4):x.serial,code:x.method==="card"?"":x.code,hasCardData:x.method==="card"&&!!(x.serial&&x.code)})),
          chats:(db.chats||[]).slice(0,500),
          reviews:(db.reviews||[]).slice(0,1000)
        });
      }
      if (req.method === "POST" && p === "/api/admin/orders/action") {
        if(!requireAdmin(req,res)) return;
        const b=await body(req); const order=db.orders.find(o=>o.id===String(b.id||""));
        if(!order) return json(res,404,{error:"Không tìm thấy đơn hàng."});
        const action=String(b.action||"");
        if(["approved","rejected","cancelled"].includes(order.status) && action!=="approved") return json(res,400,{error:"Đơn đã được xử lý."});
        const account=db.users.find(u=>u.username===order.username);
        if(action==="approve") {
          if(!account) return json(res,404,{error:"Không tìm thấy tài khoản khách."});
          if(["approved","paid_balance"].includes(order.status)) return json(res,400,{error:"Đơn này đã được duyệt trước đó."});
          const service=db.services.find(x=>x.id===order.serviceId);
          if(service){ service.sold=Number(service.sold||0)+Number(order.quantity||1); if(service.stock!=null) service.stock=Math.max(0,Number(service.stock)-Number(order.quantity||1)); }
          order.status="approved"; order.paymentStatus="paid_balance"; order.approvedAt=new Date().toISOString(); order.adminNote="Admin đã duyệt. Số dư đã được trừ khi đặt hàng.";
        } else if(action==="reject") {
          if(["approved"].includes(order.status)) return json(res,400,{error:"Đơn đã duyệt, không thể từ chối bằng thao tác này."});
          if(order.paymentStatus==="paid_balance" && !order.refundedAt){
            account.balance=Number(account.balance||0)+Number(order.total||0);
            order.refundedAt=new Date().toISOString();
          }
          order.status="rejected"; order.rejectedAt=new Date().toISOString(); order.adminNote=String(b.note||"Admin từ chối đơn; số dư đã được hoàn lại.");
        } else if(action==="status") {
          const next=String(b.status||"").trim();
          const allowed=["pending_admin","processing","completed","rejected","cancelled"];
          if(!allowed.includes(next)) return json(res,400,{error:"Trạng thái không hợp lệ."});
          if(["approved","paid_balance"].includes(order.status) && !["processing","completed"].includes(next)) {
            return json(res,400,{error:"Đơn đã thanh toán, chỉ có thể chuyển sang Đang xử lý hoặc Hoàn thành."});
          }
          if(["rejected","cancelled"].includes(order.status) && next==="approved") return json(res,400,{error:"Không thể đổi trực tiếp sang Đã duyệt."});
          if(["rejected","cancelled"].includes(next) && order.paymentStatus==="paid_balance" && !order.refundedAt){
            if(account){ account.balance=Number(account.balance||0)+Number(order.total||0); order.refundedAt=new Date().toISOString(); }
          }
          order.status=next;
          order.updatedAt=new Date().toISOString();
          order.adminNote=String(b.note||"Admin cập nhật trạng thái.");
        }
        writeDB(db); return json(res,200,{ok:true,order,balance:account?Number(account.balance||0):null});
      }
      if (req.method === "GET" && /^\/api\/admin\/topup\/[^/]+\/card$/.test(p)) {
        if(!requireAdmin(req,res)) return;
        const id=p.split("/")[4];
        const item=(db.topupRequests||[]).find(x=>x.id===id);
        if(!item || item.method!=="card") return json(res,404,{error:"Không tìm thấy yêu cầu thẻ cào."});
        return json(res,200,{id:item.id,username:item.username,provider:item.provider,amount:Number(item.amount||0),faceValue:Number(item.faceValue||item.amount||0),feeRate:Number(item.feeRate||0),serial:decryptSecret(item.serial),code:decryptSecret(item.code),reference:item.reference||"",status:item.status||"pending",createdAt:item.createdAt});
      }
      if (req.method === "POST" && p === "/api/admin/topup/action") {
        if(!requireAdmin(req,res)) return;
        const b=await body(req); const item=(db.topupRequests||[]).find(x=>x.id===String(b.id||""));
        if(!item) return json(res,404,{error:"Không tìm thấy yêu cầu nạp."});
        if(item.status!=="pending") return json(res,400,{error:"Yêu cầu này đã được xử lý."});
        const account=db.users.find(u=>u.username===item.username);
        if(!account) return json(res,404,{error:"Không tìm thấy tài khoản khách."});
        if(String(b.action)==="approve") { account.balance=Number(account.balance||0)+Number(item.amount||0); item.status="approved"; item.approvedAt=new Date().toISOString(); }
        else { item.status="rejected"; item.rejectedAt=new Date().toISOString(); item.note=String(b.note||"Admin từ chối."); }
        writeDB(db); return json(res,200,{ok:true,item,balance:Number(account.balance||0)});
      }
      if (req.method === "POST" && p === "/api/admin/user/action") {
        if(!requireAdmin(req,res)) return;
        const b=await body(req); const action=String(b.action||""); const username=String(b.username||"").trim().toLowerCase();
        if(action==="delete") { const before=db.users.length; db.users=db.users.filter(u=>u.username!==username); if(db.users.length===before) return json(res,404,{error:"Không tìm thấy user."}); writeDB(db); return json(res,200,{ok:true}); }
        if(action==="balance") {
          const u=db.users.find(x=>x.username===username);
          if(!u) return json(res,404,{error:"Không tìm thấy user."});
          u.balance=Math.max(0,Number(b.balance||0));
          writeDB(db);
          return json(res,200,{ok:true,user:{username:u.username,balance:u.balance}});
        }
        if(action==="add_balance") {
          const u=db.users.find(x=>x.username===username);
          if(!u) return json(res,404,{error:"Không tìm thấy user."});
          const amount=Number(b.amount||0);
          if(!Number.isFinite(amount) || amount<=0) return json(res,400,{error:"Số tiền cộng phải lớn hơn 0."});
          u.balance=Number(u.balance||0)+amount;
          writeDB(db);
          return json(res,200,{ok:true,user:{username:u.username,balance:u.balance}});
        }
        if(action==="create") { if(!/^[a-z0-9_.-]{3,30}$/.test(username)) return json(res,400,{error:"Username không hợp lệ."}); if(db.users.some(x=>x.username===username)||db.admins.some(x=>x.username===username)) return json(res,409,{error:"Username đã tồn tại."}); const pw=String(b.password||""); if(pw.length<6) return json(res,400,{error:"Mật khẩu tối thiểu 6 ký tự."}); const u={username,phone:String(b.phone||""),email:String(b.email||""),balance:Math.max(0,Number(b.balance||0)),password:hashPassword(pw),createdAt:new Date().toISOString()}; db.users.push(u); writeDB(db); return json(res,201,{ok:true,user:safeUser(u)}); }
        return json(res,400,{error:"Thao tác admin không hợp lệ."});
      }
      if (req.method === "GET" && p === "/api/admin/orders") {
        if(!requireAdmin(req,res)) return;
        return json(res,200,{orders:db.orders});
      }
      return json(res,404,{error:"API not found"});
    } catch(e) { console.error(e); return json(res,Number(e.statusCode)||500,{error:e.statusCode===413?e.message:"Lỗi máy chủ."}); }
  }

  let filePath = p === "/" ? path.join(PUBLIC,"index.html") : path.join(PUBLIC,p.replace(/^\/+/,""));
  if (!filePath.startsWith(PUBLIC)) return sendFile(res,path.join(PUBLIC,"index.html"));
  if (fs.existsSync(filePath) && fs.statSync(filePath).isFile()) return sendFile(res,filePath);
  return sendFile(res,path.join(PUBLIC,"index.html"));
});

server.listen(PORT, HOST, ()=>console.log(`CSANGSTORE running at http://${HOST}:${PORT}`));
