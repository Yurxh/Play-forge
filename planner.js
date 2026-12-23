// A small shared schema keeps the server, optional model and offline fallback aligned.
const games11=['flower','gift','drink','wheel','scratch','capsule','flip','chocolate','hunt','catch','shop','merge']
export function clean(raw){
 let out={}
 if(!raw||typeof raw!=='object'||Array.isArray(raw))return out
 if(games11.includes(raw.game))out.game=raw.game
 for(let [key,min,max] of [['points',30,400],['limit',1,50],['fest',0,3],['tone',0,5],['target',5,7],['level',0,2]]){
 let n=raw[key];if(Number.isInteger(n)&&n>=min&&n<=max)out[key]=n}
 if([1,3].includes(raw.mode))out.mode=raw.mode
 if(typeof raw.combo==='boolean')out.combo=raw.combo
 if(typeof raw.fx==='boolean')out.fx=raw.fx
 for(let k of ['title','sub','wish'])if(typeof raw[k]==='string'&&raw[k].trim()&&raw[k].length<=(k==='title'?20:50))out[k]=raw[k].trim()
 return out
}
export function plan(prompt,state={}){
 const base=clean(state),p={},tips=[]
 const normal=prompt.normalize('NFKC').trim()
 const pool=pool12(normal)
 if(pool?.question)return pool
 let s=normal.replace(/[一二两三四五六七八九十百]+(?=\s*(?:局|级|分|天|次|日|秒|把|回|抽))/g,v=>{
 let t=0,m=0
 for(let d of v){if('十百'.includes(d)){t+=(m||1)*(d==='十'?10:100);m=0}else m='零一二三四五六七八九'.indexOf(d==='两'?'二':d)}
 return t+m})
 const core=s.replace(/(?:别用|不要用|不要|去掉|不想要|不用|取消)(?:转盘|扭蛋|抽奖|翻牌|刮刮卡|合成球|寻宝|合成|琉璃球|接花|购物袋)/g,'').replace(/^(?:.*?)(?:换成|换为|改成|改为)(?=.{0,6}(?:转盘|扭蛋|翻牌|合成|琉璃|刮刮|接花|寻宝|购物袋|插花|巧克力))/, '')
 let game=[['merge',/合成|琉璃球|玻璃球|水晶球|大西瓜|同款碰撞|同款相碰|消消球|merge game/i],['hunt',/寻宝|橱窗|找礼物|找隐藏|找东西|找物/],['catch',/接花|接住.{0,4}花|花篮|落花|花园/],['shop',/购物袋|抢购|心愿清单|购物挑战/],['wheel',/转盘|轮盘|转一下|转一转/],['scratch',/刮刮|刮卡|刮奖|刮券|刮开/],['capsule',/扭蛋/],['flip',/翻牌|卡牌|翻卡/],['chocolate',/巧克力|可可|choco/i],['flower',/插花|花束|捧花|花艺/],['drink',/调饮|饮品|特调|南洋|调酒|鸡尾酒/],['gift',/礼匣|礼盒|封礼/]].find(z=>z[1].test(core))?.[0]
 const dragon=/端午|龙舟|粽子|粽叶|dragon boat|duanwu/i.test(s)
 if(dragon&&game&&game!=='merge')return {question:'端午节暂时只有琉璃球素材，需切换为端午合成球。你可以说“端午合成球”。'}
 if(dragon)game='merge'
 let fest=dragon?3:/春节|新春|过年|新年|元旦|醒狮/.test(s)?2:/情人节|告白|爱心/.test(s)?1:/圣诞|冬日|冬季/.test(s)?0:null
 let pts=s.match(/(\d+)\s*分(?!钟)/)
 if(!game&&((pts&&/券|达标|积分/.test(s))||/不限时|解压|慢慢玩|手动投球/.test(s)&&!/(保持|不改|不换)玩法/.test(s)))game='merge'
 if(!game&&fest!==null)game=base.game==='merge'||fest===2?'merge':fest===1?'flower':'hunt'
 if(!game&&/黑五|黑色星期五|black friday/i.test(s))game='wheel'
 if(!game&&/一次就能玩|即开即兑|快速抽奖|即抽即中/.test(s))game='scratch'
 if(/玩法不[动变]|不换玩法|保持玩法/.test(s))game=base.game
 if(game)p.game=game
 const what=game||base.game
 if(pool?.coupons&&['wheel','scratch','capsule','flip'].includes(what))return {question:'当前经典抽奖的奖池固定。自定义概率可使用节日琉璃球或节日造物，是否切换玩法？'}
 if(!dragon&&/节日.{0,5}(为|成|是|换)|万圣|中秋|元宵|清明|劳动节|国庆|感恩节|复活节|儿童节|母亲节|父亲节|七夕/.test(s)&&fest===null&&!/黑五/.test(s))return {question:'当前琉璃球支持圣诞、情人节、新春和端午节。指定节日暂未收录，已保留原方案。'}
 if(/(?:不想|不要|不用|取消)(?:连续|分)?3天|当天|当日|单日|一次完成|一局完成|一次玩完|即玩即领|直接领券|立即领券|1天完成/.test(s))p.mode=1
 else if(/3天(?:集|完|回|来|玩|打|领|解|连)|3日|跨天|分天|留存|复访|回访|再来|回来|回流|次日|每天.{0,4}(?:一枚|1枚|印章)/.test(s)||/^(?:分|连续)?3天$/.test(s))p.mode=3
 if(p.mode===3&&['wheel','scratch','capsule','flip'].includes(what))return {question:'经典抽奖不支持三天集齐。可以换成三天集章的琉璃球，或保留抽奖、每天限制次数。'}
 let limit=s.match(/(?:每天|每日|每人|一天|1天|换成|改成|改为|限|最多|玩|可玩|上限|给|抽|只要)?\s*(\d+)\s*(?:局|次|抽|把|回)/)
 if(limit&&!/(?:增|加|减|多|少)(?:加|少|给|玩)?\s*\d+\s*(次|抽|局)/.test(s))p.limit=+limit[1]
 let d=s.match(/(加|减|多|少)(?:加|少|给|玩)?\s*(\d+)\s*(次|抽|局)/)
 if(d)p.limit=(base.limit||3)+(/[加多]/.test(d[1])?1:-1)*Number(d[2])
 if(p.limit!==undefined&&(p.limit<1||p.limit>50))return {question:'每天可以设置 1 至 50 次。想给每人几次机会？'}
 if(what==='merge'){
 if(fest!==null)p.fest=fest
 if(pts){if(+pts[1]<30||+pts[1]>400)return {question:'发券门槛支持 30 至 400 分，请换个分数。'}
 p.points=+pts[1]}
 else if(/轻松|新手|简单|降低|低一点|容易|别太难|太难|好拿|好过|好领/.test(s)&&!/太简单/.test(s)){p.points=Math.max(30,Math.min(100,(base.points||160)-20));tips.push('降低达标分，让新玩家更容易拿到奖励。')}
 else if(/难一点|难一些|高难度|更难|提高难度|太简单了|挑战性|太简单/.test(s))p.points=Math.min(400,Math.max(240,(base.points||160)+40))
 let lv=s.match(/([567])\s*级/);if(lv)p.target=+lv[1]
 if(/关掉连击|关闭连击|不要连击|取消连击|不加倍|无连击|不用连击|去掉连击|只算基础分/.test(s))p.combo=false
 else if(/连击|连锁奖励|连消加分/.test(s))p.combo=true
 if(/自动投球|自动落球|自动掉落/.test(s)&&!/(不要|取消|关闭)自动/.test(s))tips.push('琉璃球保留手动投球，不会倒计时。')
 }
 if(['catch','shop'].includes(what)){
 let t=s.match(/(\d+)\s*秒/);if(t&&![15,25,40].includes(+t[1]))return {question:'挑战时长有 15、25、40 秒三档，你想选哪一档？'}
 if(t)p.level=[15,25,40].indexOf(+t[1])
 else if(/轻松|新手|简单|容易|太难/.test(s))p.level=2
 else if(/挑战性|难一点|提高难度/.test(s))p.level=0
 }
 if(/关闭动效|关掉动效|不要动效|取消特效|不要特效/.test(s))p.fx=false
 if(/开启动效|打开动效|打开特效/.test(s))p.fx=true
 if(/保持.*次数|次数不变/.test(s))delete p.limit
 if(/三天集齐|3天集齐|复访|回访|留存|回来/.test(s)&&p.mode===3)tips.push('每天只记一次进度，集齐三天再发奖励。')
 if(!pool&&/预算|库存|券面|成本|奖池|概率/.test(s.replace(/(预算|库存|券面|成本|奖池|概率)不[变动]/g,'')))tips.push('金额、概率和库存留在奖池中手动核对。')
 return {patch:clean(p),tips,...(pool||{})}
}
// Parse explicit coupon terms locally. Model output never sets financial fields.
export function pool12(s){
 s=s.normalize('NFKC').replace(/(\d)\s+(?=\d)/g,'$1,').replace(/\s+/g,'')
 if(!/[%]|百分之|比例|概率|占比/.test(s)||!/美元|美金|USD|\$|券|面额|奖池/i.test(s))return null
 if(/(?:奖池|比例|概率|面额)不[变动]/.test(s))return null
 const invalid={question:'请提供 1 至 3 档正整数面额和对应的整数概率，合计 100%。例如“5 美元 80%，10 美元 20%”。本次没有修改。'}
 const ordered=[...s.matchAll(/(?:\$|USD)(\d+(?:\.\d+)?)|(\d+(?:\.\d+)?)(?=美元|美金|元|刀|USD)|(\d+(?:\.\d+)?)%/gi)]
 const amounts=ordered.filter(x=>!x[3]).map(x=>Number(x[1]||x[2])),rates=ordered.filter(x=>x[3]).map(x=>+x[3])
 if(!amounts.length&&!rates.length)return invalid
 if(!rates.length||rates.length!==amounts.length||rates.length>3||new Set(amounts).size!==amounts.length||amounts.some(v=>!Number.isSafeInteger(v)||v<1||v>1000000)||rates.some(v=>!Number.isInteger(v)||v<=0)||rates.reduce((n,v)=>n+v,0)!==100||/(?:^|[,，:])\s*-[$\d]/.test(s))return invalid
 return {coupons:amounts.map((v,i)=>[v,rates[i]])}
}
export function distribute12(coupons,existing){
 const total=existing.reduce((n,t)=>n+t[2],0)
 if(total<coupons.length)return null
 const rows=coupons.map(([v,p])=>[v,p,Math.max(1,Math.floor(total*p/100))])
 let n=total-rows.reduce((s,t)=>s+t[2],0)
 while(n!==0){
   const d=Math.sign(n),eligible=rows.filter(t=>d>0||t[2]>1)
   const best=eligible.sort((a,b)=>d*((b[1]-a[1])*total/100-(b[2]-a[2])))[0]
   best[2]+=d;n-=d
 }
 return rows
}
export function guard12(s,state,result){
 const local=plan(s,state)
 if(local.question)return {...local,engine:'rules'}
 const patch={...clean(result.patch),...local.patch}
 const direct=/端午|龙舟|粽子|粽叶|dragon boat|duanwu/i.test(s)
 if(direct){
   patch.game='merge';patch.fest=3
   for(const k of ['title','wish','sub','limit','mode','combo','points','target','fx','tone'])
     if(local.patch[k]===undefined)delete patch[k]
 }
 if(local.coupons&& !local.patch.game){
   for(const k of Object.keys(patch))if(local.patch[k]===undefined)delete patch[k]
 }
 return {...result,patch,coupons:local.coupons,tips:[...new Set([...(local.tips||[]),...(result.tips||[]).filter(t=>!local.coupons||!t.includes('金额、概率'))])]}
}


