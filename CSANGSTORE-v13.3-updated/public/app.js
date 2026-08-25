let DB=null,currentUser=null,currentPage="home",currentCat=null,theme="blue",selectedPkg=null,selectedServiceId=null,qty=1,chatTimer=null;
let adminNotifyTimer=null,adminLastChatAt=localStorage.getItem("csang_admin_last_chat")||"",userNotifyTimer=null,userLastAdminChatAt=localStorage.getItem("csang_user_last_admin_chat")||"";
const $=s=>document.querySelector(s), $$=s=>[...document.querySelectorAll(s)];
function formatVnd(n){return Number(n||0).toLocaleString("vi-VN")+"đ"}
function parsePrice(v){
  const raw=String(v??"").trim().replace(/đ|VND/gi,"").replace(/\s/g,"");
  if(!raw)return 0;
  // Hỗ trợ cả giá VND nguyên (20.000đ) và đơn giá thập phân (20,8đ).
  if(/,\d+$/.test(raw)) {
    const n=Number(raw.replace(/\./g,"").replace(",","."));
    return Number.isFinite(n)?n:0;
  }
  if(/\.\d+$/.test(raw) && !/^\d{1,3}(\.\d{3})+$/.test(raw)) {
    const n=Number(raw);
    return Number.isFinite(n)?n:0;
  }
  const s=raw.replace(/[^0-9-]/g,"");
  const n=Number(s);
  return Number.isFinite(n)?n:0;
}
function priceNumberRange(v){
  const raw=String(v??"").replace(/\./g,"");
  const nums=(raw.match(/\d+(?:,\d+)?/g)||[]).map(x=>Number(x.replace(/,/g,"."))).filter(Number.isFinite);
  if(!nums.length)return [0,0];
  if(nums.length===1)return [nums[0],nums[0]];
  return [nums[0],nums[1]];
}
function formatPackagePrice(n){
  const x=Number(n||0);
  if(!Number.isFinite(x)) return "0đ";
  return x.toLocaleString("vi-VN",{minimumFractionDigits:x%1?1:0,maximumFractionDigits:1})+"đ";
}
const toast=(msg,good=true)=>{const el=document.createElement("div");el.className="toast "+(good?"good":"bad");el.textContent=msg;$("#toast").append(el);setTimeout(()=>el.remove(),3000)};
let csrfToken=null;
async function getCsrf(){if(csrfToken)return csrfToken;try{const r=await fetch("/api/csrf");const d=await r.json();if(r.ok)csrfToken=d.token||null}catch{}return csrfToken}
async function api(path,options={}){const method=String(options.method||"GET").toUpperCase();const headers={"Content-Type":"application/json",...(options.headers||{})};if(method!=="GET"&&currentUser&&!headers["X-CSRF-Token"]){const t=await getCsrf();if(t)headers["X-CSRF-Token"]=t}const r=await fetch(path,{...options,headers});let d={};try{d=await r.json()}catch{}if(!r.ok){if(r.status===403)csrfToken=null;throw new Error(d.error||"Có lỗi")}return d}
async function bootstrap(){const d=await api("/api/bootstrap");DB=d;currentUser=d.user?.username?d.user:null;theme=d.settings.theme||"blue";applyTheme();renderAll();updateBalanceUI();if(currentUser){refreshTopupHistory();startUserChatNotifications()}else{stopUserChatNotifications()}}
function applyTheme(){const colors={blue:["#5964ff","#9b5cff"],purple:["#7c4dff","#c15cff"],cyan:["#00bcd4","#3d8cff"],green:["#17bf78","#3dd7a2"],orange:["#ff8a00","#ffb347"],red:["#ef4444","#fb7185"],pink:["#ec4899","#a855f7"]};const c=colors[theme]||colors.blue;document.documentElement.style.setProperty("--accent",c[0]);document.documentElement.style.setProperty("--accent2",c[1]);}
function nav(){$$(".nav-item").forEach(b=>b.classList.toggle("active",b.dataset.page===currentPage&&!currentCat))}
function go(page,cat=null){if(chatTimer){clearInterval(chatTimer);chatTimer=null}currentPage=page;currentCat=cat;nav();$$(".page").forEach(p=>p.classList.remove("active"));$("#page-"+page).classList.add("active");renderPage();window.scrollTo({top:0,behavior:"smooth"});if(innerWidth<720)$("#sidebar").classList.remove("open")}
function updateTopAuth(){
  const box=$("#topAuth");
  if(!box)return;
  if(currentUser?.username){
    box.innerHTML=`<button class="top-auth-btn primary user-name-btn" type="button" onclick="go('account')">👤 ${esc(currentUser.username)}</button>`;
  }else{
    box.innerHTML=`<button class="top-auth-btn" type="button" onclick="openLogin()">Đăng nhập</button><button class="top-auth-btn primary" type="button" onclick="openRegister()">Đăng ký</button>`;
  }
}
function renderAll(){updateTopAuth();renderPage();renderLang();nav()}
function renderPage(){if(currentPage==="home")renderHome();if(currentPage==="services")renderServices(currentCat);if(currentPage==="articles")renderArticles();if(currentPage==="contact")renderContact();if(currentPage==="account")renderAccount();if(currentPage==="topup")renderTopup();if(currentPage==="orders")renderOrders();if(currentPage==="downloads")renderDownloads();if(currentPage==="warranty")renderWarranty()}
function updateBalanceUI(){const n=Number(currentUser?.balance||0);if($("#balanceValue"))$("#balanceValue").textContent=formatVnd(n);if($("#balanceChip"))$("#balanceChip").title=currentUser?`Số dư tài khoản ${formatVnd(n)}`:"Đăng nhập để xem số dư"}
function renderHome(){
  const featuredIds=["tt-view-sv1","tt-favorite","fb-comment","fb-share","zalo-share","tele-member","tele-view","pc-opt-v1"];
  const top=featuredIds.map(id=>DB.services.find(s=>s.id===id)).filter(Boolean);
  const balance=currentUser?formatVnd(currentUser.balance||0):"0đ";
  const accountBox=currentUser
    ? `<h2 style="margin:7px 0">${esc(currentUser.username)}</h2><div class="stat"><span class="muted">Số dư hiện tại</span><br><b class="price">${balance}</b></div><div class="actions" style="margin-top:12px"><button class="btn" onclick="go('services')">Mua dịch vụ</button><button class="btn secondary" onclick="go('topup')">Nạp tiền</button></div>`
    : `<h2 style="margin:7px 0">Chưa đăng nhập</h2><div class="notice" style="margin-top:10px">Đăng nhập hoặc đăng ký để mua dịch vụ, nạp tiền và theo dõi đơn hàng.</div><div class="actions" style="margin-top:14px"><button class="btn" onclick="openLogin()">Đăng nhập</button><button class="btn secondary" onclick="openRegister()">Đăng ký</button></div>`;
  const authFooter=currentUser
    ? `<div class="home-auth"><span>Đang đăng nhập: <b>${esc(currentUser.username)}</b></span><button class="link-btn" onclick="logout()">Đăng xuất</button></div>`
    : `<div class="home-auth"><span>Chưa có tài khoản?</span><button class="link-btn" onclick="openRegister()">Đăng ký ngay</button><span>hoặc</span><button class="link-btn" onclick="openLogin()">Đăng nhập</button></div>`;
  const homeIntro = `<div class="home-intro-video card"><video autoplay muted loop playsinline preload="metadata"><source src="/assets/csang-new-video.mp4" type="video/mp4"></video><div class="home-intro-overlay"><div class="eyebrow">CSANGSTORE VN</div><h2>CHÀO MỪNG BẠN ĐẾN CSANGVN</h2><p>Dịch vụ • Hỗ trợ • CSKH</p>${currentUser ? `<div class="intro-status"><span class="intro-dot"></span> Đã đăng nhập • Chào mừng ${esc(currentUser.username)}</div>` : `<div class="intro-status">✨ Khám phá dịch vụ của CSANGSTORE VN</div>`}</div></div>`;
  $("#page-home").innerHTML=`${homeIntro}<div class="hero"><div class="card hero-card"><div class="eyebrow">CSANGSTORE VN • STORE / SERVICE / SUPPORT</div><h1>Mua dịch vụ nhanh, nhập đủ thông tin và theo dõi đơn dễ dàng.</h1><p>Telegram, Facebook, TikTok, Instagram, Zalo và các dịch vụ khác. Khi đặt đơn, hệ thống hiển thị rõ link, số lượng, đơn giá, ghi chú và thành tiền để Admin tiếp nhận.</p><div class="actions"><button class="btn" onclick="go('services')">Khám phá dịch vụ</button><button class="btn secondary" onclick="go('topup')">Nạp tiền</button></div></div><div class="card panel"><div class="eyebrow">TÀI KHOẢN</div>${accountBox}</div></div><div class="section-title"><div><h2>Dịch vụ nổi bật</h2><div class="muted">Telegram đã được thêm riêng với Member, Online, View và Tăng cảm xúc.</div></div><button class="btn secondary" onclick="go('services')">Xem tất cả</button></div><div class="grid">${top.map(serviceCard).join("")}</div><div class="feature-banner"><div class="card banner-image"><div class="banner-copy"><div class="eyebrow">CSANGSTORE MEDIA</div><h2>Thông tin đơn gửi đầy đủ cho Admin.</h2><p>Link/ID • Số lượng • Đơn giá • Thành tiền • Liên hệ • Ghi chú</p></div></div><div class="card panel"><div class="eyebrow">THÔNG BÁO</div><h3>${esc(DB.settings.announcement||"")}</h3><button class="btn" onclick="go('articles')">Xem bài viết</button></div></div>${authFooter}`;
  updateBalanceUI();
}
function imgFor(s){
  if(s?.image) return s.image;
  const c=s?.category||"";
  const map={
    Facebook:"/assets/logo-facebook.svg",
    Instagram:"/assets/logo-instagram.svg",
    TikTok:"/assets/logo-tiktok.svg",
    Telegram:"/assets/logo-telegram.svg",
    Zalo:"/assets/logo-zalo.svg",
    "PC Game":"/assets/logo-ff.svg",
    "PC Telegram":"/assets/logo-telegram.svg",
    "Tối Ưu PC":"/assets/logo-pc.svg",
    Regedit:"/assets/logo-pc.svg",
    Shopee:"/assets/logo-shopee.svg",
    Lazada:"/assets/logo-lazada.svg",
    YouTube:"/assets/logo-youtube.svg",
    Cloudflare:"/assets/logo-cloudflare.svg"
  };
  return map[c]||s?.image||"/assets/logo-pc.svg";
}
function navLogo(category){return imgFor({category});}
function serviceCard(s){const stock=Number(s.stock??99),sold=Number(s.sold??0),sid=esc(s.id);const reviews=(DB.reviews||[]).filter(r=>r.serviceId===s.id);const avg=reviews.length?(reviews.reduce((n,r)=>n+Number(r.rating||0),0)/reviews.length):0;return `<article class="card service"><div class="service-media ${s.image && !String(s.image).toLowerCase().endsWith(".svg") ? "photo" : "icon"}"><img src="${esc(imgFor(s))}" alt="${esc(s.name)}"><span class="stock-badge">● CÒN HÀNG</span></div><div class="service-body"><div class="tag-row">${(s.tags||[]).slice(0,3).map(t=>`<span class="tag">${esc(t)}</span>`).join("")}</div><h3>${esc(s.name)}</h3><div class="price">${esc(s.price)}</div><p>${esc(s.description)}</p><div class="service-meta"><span>▦ Kho: <b>${stock}</b></span><span>♙ Đã bán: <b>${sold}</b></span></div><div class="service-rating">${avg?`<span class="stars">${stars(avg)}</span><b>${avg.toFixed(1)}</b><small>(${reviews.length})</small>`:`<span class="muted">Chưa có đánh giá</span>`}</div><div class="service-actions"><button type="button" class="btn buy-service" data-buy-service="${sid}" onclick="return buyFromButton(this)">🛒 MUA</button><button type="button" class="btn secondary" onclick="event.stopPropagation();showService('${sid}')">Chi tiết</button></div></div></article>`}
function renderServices(cat=null){
  const q=($("#search")?.value||"").toLowerCase();
  const order={"Facebook":10,"TikTok":20,"Zalo":30,"Telegram":40,"Instagram":50,"Tối Ưu PC":60,"Regedit":70,"PC Game":80,"Shopee":90,"Lazada":100,"YouTube":110,"Cloudflare":120};
  let arr=DB.services.filter(s=>!cat||s.category===cat).filter(s=>(s.name+" "+s.description+" "+s.category).toLowerCase().includes(q));
  arr.sort((a,b)=>(Number(!!b.pinned)-Number(!!a.pinned)) || (order[a.category]||999)-(order[b.category]||999) || String(a.name).localeCompare(String(b.name),'vi'));
  $("#page-services").innerHTML=`<div class="section-title"><div><h2>${cat?esc(cat):"Dịch vụ CSANGSTORE"}</h2><div class="muted">${arr.length} dịch vụ • Chọn sản phẩm để mở giao diện mua hàng.</div></div><div class="actions"><button class="btn secondary" onclick="clearCat()">Tất cả</button><button class="btn" onclick="openCustom()">Tùy chỉnh</button></div></div><div class="grid">${arr.length?arr.map(serviceCard).join(""):`<div class="card empty">Không có dịch vụ phù hợp.</div>`}</div>`
}
function clearCat(){go("services")}
function buyFromButton(button){try{const id=button?.dataset?.buyService;if(!id){toast("Không xác định được dịch vụ.",false);return false}if(button.dataset.buyHandled==="1")return false;button.dataset.buyHandled="1";openOrder(id).catch(e=>{console.error("openOrder:",e);toast("Không thể mở cửa sổ mua hàng: "+(e?.message||"lỗi không xác định"),false)}).finally(()=>{delete button.dataset.buyHandled});}catch(e){console.error("buyFromButton:",e);toast("Không thể mở cửa sổ mua hàng: "+(e?.message||"lỗi không xác định"),false)}return false}
function stars(n){const r=Math.max(0,Math.min(5,Math.round(Number(n||0))));return "★".repeat(r)+"☆".repeat(5-r)}
function serviceReviews(id){return (DB.reviews||[]).filter(r=>r.serviceId===id).sort((a,b)=>new Date(b.createdAt)-new Date(a.createdAt))}
function renderReviewList(id){const list=serviceReviews(id).slice(0,8);if(!list.length)return `<div class="empty">Chưa có đánh giá. Hãy mua dịch vụ rồi để lại đánh giá đầu tiên.</div>`;return `<div class="review-list">${list.map(r=>`<div class="review-item"><div class="review-head"><b>${esc(r.username||'Khách')}</b><span class="stars">${stars(r.rating)}</span><small>${esc(new Date(r.createdAt).toLocaleDateString('vi-VN'))}</small></div><div>${esc(r.text)}</div>${r.image?`<img class="review-image" src="${esc(r.image)}" alt="Ảnh đánh giá">`:''}</div>`).join('')}</div>`}
function openReviewModal(id){if(!currentUser){openLogin();return}const s=DB.services.find(x=>x.id===id);if(!s)return;openModal(`<div class="admin-edit-modal review-modal"><div class="modal-head"><div><div class="eyebrow">ĐÁNH GIÁ DỊCH VỤ</div><h3>${esc(s.name)}</h3></div><button class="close" onclick="closeModal()">×</button></div><div class="review-stars-input" id="reviewStars">${[1,2,3,4,5].map(i=>`<button type="button" class="review-star" data-rating="${i}" onclick="setReviewRating(${i})">★</button>`).join('')}</div><div class="field"><label>NỘI DUNG ĐÁNH GIÁ</label><textarea id="reviewText" maxlength="1200" placeholder="Chia sẻ trải nghiệm của bạn..."></textarea></div><div class="field"><label>HÌNH ẢNH (không bắt buộc)</label><input id="reviewImage" type="file" accept="image/png,image/jpeg,image/webp"><small class="muted">Tối đa 1 ảnh, hệ thống tự nén trước khi gửi.</small></div><div class="actions"><button class="btn secondary" onclick="closeModal()">Hủy</button><button class="btn" onclick="submitReview('${esc(id)}')">Gửi đánh giá</button></div></div>`);setReviewRating(5)}
function setReviewRating(n){window.reviewRating=Math.max(1,Math.min(5,Number(n)||5));$$('.review-star').forEach(b=>b.classList.toggle('active',Number(b.dataset.rating)<=window.reviewRating))}
async function compressReviewImage(file){return new Promise((resolve,reject)=>{if(!file)return resolve('');if(file.size>5_000_000)return reject(new Error('Ảnh quá lớn, tối đa 5MB trước khi nén.'));const r=new FileReader();r.onload=()=>{const im=new Image();im.onload=()=>{const max=1280,scale=Math.min(1,max/Math.max(im.width,im.height)),c=document.createElement('canvas');c.width=Math.max(1,Math.round(im.width*scale));c.height=Math.max(1,Math.round(im.height*scale));c.getContext('2d').drawImage(im,0,0,c.width,c.height);resolve(c.toDataURL('image/jpeg',.78))};im.onerror=()=>reject(new Error('Không đọc được ảnh.'));im.src=r.result};r.onerror=()=>reject(new Error('Không đọc được file ảnh.'));r.readAsDataURL(file)})}
async function submitReview(id){try{const text=$('#reviewText')?.value.trim()||'',file=$('#reviewImage')?.files?.[0];if(!text){toast('Vui lòng nhập đánh giá.',false);return}const imageData=await compressReviewImage(file);await api('/api/reviews',{method:'POST',body:JSON.stringify({serviceId:id,rating:window.reviewRating||5,text,imageData})});const d=await api('/api/bootstrap');DB=d;currentUser=d.user?.username?d.user:null;closeModal();showService(id);toast('Đã gửi đánh giá thành công.')}catch(e){toast(e.message,false)}}
function showService(id){const s=DB.services.find(x=>x.id===id);if(!s)return;const reviews=serviceReviews(id),avg=reviews.length?(reviews.reduce((n,r)=>n+Number(r.rating||0),0)/reviews.length):0;openModal(`<div class="service-detail-modal"><div class="modal-head"><div><div class="eyebrow">${esc(s.category)} • CSANGSTORE VN</div><h3>${esc(s.name)}</h3></div><button class="close" onclick="closeModal()">×</button></div><div class="service-detail-hero"><div><img src="${esc(imgFor(s))}" alt="${esc(s.name)}">${Array.isArray(s.gallery)&&s.gallery.length?`<div class="service-gallery">${s.gallery.map(g=>`<img src="${esc(g)}" alt="${esc(s.name)}">`).join('')}</div>`:''}</div><div><div class="price">${esc(s.price)}</div><p>${esc(s.description)}</p><div class="notice"><b>Chi tiết:</b><br>${esc(s.details||s.description||'')}</div></div></div><div class="service-detail-actions"><button type="button" class="btn buy-service" data-buy-service="${esc(s.id)}" onclick="return buyFromButton(this)">🛒 MUA NGAY</button><button type="button" class="btn secondary" onclick="openReviewModal('${esc(s.id)}')">★ Đánh giá</button></div><div class="review-section"><div class="section-title"><div><h3>Đánh giá khách hàng</h3><div class="muted">${avg?`${stars(avg)} • ${avg.toFixed(1)}/5 • ${reviews.length} đánh giá`:'Chưa có đánh giá'}</div></div><button class="btn tiny secondary" onclick="openReviewModal('${esc(s.id)}')">＋ Viết đánh giá</button></div>${renderReviewList(s.id)}</div></div>`)}
function isRegmouse(s){return s?.category === "Regedit" || /regmouse/i.test(s?.name || "")}
function packagesFor(s){
  if(Array.isArray(s?.packages) && s.packages.length){
    return s.packages.map(p=>[String(p.name||"Gói dịch vụ"),formatPackagePrice(p.price),String(p.note||"")]);
  }
  if(s.category==="PC Game"||s.id==="ff-panel")return [["1 NGÀY","15.000đ","1 ngày"],["1 TUẦN","85.000đ","7 ngày"],["1 THÁNG","200.000đ","30 ngày"],["1 OB","250.000đ","Gói OB"],["VĨNH VIỄN","345.000đ","Không giới hạn thời gian"]];
  const [min,max]=priceNumberRange(s.price);
  if(!min)return [["GÓI CƠ BẢN","0đ",""]];
  if(min===max)return [["GÓI CƠ BẢN",formatPackagePrice(min),""],["GÓI TIÊU CHUẨN",formatPackagePrice(min),""],["GÓI NÂNG CAO",formatPackagePrice(min),""]];
  const mid=Math.round(((min+max)/2)/1000)*1000;
  return [["GÓI CƠ BẢN",formatPackagePrice(min),""],["GÓI TIÊU CHUẨN",formatPackagePrice(mid),""],["GÓI NÂNG CAO",formatPackagePrice(max),""]];
}
function needsLoginCredentials(s){return s?.category==="PC Game"}
function credentialFieldsFor(s){
  if(s?.category==="PC Game") return `<div class="form-grid game-credentials" style="margin-top:10px"><div class="field"><label>Tài khoản UNTRA</label><input id="credentialAccount" autocomplete="off" placeholder="Nhập tài khoản UNTRA nếu có"></div><div class="field"><label>Mật khẩu UNTRA</label><input id="credentialPassword" type="password" autocomplete="off" placeholder="Nhập mật khẩu UNTRA nếu có"></div><div class="notice" style="grid-column:1/-1;margin:0">Chỉ nhập tài khoản/mật khẩu UNTRA khi dịch vụ yêu cầu.</div></div>`;
  if(["TikTok","Facebook","Instagram","Telegram","Zalo"].includes(s?.category)){
    const labels={Telegram:"Link nhóm / kênh / bài viết Telegram",Instagram:"Link profile / bài viết Instagram",Zalo:"Link / ID Zalo",Facebook:"Link bài viết / profile Facebook",TikTok:"Link bài viết / profile TikTok"};
    const placeholders={Telegram:"Ví dụ: https://t.me/tennhom hoặc link bài viết",Facebook:"Dán link bài viết / profile Facebook",TikTok:"Dán link bài viết / profile TikTok",Instagram:"Dán link profile / bài viết Instagram",Zalo:"Dán link hoặc ID Zalo"};
    return `<div class="form-grid game-credentials" style="margin-top:10px"><div class="field full"><label>${labels[s.category]}</label><input id="credentialAccount" autocomplete="off" placeholder="${placeholders[s.category]}"></div><div class="notice" style="grid-column:1/-1;margin:0">Không cần nhập mật khẩu hoặc OTP. Link/ID, số lượng, liên hệ và ghi chú sẽ được gửi cùng đơn cho Admin.</div></div>`;
  }
  return "";
}
function keyChatBox(s){
  if(s?.category!=="PC Game") return "";
  return `<div class="card panel" style="margin-top:14px;padding:14px"><div class="eyebrow">NHẬN KEY</div><b>Đã chọn <span id="selectedKeyPackage">${esc(selectedPkg?.[0]||"gói key")}</span></b><p class="muted" style="margin:6px 0 10px">Mua key xong, nhập nội dung bên dưới để Chat với Admin nhận key.</p><textarea id="orderKeyChat" maxlength="2000" placeholder="Ví dụ: Em đã mua ${esc(s?.name||"key")}, gói ${esc(selectedPkg?.[0]||"")}. Nhờ Admin gửi key giúp em..."></textarea><button class="btn secondary" style="width:100%;margin-top:8px" onclick="sendOrderKeyChat('${esc(s.id)}')">💬 Chat với Admin để lấy key</button></div>`;
}
async function generateFFAIImage(){
  const input=$("#aiImagePrompt"), out=$("#aiImageResult"), prompt=input?.value.trim();
  if(!prompt){toast("Nhập mô tả ảnh trước.",false);return}
  if(out) out.innerHTML='<div class="notice">Đang tạo ảnh AI...</div>';
  try{
    const d=await api("/api/ai/image",{method:"POST",body:JSON.stringify({prompt})});
    if(out) out.innerHTML=`<img class="article-cover" src="${esc(d.image)}" alt="Ảnh AI" style="max-height:520px"><a class="btn" style="margin-top:8px;display:inline-block" href="${esc(d.image)}" target="_blank" rel="noopener">Mở ảnh</a>`;
  }catch(e){if(out) out.innerHTML=`<div class="notice">${esc(e.message||"Không tạo được ảnh.")}</div>`;toast(e.message||"Không tạo được ảnh.",false)}
}
async function sendOrderKeyChat(id){
  const input=$("#orderKeyChat"), s=DB.services.find(x=>x.id===id);
  const message=input?.value.trim() || `Em đã chọn ${s?.name||"key"} - ${selectedPkg?.[0]||"gói key"}. Nhờ Admin gửi key giúp em.`;
  if(!message)return;
  try{await api("/api/chat",{method:"POST",body:JSON.stringify({message:`[NHẬN KEY] ${message}`})});input.value="";toast("Đã gửi tin nhắn cho Admin.");closeModal();go("contact");}catch(e){toast(e.message,false)}
}
async function openOrder(id){
  // Mở modal trực tiếp. Không gọi /api/me ở đây vì endpoint này không cần thiết
  // để hiển thị modal và phiên bản cũ không có endpoint /api/me, làm luồng MUA dễ lỗi.
  if(!DB || !Array.isArray(DB.services)){toast("Dữ liệu dịch vụ chưa sẵn sàng, hãy tải lại trang.",false);return;}
  const s=DB.services.find(x=>String(x.id)===String(id));
  if(!s){toast("Không tìm thấy dịch vụ.",false);return;}
  updateBalanceUI();
  selectedServiceId=s.id;selectedPkg=packagesFor(s)[0];qty=Math.max(1,Number(s.minQuantity||1));
  const pkgs=packagesFor(s),stock=Number(s.stock??99),sold=Number(s.sold??0),balance=Number(currentUser?.balance||0),isGame=s.category==="PC Game",needsCred=needsLoginCredentials(s);
  openModal(`<div class="card purchase"><div class="purchase-media"><div class="purchase-brand"><span class="status">CÒN HÀNG</span><span class="pill">CSANGSTORE VN</span></div><img src="${esc(imgFor(s))}" alt="${esc(s.name)}"><div class="eyebrow" style="margin-top:14px">MÔ TẢ DỊCH VỤ</div><div class="description-list"><div>✓ Hỗ trợ theo đúng gói đã chọn</div><div>✓ Kiểm tra số dư server trước khi trừ tiền</div><div>✓ Theo dõi đơn tại mục Đơn hàng</div>${isRegmouse(s)?'<div>✓ Mua thành công sẽ hiện nút tải file REG ngay</div>':''}</div><p class="article-body">${esc(s.description)}</p></div><div class="purchase-copy"><div class="modal-head"><div><div class="eyebrow">${esc(s.category)} • CSANGSTORE VN</div><h2>${esc(s.name)}</h2><span class="price">${esc(s.price)}</span><div class="purchase-stats"><span>Kho: <b>${stock}</b></span><span>Đã bán: <b>${sold}</b></span></div></div><button class="close" onclick="closeModal()">×</button></div><div class="balance-box"><span>SỐ DƯ CỦA BẠN</span><b id="orderBalance">${formatVnd(balance)}</b><button class="btn secondary" onclick="closeModal();go('topup')">Nạp thêm</button></div><div class="eyebrow">CHỌN SERVER / GÓI</div><div class="package-grid">${pkgs.map((p,i)=>`<button class="package ${i===0?'active':''}" onclick="choosePkg('${esc(p[0])}','${esc(p[1])}',this)"><strong>${esc(p[0])}</strong><small>${esc(p[2]||`Còn ${Math.max(1,stock-i*2)} gói`)}</small><b>${esc(p[1])}</b></button>`).join("")}</div><div class="eyebrow">SỐ LƯỢNG</div><div class="qty"><button type="button" onclick="changeQty(-1)">−</button><input id="qtyInput" value="${qty}" inputmode="numeric" min="${Math.max(1,Number(s.minQuantity||1))}" max="99999" autocomplete="off" onchange="setQty(this.value)" onblur="setQty(this.value)"><button type="button" onclick="changeQty(1)">+</button><span class="qty-stock">Nhập đúng số lượng • Tối thiểu: ${Math.max(1,Number(s.minQuantity||1))}</span></div><div class="eyebrow">CHI TIẾT HÓA ĐƠN</div><div class="order-summary"><div class="summary-row"><span>Đơn giá</span><b id="sumPrice">${esc(selectedPkg[1])}</b></div><div class="summary-row"><span>Số lượng</span><b id="sumQty">${qty}</b></div><div class="summary-row total"><span>Thành tiền</span><b id="sumTotal">${esc(selectedPkg[1])}</b></div><div class="summary-row"><span>Số dư</span><b id="sumBalance">${formatVnd(balance)}</b></div><div class="summary-row"><span>Còn lại dự kiến</span><b id="sumRemain">${formatVnd(balance-parsePrice(selectedPkg[1]))}</b></div></div><div class="field" style="margin-top:12px"><label>Thông tin liên hệ</label><input id="ordContact" placeholder="Zalo / Telegram / SĐT để Admin liên hệ"></div>${credentialFieldsFor(s)}${isGame?`<div class="field" style="margin-top:10px"><label>MÃ KEY (nếu đã có)</label><input id="customerKey" maxlength="300" autocomplete="off" placeholder="Nhập key hiện có nếu cần đối soát"></div>`:''}<div class="field" style="margin-top:10px"><label>Ghi chú / yêu cầu chi tiết</label><textarea id="ordNote" placeholder="Ví dụ: loại cảm xúc, thời gian chạy, yêu cầu tốc độ, hoặc thông tin khác..."></textarea></div><div class="purchase-support"><b>Liên hệ hỗ trợ</b><span>Telegram: ${esc(DB.settings.supportTelegram||'')}</span><span>Zalo: ${esc(DB.settings.supportZalo||'')}</span></div><div class="notice order-info-note"><b>Admin sẽ nhận:</b> dịch vụ + gói + link/ID + số lượng + đơn giá + thành tiền + thông tin liên hệ + ghi chú.</div>${s?.id==="ff-panel"?`<div class="card panel ai-image-panel" style="margin-top:14px;padding:14px"><div class="eyebrow">AI IMAGE</div><b>Tạo hình ảnh AI cho Panel FF</b><p class="muted" style="margin:6px 0 10px">Nhập mô tả hình ảnh, hệ thống sẽ tạo ảnh nếu server đã cấu hình OPENAI_API_KEY.</p><textarea id="aiImagePrompt" maxlength="1000" placeholder="Ví dụ: poster FF gaming hiện đại, chữ CSANGSTORE, phong cách neon..."></textarea><button class="btn secondary" style="width:100%;margin-top:8px" onclick="generateFFAIImage()">✨ TẠO ẢNH AI</button><div id="aiImageResult" style="margin-top:10px"></div></div>`:""}${keyChatBox(s)}<button class="btn success" style="width:100%;margin-top:12px" onclick="submitOrder('${esc(id)}')">🛒 MUA NGAY • KIỂM TRA SỐ DƯ</button><div class="purchase-help">${needsCred?'Thông tin đăng nhập được mã hóa khi lưu trên server và chỉ Admin có thể xem để xử lý đơn.':isRegmouse(s)?'Sau khi thanh toán thành công, nút tải REG sẽ xuất hiện ngay.':'Hệ thống sẽ kiểm tra lại số dư từ server ngay lúc mua.'}</div></div></div>`);
  updateOrderTotals()
}
function choosePkg(name,price,el){selectedPkg=[name,price];$$('.package').forEach(x=>x.classList.remove('active'));el.classList.add('active');if($("#selectedKeyPackage"))$("#selectedKeyPackage").textContent=name;updateOrderTotals()}
function updateOrderTotals(){
  const unit=parsePrice(selectedPkg?.[1]);
  const total=unit*Math.max(1,Number(qty||1));
  const balance=Number(currentUser?.balance||0);
  if($("#sumPrice")) $("#sumPrice").textContent=formatVnd(unit);
  if($("#sumQty")) $("#sumQty").textContent=String(qty);
  if($("#sumTotal")) $("#sumTotal").textContent=formatVnd(total);
  if($("#sumBalance")) $("#sumBalance").textContent=formatVnd(balance);
  if($("#sumRemain")){const el=$("#sumRemain");el.textContent=formatVnd(balance-total);el.style.color=(balance-total<0)?"#ff4d5f":"";}
  if($("#orderBalance")) $("#orderBalance").textContent=formatVnd(balance);
}
function changeQty(n){const min=Math.max(1,Number(DB.services.find(x=>x.id===selectedServiceId)?.minQuantity||1));qty=Math.max(min,Math.min(99999,qty+n));if($('#qtyInput'))$('#qtyInput').value=qty;updateOrderTotals()}
function setQty(v){const min=Math.max(1,Number(DB.services.find(x=>x.id===selectedServiceId)?.minQuantity||1));const parsed=Math.floor(Number(String(v||'').replace(/[^0-9]/g,'')));qty=Math.max(min,Math.min(99999,Number.isFinite(parsed)?parsed:min));if($('#qtyInput'))$('#qtyInput').value=qty;updateOrderTotals()}
async function submitOrder(id){try{if(!currentUser){closeModal();openLogin();toast("Vui lòng đăng nhập để thanh toán.",false);return}const s=DB.services.find(x=>x.id===id);const d=await api("/api/orders",{method:"POST",body:JSON.stringify({serviceId:id,contact:$("#ordContact")?.value||"",note:$("#ordNote")?.value||"",package:selectedPkg?.[0]||"",packagePrice:selectedPkg?.[1]||"",quantity:qty,credentialAccount:$("#credentialAccount")?.value||"",credentialPassword:$("#credentialPassword")?.value||"",customerKey:$("#customerKey")?.value||""})});currentUser=d.user||currentUser;updateBalanceUI();closeModal();if(d.downloadUrl){const label=isRegmouse(s)?"⬇ TẢI REG NGAY":"⬇ TẢI FILE NGAY";openModal(`<div class="purchase-success"><div class="success-icon">✓</div><div class="eyebrow">THANH TOÁN THÀNH CÔNG</div><h2>${esc(s?.name||"Sản phẩm")}</h2><p class="muted">Đơn đã thanh toán và file đã sẵn sàng.</p><a class="btn success" target="_blank" rel="noopener" href="${esc(d.downloadUrl)}">${label}</a><button class="btn secondary" style="margin-left:8px" onclick="closeModal();go('orders')">Xem đơn hàng</button></div>`)}else{toast(`Đã tạo đơn. Số dư còn ${formatVnd(d.balance||0)}.`);go("orders")}renderAll()}catch(e){toast(e.message,false)}}
function renderArticles(){$("#page-articles").innerHTML=`<div class="card panel" style="margin-bottom:14px"><div class="eyebrow">CSANGSTORE KNOWLEDGE</div><h2 style="margin:5px 0">Bài viết & hướng dẫn</h2><div class="muted">Tài liệu sử dụng, cài đặt và các lưu ý quan trọng khi nhận sản phẩm.</div></div><div class="grid">${DB.articles.map((a,i)=>`<article class="card article" onclick="openArticle('${esc(a.id)}')"><img class="article-thumb" src="${i===0?'/assets/article-list.png':'/assets/article-step-1.png'}"><div class="eyebrow">CÀI ĐẶT & SỬ DỤNG</div><h3>${esc(a.title)}</h3><p class="article-body">${esc(a.body).slice(0,260)}...</p>${a.downloadUrl?`<a class="btn" href="${esc(a.downloadUrl)}" target="_blank" rel="noopener" onclick="event.stopPropagation()">${esc(a.downloadLabel||'⬇ TẢI FILE')}</a>`:`<button class="btn secondary">Đọc hướng dẫn ↗</button>`}</article>`).join("")}</div>`}
function openArticle(id){const a=DB.articles.find(x=>x.id===id);const imgs=['/assets/article-step-1.png','/assets/article-step-2.png','/assets/article-step-3.png'];openModal(`<div class="modal-head"><span class="muted">← Quay lại danh sách bài viết</span><button class="close" onclick="closeModal()">×</button></div><article class="article-detail"><div class="eyebrow">CÀI ĐẶT & SỬ DỤNG</div><h2>${esc(a.title)}</h2><p class="muted">${esc(a.body)}</p>${a.downloadUrl?`<div class="notice"><b>File tải:</b><br><a class="btn" href="${esc(a.downloadUrl)}" target="_blank" rel="noopener">${esc(a.downloadLabel||'⬇ TẢI FILE')}</a></div>`:''}${id==='warranty'?'<div class="notice">⚠️ Vui lòng đọc kỹ chính sách bảo hành trước khi đặt dịch vụ.</div>':`<h3>Hướng dẫn tham khảo</h3>${imgs.map((im,i)=>`<div><p><b>Bước ${i+1}:</b> Thực hiện theo hình minh họa.</p><img src="${im}" alt="Bước ${i+1}"></div>`).join('')}`}</article>`)}
function renderWarranty(){const a=DB.articles.find(x=>x.id==="warranty");$("#page-warranty").innerHTML=`<div class="layout2"><article class="card article"><img class="article-cover" src="/assets/article-cover.png"><div class="eyebrow">CSANGSTORE • BẢO HÀNH</div><h2>CHÍNH SÁCH BẢO HÀNH & ĐIỀU KHOẢN SỬ DỤNG DỊCH VỤ 🔰</h2><div class="article-body">${esc(a?.body||"")}</div><hr><h3>Các gói tối ưu PC & Regedit</h3><div class="list">${DB.services.filter(s=>["Tối Ưu PC","Regedit"].includes(s.category)).map(s=>`<div class="row"><span>${esc(s.name)}</span><b class="price">${esc(s.price)}</b></div>`).join("")}</div></article><aside class="card panel"><h3>Liên hệ hỗ trợ</h3><div class="notice">Telegram: ${esc(DB.settings.supportTelegram)}<br>Zalo: ${esc(DB.settings.supportZalo)}<br><br>Thời gian hỗ trợ: theo tình trạng đơn.</div><br><button class="btn" onclick="go('contact')">Liên hệ CSKH</button></aside></div>`}
function renderContact(){
  const chat=`<div class="card panel chat-panel"><div class="section-title"><div><div class="eyebrow">LIVE SUPPORT</div><h2>Chat với Admin</h2></div><button class="btn secondary tiny" onclick="loadUserChat()">↻ Làm mới</button></div><div id="userChatMessages" class="chat-messages"><div class="empty">Đang tải tin nhắn...</div></div>${currentUser?`<div class="chat-compose"><textarea id="userChatInput" maxlength="2000" placeholder="Nhập tin nhắn cho admin..."></textarea><button class="btn" onclick="sendUserChat()">Gửi tin nhắn</button></div>`:`<div class="notice">Đăng nhập để chat trực tiếp với Admin.</div>`}</div>`;
  $("#page-contact").innerHTML=`<div class="layout2"><div class="card panel"><div class="eyebrow">CSANGSTORE SUPPORT</div><h2>Liên hệ CSKH</h2><p class="muted">Chat trực tiếp với admin hoặc dùng các kênh liên hệ bên dưới.</p><div class="list"><div class="row"><span>Telegram</span><a class="btn" href="https://t.me/csangmedia" target="_blank">${esc(DB.settings.supportTelegram)}</a></div><div class="row"><span>Zalo</span><a class="btn" href="https://zalo.me/${esc(DB.settings.supportZalo)}" target="_blank">${esc(DB.settings.supportZalo)}</a></div></div></div>${chat}</div>`;
  if(currentUser){loadUserChat();chatTimer=setInterval(loadUserChat,5000)}
}
async function loadUserChat(){if(!currentUser||!$("#userChatMessages"))return;try{const d=await api("/api/chat");const items=[...(d.messages||[])].reverse();$("#userChatMessages").innerHTML=items.length?items.map(m=>`<div class="chat-bubble ${m.sender==='user'?'mine':'admin'}"><small>${m.sender==='user'?'Bạn':'Admin'} • ${new Date(m.createdAt).toLocaleString('vi-VN')}</small><div>${esc(m.message)}</div></div>`).join(""):`<div class="empty">Chưa có tin nhắn. Hãy gửi lời chào cho Admin.</div>`;const box=$("#userChatMessages");box.scrollTop=box.scrollHeight}catch(e){}}
async function pollUserAdminNotifications(){
  if(!currentUser)return;
  try{
    const q=userLastAdminChatAt?`?since=${encodeURIComponent(userLastAdminChatAt)}`:'';
    const d=await api('/api/chat/notifications'+q);
    const items=d.messages||[];
    if(items.length){
      for(const m of items){toast(`Admin: ${m.message}`);if("Notification" in window && Notification.permission==='granted') new Notification('CSANGSTORE • Admin trả lời',{body:m.message});userLastAdminChatAt=m.createdAt;}
      localStorage.setItem('csang_user_last_admin_chat',userLastAdminChatAt);
      loadUserChat();
    }else if(!userLastAdminChatAt && d.latestAt){userLastAdminChatAt=d.latestAt;localStorage.setItem('csang_user_last_admin_chat',userLastAdminChatAt)}
  }catch(e){}
}
function startUserChatNotifications(){
  if(userNotifyTimer)clearInterval(userNotifyTimer);
  if("Notification" in window && Notification.permission==='default') Notification.requestPermission().catch(()=>{});
  pollUserAdminNotifications();
  userNotifyTimer=setInterval(pollUserAdminNotifications,4000);
}
function stopUserChatNotifications(){if(userNotifyTimer){clearInterval(userNotifyTimer);userNotifyTimer=null}}
async function sendUserChat(){const input=$("#userChatInput");const message=input?.value.trim();if(!message)return;try{await api("/api/chat",{method:"POST",body:JSON.stringify({message})});input.value="";await loadUserChat()}catch(e){toast(e.message,false)}}
function renderAccount(){if(!currentUser){$("#page-account").innerHTML=`<div class="card panel center"><div class="account-video-wrap"><video class="account-video" autoplay muted loop playsinline preload="metadata"><source src="/assets/csang-new-video.mp4" type="video/mp4"></video><div class="account-video-caption"><span>CSANGSTORE VN</span><small>WELCOME • SERVICE • SUPPORT</small></div></div><h2>Tài khoản CSANGSTORE</h2><p class="muted">Đăng nhập để xem tài khoản, đơn hàng và thông tin bảo mật.</p><button type="button" class="btn" onclick="openLogin()">Đăng nhập</button> <button type="button" class="btn secondary" onclick="openRegister()">Đăng ký</button></div>`;return}$("#page-account").innerHTML=`<div class="layout2"><div class="card panel"><div class="eyebrow">TÀI KHOẢN</div><h2>${esc(currentUser.username)}</h2><p class="muted">Quản lý thông tin tài khoản và số dư.</p><div class="balance-box account-balance"><span>SỐ DƯ</span><b>${formatVnd(currentUser.balance||0)}</b><button type="button" class="btn" onclick="go('topup')">Nạp tiền</button></div><div class="form-grid"><div class="field"><label>Số điện thoại</label><input id="profilePhone" value="${esc(currentUser.phone||"")}" placeholder="Số điện thoại"></div><div class="field"><label>Email</label><input id="profileEmail" type="email" value="${esc(currentUser.email||"")}" placeholder="email@example.com"></div></div><button type="button" class="btn" style="margin-top:12px" onclick="saveProfile()">💾 Lưu thông tin</button><br><button type="button" class="btn danger" style="margin-top:12px" onclick="logout()">Đăng xuất</button>${currentUser.role==="admin"?` <button type="button" class="btn" onclick="openAdmin()">Admin Dashboard</button>`:""}</div><div class="card panel"><h3>🔐 Tài khoản & bảo mật</h3><div class="notice">Đổi mật khẩu ngay tại đây. Mật khẩu được băm trên server và không hiển thị lại.</div><div class="form-grid" style="margin-top:14px"><div class="field"><label>Mật khẩu hiện tại</label><input id="oldPassword" type="password" autocomplete="current-password" placeholder="Nhập mật khẩu hiện tại"></div><div class="field"><label>Mật khẩu mới</label><input id="newPassword" type="password" autocomplete="new-password" placeholder="Tối thiểu 6 ký tự"></div><div class="field full"><label>Nhập lại mật khẩu mới</label><input id="confirmPassword" type="password" autocomplete="new-password" placeholder="Nhập lại mật khẩu mới"></div></div><button type="button" class="btn success" style="margin-top:10px" onclick="changePassword()">🔐 Đổi mật khẩu</button><div class="notice" style="margin-top:12px">Sau khi đổi mật khẩu, hãy đăng nhập lại nếu cần để làm mới phiên.</div></div></div>`}
async function saveProfile(){const phone=$("#profilePhone")?.value.trim()||"",email=$("#profileEmail")?.value.trim()||"";try{const d=await api('/api/profile',{method:'POST',body:JSON.stringify({phone,email})});currentUser=d.user||currentUser;updateBalanceUI();renderAccount();toast('Đã lưu thông tin tài khoản.')}catch(e){toast(e.message,false)}}

