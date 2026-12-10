import fs from 'node:fs';
import path from 'node:path';
import {randomUUID} from 'node:crypto';
import {Transform,pipeline} from 'node:stream';
import type multer from 'multer';

export class UploadInputError extends Error {}
export const MAX_UPLOAD_BYTES=25*1024*1024;
export const MAX_VIDEO_BYTES=100*1024*1024;
export function createUploadStorage(destination:string):multer.StorageEngine{
  return {
    _handleFile(_req,file,callback){
      const suffix:Record<string,string>={'application/pdf':'.pdf','image/jpeg':'.jpg','image/png':'.png','image/webp':'.webp','video/mp4':'.mp4','video/webm':'.webm','video/quicktime':'.mov','video/x-msvideo':'.avi'};
      const filename=randomUUID()+(suffix[file.mimetype]||'.bin'),target=path.join(destination,filename),limit=file.fieldname==='video'?MAX_VIDEO_BYTES:MAX_UPLOAD_BYTES;
      let size=0;
      const limiter=new Transform({transform(chunk,_encoding,next){size+=chunk.length;if(size>limit)return next(new UploadInputError(file.fieldname==='video'?'El video debe pesar como máximo 100 MB.':'El tamaño máximo por imagen o PDF es 25 MB.'));next(null,chunk);}});
      pipeline(file.stream,limiter,fs.createWriteStream(target),error=>{
        if(error){try{fs.rmSync(target,{force:true});}catch{}callback(error);}
        else callback(null,{destination,filename,path:target,size});
      });
    },
    _removeFile(_req,file,callback){fs.unlink(file.path,error=>callback(error?.code==='ENOENT'?null:error));}
  };
}

// Some mobile file pickers supply no MIME type or the generic binary type.
// Only known extensions can supply that missing hint; file bytes are checked afterwards.
export function uploadMime(file:{mimetype:string;originalname:string;fieldname:string}){
  const aliases:Record<string,string>={'image/jpg':'image/jpeg','application/x-pdf':'application/pdf','video/avi':'video/x-msvideo','video/msvideo':'video/x-msvideo','application/x-troff-msvideo':'video/x-msvideo','video/x-quicktime':'video/quicktime'};
  const extensions:Record<string,string>={'.pdf':'application/pdf','.png':'image/png','.jpg':'image/jpeg','.jpeg':'image/jpeg','.webp':'image/webp','.mp4':'video/mp4','.webm':'video/webm','.mov':'video/quicktime','.avi':'video/x-msvideo'};
  let mime=file.mimetype.trim().toLowerCase();mime=aliases[mime]||mime;
  if(!mime||mime==='application/octet-stream'||mime==='binary/octet-stream')mime=extensions[path.extname(file.originalname).toLowerCase()]||'';
  const allowed=file.fieldname==='pdf'?mime==='application/pdf':file.fieldname==='video'?['video/mp4','video/webm','video/quicktime','video/x-msvideo'].includes(mime):['image/jpeg','image/png','image/webp'].includes(mime);
  if(!allowed)throw new UploadInputError(file.fieldname==='pdf'?'El libro debe ser un archivo PDF.':file.fieldname==='video'?'Usa un video MP4, MOV, AVI o WebM.':'Usa imágenes JPG, PNG o WebP. Convierte otros formatos antes de subirlos.');
  return mime;
}

