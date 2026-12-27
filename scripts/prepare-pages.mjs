import { cp, mkdir, rm, writeFile } from 'node:fs/promises';
import path from 'node:path';
const root=process.cwd();
const output=path.join(root,'.pages');
await rm(output,{recursive:true,force:true});
await mkdir(output,{recursive:true});
for (const name of ['images','branding','responsive','responsive-images.json','CNAME'])
  await cp(path.join(root,name),path.join(output,name),{recursive:true});
await writeFile(path.join(output,'index.html'),'<!doctype html><meta charset="utf-8"><title>Blog assets</title><p>ChrisTorng blog images</p>');
