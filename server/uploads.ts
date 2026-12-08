import fs from 'node:fs';
import path from 'node:path';

export class UploadInputError extends Error {}

// Some mobile file pickers supply no MIME type or the generic binary type.
// Only known extensions can supply that missing hint; file bytes are checked afterwards.
export function uploadMime(file:{mimetype:string;originalname:string;fieldname:string}){
  const aliases:Record<string,string>={'image/jpg':'image/jpeg','application/x-pdf':'application/pdf'};
  const extensions:Record<string,string>={'.pdf':'application/pdf','.png':'image/png','.jpg':'image/jpeg','.jpeg':'image/jpeg','.webp':'image/webp'};
  let mime=file.mimetype.trim().toLowerCase();mime=aliases[mime]||mime;
  if(!mime||mime==='application/octet-stream'||mime==='binary/octet-stream')mime=extensions[path.extname(file.originalname).toLowerCase()]||'';
  const allowed=file.fieldname==='pdf'?mime==='application/pdf':['image/jpeg','image/png','image/webp'].includes(mime);
  if(!allowed)throw new UploadInputError(file.fieldname==='pdf'?'El libro debe ser un archivo PDF.':'Usa imágenes JPG, PNG o WebP. Convierte otros formatos antes de subirlos.');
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
    return false;
  }finally{fs.closeSync(fd);}
}
