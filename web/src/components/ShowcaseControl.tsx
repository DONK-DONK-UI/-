import { useRef, useState } from 'react';
import { Copy, ExternalLink, Link2 } from 'lucide-react';
import '../styles/showcase.css';

export function ShowcaseControl({id,initialPath}:{id:string;initialPath:string|null}) {
  const [path,setPath]=useState(initialPath);
  const [busy,setBusy]=useState(false);
  const [message,setMessage]=useState('');
  const link=useRef<HTMLInputElement>(null);
  const url=path ? new URL(path,location.origin).href : '';
  async function toggle(){
    setBusy(true);
    setMessage('');
    try {
      const r=await fetch('/api/app/assets/'+encodeURIComponent(id)+'/showcase',{
        method:'PUT',headers:{'Content-Type':'application/json'},body:JSON.stringify({enabled:!path})
      });
      const d=await r.json();
      if(!r.ok) throw Error();
      setPath(d.path);
      if(d.path) requestAnimationFrame(()=>link.current?.closest('section')?.scrollIntoView({block:'center'}));
      setMessage(d.path?'链接已生成，可以复制分享。':'已设为私密，原链接已失效。');
    } catch {setMessage('暂时无法确认展示状态，请刷新后核对。')}
    finally {setBusy(false)}
  }
  return <section className="showcase-control">
    <div><Link2 size={17}/><strong>公开展示</strong><span>{path?'已开启':'私密'}</span>
      <button type="button" role="switch" aria-label="公开展示" aria-checked={!!path} disabled={busy} onClick={toggle}><i/></button>
    </div>
    <p>开启后，任何拿到链接的人都能查看作品名、配色、短句和气味描述。关闭后原链接失效。</p>
    {path && <>
      <input ref={link} readOnly aria-label="作品链接" value={url} onFocus={e=>e.target.select()}/>
      <div><button type="button" disabled={busy} onClick={async()=>{
        try {await navigator.clipboard.writeText(url);setMessage('链接已复制')}
        catch {link.current?.select();setMessage('请手动复制上方链接')}
      }}><Copy size={15}/>复制链接</button>
      <a href={path} target="_blank" rel="noreferrer"><ExternalLink size={15}/>查看访客页</a></div>
    </>}
    {message && <small role="status">{message}</small>}
  </section>
}
