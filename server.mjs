import {createServer} from 'node:http'
import {readFileSync,existsSync} from 'node:fs'
import {fileURLToPath} from 'node:url'
import {spawn} from 'node:child_process'
import {compose,existing} from './ai.mjs'
import {cloudImages} from './cloud-images.mjs'

const file=name=>new URL(name,import.meta.url)
const read=name=>readFileSync(file(name),'utf8')
if(existsSync(file('.env')))process.loadEnvFile(fileURLToPath(file('.env')))
const port=Number(process.env.PLAYFORGE_PORT||4391)
if(!Number.isInteger(port)||port<1024||port>65535)throw Error('Invalid PLAYFORGE_PORT')
const host='127.0.0.1:'+port,base='http://'+host
const includeImages=s=>s.replace('/* IMAGE_TOOLS */',()=>read('image-tools.js'))
function studio(){
  return includeImages(read('studio.html'))
    .replace('/* PLANNER_LOCAL */',()=>read('planner.js').replaceAll('export function ','function '))
    .replace('<!-- PANEL_LOCAL -->',()=>read('settings.html'))
}
const images=cloudImages()
// Temporary preview can use an already authenticated drawing session. Never forward credentials.
const previousUI=process.argv.includes('--use-running-images')&&port===4392?'http://127.0.0.1:4391':null
let reuse=!!previousUI
async function imageState(){
  if(reuse&&!images.status().ready)try{
    const res=await fetch(previousUI+'/api/status',{redirect:'error',signal:AbortSignal.timeout(1500)})
    const data=await res.json()
    if(res.ok&&data.composer&&data.version===13&&data.endpoint===previousUI+'/api/creative/plan'&&data.cloudflare?.ready)
      return {...images.status(),ready:true,shared:true}
  }catch{}
  return images.status()
}
const rules={provider:'rules',model:'',key:''}
const validModel=m=>typeof m==='string'&&/^[A-Za-z0-9_./:-]{1,120}$/.test(m)
const validKey=k=>typeof k==='string'&&/^[!-~]{6,512}$/.test(k)
let config=rules
if(process.env.PLAYFORGE_AI==='deepseek'&&validKey(process.env.DEEPSEEK_API_KEY)){
  config={provider:'deepseek',key:process.env.DEEPSEEK_API_KEY,model:process.env.DEEPSEEK_MODEL||'deepseek-flash'}
}else if(process.env.PLAYFORGE_AI==='local'&&validModel(process.env.LOCAL_MODEL)){
  config={provider:'local',model:process.env.LOCAL_MODEL,key:''}
}else if(process.env.PLAYFORGE_AI&&process.env.PLAYFORGE_AI!=='rules'){
  console.warn('Incomplete AI configuration. Using local rules.')
}
if(port!==4393 && config.provider==='rules' && !existsSync(file('.env')) && !process.env.PLAYFORGE_AI)config=await existing()||rules
async function status(){return {integrated:true,composer:true,linked:!!config.linked,version:13,provider:config.provider,model:config.model,endpoint:base+'/api/creative/plan',keyConfigured:!!config.key,cloudflare:await imageState()}}
const server=createServer(async(req,res)=>{
  function reply(code,value){
    const page=typeof value==='string'
    res.writeHead(code,{'Cache-Control':'no-store','X-Content-Type-Options':'nosniff','X-Frame-Options':'DENY','Referrer-Policy':'no-referrer',
      'Content-Type':page?'text/html; charset=utf-8':'application/json; charset=utf-8'})
    res.end(req.method==='HEAD'?undefined:page?value:JSON.stringify(value))
  }
  try{
    if(req.headers.host!==host||(req.headers.origin&&req.headers.origin!==base))return reply(403,{error:'Use '+base})
    const path=req.url.split('?')[0]
    if(['GET','HEAD'].includes(req.method)){
      if(path==='/studio-worker.js'){
        res.writeHead(200,{'Content-Type':'text/javascript; charset=utf-8','Cache-Control':'no-cache','X-Content-Type-Options':'nosniff'})
        return res.end(req.method==='HEAD'?undefined:read('studio-worker.js'))
      }
      if(['/', '/index.html','/settings'].includes(path))return reply(200,studio())
      if(path==='/api/status')return reply(200,await status())
      if(path==='/api/creative/plan')return reply(405,{error:'POST JSON only',help:base+'/settings'})
      return reply(404,{error:'Not found'})
    }
    const imageRoute=['/api/image/test','/api/image/draw','/api/image/clear'].includes(path)
    if(req.method!=='POST'||!(imageRoute||['/api/settings','/api/creative/plan'].includes(path)))return reply(405,{error:'Method not allowed'})
    if(imageRoute&&req.headers.origin!==base)return reply(403,{error:'Use the local app'})
    if((req.headers['sec-fetch-site']&&req.headers['sec-fetch-site']!=='same-origin')||!/^application\/json(?:;|$)/i.test(req.headers['content-type']||''))return reply(403,{error:'Local JSON only'})
    let chunks=[],n=0
    for await(const part of req){n+=part.length;if(n>65536)return reply(413,{error:'请求过长'});chunks.push(part)}
    let body
    try{body=JSON.parse(Buffer.concat(chunks).toString())}catch{return reply(400,{error:'JSON 格式无效'})}
    if(imageRoute){
      const controller=new AbortController()
      res.on('close',()=>{if(!res.writableEnded)controller.abort()})
      if(path==='/api/image/clear')reuse=false
      if(reuse&&path==='/api/image/draw'&&typeof body?.prompt==='string'&&body.prompt.trim()&&body.prompt.length<=2048&&(await imageState()).shared){
        try{
          const r=await fetch(previousUI+path,{method:'POST',redirect:'error',
            headers:{'Content-Type':'application/json',Origin:previousUI},
            signal:AbortSignal.any([controller.signal,AbortSignal.timeout(95000)]),
            body:JSON.stringify({prompt:body.prompt})})
          const v=await r.json()
          if(r.ok&&typeof v.image==='string'&&/^data:image\/(jpeg|png|webp);base64,/.test(v.image))return reply(200,{image:v.image})
          return reply(502,{error:v.error||'未收到图片，请检查绘图连接。'})
        }catch{return reply(502,{error:'原工作台的绘图连接已断开，请在此重新连接。'})}
      }
      const [code,data]=await images.run(path,body,controller.signal)
      if(path==='/api/image/test'&&code===200)reuse=false
      return reply(code,data)
    }
    if(path==='/api/settings'){
      if(req.headers.origin!==base)return reply(403,{error:'Use local settings page'})
      if(body?.provider==='rules')config=rules
      else if(['local','deepseek'].includes(body?.provider)&&validModel(body.model)){
        const key=body.provider==='deepseek'?(body.key||config.key):''
        if(body.provider==='deepseek'&&!validKey(key))return reply(400,{error:'请填写有效的 API Key'})
        config={provider:body.provider,model:body.model,key}
      }else return reply(400,{error:'请检查模型名称和接入方式'})
      return reply(200,await status())
    }
    if(typeof body?.prompt!=='string'||!body.prompt.trim()||body.prompt.length>2400)return reply(400,{error:'请输入 1 至 2400 字的需求'})
    const abort=new AbortController()
    res.on('close',()=>{if(!res.writableEnded)abort.abort()})
    const signal=AbortSignal.any([abort.signal,AbortSignal.timeout(120000)])
    return reply(200,await compose({prompt:body.prompt.trim(),state:body.state,history:body.history},config,signal))
  }catch{return reply(500,{error:'处理失败，请检查请求后重试'})}
})
const openPath=process.argv.includes('--settings')?'/#settings':process.argv.includes('--open')?'/#creative':''
function openBrowser(){
  if(!openPath||process.platform!=='win32')return
  const p=spawn('rundll32.exe',['url.dll,FileProtocolHandler',base+openPath],{windowsHide:true,stdio:'ignore'})
  p.on('error',()=>console.log('Open '+base+openPath));p.unref()
}
server.on('error',async e=>{
  if(e.code==='EADDRINUSE'&&openPath){
    try{
      const response=await fetch(base+'/api/status',{redirect:'error',signal:AbortSignal.timeout(1800)})
      const info=await response.json()
      if(response.ok&&info.composer&&info.version===13&&info.endpoint===base+'/api/creative/plan'&&['rules','local','deepseek'].includes(info.provider)){
        if(port===4391&&!info.integrated&&info.cloudflare){
          console.log('Your original PlayForge session is still active. Opening the integrated studio on 4392.')
          const child=spawn(process.execPath,[fileURLToPath(import.meta.url),'--use-running-images',process.argv.includes('--settings')?'--settings':'--open'],{
            stdio:'inherit',windowsHide:true,env:{...process.env,PLAYFORGE_PORT:'4392'}
          })
          child.on('error',()=>{console.error('Unable to start the integrated studio.');process.exitCode=1})
          child.on('exit',code=>{process.exitCode=code??1})
          return
        }
        console.log('PlayForge is already running. Opening '+base+openPath)
        openBrowser()
        return
      }
    }catch{}
  }
  console.error(e.code==='EADDRINUSE'?'Port in use. Check '+base+' or change PLAYFORGE_PORT in .env.':e.code)
  process.exitCode=1
})
server.listen(port,'127.0.0.1',()=>{
  console.log('PlayForge Local  |  '+config.provider+'\nStudio    '+base+'/#creative\nSettings  '+base+'/settings\nAPI       POST '+base+'/api/creative/plan\nStop      Ctrl+C')
  console.log('Keep this window open while using PlayForge.')
  openBrowser()
})
