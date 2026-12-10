import {BookOpen,Loader2} from 'lucide-react';
import './reader-entry.css';

export default function ReaderOpening({cancel}:{cancel:()=>void}){
  return <div className="reader-entry" role="dialog" aria-modal="true" aria-label="Abriendo lector"><div className="reader-entry-content"><span className="reader-entry-icon"><BookOpen size={28}/></span><div role="status"><Loader2 size={22} className="spin"/><p>Abriendo tu libro…</p><span>Preparando la primera página.</span></div><button autoFocus className="button secondary" onClick={cancel}>Cancelar</button></div></div>;
}
