import test from 'node:test';
import assert from 'node:assert/strict';
import {bindReaderTouch,pageSwipe} from '../src/readerTouch.ts';

const finger=(x,y,id=1)=>({clientX:x,clientY:y,identifier:id});
function fixture(scale=1,fold){
  const element=new EventTarget(),viewport=new EventTarget(),turns=[],classes=new Set();let ready=true;
  viewport.scale=scale;
  element.classList={toggle:(name,on)=>on?classes.add(name):classes.delete(name),remove:name=>classes.delete(name)};
  element.getBoundingClientRect=()=>({top:0,left:0,width:350,height:500});
  const remove=bindReaderTouch(element,()=>ready,(...turn)=>turns.push(turn),{viewport,fold});
  function touch(type,touches,changedTouches=touches,cancelable=true){const event=new Event(type,{cancelable});Object.defineProperties(event,{touches:{value:touches},changedTouches:{value:changedTouches}});element.dispatchEvent(event);return event;}
  return {element,turns,remove,touch,classes,setScale:value=>{viewport.scale=value;viewport.dispatchEvent(new Event('resize'));},setReady:value=>ready=value};
}

test('finger swipes turn one page in the intended direction and use the touched corner',()=>{
  const {touch,turns}=fixture();
  touch('touchstart',[finger(290,70)]);touch('touchmove',[finger(170,76)]);touch('touchend',[],[finger(110,80)]);
  touch('touchstart',[finger(55,410)]);touch('touchmove',[finger(130,414)]);touch('touchend',[],[finger(210,415)]);
  assert.deepEqual(turns,[[1,'top'],[-1,'bottom']]);
});

function foldingFixture(allowed=true){
  const calls=[];
  const fold={
    start:(direction,corner,point)=>{calls.push(['start',direction,corner,{x:point.x,y:point.y}]);if(!allowed)return false;state.setReady(false);return true;},
    move:point=>calls.push(['move',point]),
    release:complete=>{calls.push(['release',complete]);state.setReady(true);},
    cancel:()=>{calls.push(['cancel']);state.setReady(true);}
  };
  const state=fixture(1,fold);return {...state,calls};
}

test('a held finger folds progressively before release and settles once despite the engine becoming busy',()=>{
  const {touch,calls,turns}=foldingFixture();
  touch('touchstart',[finger(300,420)]);
  touch('touchmove',[finger(280,410)]);
  assert.deepEqual(calls,[['start',1,'bottom',{x:300,y:420}],['move',{x:280,y:410}]]);
  touch('touchmove',[finger(180,380)]);
  assert.deepEqual(calls.at(-1),['move',{x:180,y:380}]);
  assert.equal(calls.some(call=>call[0]==='release'),false);
  touch('touchend',[],[finger(150,370)]);
  assert.deepEqual(calls.at(-1),['release',true]);
  assert.equal(calls.filter(call=>call[0]==='release').length,1);
  assert.deepEqual(turns,[]);
});

test('backward folds choose the intended corner and returning a drag to its origin cancels the turn',()=>{
  const {touch,calls,turns}=foldingFixture();
  touch('touchstart',[finger(30,40)]);touch('touchmove',[finger(80,80)]);touch('touchend',[],[finger(140,100)]);
  assert.deepEqual(calls[0],['start',-1,'top',{x:30,y:40}]);assert.deepEqual(calls.at(-1),['release',true]);
  touch('touchstart',[finger(300,400)]);touch('touchmove',[finger(180,390)]);touch('touchmove',[finger(295,400)]);touch('touchend',[],[finger(295,400)]);
  assert.deepEqual(calls.at(-1),['release',false]);assert.deepEqual(turns,[]);
});

test('short folds return to the same page while diagonal corner pulls remain interactive',()=>{
  const {touch,calls}=foldingFixture();
  touch('touchstart',[finger(300,250)]);touch('touchmove',[finger(285,251)]);touch('touchend',[],[finger(280,251)]);
  assert.deepEqual(calls.at(-1),['release',false]);
  touch('touchstart',[finger(330,480)]);const diagonal=touch('touchmove',[finger(260,380)]);
  assert.equal(diagonal.defaultPrevented,true);assert.equal(calls.at(-1)[0],'move');
  touch('touchend',[],[finger(250,370)]);assert.deepEqual(calls.at(-1),['release',true]);
});