let topupQrTimer=null;
async function updateTopupQr(){
  const amount=Math.floor(Number($("#qrAmount")?.value||0));
  const box=$("#qrPreview"), img=$("#dynamicQr"), content=$("#qrContent");
  if(!box||!img||!content)return;
  if(!amount || amount<1000){
    box.style.display="none";
    if(content) content.value="";
    return;
  }
  try{
    const d=await api(`/api/topup/qr?amount=${encodeURIComponent(amount)}`);
    if($("#qrAmount")?.value && Math.floor(Number($("#qrAmount").value))===amount){
      img.src=d.qrUrl;
      content.value=d.content;
      $("#qrAccountName").textContent=d.accountName||"";
      box.style.display="";
    }
  }catch(e){
    box.style.display="none";
    toast(e.message||"Không tạo được QR.",false);
  }
}
function renderTopup(){
  if(!currentUser){
    $("#page-topup").innerHTML=`<div class="card panel center"><h2>Nạp tiền</h2><p class="muted">Đăng nhập để nạp tiền vào số dư.</p><button type="button" class="btn" onclick="openLogin()">Đăng nhập</button></div>`;
    return;
  }
  const recent=Array.isArray(DB.topupHistory)?DB.topupHistory:[];
  $("#page-topup").innerHTML=`<div class="section-title"><div><div class="eyebrow">CSANGSTORE VN</div><h2>Nạp tiền</h2><div class="muted">Số dư hiện tại: <b class="price">${formatVnd(currentUser.balance||0)}</b></div></div></div>
  <div class="layout2">
    <div class="card panel">
      <div class="topup-tabs"><button type="button" class="topup-tab active">🏦 Chuyển khoản / QR</button><button type="button" class="topup-tab" onclick="openCardTopup()">💳 Nạp bằng mã</button></div>
      <div class="notice" style="margin-top:12px">${esc(DB.settings.topupNote||"Nhập số tiền, hệ thống sẽ tự tạo nội dung và QR đúng số tiền.")}</div>
      <div class="field" style="margin-top:14px"><label>SỐ TIỀN MUỐN NẠP</label><input id="qrAmount" type="number" min="1000" step="1000" inputmode="numeric" placeholder="Ví dụ 100000"></div>
      <div id="qrPreview" class="qr-payment-box" style="display:none;margin-top:14px">
        <div class="center"><img id="dynamicQr" class="qr" src="" alt="QR chuyển khoản"></div>
        <div class="qr-payment-info">
          <div><span>Người nhận</span><b id="qrAccountName">PHAM KHANH HUNG</b></div>
          <div><span>Số tiền</span><b id="qrAmountPreview">Tự động</b></div>
          <div class="field" style="margin-top:10px"><label>NỘI DUNG CHUYỂN KHOẢN</label><input id="qrContent" readonly></div>
          <div class="field" style="margin-top:10px"><label>MÃ GIAO DỊCH</label><input id="qrTransactionCode" autocomplete="off" placeholder="Nhập mã giao dịch sau khi chuyển khoản"></div>
        </div>
      </div>
      <button type="button" class="btn success" style="margin-top:12px;width:100%" onclick="submitTopup('bank_qr')">➜ Gửi yêu cầu nạp</button>
      <div class="notice" style="margin-top:12px">Quét đúng QR được tạo theo số tiền bạn nhập. Sau khi chuyển khoản, bấm <b>Gửi yêu cầu nạp</b>; Admin sẽ đối soát giao dịch trước khi cộng số dư.</div>
    </div>
    <div class="card panel"><div class="section-title" style="margin:0"><div><h3 style="margin:0">Lịch sử nạp tiền</h3><p class="muted">Lịch sử được lưu trên máy chủ theo tài khoản của bạn, nên đăng xuất/đăng nhập lại vẫn còn.</p></div><span class="pill">SERVER</span></div><div style="margin-top:16px">${recent.length?recent.map(x=>`<div class="row"><span>${esc(x.method==='card'?'Mã nạp':'Chuyển khoản')} • ${esc(x.reference||x.provider||'')} • ${esc(x.createdAt?new Date(x.createdAt).toLocaleString('vi-VN'):'')}</span><b>${formatVnd(x.amount)} • ${esc(x.status||'pending')}</b></div>`).join(''):'<div class="empty">Chưa có yêu cầu nạp.</div>'}</div></div>
  </div>`;
  const amountInput=$("#qrAmount");
  amountInput?.addEventListener("input",()=>{
    const amount=Math.floor(Number(amountInput.value||0));
    const preview=$("#qrAmountPreview");
    if(preview) preview.textContent=amount>=1000?formatVnd(amount):"Tự động";
    clearTimeout(topupQrTimer);
    topupQrTimer=setTimeout(updateTopupQr,250);
  });
}
async function submitTopup(method){
  const amount=Math.floor(Number($("#qrAmount")?.value||0));
  const reference=$("#qrTransactionCode")?.value.trim()||'';
  const qrContent=$("#qrContent")?.value.trim()||'';
  if(amount<1000){toast('Nhập số tiền tối thiểu 1.000đ.',false);return}
  if(!qrContent){toast('Hãy nhập số tiền để hệ thống tạo QR và nội dung chuyển khoản.',false);return}
  if(!reference){toast('Vui lòng nhập mã giao dịch sau khi chuyển khoản.',false);return}
  try{
    await api('/api/topup',{method:'POST',body:JSON.stringify({method,amount,reference,qrContent})});
    toast('Đã gửi yêu cầu nạp. Admin sẽ đối soát và cộng tiền.');
    await refreshTopupHistory();
  }catch(e){toast(e.message,false)}
}
async function refreshTopupHistory(){try{const d=await api('/api/topup');DB.topupHistory=d.requests||[];renderTopup()}catch(e){}}

