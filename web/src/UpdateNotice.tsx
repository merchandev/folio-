import {useEffect,useState} from 'react';
import {RefreshCw} from 'lucide-react';
import './update-notice.css';

export default function UpdateNotice(){
 const [available,setAvailable]=useState(false),[confirm,setConfirm]=useState(false),[message,setMessage]=useState('');
 useEffect(()=>{
  if(import.meta.env.DEV)return;
  const current=document.querySelector<HTMLScriptElement>('script[type="module"][src]')?.src;
  if(!current)return;
  let active=true,checking=false;const controller=new AbortController();
  async function check(){
   if(!active||checking||document.hidden||!document.querySelector('.authors-management,.books-management,.profile-workspace'))return;
   checking=true;
   try{const response=await fetch('/?_version_check='+Date.now(),{cache:'no-store',signal:controller.signal});if(!response.ok)return;
    const html=new DOMParser().parseFromString(await response.text(),'text/html');
    const src=html.querySelector('script[type="module"][src]')?.getAttribute('src');
    if(active&&src&&new URL(src,location.origin).href!==current)setAvailable(true);
   }catch{/* Keep the current work available when offline. */}finally{checking=false;}
  }
  const timer=setInterval(()=>void check(),60000);const focus=()=>void check();window.addEventListener('focus',focus);document.addEventListener('visibilitychange',focus);
  return()=>{active=false;controller.abort();clearInterval(timer);window.removeEventListener('focus',focus);document.removeEventListener('visibilitychange',focus);};
 },[]);
 function update(){
  if(document.querySelector('.inline-video-progress,.author-profile-editor .editor-actions button:disabled')){setMessage('Espera a que termine la carga antes de actualizar.');return;}
  const dirty=Array.from(document.querySelectorAll<HTMLInputElement|HTMLTextAreaElement>('.form-body input,.form-body textarea')).some(input=>input instanceof HTMLInputElement&&input.type==='file'?Boolean(input.files?.length):input instanceof HTMLInputElement&&['checkbox','radio'].includes(input.type)?input.checked!==input.defaultChecked:input.value!==input.defaultValue);
  if(dirty&&!confirm){setConfirm(true);setMessage('Hay cambios sin guardar. Al actualizar tendrás que volver a seleccionar los archivos y completar esos cambios.');return;}
  location.reload();
 }
 if(!available)return null;
 return <aside className="platform-update" role="status"><RefreshCw size={20}/><div><strong>Hay una actualización disponible</strong><p>{message||'Actualiza la plataforma para usar los formularios y límites más recientes.'}</p></div><button type="button" onClick={update}>{confirm?'Recargar de todos modos':'Actualizar plataforma'}</button></aside>;
}
