import assert from 'node:assert/strict';
import fs from 'node:fs';
import {randomUUID,createHash} from 'node:crypto';
import {execFileSync} from 'node:child_process';
import {createRequire} from 'node:module';

const base=process.env.TEST_URL||'http://localhost:8080';
if(!['localhost','127.0.0.1'].includes(new URL(base).hostname))throw Error('Run profile video fixtures only against local Docker.');
const endpoint=process.env.DOCKER_HOST||execFileSync('docker',['context','inspect','--format','{{.Endpoints.docker.Host}}'],{encoding:'utf8'}).trim();
if(!/^(npipe:|unix:)/.test(endpoint))throw Error('A local Docker socket is required.');
const docker=(...args)=>execFileSync('docker',['compose','-p','folio',...args],{encoding:'utf8',maxBuffer:2e6}).trim();
const sql=text=>docker('exec','-T','db','psql','-U','folio','-d','folio','-Atc',text);
const fileNames=()=>JSON.parse(docker('exec','-T','api','node','-e',"console.log(JSON.stringify(require('fs').readdirSync('/data/uploads')));"));
const ids=[],books=[],ownedFiles=new Set(),originalVoting=sql('select enabled from platform_settings where id=1;');
const png=Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+jRZkAAAAASUVORK5CYII=','base64');
const mp4=fs.readFileSync(new URL('../web/public/media/feria-del-libro-presentacion.mp4',import.meta.url));
const require=createRequire(new URL('../server/package.json',import.meta.url)),PDFDocument=require('pdfkit');
const digest=data=>createHash('sha256').update(data).digest('hex');
const json=(body,method='POST')=>({method,headers:{'Content-Type':'application/json'},body:JSON.stringify(body)});
async function req(route,options={},cookie='',status=200){const response=await fetch(base+route,{...options,headers:{...(cookie?{Cookie:cookie}:{}),...options.headers}});assert.equal(response.status,status,route+': '+await response.clone().text());return response;}
async function upload(route,form,cookie,status=200,method='PUT'){
 const before=fileNames();const response=await fetch(base+route,{method,headers:{Cookie:cookie},body:form});const after=fileNames();
 for(const file of after)if(!before.includes(file))ownedFiles.add(file);
 assert.equal(response.status,status,route+': '+await response.clone().text());
 if(status>=400)assert.deepEqual(after.sort(),before.sort(),'Rejected uploads must clean their partial files.');
 return response;
}
const profile=(video=mp4,type='video/mp4',filename='presentacion.mp4')=>{const form=new FormData();form.set('name','Autor de video temporal');form.set('bio','Perfil temporal para comprobar la presentación en video.');if(video!==null)form.set('video',new Blob([video],{type}),filename);return form;};
const adminProfile=(person,video=mp4)=>{const form=profile(video);form.set('email',person.email);return form;};
async function pdf(text){const doc=new PDFDocument({size:'A5'}),parts=[];const ready=new Promise((resolve,reject)=>{doc.on('data',chunk=>parts.push(chunk));doc.on('end',()=>resolve(Buffer.concat(parts)));doc.on('error',reject);});doc.text(text);doc.end();return ready;}
const videoPath=id=>`/api/authors/${id}/video`;
async function checkStream(url,expected){
 const response=await req(url);assert.match(response.headers.get('content-type'),/^video\/mp4/);assert.match(response.headers.get('content-disposition'),/^inline/);assert.match(response.headers.get('cache-control'),/no-store/);assert.equal(response.headers.get('accept-ranges'),'bytes');assert.ok(response.headers.get('x-content-type-options').split(',').every(value=>value.trim()==='nosniff'));assert.equal(digest(Buffer.from(await response.arrayBuffer())),digest(expected));
 const range=await req(url,{headers:{Range:'bytes=0-31'}},'',206);assert.equal(range.headers.get('content-range'),`bytes 0-31/${expected.length}`);assert.deepEqual(Buffer.from(await range.arrayBuffer()),expected.subarray(0,32));
 const head=await req(url,{method:'HEAD'});assert.equal(Number(head.headers.get('content-length')),expected.length);
 await req(url,{headers:{Range:'bytes=999999999-'}},'',416);
}
try{
 const unique=randomUUID(),password=randomUUID();const create=async(label)=>{const response=await req('/api/register',json({name:'Persona de prueba '+label,email:`profile-video-${label}-${unique}@example.com`,password}),'',201);const person=await response.json();ids.push(person.id);return {...person,cookie:response.headers.getSetCookie().map(x=>x.split(';')[0]).join('; ')};};
 const administrator=await create('admin'),author=await create('author'),other=await create('other');
 assert.equal(sql(`select id from users where id='${author.id}';`),author.id,'The HTTP endpoint must use the local fixture database.');sql(`update users set role='admin' where id='${administrator.id}';`);
 await req(videoPath(author.id),{},'',404);await req('/api/authors/not-an-id/video',{},'',400);await req(videoPath(randomUUID()),{},'',404);
 await req('/api/profile',{method:'PUT',body:profile()},'',401);
 let changed=await(await upload('/api/profile',profile(mp4,'application/octet-stream','PRESENTACION.MP4'),author.cookie)).json();
 assert.match(changed.video,new RegExp('^/api/authors/'+author.id+'/video\\?v=[a-f0-9]{12}$'));
 const firstURL=changed.video;await checkStream(firstURL,mp4);
 assert.equal((await(await req('/api/me',{},author.cookie)).json()).video,firstURL);
 assert.equal((await(await req('/api/authors/'+author.id)).json()).video,firstURL);
 const login=await(await req('/api/login',json({email:author.email,password}))).json();assert.equal(login.video,firstURL);
 const stored=sql(`select video from users where id='${author.id}';`);assert.match(stored,/^[a-f0-9-]{36}\.mp4$/);await req('/uploads/'+stored,{},'',404);
 const empty=profile(null);empty.set('video',new File([],''));changed=await(await upload('/api/profile',empty,author.cookie)).json();assert.equal(changed.video,firstURL);
 await req('/api/profile',json({name:'Cambio ajeno',bio:'',id:other.id},'PUT'),author.cookie,400);
 await upload('/api/admin/authors/'+other.id,adminProfile(other),author.cookie,403);
 await upload('/api/admin/authors/'+administrator.id,adminProfile(administrator),administrator.cookie,403);
 for(const [bytes,type,name] of [[Buffer.from('not a video'),'video/mp4','falso.mp4'],[png,'image/png','imagen.png'],[Buffer.alloc(0),'video/mp4','vacio.mp4'],[mp4,'video/quicktime','video.mov']])await upload('/api/profile',profile(bytes,type,name),author.cookie,400);
 assert.equal((await(await req('/api/me',{},author.cookie)).json()).video,firstURL);await checkStream(firstURL,mp4);
 changed=await(await upload('/api/admin/authors/'+author.id,adminProfile(author),administrator.cookie)).json();assert.notEqual(changed.video,firstURL);const secondURL=changed.video;await checkStream(secondURL,mp4);
 const admin=(await(await req('/api/admin',{},administrator.cookie)).json()).users.find(person=>person.id===author.id);assert.equal(admin.video,secondURL);
 const remove=adminProfile(author,null);remove.set('remove_video','true');changed=await(await upload('/api/admin/authors/'+author.id,remove,administrator.cookie)).json();assert.equal(changed.video,null);await req(secondURL,{},'',404);
 changed=await(await upload('/api/profile',profile(),author.cookie)).json();const ownRemove=profile(null);ownRemove.set('remove_video','true');assert.equal((await(await upload('/api/profile',ownRemove,author.cookie)).json()).video,null);await req(changed.video,{},'',404);

 // Existing owner/admin book replacement remains available; unrelated authors are rejected.
 const originalPDF=await pdf('Documento original de prueba'),replacementPDF=await pdf('Documento sustituido por administracion');
 const bookForm=bytes=>{const form=new FormData();form.set('title','Libro temporal de video');form.set('summary','Publicación temporal para comprobar que el administrador puede reemplazar los archivos de cualquier autor.');form.set('cover',new Blob([png],{type:'image/png'}),'portada.png');form.set('pdf',new Blob([bytes],{type:'application/pdf'}),'libro.pdf');return form;};
 const id=(await(await upload('/api/books',bookForm(originalPDF),author.cookie,201,'POST')).json()).id;books.push(id);
 await upload('/api/books/'+id,bookForm(replacementPDF),other.cookie,403);await upload('/api/books/'+id,bookForm(replacementPDF),administrator.cookie);
 assert.equal(digest(Buffer.from(await(await req('/api/books/'+id+'/read')).arrayBuffer())),digest(replacementPDF));
 changed=await(await upload('/api/profile',profile(),author.cookie)).json();assert.equal((await(await req('/api/authors')).json()).find(person=>person.id===author.id).video,changed.video);
 const forbidden=bookForm(originalPDF);forbidden.set('video',new Blob([mp4],{type:'video/mp4'}),'video.mp4');await upload('/api/books/'+id,forbidden,author.cookie,400);

 // Video gets a 100MiB streaming limit; image/PDF files retain 25MiB each.
 const maxImage=25*1024*1024,maxVideo=100*1024*1024;const largeImage=Buffer.alloc(maxImage);png.copy(largeImage);
 const largeVideo=Buffer.alloc(maxVideo);mp4.copy(largeVideo);const freeSize=maxVideo-mp4.length;assert.ok(freeSize>=8);largeVideo.writeUInt32BE(freeSize,mp4.length);largeVideo.write('free',mp4.length+4);
 const large=profile(largeVideo);large.set('avatar',new Blob([largeImage],{type:'image/png'}),'foto.png');large.set('banner',new Blob([largeImage],{type:'image/png'}),'portada.png');changed=await(await upload('/api/profile',large,author.cookie)).json();assert.equal(Number((await req(changed.video,{method:'HEAD'})).headers.get('content-length')),maxVideo);
 const badVideo=await upload('/api/profile',profile(Buffer.concat([largeVideo,Buffer.from([0])])),author.cookie,400);assert.match((await badVideo.json()).error,/100 MB/);
 const badImage=profile(null);badImage.set('avatar',new Blob([Buffer.concat([largeImage,Buffer.from([0])])],{type:'image/png'}),'demasiado.png');assert.match((await(await upload('/api/profile',badImage,author.cookie,400)).json()).error,/25 MB/);
 assert.equal((await(await req('/api/me',{},author.cookie)).json()).video,changed.video);
 assert.equal(sql('select enabled from platform_settings where id=1;'),originalVoting,'Profile media tests must not change voting.');
 console.log('PASS: author/admin profile video upload, MP4 MIME normalization, anonymous playback/HEAD/ranges, cache-busting on replacement, admin and owner removal, permissions and raw-file blocking, rejected-file cleanup, preserved previous video, admin PDF replacement, 100MiB video +25MiB avatar +25MiB banner together, video/image size limits and unchanged voting.');
}finally{
 if(books.length)sql(`delete from books where id in (${books.map(id=>`'${id}'`).join(',')});`);
 if(ids.length)sql(`delete from users where id in (${ids.map(id=>`'${id}'`).join(',')});`);
 if(ownedFiles.size)docker('exec','-T','api','node','-e',`const fs=require('fs');for(const file of ${JSON.stringify([...ownedFiles])})fs.rmSync('/data/uploads/'+file,{force:true});`);
}
