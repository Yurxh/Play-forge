// Keep the original in the preview only. A small WebP fits in a portable player.
async function pfIllustrate(prompt,credentials){
  const res=await fetch('/api/image/'+(credentials?'test':'draw'),{
    method:'POST',headers:{'Content-Type':'application/json'},
    body:JSON.stringify({prompt,...credentials})
  })
  const result=await res.json()
  if(!res.ok)throw Error(result.error||'绘图请求失败')
  const photo=new Image()
  photo.src=result.image
  try{await photo.decode()}catch{throw Error('图片解码失败，请检查后重试。')}
  const size=240,canvas=document.createElement('canvas')
  canvas.width=canvas.height=size
  const ctx=canvas.getContext('2d')
  ctx.imageSmoothingQuality='high'
  ctx.drawImage(photo,0,0,size,size)
  const original=canvas.toDataURL('image/webp',.87)
  // Only clear near-white pixels connected to the edges, preserving enclosed highlights.
  const pixels=ctx.getImageData(0,0,size,size),d=pixels.data,queue=[],seen=new Uint8Array(size*size)
  function add(i){
    if(seen[i])return
    seen[i]=1
    const k=i*4,b=Math.min(d[k],d[k+1],d[k+2])
    if(b<221)return
    queue.push(i)
    d[k+3]=Math.min(d[k+3],Math.max(0,(248-b)*9))
  }
  for(let x=0;x<size;x++){add(x);add(size*(size-1)+x);add(x*size);add(x*size+size-1)}
  for(let j=0;j<queue.length;j++){
    const i=queue[j]
    if(i>=size)add(i-size)
    if(i<size*(size-1))add(i+size)
    if(i%size)add(i-1)
    if(i%size<size-1)add(i+1)
  }
  if(queue.length<size*size*.93)ctx.putImageData(pixels,0,0)
  return {src:canvas.toDataURL('image/webp',.87),original,full:photo.src}
}