test('a second finger, native zoom, touch cancellation or teardown cancels an active fold without turning',()=>{
  for(const cancel of ['second-finger','zoom','touchcancel','remove']){
    const {touch,calls,turns,setScale,remove}=foldingFixture();
    touch('touchstart',[finger(300,400)]);touch('touchmove',[finger(180,390)]);
    if(cancel==='second-finger')touch('touchstart',[finger(180,390),finger(100,300,2)]);
    if(cancel==='zoom')setScale(2);
    if(cancel==='touchcancel')touch('touchcancel',[],[finger(180,390)]);
    if(cancel==='remove')remove();
    touch('touchend',[],[finger(80,380)]);
    assert.equal(calls.filter(call=>call[0]==='cancel').length,1,cancel);
    assert.equal(calls.some(call=>call[0]==='release'),false,cancel);assert.deepEqual(turns,[],cancel);
  }
});

test('vertical scrolling and browser-owned non-cancelable movement never start a fold',()=>{
  const {touch,calls,turns}=foldingFixture();
  touch('touchstart',[finger(180,180)]);const vertical=touch('touchmove',[finger(175,280)]);touch('touchend',[],[finger(80,300)]);
  assert.equal(vertical.defaultPrevented,false);assert.deepEqual(calls,[]);assert.deepEqual(turns,[]);
  touch('touchstart',[finger(300,250)]);const native=touch('touchmove',[finger(180,250)],[finger(180,250)],false);touch('touchend',[],[finger(80,250)]);
  assert.equal(native.defaultPrevented,false);assert.deepEqual(calls,[]);assert.deepEqual(turns,[]);
});

test('an unavailable fold safely retains the ordinary swipe fallback',()=>{
  const {touch,calls,turns}=foldingFixture(false);
  touch('touchstart',[finger(300,400)]);touch('touchmove',[finger(180,390)]);touch('touchend',[],[finger(80,380)]);
  assert.equal(calls.length,1);assert.equal(calls[0][0],'start');assert.deepEqual(turns,[[1,'bottom']]);
});
test('small taps, mostly vertical scrolling and diagonal motions do not turn a page',()=>{
  const {touch,turns}=fixture();
  for(const [start,end] of [[finger(150,150),finger(144,153)],[finger(160,80),finger(140,280)],[finger(180,80),finger(80,180)]]){
    touch('touchstart',[start]);const moved=touch('touchmove',[end]);touch('touchend',[],[end]);assert.equal(moved.defaultPrevented,false);
  }
  assert.deepEqual(turns,[]);
});
test('horizontal swipes claim touch movement and suppress the compatibility mouse click',()=>{
  const {touch,element,turns}=fixture();
  touch('touchstart',[finger(250,250)]);const moved=touch('touchmove',[finger(100,255)]);const ended=touch('touchend',[],[finger(100,255)]);
  const mouse=new Event('mousedown',{cancelable:true});element.dispatchEvent(mouse);
  assert.equal(moved.defaultPrevented,true);assert.equal(ended.defaultPrevented,true);assert.equal(mouse.defaultPrevented,true);assert.equal(turns.length,1);
});
test('pinch and multi-touch never turn a page or block native zoom',()=>{
  const {touch,turns}=fixture();
  touch('touchstart',[finger(260,100)]);const pinch=touch('touchstart',[finger(260,100),finger(40,100,2)]);
  const move=touch('touchmove',[finger(180,100),finger(80,100,2)]);touch('touchend',[finger(80,100,2)],[finger(180,100)]);const ended=touch('touchend',[],[finger(80,100,2)]);
  assert.equal(pinch.defaultPrevented,false);assert.equal(move.defaultPrevented,false);assert.equal(ended.defaultPrevented,false);assert.deepEqual(turns,[]);
  touch('touchstart',[finger(260,100)]);touch('touchend',[],[finger(80,100)]);assert.equal(turns.length,1);
});
test('cancelled touches and changed finger identity cannot finish a page turn',()=>{
  const {touch,turns}=fixture();
  touch('touchstart',[finger(270,100)]);touch('touchcancel',[],[finger(100,100)]);touch('touchend',[],[finger(80,100)]);
  touch('touchstart',[finger(270,100)]);touch('touchmove',[finger(100,100,2)]);touch('touchend',[],[finger(80,100,2)]);
  assert.deepEqual(turns,[]);
});
test('loading and in-progress animation block new swipes without queuing a later turn',()=>{
  const {touch,turns,setReady}=fixture();
  setReady(false);touch('touchstart',[finger(270,100)]);setReady(true);touch('touchend',[],[finger(80,100)]);
  touch('touchstart',[finger(270,100)]);setReady(false);touch('touchend',[],[finger(80,100)]);setReady(true);
  assert.deepEqual(turns,[]);
});
test('removing the reader releases its touch listeners',()=>{
  const {touch,turns,remove}=fixture();remove();touch('touchstart',[finger(270,100)]);touch('touchend',[],[finger(80,100)]);assert.deepEqual(turns,[]);
});
test('recognition scales to mobile pages and accepts deliberate slow movement',()=>{
  assert.equal(pageSwipe({x:200,y:80},{x:160,y:82},350),1);
  assert.equal(pageSwipe({x:100,y:80},{x:150,y:82},350),-1);
  assert.equal(pageSwipe({x:200,y:80},{x:175,y:80},350),0);
  assert.equal(pageSwipe({x:200,y:80},{x:150,y:82},1200),0);
  assert.equal(pageSwipe({x:200,y:80},{x:120,y:90},1200),1);
});

