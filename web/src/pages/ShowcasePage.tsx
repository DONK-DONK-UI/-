import { useEffect, useState } from 'react';
import { Link, useParams } from 'react-router-dom';
import { Logo } from '../components/Logo';
import { cardBackground } from '../lib/share-card';

type PublicWork={name:string;tagline:string;description:string;cardTone?:string};
export function ShowcasePage(){
  const {token}=useParams();
  const [work,setWork]=useState<PublicWork>();
  const [message,setMessage]=useState('正在打开作品…');
  useEffect(()=>{
    let request:AbortController|undefined;
    async function load(){
      request?.abort();
      const current=request=new AbortController();
      try{
        const r=await fetch('/api/app/show/'+encodeURIComponent(token || ''),{cache:'no-store',signal:current.signal});
        if(!r.ok) throw Error(String(r.status));
        const d=await r.json();
        if(!current.signal.aborted)setWork(d.work);
      }catch(e){
        if(current.signal.aborted)return;
        setWork(undefined);
        setMessage(e instanceof Error && e.message==='404'?'作品未公开或链接已失效':'暂时无法打开作品，请刷新重试');
      }
    }
    setWork(undefined);
    void load();
    window.addEventListener('focus',load);
    window.addEventListener('pageshow',load);
    return ()=>{request?.abort();window.removeEventListener('focus',load);window.removeEventListener('pageshow',load)};
  },[token]);
  return <main className="scent-show"><article>
    <header><Logo size={32} tone="auto"/>SUNSHINE<small>个人气味作品</small></header>
    {work ? <>
      <section style={cardBackground(work)}><small>DIGITAL SCENT / PERSONAL EDITION</small><h1>{work.name}</h1></section>
      <h2>{work.tagline}</h2>
      <p>{work.description}</p>
    </> : <h2 role="status">{message}</h2>}
    <footer><small>PERSONAL SCENT ARCHIVE</small><Link to="/app/make">我也想调一支香 →</Link></footer>
  </article></main>
}
