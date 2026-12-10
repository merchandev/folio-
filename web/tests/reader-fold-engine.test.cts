import test from 'node:test';
import assert from 'node:assert/strict';
import {Flip} from '../node_modules/page-flip/src/Flip/Flip.ts';
import {Render} from '../node_modules/page-flip/src/Render/Render.ts';
import {Page} from '../node_modules/page-flip/src/Page/Page.ts';
import {createReaderFold} from '../src/readerFold.ts';
import {bindReaderTouch} from '../src/readerTouch.ts';

// Use the pinned library's real clipping, shadow and settling calculations.
// Only its DOM renderer and page collection are replaced; no browser is needed.
class TestPage extends Page {
  constructor(render:any){super(render,'soft' as any);}
  draw(){} simpleDraw(){} load(){} hideTemporaryCopy(){}
  newTemporaryCopy(){return this;} getTemporaryCopy(){return this;}
  snapshot(){return structuredClone(this.state);}
}

function fixture(unsupported=false){
  let index=3,animation:any=null,shadow:any=null;
  const turns:number[]=[],fallbacks:any[]=[],rect={left:-350,top:0,width:700,pageWidth:350,height:500};
  const render:any={direction:0,
    getRect:()=>rect,getOrientation:()=> 'portrait',
    convertToBook:Render.prototype.convertToBook,convertToPage:Render.prototype.convertToPage,
    setDirection:(value:number)=>{render.direction=value;},setPageRect:()=>{},
    setBottomPage:()=>{},setFlippingPage:()=>{},clearShadow:()=>{shadow=null;},
    setShadowData:(...value:any[])=>{shadow=structuredClone(value);},
    startAnimation:(frames:any[],_duration:number,end:()=>void)=>{animation={frames,end};},
    finishAnimation:()=>{if(animation){const current=animation;animation=null;for(const frame of current.frames)frame();current.end();}}
  };
  const front=new TestPage(render),bottom=new TestPage(render);
  const app:any={getSettings:()=>({flippingTime:850,disableFlipByClick:false}),getCurrentPageIndex:()=>index,getPageCount:()=>10,
    getPageCollection:()=>({getFlippingPage:()=>front,getBottomPage:()=>bottom}),updateState:()=>{},
    turnToPrevPage:()=>{index--;turns.push(-1);},turnToNextPage:()=>{index++;turns.push(1);}};
  const controller=new Flip(render,app),element:any=new EventTarget(),viewport:any=new EventTarget(),classes=new Set();
  if(unsupported)Object.defineProperty(controller,'animateFlippingTo',{value:undefined});
  viewport.scale=1;element.classList={toggle:(name:string,on:boolean)=>on?classes.add(name):classes.delete(name),remove:(name:string)=>classes.delete(name)};
  element.getBoundingClientRect=()=>({left:0,top:0,width:350,height:500});
  const fold=createReaderFold({getOrientation:()=> 'portrait',getBoundsRect:()=>rect,getFlipController:()=>controller,getRender:()=>render},direction=>direction===1?index<9:index>0);
  const remove=bindReaderTouch(element,()=>controller.getState()==='read',(...values)=>fallbacks.push(values),{viewport,fold});
  const finger=(x:number,y:number,id=1)=>({clientX:x,clientY:y,identifier:id});
  function touch(type:string,touches:any[],changedTouches=touches){const event=new Event(type,{cancelable:true});Object.defineProperties(event,{touches:{value:touches},changedTouches:{value:changedTouches}});element.dispatchEvent(event);return event;}
  return {controller,front,render,turns,fallbacks,viewport,fold,remove,finger,touch,get shadow(){return shadow;}};
}

test('touch movement changes real page clipping and shadows before release in both directions',()=>{
  for(const direction of [1,-1]){
    const f=fixture(),points=direction===1?[[310,440],[275,420],[180,370]]:[[40,440],[90,420],[200,370]];
    try{
      assert.ok(f.fold);
      f.touch('touchstart',[f.finger(...points[0] as [number,number])]);
      f.touch('touchmove',[f.finger(...points[1] as [number,number])]);const first=f.front.snapshot(),firstShadow=f.shadow;
      f.touch('touchmove',[f.finger(...points[2] as [number,number])]);const second=f.front.snapshot();
      assert.equal(f.controller.getState(),'user_fold');
      assert.ok(first.area.some(Boolean)&&second.area.some(Boolean));
      assert.notDeepEqual(first.area,second.area,'the real clipping polygon follows the finger');
      assert.notDeepEqual(first.position,second.position,'the real leaf position follows the finger');
      assert.notDeepEqual(firstShadow,f.shadow,'the real fold shadow follows the finger');
      assert.deepEqual(f.turns,[],'moving a finger alone cannot commit a page');
      f.touch('touchend',[],[f.finger(...points[2] as [number,number])]);f.render.finishAnimation();
      assert.deepEqual(f.turns,[direction],'release advances exactly once even when the engine is already user_fold');
      assert.deepEqual(f.fallbacks,[]);assert.equal(f.controller.getState(),'read');
    }finally{f.remove();}
  }
});

test('a short or reversed real fold settles back without advancing',()=>{
  for(const reversed of [false,true]){
    const f=fixture();
    try{
      f.touch('touchstart',[f.finger(310,440)]);f.touch('touchmove',[f.finger(reversed?210:295,435)]);
      assert.equal(f.controller.getState(),'user_fold');
      if(reversed)f.touch('touchmove',[f.finger(300,438)]);
      f.touch('touchend',[],[f.finger(reversed?300:295,438)]);f.render.finishAnimation();
      assert.deepEqual(f.turns,[]);assert.deepEqual(f.fallbacks,[]);assert.equal(f.controller.getState(),'read');
    }finally{f.remove();}
  }
});

test('pinch, native zoom, cancellation and closing return a real active fold without committing',()=>{
  for(const interruption of ['pinch','zoom','cancel','remove']){
    const f=fixture();
    try{
      f.touch('touchstart',[f.finger(310,440)]);f.touch('touchmove',[f.finger(210,410)]);
      assert.equal(f.controller.getState(),'user_fold');
      if(interruption==='pinch'){
        const event=f.touch('touchstart',[f.finger(210,410),f.finger(50,410,2)]);assert.equal(event.defaultPrevented,false);
        f.touch('touchend',[f.finger(50,410,2)],[f.finger(210,410)]);f.touch('touchend',[],[f.finger(50,410,2)]);
      }else if(interruption==='zoom'){
        f.viewport.scale=2;f.viewport.dispatchEvent(new Event('resize'));
        const event=f.touch('touchmove',[f.finger(80,410)]);assert.equal(event.defaultPrevented,false);f.touch('touchend',[],[f.finger(80,410)]);
      }else if(interruption==='cancel')f.touch('touchcancel',[],[f.finger(210,410)]);
      else f.remove();
      assert.deepEqual(f.turns,[],interruption);assert.equal(f.controller.getState(),'read',interruption);
    }finally{f.remove();}
  }
});

test('an unsupported fold controller safely keeps the simple swipe fallback',()=>{
  const f=fixture(true);
  try{
    assert.equal(f.fold,undefined);
    f.touch('touchstart',[f.finger(310,440)]);f.touch('touchmove',[f.finger(180,410)]);f.touch('touchend',[],[f.finger(180,410)]);
    assert.deepEqual(f.fallbacks,[[1,'bottom']]);assert.deepEqual(f.turns,[]);assert.equal(f.controller.getState(),'read');
  }finally{f.remove();}
});
