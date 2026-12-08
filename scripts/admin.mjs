// Run locally; connects through Docker without publishing database credentials.
import { execFileSync } from 'node:child_process';
import { randomBytes } from 'node:crypto';
import fs from 'node:fs';
const email=process.argv[2];
if(!email||!/^\S+@\S+\.\S+$/.test(email)){console.error('Uso: node scripts/admin.mjs correo@ejemplo.com [--create]');process.exit(1);}
const create=process.argv.includes('--create');
const password=create?randomBytes(24).toString('base64url'):undefined;
const program=`const pg=require('pg');const bcrypt=require('bcryptjs');let data='';process.stdin.on('data',c=>data+=c);process.stdin.on('end',async()=>{const input=JSON.parse(data);const db=new pg.Pool({connectionString:process.env.DATABASE_URL});try{let result=await db.query("update users set role='admin' where email=lower($1) returning id",[input.email]);if(!result.rowCount&&input.password){result=await db.query("insert into users(name,email,password_hash,role) values('Administración Feria del Libro',lower($1),$2,'admin') returning id",[input.email,await bcrypt.hash(input.password,12)]);console.log('created');}else if(result.rowCount)console.log('promoted');else{console.error('Registra primero la cuenta o utiliza --create.');process.exitCode=1;}}finally{await db.end();}});`;
const result=execFileSync('docker',['compose','exec','-T','api','node','-e',program],{input:JSON.stringify({email,password}),encoding:'utf8'}).trim();
if(result==='created'){fs.mkdirSync('.local',{recursive:true});fs.writeFileSync('.local/admin-access.txt',`Feria del Libro — acceso administrativo local\nURL: http://localhost:8080\nCorreo: ${email}\nContraseña: ${password}\n\nEntra con esta cuenta y abre Administración desde el encabezado.\nNo compartas este archivo ni lo subas a un repositorio.\n`);console.log('Cuenta creada. Credenciales guardadas en .local/admin-access.txt');}else console.log('Cuenta existente habilitada como administradora. Conserva su contraseña.');