// Shared validation of model edits and imported activity designs.
export function artwork13(raw){
 if(!raw||typeof raw!=='object')throw Error('没有有效的画稿')
 const out={}
 for(const [k,n] of [['name',18],['tag',35]]){
  if(raw[k]!==undefined){
   if(typeof raw[k]!=='string'||!raw[k].trim()||raw[k].length>n||/[<>&"'\x00-\x1f]/.test(raw[k]))throw Error('主题名或节日标签无效')
   out[k]=raw[k].trim()
  }
 }
 if(raw.colors!==undefined){
  if(!Array.isArray(raw.colors)||raw.colors.length!==3||raw.colors.some(c=>typeof c!=='string'||!/^#[0-9a-f]{6}$/i.test(c)))throw Error('请重新生成三种六位色值')
  out.colors=raw.colors
 }
 if(raw.objects!==undefined){
  if(!Array.isArray(raw.objects)||raw.objects.length>7)throw Error('每组最多七件球内素材')
  const used=new Set()
  out.objects=raw.objects.map(obj=>{
   if(!obj||!Number.isInteger(obj.slot)||obj.slot<1||obj.slot>7||used.has(obj.slot))throw Error('素材序号应为 1 至 7 且不能重复')
   used.add(obj.slot)
   if(typeof obj.name!=='string'||!obj.name.trim()||obj.name.length>20||/[<>&"'\x00-\x1f]/.test(obj.name))throw Error('素材名称无效')
   if(!Array.isArray(obj.paths)||!obj.paths.length||obj.paths.length>14)throw Error('素材缺少有效的矢量轮廓')
   const paths=obj.paths.map(layer=>{
    if(!Array.isArray(layer)||layer.length!==2)throw Error('素材图层结构不完整')
    let [color,d]=layer
    if(typeof color!=='string'||!/^#[0-9a-f]{6}$/i.test(color)||typeof d!=='string'||d.length>700||!/^M\s*[-.\d][0-9MmLlQqTtSsCcHhVvAaZz.,\s+-]+$/i.test(d)||!/[LlHVQCSTA\d].*[0-9]/i.test(d.slice(3)))throw Error('画稿路径无效，请让助手重绘')
    return [color,d]
   })
   return {slot:obj.slot,name:obj.name.trim(),paths}
  })
 }
 return out
}
export function safeEdit13(raw){
 const p=clean(raw)
 if(!raw||typeof raw!=='object')throw Error('模型未返回有效改动')
 for(let key of Object.keys(raw)){
  if(key in p&&Object.hasOwn(p,key))continue
  let value=raw[key]
  if(key==='art')p.art=artwork13(value)
  else if(key==='site'&&['US','FR','SG'].includes(value))p.site=value
  else if(['start','end'].includes(key)&&typeof value==='string'&&/^\d{4}-\d\d-\d\d$/.test(value)&&Number.isFinite(Date.parse(value))&&new Date(value).toISOString().slice(0,10)===value)p[key]=value
  else if(key==='budget'&&Number.isSafeInteger(value)&&value>=0&&value<=1000000000)p.budget=value
  else if(key==='tiers'){
   if(!Array.isArray(value)||value.length<1||value.length>3||value.some(t=>!Array.isArray(t)||![2,3].includes(t.length)||t.some(v=>!Number.isSafeInteger(v)||v<=0||v>1000000))||value.reduce((s,t)=>s+t[1],0)!==100||new Set(value.map(t=>t[0])).size!==value.length||value.some(t=>t.length!==value[0].length))throw Error('请给出 1 至 3 档不同面额的正整数券，概率合计 100%，每档库存可一并指定')
   p.tiers=value
  }else throw Error('无法应用字段 '+key.slice(0,30)+'，请调整数值或让助手换个方案')
 }
 return p
}