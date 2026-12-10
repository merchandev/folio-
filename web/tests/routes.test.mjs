import test from 'node:test';
import assert from 'node:assert/strict';
import {readDashboardRoute,dashboardHref,readPage,pageHref,isPlainClick} from '../src/routes.ts';
test('dashboard sections have distinct direct URLs that restore their mode and tab',()=>{
 for(const [mode,tab,path] of [['admin','overview','/administracion'],['admin','books','/administracion/libros'],['admin','users','/administracion/autores'],['author','overview','/panel'],['author','books','/panel/publicaciones'],['author','profile','/panel/perfil']]){
  assert.equal(dashboardHref(mode,tab),path);assert.deepEqual(readDashboardRoute(path,'admin'),{mode,tab});assert.equal(readPage(path),'dashboard');
 }
});
test('author sessions never resolve an administrator destination into an admin view',()=>{assert.deepEqual(readDashboardRoute('/administracion/autores','author'),{mode:'author',tab:'overview'});assert.equal(dashboardHref('author','users'),'/panel');});
test('route parsing tolerates queries and trailing slashes without confusing shared book links',()=>{assert.deepEqual(readDashboardRoute('https://example.test/administracion/libros/?utm_source=test#old','admin'),{mode:'admin',tab:'books'});assert.equal(readDashboardRoute('/?libro=id'),null);assert.equal(readPage('/?libro=id'),'explore');});
test('public navigation also has paths and modified clicks retain native new-tab behavior',()=>{for(const page of ['explore','authors','about','ranking'])assert.equal(readPage(pageHref(page)),page);assert.equal(pageHref('dashboard','admin'),'/administracion');assert.equal(pageHref('dashboard','author'),'/panel');const click={button:0,metaKey:false,ctrlKey:false,shiftKey:false,altKey:false};assert.equal(isPlainClick(click),true);assert.equal(isPlainClick({...click,ctrlKey:true}),false);assert.equal(isPlainClick({...click,button:1}),false);});
