import {useEffect,useId,useRef,useState} from 'react';
import {Upload,Video} from 'lucide-react';
import {IMAGE_ACCEPT,PDF_ACCEPT,VIDEO_ACCEPT,validateUpload,type UploadKind} from './uploads';

export default function UploadField({name,label,kind='image',required=false,help}:{name:string;label:string;kind?:UploadKind;required?:boolean;help:string}){
  const [preview,setPreview]=useState(''),[filename,setFilename]=useState(''),[error,setError]=useState(''),[previewNotice,setPreviewNotice]=useState('');
  const id=useId();
  const input=useRef<HTMLInputElement>(null);
  useEffect(()=>()=>{if(preview)URL.revokeObjectURL(preview);},[preview]);
  function invalidPreview(message:string){input.current?.setCustomValidity(message);setError(message);setPreview('');}
  return <div className="upload-field">
    <label className="file-label" htmlFor={id}>{label}<div className={'file-drop '+(filename?'has-file':'')+(error?' invalid-file':'')}>
      {preview&&kind==='image'?<img src={preview} alt={'Vista previa de '+label.toLowerCase()} onError={()=>invalidPreview('No pudimos abrir esta imagen. Selecciona una imagen válida.')}/>:kind==='video'?<Video size={28}/>:<Upload size={25}/>}
      <strong>{filename||'Seleccionar archivo'}</strong><span id={id+'-help'}>{help}</span>
      <input ref={input} id={id} name={name} type="file" accept={kind==='video'?VIDEO_ACCEPT:kind==='pdf'?PDF_ACCEPT:IMAGE_ACCEPT} required={required} aria-invalid={!!error} aria-describedby={id+'-help'+(error?' '+id+'-error':'')+(previewNotice?' '+id+'-notice':'')} onChange={event=>{const file=event.currentTarget.files?.[0];const message=file?validateUpload(file,kind):'';const conversionPreview=kind==='video'&&!!file&&(/\.avi$/i.test(file.name)||['video/x-msvideo','video/avi','video/msvideo','application/x-troff-msvideo'].includes(file.type.toLowerCase()));event.currentTarget.setCustomValidity(message);setError(message);setPreviewNotice(file&&!message&&conversionPreview?'Este video se preparará después de guardar. Podrás reproducirlo cuando termine.':'');setFilename(file?.name||'');setPreview(file&&!message&&!conversionPreview&&(kind==='image'||kind==='video')?URL.createObjectURL(file):'');}}/>
    </div></label>
    {preview&&kind==='video'&&<div className="upload-video-preview"><video key={preview} src={preview} controls tabIndex={0} playsInline preload="metadata" aria-label="Vista previa del video seleccionado" onPlay={event=>{document.querySelectorAll('video').forEach(video=>{if(video!==event.currentTarget)video.pause();});}} onError={()=>{setPreviewNotice('La vista previa no está disponible en este navegador. Puedes guardar el archivo: prepararemos una versión compatible para tus lectores.');setPreview('');}}/></div>}
    {previewNotice&&<p className="upload-video-notice" id={id+'-notice'} role="status">{previewNotice}</p>}
    {error&&<p className="upload-field-error" id={id+'-error'} role="alert">{error}</p>}
  </div>;
}
