import assert from 'node:assert/strict';
import {randomUUID} from 'node:crypto';
import {execFileSync} from 'node:child_process';
const base=process.env.TEST_URL||'http://localhost:8080';
if(!['localhost','127.0.0.1'].includes(new URL(base).hostname))throw Error('Run this destructive-fixture test only against local Docker.');
const ids=[],uploads=[];let adminCookie='',authorCookie='';
const json=(data,method='POST')=>({method,headers:{'Content-Type':'application/json'},body:JSON.stringify(data)});
async function req(path,options={},cookie='',status=200){const res=await fetch(base+path,{...options,headers:{Cookie:cookie,...options.headers}});assert.equal(res.status,status,path+': '+await res.clone().text());return res;}
const sql=text=>execFileSync('docker',['compose','exec','-T','db','psql','-U','folio','-d','folio','-Atc',text],{encoding:'utf8'}).trim();
const unique=randomUUID(),password=randomUUID(),adminEmail=`admin-${unique}@example.com`,authorEmail=`author-${unique}@example.com`;
try{
let res=await req('/api/register',json({name:'Admin de prueba',email:adminEmail,password}),'',201);const administrator=await res.json();ids.push(administrator.id);adminCookie=res.headers.get('set-cookie').split(';')[0];sql(`update users set role='admin' where id='${administrator.id}';`);
res=await req('/api/register',json({name:'Autor temporal',email:authorEmail,password}),'',201);const author=await res.json();ids.push(author.id);authorCookie=res.headers.get('set-cookie').split(';')[0];
await req('/api/admin/authors/'+author.id+'/status',json({suspended:true},'PATCH'),'',401);
await req('/api/admin/authors/'+author.id+'/status',json({suspended:true},'PATCH'),authorCookie,403);
await req('/api/admin/authors/'+author.id,json({name:'Ataque',email:authorEmail,bio:''},'PUT'),authorCookie,403);
await req('/api/admin/authors/'+administrator.id+'/status',json({suspended:true},'PATCH'),adminCookie,403);
await req('/api/admin/authors/'+administrator.id,json({name:'Cambio no permitido',email:adminEmail,bio:''},'PUT'),adminCookie,403);
await req('/api/admin/authors/'+author.id,json({name:'Autor',email:authorEmail,bio:'',role:'admin'},'PUT'),adminCookie,400);
await req('/api/admin/authors/'+author.id+'/status',json({suspended:true,role:'admin'},'PATCH'),adminCookie,400);
await req('/api/admin/authors/'+author.id,json({name:'Autor',email:adminEmail,bio:''},'PUT'),adminCookie,409);
const image=Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+jRZkAAAAASUVORK5CYII=','base64');
const form=new FormData();form.set('name','Nombre administrado');form.set('email',`EDITED-${unique}@EXAMPLE.COM`);form.set('bio','Biografía actualizada desde el panel administrativo.');form.set('avatar',new Blob([image],{type:'image/png'}),'avatar.png');form.set('banner',new Blob([image],{type:'image/png'}),'banner.png');
let edited=await (await req('/api/admin/authors/'+author.id,{method:'PUT',body:form},adminCookie)).json();assert.equal(edited.name,'Nombre administrado');assert.equal(edited.email,`edited-${unique}@example.com`);assert.equal(edited.role,'author');assert.ok(edited.avatar&&edited.banner);uploads.push(edited.avatar.split('/').pop(),edited.banner.split('/').pop());assert.equal('password_hash' in edited,false);
const me=await (await req('/api/me',{},authorCookie)).json();assert.equal(me.name,edited.name);
let data=await (await req('/api/admin',{},adminCookie)).json();const listed=data.users.find(person=>person.id===author.id);assert.equal(listed.bio,edited.bio);assert.equal(listed.avatar,edited.avatar);assert.equal(listed.suspended,false);assert.equal(listed.books,0);assert.equal(listed.votes,0);assert.equal(data.users.some(person=>'password_hash' in person),false);
await req('/api/admin/authors/'+author.id+'/status',{...json({suspended:true},'PATCH'),headers:{'Content-Type':'application/json',Origin:'https://untrusted.example'}},adminCookie,403);
await req('/api/admin/authors/'+author.id+'/status',json({suspended:true},'PATCH'),adminCookie);
assert.equal(await (await req('/api/me',{},authorCookie)).json(),null);
await req('/api/dashboard',{},authorCookie,403);await req('/api/profile',json({name:'No permitido',bio:''},'PUT'),authorCookie,403);await req('/api/books',json({title:'No permitido'}),authorCookie,403);
await req('/api/login',json({email:edited.email,password}),'',403);
await req('/api/admin/authors/'+author.id+'/status',json({suspended:false},'PATCH'),adminCookie);
await req('/api/dashboard',{},authorCookie);await req('/api/login',json({email:edited.email,password}));
const removal=new FormData();removal.set('name',edited.name);removal.set('email',edited.email);removal.set('bio',edited.bio);removal.set('remove_avatar','true');removal.set('remove_banner','true');edited=await (await req('/api/admin/authors/'+author.id,{method:'PUT',body:removal},adminCookie)).json();assert.equal(edited.avatar,null);assert.equal(edited.banner,null);
await req('/api/admin/authors/'+randomUUID()+'/status',json({suspended:true},'PATCH'),adminCookie,404);
assert.equal(sql(`select role from users where id='${administrator.id}';`),'admin');
console.log('PASS: admin-only author editing, profile images/removal, email uniqueness/normalization, role protection, suspension of existing sessions, blocked login/publication, reactivation, CSRF and no password exposure.');
}finally{
if(ids.length)sql(`delete from users where id in (${ids.map(id=>`'${id}'`).join(',')});`);
if(uploads.length)execFileSync('docker',['compose','exec','-T','api','node','-e',`const fs=require('fs');for(const file of ${JSON.stringify(uploads)})fs.rmSync('/data/uploads/'+file,{force:true});`],{stdio:'pipe'});
}
