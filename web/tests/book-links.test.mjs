import test from 'node:test';
import assert from 'node:assert/strict';
import {readBookLink,updateBookLink} from '../src/bookLinks.ts';

const id='ba82f63e-5e8b-4ed2-aa12-787efcf8573e';
test('existing WhatsApp book links open directly in the reader',()=>{
  assert.deepEqual(readBookLink(`https://example.test/?libro=${id}`),{id,view:'reader'});
  assert.equal(readBookLink('https://example.test/?utm_source=whatsapp'),null);
  assert.equal(readBookLink('https://example.test/?libro='),null);
});
test('explicit synopsis links and subsequent reader links retain the right destination',()=>{
  const synopsis=updateBookLink('https://example.test/?utm_source=whatsapp',id,'synopsis');
  assert.deepEqual(readBookLink(synopsis.href),{id,view:'synopsis'});
  const reader=updateBookLink(synopsis.href,id);
  assert.deepEqual(readBookLink(reader.href),{id,view:'reader'});
  assert.equal(reader.searchParams.get('vista'),null);
  assert.equal(reader.searchParams.get('utm_source'),'whatsapp');
});
test('closing a book clears its destination without removing unrelated URL parameters',()=>{
  const closed=updateBookLink(`https://example.test/?libro=${id}&vista=sinopsis&utm_source=whatsapp`,null);
  assert.equal(closed.searchParams.get('libro'),null);
  assert.equal(closed.searchParams.get('vista'),null);
  assert.equal(closed.searchParams.get('utm_source'),'whatsapp');
});