test('pinch zoom permits native one-finger panning without consuming movement or turning pages',()=>{
  const {touch,turns,classes,setScale,element}=fixture();
  touch('touchstart',[finger(260,100)]);touch('touchstart',[finger(260,100),finger(40,100,2)]);
  setScale(2);assert.equal(classes.has('is-native-zoomed'),true);
  const pinch=touch('touchmove',[finger(300,100),finger(10,100,2)]);
  touch('touchend',[finger(10,100,2)],[finger(300,100)]);touch('touchend',[],[finger(10,100,2)]);
  for(const [from,to] of [[finger(260,100),finger(50,105)],[finger(50,100),finger(260,105)]]){
    const started=touch('touchstart',[from]),moved=touch('touchmove',[to]),ended=touch('touchend',[],[to]);
    assert.equal(started.defaultPrevented,false);assert.equal(moved.defaultPrevented,false);assert.equal(ended.defaultPrevented,false);
  }
  assert.equal(pinch.defaultPrevented,false);assert.deepEqual(turns,[]);
  const mouse=new Event('mousedown',{cancelable:true});element.dispatchEvent(mouse);assert.equal(mouse.defaultPrevented,true);
});

test('returning to normal scale restores swipes without finishing a native pan as a page turn',()=>{
  const {touch,turns,classes,setScale}=fixture(2);assert.equal(classes.has('is-native-zoomed'),true);
  touch('touchstart',[finger(260,100)]);setScale(1);const ended=touch('touchend',[],[finger(50,105)]);
  assert.equal(ended.defaultPrevented,false);assert.deepEqual(turns,[]);assert.equal(classes.has('is-native-zoomed'),false);
  touch('touchstart',[finger(260,100)]);const moved=touch('touchmove',[finger(50,105)]);touch('touchend',[],[finger(50,105)]);
  assert.equal(moved.defaultPrevented,true);assert.deepEqual(turns,[[1,'top']]);
});

test('a viewport zoom during a swipe cancels page recognition and closing releases zoom tracking',()=>{
  const {touch,turns,classes,setScale,remove}=fixture();
  touch('touchstart',[finger(260,100)]);setScale(1.5);const moved=touch('touchmove',[finger(50,105)]),ended=touch('touchend',[],[finger(50,105)]);
  assert.equal(moved.defaultPrevented,false);assert.equal(ended.defaultPrevented,false);assert.deepEqual(turns,[]);
  remove();assert.equal(classes.has('is-native-zoomed'),false);setScale(2);assert.equal(classes.has('is-native-zoomed'),false);
});
