// Offline copy of the public editor shell only. Never cache API requests or player URLs.
const storageName='playforge-local-shell-1'
const root=self.location.origin+'/'
async function remember(response){
  if(!response.ok||!response.headers.get('content-type')?.startsWith('text/html'))return
  const html=await response.clone().text()
  if(!html.includes('id="pfConnect"')||!html.includes('id="localHealth"'))return
  const cache=await caches.open(storageName)
  await cache.put(root,response)
}
self.addEventListener('install',event=>event.waitUntil((async()=>{
  await remember(await fetch(root,{cache:'no-store',redirect:'error'}))
  await self.skipWaiting()
})()))
self.addEventListener('activate',event=>event.waitUntil(self.clients.claim()))
self.addEventListener('fetch',event=>{
  const r=event.request,u=new URL(r.url)
  if(r.method!=='GET'||r.mode!=='navigate'||u.origin!==self.location.origin||!['/','/index.html','/settings'].includes(u.pathname))return
  const online=fetch(r)
  event.waitUntil(online.then(response=>remember(response.clone())).catch(()=>{}))
  event.respondWith(online.catch(async()=>{
    const cached=await (await caches.open(storageName)).match(root)
    return cached||new Response('PlayForge · 请启动项目文件夹中的 start.cmd，再刷新本页。',{status:503,headers:{'Content-Type':'text/plain; charset=utf-8'}})
  }))
})