function openCardTopup(){
  openModal(`<div class="modal-head"><div><div class="eyebrow">CSANGSTORE VN</div><h3>💳 Nạp thẻ cào</h3></div><button type="button" class="close" onclick="closeModal()">×</button></div>
  <div class="notice">Chọn đúng loại thẻ và mệnh giá, nhập Serial + Mã thẻ. Yêu cầu sẽ gửi Admin duyệt; hệ thống không tự cộng tiền trước khi Admin kiểm tra.</div>
  <div class="form-grid" style="margin-top:14px">
    <div class="field"><label>NHÀ MẠNG / LOẠI THẺ</label><select id="cardProvider"><option value="Viettel">Viettel</option><option value="Vinaphone">Vinaphone</option><option value="Mobifone">Mobifone</option><option value="Zing">Zing</option><option value="Garena">Garena</option></select></div>
    <div class="field"><label>MỆNH GIÁ THẺ</label><select id="cardFaceValue"><option value="10000">10.000đ</option><option value="20000">20.000đ</option><option value="50000">50.000đ</option><option value="100000">100.000đ</option><option value="200000">200.000đ</option><option value="500000">500.000đ</option></select></div>
    <div class="field"><label>SERIAL</label><input id="cardSerial" inputmode="text" autocomplete="off" maxlength="30" placeholder="Nhập serial thẻ"></div>
    <div class="field"><label>MÃ THẺ</label><input id="cardCode" inputmode="text" autocomplete="off" maxlength="30" placeholder="Nhập mã thẻ"></div>
  </div>
  <div class="card-fee-box" style="margin-top:14px;padding:14px;border:1px solid var(--line);border-radius:14px;background:rgba(255,255,255,.03)">
    <div class="summary-row"><span>Mệnh giá</span><b id="cardFacePreview" class="price">10.000đ</b></div>
    <div class="summary-row"><span>Số tiền thực nhận</span><b id="cardNetAmount" class="price">8.350đ</b></div>
    <div class="summary-row"><span>Phí</span><b id="cardFeeText">16,5%</b></div>
  </div>
  <div class="notice" style="margin-top:12px">Thông tin thẻ được mã hóa khi lưu. Admin có thể xem đầy đủ Serial/Mã thẻ trong khu vực duyệt nạp.</div>
  <button type="button" class="btn success" style="width:100%;margin-top:12px" onclick="submitCardTopup()">📨 Gửi thẻ cho Admin duyệt</button>`);
  $("#cardFaceValue")?.addEventListener("change",updateCardNetAmount);
  updateCardNetAmount();
}
function updateCardNetAmount(){
  const face=Number($("#cardFaceValue")?.value||0);
  const feeRate=Number(DB?.settings?.cardFeeRate??16.5);
  const net=Math.max(0,Math.floor(face*(1-feeRate/100)));
  if($("#cardFacePreview")) $("#cardFacePreview").textContent=formatVnd(face);
  if($("#cardNetAmount")) $("#cardNetAmount").textContent=formatVnd(net);
  if($("#cardFeeText")) $("#cardFeeText").textContent=String(feeRate).replace('.',',')+'%';
}
async function submitCardTopup(){
  const provider=$("#cardProvider")?.value||'';
  const faceValue=Number($("#cardFaceValue")?.value||0);
  const serial=$("#cardSerial")?.value.trim()||'';
  const code=$("#cardCode")?.value.trim()||'';
  const feeRate=Number(DB?.settings?.cardFeeRate??16.5);
  const amount=Math.max(0,Math.floor(faceValue*(1-feeRate/100)));
  if(!provider||!faceValue){toast('Vui lòng chọn nhà mạng và mệnh giá.',false);return}
  if(!/^[A-Za-z0-9]{6,30}$/.test(serial)){toast('Serial thẻ phải gồm 6-30 ký tự chữ/số.',false);return}
  if(!/^[A-Za-z0-9]{6,30}$/.test(code)){toast('Mã thẻ phải gồm 6-30 ký tự chữ/số.',false);return}
  if(serial.toUpperCase()===code.toUpperCase()){toast('Serial và mã thẻ không được giống nhau.',false);return}
  try{
    await api('/api/topup',{method:'POST',body:JSON.stringify({method:'card',amount,faceValue,feeRate,provider,serial,code,reference:`CARD-${Date.now()}`})});
    toast('Đã gửi thẻ cho Admin duyệt. Chưa cộng số dư cho đến khi được duyệt.');
    closeModal(); await refreshTopupHistory();
  }catch(e){toast(e.message,false)}
}

