import {useEffect,useRef,useState} from 'react';
import {CheckCircle2,Clock3,Loader2,Upload,Video} from 'lucide-react';
import {VIDEO_ACCEPT,VIDEO_UPLOAD_HELP,validateUpload} from './uploads';
import {isVideoProcessing,type VideoDetails} from './ProfileVideo';

type Author=VideoDetails&{id:string;name:string};
export default function InlineAuthorVideo({author,uploaded}:{author:Author;uploaded:(video:VideoDetails)=>void}){
 const [file,setFile]=useState<File|null>(null),[progress,setProgress]=useState<number|null>(null),[error,setError]=useState('');
 const input=useRef<HTMLInputElement>(null),request=useRef<XMLHttpRequest|null>(null);
 useEffect(()=>()=>{const xhr=request.current;if(xhr){xhr.onload=null;xhr.onerror=null;xhr.onabort=null;xhr.upload.onprogress=null;xhr.abort();}},[]);
 const pending=isVideoProcessing(author),uploading=progress!==null;
 function upload(){
  if(!file||uploading)return;
  const validation=validateUpload(file,'video');if(validation){setError(validation);return;}
  const body=new FormData();body.set('video',file);
  const xhr=new XMLHttpRequest();request.current=xhr;setError('');setProgress(0);
  xhr.open('PUT','/api/admin/authors/'+author.id+'/video');xhr.withCredentials=true;
  xhr.upload.onprogress=event=>{if(event.lengthComputable)setProgress(Math.min(100,Math.round(event.loaded/event.total*100)));};
  xhr.onload=()=>{request.current=null;setProgress(null);let data;try{data=JSON.parse(xhr.responseText);}catch{setError('La carga se interrumpió antes de llegar completa al servidor (HTTP '+xhr.status+'). Vuelve a intentarlo.');return;}
   if(xhr.status<200||xhr.status>=300){setError(data.error||'No se pudo cargar el video.');return;}
   setFile(null);if(input.current)input.current.value='';uploaded(data);
  };
  xhr.onerror=()=>{request.current=null;setProgress(null);setError('Se interrumpió la conexión. Comprueba tu red y vuelve a intentarlo.');};
  xhr.onabort=()=>{request.current=null;setProgress(null);};
  xhr.send(body);
 }
 return <div className="inline-author-video">
  <span className={'inline-video-state '+(pending?'is-pending':author.video?'is-ready':'')}>
   {pending?<Clock3 size={14}/>:author.video?<CheckCircle2 size={14}/>:<Video size={14}/>}
   {pending?(author.video_status==='queued'?'En cola'+(author.video_queue_position?' · posición '+author.video_queue_position:''):'Preparando · '+(author.video_progress||0)+' %'):author.video_status==='failed'?'Error al preparar':author.video?'Publicado':'Sin video'}
  </span>
  {author.video_status==='processing'&&<progress className="inline-conversion-progress" max={100} value={author.video_progress||0} aria-label={'Progreso de preparación de '+author.name}/>}
  {pending&&<small>{author.video?'El anterior sigue publicado.':'Se publicará al terminar.'}</small>}
  {author.video_status==='failed'&&<small className="inline-video-error">{author.video_error||'Selecciona otro archivo para reintentar.'}</small>}
  <label className={'inline-video-picker'+(uploading?' is-disabled':'')}>
   <Upload size={14}/>{file?'Cambiar archivo':author.video||pending?'Reemplazar video':'Subir video'}
   <input ref={input} type="file" accept={VIDEO_ACCEPT} disabled={uploading} aria-label={'Seleccionar video de '+author.name} onChange={event=>{const selected=event.target.files?.[0];if(!selected)return;const message=validateUpload(selected,'video');setError(message);setFile(message?null:selected);if(message)event.target.value='';}}/>
  </label>
  {file&&<><span className="inline-video-filename" title={file.name}>{file.name}</span><small>{(file.size/1024/1024).toLocaleString('es',{maximumFractionDigits:1})} MB</small></>}
  {uploading?<div className="inline-video-progress" role="status"><span><Loader2 size={13} className="spin"/>{progress===100?'Guardando…':'Subiendo · '+progress+' %'}</span><progress max={100} value={progress} aria-label={'Progreso de carga de '+author.name}/></div>:file&&<button type="button" className="inline-video-send" onClick={upload}><Upload size={14}/>Cargar video</button>}
  {error&&<p className="inline-video-error" role="alert">{error}</p>}
  {!file&&!uploading&&<small>{VIDEO_UPLOAD_HELP}</small>}
 </div>;
}
