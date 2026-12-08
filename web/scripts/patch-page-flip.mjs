import {readFileSync,writeFileSync} from 'node:fs';
import {fileURLToPath} from 'node:url';

// page-flip 2.0.7 leaves its render RAF alive after destroy(). The reader is
// recreated on resize, so each instance must release its animation and handlers.
// Apply before Vite starts; do not modify the install lifecycle used by Docker.
const dependency=new URL('../node_modules/page-flip/',import.meta.url);
const metadata=JSON.parse(readFileSync(new URL('package.json',dependency),'utf8'));
if(metadata.version!=='2.0.7')throw new Error(`Unsupported page-flip version ${metadata.version}; review the lifecycle patch before updating it.`);

const replacements=[
  [
    'start(){this.update();const t=e=>{this.render(e),requestAnimationFrame(t)};requestAnimationFrame(t)}',
    'start(){this.stop();this.__folioStopped=!1;this.update();const t=e=>{if(this.__folioStopped)return;this.render(e);if(!this.__folioStopped)this.__folioFrame=requestAnimationFrame(t)};this.__folioFrame=requestAnimationFrame(t)}stop(){this.__folioStopped=!0;if(void 0!==this.__folioFrame)cancelAnimationFrame(this.__folioFrame);this.__folioFrame=void 0;this.animation=null}'
  ],
  [
    'destroy(){this.ui.destroy(),this.block.remove()}',
    'destroy(){if(this.__folioDestroyed)return;this.__folioDestroyed=!0;if(this.render)this.render.stop();if(this.ui)this.ui.destroy();if(this.pages)this.pages.destroy();this.events.clear();this.block.remove()}'
  ],
  [
    'destroy(){this.app.getSettings().useMouseEvents&&this.removeHandlers(),this.distElement.remove(),this.wrapper.remove()}',
    'destroy(){this.removeHandlers(),this.distElement.remove(),this.wrapper.remove()}'
  ]
];
const occurrences=(text,needle)=>text.split(needle).length-1;
const pending=[];
for(const name of ['page-flip.module.js','page-flip.browser.js']){
  const file=new URL('dist/js/'+name,dependency);
  let source=readFileSync(file,'utf8'),changed=false;
  for(const [before,after] of replacements){
    const original=occurrences(source,before),patched=occurrences(source,after);
    if(original===0&&patched===1)continue;
    if(original!==1||patched!==0)throw new Error(`Cannot safely patch ${name}: expected one known lifecycle implementation. Reinstall page-flip 2.0.7 or review its source.`);
    source=source.replace(before,after);changed=true;
  }
  pending.push({file,source,changed});
}
// Validate both artifacts before writing either, avoiding a partial update.
for(const {file,source,changed} of pending)if(changed)writeFileSync(file,source);
console.log(`page-flip 2.0.7 lifecycle patch: ${pending.some(item=>item.changed)?'applied':'already applied'} (${pending.map(item=>fileURLToPath(item.file).split(/[\\/]/).at(-1)).join(', ')}).`);
