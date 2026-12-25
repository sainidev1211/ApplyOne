import { PGlite } from '@electric-sql/pglite';
import { PGLiteSocketServer } from '@electric-sql/pglite-socket';
import {resolve} from 'node:path';
const clean=process.env.APPLYONE_CLEAN_RUNTIME==='true';
const data=resolve(process.cwd(),clean?'../.runtime-local/postgres':'../.local-dev/postgres');
const port=clean?55433:55432;
const db=await PGlite.create(data);
const server=new PGLiteSocketServer({db,port,host:'127.0.0.1',maxConnections:4});
await server.start();
console.log(`Persistent local PGlite PostgreSQL wire server on 127.0.0.1:${port}; local only.`);
let stopping=false;
async function stop(){if(stopping)return;stopping=true;await server.stop();await db.close();process.exit(0);}
process.on('SIGINT',stop);process.on('SIGTERM',stop);
