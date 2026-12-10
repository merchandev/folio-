import {useEffect,useRef,useState} from 'react';
import {getDocument,GlobalWorkerOptions,type PDFDocumentProxy,type RenderTask} from 'pdfjs-dist';
import workerUrl from 'pdfjs-dist/build/pdf.worker.min.mjs?url';
import {PageFlip} from 'page-flip';
import {BookOpen,ChevronLeft,ChevronRight,Download,Expand,Minimize,ZoomIn,X,Loader2,RotateCcw} from 'lucide-react';
import './reader.css';
import {bindReaderTouch} from './readerTouch';
import {createReaderFold} from './readerFold';

GlobalWorkerOptions.workerSrc=workerUrl+'?module';
type Book={id:string;title:string;author:string};
export default function FlipbookReader({book,close,download}:{book:Book;close:()=>void;download:()=>void}){
  const root=useRef<HTMLDivElement>(null),stage=useRef<HTMLDivElement>(null),flip=useRef<PageFlip|null>(null),position=useRef(0),zoomButton=useRef<HTMLButtonElement>(null);
  const [pdf,setPdf]=useState<PDFDocumentProxy|null>(null),[error,setError]=useState(''),[loading,setLoading]=useState(true),[retry,setRetry]=useState(0),[progress,setProgress]=useState(0);
  const [size,setSize]=useState({width:0,height:0}),[ratio,setRatio]=useState(1.414),[page,setPage]=useState(0),[input,setInput]=useState('1'),[portrait,setPortrait]=useState(true),[ready,setReady]=useState(false),[turning,setTurning]=useState(false);
  const [zoomed,setZoomed]=useState(false),[fullscreen,setFullscreen]=useState(false),[textOpen,setTextOpen]=useState(false),[pageText,setPageText]=useState(''),[textError,setTextError]=useState(''),[renderError,setRenderError]=useState('');
  const [reducedMotion,setReducedMotion]=useState(()=>matchMedia('(prefers-reduced-motion: reduce)').matches);

  useEffect(()=>{const previous=document.activeElement as HTMLElement;root.current?.querySelector<HTMLButtonElement>('button')?.focus();return()=>previous?.focus();},[]);
  useEffect(()=>{const media=matchMedia('(prefers-reduced-motion: reduce)');const update=()=>setReducedMotion(media.matches);media.addEventListener('change',update);return()=>media.removeEventListener('change',update);},[]);
  useEffect(()=>{const update=()=>setFullscreen(!!document.fullscreenElement);document.addEventListener('fullscreenchange',update);return()=>document.removeEventListener('fullscreenchange',update);},[]);
  useEffect(()=>{
    let active=true,passwordRequired=false;setLoading(true);setError('');setPdf(null);setReady(false);setTextOpen(false);setProgress(0);position.current=0;setPage(0);
    // Request only the PDF ranges needed for the visible pages. PDF.js requires
    // both flags to stop streaming/prefetching the rest of a large document.
    const task=getDocument({url:'/api/books/'+book.id+'/read',disableStream:true,disableAutoFetch:true,rangeChunkSize:262144,cMapUrl:'/pdfjs/cmaps/',cMapPacked:true,standardFontDataUrl:'/pdfjs/standard_fonts/',wasmUrl:'/pdfjs/wasm/',iccUrl:'/pdfjs/iccs/',enableXfa:false});
    task.onProgress=({loaded,total}:{loaded:number;total:number})=>{if(active&&total)setProgress(Math.min(100,Math.round(loaded/total*100)));};
    task.onPassword=()=>{passwordRequired=true;if(active){setError('Este PDF está protegido con contraseña. Puedes descargarlo para abrirlo en un lector compatible.');setLoading(false);}void task.destroy();};
    task.promise.then(async document=>{const first=await document.getPage(1);const viewport=first.getViewport({scale:1});if(!active)return;setRatio(viewport.height/viewport.width);setPdf(document);setLoading(false);}).catch(reason=>{if(!active||passwordRequired)return;setError(reason?.name==='InvalidPDFException'?'El archivo no se puede interpretar como un PDF válido. Puedes intentar descargarlo.':'No pudimos abrir este libro. Puede haber sido retirado o la conexión se interrumpió.');setLoading(false);});
    return()=>{active=false;void task.destroy();};
  },[book.id,retry]);

  useEffect(()=>{if(!stage.current)return;const element=stage.current;let frame=0;const update=()=>{cancelAnimationFrame(frame);frame=requestAnimationFrame(()=>{const bounds=element.getBoundingClientRect();setSize(previous=>Math.abs(previous.width-bounds.width)>1||Math.abs(previous.height-bounds.height)>1?{width:bounds.width,height:bounds.height}:previous);});};const observer=new ResizeObserver(update);observer.observe(element);update();return()=>{cancelAnimationFrame(frame);observer.disconnect();};},[]);

  useEffect(()=>{
    if(!pdf||!stage.current||size.width<1||size.height<1)return;
    let disposed=false;const tasks=new Set<RenderTask>(),rendered=new Map<number,{image:HTMLImageElement;url:string}>(),pending=new Set<number>();let queue:number[]=[],running=0,opening=true,prefetchFrame=0;
    setReady(false);setRenderError('');
    const spread=size.width>=760&&pdf.numPages>1;
    const width=Math.max(80,Math.floor(Math.min((size.width-32)/(spread?2:1),(size.height-30)/ratio,spread?610:760))),height=Math.round(width*ratio);
    const host=document.createElement('div');host.className='reader-book';host.style.width=width*(spread?2:1)+'px';host.style.height=height+'px';stage.current.append(host);
    const pages=Array.from({length:pdf.numPages},(_,index)=>{const element=document.createElement('div');element.className='reader-page';element.dataset.page=String(index+1);element.setAttribute('role','img');element.setAttribute('aria-label','Página '+(index+1)+' de '+pdf.numPages);const placeholder=document.createElement('span');placeholder.className='reader-page-placeholder';placeholder.textContent='Preparando página '+(index+1)+'…';element.append(placeholder);return element;});
    const initial=Math.min(position.current,pdf.numPages-1);
    function centerCover(index:number){const offset=!spread?0:index===0?-width/2:index===pdf!.numPages-1&&pdf!.numPages%2===0?width/2:0;host.style.transform=`translateX(${offset}px)`;}
    centerCover(initial);
    const engine=new PageFlip(host,{width,height,size:'fixed',autoSize:false,usePortrait:true,showCover:spread,drawShadow:!reducedMotion,maxShadowOpacity:.32,flippingTime:850,showPageCorners:!reducedMotion,mobileScrollSupport:false,swipeDistance:25,useMouseEvents:!reducedMotion,clickEventForward:false,startPage:initial});flip.current=engine;
    setPortrait(!spread);
    async function render(index:number){
      pending.add(index);running++;
      try{const documentPage=await pdf!.getPage(index+1);if(disposed)return;const natural=documentPage.getViewport({scale:1});const density=Math.min(devicePixelRatio||1,2);const scale=Math.min(width/natural.width,height/natural.height)*density;const viewport=documentPage.getViewport({scale});const canvas=document.createElement('canvas');canvas.width=Math.ceil(viewport.width);canvas.height=Math.ceil(viewport.height);canvas.setAttribute('aria-hidden','true');
        const task=documentPage.render({canvas,viewport,background:'#fff'});tasks.add(task);try{await task.promise;}finally{tasks.delete(task);}
        if(disposed){canvas.width=0;canvas.height=0;return;}
        // Images keep their bitmap when PageFlip clones a leaf for a mobile turn.
        const blob=await new Promise<Blob>((resolve,reject)=>canvas.toBlob(value=>value?resolve(value):reject(new Error('No se pudo preparar la página.')),'image/png'));canvas.width=0;canvas.height=0;if(disposed)return;
        const url=URL.createObjectURL(blob),image=new Image();image.src=url;image.setAttribute('aria-hidden','true');image.draggable=false;try{await image.decode();}catch{URL.revokeObjectURL(url);throw new Error('No se pudo mostrar la página.');}if(disposed){URL.revokeObjectURL(url);return;}
        pages[index].querySelector('.reader-page-placeholder')?.remove();pages[index].append(image);rendered.set(index,{image,url});if(index===engine.getCurrentPageIndex())setReady(true);if(index===initial){opening=false;
          // Paint the first leaf before spending bandwidth/CPU on the next turn.
          prefetchFrame=requestAnimationFrame(()=>{prefetchFrame=requestAnimationFrame(()=>{if(!disposed)windowAround(engine.getCurrentPageIndex());});});
        }
      }catch(reason){if(!disposed&&(reason as Error)?.name!=='RenderingCancelledException'){const placeholder=pages[index].querySelector('.reader-page-placeholder');if(placeholder)placeholder.textContent='No se pudo mostrar esta página.';setRenderError('Una página no se ha podido renderizar. Puedes reintentar la carga o descargar el PDF.');}}
      finally{running--;pending.delete(index);pump();}
    }
    function pump(){if(disposed)return;while(running<(opening?1:2)&&queue.length){const index=queue.shift()!;if(!rendered.has(index)&&!pending.has(index))void render(index);}}
    function windowAround(index:number){
      setReady(rendered.has(index));
      const visible=spread&&index>0&&index<pdf!.numPages-1?2:1;
      // Mobile prepares one next leaf; desktop prepares the next spread.
      const near=(opening?[index]:[...Array.from({length:visible+(spread?2:1)},(_,offset)=>index+offset),index-1]).filter(value=>value>=0&&value<pdf!.numPages);queue=near.filter(value=>!rendered.has(value)&&!pending.has(value));
      for(const [old,entry] of rendered)if(Math.abs(old-index)>(spread?5:2)){entry.image.remove();URL.revokeObjectURL(entry.url);rendered.delete(old);const placeholder=document.createElement('span');placeholder.className='reader-page-placeholder';placeholder.textContent='Preparando página '+(old+1)+'…';pages[old].prepend(placeholder);}
      pump();
    }
    engine.on('flip',event=>{const index=Number(event.data);if(disposed)return;position.current=index;centerCover(index);setPage(index);setInput(String(index+1));windowAround(index);});
    engine.on('changeState',event=>{if(!disposed)setTurning(event.data!=='read');});
    engine.on('init',()=>{if(!disposed){const index=engine.getCurrentPageIndex();position.current=index;setPortrait(engine.getOrientation()==='portrait');centerCover(index);setPage(index);setInput(String(index+1));windowAround(index);}});
    engine.loadFromHTML(pages);windowAround(initial);
    const folding=reducedMotion?undefined:createReaderFold(engine,direction=>{const index=engine.getCurrentPageIndex(),landscape=engine.getOrientation()==='landscape',step=landscape&&index>0?2:1,target=direction===1?index+step:index-(landscape&&index>1?2:1);if(disposed||target<0||target>=pdf.numPages)return false;return rendered.has(index)&&rendered.has(target)&&(!landscape||target===pdf.numPages-1||rendered.has(target+1));});
    const removeTouch=bindReaderTouch(host,()=>!disposed&&rendered.has(engine.getCurrentPageIndex())&&engine.getState()==='read'&&pdf.numPages>1,(direction,corner)=>{const index=engine.getCurrentPageIndex(),last=index+(engine.getOrientation()==='landscape'&&index>0&&index<pdf.numPages-1?2:1);if(direction===-1&&index===0||direction===1&&last>=pdf.numPages)return;try{if(reducedMotion){if(direction===1)engine.turnToNextPage();else engine.turnToPrevPage();}else if(direction===1)engine.flipNext(corner);else engine.flipPrev(corner);}catch{/* Ignore the boundary or a reader being closed. */}},{fold:folding});
    return()=>{disposed=true;cancelAnimationFrame(prefetchFrame);removeTouch();queue=[];for(const task of tasks)task.cancel();engine.destroy();for(const entry of rendered.values())URL.revokeObjectURL(entry.url);if(flip.current===engine)flip.current=null;setTurning(false);};
  },[pdf,size.width,size.height,ratio,reducedMotion]);

  useEffect(()=>{let active=true;setPageText('');setTextError('');if(pdf&&ready&&textOpen){const count=!portrait&&page>0&&page<pdf.numPages-1?2:1;void Promise.all(Array.from({length:count},async(_,offset)=>{const item=await pdf.getPage(page+1+offset);const content=await item.getTextContent();return `Página ${page+1+offset}\n`+(content.items.map(item=>'str' in item?item.str:'').join(' ')||'Esta página contiene imágenes o no tiene texto extraíble.');})).then(text=>{if(active)setPageText(text.join('\n\n'));}).catch(()=>{if(active)setTextError('No se pudo extraer el texto de estas páginas.');});}return()=>{active=false;};},[pdf,page,portrait,ready,textOpen]);
  function turn(direction:-1|1){if(!flip.current||turning)return;try{if(reducedMotion){if(direction===1)flip.current.turnToNextPage();else flip.current.turnToPrevPage();}else if(direction===1)flip.current.flipNext('bottom');else flip.current.flipPrev('bottom');}catch{/* The first and last leaves cannot turn further. */}}
  function goTo(value:number){if(!flip.current||!pdf||!Number.isFinite(value)||flip.current.getState()!=='read')return;const index=Math.max(0,Math.min(pdf.numPages-1,Math.round(value)-1));try{flip.current.turnToPage(index);}catch{/* Ignore a request during teardown. */}}
  function keyboard(event:React.KeyboardEvent){const target=event.target as HTMLElement;if(event.key==='Tab'){const scope=root.current?.querySelector('.reader-zoom')||root.current;const controls=Array.from(scope?.querySelectorAll<HTMLElement>('button:not([disabled]),a[href],input,summary')||[]);if(event.shiftKey&&document.activeElement===controls[0]){event.preventDefault();controls.at(-1)?.focus();}else if(!event.shiftKey&&document.activeElement===controls.at(-1)){event.preventDefault();controls[0]?.focus();}return;}if(zoomed){if(event.key==='Escape'){event.stopPropagation();event.preventDefault();setZoomed(false);zoomButton.current?.focus();}return;}if(['INPUT','TEXTAREA','SUMMARY'].includes(target.tagName))return;if(event.key==='ArrowRight'){event.preventDefault();turn(1);}if(event.key==='ArrowLeft'){event.preventDefault();turn(-1);}if(event.key==='Home'){event.preventDefault();goTo(1);}if(event.key==='End'){event.preventDefault();goTo(pdf?.numPages||1);}}
  async function toggleFullscreen(){try{if(document.fullscreenElement)await document.exitFullscreen();else await root.current?.requestFullscreen();}catch{setRenderError('Tu navegador no permite pantalla completa. Puedes usar el botón de ampliar página.');}}
  const lastVisible=pdf?Math.min(pdf.numPages,page+(!portrait&&page>0&&page<pdf.numPages-1?2:1)):0;
  return <div className="reader-overlay"><div ref={root} className="flipbook-reader" role="dialog" aria-modal="true" aria-label={'Leer '+book.title} onKeyDown={keyboard}>
    <header className="reader-header"><div className="reader-title"><span><BookOpen size={17}/>FERIA DEL LIBRO · LECTURA</span><h2>{book.title}</h2><p>{book.author}</p></div><div className="reader-header-actions"><button className="reader-download" onClick={download} aria-label="Descargar PDF"><Download size={19}/><span>Descargar PDF</span></button><button className="reader-close" onClick={close} aria-label="Cerrar lector"><X size={23}/></button></div></header>
    <div className="reader-stage" ref={stage} aria-label="Páginas del libro virtual">
      {(loading||(!ready&&!error&&pdf))&&<div className="reader-loading" role="status"><Loader2 size={30} className="spin"/><p>{loading?'Abriendo tu libro…':'Preparando las páginas…'}</p>{loading&&progress>0&&<span>{progress}%</span>}</div>}
      {error&&<div className="reader-error" role="alert"><BookOpen size={34}/><h3>No pudimos abrir el libro</h3><p>{error}</p><div><button onClick={()=>setRetry(value=>value+1)}><RotateCcw size={17}/>Reintentar</button><button onClick={download}><Download size={17}/>Descargar PDF</button></div></div>}
    </div>
    {renderError&&!error&&<p className="reader-render-error" role="status">{renderError}<button onClick={()=>setRetry(value=>value+1)}>Reintentar</button></p>}
    <footer className="reader-controls"><div className="reader-navigation"><button aria-label="Página anterior" onClick={()=>turn(-1)} disabled={!ready||turning||page===0}><ChevronLeft size={22}/></button><form className="reader-page-picker" onSubmit={event=>{event.preventDefault();goTo(Number(input));}}><label htmlFor="reader-page">Página</label><input id="reader-page" aria-label="Página" type="number" min={1} max={pdf?.numPages||1} value={input} disabled={!ready||turning} onChange={event=>setInput(event.target.value)} onBlur={()=>{if(input.trim())goTo(Number(input));else setInput(String(page+1));}}/><span>de {pdf?.numPages||'—'}</span></form><button aria-label="Página siguiente" onClick={()=>turn(1)} disabled={!ready||turning||lastVisible>=(pdf?.numPages||1)}><ChevronRight size={22}/></button></div><span className="reader-position" role="status">{ready?(lastVisible>page+1?`Páginas ${page+1}–${lastVisible}`:`Página ${page+1}`):'Preparando lectura'}</span><div className="reader-view-actions"><button ref={zoomButton} aria-label="Ampliar página" onClick={()=>setZoomed(true)} disabled={!ready}><ZoomIn size={20}/><span>Ampliar</span></button>{document.fullscreenEnabled&&<button aria-label={fullscreen?'Salir de pantalla completa':'Pantalla completa'} onClick={toggleFullscreen}>{fullscreen?<Minimize size={19}/>:<Expand size={19}/>}</button>}</div></footer>
    <div className="reader-progress"><span style={{width:pdf?`${lastVisible/pdf.numPages*100}%`:'0%'}}/></div>
    <div className="reader-bottom"><p>{pdf?.numPages===1?'Este PDF contiene una sola página.':reducedMotion?'Desliza a izquierda o derecha, o usa las flechas.':portrait?'Arrastra desde un borde para doblar la hoja, o desliza para pasar de página.':'Desliza a izquierda o derecha, o arrastra las esquinas para pasar las hojas.'}</p>{pdf&&<details className="reader-text" onToggle={event=>setTextOpen(event.currentTarget.open)}><summary>{lastVisible>page+1?`Texto de las páginas ${page+1}–${lastVisible}`:`Texto de la página ${page+1}`}</summary><p>{textError||pageText||'Preparando el texto de esta página…'}</p></details>}</div>
    {zoomed&&pdf&&<PageZoom pdf={pdf} page={page} close={()=>{setZoomed(false);zoomButton.current?.focus();}}/>}
  </div></div>;
}

