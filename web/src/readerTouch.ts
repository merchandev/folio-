export type ReaderPoint={x:number;y:number};
export type PageDirection=-1|1;
export type PageCorner='top'|'bottom';
type ZoomViewport=Pick<VisualViewport,'scale'|'addEventListener'|'removeEventListener'>;
export type ReaderFold={
  start:(direction:PageDirection,corner:PageCorner,point:ReaderPoint)=>boolean;
  move:(point:ReaderPoint)=>void;
  release:(complete:boolean)=>void;
  cancel:()=>void;
};
type TouchOptions={viewport?:ZoomViewport;fold?:ReaderFold};

const swipeThreshold=(width:number)=>Math.max(28,Math.min(60,width*.1));
export function pageSwipe(start:ReaderPoint,end:ReaderPoint,width:number):PageDirection|0{
  const dx=end.x-start.x,dy=end.y-start.y;
  return Math.abs(dx)>=swipeThreshold(width)&&Math.abs(dx)>=Math.abs(dy)*1.4?(dx<0?1:-1):0;
}

// Handle one touch stream locally. The library keeps desktop mouse handling;
// native multi-touch and visual-viewport zoom always retain control of pinch/pan.
export function bindReaderTouch(element:HTMLElement,canTurn:()=>boolean,turn:(direction:PageDirection,corner:PageCorner)=>void,options:TouchOptions={}){
  const viewport=options.viewport||element.ownerDocument?.defaultView?.visualViewport||undefined,fold=options.fold;
  type Start=ReaderPoint&{id:number;corner:PageCorner;width:number;edge:-1|0|1};
  let start:Start|null=null,sequence=false,multiple=false,ignoreMouseUntil=0,nativeZoomed=false,nativeSequence=false;
  let folding:PageDirection|0=0,attempted=false;
  const cancelFold=()=>{if(folding){fold?.cancel();folding=0;}};
  const syncZoom=()=>{
    nativeZoomed=(viewport?.scale||1)>1.01;
    element.classList.toggle('is-native-zoomed',nativeZoomed);
    if(sequence&&nativeZoomed){nativeSequence=true;cancelFold();start=null;}
  };
  syncZoom();viewport?.addEventListener('resize',syncZoom);
  const stop=(event:TouchEvent)=>event.stopPropagation();
  const touchStart=(event:TouchEvent)=>{
    stop(event);syncZoom();
    if(!sequence)nativeSequence=nativeZoomed;
    if(sequence||event.touches.length!==1){cancelFold();start=null;multiple=true;sequence=true;return;}
    sequence=true;multiple=false;attempted=false;
    if(nativeSequence||!canTurn())return;
    const touch=event.touches[0],bounds=element.getBoundingClientRect(),x=touch.clientX-bounds.left,y=touch.clientY-bounds.top;
    const cornerY=Math.min(90,Math.max(42,bounds.height*.18)),cornerX=Math.min(72,Math.max(35,bounds.width*.2));
    const edge=y<cornerY||y>bounds.height-cornerY?(x<cornerX?-1:x>bounds.width-cornerX?1:0):0;
    start={id:touch.identifier,x:touch.clientX,y:touch.clientY,corner:y<bounds.height/2?'top':'bottom',width:bounds.width,edge};
  };
  const touchMove=(event:TouchEvent)=>{
    stop(event);syncZoom();
    if(event.touches.length!==1){cancelFold();start=null;multiple=true;return;}
    if(nativeSequence||!start)return;
    const touch=event.touches[0];
    if(touch.identifier!==start.id){cancelFold();start=null;return;}
    const point={x:touch.clientX,y:touch.clientY},dx=point.x-start.x,dy=point.y-start.y;
    const ax=Math.abs(dx),ay=Math.abs(dy),direction:PageDirection=dx<0?1:-1;
    // A diagonal pull from a real corner folds too; vertical gestures in the
    // middle remain native scrolling rather than a page turn.
    const cornerPull=start.edge!==0&&((start.edge===1&&dx<0)||(start.edge===-1&&dx>0))&&ax>=ay*.45;
    if(!folding&&!(ax>10&&(ax>ay*1.4||cornerPull))){if(!start.edge&&ay>12&&ay>ax*1.4)start=null;return;}
    if(!event.cancelable){cancelFold();start=null;return;}
    event.preventDefault();
    if(!folding&&!attempted&&fold){attempted=true;if(canTurn()&&fold.start(direction,start.corner,start))folding=direction;}
    if(folding)fold?.move(point);
  };
  const touchEnd=(event:TouchEvent)=>{
    stop(event);syncZoom();
    if(event.touches.length){cancelFold();start=null;multiple=true;return;}
    const initial=start,native=nativeSequence||nativeZoomed,activeFold=folding;
    start=null;sequence=false;nativeSequence=false;folding=0;
    ignoreMouseUntil=performance.now()+500;
    if(!native&&!multiple&&event.cancelable)event.preventDefault();
    const touch=initial&&Array.from(event.changedTouches).find(item=>item.identifier===initial.id);
    if(native||multiple||!initial||!touch){if(activeFold)fold?.cancel();return;}
    const point={x:touch.clientX,y:touch.clientY};
    if(activeFold){
      fold?.move(point);
      const travel=(point.x-initial.x)*(activeFold===1?-1:1);
      // Our engine is now user_fold, so an idle-only gate cannot validate release.
      fold?.release(travel>=swipeThreshold(initial.width));
    }else if(canTurn()){
      const direction=pageSwipe(initial,point,initial.width);if(direction)turn(direction,initial.corner);
    }
  };
  const touchCancel=(event:TouchEvent)=>{stop(event);cancelFold();start=null;sequence=false;multiple=false;nativeSequence=false;ignoreMouseUntil=performance.now()+500;};
  const mouseDown=(event:MouseEvent)=>{if(sequence||nativeZoomed||performance.now()<ignoreMouseUntil){event.stopPropagation();event.preventDefault();}};
  element.addEventListener('touchstart',touchStart,{capture:true,passive:true});
  element.addEventListener('touchmove',touchMove,{capture:true,passive:false});
  element.addEventListener('touchend',touchEnd,{capture:true,passive:false});
  element.addEventListener('touchcancel',touchCancel,{capture:true,passive:true});
  element.addEventListener('mousedown',mouseDown,true);
  return()=>{
    cancelFold();start=null;
    viewport?.removeEventListener('resize',syncZoom);element.classList.remove('is-native-zoomed');
    element.removeEventListener('touchstart',touchStart,{capture:true});element.removeEventListener('touchmove',touchMove,{capture:true});
    element.removeEventListener('touchend',touchEnd,{capture:true});element.removeEventListener('touchcancel',touchCancel,{capture:true});
    element.removeEventListener('mousedown',mouseDown,{capture:true});
  };
}