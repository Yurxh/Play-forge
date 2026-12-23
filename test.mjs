import {test} from 'node:test'
import assert from 'node:assert/strict'
import {interpret} from './ai.mjs'
import {cloudImages} from './cloud-images.mjs'

test('image trial validates credentials, isolates secrets and forgets them on disconnect',async()=>{
 const signal=new AbortController().signal
 const trial={prompt:'rabbit',account:'a'.repeat(32),token:'test_token_not_real'}
 let calls=0
 const api=cloudImages(async(url,options)=>{
  calls++
  assert.equal(url,'https://api.cloudflare.com/client/v4/accounts/'+trial.account+'/ai/run/@cf/black-forest-labs/flux-1-schnell')
  assert.equal(options.headers.Authorization,'Bearer '+trial.token)
  assert.equal(options.redirect,'error')
  assert.deepEqual(JSON.parse(options.body),{prompt:'rabbit',steps:4})
  if(calls===1)return Response.json({errors:[{code:10000,message:trial.token}]},{status:403})
  if(calls===2)return Response.json({success:true,result:{}})
  const image=Buffer.from([255,216,255,...new Uint8Array(120)]).toString('base64')
  return Response.json({result:{image}})
 })
 const attempt=(path,body=trial)=>api.run('/api/image/'+path,body,signal)
 assert.equal((await attempt('draw'))[0],409)
 assert.equal((await attempt('test',{...trial,account:'bad'}))[0],400)
 assert.equal(calls,0)
 const failure=await attempt('test')
 assert.match(failure[1].error,/403/)
 assert(!JSON.stringify(failure).includes(trial.token))
 assert.equal((await attempt('test'))[0],502)
 assert.equal(api.status().ready,false)
 assert.equal((await attempt('test'))[0],200)
 assert.deepEqual(api.status(),{ready:true,model:'FLUX.1 Schnell'})
 assert.equal((await attempt('draw',{prompt:'rabbit'}))[0],200)
 await attempt('clear',{})
 assert.equal((await attempt('draw'))[0],409)
 assert.equal(calls,4)
})

test('offline rules and follow-up',async()=>{
 const opts={provider:'rules'}
 const a=await interpret({prompt:'做个情人节合成球，每天两局，100分发券'},opts)
 assert.deepEqual(a.patch,{game:'merge',fest:1,limit:2,points:100})
 const b=await interpret({prompt:'想让用户明天再来，关闭连击，其他不变',state:a.patch},opts)
 assert.deepEqual(b.patch,{mode:3,combo:false})
 assert.ok((await interpret({prompt:'转盘，三天集齐'},opts)).question)
})
test('model output filtered, configured endpoints only',async()=>{
 for(const provider of ['local','deepseek']){
  const config={provider,key:'dummy-value',model:'example'}
  const a=await interpret({prompt:'做个有气氛的活动',state:{stock:120}},config,async(url,options)=>{
    assert.equal(new URL(url).hostname,provider==='local'?'127.0.0.1':'api.deepseek.com')
    assert.equal(Boolean(options.headers.Authorization),provider==='deepseek')
    assert.ok(!options.body.includes('"stock":120'))
    return Response.json({choices:[{message:{content:JSON.stringify({intent:'edit',reply:'调整门槛',patch:{game:'merge',points:100}})}}]})
  })
  assert.equal(a.engine,provider)
  assert.deepEqual(a.patch,{game:'merge',points:100})
 }
})
test('model failure cannot silently apply changes',async()=>{
 const a=await interpret({prompt:'做个转盘'},{provider:'local',model:'demo'},async()=>new Response('',{status:503}))
 assert.equal(a.engine,'error');assert.deepEqual(a.patch,{})
})
