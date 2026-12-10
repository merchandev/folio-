export const MAX_UPLOAD_BYTES=25*1024*1024;
export const MAX_VIDEO_BYTES=200*1024*1024;
export const VIDEO_UPLOAD_HELP=`MP4, MOV, AVI o WebM · Hasta ${MAX_VIDEO_BYTES/1024/1024} MB`;
export const IMAGE_ACCEPT='.jpg,.jpeg,.png,.webp,image/jpeg,image/png,image/webp';
export const PDF_ACCEPT='.pdf,application/pdf';
export const VIDEO_ACCEPT='.mp4,.webm,.mov,.avi,video/mp4,video/webm,video/quicktime,video/x-msvideo,video/avi,video/msvideo';
export type UploadKind='image'|'pdf'|'video';
const imageTypes=new Set(['image/jpeg','image/jpg','image/png','image/webp']);
const genericTypes=new Set(['','application/octet-stream','binary/octet-stream']);
const videoTypes=new Set(['video/mp4','video/webm','video/quicktime','video/x-quicktime','video/x-msvideo','video/avi','video/msvideo','application/x-troff-msvideo']);

export function validateUpload(file:Pick<File,'name'|'size'|'type'>,kind:UploadKind):string{
  if(file.size===0)return 'El archivo está vacío. Selecciona otro archivo.';
  const limit=kind==='video'?MAX_VIDEO_BYTES:MAX_UPLOAD_BYTES;
  if(file.size>limit)return `«${file.name}» supera el límite de ${limit/1024/1024} MB. Selecciona un archivo más pequeño.`;
  const mime=file.type.trim().toLowerCase(),extension=file.name.split('.').pop()?.toLowerCase();
  const supported=kind==='video'?(videoTypes.has(mime)||genericTypes.has(mime)&&['mp4','webm','mov','avi'].includes(extension||'')):kind==='pdf'?(mime==='application/pdf'||mime==='application/x-pdf'||genericTypes.has(mime)&&extension==='pdf'):(imageTypes.has(mime)||genericTypes.has(mime)&&['jpg','jpeg','png','webp'].includes(extension||''));
  return supported?'':kind==='video'?'Usa un video MP4, MOV, AVI o WebM.':kind==='pdf'?'El libro debe ser un archivo PDF.':'Usa una imagen JPG, PNG o WebP.';
}

export function prepareUploads(form:FormData,required:string[]=[]):FormData{
  for(const name of ['cover','pdf','avatar','banner','video']){
    const file=form.get(name);
    if(!(file instanceof File)||!file.name){form.delete(name);if(required.includes(name))throw new Error(name==='pdf'?'Selecciona el libro en PDF.':'Selecciona la portada del libro.');continue;}
    const error=validateUpload(file,name==='video'?'video':name==='pdf'?'pdf':'image');
    if(error)throw new Error(error);
  }
  return form;
}
