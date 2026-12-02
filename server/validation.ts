import { z } from 'zod';
export const genres = ['Narrativa','Poesía','Ensayo','Fantasía','Ciencia ficción','Misterio'] as const;
export const emailInput=z.string().trim().toLowerCase().max(200).pipe(z.email({error:'Introduce un correo electrónico válido.'}));
export const registration = z.object({name:z.string().trim().min(2,'Escribe tu nombre (al menos 2 caracteres).').max(80),email:emailInput,password:z.string().min(8,'Usa una contraseña de al menos 8 caracteres.').max(72).refine(p=>Buffer.byteLength(p,'utf8')<=72,'La contraseña es demasiado larga. Usa hasta 72 bytes.'),role:z.literal('author',{error:'El registro público solo permite crear cuentas de autor.'}).optional()});
export const bookInput = z.object({title:z.string().trim().min(2).max(150),summary:z.string().trim().min(30).max(4000),genre:z.enum(genres)});
