import assert from 'node:assert/strict';
import {randomUUID,createHash} from 'node:crypto';
import {execFileSync} from 'node:child_process';
import {createRequire} from 'node:module';

const base=process.env.TEST_URL||'http://localhost:8080';
if(!['localhost','127.0.0.1'].includes(new URL(base).hostname))throw Error('Run reader fixtures only against local Docker.');
const endpoint=process.env.DOCKER_HOST||execFileSync('docker',['context','inspect','--format','{{.Endpoints.docker.Host}}'],{encoding:'utf8'}).trim();
if(!/^(npipe:|unix:)/.test(endpoint))throw Error('A local Docker socket is required.');
const docker=(...args)=>execFileSync('docker',['compose','-p','folio',...args],{encoding:'utf8',maxBuffer:2e6}).trim();
const sql=text=>docker('exec','-T','db','psql','-U','folio','-d','folio','-Atc',text);
const fileNames=()=>JSON.parse(docker('exec','-T','api','node','-e',"console.log(JSON.stringify(require('fs').readdirSync('/data/uploads')));"));
const originalVoting=sql('select enabled from platform_settings where id=1;'),ownedFiles=new Set();
const require=createRequire(new URL('../server/package.json',import.meta.url)),PDFDocument=require('pdfkit');
const png=Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+jRZkAAAAASUVORK5CYII=','base64');
const digest=data=>createHash('sha256').update(data).digest('hex');
const cookies=response=>response.headers.getSetCookie().map(value=>value.split(';')[0]).join('; ');
const json=body=>({method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(body)});
async function req(route,options={},cookie='',status=200){const response=await fetch(base+route,{...options,headers:{...(cookie?{Cookie:cookie}:{}),...options.headers}});if(response.status!==status)assert.fail(route+': expected '+status+', got '+response.status+' '+(await response.text()).slice(0,300));return response;}
async function pdf(text){const doc=new PDFDocument({size:'A5'}),parts=[];const ready=new Promise((resolve,reject)=>{doc.on('data',chunk=>parts.push(chunk));doc.on('end',()=>resolve(Buffer.concat(parts)));doc.on('error',reject);});doc.text(text);doc.end();return ready;}
async function upload(route,bytes,cookie,method='POST'){
 const before=fileNames(),form=new FormData();form.set('title','Libro temporal de lectura directa');form.set('summary','Una publicación temporal para verificar los enlaces directos y la lectura parcial con caché revalidada.');form.set('cover',new Blob([png],{type:'image/png'}),'cover.png');form.set('pdf',new Blob([bytes],{type:'application/pdf'}),'book.pdf');
 const response=await fetch(base+route,{method,headers:{Cookie:cookie},body:form});for(const file of fileNames())if(!before.includes(file))ownedFiles.add(file);assert.equal(response.status,method==='POST'?201:200,await response.clone().text());return response.json();
}
let userId,bookId;
try{
 const response=await req('/api/register',json({name:'Autor temporal de lectura',email:`reader-${randomUUID()}@example.com`,password:randomUUID()}),'',201),account=await response.json(),accountCookie=cookies(response);userId=account.id;
 assert.equal(sql(`select id from users where id='${userId}';`),userId,'The endpoint must use the local fixture database.');
 const original=await pdf('Documento original de lectura'),replacement=await pdf('Documento reemplazado de lectura');bookId=(await upload('/api/books',original,accountCookie)).id;
 const route='/api/books/'+bookId,read=route+'/read';
 await req('/api/books/not-a-uuid',{},'',400);await req('/api/books/'+randomUUID(),{},'',404);
 const first=await req(route),firstBook=await first.json(),visitorCookie=cookies(first);assert.equal(firstBook.id,bookId);assert.equal(firstBook.votes,0);assert.equal(firstBook.voted,false);assert.match(first.headers.get('cache-control'),/no-store/);
 const encoded=visitorCookie.match(/(?:^|; )voter=([^;]+)/)?.[1],visitorId=encoded&&decodeURIComponent(encoded).match(/^s:([a-f0-9-]{36})\./)?.[1];assert.match(visitorId,/^[a-f0-9-]{36}$/);
 sql(`insert into visitor_votes(book_id,visitor_id) values('${bookId}','${visitorId}');insert into votes(book_id,user_id) values('${bookId}','${userId}');`);
 const personal=await(await req(route,{},visitorCookie)).json(),catalog=(await(await req('/api/books',{},visitorCookie)).json()).find(book=>book.id===bookId);assert.deepEqual(personal,catalog);assert.equal(personal.votes,2);assert.equal(personal.voted,true);assert.equal((await(await req(route,{},accountCookie)).json()).voted,true);
 const full=await req(read),tag=full.headers.get('etag');assert.match(tag,/^"[a-f0-9]{32}"$/);assert.equal(full.headers.get('cache-control'),'private, no-cache, must-revalidate');assert.equal(full.headers.get('accept-ranges'),'bytes');assert.equal(digest(Buffer.from(await full.arrayBuffer())),digest(original));
 const head=await req(read,{method:'HEAD'});assert.equal(head.headers.get('etag'),tag);assert.equal(Number(head.headers.get('content-length')),original.length);assert.equal((await head.arrayBuffer()).byteLength,0);
 // Explicit max-age=0 models browser revalidation; Undici otherwise inserts
 // Cache-Control:no-cache for manually supplied conditional headers (a forced reload).
 const unchanged=await req(read,{headers:{'If-None-Match':tag,'Cache-Control':'max-age=0'}},'',304);assert.equal((await unchanged.arrayBuffer()).byteLength,0);assert.match(unchanged.headers.get('cache-control'),/private/);
 const range=await req(read,{headers:{Range:'bytes=0-31','If-Range':tag}},'',206);assert.equal(range.headers.get('content-range'),`bytes 0-31/${original.length}`);assert.deepEqual(Buffer.from(await range.arrayBuffer()),original.subarray(0,32));await req(read,{headers:{Range:'bytes=999999999-'}},'',416);
 await upload(route,replacement,accountCookie,'PUT');const changed=await req(read,{headers:{'If-None-Match':tag}});assert.notEqual(changed.headers.get('etag'),tag);assert.equal(digest(Buffer.from(await changed.arrayBuffer())),digest(replacement));
 assert.equal(sql(`select downloads from books where id='${bookId}';`),'0','Metadata, HEAD, ranges and reading must not increment downloads.');
 const archived=await req(route+'/status',{method:'PATCH',headers:{'Content-Type':'application/json'},body:JSON.stringify({archived:true})},accountCookie);assert.equal((await archived.json()).archived,true);await req(route,{},'',404);const unavailable=await req(read,{headers:{'If-None-Match':changed.headers.get('etag')}},'',404);assert.match(unavailable.headers.get('cache-control'),/no-store/);
 assert.equal(sql('select enabled from platform_settings where id=1;'),originalVoting,'Reader tests must not alter voting availability.');
 console.log('PASS: direct public book metadata, anonymous/account vote consistency, invalid/missing/archived rejection, private ETag revalidation, HEAD/206/304/416, PDF replacement cache invalidation, unchanged downloads and unchanged voting.');
}finally{
 if(bookId)sql(`delete from books where id='${bookId}';`);
 if(userId)sql(`delete from users where id='${userId}';`);
 if(ownedFiles.size)docker('exec','-T','api','node','-e',`const fs=require('fs');for(const file of ${JSON.stringify([...ownedFiles])})fs.rmSync('/data/uploads/'+file,{force:true});`);
}
