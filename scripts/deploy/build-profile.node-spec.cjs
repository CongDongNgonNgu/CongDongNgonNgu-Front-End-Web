const {test}=require('node:test'),assert=require('node:assert/strict');
const {profile,preflight}=require('./build-profile.cjs');
const {validArtifact}=require('./verify.cjs');
test('ordinary deployment disables all attachment formats even after TEST',()=>{
 const p=profile();assert.equal(p.VITE_API_BASE_URL,'https://api.congdongngonngu.vn/api/v1');
 for(const [k,v]of Object.entries(p))if(k!=='VITE_API_BASE_URL')assert.equal(v,'false');
 assert.throws(()=>profile('https://attacker.invalid'));assert.throws(()=>profile('phase30-test;exit'));
});
test('TEST artifact and production artifact cannot substitute for each other',()=>{
 const p=profile('phase30-test');assert.equal(p.VITE_API_BASE_URL,'https://congdongngonngu.vn/api/v1');
 assert.equal(p.VITE_ATTACHMENTS_VIDEO,'true');
 assert.equal(validArtifact('<html>',[p.VITE_API_BASE_URL],'phase30-test'),true);
 assert.equal(validArtifact('<html>',[p.VITE_API_BASE_URL]),false);
 assert.equal(validArtifact('<html>',[profile().VITE_API_BASE_URL],'phase30-test'),false);
});
test('activation requires real HTTPS route to identify a TEST API',async()=>{
 const original=global.fetch;
 try{
  for(const [status,environment]of [[200,'production'],[503,'test']]){
   global.fetch=async()=>({status,json:async()=>({success:true,data:{service:'congdongngonngu-backend',environment}})});
   await assert.rejects(()=>preflight('phase30-test'));
  }
  global.fetch=async(url,options)=>{assert.equal(url,'https://congdongngonngu.vn/api/v1/health');assert.equal(options.redirect,'error');return {status:200,json:async()=>({success:true,data:{service:'congdongngonngu-backend',environment:'test'}})};};
  await preflight('phase30-test');
 }finally{global.fetch=original;}
});
