/* 番茄田間選拔記錄器 v1.5.6.5 離線快取。必須與 index.html 一同部署。 */
const CACHE='tomato-selection-v1565';
const APP=['./','./index.html'];
const QR='https://cdn.jsdelivr.net/npm/jsqr@1.4.0/dist/jsQR.js';
const NETWORK_TIMEOUT=3500; // 田間訊號差時，最多等待網路 3.5 秒就改用本機快取

self.addEventListener('install',event=>{
 event.waitUntil((async()=>{
  const cache=await caches.open(CACHE);
  await cache.addAll(APP);
  try{
   // 用 CORS 模式取得，才能確認回應成功（opaque 回應無法判斷是否為錯誤頁）
   const res=await fetch(QR,{mode:'cors'});
   if(res.ok)await cache.put(QR,res);
  }catch(err){/* QR 解碼元件首次需連線；之後頁面連網載入時會再補快取 */}
  await self.skipWaiting();
 })());
});

self.addEventListener('activate',event=>{
 event.waitUntil((async()=>{
  const keys=await caches.keys();
  await Promise.all(keys.filter(k=>k.startsWith('tomato-selection-')&&k!==CACHE).map(k=>caches.delete(k)));
  await self.clients.claim();
 })());
});

self.addEventListener('fetch',event=>{
 const req=event.request;
 if(req.method!=='GET')return;
 const url=new URL(req.url);
 const isQR=url.href===QR;
 const isLocal=url.origin===self.location.origin;
 if(!isQR&&!isLocal)return;
 event.respondWith((async()=>{
  const cache=await caches.open(CACHE);

  // jsQR：快取優先（版本已固定為 1.4.0，不會變動）
  if(isQR){
   const cached=await cache.match(req);
   if(cached)return cached;
   const response=await fetch(req);
   if(response.ok)event.waitUntil(cache.put(req,response.clone()));
   return response;
  }

  // 同網域檔案：網路優先（重新整理一次即可更新），
  // 但網路超過 NETWORK_TIMEOUT 或失敗就改用快取，避免田間弱訊號時頁面一直轉圈。
  const lookup=async()=>(await cache.match(req,{ignoreSearch:true}))||(await cache.match('./index.html'));
  const net=fetch(req);
  const timeout=new Promise(resolve=>setTimeout(()=>resolve(null),NETWORK_TIMEOUT));
  try{
   const first=await Promise.race([net,timeout]);
   if(first&&first.status<500){
    if(first.ok)event.waitUntil(cache.put(req,first.clone()));
    return first;
   }
   const cached=await lookup();
   if(cached){
    // 逾時或伺服器錯誤：先回快取，網路稍後若成功仍會更新快取
    event.waitUntil(net.then(r=>{if(r&&r.ok)return cache.put(req,r)}).catch(()=>{}));
    return cached;
   }
   return first||await net;
  }catch(err){
   const cached=await lookup();
   if(cached)return cached;
   throw err;
  }
 })());
});