async function changePassword(){const oldPassword=$("#oldPassword")?.value||'',newPassword=$("#newPassword")?.value||'',confirmPassword=$("#confirmPassword")?.value||'';if(newPassword.length<6){toast('Mật khẩu mới phải có ít nhất 6 ký tự.',false);return}if(newPassword!==confirmPassword){toast('Mật khẩu nhập lại không khớp.',false);return}try{await api('/api/change-password',{method:'POST',body:JSON.stringify({oldPassword,newPassword})});toast('Đổi mật khẩu thành công.');$("#oldPassword").value=$("#newPassword").value=$("#confirmPassword").value=''}catch(e){toast(e.message,false)}}
function renderOrders(){if(!currentUser){$("#page-orders").innerHTML=`<div class="card empty">Bạn chưa đăng nhập.</div>`;return}$("#page-orders").innerHTML=`<div class="section-title"><div><h2>Đơn hàng của tôi</h2><div class="muted">Regmouse đã thanh toán sẽ có nút tải REG ngay tại đây.</div></div><button class="btn secondary" onclick="go('services')">Mua thêm</button></div><div id="ordersBox" class="list"><div class="card empty">Đang tải...</div></div>`;api("/api/orders").then(d=>{const mine=d.orders;$("#ordersBox").innerHTML=mine.length?mine.map(o=>{const isReg=/regmouse/i.test(o.serviceName||"")&&["approved","processing","completed","paid_balance"].includes(o.status);return `<div class="row"><div><b>${esc(o.serviceName)}</b><small>${esc(o.package||"")} • ${esc(o.createdAt)}</small></div><div style="text-align:right"><span class="pill">${esc(o.status)}</span><b>${esc(o.price)}</b>${isReg?`<br><a class="btn tiny success" style="margin-top:6px;display:inline-block" href="/api/orders/${encodeURIComponent(o.id)}/reg">⬇ TẢI REG</a>`:""}</div></div>`}).join(""):`<div class="card empty">Chưa có đơn hàng.</div>`}).catch(()=>{$("#ordersBox").innerHTML=`<div class="card empty">Không tải được đơn.</div>`})}
function renderDownloads(){
  const raw=DB.downloads||[];
  // Loại bản ghi trùng, giữ lại mục tải đầu tiên theo id.
  const seen=new Set();
  const gallery=raw.filter(d=>{if(seen.has(d.id))return false;seen.add(d.id);return true;});
  const social=[['/assets/facebook.svg','Facebook'],['/assets/instagram.svg','Instagram'],['/assets/tiktok.svg','TikTok'],['/assets/zalo.svg','Zalo'],['/assets/ff.svg','FF / Free Fire'],['/assets/pc.svg','Tối Ưu PC / Regedit']];$("#page-downloads").innerHTML=`<div class="section-title"><div><h2>CSANGSTORE • Tải xuống</h2><div class="muted">Tài nguyên, trình giả lập, FF V7A và các file shop cung cấp.</div></div></div><div class="download-grid">${gallery.map(d=>`<div class="card download"><img src="${esc(d.image||imgFor({category:'PC Game'}))}" alt="${esc(d.name)}"><div class="download-body"><div class="meta"><div><b>${esc(d.name)}</b><small>${esc(d.description||'')}</small></div></div>${d.url&&d.url!=='#'?`<a class="btn" style="display:inline-block;margin-top:12px" href="${esc(d.url)}" target="_blank" rel="noopener">TẢI XUỐNG</a>`:`<span class="muted" style="display:inline-block;margin-top:12px">Ảnh tham khảo</span>`}</div></div>`).join('')}</div><div class="section-title"><div><h2>Ảnh dịch vụ</h2><div class="muted">Facebook, Instagram, TikTok, Zalo và PC được hiển thị bằng icon riêng.</div></div></div><div class="download-grid">${social.map(g=>`<div class="card download"><img src="${g[0]}" alt="${esc(g[1])}"><div class="download-body"><b>${esc(g[1])}</b></div></div>`).join('')}</div>`}
