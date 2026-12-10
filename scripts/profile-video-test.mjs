import assert from 'node:assert/strict';
import {randomUUID,createHash} from 'node:crypto';
import {execFileSync} from 'node:child_process';
import {createRequire} from 'node:module';

const base=process.env.TEST_URL||'http://localhost:8080';
if(!['localhost','127.0.0.1'].includes(new URL(base).hostname))throw Error('Run profile video fixtures only against local Docker.');
const endpoint=process.env.DOCKER_HOST||execFileSync('docker',['context','inspect','--format','{{.Endpoints.docker.Host}}'],{encoding:'utf8'}).trim();
if(!/^(npipe:|unix:)/.test(endpoint))throw Error('A local Docker socket is required.');
const dockerBytes=(...args)=>execFileSync('docker',['compose','-p','folio',...args],{maxBuffer:64*1024*1024,timeout:180000});
const docker=(...args)=>dockerBytes(...args).toString().trim();
const sql=text=>docker('exec','-T','db','psql','-U','folio','-d','folio','-Atc',text);
const fileNames=()=>JSON.parse(docker('exec','-T','api','node','-e',"console.log(JSON.stringify(require('fs').readdirSync('/data/uploads')));"));
const ids=[],books=[],ownedFiles=new Set(),temporarySources=[],unique=randomUUID(),password=randomUUID();
const originalVoting=sql('select enabled from platform_settings where id=1;');
let paused=false;
const png=Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+jRZkAAAAASUVORK5CYII=','base64');
const require=createRequire(new URL('../server/package.json',import.meta.url)),PDFDocument=require('pdfkit');
const digest=data=>createHash('sha256').update(data).digest('hex');
const sleep=ms=>new Promise(resolve=>setTimeout(resolve,ms));
const json=(body,method='POST')=>({method,headers:{'Content-Type':'application/json'},body:JSON.stringify(body)});
const profile=(video=null,type='video/mp4',filename='presentacion.mp4')=>{const form=new FormData();form.set('name','Autor de video temporal');form.set('bio','Perfil temporal para comprobar la presentación en video.');if(video!==null)form.set('video',new Blob([video],{type}),filename);return form;};
const adminProfile=(person,video=null,type='video/mp4',filename='presentacion.mp4')=>{const form=profile(video,type,filename);form.set('email',person.email);return form;};
const media=id=>JSON.parse(sql(`select json_build_object('video',video,'pending',video_pending,'status',video_status,'error',video_error,'optimized',video_optimized) from users where id='${id}';`));
function remember(id){const state=media(id);for(const name of [state.video,state.pending])if(name){assert.match(name,/^[a-f0-9-]{36}\.(mp4|webm|mov|avi)$/);ownedFiles.add(name);if(name.endsWith('.mp4'))ownedFiles.add(name.replace(/\.mp4$/,'.jpg'));}return state;}
function pauseWorker(){if(!paused){docker('pause','video-worker');paused=true;}}
function resumeWorker(){if(paused){docker('unpause','video-worker');paused=false;}}
async function req(route,options={},cookie='',status=200){const response=await fetch(base+route,{...options,headers:{...(cookie?{Cookie:cookie}:{}),...options.headers}});if(response.status!==status)assert.fail(route+': expected '+status+', got '+response.status+' '+(await response.text()).slice(0,400));return response;}
async function upload(route,form,cookie,status=200,method='PUT'){
  const before=fileNames(),started=performance.now();const response=await req(route,{method,body:form},cookie,status),elapsed=performance.now()-started,after=fileNames();
  for(const file of after)if(!before.includes(file))ownedFiles.add(file);
  if(status>=400)assert.deepEqual(after.filter(file=>!before.includes(file)),[],'Rejected uploads must not leave new files; old worker inputs may finish cleanup concurrently.');
  return {body:await response.json(),elapsed};
}
async function until(person,predicate,timeout=120000){
  const deadline=Date.now()+timeout;
  do{const state=remember(person.id);if(predicate(state))return state;await sleep(700);}while(Date.now()<deadline);
  assert.fail('Timed out waiting for video processing: '+JSON.stringify(media(person.id)));
}
async function ready(person){
  const state=await until(person,state=>state.status==='ready'||state.status==='failed');assert.equal(state.status,'ready',state.error||'video processing failed');assert.equal(state.pending,null);assert.equal(state.optimized,true);
  const account=await(await req('/api/me',{},person.cookie)).json();assert.equal(account.video_status,'ready');assert.equal(account.video_progress,100);assert.match(account.video,new RegExp('^/api/authors/'+person.id+'/video\\?v=[a-f0-9]{12}$'));assert.match(account.video_poster,new RegExp('^/api/authors/'+person.id+'/video/poster\\?v=[a-f0-9]{12}$'));return account;
}
async function removed(filename){if(!filename)return;const deadline=Date.now()+5000;while(fileNames().includes(filename)){if(Date.now()>deadline)assert.fail('Temporary video was not removed: '+filename);await sleep(250);}}
async function generate(extension,{duration=1.2,hdr=false}={}){
  const filename=`/tmp/folio-video-qa-${unique}-${temporarySources.length}.${extension}`;temporarySources.push(filename);
  const args=['-hide_banner','-loglevel','error','-y','-f','lavfi','-i','testsrc2=size=1280x960:rate=50','-f','lavfi','-i','sine=frequency=440:sample_rate=44100','-t',String(duration),'-threads','1'];
  if(extension==='avi')args.push('-c:v','mpeg4','-q:v','8','-c:a','pcm_s16le');
  else if(extension==='webm')args.push('-c:v','libvpx-vp9','-deadline','realtime','-cpu-used','8','-b:v','700k','-c:a','libopus','-live','1');
  else if(hdr)args.push('-c:v','libx265','-preset','ultrafast','-x265-params','pools=none:frame-threads=1:wpp=0:log-level=error','-pix_fmt','yuv420p10le','-color_primaries','bt2020','-color_trc','smpte2084','-colorspace','bt2020nc','-tag:v','hvc1','-c:a','aac');
  else args.push('-c:v','libx264','-preset','ultrafast','-crf','26','-pix_fmt','yuv420p','-c:a','aac');
  args.push(filename);docker('exec','-T','api','ffmpeg',...args);
  if(extension==='webm'){const probe=JSON.parse(docker('exec','-T','api','ffprobe','-v','error','-show_format','-of','json',filename));assert.equal(probe.format?.duration,undefined,'Streaming WebM fixture must omit duration metadata');}
  const bytes=dockerBytes('exec','-T','api','node','-e',`process.stdout.write(require('fs').readFileSync(${JSON.stringify(filename)}))`);assert.ok(bytes.length>1000);return bytes;
}
function rotatedMOV(){
  const filename=`/tmp/folio-video-qa-${unique}-${temporarySources.length}.mov`;temporarySources.push(filename);
  docker('exec','-T','api','ffmpeg','-hide_banner','-loglevel','error','-y','-display_rotation:v:0','90','-i',temporarySources[0],'-map','0','-c','copy',filename);
  const input=JSON.parse(docker('exec','-T','api','ffprobe','-v','error','-show_streams','-of','json',filename)).streams.find(stream=>stream.codec_type==='video');
  assert.equal(Math.abs(input.side_data_list?.find(item=>item.rotation!==undefined)?.rotation||Number(input.tags?.rotate)||0),90,'Fixture must have a genuine rotation matrix');
  return dockerBytes('exec','-T','api','node','-e',`process.stdout.write(require('fs').readFileSync(${JSON.stringify(filename)}))`);
}
function mp4Atoms(bytes){let offset=0;const atoms=[];while(offset+8<=bytes.length){let length=bytes.readUInt32BE(offset),header=8;if(length===1){length=Number(bytes.readBigUInt64BE(offset+8));header=16;}else if(length===0)length=bytes.length-offset;assert.ok(length>=header&&offset+length<=bytes.length,'MP4 box is complete');atoms.push(bytes.subarray(offset+4,offset+8).toString());offset+=length;}assert.equal(offset,bytes.length);return atoms;}
async function checkStream(person,account){
  const state=remember(person.id),url=account.video,response=await req(url),bytes=Buffer.from(await response.arrayBuffer());
  assert.match(response.headers.get('content-type'),/^video\/mp4/);assert.match(response.headers.get('content-disposition'),/^inline/);assert.match(response.headers.get('cache-control'),/private.*no-cache.*must-revalidate/);assert.equal(response.headers.get('accept-ranges'),'bytes');assert.ok(response.headers.get('x-content-type-options').split(',').every(value=>value.trim()==='nosniff'));
  const atoms=mp4Atoms(bytes);assert.ok(atoms.indexOf('moov')>=0&&atoms.indexOf('moov')<atoms.indexOf('mdat'),'MP4 is faststart');
  const probed=JSON.parse(docker('exec','-T','api','ffprobe','-v','error','-show_streams','-show_format','-of','json','/data/uploads/'+state.video));
  const video=probed.streams.find(stream=>stream.codec_type==='video'),audio=probed.streams.find(stream=>stream.codec_type==='audio');assert.equal(video.codec_name,'h264');assert.equal(video.pix_fmt,'yuv420p');assert.ok(Math.max(video.width,video.height)<=1280&&Math.min(video.width,video.height)<=720);const [num,den]=video.avg_frame_rate.split('/').map(Number);assert.ok(num/den<=30.01);assert.equal(audio?.codec_name,'aac');
  const range=await req(url,{headers:{Range:'bytes=0-31'}},'',206);assert.equal(range.headers.get('content-range'),`bytes 0-31/${bytes.length}`);assert.deepEqual(Buffer.from(await range.arrayBuffer()),bytes.subarray(0,32));
  const head=await req(url,{method:'HEAD'});assert.equal(Number(head.headers.get('content-length')),bytes.length);assert.equal((await head.arrayBuffer()).byteLength,0);
  await req(url,{headers:{Range:'bytes=999999999-'}},'',416);await req(url,{headers:{'If-None-Match':head.headers.get('etag'),'Cache-Control':'max-age=0'}},'',304);
  const poster=await req(account.video_poster);assert.match(poster.headers.get('content-type'),/^image\/jpeg/);const image=Buffer.from(await poster.arrayBuffer());assert.ok(image[0]===255&&image[1]===216&&image.length>100);
  await req('/uploads/'+state.video,{},'',404);
  const publicProfile=await(await req('/api/authors/'+person.id)).json();assert.equal(publicProfile.video,url);assert.equal(publicProfile.video_poster,account.video_poster);assert.equal('video_pending' in publicProfile,false);return {bytes:bytes.length,probed};
}
async function pdf(text){const doc=new PDFDocument({size:'A5'}),parts=[];const ready=new Promise((resolve,reject)=>{doc.on('data',chunk=>parts.push(chunk));doc.on('end',()=>resolve(Buffer.concat(parts)));doc.on('error',reject);});doc.text(text);doc.end();return ready;}
try{
  const create=async label=>{const response=await req('/api/register',json({name:'Persona de prueba '+label,email:`profile-video-${label}-${unique}@example.com`,password}),'',201),person=await response.json();ids.push(person.id);return {...person,cookie:response.headers.getSetCookie().map(value=>value.split(';')[0]).join('; ')};};
  const administrator=await create('admin'),author=await create('author'),other=await create('other');assert.equal(sql(`select id from users where id='${author.id}';`),author.id);sql(`update users set role='admin' where id='${administrator.id}';`);
  console.log('Preparing real MP4, MOV/HEVC HDR, AVI and WebM fixtures.');
  const mp4=await generate('mp4'),mov=await generate('mov',{hdr:true}),avi=await generate('avi'),webm=await generate('webm'),rotated=rotatedMOV();
  await req('/api/authors/'+author.id+'/video',{},'',404);await req('/api/authors/not-an-id/video',{},'',400);await req('/api/authors/'+randomUUID()+'/video',{},'',404);
  await req('/api/profile',{method:'PUT',body:profile(mp4)},'',401);
  pauseWorker();let result=await upload('/api/profile',profile(mp4,'application/octet-stream','PRESENTACION.MP4'),author.cookie);assert.ok(result.elapsed<10000,'Saving a profile must not wait for transcoding');assert.equal(result.body.video,null);assert.equal(result.body.video_status,'queued');let state=remember(author.id);await req('/uploads/'+state.pending,{},'',404);resumeWorker();
  let account=await ready(author);await checkStream(author,account);const firstURL=account.video;
  const empty=profile();empty.set('video',new File([],''));assert.equal((await upload('/api/profile',empty,author.cookie)).body.video,firstURL);
  await req('/api/profile',json({name:'Cambio ajeno',bio:'',id:other.id},'PUT'),author.cookie,400);await upload('/api/admin/authors/'+other.id,adminProfile(other,mov,'video/quicktime','video.mov'),author.cookie,403);await upload('/api/admin/authors/'+administrator.id,adminProfile(administrator,mp4),administrator.cookie,403);
  for(const [bytes,type,name] of [[Buffer.from('not a video'),'video/mp4','falso.mp4'],[png,'image/png','imagen.png'],[Buffer.alloc(0),'video/mp4','vacio.mp4'],[png,'video/x-msvideo','falso.avi']])await upload('/api/profile',profile(bytes,type,name),author.cookie,400);
  console.log('Checking inline administrator video uploads and protection of profile fields.');
  const inlineForm=()=>{const form=new FormData();form.set('video',new Blob([mp4],{type:'video/mp4'}),'directo.mp4');return form;};
  const inlineRoute='/api/admin/authors/'+author.id+'/video';
  await upload(inlineRoute,inlineForm(),'',401);
  await upload(inlineRoute,inlineForm(),author.cookie,403);
  await upload('/api/admin/authors/'+administrator.id+'/video',inlineForm(),administrator.cookie,403);
  await upload(inlineRoute,new FormData(),administrator.cookie,400);
  const injected=inlineForm();injected.set('name','Unwanted edit');await upload(inlineRoute,injected,administrator.cookie,400);
  const beforeInline=await(await req('/api/me',{},author.cookie)).json();
  pauseWorker();result=await upload(inlineRoute,inlineForm(),administrator.cookie);assert.equal(result.body.video_status,'queued');assert.equal(result.body.video,beforeInline.video);
  for(const field of ['name','email','bio','avatar','banner','role','suspended'])assert.equal(result.body[field],beforeInline[field],'Inline video upload must preserve '+field);
  const queueStatus=await(await req('/api/admin/video-status',{},administrator.cookie)).json();const queuedItem=queueStatus.find(item=>item.id===author.id);assert.equal(queuedItem.video_status,'queued');assert.ok(queuedItem.video_queue_position>=1);assert.equal('video_pending' in queuedItem,false);await req('/api/admin/video-status',{},author.cookie,403);
  const oldInline=remember(author.id).pending;await upload(inlineRoute,inlineForm(),administrator.cookie);remember(author.id);await removed(oldInline);
  resumeWorker();account=await ready(author);await checkStream(author,account);
  console.log('Checking MOV, AVI and WebM normalization and preservation of the current video.');
  for(const [bytes,type,name,admin] of [[mov,'video/quicktime','IPHONE.MOV',false],[rotated,'video/quicktime','ROTADO.MOV',false],[avi,'application/octet-stream','CAMARA.AVI',true],[webm,'video/webm','presentacion.webm',false]]){
    pauseWorker();const previous=account.video;result=await upload(admin?'/api/admin/authors/'+author.id:'/api/profile',admin?adminProfile(author,bytes,type,name):profile(bytes,type,name),admin?administrator.cookie:author.cookie);assert.equal(result.body.video,previous);assert.equal(result.body.video_status,'queued');state=remember(author.id);await req('/uploads/'+state.pending,{},'',404);resumeWorker();account=await ready(author);assert.notEqual(account.video,previous);await checkStream(author,account);
    if(name.endsWith('.MOV')){const stored=remember(author.id);const stream=JSON.parse(docker('exec','-T','api','ffprobe','-v','error','-show_streams','-of','json','/data/uploads/'+stored.video)).streams.find(value=>value.codec_type==='video');assert.notEqual(stream.color_transfer,'smpte2084','HDR input must be converted to SDR for broad playback');if(name==='ROTADO.MOV'){assert.ok(stream.height>stream.width,'A rotated landscape source must become an upright portrait video');assert.equal(stream.sample_aspect_ratio,'1:1');assert.equal(Number(stream.tags?.rotate||0),0);assert.equal(stream.side_data_list?.find(item=>item.rotation!==undefined)?.rotation||0,0,'Rotation must be baked into pixels rather than left for the player');}}
  }
  const adminPerson=(await(await req('/api/admin',{},administrator.cookie)).json()).users.find(person=>person.id===author.id);assert.equal(adminPerson.video,account.video);assert.equal(adminPerson.video_status,'ready');
  // A structurally plausible but undecodable file is rejected by the worker,
  // preserving the previous published video rather than serving broken bytes.
  const box=(type,data)=>{const header=Buffer.alloc(8);header.writeUInt32BE(data.length+8);header.write(type,4);return Buffer.concat([header,data]);};const corrupt=Buffer.concat([box('ftyp',Buffer.from('isom\0\0\0\0mp42')),box('moov',Buffer.alloc(8)),box('mdat',Buffer.alloc(8))]);
  const preserved=account.video;await upload('/api/profile',profile(corrupt),author.cookie);const failedSource=remember(author.id).pending;const failed=await until(author,state=>state.status==='failed');assert.ok(failed.error);assert.equal(failed.pending,null);await removed(failedSource);assert.equal((await(await req('/api/me',{},author.cookie)).json()).video,preserved);await req(preserved);
  console.log('Checking queued replacement/removal and a superseded in-flight job.');
  pauseWorker();await upload('/api/profile',profile(mp4),author.cookie);const superseded=remember(author.id).pending;await upload('/api/profile',profile(avi,'video/x-msvideo','nuevo.avi'),author.cookie);assert.notEqual(remember(author.id).pending,superseded);assert.equal(fileNames().includes(superseded),false);resumeWorker();account=await ready(author);
  const long=await generate('mp4',{duration:20});await upload('/api/profile',profile(long),author.cookie);await until(author,state=>state.status==='processing'||state.status==='ready');pauseWorker();state=remember(author.id);
  if(state.status==='processing'){const previous=account.video;await upload('/api/profile',profile(avi,'video/x-msvideo','ultimo.avi'),author.cookie);resumeWorker();await until(author,state=>{if(state.pending)assert.equal('/api/authors/'+author.id+'/video?v='+createHash('md5').update(state.video).digest('hex').slice(0,12),previous,'A superseded job must not publish while the newer job is pending');return state.status==='ready'||state.status==='failed';});account=await ready(author);await checkStream(author,account);}else{resumeWorker();account=await ready(author);console.log('The in-flight job completed before the pause; queued replacement CAS coverage remains active.');}
  pauseWorker();await upload('/api/profile',profile(mov,'video/quicktime','quitar.mov'),author.cookie);const discarded=remember(author.id).pending,remove=adminProfile(author);remove.set('remove_video','true');result=await upload('/api/admin/authors/'+author.id,remove,administrator.cookie);assert.equal(result.body.video,null);assert.equal(remember(author.id).pending,null);assert.equal(fileNames().includes(discarded),false);resumeWorker();await sleep(2200);await req(account.video,{},'',404);
  await upload('/api/profile',profile(mp4),author.cookie);account=await ready(author);const ownRemove=profile();ownRemove.set('remove_video','true');assert.equal((await upload('/api/profile',ownRemove,author.cookie)).body.video,null);await req(account.video,{},'',404);
  // Keep the existing administrator PDF replacement regression. Size boundaries
  // are exercised by the streaming-storage unit tests, not fake 200MiB videos.
  const originalPDF=await pdf('Documento original de prueba'),replacementPDF=await pdf('Documento sustituido por administracion');const bookForm=bytes=>{const form=new FormData();form.set('title','Libro temporal de video');form.set('summary','Publicación temporal para comprobar que el administrador puede reemplazar los archivos de cualquier autor.');form.set('cover',new Blob([png],{type:'image/png'}),'portada.png');form.set('pdf',new Blob([bytes],{type:'application/pdf'}),'libro.pdf');return form;};
  const id=(await upload('/api/books',bookForm(originalPDF),author.cookie,201,'POST')).body.id;books.push(id);await upload('/api/books/'+id,bookForm(replacementPDF),other.cookie,403);await upload('/api/books/'+id,bookForm(replacementPDF),administrator.cookie);assert.equal(digest(Buffer.from(await(await req('/api/books/'+id+'/read')).arrayBuffer())),digest(replacementPDF));const forbidden=bookForm(originalPDF);forbidden.set('video',new Blob([mp4],{type:'video/mp4'}),'video.mp4');await upload('/api/books/'+id,forbidden,author.cookie,400);
  assert.equal(sql('select enabled from platform_settings where id=1;'),originalVoting,'Profile video tests must not alter voting.');
  console.log('PASS: asynchronous author/admin MP4/MOV/AVI/WebM conversion, H.264/AAC/yuv420p/720p/30fps/faststart, HDR and rotated iPhone compatibility, poster, public HEAD/ranges/304, permissions, failed and superseded conversion safety, pending replacement/removal cleanup, and preserved book/voting behavior.');
}finally{
  resumeWorker();
  for(const id of ids){try{remember(id);}catch{}}
  if(books.length)sql(`delete from books where id in (${books.map(id=>`'${id}'`).join(',')});`);
  if(ids.length)sql(`delete from users where id in (${ids.map(id=>`'${id}'`).join(',')});`);
  // Active workers use a conditional publication and clean their abandoned
  // output after these fixture users disappear. Never remove another user's media.
  for(const file of ownedFiles)assert.match(file,/^[a-f0-9-]{36}(?:\.processing)?\.(mp4|webm|mov|avi|jpg|png|pdf)$/);
  if(ownedFiles.size)docker('exec','-T','api','node','-e','const fs=require("fs");for(const file of JSON.parse(process.argv[1]))fs.rmSync("/data/uploads/"+file,{force:true});',JSON.stringify([...ownedFiles]));
  for(const file of temporarySources)assert.match(file,/^\/tmp\/folio-video-qa-[a-f0-9-]+-\d+\.(mp4|webm|mov|avi)$/);
  if(temporarySources.length)docker('exec','-T','api','node','-e','const fs=require("fs");for(const file of JSON.parse(process.argv[1]))fs.rmSync(file,{force:true});',JSON.stringify(temporarySources));
}