function PageZoom({pdf,page,close}:{pdf:PDFDocumentProxy;page:number;close:()=>void}){
  const canvas=useRef<HTMLCanvasElement>(null),closeButton=useRef<HTMLButtonElement>(null);const [error,setError]=useState('');
  useEffect(()=>{closeButton.current?.focus();let cancelled=false,task:RenderTask|undefined;pdf.getPage(page+1).then(item=>{if(cancelled||!canvas.current)return;const base=item.getViewport({scale:1});const viewport=item.getViewport({scale:Math.min(2400/base.width,2.5)});canvas.current.width=Math.ceil(viewport.width);canvas.current.height=Math.ceil(viewport.height);task=item.render({canvas:canvas.current,viewport});return task.promise;}).catch(reason=>{if(!cancelled&&reason?.name!=='RenderingCancelledException')setError('No se pudo ampliar esta página.');});return()=>{cancelled=true;task?.cancel();};},[pdf,page]);
  return <div className="reader-zoom" role="dialog" aria-modal="true" aria-label={'Página '+(page+1)+' ampliada'}><div className="reader-zoom-header"><span>Página {page+1} · Desplázate para explorar</span><button ref={closeButton} onClick={close} aria-label="Cerrar ampliación"><X size={23}/></button></div><div className="reader-zoom-scroll">{error?<p role="alert">{error}</p>:<canvas ref={canvas} aria-label={'Página '+(page+1)+' ampliada'}/>}</div></div>;
}
