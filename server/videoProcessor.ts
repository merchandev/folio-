import fs from 'node:fs/promises';
import path from 'node:path';
import {spawn} from 'node:child_process';

export class VideoProcessingError extends Error {}
export const VIDEO_TIMEOUT_MS=10*60*1000;
type ProbeStream={index:number;codec_type:string;codec_name?:string;width?:number;height?:number;pix_fmt?:string;duration?:string;avg_frame_rate?:string;sample_aspect_ratio?:string;color_transfer?:string;color_primaries?:string;color_space?:string;disposition?:{attached_pic?:number};tags?:{rotate?:string};side_data_list?:{rotation?:number}[]};
type Probe={streams?:ProbeStream[];format?:{duration?:string;format_name?:string}};
export type VideoInfo={videoIndex:number;audioIndex?:number;width:number;height:number;outputWidth:number;outputHeight:number;fps:number;duration:number;hdr:boolean;transfer:string;codec:string};

async function command(binary:string,args:string[],timeout:number,signal?:AbortSignal,onOutput?:(chunk:string)=>void):Promise<string>{
  if(signal?.aborted)throw new VideoProcessingError('La preparación del video se interrumpió.');
  return new Promise((resolve,reject)=>{
    const child=spawn(binary,args,{stdio:['ignore','pipe','pipe'],windowsHide:true,shell:false});
    let stdout='',stderr='',settled=false;
    const end=(error?:Error)=>{if(settled)return;settled=true;clearTimeout(timer);signal?.removeEventListener('abort',abort);if(error)reject(error);else resolve(stdout);};
    const abort=()=>{child.kill('SIGKILL');end(new VideoProcessingError('La preparación del video se interrumpió.'));};
    const timer=setTimeout(()=>{child.kill('SIGKILL');end(new VideoProcessingError('El video requiere demasiado tiempo de preparación. Intenta con un archivo más corto o de menor resolución.'));},timeout);
    signal?.addEventListener('abort',abort,{once:true});
    child.stdout.on('data',data=>{if(onOutput){onOutput(String(data));return;}stdout+=String(data);if(stdout.length>1024*1024){child.kill('SIGKILL');end(new VideoProcessingError('No se pudo interpretar el video.'));}});
    child.stderr.on('data',data=>{stderr=(stderr+String(data)).slice(-65536);});
    child.on('error',error=>{console.error('No se pudo ejecutar el procesador de video:',error.message);end(new VideoProcessingError('No se pudo iniciar la preparación del video. Inténtalo más tarde.'));});
    child.on('close',code=>{if(code!==0){console.error('Procesamiento de video rechazado:',stderr.slice(-4000));end(new VideoProcessingError('No se pudo preparar este video. Comprueba que se abre correctamente o vuelve a exportarlo en MP4.'));}else end();});
  });
}

const ratio=(value?:string)=>{const [numerator,denominator]=String(value||'').split(/[/:]/).map(Number);return Number.isFinite(numerator)&&Number.isFinite(denominator)&&denominator>0?numerator/denominator:0;};
export function videoInfo(probe:Probe,allowUnknownDuration=false):VideoInfo{
  const video=probe.streams?.find(stream=>stream.codec_type==='video'&&!stream.disposition?.attached_pic);
  if(!video||!video.width||!video.height||video.width<2||video.height<2||video.width*video.height>4096*4096||video.width>8192||video.height>8192)throw new VideoProcessingError('El video no contiene una imagen válida o su resolución es demasiado grande.');
  const streamDuration=Number(video.duration),measuredDuration=Number.isFinite(streamDuration)&&streamDuration>0?streamDuration:Number(probe.format?.duration);
  // MediaRecorder WebM files may omit duration until they have been remuxed.
  // Their input is bounded by the process timeout; the finished MP4 must still
  // have a real duration within the published limit.
  const duration=Number.isFinite(measuredDuration)&&measuredDuration>0?measuredDuration:0;
  if((!duration&&!allowUnknownDuration)||duration>3600)throw new VideoProcessingError('El video debe tener una duración válida de hasta 60 minutos.');
  const rotation=Number(video.side_data_list?.find(side=>Number.isFinite(side.rotation))?.rotation??video.tags?.rotate??0),swap=Math.abs(Math.round(rotation/90))%2===1;
  const sar=ratio(video.sample_aspect_ratio)||1,displayWidth=video.width*sar,displayHeight=video.height;
  const width=swap?displayHeight:displayWidth,height=swap?displayWidth:displayHeight,portrait=height>width;
  const scale=Math.min(1,(portrait?720:1280)/width,(portrait?1280:720)/height);
  const outputWidth=Math.max(2,Math.floor(width*scale/2)*2),outputHeight=Math.max(2,Math.floor(height*scale/2)*2);
  const measured=ratio(video.avg_frame_rate),fps=measured>0?Math.min(30,measured):30;
  const transfer=video.color_transfer||'';
  return {videoIndex:video.index,audioIndex:probe.streams?.find(stream=>stream.codec_type==='audio')?.index,width:video.width,height:video.height,outputWidth,outputHeight,fps,duration,hdr:['smpte2084','arib-std-b67'].includes(transfer),transfer,codec:video.codec_name||''};
}