function openLogin(){playMusic();openModal(`<div class="auth-box"><div class="auth-video-wrap"><video class="auth-video" autoplay muted loop playsinline preload="metadata"><source src="/assets/csang-new-video.mp4" type="video/mp4"></video><div class="auth-video-overlay"><span>CSANGVN</span><small>WELCOME BACK</small></div></div><div class="welcome-logo">CS</div><div class="eyebrow">CSANGSTORE VN</div><h2>Đăng nhập</h2><p class="muted">Chào mừng bạn trở lại CSANGSTORE.</p><div class="auth-form"><div class="field"><label>Tên đăng nhập</label><input id="loginUser" autocomplete="username" placeholder="Nhập tên đăng nhập"></div><div class="field"><label>Mật khẩu</label><input id="loginPass" type="password" autocomplete="current-password" placeholder="••••••••"></div><button class="btn" style="width:100%" onclick="login()">✓ Xác nhận đăng nhập</button></div><p class="muted center">Chưa có tài khoản? <button class="link-btn" onclick="openRegister()">Đăng ký</button></p></div>`);setTimeout(()=>{$("#loginUser")?.focus();$("#loginPass")?.addEventListener("keydown",e=>{if(e.key==='Enter'){e.preventDefault();login()}})},30)}
function openRegister(){playMusic();window.regCaptchaId="";window.regTurnstileToken="";openModal(`<div class="auth-box"><div class="welcome-logo">CS</div><div class="eyebrow">CSANGSTORE VN</div><h2>Đăng ký</h2><p class="muted">Tạo tài khoản để mua dịch vụ và theo dõi đơn.</p><div class="auth-form"><div class="field"><label>Tên đăng nhập</label><input id="regUser" autocomplete="username" placeholder="username"></div><div class="field"><label>Số điện thoại <span class="muted">(không bắt buộc)</span></label><input id="regPhone" placeholder="Ví dụ: 0987030092"></div><div class="field"><label>Email <span class="muted">(không bắt buộc)</span></label><input id="regEmail" type="email" placeholder="you@email.com"></div><div class="field"><label>Mật khẩu</label><input id="regPass" type="password" autocomplete="new-password" placeholder="••••••••"></div><div class="field"><label>Xác nhận mật khẩu</label><input id="regPass2" type="password" autocomplete="new-password" placeholder="••••••••"></div><div class="field"><label>Kiểm tra chống bot</label><div id="botChallenge" class="captcha-box"><span id="captchaQuestion">Đang kiểm tra bảo mật...</span></div></div><button class="btn" style="width:100%" onclick="register()">Đăng ký →</button></div><p class="muted center">Đã có tài khoản? <button class="link-btn" onclick="openLogin()">Đăng nhập</button></p></div>`);setupRegisterBotCheck()}
async function loadCaptcha(){try{const d=await api('/api/captcha');window.regCaptchaId=d.id;$("#captchaQuestion").textContent=d.question;$("#regCaptcha")?.focus()}catch(e){if($("#captchaQuestion"))$("#captchaQuestion").textContent='Không tải được kiểm tra chống bot';toast('Không tải được kiểm tra chống bot. Hãy thử mở lại đăng ký.',false)}}
function loadTurnstileScript(){return new Promise((resolve,reject)=>{if(window.turnstile)return resolve();const existing=document.querySelector('script[data-csang-turnstile]');if(existing){existing.addEventListener('load',resolve,{once:true});existing.addEventListener('error',()=>reject(new Error('Không tải được Cloudflare Turnstile')),{once:true});return}const script=document.createElement('script');script.src='https://challenges.cloudflare.com/turnstile/v0/api.js?render=explicit';script.async=true;script.defer=true;script.dataset.csangTurnstile='1';script.onload=resolve;script.onerror=()=>reject(new Error('Không tải được Cloudflare Turnstile'));document.head.appendChild(script)})}
async function setupRegisterBotCheck(){try{const cfg=await api('/api/security-config');const wrap=$("#botChallenge");if(!wrap)return;if(cfg.turnstileEnabled&&cfg.turnstileSiteKey){wrap.innerHTML='<div id="turnstileWidget"></div><small class="muted">Cloudflare Turnstile đang bảo vệ biểu mẫu đăng ký.</small>';await loadTurnstileScript();if(window.turnstile&&$("#turnstileWidget")){window.regTurnstileWidget=turnstile.render('#turnstileWidget',{sitekey:cfg.turnstileSiteKey,theme:'dark',callback:t=>{window.regTurnstileToken=t},'expired-callback':()=>{window.regTurnstileToken=''},'error-callback':()=>{window.regTurnstileToken='';toast('Cloudflare Turnstile gặp lỗi. Hãy tải lại kiểm tra.',false)}})}}else{wrap.innerHTML='<div class="captcha-row"><span id="captchaQuestion">Đang tải...</span><button type="button" class="captcha-refresh" onclick="loadCaptcha()" title="Đổi phép tính">↻</button></div><input id="regCaptcha" inputmode="numeric" autocomplete="off" placeholder="Nhập đáp án">';await loadCaptcha()}}catch(e){const wrap=$("#botChallenge");if(wrap){wrap.innerHTML='<div class="captcha-row"><span id="captchaQuestion">Đang tải...</span><button type="button" class="captcha-refresh" onclick="loadCaptcha()">↻</button></div><input id="regCaptcha" inputmode="numeric" autocomplete="off" placeholder="Nhập đáp án">';await loadCaptcha().catch(()=>{})}}}
async function login(){try{const d=await api("/api/login",{method:"POST",body:JSON.stringify({username:$("#loginUser").value,password:$("#loginPass").value})});currentUser=d.user;closeModal();playMusic();toast("Đăng nhập thành công.");renderAll()}catch(e){toast(e.message,false)}}
async function register(){try{if($("#regPass").value!==$("#regPass2").value)throw Error("Mật khẩu xác nhận không khớp.");const d=await api("/api/register",{method:"POST",body:JSON.stringify({username:$("#regUser").value,password:$("#regPass").value,phone:$("#regPhone").value,email:$("#regEmail").value,captchaId:window.regCaptchaId,captchaAnswer:$("#regCaptcha")?.value||"",turnstileToken:window.regTurnstileToken||""})});currentUser=d.user;closeModal();toast("Đăng ký thành công.");renderAll()}catch(e){toast(e.message,false);if(/chống bot|Cloudflare/i.test(e.message||'')){if(window.regTurnstileWidget&&window.turnstile){try{turnstile.reset(window.regTurnstileWidget)}catch{}}else{loadCaptcha().catch(()=>{})}}}}
async function logout(){await api("/api/logout",{method:"POST"});currentUser=null;toast("Đã đăng xuất.");renderAll()}
function openModal(html){$("#modal").innerHTML=`<div class="modal-box">${html}</div>`;$("#modal").classList.add("open")}
function closeModal(){$("#modal").classList.remove("open");$("#modal").innerHTML=""}
function showWelcome(){openModal(`<div class="welcome-box"><img class="welcome-image" src="/assets/welcome-ref.png" alt="CSANGSTORE VN"><div class="eyebrow">CSANGSTORE VN</div><h2>Chào mừng bạn đến với CSANGSTORE VN</h2><p>Rất vui được đón tiếp bạn. Đây là không gian để bạn theo dõi sản phẩm, dịch vụ và kết nối với đội ngũ CSKH.</p><div class="welcome-list"><div><b>Khám phá sản phẩm</b><span>Xem thông tin, đánh giá và hướng dẫn trước khi liên hệ nhận sản phẩm.</span></div><div><b>Nhận sản phẩm bằng mã</b><span>Khi có mã, nhập tại Dashboard để kiểm tra key, link tải và video hướng dẫn.</span></div><div><b>Cần hỗ trợ?</b><span>Liên hệ Telegram @csangmedia hoặc Zalo 0987030092.</span></div></div><div class="actions" style="justify-content:flex-end"><button class="btn secondary" onclick="closeModal()">Bắt đầu khám phá</button><button class="btn" onclick="closeModal();go('contact')">Liên hệ Support</button></div></div>`)}
function toggleMusic(){const a=$("#bgMusic");if(a.paused)playMusic();else{a.pause();updateMusicState(false)}}
function playMusic(){const a=$("#bgMusic");a.volume=.35;a.play().then(()=>updateMusicState(true)).catch(()=>updateMusicState(false))}
function updateMusicState(on){const el=$("#musicState");if(el)el.textContent=on?"Đang phát":"Tắt";$("#musicBtn").textContent=on?"♫":"♪"}
function setTheme(t){theme=t;applyTheme();if(DB?.settings)DB.settings.theme=t;if(currentPage==="home")renderHome();if(currentUser?.role==="admin")api("/api/admin/save",{method:"POST",body:JSON.stringify({settings:{theme:t}})}).catch(()=>{});toast("Đã đổi màu giao diện.")}
function esc(v){return String(v??"").replace(/[&<>"']/g,m=>({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#039;"}[m]))}
async function openAdmin(){try{const d=await api("/api/admin/data");const a=d.analytics||{};const money=n=>Number(n||0).toLocaleString("vi-VN")+"đ";const visits=(d.visits||[]).slice(0,80);const orders=(d.orders||[]).slice(0,80);const topups=(d.topupRequests||[]).slice(0,80);openModal(`<div class="modal-head"><div><div class="eyebrow">ADMIN • CSANGSTORE VN</div><h3>Quản trị & theo dõi website</h3></div><button class="close" onclick="closeModal()">×</button></div><div class="admin-stats"><div class="card panel"><span class="muted">Người dùng</span><b>${a.users||0}</b></div><div class="card panel"><span class="muted">Lượt truy cập</span><b>${a.visits||0}</b></div><div class="card panel"><span class="muted">Khách duy nhất</span><b>${a.uniqueVisitors||0}</b></div><div class="card panel"><span class="muted">Hôm nay</span><b>${a.todayVisits||0}</b></div><div class="card panel"><span class="muted">Đơn hàng</span><b>${a.orders||0}</b></div><div class="card panel"><span class="muted">Doanh thu</span><b>${money(a.revenue)}</b></div></div><div class="card panel admin-area full-admin"><h4>➕ Thêm tài khoản / cộng tiền</h4><div class="admin-inline"><input id="newAdminUser" placeholder="username"><input id="newAdminPass" type="password" placeholder="mật khẩu"><input id="newAdminBalance" type="number" placeholder="số dư"><button class="btn" onclick="adminCreateUser()">Tạo user</button></div><p class="muted">Có thể cộng tiền trực tiếp bằng ô số dư ở bảng bên dưới.</p></div><div class="card panel admin-area full-admin"><h4>👥 Tài khoản khách</h4><div class="admin-table-wrap"><table class="admin-table"><thead><tr><th>User</th><th>Điện thoại</th><th>Email</th><th>Số dư</th><th>Thao tác</th></tr></thead><tbody>${(d.users||[]).map(u=>`<tr><td>${esc(u.username)}</td><td>${esc(u.phone||'')}</td><td>${esc(u.email||'')}</td><td><input class="admin-balance-input" id="bal-${esc(u.username)}" type="number" value="${Number(u.balance||0)}"></td><td><button class="btn tiny" onclick="adminSetBalance('${esc(u.username)}')">Cộng/đặt số dư</button> <button class="btn danger tiny" onclick="adminDeleteUser('${esc(u.username)}')">Xóa</button></td></tr>`).join('')||`<tr><td colspan="5">Chưa có user.</td></tr>`}</tbody></table></div></div><div class="card panel admin-area full-admin"><h4>🛒 Duyệt đơn hàng</h4><div class="admin-table-wrap"><table class="admin-table"><thead><tr><th>Thời gian</th><th>User</th><th>Dịch vụ</th><th>Gói</th><th>SL</th><th>Tiền</th><th>Trạng thái</th><th>Thao tác</th></tr></thead><tbody>${orders.length?orders.map(o=>`<tr><td>${esc(new Date(o.createdAt).toLocaleString('vi-VN'))}</td><td>${esc(o.username)}</td><td>${esc(o.serviceName)}</td><td>${esc(o.package||'')}</td><td>${Number(o.quantity||1)}</td><td>${money(o.total)}</td><td>${esc(o.status||'')}</td><td>${o.status==='pending_admin'?`<button class="btn tiny" onclick="adminOrder('${o.id}','approve')">Duyệt</button> <button class="btn danger tiny" onclick="adminOrder('${o.id}','reject')">Từ chối</button>`:'—'}</td></tr>`).join(''):`<tr><td colspan="8">Chưa có đơn hàng.</td></tr>`}</tbody></table></div></div><div class="card panel admin-area full-admin"><h4>💳 Duyệt nạp tiền</h4><div class="admin-table-wrap"><table class="admin-table"><thead><tr><th>Thời gian</th><th>User</th><th>Phương thức</th><th>Nhà mạng</th><th>Mệnh giá</th><th>Serial</th><th>Mã thẻ</th><th>Trạng thái</th><th>Thao tác</th></tr></thead><tbody>${topups.length?topups.map(t=>`<tr><td>${esc(new Date(t.createdAt).toLocaleString('vi-VN'))}</td><td>${esc(t.username)}</td><td>${esc(t.method)}</td><td>${esc(t.provider||'')}</td><td>${money(t.amount)}</td><td>${esc(t.serial||'')}</td><td>${esc(t.status)}</td><td>${t.status==='pending'?`<button class="btn tiny" onclick="adminTopup('${t.id}','approve')">Duyệt + tiền</button> <button class="btn danger tiny" onclick="adminTopup('${t.id}','reject')">Từ chối</button>`:'—'}</td></tr>`).join(''):`<tr><td colspan="8">Chưa có yêu cầu nạp.</td></tr>`}</tbody></table></div></div><div class="card panel admin-area full-admin"><h4>👁️ Người truy cập</h4><div class="admin-table-wrap"><table class="admin-table"><thead><tr><th>Thời gian</th><th>Tài khoản</th><th>Vai trò</th><th>IP</th><th>Trang</th><th>Thiết bị</th></tr></thead><tbody>${visits.length?visits.map(v=>`<tr><td>${esc(new Date(v.at).toLocaleString('vi-VN'))}</td><td>${esc(v.username||'Khách')}</td><td>${esc(v.role||'guest')}</td><td>${esc(v.ip||'')}</td><td>${esc(v.path||'/')}</td><td title="${esc(v.userAgent||'')}">${esc((v.userAgent||'').slice(0,70))}</td></tr>`).join(''):`<tr><td colspan="6">Chưa có lượt truy cập.</td></tr>`}</tbody></table></div></div><div class="card panel admin-area"><h4>Cài đặt JSON</h4><textarea id="adminSettings">${esc(JSON.stringify(d.settings,null,2))}</textarea></div><div class="card panel admin-area"><h4>Dịch vụ JSON</h4><textarea id="adminServices">${esc(JSON.stringify(d.services,null,2))}</textarea></div><div class="card panel admin-area"><h4>Tải xuống JSON</h4><textarea id="adminDownloads">${esc(JSON.stringify(d.downloads,null,2))}</textarea></div><div class="card panel admin-area"><h4>Bài viết JSON</h4><textarea id="adminArticles">${esc(JSON.stringify(d.articles,null,2))}</textarea></div><div class="actions"><button class="btn success" onclick="saveAdmin()">Lưu thay đổi lên server</button><button class="btn secondary" onclick="closeModal();setTimeout(openAdmin,120)">Làm mới</button></div>`)}catch(e){toast(e.message,false)} }
async function adminSetBalance(username){try{const v=Number(document.getElementById('bal-'+username)?.value||0);await api('/api/admin/user/action',{method:'POST',body:JSON.stringify({action:'balance',username,balance:v})});toast('Đã cập nhật số dư.');closeModal();setTimeout(openAdmin,120)}catch(e){toast(e.message,false)}}
async function adminCreateUser(){try{const username=$('#newAdminUser').value.trim(),password=$('#newAdminPass').value,balance=Number($('#newAdminBalance').value||0);await api('/api/admin/user/action',{method:'POST',body:JSON.stringify({action:'create',username,password,balance})});toast('Đã tạo tài khoản.');closeModal();setTimeout(openAdmin,120)}catch(e){toast(e.message,false)}}
async function adminDeleteUser(username){if(!confirm('Xóa tài khoản '+username+'?'))return;try{await api('/api/admin/user/action',{method:'POST',body:JSON.stringify({action:'delete',username})});toast('Đã xóa tài khoản.');closeModal();setTimeout(openAdmin,120)}catch(e){toast(e.message,false)}}
async function adminOrder(id,action){try{await api('/api/admin/orders/action',{method:'POST',body:JSON.stringify({id,action})});toast(action==='approve'?'Đã duyệt đơn và trừ số dư khách.':'Đã từ chối đơn.');closeModal();setTimeout(openAdmin,120)}catch(e){toast(e.message,false)}}
async function adminTopup(id,action){try{await api('/api/admin/topup/action',{method:'POST',body:JSON.stringify({id,action})});toast(action==='approve'?'Đã duyệt nạp và cộng số dư.':'Đã từ chối yêu cầu nạp.');closeModal();setTimeout(openAdmin,120)}catch(e){toast(e.message,false)}}
async function saveAdmin(){try{const payload={settings:JSON.parse($('#adminSettings').value),services:JSON.parse($('#adminServices').value),downloads:JSON.parse($('#adminDownloads').value),articles:JSON.parse($('#adminArticles').value)};await api('/api/admin/save',{method:'POST',body:JSON.stringify(payload)});closeModal();await bootstrap();toast('Đã lưu dịch vụ, tải xuống, bài viết và cài đặt lên server.')}catch(e){toast('JSON không hợp lệ hoặc không có quyền admin: '+e.message,false)}}