export function validUploadContents(file:{path:string;mimetype:string}){
  const fd=fs.openSync(file.path,'r');
  try{
    const size=fs.fstatSync(fd).size;
    if(!size)throw new UploadInputError('El archivo está vacío. Selecciona un archivo con contenido.');
    const header=Buffer.alloc(Math.min(size,32));fs.readSync(fd,header,0,header.length,0);
    if(file.mimetype==='application/pdf'){
      const tail=Buffer.alloc(Math.min(size,65536));fs.readSync(fd,tail,0,tail.length,size-tail.length);
      return size>=32&&/^%PDF-[12]\.\d/.test(header.toString('latin1'))&&tail.includes(Buffer.from('%%EOF'));
    }
    if(file.mimetype==='image/png')return size>=45&&header.subarray(0,8).equals(Buffer.from([137,80,78,71,13,10,26,10]))&&header.readUInt32BE(8)===13&&header.subarray(12,16).toString()==='IHDR'&&header.readUInt32BE(16)>0&&header.readUInt32BE(20)>0;
    if(file.mimetype==='image/jpeg')return size>=4&&header[0]===255&&header[1]===216&&header[2]===255;
    if(file.mimetype==='image/webp')return size>=20&&header.subarray(0,4).toString()==='RIFF'&&header.subarray(8,12).toString()==='WEBP'&&['VP8 ','VP8L','VP8X'].includes(header.subarray(12,16).toString())&&header.readUInt32LE(4)+8<=size;
    if(file.mimetype==='video/mp4'||file.mimetype==='video/quicktime'){
      // Validate top-level ISO BMFF boxes, including a recognized MP4 brand,
      // movie metadata and actual media payload. QuickTime/HEIF are not MP4.
      const brands=new Set(['isom','iso2','iso3','iso4','iso5','iso6','iso8','iso9','mp41','mp42','avc1','M4V ','MSNV','dash']);
      const quicktime=file.mimetype==='video/quicktime';
      let offset=0,mp4=false,mov=false,hasBrand=false,metadata=false,media=false,boxes=0;
      while(offset<size&&boxes++<10000){
        const box=Buffer.alloc(16);if(fs.readSync(fd,box,0,Math.min(16,size-offset),offset)<8)return false;
        let length=box.readUInt32BE(0),prefix=8;const type=box.subarray(4,8).toString('latin1');
        if(length===1){if(size-offset<16)return false;const extended=box.readBigUInt64BE(8);if(extended>BigInt(Number.MAX_SAFE_INTEGER))return false;length=Number(extended);prefix=16;}
        else if(length===0)length=size-offset;
        if(length<prefix||offset+length>size)return false;
        if(type==='ftyp'){
          hasBrand=true;
          if(length<prefix+8||length>4096)return false;
          const payload=Buffer.alloc(length-prefix);fs.readSync(fd,payload,0,payload.length,offset+prefix);
          const available=[payload.subarray(0,4).toString('latin1')];for(let index=8;index+4<=payload.length;index+=4)available.push(payload.subarray(index,index+4).toString('latin1'));
          mp4=available.some(brand=>brands.has(brand));
          mov=available.includes('qt  ');
        }
        if(type==='moov')metadata=length>prefix;
        if(type==='mdat')media=length>prefix;
        offset+=length;
      }
      return offset===size&&(quicktime?(mov||mp4||!hasBrand):mp4)&&metadata&&media;
    }
    if(file.mimetype==='video/x-msvideo'){
      // AVI is a RIFF form with header and media lists. FFprobe performs the
      // full codec/stream validation before any converted file is published.
      if(size<32||header.subarray(0,4).toString()!=='RIFF'||header.subarray(8,12).toString()!=='AVI ')return false;
      const declared=header.readUInt32LE(4)+8;if(declared>size||declared<24)return false;
      let offset=12,hasHeader=false,hasMedia=false,chunks=0;
      while(offset+8<=declared&&chunks++<10000){const chunk=Buffer.alloc(12);if(fs.readSync(fd,chunk,0,Math.min(12,declared-offset),offset)<8)return false;const length=chunk.readUInt32LE(4),end=offset+8+length;if(end>declared)return false;if(chunk.subarray(0,4).toString()==='LIST'&&length>=4){const form=chunk.subarray(8,12).toString();if(form==='hdrl')hasHeader=true;if(form==='movi')hasMedia=length>4;}offset=end+(length%2);}
      return hasHeader&&hasMedia&&offset===declared;
    }
    if(file.mimetype==='video/webm'){
      // EBML document type must explicitly identify WebM, with a Segment.
      const initial=Buffer.alloc(Math.min(size,65536));fs.readSync(fd,initial,0,initial.length,0);
      return size>=32&&initial.subarray(0,4).equals(Buffer.from([0x1a,0x45,0xdf,0xa3]))&&initial.includes(Buffer.from([0x42,0x82,0x84,0x77,0x65,0x62,0x6d]))&&initial.includes(Buffer.from([0x18,0x53,0x80,0x67]));
    }
    return false;
  }finally{fs.closeSync(fd);}
}
