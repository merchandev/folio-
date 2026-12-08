import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { execFileSync } from 'node:child_process';

const base=process.env.TEST_URL||'http://localhost:8080';
if(!['localhost','127.0.0.1'].includes(new URL(base).hostname))throw Error('Run this fixture test only against local Docker.');
const dockerEndpoint=process.env.DOCKER_HOST||execFileSync('docker',['context','inspect','--format','{{.Endpoints.docker.Host}}'],{encoding:'utf8'}).trim();
if(!/^(npipe:|unix:)/.test(dockerEndpoint))throw Error('A local Docker socket is required; remote Docker contexts are not allowed.');
const sql=text=>execFileSync('docker',['compose','--project-name','folio','exec','-T','db','psql','-U','folio','-d','folio','-Atc',text],{encoding:'utf8'}).trim();
let cookie='',userId,bookId,originalVotingEnabled;const uploaded=[];
async function request(route,options={},status=200){const res=await fetch(base+route,{...options,headers:{...(cookie?{Cookie:cookie}:{}),...options.headers}});assert.equal(res.status,status,`${route}: ${await res.clone().text()}`);for(const entry of res.headers.getSetCookie()){const pair=entry.split(';')[0],name=pair.split('=')[0];cookie=[...cookie.split('; ').filter(p=>p&&!p.startsWith(name+'=')),pair].join('; ');}return res;}
const json=(data)=>({method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(data)});
try{
assert.equal((await (await request('/api/health')).json()).status,'ok');
originalVotingEnabled=sql('select enabled from platform_settings where id=1;');
assert.ok(['t','f'].includes(originalVotingEnabled),'Voting migration must be initialized before smoke tests.');
sql('update platform_settings set enabled=true where id=1;');
assert.deepEqual(await (await request('/api/voting')).json(),{enabled:true});
const books=await (await request('/api/books')).json();assert.ok(books.length>=1);
const publicCatalog=await (await request('/rest/public_catalog?order=votes.desc')).json();assert.equal(publicCatalog.length,books.length);
await request('/rest/users',{},401);await request('/rest/public_catalog',json({title:'attack'}),403);
// Reading and voting are public; editing and dashboards still require an account.
await request('/api/dashboard',{},401);await request('/api/admin',{},401);
await request('/api/categories',{},404);
await request('/api/register',json({name:'Test',email:'invalid',password:'weak'}),400);
const account={name:'Prueba temporal',email:`smoke-${randomUUID()}@example.com`,password:randomUUID()};
await request('/api/register',json({...account,role:'admin'}),400);
let res=await request('/api/register',json({...account,role:'author'}),201);assert.match(res.headers.get('set-cookie'),/HttpOnly/i);userId=(await res.json()).id;
assert.equal((await (await request('/api/me')).json()).id,userId);
assert.equal((await (await request('/api/me')).json()).role,'author');
await request('/api/admin',{},403);
assert.deepEqual(await (await request('/api/dashboard')).json(),[]);
await request('/api/books/'+books[0].id+'/status',{method:'PATCH',headers:{'Content-Type':'application/json'},body:JSON.stringify({archived:true})},403);
await request('/api/register',json(account),409);
await request('/api/login',json({...account,password:'wrong'}),401);
await request('/api/login',json(account));
const image=Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+jRZkAAAAASUVORK5CYII=','base64');
let form=new FormData();form.set('name','Autor de prueba');form.set('bio','Biografía temporal para verificar fotografías y portada.');form.set('avatar',new Blob([image],{type:'image/png'}),'avatar.png');form.set('banner',new Blob([image],{type:'image/png'}),'banner.png');
const profile=await (await request('/api/profile',{method:'PUT',body:form})).json();assert.equal(profile.name,'Autor de prueba');uploaded.push(profile.avatar.split('/').pop(),profile.banner.split('/').pop());
await request(profile.avatar);
form=new FormData();form.set('title','Libro de prueba temporal');form.set('summary','Una sinopsis temporal que permite verificar la publicación completa de libros en la plataforma.');form.set('cover',new Blob([image],{type:'image/png'}),'cover.png');
await request('/api/books',{method:'POST',body:form},400);
const pdf=await (await request('/api/books/'+books[0].id+'/download')).arrayBuffer();assert.equal(Buffer.from(pdf).subarray(0,5).toString(),'%PDF-');
form.set('cover',new Blob([image],{type:'image/png'}),'cover.png');form.set('pdf',new Blob([pdf],{type:'application/pdf'}),'book.pdf');
bookId=(await (await request('/api/books',{method:'POST',body:form},201)).json()).id;
assert.equal((await (await request('/api/dashboard')).json()).length,1);
let edit=new FormData();edit.set('title','Libro revisado temporal');edit.set('summary','Una sinopsis revisada que verifica la edición de publicaciones por parte del autor.');
await request('/api/books/'+bookId,{method:'PUT',body:edit});
await request('/api/books/'+books[0].id,{method:'PUT',body:edit},403);
assert.equal((await (await request('/api/books')).json()).find(b=>b.id===bookId).title,'Libro revisado temporal');
let book=(await (await request('/api/books')).json()).find(b=>b.id===bookId);assert.equal(book.author_id,userId);uploaded.push(book.cover.split('/').pop(),book.pdf);
// The flipbook reads PDF bytes anonymously without counting a download.
const authorSession=cookie;cookie='';
const reading=await request('/api/books/'+bookId+'/read');assert.match(reading.headers.get('content-type'),/^application\/pdf/);assert.match(reading.headers.get('content-disposition'),/^inline/);assert.equal(reading.headers.get('accept-ranges'),'bytes');assert.equal(Buffer.from(await reading.arrayBuffer()).subarray(0,5).toString(),'%PDF-');
const partial=await request('/api/books/'+bookId+'/read',{headers:{Range:'bytes=0-4'}},206);assert.match(partial.headers.get('content-range'),/^bytes 0-4\//);assert.equal(Buffer.from(await partial.arrayBuffer()).toString(),'%PDF-');
const unsatisfiable=await request('/api/books/'+bookId+'/read',{headers:{Range:'bytes=999999999-'}},416);assert.match(unsatisfiable.headers.get('content-range'),/^bytes \*\//);
await request('/api/books/not-a-valid-uuid/read',{},400);await request('/api/books/'+randomUUID()+'/read',{},404);
assert.equal((await (await request('/api/books')).json()).find(b=>b.id===bookId).downloads,book.downloads);
await request('/uploads/'+book.pdf,{},404);cookie=authorSession;
assert.equal((await (await request('/api/books/'+bookId+'/vote',{method:'POST'})).json()).voted,true);
book=(await (await request('/api/books')).json()).find(b=>b.id===bookId);assert.equal(book.votes,1);assert.equal(book.voted,true);
await request('/api/books/'+bookId+'/vote',{method:'POST'}); // remove vote
await Promise.all(Array.from({length:4},()=>request('/api/books/'+bookId+'/vote',{method:'POST'})));
book=(await (await request('/api/books')).json()).find(b=>b.id===bookId);assert.equal(book.votes,0);
// A visitor needs no account; repeated requests to cast a vote are idempotent.
const authorCookies=cookie;cookie='';
await request('/api/books');assert.match(cookie,/voter=/);const visitorCookies=cookie;assert.equal(await (await request('/api/me')).json(),null);
const guestResult=await (await request('/api/books/'+bookId+'/vote',json({voted:true}))).json();assert.equal(guestResult.voted,true);assert.equal(guestResult.votes,1);
await Promise.all(Array.from({length:4},()=>request('/api/books/'+bookId+'/vote',json({voted:true}))));
book=(await (await request('/api/books')).json()).find(b=>b.id===bookId);assert.equal(book.votes,1);assert.equal(book.voted,true);
assert.equal((await (await request('/rest/public_catalog')).json()).find(b=>b.id===bookId).votes,1);
assert.equal(await (await request('/api/me')).json(),null);
await request('/api/books/'+bookId+'/vote',json({voted:'yes'}),400);
cookie='voter=forged-identity';book=(await (await request('/api/books')).json()).find(b=>b.id===bookId);assert.equal(book.voted,false);assert.equal(book.votes,1);assert.notEqual(cookie,'voter=forged-identity');
cookie=visitorCookies;const withdrawn=await (await request('/api/books/'+bookId+'/vote',json({voted:false}))).json();assert.equal(withdrawn.voted,false);assert.equal(withdrawn.votes,0);
await request('/api/books/'+bookId+'/vote',json({voted:false}));book=(await (await request('/api/books')).json()).find(b=>b.id===bookId);assert.equal(book.votes,0);assert.equal(book.voted,false);
cookie=authorCookies;
await request('/api/books/'+bookId+'/status',{method:'PATCH',headers:{'Content-Type':'application/json'},body:JSON.stringify({archived:true})});
assert.equal((await (await request('/api/books')).json()).some(b=>b.id===bookId),false);
assert.equal((await (await request('/rest/public_catalog')).json()).some(b=>b.id===bookId),false);
assert.equal((await (await request('/api/dashboard')).json())[0].archived,true);
await request('/api/books/'+bookId+'/download',{},404);
await request('/api/books/'+bookId+'/read',{},404);
await request('/api/books/'+bookId+'/vote',{method:'POST'},404);
await request('/api/books/'+bookId+'/status',{method:'PATCH',headers:{'Content-Type':'application/json'},body:JSON.stringify({archived:false})});
execFileSync('docker',['compose','--project-name','folio','exec','-T','db','psql','-U','folio','-d','folio','-c',`update users set role='admin' where id='${userId}';`],{stdio:'pipe'});
const administration=await (await request('/api/admin')).json();assert.ok(administration.users.some(u=>u.id===userId));assert.ok(administration.books.some(b=>b.id===bookId));assert.ok(administration.stats.users>=1);assert.equal(administration.users.some(u=>'password_hash' in u),false);
await request('/api/books/'+books[0].id+'/status',{method:'PATCH',headers:{'Content-Type':'application/json'},body:JSON.stringify({archived:false})});
execFileSync('docker',['compose','--project-name','folio','exec','-T','db','psql','-U','folio','-d','folio','-c',`update users set role='author' where id='${userId}';`],{stdio:'pipe'});
await request('/api/admin',{},403); // permission is rechecked in the database, not trusted from JWT
const download=await request('/api/books/'+bookId+'/download');assert.match(download.headers.get('content-disposition'),/attachment/);assert.equal(Buffer.from(await download.arrayBuffer()).subarray(0,5).toString(),'%PDF-');
await request('/uploads/'+book.pdf,{},404);
await request('/api/books/'+bookId+'/vote',{...json({}),headers:{Origin:'https://untrusted.example'}},403);
form=new FormData();form.set('title','Archivo inválido');form.set('summary','Una sinopsis suficientemente larga para pasar la validación del libro.');form.set('cover',new Blob([image],{type:'image/png'}),'cover.png');form.set('pdf',new Blob(['not really a PDF'],{type:'application/pdf'}),'fake.pdf');await request('/api/books',{method:'POST',body:form},400);
await request('/api/logout',{method:'POST',headers:{Origin:new URL(base).origin.replace('localhost','127.0.0.1')}});cookie='';assert.equal(await (await request('/api/me')).json(),null);
console.log('PASS: author/admin permissions, current database roles, ownership, dashboard data, edit/archive/restore, public catalog filtering, PDF publication/download, anonymous PDF viewing with ranges and unchanged download counts, account registration/login, profile images, guest voting without accounts, signed visitor cookies, idempotent voting/concurrency, forged files, CSRF and logout.');
}finally{
if(originalVotingEnabled!==undefined&&['t','f'].includes(originalVotingEnabled))sql(`update platform_settings set enabled=${originalVotingEnabled==='t'} where id=1;`);
if(userId){execFileSync('docker',['compose','--project-name','folio','exec','-T','db','psql','-U','folio','-d','folio','-c',`delete from books where author_id='${userId}';delete from users where id='${userId}';`],{stdio:'pipe'});}
if(uploaded.length)execFileSync('docker',['compose','--project-name','folio','exec','-T','api','node','-e',`const fs=require('fs');for(const f of ${JSON.stringify(uploaded)})fs.rmSync('/data/uploads/'+f,{force:true});`],{stdio:'pipe'});
}