/* ===== ADMIN FRONT / DASHBOARD ===== */
let adminData=null, adminTab="dashboard";

function adminMoney(n){return Number(n||0).toLocaleString("vi-VN")+"đ"}
function adminStatusLabel(s){
  const map={pending_admin:"Chờ duyệt",approved:"Đã duyệt",processing:"Đang xử lý",completed:"Hoàn thành",rejected:"Từ chối",cancelled:"Đã hủy",paid_balance:"Đã thanh toán"};
  return map[s]||s||"—";
}
function adminStatusClass(s){
  if(["approved","completed","paid_balance"].includes(s)) return "ok";
  if(["rejected","cancelled"].includes(s)) return "bad";
  if(["processing"].includes(s)) return "work";
  return "wait";
}
function adminEscape(v){return esc(v)}
function adminLayout(content){
  document.body.classList.add("admin-screen");
  document.querySelector(".topbar")?.remove();
  document.querySelector(".sidebar")?.remove();
  document.querySelector(".main")?.remove();
  let modal=$("#modal");
  if(!modal){modal=document.createElement("div");modal.className="modal";modal.id="modal";document.body.append(modal)}
  let root=$("#adminRoot");
  if(!root){root=document.createElement("div");root.id="adminRoot";document.body.append(root)}
  root.innerHTML=content;
}
function adminLoginScreen(error=""){ theme=theme||"blue"; applyTheme();
  adminLayout(`<div class="admin-login-page">
    <div class="admin-login-glow"></div>
    <div class="admin-login-card">
      <div class="admin-login-logo">CS</div>
      <div class="eyebrow">CSANGSTORE • ADMIN PANEL</div>
      <h1>Đăng nhập quản trị</h1>
      <p class="muted">Khu vực quản trị riêng. Vui lòng xác thực tài khoản Admin trước khi vào bảng điều khiển.</p>
      ${error?`<div class="admin-error">${adminEscape(error)}</div>`:""}
      <div class="field"><label>Tên Admin</label><input id="adminLoginUser" autocomplete="username" value="csang" placeholder="Tên đăng nhập"></div>
      <div class="field"><label>Mật khẩu</label><input id="adminLoginPass" type="password" autocomplete="current-password" placeholder="Mật khẩu"></div>
      <button class="btn admin-login-btn" onclick="adminLogin()">Đăng nhập Admin →</button>
      <button class="admin-back-btn" onclick="location.href='/'">← Quay lại cửa hàng</button>
    </div>
  </div>`);
  setTimeout(()=>$("#adminLoginPass")?.focus(),50);
}
async function adminLogin(){
  try{
    const username=$("#adminLoginUser")?.value.trim(), password=$("#adminLoginPass")?.value||"";
    const d=await api("/api/login",{method:"POST",body:JSON.stringify({username,password})});
    if(d.user?.role!=="admin") throw new Error("Tài khoản này không có quyền Admin.");
    currentUser=d.user;
    await loadAdminData();
    startAdminChatNotifications();
    adminTab="dashboard";
    renderAdminDashboard();
  }catch(e){adminLoginScreen(e.message)}
}
async function loadAdminData(){
  adminData=await api("/api/admin/data");
  return adminData;
}
function adminNavButton(tab,icon,label){
  return `<button class="admin-nav ${adminTab===tab?"active":""}" onclick="adminGo('${tab}')"><span>${icon}</span>${label}</button>`;
}
function adminGo(tab){adminTab=tab;renderAdminDashboard()}
function adminShell(body){
  const a=adminData?.analytics||{};
  const pendingOrders=(adminData?.orders||[]).filter(o=>o.status==="pending_admin").length;
  const pendingTopups=(adminData?.topupRequests||[]).filter(o=>o.status==="pending").length;
  return `<div class="admin-app">
    <aside class="admin-sidebar">
      <div class="admin-brand"><span>CS</span><div><b>CSANGSTORE</b><small>ADMIN PANEL</small></div></div>
      <div class="admin-nav-title">TỔNG QUAN</div>
      ${adminNavButton("dashboard","⌂","Dashboard")}
      ${adminNavButton("orders","▣",`Đơn hàng ${pendingOrders?`<em>${pendingOrders}</em>`:""}`)}
      ${adminNavButton("topups","＋",`Nạp tiền ${pendingTopups?`<em>${pendingTopups}</em>`:""}`)}
      ${adminNavButton("chat","💬","Chat khách hàng")}
      <div class="admin-nav-title">QUẢN LÝ</div>
      ${adminNavButton("users","◎","Tài khoản")}
      ${adminNavButton("services","◈","Dịch vụ")}
      ${adminNavButton("reviews","★","Đánh giá khách hàng")}
      ${adminNavButton("settings","⚙","Cài đặt")}
      <div class="admin-sidebar-bottom">
        <div class="admin-user-mini"><span class="admin-avatar">A</span><div><b>${adminEscape(currentUser?.username||"Admin")}</b><small>Quản trị viên</small></div></div>
        <button class="admin-logout" onclick="adminLogout()">↪ Đăng xuất</button>
        <button class="admin-store" onclick="location.href='/'">← Về cửa hàng</button>
      </div>
    </aside>
    <main class="admin-main">
      <header class="admin-header">
        <div><div class="eyebrow">CSANGSTORE / ADMIN</div><h1>${adminTab==="dashboard"?"Dashboard":adminTab==="orders"?"Quản lý đơn hàng":adminTab==="topups"?"Duyệt nạp tiền":adminTab==="chat"?"Chat khách hàng":adminTab==="users"?"Tài khoản khách":adminTab==="services"?"Quản lý dịch vụ":adminTab==="reviews"?"Đánh giá khách hàng":"Cài đặt hệ thống"}</h1></div>
        <div class="admin-header-actions"><span class="admin-live">● Hệ thống hoạt động</span><button class="icon-btn" onclick="refreshAdmin()">↻</button><span class="admin-profile">${adminEscape(currentUser?.username||"Admin")}</span></div>
      </header>
      ${body}
    </main>
  </div>`;
}
function adminStat(label,value,sub,icon){
  return `<div class="admin-stat-card"><div class="admin-stat-icon">${icon}</div><div><span>${label}</span><strong>${value}</strong><small>${sub}</small></div></div>`;
}
function renderAdminDashboard(){
  if(!adminData){adminLoginScreen();return}
  let body="";
  if(adminTab==="dashboard") body=renderAdminHome();
  if(adminTab==="orders") body=renderAdminOrders();
  if(adminTab==="topups") body=renderAdminTopups();
  if(adminTab==="chat") body=renderAdminChat();
  if(adminTab==="users") body=renderAdminUsers();
  if(adminTab==="services") body=renderAdminServices();
  if(adminTab==="reviews") body=renderAdminReviews();
  if(adminTab==="settings") body=renderAdminSettings();
  adminLayout(adminShell(body));
}
function renderAdminHome(){
  const a=adminData.analytics||{}, orders=(adminData.orders||[]).slice(0,8);
  return `<section class="admin-content">
    <div class="admin-stat-grid">
      ${adminStat("Tổng người dùng",a.users||0,"Tài khoản đã đăng ký","◎")}
      ${adminStat("Đơn hàng",a.orders||0,"Tất cả đơn trong hệ thống","▣")}
      ${adminStat("Đơn chờ duyệt",(adminData.orders||[]).filter(o=>o.status==="pending_admin").length,"Cần Admin xử lý","!")}
      ${adminStat("Doanh thu",adminMoney(a.revenue),"Đơn đã thanh toán","₫")}
    </div>
    <div class="admin-grid-2">
      <div class="admin-panel">
        <div class="admin-panel-head"><div><h3>Đơn hàng gần đây</h3><p>Kiểm tra nhanh và duyệt trực tiếp.</p></div><button class="btn tiny" onclick="adminGo('orders')">Xem tất cả</button></div>
        ${adminOrderTable(orders,true)}
      </div>
      <div class="admin-panel">
        <div class="admin-panel-head"><div><h3>Tài khoản mới</h3><p>Danh sách khách gần đây.</p></div><button class="btn tiny" onclick="adminGo('users')">Quản lý</button></div>
        <div class="admin-mini-list">${(adminData.users||[]).slice(0,7).map(u=>`<div class="admin-mini-row"><span class="admin-avatar small">${adminEscape(u.username.slice(0,1).toUpperCase())}</span><div><b>${adminEscape(u.username)}</b><small>${adminEscape(u.email||u.phone||"Chưa cập nhật liên hệ")}</small></div><strong>${adminMoney(u.balance)}</strong></div>`).join("")||"<div class='muted'>Chưa có tài khoản.</div>"}</div>
      </div>
    </div>
    <div class="admin-panel"><div class="admin-panel-head"><div><h3>Sản phẩm / dịch vụ nổi bật</h3><p>Hiển thị giống khu vực quản lý của storefront.</p></div><button class="btn tiny" onclick="adminGo('services')">Quản lý dịch vụ</button></div><div class="admin-product-grid">${(adminData.services||[]).slice(0,6).map(s=>`<div class="admin-product"><img src="${adminEscape(s.image||'/assets/pc.svg')}" alt=""><div><span>${adminEscape(s.category||"Dịch vụ")}</span><b>${adminEscape(s.name)}</b><small>${adminEscape(s.price)}</small></div><i class="${s.status==="active"?"dot-ok":"dot-off"}"></i></div>`).join("")}</div></div>
  </section>`;
}
function adminOrderTable(orders,compact=false){
  return `<div class="admin-table-scroll"><table class="admin-table-pro"><thead><tr><th>Thời gian</th><th>Khách hàng</th><th>Dịch vụ</th><th>Gói</th><th>SL</th><th>Thành tiền</th><th>Trạng thái</th><th>Thao tác</th></tr></thead><tbody>${orders.length?orders.map(o=>`<tr>
    <td>${adminEscape(new Date(o.createdAt).toLocaleString("vi-VN"))}</td>
    <td><b>${adminEscape(o.username)}</b></td>
    <td>${adminEscape(o.serviceName)}</td>
    <td>${adminEscape(o.package||"—")}</td>
    <td>${Number(o.quantity||1)}</td>
    <td><strong>${adminMoney(o.total)}</strong></td>
    <td><span class="status-pill ${adminStatusClass(o.status)}">${adminStatusLabel(o.status)}</span></td>
    <td class="admin-actions">${o.status==="pending_admin"?`<button class="btn tiny" onclick="adminOrderAction('${o.id}','approve')">Duyệt xử lý</button><button class="btn danger tiny" onclick="adminOrderAction('${o.id}','reject')">Từ chối</button>`:""}<button class="btn tiny" onclick="adminViewCredentials('${o.id}')">Chi tiết</button><button class="btn secondary tiny" onclick="adminEditOrder('${o.id}')">Chỉnh trạng thái</button></td>
  </tr>`).join(""):`<tr><td colspan="8" class="empty-cell">Chưa có đơn hàng.</td></tr>`}</tbody></table></div>`;
}
function renderAdminOrders(){
  const orders=adminData.orders||[];
  return `<section class="admin-content"><div class="admin-toolbar"><div><b>${orders.length}</b> đơn hàng</div><div class="toolbar-right"><select id="orderFilter" onchange="filterAdminOrders()"><option value="all">Tất cả trạng thái</option><option value="pending_admin">Chờ duyệt</option><option value="approved">Đã duyệt</option><option value="processing">Đang xử lý</option><option value="completed">Hoàn thành</option><option value="rejected">Từ chối</option><option value="cancelled">Đã hủy</option></select></div></div><div class="admin-panel" id="adminOrdersPanel">${adminOrderTable(orders)}</div></section>`;
}
function filterAdminOrders(){
  const v=$("#orderFilter")?.value||"all";
  const orders=(adminData.orders||[]).filter(o=>v==="all"||o.status===v);
  const p=$("#adminOrdersPanel");if(p)p.innerHTML=adminOrderTable(orders);
}
function adminEditOrder(id){
  const o=(adminData.orders||[]).find(x=>x.id===id);if(!o)return;
  const opts=["pending_admin","processing","completed","rejected","cancelled"].map(s=>`<option value="${s}" ${o.status===s?"selected":""}>${adminStatusLabel(s)}</option>`).join("");
  openModal(`<div class="admin-edit-modal"><div class="modal-head"><div><div class="eyebrow">ĐƠN #${adminEscape(id.slice(0,8))}</div><h3>Chỉnh sửa trạng thái</h3></div><button class="close" onclick="closeModal()">×</button></div><div class="edit-order-summary"><b>${adminEscape(o.serviceName)}</b><span>${adminEscape(o.username)} • ${adminMoney(o.total)}</span></div><div class="field"><label>Trạng thái mới</label><select id="editOrderStatus">${opts}</select></div><div class="field"><label>Ghi chú Admin</label><textarea id="editOrderNote" placeholder="Ghi chú nội bộ...">${adminEscape(o.adminNote||"")}</textarea></div><div class="actions"><button class="btn secondary" onclick="closeModal()">Hủy</button><button class="btn" onclick="saveOrderStatus('${id}')">Lưu trạng thái</button></div></div>`);
}
async function saveOrderStatus(id){
  try{await api("/api/admin/orders/action",{method:"POST",body:JSON.stringify({id,action:"status",status:$("#editOrderStatus").value,note:$("#editOrderNote").value})});closeModal();await refreshAdmin(false);toast("Đã cập nhật trạng thái đơn.");}catch(e){toast(e.message,false)}
}
async function adminOrderAction(id,action){
  try{await api("/api/admin/orders/action",{method:"POST",body:JSON.stringify({id,action})});await refreshAdmin(false);toast(action==="approve"?"Đã duyệt đơn và trừ số dư.":"Đã từ chối đơn.");}catch(e){toast(e.message,false)}
}
function renderAdminTopups(){
  const topups=adminData.topupRequests||[];
  return `<section class="admin-content"><div class="admin-stat-grid compact-stats">${adminStat("Yêu cầu nạp",topups.length,"Tổng yêu cầu","＋")}${adminStat("Chờ duyệt",topups.filter(x=>x.status==="pending").length,"Cần đối soát","!")}${adminStat("Đã duyệt",topups.filter(x=>x.status==="approved").length,"Đã cộng số dư","✓")}${adminStat("Tổng đã nạp",adminMoney(topups.filter(x=>x.status==="approved").reduce((n,x)=>n+Number(x.amount||0),0)),"Tổng tiền đã cộng","₫")}</div><div class="admin-panel">${adminTopupTable(topups)}</div></section>`;
}
function adminTopupTable(topups){
  return `<div class="admin-table-scroll"><table class="admin-table-pro"><thead><tr><th>Thời gian</th><th>Khách</th><th>Phương thức</th><th>Nhà mạng</th><th>Mệnh giá</th><th>Thực nhận</th><th>Serial</th><th>Mã thẻ</th><th>Trạng thái</th><th>Thao tác</th></tr></thead><tbody>${topups.length?topups.map(t=>`<tr><td>${adminEscape(new Date(t.createdAt).toLocaleString("vi-VN"))}</td><td><b>${adminEscape(t.username)}</b></td><td>${adminEscape(t.method)}</td><td>${adminEscape(t.provider||"—")}</td><td><strong>${adminMoney(t.faceValue||t.amount)}</strong></td><td><strong>${adminMoney(t.amount)}</strong>${t.method==="card"?`<small style="display:block">Phí ${adminEscape(String(t.feeRate||0))}%</small>`:""}</td><td>${adminEscape(t.serial||"—")}</td><td>${t.method==="card"&&t.hasCardData?`<button class="btn tiny secondary" onclick="adminViewCard('${t.id}')">Xem mã thẻ</button>`:adminEscape(t.reference||"—")}</td><td><span class="status-pill ${adminStatusClass(t.status)}">${adminStatusLabel(t.status)}</span></td><td>${t.status==="pending"?`<button class="btn tiny" onclick="adminTopupAction('${t.id}','approve')">Duyệt + tiền</button><button class="btn danger tiny" onclick="adminTopupAction('${t.id}','reject')">Từ chối</button>`:"—"}</td></tr>`).join(""):`<tr><td colspan="10" class="empty-cell">Chưa có yêu cầu nạp tiền.</td></tr>`}</tbody></table></div>`;
}
async function adminViewCard(id){
  try{
    const d=await api(`/api/admin/topup/${encodeURIComponent(id)}/card`);
    openModal(`<div class="admin-edit-modal">
      <div class="modal-head"><div><div class="eyebrow">NẠP THẺ #${adminEscape(String(d.id).slice(0,8))}</div><h3>Thông tin thẻ cào</h3></div><button class="close" onclick="closeModal()">×</button></div>
      <div class="notice">Chỉ Admin đã đăng nhập mới xem được dữ liệu này.</div>
      <div class="field"><label>Tài khoản</label><input value="${adminEscape(d.username)}" readonly></div>
      <div class="field"><label>Nhà mạng</label><input value="${adminEscape(d.provider)}" readonly></div>
      <div class="field"><label>Mệnh giá</label><input value="${adminMoney(d.faceValue||d.amount)}" readonly></div><div class="field"><label>Thực nhận</label><input value="${adminMoney(d.amount)}" readonly></div><div class="field"><label>Phí</label><input value="${adminEscape(String(d.feeRate||0))}%" readonly></div>
      <div class="field"><label>Serial</label><input value="${adminEscape(d.serial)}" readonly></div>
      <div class="field"><label>Mã thẻ</label><input value="${adminEscape(d.code)}" readonly></div>
      <div class="field"><label>Ghi chú</label><input value="${adminEscape(d.reference||"")}" readonly></div>
      <div class="actions"><button class="btn secondary" onclick="closeModal()">Đóng</button></div>
    </div>`);
  }catch(e){toast(e.message,false)}
}
async function adminTopupAction(id,action){
  try{await api("/api/admin/topup/action",{method:"POST",body:JSON.stringify({id,action})});await refreshAdmin(false);toast(action==="approve"?"Đã duyệt nạp và cộng tiền.":"Đã từ chối yêu cầu nạp.");}catch(e){toast(e.message,false)}
}
function renderAdminChat(){
  const messages=adminData?.chats||[];const users=[...new Set(messages.map(m=>m.username))];
  const latest=new Map();for(const m of messages){if(!latest.has(m.username))latest.set(m.username,m)}
  return `<section class="admin-content"><div class="admin-grid-2"><div class="admin-panel"><div class="admin-panel-head"><div><h3>Khách đang chat</h3><p>Chọn tài khoản để trả lời.</p></div><button class="btn tiny" onclick="refreshAdmin()">↻ Làm mới</button></div><div class="admin-chat-users">${users.length?users.map(u=>{const m=latest.get(u);return `<button class="admin-chat-user" onclick="adminOpenChat('${adminEscape(u)}')"><b>${adminEscape(u)}</b><small>${adminEscape(m?.message||'')}</small></button>`}).join(''):`<div class="empty-cell">Chưa có cuộc trò chuyện.</div>`}</div></div><div class="admin-panel"><div class="admin-panel-head"><div><h3>Chat</h3><p id="adminChatTitle">Chọn khách hàng</p></div></div><div id="adminChatBox" class="chat-messages"><div class="empty">Chưa chọn khách hàng.</div></div><div class="chat-compose"><textarea id="adminChatInput" maxlength="2000" placeholder="Trả lời khách hàng..."></textarea><button class="btn" onclick="adminSendChat()">Gửi</button></div></div></div></section>`;
}
let adminChatUser="";
function adminNotify(message){
  const text=`Tin nhắn mới từ ${message.username}: ${message.message}`;
  toast(text);
  if("Notification" in window){
    if(Notification.permission==='granted') new Notification('CSANGSTORE • Tin nhắn mới',{body:text});
    else if(Notification.permission!=='denied') Notification.requestPermission().catch(()=>{});
  }
}
async function pollAdminChatNotifications(){
  try{
    const q=adminLastChatAt?`?since=${encodeURIComponent(adminLastChatAt)}`:'';
    const d=await api('/api/admin/chat/notifications'+q);
    const items=d.messages||[];
    if(items.length){
      for(const m of items){adminNotify(m);adminLastChatAt=m.createdAt;}
      localStorage.setItem('csang_admin_last_chat',adminLastChatAt);
      if(adminData){adminData.chats=[...(adminData.chats||[]),...items];if(adminChatUser)adminOpenChat(adminChatUser);else if(adminTab==='chat')renderAdminDashboard();}
    }else if(!adminLastChatAt && d.latestAt){adminLastChatAt=d.latestAt;localStorage.setItem('csang_admin_last_chat',adminLastChatAt)}
  }catch(e){}
}
function startAdminChatNotifications(){
  if(adminNotifyTimer)clearInterval(adminNotifyTimer);
  if("Notification" in window && Notification.permission==='default') Notification.requestPermission().catch(()=>{});
  pollAdminChatNotifications();
  adminNotifyTimer=setInterval(pollAdminChatNotifications,4000);
}
function stopAdminChatNotifications(){if(adminNotifyTimer){clearInterval(adminNotifyTimer);adminNotifyTimer=null}}

