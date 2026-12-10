import {useEffect,useRef,useState} from 'react';
import {AlertCircle,Loader2,PlayCircle,RotateCcw} from 'lucide-react';
import './profile-video.css';

export type VideoDetails={video?:string|null;video_poster?:string|null;video_status?:'queued'|'processing'|'ready'|'failed'|null;video_error?:string|null;video_progress?:number;video_queue_position?:number|null};
type VideoAuthor=VideoDetails&{id:string;name:string;banner?:string|null};
export const isVideoProcessing=(author:VideoDetails)=>author.video_status==='queued'||author.video_status==='processing';

export function VideoProcessingNotice({author}:{author:VideoDetails}){
  if(!isVideoProcessing(author)&&author.video_status!=='failed')return null;
  const failed=author.video_status==='failed';
  return <div className={'video-processing-notice'+(failed?' is-failed':'')} role="status">
    {failed?<AlertCircle size={21}/>:<Loader2 size={21} className="spin"/>}
    <div><strong>{failed?'No pudimos preparar el video':author.video_status==='queued'?'Video recibido · En cola':'Preparando tu video'}</strong><p>{failed?(author.video_error||'Selecciona otro archivo y vuelve a guardarlo.'):'Estamos preparando una versión compatible y más ligera. Puedes seguir usando la plataforma mientras termina.'}</p>{author.video&&<small>{failed?'El video anterior continúa publicado.':'El video actual seguirá publicado hasta que la nueva versión esté lista.'}</small>}</div>
  </div>;
}

export default function ProfileVideo({author,compact=false}:{author:VideoAuthor;compact?:boolean}){
  const player=useRef<HTMLVideoElement>(null),section=useRef<HTMLElement>(null),waitTimer=useRef<ReturnType<typeof setTimeout>|null>(null);
  const [error,setError]=useState(false),[waiting,setWaiting]=useState(false),[visible,setVisible]=useState(()=>typeof IntersectionObserver==='undefined');
  function clearWaiting(){if(waitTimer.current)clearTimeout(waitTimer.current);waitTimer.current=null;setWaiting(false);}
  function preparing(){if(waitTimer.current)clearTimeout(waitTimer.current);waitTimer.current=setTimeout(()=>{waitTimer.current=null;if(player.current&&!player.current.paused&&player.current.readyState<3)setWaiting(true);},300);}
  useEffect(()=>{setError(false);clearWaiting();},[author.id,author.video]);
  useEffect(()=>{if(!author.video||!section.current)return;if(typeof IntersectionObserver==='undefined'){setVisible(true);return;}const observer=new IntersectionObserver(entries=>{if(entries.some(entry=>entry.isIntersecting)){setVisible(true);observer.disconnect();}},{rootMargin:'120px'});observer.observe(section.current);return()=>observer.disconnect();},[author.id,author.video]);
  useEffect(()=>{const video=player.current;return()=>{if(waitTimer.current)clearTimeout(waitTimer.current);video?.pause();};},[author.video]);
  if(!author.video)return null;
  return <section ref={section} className={'profile-video'+(compact?' compact':'')} aria-label={'Video de presentación de '+author.name}>
    <div className="profile-video-heading"><span className="profile-video-mark"><PlayCircle size={21}/></span><div><h3>Video de presentación</h3><p>Conoce a {author.name}</p></div></div>
    <div className="profile-video-player"><video key={author.id+author.video} ref={player} controls tabIndex={0} playsInline preload="metadata" poster={author.video_poster||author.banner||undefined} src={visible?author.video:undefined} aria-label={'Video de '+author.name} onPlay={event=>{setError(false);document.querySelectorAll('video').forEach(video=>{if(video!==event.currentTarget)video.pause();});preparing();}} onWaiting={preparing} onStalled={preparing} onPlaying={clearWaiting} onCanPlay={clearWaiting} onSeeked={clearWaiting} onPause={clearWaiting} onEnded={clearWaiting} onLoadedMetadata={()=>setError(false)} onError={()=>{clearWaiting();setError(true);}}>Tu navegador no puede reproducir este video.</video>{waiting&&!error&&<div className="profile-video-buffering" role="status"><Loader2 size={21} className="spin"/><span>Cargando video…</span></div>}</div>
    {error&&<div className="profile-video-error" role="status"><p>No pudimos reproducir el video. Comprueba tu conexión y vuelve a cargarlo.</p><button type="button" onClick={()=>{setError(false);clearWaiting();setVisible(true);player.current?.load();}}><RotateCcw size={16}/>Volver a cargar</button></div>}
  </section>;
}
