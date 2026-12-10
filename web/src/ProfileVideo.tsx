import {useEffect,useRef,useState} from 'react';
import {PlayCircle,RotateCcw} from 'lucide-react';
import './profile-video.css';

type VideoAuthor={id:string;name:string;video?:string|null;banner?:string|null};
export default function ProfileVideo({author,compact=false}:{author:VideoAuthor;compact?:boolean}){
  const player=useRef<HTMLVideoElement>(null),[error,setError]=useState(false);
  useEffect(()=>{setError(false);},[author.id,author.video]);
  if(!author.video)return null;
  return <section className={'profile-video'+(compact?' compact':'')} aria-label={'Video de presentación de '+author.name}><div className="profile-video-heading"><span className="profile-video-mark"><PlayCircle size={21}/></span><div><h3>Video de presentación</h3><p>Conoce a {author.name}</p></div></div><video key={author.id+author.video} ref={player} controls tabIndex={0} playsInline preload="metadata" poster={author.banner||undefined} src={author.video} aria-label={'Video de '+author.name} onError={()=>setError(true)} onLoadedMetadata={()=>setError(false)}>Tu navegador no puede reproducir este video.</video>{error&&<div className="profile-video-error" role="status"><p>No pudimos reproducir el video. Intenta cargarlo de nuevo o utiliza un navegador compatible con MP4 y WebM.</p><button type="button" onClick={()=>{setError(false);player.current?.load();}}><RotateCcw size={16}/>Volver a cargar</button></div>}</section>;
}