function adminOpenChat(username){adminChatUser=username;const box=$("#adminChatBox"),title=$("#adminChatTitle");if(title)title.textContent=`Đang chat: ${username}`;const items=[...(adminData?.chats||[])].filter(m=>m.username===username).reverse();if(box)box.innerHTML=items.length?items.map(m=>`<div class="chat-bubble ${m.sender==='admin'?'mine':'admin'}"><small>${m.sender==='admin'?'Admin':adminEscape(m.username)} • ${new Date(m.createdAt).toLocaleString('vi-VN')}</small><div>${esc(m.message)}</div></div>`).join(''):`<div class="empty">Chưa có tin nhắn.</div>`;if(box)box.scrollTop=box.scrollHeight}
async function adminSendChat(){const input=$("#adminChatInput"),message=input?.value.trim();if(!adminChatUser||!message)return;try{await api('/api/admin/chat',{method:'POST',body:JSON.stringify({username:adminChatUser,message})});input.value="";await loadAdminData();renderAdminDashboard();setTimeout(()=>adminOpenChat(adminChatUser),0)}catch(e){toast(e.message,false)}}
async function adminViewCredentials(id){try{const d=await api(`/api/admin/orders/${encodeURIComponent(id)}/credentials`);openModal(`<div class="admin-edit-modal"><div class="modal-head"><div><div class="eyebrow">CHI TIẾT ĐƠN #${adminEscape(String(id).slice(0,8))}</div><h3>${adminEscape(d.serviceName||'Đơn hàng')}</h3></div><button class="close" onclick="closeModal()">×</button></div><div class="notice">Toàn bộ thông tin khách nhập sẽ hiển thị cho Admin để xử lý đơn.</div><div class="form-grid"><div class="field"><label>Tài khoản</label><input value="${adminEscape(d.username||'')}" readonly></div><div class="field"><label>Liên hệ</label><input value="${adminEscape(d.contact||'')}" readonly></div><div class="field"><label>Gói</label><input value="${adminEscape(d.package||'')}" readonly></div><div class="field"><label>Số lượng</label><input value="${adminEscape(String(d.quantity||1))}" readonly></div><div class="field"><label>Đơn giá</label><input value="${adminMoney(d.unitPrice||0)}" readonly></div><div class="field"><label>Thành tiền</label><input value="${adminMoney(d.total||0)}" readonly></div><div class="field full"><label>Link / ID khách gửi</label><textarea readonly>${adminEscape(d.username||'')}</textarea></div><div class="field full"><label>Ghi chú / yêu cầu</label><textarea readonly>${adminEscape(d.note||'')}</textarea></div>${d.type==="ff"&&d.password?`<div class="field full"><label>Mật khẩu game</label><input value="${adminEscape(d.password)}" readonly></div>`:""}${d.customerKey?`<div class="field full"><label>Mã key khách nhập</label><input value="${adminEscape(d.customerKey)}" readonly></div>`:""}</div></div>`)}catch(e){toast(e.message,false)}}
function renderAdminUsers(){
  const users=adminData.users||[];
  return `<section class="admin-content"><div class="admin-panel"><div class="admin-panel-head"><div><h3>Quản lý tài khoản & số dư</h3><p>Cộng tiền, đặt số dư, tạo hoặc xóa tài khoản.</p></div><button class="btn" onclick="adminCreateUserModal()">＋ Tạo tài khoản</button></div><div class="admin-table-scroll"><table class="admin-table-pro"><thead><tr><th>User</th><th>Điện thoại</th><th>Email</th><th>Số dư</th><th>Cộng tiền</th><th>Thao tác</th></tr></thead><tbody>${users.length?users.map(u=>`<tr><td><b>${adminEscape(u.username)}</b></td><td>${adminEscape(u.phone||"—")}</td><td>${adminEscape(u.email||"—")}</td><td><strong>${adminMoney(u.balance)}</strong></td><td><div class="money-add"><input id="add-${adminEscape(u.username)}" type="number" min="1" placeholder="100000"><button class="btn tiny" onclick="adminAddBalance('${adminEscape(u.username)}')">+ Cộng</button></div></td><td><button class="btn secondary tiny" onclick="adminSetBalanceModal('${adminEscape(u.username)}',${Number(u.balance||0)})">Đặt số dư</button> <button class="btn danger tiny" onclick="adminDeleteUser('${adminEscape(u.username)}')">Xóa</button></td></tr>`).join(""):`<tr><td colspan="6" class="empty-cell">Chưa có tài khoản.</td></tr>`}</tbody></table></div></div></section>`;
}
function adminSetBalanceModal(username,balance){
  openModal(`<div class="admin-edit-modal"><div class="modal-head"><h3>Đặt số dư</h3><button class="close" onclick="closeModal()">×</button></div><p class="muted">Tài khoản: <b>${adminEscape(username)}</b></p><div class="field"><label>Số dư mới (VNĐ)</label><input id="setBalanceValue" type="number" min="0" value="${balance}"></div><div class="actions"><button class="btn secondary" onclick="closeModal()">Hủy</button><button class="btn" onclick="adminSetBalanceNew('${adminEscape(username)}')">Lưu</button></div></div>`);
}
async function adminSetBalanceNew(username){
  try{await api("/api/admin/user/action",{method:"POST",body:JSON.stringify({action:"balance",username,balance:Number($("#setBalanceValue").value||0)})});closeModal();await refreshAdmin(false);toast("Đã đặt số dư.");}catch(e){toast(e.message,false)}
}
async function adminAddBalance(username){
  try{const amount=Number($("#add-"+username)?.value||0);if(amount<=0)throw new Error("Nhập số tiền muốn cộng.");await api("/api/admin/user/action",{method:"POST",body:JSON.stringify({action:"add_balance",username,amount})});await refreshAdmin(false);toast(`Đã cộng ${adminMoney(amount)} cho ${username}.`);}catch(e){toast(e.message,false)}
}
function adminCreateUserModal(){
  openModal(`<div class="admin-edit-modal"><div class="modal-head"><h3>Tạo tài khoản khách</h3><button class="close" onclick="closeModal()">×</button></div><div class="field"><label>Username</label><input id="createUserName" placeholder="username"></div><div class="field"><label>Mật khẩu</label><input id="createUserPass" type="password" placeholder="Mật khẩu tối thiểu 6 ký tự"></div><div class="field"><label>Số dư ban đầu</label><input id="createUserBalance" type="number" min="0" value="0"></div><div class="actions"><button class="btn secondary" onclick="closeModal()">Hủy</button><button class="btn" onclick="adminCreateUserNew()">Tạo tài khoản</button></div></div>`);
}
async function adminCreateUserNew(){
  try{await api("/api/admin/user/action",{method:"POST",body:JSON.stringify({action:"create",username:$("#createUserName").value,password:$("#createUserPass").value,balance:Number($("#createUserBalance").value||0)})});closeModal();await refreshAdmin(false);toast("Đã tạo tài khoản.");}catch(e){toast(e.message,false)}
}
async function adminDeleteUser(username){
  if(!confirm(`Xóa tài khoản ${username}?`))return;
  try{await api("/api/admin/user/action",{method:"POST",body:JSON.stringify({action:"delete",username})});await refreshAdmin(false);toast("Đã xóa tài khoản.");}catch(e){toast(e.message,false)}
}
function renderAdminServices(){const services=adminData.services||[];return `<section class="admin-content"><div class="admin-panel"><div class="admin-panel-head"><div><h3>Quản lý dịch vụ</h3><p>Admin có thể thêm, sửa, ẩn/hiện và xóa dịch vụ mà không cần sửa JSON.</p></div><button class="btn" onclick="adminServiceModal()">＋ Thêm dịch vụ</button></div><div class="admin-product-grid big">${services.map(s=>`<div class="admin-product service-admin"><img src="${adminEscape(s.image||'/assets/pc.svg')}" alt=""><div><span>${adminEscape(s.category||'Dịch vụ')}</span><b>${adminEscape(s.name)}</b><small>${adminEscape(s.price)}</small></div><span class="status-pill ${s.status==='active'?'ok':'bad'}">${s.status==='active'?'Đang bán':'Ẩn'}</span><div class="service-admin-actions"><button class="btn tiny secondary" onclick="adminServiceModal('${adminEscape(s.id)}')">Sửa</button><button class="btn tiny danger" onclick="adminDeleteService('${adminEscape(s.id)}')">Xóa</button></div></div>`).join('')}</div></div></section>`}
function adminServiceModal(id=''){const s=(adminData.services||[]).find(x=>x.id===id)||{id:'',name:'',category:'Facebook',price:'',description:'',details:'',status:'active',image:'/assets/logo-pc.svg',stock:99,sold:0,minQuantity:1,pinned:false,tags:[],packages:[]};const cats=['Facebook','TikTok','Zalo','Telegram','Instagram','Tối Ưu PC','Regedit','PC Game','Shopee','Lazada','YouTube','Cloudflare','PC Telegram'];openModal(`<div class="admin-edit-modal service-editor"><div class="modal-head"><div><div class="eyebrow">ADMIN • DỊCH VỤ</div><h3>${id?'Sửa dịch vụ':'Thêm dịch vụ mới'}</h3></div><button class="close" onclick="closeModal()">×</button></div><div class="form-grid"><div class="field"><label>ID</label><input id="svcId" value="${adminEscape(s.id)}" ${id?'readonly':''} placeholder="fb-comment"></div><div class="field"><label>Tên</label><input id="svcName" value="${adminEscape(s.name)}"></div><div class="field"><label>Danh mục</label><select id="svcCategory">${cats.map(c=>`<option ${c===s.category?'selected':''}>${c}</option>`).join('')}</select></div><div class="field"><label>Giá hiển thị</label><input id="svcPrice" value="${adminEscape(s.price)}" placeholder="300đ / 1"></div><div class="field full"><label>Ảnh</label><input id="svcImage" value="${adminEscape(s.image||'')}" placeholder="/assets/logo-pc.svg"></div><div class="field full"><label>Mô tả</label><textarea id="svcDescription">${adminEscape(s.description||'')}</textarea></div><div class="field full"><label>Chi tiết</label><textarea id="svcDetails">${adminEscape(s.details||'')}</textarea></div><div class="field"><label>Kho</label><input id="svcStock" type="number" min="0" value="${Number(s.stock??99)}"></div><div class="field"><label>Tối thiểu</label><input id="svcMin" type="number" min="1" value="${Number(s.minQuantity||1)}"></div><div class="field"><label>Tags</label><input id="svcTags" value="${adminEscape((s.tags||[]).join(', '))}" placeholder="Facebook, Share"></div><div class="field"><label>Trạng thái</label><select id="svcStatus"><option value="active" ${s.status!=='hidden'?'selected':''}>Đang bán</option><option value="hidden" ${s.status==='hidden'?'selected':''}>Ẩn</option></select></div><div class="field full"><label>Gói JSON</label><textarea id="svcPackages" placeholder='[{"name":"SV1","price":300,"note":"300đ / 1"}]'>${adminEscape(JSON.stringify(s.packages||[],null,2))}</textarea></div></div><div class="actions"><button class="btn secondary" onclick="closeModal()">Hủy</button><button class="btn" onclick="adminSaveService()">Lưu dịch vụ</button></div></div>`)}
async function adminSaveService(){try{let packages=[];const raw=$('#svcPackages')?.value.trim()||'';if(raw)packages=JSON.parse(raw);const service={id:$('#svcId').value.trim(),name:$('#svcName').value.trim(),category:$('#svcCategory').value,price:$('#svcPrice').value.trim(),image:$('#svcImage').value.trim(),description:$('#svcDescription').value,details:$('#svcDetails').value,stock:Number($('#svcStock').value||0),minQuantity:Number($('#svcMin').value||1),tags:$('#svcTags').value.split(',').map(x=>x.trim()).filter(Boolean),status:$('#svcStatus').value,packages};await api('/api/admin/services',{method:'POST',body:JSON.stringify({action:'save',service})});closeModal();await refreshAdmin(false);toast('Đã lưu dịch vụ.')}catch(e){toast(e.message,false)}}
async function adminDeleteService(id){if(!confirm('Xóa dịch vụ này?'))return;try{await api('/api/admin/services',{method:'POST',body:JSON.stringify({action:'delete',id})});await refreshAdmin(false);toast('Đã xóa dịch vụ.')}catch(e){toast(e.message,false)}}
function renderAdminReviews(){const reviews=adminData.reviews||[];return `<section class="admin-content"><div class="admin-panel"><div class="admin-panel-head"><div><h3>Đánh giá khách hàng</h3><p>Xem nội dung và ảnh khách gửi dưới từng dịch vụ.</p></div><button class="btn tiny" onclick="refreshAdmin()">↻ Làm mới</button></div><div class="review-list admin-review-list">${reviews.length?reviews.map(r=>{const svc=(adminData.services||[]).find(s=>s.id===r.serviceId);return `<div class="review-item"><div class="review-head"><b>${adminEscape(r.username||'Khách')}</b><span class="stars">${stars(r.rating)}</span><small>${adminEscape(svc?.name||r.serviceId)} • ${adminEscape(new Date(r.createdAt).toLocaleString('vi-VN'))}</small></div><div>${adminEscape(r.text||'')}</div>${r.image?`<img class="review-image" src="${adminEscape(r.image)}" alt="Ảnh đánh giá">`:''}</div>`}).join(''):`<div class="empty">Chưa có đánh giá.</div>`}</div></div></section>`}
function renderAdminSettings(){
  return `<section class="admin-content"><div class="admin-grid-2"><div class="admin-panel"><h3>Cài đặt cửa hàng</h3><p class="muted">Chỉnh JSON rồi lưu lên server.</p><textarea class="admin-json" id="adminSettingsNew">${adminEscape(JSON.stringify(adminData.settings||{},null,2))}</textarea><button class="btn" onclick="saveAdminFront()">Lưu cài đặt</button></div><div class="admin-panel"><h3>Thông tin hệ thống</h3><div class="settings-list"><div><span>Brand</span><b>${adminEscape(adminData.settings?.brand||"CSANGSTORE")}</b></div><div><span>Telegram</span><b>${adminEscape(adminData.settings?.supportTelegram||"")}</b></div><div><span>Zalo</span><b>${adminEscape(adminData.settings?.supportZalo||"")}</b></div><div><span>Thông báo</span><b>${adminEscape(adminData.settings?.announcement||"")}</b></div></div></div></div></section>`;
}
async function saveAdminFront(){
  try{const settings=JSON.parse($("#adminSettingsNew").value);await api("/api/admin/save",{method:"POST",body:JSON.stringify({settings})});await refreshAdmin(false);toast("Đã lưu cài đặt.");}catch(e){toast("JSON không hợp lệ hoặc lưu thất bại: "+e.message,false)}
}
async function refreshAdmin(render=true){
  await loadAdminData();
  if(render)renderAdminDashboard();
}
async function adminLogout(){
  await api("/api/logout",{method:"POST"}).catch(()=>{});
  currentUser=null;adminData=null;location.href="/admin";
}
async function bootAdminMode(){
  try{
    await loadAdminData();
    theme=adminData?.settings?.theme||"blue"; applyTheme();
    currentUser={username:adminData?.admins?.[0]?.username||"Admin",role:"admin"};
    renderAdminDashboard();
  }catch(e){adminLoginScreen()}
}
function openAdminFront(){location.href="/admin"}