export async function probeVideo(file:string,signal?:AbortSignal):Promise<Probe>{
  const result=await command(process.env.FFPROBE_PATH||'ffprobe',['-v','error','-max_alloc','134217728','-threads','1','-protocol_whitelist','file,pipe','-probesize','10000000','-analyzeduration','10000000','-show_streams','-show_format','-of','json',file],30000,signal);
  try{return JSON.parse(result);}catch{throw new VideoProcessingError('No se pudo interpretar el video.');}
}

export function videoArguments(source:string,target:string,info:VideoInfo){
  const filters=[`scale=${info.outputWidth}:${info.outputHeight}:flags=lanczos${info.hdr?'':':out_color_matrix=bt709:out_range=tv'}`,'setsar=1'];
  if(info.hdr)filters.push('zscale=t=linear:npl=100','format=gbrpf32le','zscale=p=bt709','tonemap=tonemap=hable:desat=0','zscale=t=bt709:m=bt709:r=limited');
  filters.push('format=yuv420p',`fps=${info.fps}`);
  return ['-hide_banner','-loglevel','error','-progress','pipe:1','-nostats','-nostdin','-y','-max_alloc','134217728','-threads','1','-filter_threads','1','-protocol_whitelist','file,pipe','-probesize','10000000','-analyzeduration','10000000','-i',source,'-map',`0:${info.videoIndex}`,...(info.audioIndex===undefined?['-an']:['-map',`0:${info.audioIndex}`,'-c:a','aac','-b:a','96k','-ac','2','-ar','48000']),'-sn','-dn','-vf',filters.join(','),'-c:v','libx264','-preset','veryfast','-profile:v','main','-level:v','3.1','-crf','24','-maxrate','900k','-bufsize','1800k','-pix_fmt','yuv420p','-threads','1','-map_metadata','-1','-map_chapters','-1','-metadata:s:v:0','rotate=0','-color_primaries','bt709','-color_trc','bt709','-colorspace','bt709','-max_muxing_queue_size','1024','-movflags','+faststart','-f','mp4',target];
}

export async function optimizeVideo(sourcePath:string,outputPath:string,options:{signal?:AbortSignal;onProgress?:(percent:number)=>void}={}){
  const source=path.resolve(sourcePath),output=path.resolve(outputPath);
  if(source===output||path.extname(output).toLowerCase()!=='.mp4')throw new VideoProcessingError('Destino de video no válido.');
  try{await fs.access(output);throw new VideoProcessingError('El destino del video ya existe.');}catch(error){if((error as NodeJS.ErrnoException).code!=='ENOENT')throw error;}
  const staged=output.replace(/\.mp4$/i,'.processing.mp4'),poster=output.replace(/\.mp4$/i,'.jpg'),stagedPoster=output.replace(/\.mp4$/i,'.processing.jpg');
  const input=videoInfo(await probeVideo(source,options.signal),true);
  try{
    let progressBuffer='';
    await command(process.env.FFMPEG_PATH||'ffmpeg',videoArguments(source,staged,input),VIDEO_TIMEOUT_MS,options.signal,chunk=>{progressBuffer+=chunk;const lines=progressBuffer.split('\n');progressBuffer=lines.pop()||'';for(const line of lines){if(line.startsWith('out_time_us=')&&input.duration>0){const seconds=Number(line.slice(12))/1000000;if(Number.isFinite(seconds))options.onProgress?.(Math.max(0,Math.min(99,Math.floor(seconds/input.duration*100))));}}});
    const result=await probeVideo(staged,options.signal),verified=videoInfo(result),video=result.streams!.find(stream=>stream.codec_type==='video'&&!stream.disposition?.attached_pic)!;
    if(video.codec_name!=='h264'||video.pix_fmt!=='yuv420p'||verified.width!==input.outputWidth||verified.height!==input.outputHeight||verified.fps>30.01||(input.audioIndex!==undefined&&!result.streams?.some(stream=>stream.codec_type==='audio'&&stream.codec_name==='aac')))throw new VideoProcessingError('No se pudo generar una versión compatible de este video.');
    await command(process.env.FFMPEG_PATH||'ffmpeg',['-hide_banner','-loglevel','error','-nostdin','-y','-threads','1','-filter_threads','1','-protocol_whitelist','file,pipe','-ss',String(Math.min(1,verified.duration/2)),'-i',staged,'-map','0:v:0','-frames:v','1','-vf',"scale=w='min(960,iw)':h=-2",'-q:v','3','-update','1',stagedPoster],30000,options.signal);
    await fs.rename(staged,output);await fs.rename(stagedPoster,poster);
    return {outputPath:output,posterPath:poster,info:verified};
  }catch(error){await Promise.all([staged,stagedPoster,output,poster].map(file=>fs.rm(file,{force:true}).catch(()=>{})));throw error;}
}
