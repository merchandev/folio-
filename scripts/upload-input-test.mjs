import assert from 'node:assert/strict';
import {test} from 'node:test';
import {MAX_UPLOAD_BYTES,MAX_VIDEO_BYTES,prepareUploads,validateUpload} from '../web/src/uploads.ts';

test('mobile file types and supported images/documents pass client validation',()=>{
 for(const [name,type,kind] of [['cover.jpg','image/jpeg','image'],['cover.png','image/png','image'],['cover.webp','image/webp','image'],['camera.JPEG','','image'],['camera.png','application/octet-stream','image'],['camera.jpg','image/jpg','image'],['book.PDF','','pdf'],['book.pdf','application/octet-stream','pdf'],['book.pdf','application/x-pdf','pdf']])assert.equal(validateUpload({name,type,size:10},kind),'');
 assert.equal(validateUpload({name:'book.pdf',type:'application/pdf',size:MAX_UPLOAD_BYTES},'pdf'),'');
});
test('empty, oversized, and unsupported uploads produce useful feedback',()=>{
 for(const file of [{name:'empty.pdf',type:'application/pdf',size:0},{name:'huge.pdf',type:'application/pdf',size:MAX_UPLOAD_BYTES+1},{name:'document.docx',type:'application/octet-stream',size:10}])assert.ok(validateUpload(file,'pdf'));
 assert.ok(validateUpload({name:'photo.heic',type:'image/heic',size:10},'image'));
 assert.ok(validateUpload({name:'fake.pdf',type:'text/plain',size:10},'pdf'));
});
test('optional empty controls are omitted while named empty files and missing required files are rejected',()=>{
 const form=new FormData();form.set('name','Autor');form.set('avatar',new File([],''));prepareUploads(form);assert.equal(form.has('avatar'),false);assert.equal(form.get('name'),'Autor');
 assert.throws(()=>prepareUploads(new FormData(),['cover','pdf']),/portada/);
 const empty=new FormData();empty.set('pdf',new File([],'empty.pdf',{type:'application/pdf'}));assert.throws(()=>prepareUploads(empty),/vacío/);
 const selected=new FormData();selected.set('cover',new File(['image'],'cover.png',{type:'image/png'}));selected.set('pdf',new File(['pdf'],'book.pdf',{type:'application/pdf'}));assert.equal(prepareUploads(selected,['cover','pdf']),selected);
});

test('profile videos have their own formats and 200 MB limit without relaxing book or image limits',()=>{
 assert.equal(MAX_VIDEO_BYTES,200*1024*1024);
 for(const [name,type] of [['presentacion.mp4','video/mp4'],['presentacion.webm','video/webm'],['MOVIL.MP4','application/octet-stream'],['presentacion.webm',''],['iPhone.MOV','video/quicktime'],['camara.mov','video/x-quicktime'],['pelicula.avi','video/x-msvideo'],['camara.avi','video/avi'],['camara.avi','video/msvideo'],['camara.avi','application/x-troff-msvideo'],['MOVIL.MOV','application/octet-stream'],['camara.AVI','']])assert.equal(validateUpload({name,type,size:MAX_VIDEO_BYTES},'video'),'');
 assert.match(validateUpload({name:'grande.mp4',type:'video/mp4',size:MAX_VIDEO_BYTES+1},'video'),/200 MB/);
 assert.ok(validateUpload({name:'falso.mp4',type:'text/plain',size:12},'video'));
 assert.ok(validateUpload({name:'documento.pdf',type:'application/pdf',size:12},'video'));
 assert.ok(validateUpload({name:'renombrado.mov',type:'text/plain',size:12},'video'));
 assert.ok(validateUpload({name:'desconocido.mkv',type:'application/octet-stream',size:12},'video'));
 assert.ok(validateUpload({name:'clip.avi',type:'video/x-msvideo',size:12},'image'));
 assert.ok(validateUpload({name:'imagen.png',type:'image/png',size:MAX_UPLOAD_BYTES+1},'image'));
 assert.ok(validateUpload({name:'libro.pdf',type:'application/pdf',size:MAX_UPLOAD_BYTES+1},'pdf'));
 const form=new FormData();form.set('video',new File(['video'],'presentacion.mp4',{type:'video/mp4'}));assert.ok(prepareUploads(form).has('video'));
 const missing=new FormData();missing.set('video',new File([],''));assert.equal(prepareUploads(missing).has('video'),false);
});
