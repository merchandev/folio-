import fs from 'node:fs';
import path from 'node:path';
import {randomUUID} from 'node:crypto';
import pg from 'pg';
import {optimizeVideo,VideoProcessingError} from './videoProcessor.js';

const uploads=path.resolve(process.env.UPLOAD_DIR||'uploads'),heartbeat='/tmp/folio-video-worker-heartbeat';
const uuid='[a-f0-9]{8}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{12}';
const safeVideo=new RegExp('^'+uuid+'\\.(mp4|webm|mov|avi)$','i');
const stagedVideo=new RegExp('^'+uuid+'\\.processing\\.(mp4|jpg)$','i');
let stopping=false,active:AbortController|undefined,connected=false;
for(const signal of ['SIGTERM','SIGINT'] as const)process.on(signal,()=>{stopping=true;active?.abort();});
const sleep=(ms:number)=>new Promise(resolve=>setTimeout(resolve,ms));
const beat=()=>{if(connected)fs.writeFileSync(heartbeat,String(Date.now()));};
const heartbeatTimer=setInterval(beat,10000);

async function discardUnreferenced(client:pg.Client,filename:string){
  if(!safeVideo.test(filename))return;
  const used=await client.query('select 1 from users where video=$1 or video_pending=$1 limit 1',[filename]);
  if(used.rowCount)return;
  await fs.promises.rm(path.join(uploads,filename),{force:true});
  if(filename.toLowerCase().endsWith('.mp4'))await fs.promises.rm(path.join(uploads,filename.replace(/\.mp4$/i,'.jpg')),{force:true});
}

async function clearInterruptedOutputs(){
  // The advisory lock proves no other worker owns a live conversion. Only
  // worker-created staging names are eligible, never published/input files.
  for(const file of await fs.promises.readdir(uploads,{withFileTypes:true}))if(file.isFile()&&stagedVideo.test(file.name))await fs.promises.rm(path.join(uploads,file.name),{force:true});
}

async function work(client:pg.Client){
  const found=await client.query("update users set video_status='processing',video_error=null,video_progress=0 where id=(select id from users where video_pending is not null and video_status='queued' order by video_requested_at nulls first,id limit 1) and video_status='queued' returning id,video_pending");
  const job=found.rows[0] as {id:string;video_pending:string}|undefined;if(!job)return false;
  const source=job.video_pending,output=randomUUID()+'.mp4';
  active=new AbortController();
  let progressWrites=Promise.resolve(),lastProgressAt=0;const started=Date.now();
  console.log('Video iniciado:',job.id);
  try{
    if(!safeVideo.test(source))throw new VideoProcessingError('No se pudo localizar el archivo de video.');
    await optimizeVideo(path.join(uploads,source),path.join(uploads,output),{signal:active.signal,onProgress:percent=>{if(Date.now()-lastProgressAt<2000)return;lastProgressAt=Date.now();progressWrites=progressWrites.then(async()=>{await client.query("update users set video_progress=$1 where id=$2 and video_pending=$3 and video_status='processing'",[percent,job.id,source]);}).catch(error=>console.error('No se pudo actualizar el progreso:',(error as Error).message));}});
    await progressWrites;
    if(stopping)throw new VideoProcessingError('La preparación del video se interrumpió.');
    const updated=await client.query("with previous as (select id,video from users where id=$2 and video_pending=$3 and video_status='processing' for update) update users u set video=$1,video_pending=null,video_status='ready',video_error=null,video_optimized=true,video_progress=100 from previous p where u.id=p.id and u.video_pending=$3 and u.video_status='processing' returning u.id,p.video as previous_video",[output,job.id,source]);
    if(!updated.rowCount)await discardUnreferenced(client,output);
    else if(updated.rows[0].previous_video)await discardUnreferenced(client,updated.rows[0].previous_video);
    await discardUnreferenced(client,source);
    console.log('Video terminado:',job.id,'segundos:',Math.round((Date.now()-started)/1000));
  }catch(error){
    await discardUnreferenced(client,output).catch(()=>{});
    if(!stopping){
      const message=error instanceof VideoProcessingError?error.message:'No pudimos preparar el video. Intenta cargarlo de nuevo.';
      await client.query("update users set video_pending=null,video_requested_at=null,video_status='failed',video_progress=0,video_error=$1 where id=$2 and video_pending=$3 and video_status='processing'",[message,job.id,source]);
      console.error('Preparación de video fallida para el perfil:',job.id,(error as Error).message);
      // A previous public video or newer pending upload must never be removed.
      await discardUnreferenced(client,source);
    }
  }finally{active=undefined;}
  return true;
}

async function main(){
  fs.mkdirSync(uploads,{recursive:true});
  while(!stopping){
    const client=new pg.Client({connectionString:process.env.DATABASE_URL});
    client.on('error',()=>{connected=false;active?.abort();});
    try{
      await client.connect();
      const lock=await client.query('select pg_try_advisory_lock(172033,1) as acquired');
      if(!lock.rows[0].acquired){await client.end();await sleep(3000);continue;}
      // This session owns the only processing lock. Jobs interrupted by a prior
      // container are safe to retry; their previous public video stayed intact.
      await client.query("update users set video_status='queued',video_progress=0 where video_status='processing' and video_pending is not null");
      await clearInterruptedOutputs();
      connected=true;beat();
      while(!stopping&&connected){if(!await work(client))await sleep(2000);beat();}
    }catch(error){connected=false;console.error('El procesador de video reintentará la conexión:',(error as Error).message);if(!stopping)await sleep(3000);}
    finally{connected=false;await client.end().catch(()=>{});}
  }
  clearInterval(heartbeatTimer);
}
void main().catch(error=>{console.error(error);clearInterval(heartbeatTimer);process.exitCode=1;});
