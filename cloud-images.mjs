// Per-process credentials. Only the verified status is public.
export function cloudImages(request=fetch){
  let current=null, busy=false, generation=0
  const status=()=>({ready:!!current,model:'FLUX.1 Schnell'})
  const fail=(status,error)=>[status,{error}]
  async function run(path,body,signal){
    if(path==='/api/image/clear'){
      generation++
      current=null
      return [200,status()]
    }
    const test=path==='/api/image/test'
    const creds=test&&(body?.account||body?.token)?{account:body.account,token:body.token}:current
    if(!creds)return fail(409,'请先在绘图设置填写 Account ID 和 Token，试画一张。')
    if(typeof creds.account!=='string'||!/^[a-f0-9]{32}$/i.test(creds.account))return fail(400,'Account ID 应为 32 位，请复制账户 ID。')
    if(typeof creds.token!=='string'||!/^[A-Za-z0-9_.-]{16,512}$/.test(creds.token))return fail(400,'请输入 Workers AI Token 原文，去掉 Bearer 前缀。')
    if(typeof body.prompt!=='string'||!body.prompt.trim()||body.prompt.length>2048)return fail(400,'请填写 1 至 2048 字的绘图描述。')
    if(busy)return fail(409,'已有一张图片正在生成，请稍后再试。')
    busy=true
    const epoch=generation, deadline=AbortSignal.timeout(90000)
    try{
      const response=await request('https://api.cloudflare.com/client/v4/accounts/'+creds.account+'/ai/run/@cf/black-forest-labs/flux-1-schnell',{
        method:'POST',redirect:'error',signal:AbortSignal.any([signal,deadline]),
        headers:{Authorization:'Bearer '+creds.token,'Content-Type':'application/json'},
        body:JSON.stringify({prompt:body.prompt.trim(),steps:4})
      })
      const data=await response.json().catch(()=>null)
      if(!response.ok||data?.success===false){
        const s=response.status, n=data?.errors?.[0]?.code
        const why=s===401||s===403?'请检查 Token 是否有该账户的 Workers AI 调用权限。':
          s===429?'请求过多或额度不足，请查看 Workers AI 用量。':
          s===402?'请检查账户的免费额度。':s===404?'请检查 Account ID 和模型是否可用。':
          s>=500?'服务暂时不可用，请稍后再试。':'请检查账号、权限和绘图描述。'
        return fail(502,'Cloudflare HTTP '+s+(Number.isInteger(n)?' · '+n:'')+'。'+why)
      }
      const image=data?.result?.image
      if(typeof image!=='string'||image.length>12000000)return fail(502,'Cloudflare 未返回可用图片。')
      const raw=Buffer.from(image,'base64')
      const mime=raw[0]===255&&raw[1]===216&&raw[2]===255?'jpeg':raw[0]===137&&raw.toString('ascii',1,4)==='PNG'?'png':raw.toString('ascii',8,12)==='WEBP'?'webp':''
      if(!mime||raw.length<100)return fail(502,'返回的图片格式无效。')
      if(generation!==epoch||signal.aborted)return fail(409,'绘图连接已取消。')
      if(test)current=creds
      return [200,{image:'data:image/'+mime+';base64,'+raw.toString('base64')}]
    }catch{
      return fail(502,deadline.aborted?'等待超过 90 秒，未自动重试，请先检查用量。':'无法连接 Cloudflare，请检查本机网络。')
    }finally{busy=false}
  }
  return {run,status}
}
