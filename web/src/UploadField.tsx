import {useEffect,useId,useRef,useState} from 'react';
import {Upload,Video} from 'lucide-react';
import {IMAGE_ACCEPT,PDF_ACCEPT,VIDEO_ACCEPT,validateUpload,type UploadKind} from './uploads';

export default function UploadField({name,label,kind='image',required=false,help}:{name:string;label:string;kind?:UploadKind;required?:boolean;help:string}){
  const [preview,setPreview]=useState(''),[filename,setFilename]=useState(''),[error,setError]=useState('');
  const id=useId();
  const input=useRef<HTMLInputElement>(null);
  useEffect(()=>()=>{if(preview)URL.revokeObjectURL(preview);},[preview]);
  function invalidPreview(message:string){input.current?.setCustomValidity(message);setError(message);setPreview('');}
  return <div className="upload-field">
    <label className="file-label" htmlFor={id}>{label}<div className={'file-drop '+(filename?'has-file':'')+(error?' invalid-file':'')}>
      {preview&&kind==='image'?<img src={preview} alt={'Vista previa de '+label.toLowerCase()} onError={()=>invalidPreview('No pudimos abrir esta imagen. Selecciona una imagen válida.')}/>:kind==='video'?<Video size={28}/>:<Upload size={25}/>}
      <strong>{filename||'Seleccionar archivo'}</strong><span id={id+'-help'}>{help}</span>
      <input ref={input} id={id} name={name} type="file" accept={kind==='video'?VIDEO_ACCEPT:kind==='pdf'?PDF_ACCEPT:IMAGE_ACCEPT} required={required} aria-invalid={!!error} aria-describedby={id+'-help'+(error?' '+id+'-error':'')} onChange={event=>{const file=event.currentTarget.files?.[0];const message=file?validateUpload(file,kind):'';event.currentTarget.setCustomValidity(message);setError(message);setFilename(file?.name||'');setPreview(file&&!message&&(kind==='image'||kind==='video')?URL.createObjectURL(file):'');}}/>
    </div></label>
    {preview&&kind==='video'&&<div className="upload-video-preview"><video key={preview} src={preview} controls tabIndex={0} playsInline preload="metadata" aria-label="Vista previa del video seleccionado" onError={()=>invalidPreview('No pudimos reproducir este video. Exporta a MP4 con H.264 o selecciona un WebM compatible.')}/></div>}
    {error&&<p className="upload-field-error" id={id+'-error'} role="alert">{error}</p>}
  </div>;
}
