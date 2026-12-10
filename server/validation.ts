import { z } from 'zod';
export const emailInput=z.string().trim().toLowerCase().max(200).pipe(z.email({error:'Introduce un correo electrónico válido.'}));
export const registration = z.object({name:z.string().trim().min(2,'Escribe tu nombre (al menos 2 caracteres).').max(80),email:emailInput,password:z.string().min(8,'Usa una contraseña de al menos 8 caracteres.').max(72).refine(p=>Buffer.byteLength(p,'utf8')<=72,'La contraseña es demasiado larga. Usa hasta 72 bytes.'),role:z.literal('author',{error:'El registro público solo permite crear cuentas de autor.'}).optional()});
export const bookInput = z.object({title:z.string().trim().min(2).max(150),summary:z.string().trim().min(30).max(4000)});
export const votingControlInput=z.object({enabled:z.boolean()}).strict();

export const ownProfileInput=z.object({name:z.string().trim().min(2,'El nombre debe tener al menos 2 caracteres.').max(80),bio:z.string().trim().max(1500).default(''),remove_video:z.enum(['true','false']).optional()}).strict();
export const authorProfileInput=z.object({name:z.string().trim().min(2,'El nombre debe tener al menos 2 caracteres.').max(80),email:emailInput,bio:z.string().trim().max(1500).default(''),remove_avatar:z.enum(['true','false']).optional(),remove_banner:z.enum(['true','false']).optional(),remove_video:z.enum(['true','false']).optional()}).strict();
