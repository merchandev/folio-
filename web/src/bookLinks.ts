export type BookView='reader'|'synopsis';

// Previously shared WhatsApp URLs keep working and now open the reader.
export function readBookLink(value:string):{id:string;view:BookView}|null{
  const url=new URL(value),id=url.searchParams.get('libro')?.trim();
  return id?{id,view:url.searchParams.get('vista')==='sinopsis'?'synopsis':'reader'}:null;
}

export function updateBookLink(value:string,id:string|null,view:BookView='reader'){
  const url=new URL(value);
  if(id){url.searchParams.set('libro',id);if(view==='synopsis')url.searchParams.set('vista','sinopsis');else url.searchParams.delete('vista');}
  else{url.searchParams.delete('libro');url.searchParams.delete('vista');}
  return url;
}
