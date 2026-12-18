'use strict';
const {spawnSync}=require('node:child_process');
const PRODUCTION='https://api.congdongngonngu.vn/api/v1';
const TEST='https://congdongngonngu.vn/api/v1';
function profile(name='production'){
 if(!['production','phase30-test'].includes(name))throw Error('Unknown deployment profile');
 const enabled=name==='phase30-test'?'true':'false';
 return {VITE_API_BASE_URL:enabled==='true'?TEST:PRODUCTION,VITE_ATTACHMENTS_ENABLED:enabled,VITE_ATTACHMENTS_IMAGE:enabled,VITE_ATTACHMENTS_VIDEO:enabled,VITE_ATTACHMENTS_TEXT:enabled};
}
async function preflight(name){
 profile(name);
 if(name!=='phase30-test')return;
 const r=await fetch(TEST+'/health',{redirect:'error',cache:'no-store',signal:AbortSignal.timeout(10000)});
 const b=await r.json();
 if(r.status!==200||b.success!==true||b.data?.service!=='congdongngonngu-backend'||b.data?.environment!=='test')throw Error('Isolated TEST HTTPS route unavailable');
}
module.exports={profile,preflight};
if(require.main===module)(async()=>{
 const [mode,name,...extra]=process.argv.slice(2);if(extra.length)throw Error('Unexpected arguments');
 if(mode==='check')return preflight(name);
 if(mode!=='build')throw Error('Unknown build action');
 const values=profile(name);await preflight(name);
 const result=spawnSync('npm',['run','build'],{stdio:'inherit',env:{...process.env,...values},shell:false});
 if(result.error)throw result.error;process.exitCode=result.status??1;
})().catch(e=>{console.error(e.message);process.exitCode=1;});