$("#menuBtn").onclick=()=>$("#sidebar").classList.toggle("open");$("#accountBtn").onclick=()=>currentUser?go("account"):openLogin();$("#musicBtn").onclick=toggleMusic;$("#themeBtn").onclick=()=>{const list=["blue","purple","cyan","green","orange","red","pink"];setTheme(list[(list.indexOf(theme)+1)%list.length])};$("#noticeBtn").onclick=()=>openModal(`<div class="modal-head"><h3>Thông báo</h3><button class="close" onclick="closeModal()">×</button></div><div class="notice-modal"><p>${esc(DB?.settings?.announcement||"")}</p><p>Telegram: <b>${esc(DB?.settings?.supportTelegram||"")}</b><br>Zalo: <b>${esc(DB?.settings?.supportZalo||"")}</b></p></div>`);$("#langBtn").onclick=()=>$("#langMenu").classList.toggle("open");document.addEventListener("click",e=>{if(!e.target.closest(".lang-wrap"))$("#langMenu").classList.remove("open");if(e.target.id==="modal")closeModal()});$$('.nav-item').forEach(b=>b.addEventListener('click',()=>b.dataset.page?go(b.dataset.page):go('services',b.dataset.cat)));$("#search").addEventListener("input",()=>{if(currentPage!=="services"){go("services");return}renderServices(currentCat)});document.addEventListener("keydown",e=>{if((e.ctrlKey||e.metaKey)&&e.key.toLowerCase()==="k"){e.preventDefault();$("#search").focus()}if(e.key==="Escape")closeModal()});$("#adminFrontBtn")?.addEventListener("click",openAdminFront);if(location.pathname==="/admin"||location.pathname.startsWith("/admin/"))bootAdminMode().catch(()=>adminLoginScreen());else bootstrap().catch(e=>toast(e.message,false));
