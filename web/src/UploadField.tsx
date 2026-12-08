import {useEffect,useId,useRef,useState} from 'react';
import {Upload} from 'lucide-react';
import {IMAGE_ACCEPT,PDF_ACCEPT,validateUpload,type UploadKind} from './uploads';

export default function UploadField({name,label,kind='image',required=false,help}:{name:string;label:string;kind?:UploadKind;required?:boolean;help:string}){
  const [preview,setPreview]=useState(''),[filename,setFilename]=useState(''),[error,setError]=useState('');
  const id=useId();
  const input=useRef<HTMLInputElement>(null);
  useEffect(()=>()=>{if(preview)URL.revokeObjectURL(preview);},[preview]);
  return <div className="upload-field"><label className="file-label" htmlFor={id}>{label}<div className={'file-drop '+(filename?'has-file':'')+(error?' invalid-file':'')}>{preview?<img src={preview} alt={'Vista previa de '+label.toLowerCase()} onError={()=>{const message='No pudimos abrir esta imagen. Selecciona una imagen válida.';input.current?.setCustomValidity(message);setError(message);setPreview('');}}/>:<Upload size={25}/>}<strong>{filename||'Seleccionar archivo'}</strong><span id={id+'-help'}>{help}</span><input ref={input} id={id} name={name} type="file" accept={kind==='pdf'?PDF_ACCEPT:IMAGE_ACCEPT} required={required} aria-invalid={!!error} aria-describedby={id+'-help'+(error?' '+id+'-error':'')} onChange={event=>{const file=event.currentTarget.files?.[0];const message=file?validateUpload(file,kind):'';event.currentTarget.setCustomValidity(message);setError(message);setFilename(file?.name||'');setPreview(file&&!message&&kind==='image'?URL.createObjectURL(file):'');}}/></div></label>{error&&<p className="upload-field-error" id={id+'-error'} role="alert">{error}</p>}</div>;
}
