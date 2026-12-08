import assert from 'node:assert/strict';
import {randomUUID} from 'node:crypto';
import {execFileSync} from 'node:child_process';
import {createRequire} from 'node:module';

const base=process.env.TEST_URL||'http://localhost:8080';
if(!['localhost','127.0.0.1'].includes(new URL(base).hostname))throw Error('Run upload fixtures only against local Docker.');
const dockerEndpoint=process.env.DOCKER_HOST||execFileSync('docker',['context','inspect','--format','{{.Endpoints.docker.Host}}'],{encoding:'utf8'}).trim();
if(!/^(npipe:|unix:)/.test(dockerEndpoint))throw Error('A local Docker socket is required.');
const docker=(...args)=>execFileSync('docker',['compose','--project-name','folio',...args],{encoding:'utf8'}).trim();
const sql=text=>docker('exec','-T','db','psql','-U','folio','-d','folio','-Atc',text);
const fileNames=()=>JSON.parse(docker('exec','-T','api','node','-e',"console.log(JSON.stringify(require('fs').readdirSync('/data/uploads')));"));
const require=createRequire(new URL('../server/package.json',import.meta.url)),PDFDocument=require('pdfkit');
const ids=[],bookIds=[],ownedFiles=new Set();
const max=25*1024*1024;
const png=Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+jRZkAAAAASUVORK5CYII=','base64');
// A real 2x2 JPEG generated with System.Drawing, and a one-pixel VP8 WebP.
const jpeg=Buffer.from('/9j/4AAQSkZJRgABAQEAYABgAAD/2wBDAAMCAgMCAgMDAwMEAwMEBQgFBQQEBQoHBwYIDAoMDAsKCwsNDhIQDQ4RDgsLEBYQERMUFRUVDA8XGBYUGBIUFRT/2wBDAQMEBAUEBQkFBQkUDQsNFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBT/wAARCAACAAIDASIAAhEBAxEB/8QAHwAAAQUBAQEBAQEAAAAAAAAAAAECAwQFBgcICQoL/8QAtRAAAgEDAwIEAwUFBAQAAAF9AQIDAAQRBRIhMUEGE1FhByJxFDKBkaEII0KxwRVS0fAkM2JyggkKFhcYGRolJicoKSo0NTY3ODk6Q0RFRkdISUpTVFVWV1hZWmNkZWZnaGlqc3R1dnd4eXqDhIWGh4iJipKTlJWWl5iZmqKjpKWmp6ipqrKztLW2t7i5usLDxMXGx8jJytLT1NXW19jZ2uHi4+Tl5ufo6erx8vP09fb3+Pn6/8QAHwEAAwEBAQEBAQEBAQAAAAAAAAECAwQFBgcICQoL/8QAtREAAgECBAQDBAcFBAQAAQJ3AAECAxEEBSExBhJBUQdhcRMiMoEIFEKRobHBCSMzUvAVYnLRChYkNOEl8RcYGRomJygpKjU2Nzg5OkNERUZHSElKU1RVVldYWVpjZGVmZ2hpanN0dXZ3eHl6goOEhYaHiImKkpOUlZaXmJmaoqOkpaanqKmqsrO0tba3uLm6wsPExcbHyMnK0tPU1dbX2Nna4uPk5ebn6Onq8vP09fb3+Pn6/9oADAMBAAIRAxEAPwD8qqKKKAP/2Q==','base64');
const webp=Buffer.from('UklGRiIAAABXRUJQVlA4IBYAAAAwAQCdASoBAAEADsD+JaQAA3AAAAAA','base64');
async function makePdf(padding=0){const doc=new PDFDocument({size:'A5',compress:false}),parts=[];const done=new Promise((resolve,reject)=>{doc.on('data',chunk=>parts.push(chunk));doc.on('end',()=>resolve(Buffer.concat(parts)));doc.on('error',reject);});doc.fontSize(24).text('Carga de prueba');doc.fontSize(12).text('Primera pagina del PDF de prueba.');if(padding)doc.addContent(' '.repeat(padding));doc.addPage().text('Segunda pagina para verificar el lector.');doc.end();return done;}
const blob=(bytes,type)=>new Blob([bytes],{type});
const bookForm=(cover=png,mime='image/png',name='portada.png',pdf)=>{const form=new FormData();form.set('title','Libro temporal de cargas');form.set('summary','Una publicación temporal para comprobar las imágenes, los documentos PDF y los cambios de archivos.');form.set('cover',blob(cover,mime),name);if(pdf)form.set('pdf',blob(pdf,'application/pdf'),'libro.pdf');return form;};
const profileForm=(avatar=png,mime='image/png',name='foto.png')=>{const form=new FormData();form.set('name','Autor temporal de cargas');form.set('bio','Prueba temporal de fotografías y portadas.');form.set('avatar',blob(avatar,mime),name);return form;};
const json=(body,method='POST')=>({method,headers:{'Content-Type':'application/json'},body:JSON.stringify(body)});
async function req(route,options={},cookie='',status=200){const response=await fetch(base+route,{...options,headers:{...(cookie?{Cookie:cookie}:{}),...options.headers}});assert.equal(response.status,status,route+': '+await response.clone().text());return response;}
async function upload(route,form,cookie,status=200,method='PUT'){
 const before=fileNames(),response=await fetch(base+route,{method,headers:{Cookie:cookie},body:form});
 const after=fileNames();for(const name of after)if(!before.includes(name))ownedFiles.add(name);
 assert.equal(response.status,status,route+': '+await response.clone().text());
 if(status>=400)assert.deepEqual(after.sort(),before.sort(),'Failed upload must not leave partial files.');
 return response;
}
async function publicImage(url,bytes,mime){const response=await req(url);assert.match(response.headers.get('content-type'),new RegExp('^'+mime));assert.deepEqual(Buffer.from(await response.arrayBuffer()),bytes);}
let adminCookie='',authorCookie='';
try{
 const unique=randomUUID(),password=randomUUID();
 let response=await req('/api/register',json({name:'Admin temporal de cargas',email:`uploads-admin-${unique}@example.com`,password}),'',201);const administrator=await response.json();ids.push(administrator.id);adminCookie=response.headers.getSetCookie().map(x=>x.split(';')[0]).join('; ');
 assert.equal(sql(`select id from users where id='${administrator.id}';`),administrator.id,'HTTP must use the local fixture database.');sql(`update users set role='admin' where id='${administrator.id}';`);
 response=await req('/api/register',json({name:'Autor temporal de cargas',email:`uploads-author-${unique}@example.com`,password}),'',201);const author=await response.json();ids.push(author.id);authorCookie=response.headers.getSetCookie().map(x=>x.split(';')[0]).join('; ');
 const pdf=await makePdf();
 for(const [image,mime,name] of [[png,'image/png','foto.png'],[jpeg,'image/jpeg','foto.jpg'],[webp,'image/webp','foto.webp'],[png,'application/octet-stream','MOVIL.PNG'],[png,'binary/octet-stream','MOVIL.PNG'],[jpeg,'image/jpg','movil.jpeg']]){
  const profile=await (await upload('/api/profile',profileForm(image,mime,name),authorCookie)).json();await publicImage(profile.avatar,image,mime==='image/jpg'?'image/jpeg':mime.endsWith('octet-stream')?'image/png':mime);
 }
 const adminProfile=profileForm(webp,'image/webp','admin.webp');adminProfile.set('email',author.email);adminProfile.set('banner',blob(jpeg,'image/jpeg'),'banner.jpg');const updated=await (await upload('/api/admin/authors/'+author.id,adminProfile,adminCookie)).json();await publicImage(updated.avatar,webp,'image/webp');await publicImage(updated.banner,jpeg,'image/jpeg');
 // Empty unselected file controls from native FormData must not break a text-only save.
 const emptyControls=new FormData();emptyControls.set('name','Autor temporal de cargas');emptyControls.set('bio','Texto actualizado sin cambiar fotografías.');emptyControls.set('avatar',new File([],''));emptyControls.set('banner',new File([],''));const preserved=await (await upload('/api/profile',emptyControls,authorCookie)).json();assert.equal(preserved.avatar,updated.avatar);assert.equal(preserved.banner,updated.banner);
 let form=bookForm(png,'application/octet-stream','portada.PNG');form.set('pdf',blob(pdf,'application/octet-stream'),'MOVIL.PDF');let id=(await (await upload('/api/books',form,authorCookie,201,'POST')).json()).id;bookIds.push(id);
 let books=await (await req('/api/dashboard',{},authorCookie)).json(),book=books.find(x=>x.id===id);await publicImage(book.cover,png,'image/png');const reading=await req('/api/books/'+id+'/read');assert.deepEqual(Buffer.from(await reading.arrayBuffer()),pdf);
 form=bookForm(jpeg,'image/jpeg','portada.jpg',pdf);await upload('/api/books/'+id,form,authorCookie);books=await (await req('/api/dashboard',{},authorCookie)).json();book=books.find(x=>x.id===id);await publicImage(book.cover,jpeg,'image/jpeg');assert.deepEqual(Buffer.from(await (await req('/api/books/'+id+'/read')).arrayBuffer()),pdf);
 const oldCover=book.cover,oldPdf=book.pdf;
 for(const [bytes,mime,name] of [[Buffer.from('not an image'),'image/png','falso.png'],[png,'image/gif','falso.gif'],[Buffer.alloc(0),'image/png','vacio.png'],[png,'application/octet-stream','foto.bin']])await upload('/api/profile',profileForm(bytes,mime,name),authorCookie,400);
 form=bookForm(png,'image/png','portada.png',Buffer.from('%PDF-1.7\nnot a complete document'));await upload('/api/books/'+id,form,authorCookie,400);
 form=bookForm(png,'image/png','portada.png');await upload('/api/books',form,authorCookie,400,'POST');
 form=bookForm();form.append('cover',blob(png,'image/png'),'duplicada.png');await upload('/api/books/'+id,form,authorCookie,400);
 form=bookForm();form.set('attachment',blob(pdf,'application/pdf'),'extra.pdf');await upload('/api/books/'+id,form,authorCookie,400);
 form=bookForm();form.set('summary','breve');await upload('/api/books/'+id,form,authorCookie,400);
 const afterFailure=(await (await req('/api/dashboard',{},authorCookie)).json()).find(x=>x.id===id);assert.equal(afterFailure.cover,oldCover);assert.equal(afterFailure.pdf,oldPdf);await publicImage(oldCover,jpeg,'image/jpeg');
 // Exactly 25 MiB per file fits together behind the 55 MiB Nginx request limit.
 const largeImage=Buffer.alloc(max);png.copy(largeImage);
 let largePdf=await makePdf(max-pdf.length-128);assert.ok(largePdf.length<=max);largePdf=Buffer.concat([largePdf,Buffer.alloc(max-largePdf.length,32)]);assert.equal(largePdf.length,max);
 form=bookForm(largeImage,'image/png','grande.png',largePdf);id=(await (await upload('/api/books',form,authorCookie,201,'POST')).json()).id;bookIds.push(id);
 const bigBook=(await (await req('/api/dashboard',{},authorCookie)).json()).find(x=>x.id===id);assert.equal(Number((await req(bigBook.cover,{method:'HEAD'})).headers.get('content-length')),max);assert.equal(Number((await req('/api/books/'+id+'/read',{method:'HEAD'})).headers.get('content-length')),max);
 const range=await req('/api/books/'+id+'/read',{headers:{Range:'bytes=0-4'}},'',206);assert.equal(await range.text(),'%PDF-');
 form=bookForm();form.set('pdf',blob(Buffer.concat([largePdf,Buffer.from(' ')]),'application/pdf'),'demasiado.pdf');await upload('/api/books/'+id,form,authorCookie,400);
 await upload('/api/profile',profileForm(Buffer.concat([largeImage,Buffer.from(' ')])),authorCookie,400);
 await req('/uploads/'+randomUUID()+'.png',{},'',404);
 console.log('PASS: PNG/JPEG/WebP, mobile MIME aliases/generic files, profile/admin images, empty native file controls, PDF publish/read/replace, invalid/empty/duplicate/missing files, failed-upload cleanup and preservation, exact 25MiB PDF +25MiB image together through Nginx, 25MiB+1 rejection, PDF byte ranges and missing images.');
}finally{
 if(bookIds.length)sql(`delete from books where id in (${bookIds.map(id=>`'${id}'`).join(',')});`);
 if(ids.length)sql(`delete from users where id in (${ids.map(id=>`'${id}'`).join(',')});`);
 if(ownedFiles.size)docker('exec','-T','api','node','-e',`const fs=require('fs');for(const file of ${JSON.stringify([...ownedFiles])})fs.rmSync('/data/uploads/'+file,{force:true});`);
}
