export const MAX_UPLOAD_BYTES=25*1024*1024;
export const IMAGE_ACCEPT='.jpg,.jpeg,.png,.webp,image/jpeg,image/png,image/webp';
export const PDF_ACCEPT='.pdf,application/pdf';
export type UploadKind='image'|'pdf';
const imageTypes=new Set(['image/jpeg','image/jpg','image/png','image/webp']);
const genericTypes=new Set(['','application/octet-stream','binary/octet-stream']);

export function validateUpload(file:Pick<File,'name'|'size'|'type'>,kind:UploadKind):string{
  if(file.size===0)return 'El archivo está vacío. Selecciona otro archivo.';
  if(file.size>MAX_UPLOAD_BYTES)return `«${file.name}» supera el límite de 25 MB. Selecciona un archivo más pequeño.`;
  const mime=file.type.toLowerCase(),extension=file.name.split('.').pop()?.toLowerCase();
  const supported=kind==='pdf'?(mime==='application/pdf'||mime==='application/x-pdf'||genericTypes.has(mime)&&extension==='pdf'):(imageTypes.has(mime)||genericTypes.has(mime)&&['jpg','jpeg','png','webp'].includes(extension||''));
  return supported?'':kind==='pdf'?'El libro debe ser un archivo PDF.':'Usa una imagen JPG, PNG o WebP.';
}

export function prepareUploads(form:FormData,required:string[]=[]):FormData{
  for(const name of ['cover','pdf','avatar','banner']){
    const file=form.get(name);
    if(!(file instanceof File)||!file.name){form.delete(name);if(required.includes(name))throw new Error(name==='pdf'?'Selecciona el libro en PDF.':'Selecciona la portada del libro.');continue;}
    const error=validateUpload(file,name==='pdf'?'pdf':'image');
    if(error)throw new Error(error);
  }
  return form;
}
