type Point={x:number;y:number};
export type PageDirection=-1|1;
export type PageCorner='top'|'bottom';

// A page swipe must travel far enough and be predominantly horizontal. There
// is no short time limit: readers can move a finger slowly as well as flick.
export function pageSwipe(start:Point,end:Point,width:number):PageDirection|0{
  const dx=end.x-start.x,dy=end.y-start.y;
  const threshold=Math.max(28,Math.min(60,width*.1));
  return Math.abs(dx)>=threshold&&Math.abs(dx)>=Math.abs(dy)*1.4?(dx<0?1:-1):0;
}

// StPageFlip's touch listener shares its mouse switch, starts delayed timers,
// and does not cancel multi-touch. Keep its desktop mouse/corner interaction,
// but handle touch once, locally, including the reduced-motion case.
export function bindReaderTouch(element:HTMLElement,canTurn:()=>boolean,turn:(direction:PageDirection,corner:PageCorner)=>void){
  let start:(Point&{id:number;corner:PageCorner})|null=null,sequence=false,multiple=false,ignoreMouseUntil=0;
  const stop=(event:TouchEvent)=>event.stopPropagation();
  const touchStart=(event:TouchEvent)=>{
    stop(event);
    if(sequence||event.touches.length!==1){start=null;multiple=true;return;}
    sequence=true;multiple=false;
    if(!canTurn())return;
    const touch=event.touches[0],bounds=element.getBoundingClientRect();
    start={id:touch.identifier,x:touch.clientX,y:touch.clientY,corner:touch.clientY-bounds.top<bounds.height/2?'top':'bottom'};
  };
  const touchMove=(event:TouchEvent)=>{
    stop(event);
    if(event.touches.length!==1){start=null;multiple=true;return;}
    if(!start)return;
    const touch=event.touches[0];
    if(touch.identifier!==start.id){start=null;return;}
    const dx=Math.abs(touch.clientX-start.x),dy=Math.abs(touch.clientY-start.y);
    if(dx>10&&dx>dy*1.4&&event.cancelable)event.preventDefault();
  };
  const touchEnd=(event:TouchEvent)=>{
    stop(event);
    if(event.touches.length){start=null;multiple=true;return;}
    const initial=start;start=null;sequence=false;
    // Suppress the compatibility mouse click after a single-finger gesture,
    // otherwise one finger can turn two pages through the library's handlers.
    if(!multiple){if(event.cancelable)event.preventDefault();ignoreMouseUntil=performance.now()+500;}
    if(multiple||!initial||!canTurn())return;
    const touch=Array.from(event.changedTouches).find(item=>item.identifier===initial.id);
    if(!touch)return;
    const direction=pageSwipe(initial,{x:touch.clientX,y:touch.clientY},element.getBoundingClientRect().width);
    if(direction)turn(direction,initial.corner);
  };
  const touchCancel=(event:TouchEvent)=>{stop(event);start=null;sequence=false;multiple=false;};
  const mouseDown=(event:MouseEvent)=>{if(performance.now()<ignoreMouseUntil){event.stopPropagation();event.preventDefault();}};
  element.addEventListener('touchstart',touchStart,{capture:true,passive:true});
  element.addEventListener('touchmove',touchMove,{capture:true,passive:false});
  element.addEventListener('touchend',touchEnd,{capture:true,passive:false});
  element.addEventListener('touchcancel',touchCancel,{capture:true,passive:true});
  element.addEventListener('mousedown',mouseDown,true);
  return()=>{
    start=null;
    element.removeEventListener('touchstart',touchStart,{capture:true});
    element.removeEventListener('touchmove',touchMove,{capture:true});
    element.removeEventListener('touchend',touchEnd,{capture:true});
    element.removeEventListener('touchcancel',touchCancel,{capture:true});
    element.removeEventListener('mousedown',mouseDown,{capture:true});
  };
}
