import assert from 'node:assert/strict';
import {test} from 'node:test';
import {MAX_UPLOAD_BYTES,prepareUploads,validateUpload} from '../web/src/uploads.ts';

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
