export type DashboardMode='admin'|'author';
export type DashboardTab='overview'|'books'|'users'|'profile';
const adminPaths:Record<string,DashboardTab>={'/administracion':'overview','/administracion/libros':'books','/administracion/autores':'users'};
const authorPaths:Record<string,DashboardTab>={'/panel':'overview','/panel/publicaciones':'books','/panel/perfil':'profile'};
export function readDashboardRoute(value:string,role?:string):{mode:DashboardMode;tab:DashboardTab}|null{
 const path=new URL(value,'https://feriadellibro.local').pathname.replace(/\/+$/,'')||'/';
 if(path in adminPaths)return role&&role!=='admin'?{mode:'author',tab:'overview'}:{mode:'admin',tab:adminPaths[path]};
 if(path in authorPaths)return {mode:'author',tab:authorPaths[path]};
 return null;
}
export function dashboardHref(mode:string,tab:string='overview'){
 return mode==='admin'?tab==='books'?'/administracion/libros':tab==='users'?'/administracion/autores':'/administracion':tab==='books'?'/panel/publicaciones':tab==='profile'?'/panel/perfil':'/panel';
}
export function readPage(value:string){
 const url=new URL(value,'https://feriadellibro.local');
 if(readDashboardRoute(url.href))return 'dashboard';
 return ({'/catalogo':'explore','/autores':'authors','/ranking':'ranking','/sobre-nosotros':'about'} as Record<string,string>)[url.pathname.replace(/\/+$/,'')]||'explore';
}
export function pageHref(page:string,role?:string){return ({explore:'/',authors:'/autores',ranking:'/ranking',about:'/sobre-nosotros',dashboard:dashboardHref(role==='admin'?'admin':'author')} as Record<string,string>)[page]||'/';}
export function writePath(path:string,replace=false){if(location.pathname+location.search+location.hash===path)return;history[replace?'replaceState':'pushState'](null,'',path);}
export function isPlainClick(event:{button:number;metaKey:boolean;ctrlKey:boolean;shiftKey:boolean;altKey:boolean}){return event.button===0&&!event.metaKey&&!event.ctrlKey&&!event.shiftKey&&!event.altKey;}
