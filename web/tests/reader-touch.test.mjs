import test from 'node:test';
import assert from 'node:assert/strict';
import {bindReaderTouch,pageSwipe} from '../src/readerTouch.ts';

const finger=(x,y,id=1)=>({clientX:x,clientY:y,identifier:id});
function fixture(){
  const element=new EventTarget(),turns=[];let ready=true;
  element.getBoundingClientRect=()=>({top:0,left:0,width:350,height:500});
  const remove=bindReaderTouch(element,()=>ready,(...turn)=>turns.push(turn));
  function touch(type,touches,changedTouches=touches){const event=new Event(type,{cancelable:true});Object.defineProperties(event,{touches:{value:touches},changedTouches:{value:changedTouches}});element.dispatchEvent(event);return event;}
  return {element,turns,remove,touch,setReady:value=>ready=value};
}

test('finger swipes turn one page in the intended direction and use the touched corner',()=>{
  const {touch,turns}=fixture();
  touch('touchstart',[finger(290,70)]);touch('touchmove',[finger(170,76)]);touch('touchend',[],[finger(110,80)]);
  touch('touchstart',[finger(55,410)]);touch('touchmove',[finger(130,414)]);touch('touchend',[],[finger(210,415)]);
  assert.deepEqual(turns,[[1,'top'],[-1,'bottom']]);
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
