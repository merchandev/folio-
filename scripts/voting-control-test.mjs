import assert from 'node:assert/strict';
import {randomUUID} from 'node:crypto';
import {execFileSync} from 'node:child_process';

// These fixtures change the global switch. Never run against a production URL or remote Docker context.
const base=process.env.TEST_URL||'http://localhost:8080';
if(!['localhost','127.0.0.1'].includes(new URL(base).hostname))throw Error('Run voting control tests only against local Docker.');
const dockerEndpoint=process.env.DOCKER_HOST||execFileSync('docker',['context','inspect','--format','{{.Endpoints.docker.Host}}'],{encoding:'utf8'}).trim();
if(!/^(npipe:|unix:)/.test(dockerEndpoint))throw Error('A local Docker socket is required; remote Docker contexts are not allowed.');
const sql=text=>execFileSync('docker',['compose','--project-name','folio','exec','-T','db','psql','-U','folio','-d','folio','-Atc',text],{encoding:'utf8'}).trim();
const json=(data,method='POST')=>({method,headers:{'Content-Type':'application/json'},body:JSON.stringify(data)});
async function request(path,options={},cookie='',status=200){const response=await fetch(base+path,{...options,headers:{...(cookie?{Cookie:cookie}:{}),...options.headers}});assert.equal(response.status,status,path+': '+await response.clone().text());return response;}
const sessionCookie=response=>response.headers.getSetCookie().map(entry=>entry.split(';')[0]).join('; ');
const state=async()=>await (await request('/api/voting')).json();
const ids=[];let bookId,originalVotingEnabled;
try{
originalVotingEnabled=sql('select enabled from platform_settings where id=1;');
assert.ok(['t','f'].includes(originalVotingEnabled),'The API must initialize the paused voting singleton.');
assert.deepEqual(await state(),{enabled:originalVotingEnabled==='t'});
const privateSettings=await fetch(base+'/rest/platform_settings');assert.ok([401,404].includes(privateSettings.status),'PostgREST must not expose the voting settings.');
assert.equal(sql("select has_table_privilege('catalog_reader','platform_settings','SELECT,INSERT,UPDATE,DELETE');"),'f');
const unique=randomUUID(),password=randomUUID();
let response=await request('/api/register',json({name:'Admin de votación temporal',email:`voting-admin-${unique}@example.com`,password}),'',201);
const administrator=await response.json(),adminCookie=sessionCookie(response);ids.push(administrator.id);
assert.equal(sql(`select id from users where id='${administrator.id}';`),administrator.id,'HTTP test server must use the local fixture database.');
sql(`update users set role='admin' where id='${administrator.id}';`);
response=await request('/api/register',json({name:'Autor de votación temporal',email:`voting-author-${unique}@example.com`,password}),'',201);
const author=await response.json(),authorCookie=sessionCookie(response);ids.push(author.id);
bookId=sql(`insert into books(author_id,title,summary,cover,pdf) values('${author.id}','Libro temporal de votación','Un libro temporal para comprobar el control administrativo de las votaciones.','/uploads/test-not-used.png','test-not-used.pdf') returning id;`).split('\n')[0];
const votes=()=>Number(sql(`select count(*) from book_votes where book_id='${bookId}';`));
const setVoting=(enabled,cookie=adminCookie,status=200)=>request('/api/admin/voting',json({enabled},'PATCH'),cookie,status);
await setVoting(true,'',401);await setVoting(true,authorCookie,403);
for(const invalid of [{},{enabled:'true'},{enabled:null},{enabled:true,resetVotes:true}])await request('/api/admin/voting',json(invalid,'PATCH'),adminCookie,400);
assert.deepEqual(await state(),{enabled:originalVotingEnabled==='t'});
sql(`update users set suspended=true where id='${administrator.id}';`);
await setVoting(true,adminCookie,403);
sql(`update users set suspended=false where id='${administrator.id}';`);
await request('/api/admin/voting',{...json({enabled:true},'PATCH'),headers:{'Content-Type':'application/json',Origin:'https://untrusted.example'}},adminCookie,403);

assert.deepEqual(await (await setVoting(false)).json(),{enabled:false});
assert.deepEqual(await state(),{enabled:false});
assert.deepEqual((await (await request('/api/admin',{},adminCookie)).json()).voting,{enabled:false});
response=await request(`/api/books/${bookId}/vote`,json({voted:true}),'',403);
assert.equal((await response.json()).code,'VOTING_PAUSED');assert.equal(votes(),0);

await setVoting(true);assert.deepEqual(await state(),{enabled:true});
// Replaying startup initialization must retain the administrator's choice.
sql('insert into platform_settings(id,enabled) values(1,false) on conflict(id) do nothing;');
assert.deepEqual(await state(),{enabled:true});assert.equal(sql('select enabled from platform_settings where id=1;'),'t');
response=await request('/api/books');const visitorCookie=sessionCookie(response);
assert.match(visitorCookie,/voter=/);assert.equal(await (await request('/api/me',{},visitorCookie)).json(),null);
let result=await (await request(`/api/books/${bookId}/vote`,json({voted:true}),visitorCookie)).json();assert.deepEqual(result,{voted:true,votes:1});
result=await (await request(`/api/books/${bookId}/vote`,json({voted:true}),authorCookie)).json();assert.deepEqual(result,{voted:true,votes:2});

await setVoting(false);
for(const [cookie,voted] of [[visitorCookie,false],[authorCookie,false],['',true]]){
response=await request(`/api/books/${bookId}/vote`,json({voted}),cookie,403);assert.equal((await response.json()).code,'VOTING_PAUSED');
}
assert.equal(votes(),2,'Pausing must preserve both anonymous and account votes.');
await setVoting(true);
result=await (await request(`/api/books/${bookId}/vote`,json({voted:false}),visitorCookie)).json();assert.deepEqual(result,{voted:false,votes:1});
result=await (await request(`/api/books/${bookId}/vote`,json({voted:false}),authorCookie)).json();assert.deepEqual(result,{voted:false,votes:0});
assert.equal(votes(),0);

// A missing setting must never silently enable voting. An explicit admin action can repair it.
sql('delete from platform_settings where id=1;');
assert.deepEqual(await state(),{enabled:false});
response=await request(`/api/books/${bookId}/vote`,json({voted:true}),visitorCookie,403);assert.equal((await response.json()).code,'VOTING_PAUSED');assert.equal(votes(),0);
await setVoting(false);assert.deepEqual(await state(),{enabled:false});
console.log('PASS: admin-only pause/resume, strict settings, suspended sessions and CSRF, public state, private PostgREST settings, anonymous voting, paused cast/withdraw rejection without lost votes, resumption, persistent initializer and fail-closed missing setting.');
}finally{
if(['t','f'].includes(originalVotingEnabled))sql(`insert into platform_settings(id,enabled) values(1,${originalVotingEnabled==='t'}) on conflict(id) do update set enabled=excluded.enabled;`);
if(bookId)sql(`delete from books where id='${bookId}';`);
if(ids.length)sql(`delete from users where id in (${ids.map(id=>`'${id}'`).join(',')});`);
}
