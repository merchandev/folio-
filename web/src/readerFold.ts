import type {ReaderFold,ReaderPoint,PageCorner,PageDirection} from './readerTouch';

type Bounds={left:number;top:number;width:number;height:number;pageWidth:number};
type Calculation={getPosition:()=>ReaderPoint;getCorner:()=>PageCorner};
type Controller={start:(point:ReaderPoint)=>boolean;fold:(point:ReaderPoint)=>void;getCalculation:()=>Calculation|null};
export type ReaderFoldEngine={
  getOrientation:()=>string;
  getBoundsRect:()=>Bounds;
  getFlipController:()=>Controller;
  getRender:()=>{finishAnimation:()=>void};
};
type Finish=(start:ReaderPoint,dest:ReaderPoint,complete:boolean)=>void;

// StPageFlip is pinned to 2.0.7. Public stopMove only commits after crossing the
// spine (outside a phone's visible page). Settle from the current fold instead
// of restarting a corner animation. Keep this internal boundary guarded so an
// unknown library version falls back to the existing simple swipe behaviour.
export function createReaderFold(engine:ReaderFoldEngine,isAvailable:(direction:PageDirection)=>boolean):ReaderFold|undefined{
  if(typeof engine.getFlipController!=='function'||typeof engine.getBoundsRect!=='function'||typeof engine.getRender!=='function')return undefined;
  const controller=engine.getFlipController();if(!controller||typeof controller!=='object')return undefined;
  const settle=Reflect.get(controller,'animateFlippingTo');
  if(typeof settle!=='function'||typeof controller.start!=='function'||typeof controller.fold!=='function'||typeof controller.getCalculation!=='function')return undefined;
  const finish=settle as Finish;
  let active=false,origin:ReaderPoint={x:0,y:0},seed:ReaderPoint={x:0,y:0},bounds:Bounds;
  const release=(complete:boolean,immediate=false)=>{
    if(!active)return;active=false;
    const calc=controller.getCalculation();if(!calc)return;
    finish.call(controller,calc.getPosition(),{x:complete?-bounds.pageWidth:bounds.pageWidth,y:calc.getCorner()==='bottom'?bounds.height:0},complete);
    if(immediate)engine.getRender().finishAnimation();
  };
  return {
    start(direction,corner,point){
      if(active||!isAvailable(direction))return false;
      bounds=engine.getBoundsRect();origin=point;
      // In portrait mode the virtual left page is off-screen. Seed the intended
      // visible outer edge rather than letting the initial finger region decide.
      seed={x:direction===1?bounds.left+bounds.width-2:bounds.left+(engine.getOrientation()==='portrait'?bounds.pageWidth:0)+2,y:bounds.top+(corner==='bottom'?bounds.height-2:2)};
      if(!controller.start(seed))return false;
      active=true;controller.fold(seed);return true;
    },
    move(point){
      if(!active)return;
      controller.fold({x:Math.max(bounds.left,Math.min(bounds.left+bounds.width,seed.x+point.x-origin.x)),y:Math.max(bounds.top+1,Math.min(bounds.top+bounds.height-1,seed.y+point.y-origin.y))});
    },
    release:complete=>release(complete),
    cancel:()=>release(false,true)
  };
}
