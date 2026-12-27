// Reference from Monthly Budget, with owner-specific ID removed. Adapt the table names, data shape, folder path, ciphertext format and runtime configuration for another Site.
// The folder link, optional expected drive ID, sealing key and OAuth key are server-only runtime values.
// This worker ports the rclone-compatible OAuth refresh method. No shell or external VPS.
const rcloneClientId="b15665d9-eda6-4092-8539-0eec376afd59";
const tokenUrl="https://login.microsoftonline.com/common/oauth2/v2.0/token";
const graph="https://graph.microsoft.com/v1.0";
const folderPath="Documents/Backups/Monthly Budget";
// Optional known drive ID must be provided by the site owner when a short folder link cannot resolve.
const encoder=new TextEncoder(),decoder=new TextDecoder();
const format="monthly-budget-encrypted-v1";
const aad=encoder.encode("Monthly Budget backup v1");
const iterations=600000;
const b64=bytes=>{let out="";for(let i=0;i<bytes.length;i+=8192)out+=String.fromCharCode(...bytes.subarray(i,i+8192));return btoa(out)};
const unb64=s=>Uint8Array.from(atob(s),c=>c.charCodeAt(0));
function validBytes(s,n){try{return typeof s==="string"&&s.length===Math.ceil(n/3)*4&&unb64(s).length===n&&b64(unb64(s))===s}catch{return false}}
function configured(env){return validBytes(env.BACKUP_SEAL_KEY,32)&&!!env.RCLONE_ONEDRIVE_CLIENT_SECRET&&!!env.ONEDRIVE_BACKUP_FOLDER_LINK}
async function sealKey(env){if(!configured(env))throw Error("OneDrive backup configuration unavailable.");return crypto.subtle.importKey("raw",unb64(env.BACKUP_SEAL_KEY),"AES-GCM",false,["encrypt","decrypt"])}
async function seal(env,value,uid,purpose){const iv=crypto.getRandomValues(new Uint8Array(12));const result=await crypto.subtle.encrypt({name:"AES-GCM",iv,additionalData:encoder.encode(uid+":"+purpose)},await sealKey(env),encoder.encode(value));return b64(iv)+"."+b64(new Uint8Array(result))}
async function unseal(env,value,uid,purpose){const [iv,data]=value.split(".");return decoder.decode(await crypto.subtle.decrypt({name:"AES-GCM",iv:unb64(iv),additionalData:encoder.encode(uid+":"+purpose)},await sealKey(env),unb64(data)))}
async function encryptSnapshot(data,revision,created,keyB64,salt){
  if(!validBytes(keyB64,32)||!validBytes(salt,16))throw Error("Backup encryption key unavailable.");
  const key=await crypto.subtle.importKey("raw",unb64(keyB64),"AES-GCM",false,["encrypt"]);
  const iv=crypto.getRandomValues(new Uint8Array(12));
  const ciphertext=await crypto.subtle.encrypt({name:"AES-GCM",iv,additionalData:aad},key,encoder.encode(JSON.stringify({revision,created,state:JSON.parse(data)})));
  return JSON.stringify({format,version:1,iterations,salt,iv:b64(iv),ciphertext:b64(new Uint8Array(ciphertext))});
}
async function refreshMicrosoft(env,token){
  if(!env.RCLONE_ONEDRIVE_CLIENT_SECRET)throw Error("OneDrive backup configuration unavailable.");
  const r=await fetch(tokenUrl,{method:"POST",headers:{"Content-Type":"application/x-www-form-urlencoded"},body:new URLSearchParams({grant_type:"refresh_token",client_id:rcloneClientId,client_secret:env.RCLONE_ONEDRIVE_CLIENT_SECRET,refresh_token:token,scope:"https://graph.microsoft.com/Files.ReadWrite offline_access"}),redirect:"error",signal:AbortSignal.timeout(15000)});
  const data=await r.json();
  if(!r.ok||typeof data.access_token!=="string")throw Error(data.error==="invalid_grant"||data.error==="interaction_required"?"Microsoft access expired. Reconnect OneDrive.":data.error==="invalid_client"?"Microsoft rejected the shared rclone sign-in.":"Microsoft could not renew access. Retry or reconnect OneDrive.");
  return data;
}
async function drive(path,token,init={}){
  return fetch(graph+path,{...init,headers:{Authorization:"Bearer "+token,...init.headers},redirect:"error",signal:AbortSignal.timeout(15000)});
}
async function resolveFolder(env,token){
  const d=await drive("/me/drive?$select=id,driveType",token),owner=await d.json();
  if(!d.ok||owner.driveType!=="personal"||typeof owner.id!=="string")throw Error("Microsoft sign-in must use your personal OneDrive account.");
  const link=new URL(env.ONEDRIVE_BACKUP_FOLDER_LINK);
  if(link.protocol!=="https:"||!["1drv.ms","onedrive.live.com","onedrive.com"].includes(link.hostname))throw Error("OneDrive folder is not configured correctly.");
  const share="u!"+b64(encoder.encode(env.ONEDRIVE_BACKUP_FOLDER_LINK)).replace(/\+/g,"-").replace(/\//g,"_").replace(/=+$/,"");
  const p=folderPath.split("/").map(encodeURIComponent).join("/");
  const exact=await drive("/shares/"+share+"/driveItem?$select=id,folder,name,parentReference",token),s=await exact.json();
  const byPath=await drive("/me/drive/root:/"+p+"?$select=id,folder,name,parentReference",token),folder=await byPath.json();
  if(!byPath.ok||!folder.folder||typeof folder.id!=="string"||folder.parentReference?.driveId?.toLowerCase()!==owner.id.toLowerCase())throw Error("Could not find Documents/Backups/Monthly Budget in your personal OneDrive.");
  if(exact.ok){if(!s.folder||s.id!==folder.id||s.parentReference?.driveId?.toLowerCase()!==owner.id.toLowerCase())throw Error("The Microsoft account or folder does not match your OneDrive link.")}
  else if(!env.ONEDRIVE_EXPECTED_DRIVE_ID||owner.id.toLowerCase()!==env.ONEDRIVE_EXPECTED_DRIVE_ID.toLowerCase())throw Error("Could not verify the supplied OneDrive folder.");
  return folder.id;
}
async function connection(env,uid){return env.DB.prepare("SELECT * FROM budget_backup_connections WHERE user_id=?").bind(uid).first()}
export async function backupStatus(env,uid){
  const c=await connection(env,uid);
  const q=await env.DB.prepare("SELECT COUNT(*) AS count FROM budget_backup_queue WHERE user_id=?").bind(uid).first();
  return {configured:configured(env),connected:c?.enabled===1,salt:c?.salt||null,pending:q?.count||0,lastSaved:c?.last_saved||null,lastRevision:c?.last_revision??null,error:c?.error||null,folder:folderPath};
}
function parseToken(raw){
  let t;try{t=JSON.parse(raw.trim())}catch{throw Error("Paste the complete connection token copied by PowerShell.")}
  if(!t||typeof t.refresh_token!=="string"||!t.refresh_token||t.refresh_token.length>32768||typeof t.access_token!=="string"||!t.access_token||t.access_token.length>32768||/[\x00-\x1f\x7f]/.test(t.refresh_token))throw Error("Paste the complete connection token copied by PowerShell.");
  return t.refresh_token;
}
export async function connectBackup(env,uid,token,derivedKey,salt){
  if(!configured(env))throw Error("OneDrive backup configuration unavailable.");
  if(!validBytes(derivedKey,32)||!validBytes(salt,16))throw Error("Invalid backup encryption key.");
  const old=await connection(env,uid);
  if(old&&(salt!==old.salt||derivedKey!==await unseal(env,old.backup_key,uid,"backup-key")))throw Error("Incorrect backup password. Use your original recovery password.");
  const rawRefresh=parseToken(token);
  const renewed=await refreshMicrosoft(env,rawRefresh);
  const folderId=await resolveFolder(env,renewed.access_token);
  const sealedRefresh=await seal(env,renewed.refresh_token||rawRefresh,uid,"refresh");
  const sealedKey=await seal(env,derivedKey,uid,"backup-key");
  const id=crypto.randomUUID();
  // Atomic activation and initial snapshot. A concurrent modification retries instead of losing a revision.
  for(let attempt=0;attempt<3;attempt++){
    const row=await env.DB.prepare("SELECT data,revision FROM budget_state WHERE id=?").bind(uid).first();
    if(!row)throw Error("Open your budget before connecting OneDrive.");
    const now=new Date().toISOString(),snapshot=await encryptSnapshot(row.data,row.revision,now,derivedKey,salt);
    const result=await env.DB.batch([
      env.DB.prepare("INSERT INTO budget_backup_connections (user_id,connection_id,enabled,refresh,backup_key,salt,folder_id) SELECT ?,?,1,?,?,?,? WHERE EXISTS (SELECT 1 FROM budget_state WHERE id=? AND revision=?) AND ((? IS NULL AND NOT EXISTS (SELECT 1 FROM budget_backup_connections WHERE user_id=?)) OR EXISTS (SELECT 1 FROM budget_backup_connections WHERE user_id=? AND connection_id=?)) ON CONFLICT(user_id) DO UPDATE SET connection_id=excluded.connection_id,enabled=1,refresh=excluded.refresh,backup_key=excluded.backup_key,salt=excluded.salt,folder_id=excluded.folder_id,error=NULL,lease=NULL,lease_until=NULL").bind(uid,id,sealedRefresh,sealedKey,salt,folderId,uid,row.revision,old?.connection_id??null,uid,uid,old?.connection_id??null),
      env.DB.prepare("INSERT INTO budget_backup_queue (id,user_id,revision,envelope,created) SELECT ?,id,revision,?,? FROM budget_state WHERE id=? AND revision=? AND EXISTS (SELECT 1 FROM budget_backup_connections WHERE user_id=? AND connection_id=? AND (last_revision IS NULL OR last_revision<>?)) AND NOT EXISTS (SELECT 1 FROM budget_backup_queue WHERE user_id=? AND revision=budget_state.revision)").bind(crypto.randomUUID(),snapshot,now,uid,row.revision,uid,id,row.revision,uid),
    ]);
    if(result[0].meta.changes===1){await flushBackup(env,uid,1);return backupStatus(env,uid)}
    const current=await connection(env,uid);if((current?.connection_id??null)!==(old?.connection_id??null))throw Error("Backup settings changed on another device. Reload and try again.");
  }
  throw Error("Budget changed during connection. Please try again.");
}
export async function saveWithBackup(env,uid,data,revision){
  const c=await connection(env,uid);
  if(c?.enabled!==1){
    const result=await env.DB.prepare("UPDATE budget_state SET data=?,revision=revision+1 WHERE id=? AND revision=? AND NOT EXISTS (SELECT 1 FROM budget_backup_connections WHERE user_id=? AND enabled=1)").bind(data,uid,revision,uid).run();
    return result.meta.changes===1;
  }
  const key=await unseal(env,c.backup_key,uid,"backup-key");
  const now=new Date().toISOString(),snapshot=await encryptSnapshot(data,revision+1,now,key,c.salt);
  const [result]=await env.DB.batch([
    env.DB.prepare("UPDATE budget_state SET data=?,revision=revision+1 WHERE id=? AND revision=? AND EXISTS (SELECT 1 FROM budget_backup_connections WHERE user_id=? AND connection_id=? AND enabled=1)").bind(data,uid,revision,uid,c.connection_id),
    env.DB.prepare("INSERT INTO budget_backup_queue (id,user_id,revision,envelope,created) SELECT ?,id,revision,?,? FROM budget_state WHERE id=? AND revision=? AND data=? AND EXISTS (SELECT 1 FROM budget_backup_connections WHERE user_id=? AND connection_id=? AND enabled=1) AND NOT EXISTS (SELECT 1 FROM budget_backup_queue WHERE user_id=? AND revision=budget_state.revision)").bind(crypto.randomUUID(),snapshot,now,uid,revision+1,data,uid,c.connection_id,uid),
  ]);
  if(result.meta.changes!==1)return false;
  try{await flushBackup(env,uid,1)}catch{}
  return true;
}
export async function flushBackup(env,uid,limit=4){
  const db=env.DB;
  if(!await db.prepare("SELECT id FROM budget_backup_queue WHERE user_id=? LIMIT 1").bind(uid).first())return;
  const lease=crypto.randomUUID();
  const claim=await db.prepare("UPDATE budget_backup_connections SET lease=?,lease_until=? WHERE user_id=? AND enabled=1 AND (lease_until IS NULL OR lease_until<?)").bind(lease,Date.now()+180000,uid,Date.now()).run();
  if(claim.meta.changes!==1)return;
  try{
    const c=await db.prepare("SELECT * FROM budget_backup_connections WHERE user_id=? AND lease=? AND enabled=1").bind(uid,lease).first();
    if(!c?.refresh)return;
    const t=await refreshMicrosoft(env,await unseal(env,c.refresh,uid,"refresh"));
    if(t.refresh_token){
      const rotated=await db.prepare("UPDATE budget_backup_connections SET refresh=? WHERE user_id=? AND lease=?").bind(await seal(env,t.refresh_token,uid,"refresh"),uid,lease).run();
      if(rotated.meta.changes!==1)return;
    }
    const rows=await db.prepare("SELECT * FROM budget_backup_queue WHERE user_id=? ORDER BY revision ASC LIMIT ?").bind(uid,limit).all();
    for(const item of rows.results){
      if(!await db.prepare("SELECT user_id FROM budget_backup_connections WHERE user_id=? AND lease=? AND enabled=1").bind(uid,lease).first())return;
      const file="monthly-budget-r"+item.revision+"-"+item.created.replace(/[:.]/g,"-")+"-"+item.id+".json";
      const response=await drive("/me/drive/items/"+encodeURIComponent(c.folder_id)+":/"+encodeURIComponent(file)+":/content",t.access_token,{method:"PUT",headers:{"Content-Type":"application/json"},body:item.envelope});
      if(!response.ok)throw Error(response.status===404?"OneDrive backup folder not found. Reconnect OneDrive.":response.status===401?"Microsoft access expired. Reconnect OneDrive.":"OneDrive upload failed (HTTP "+response.status+"). Your encrypted backup is queued.");
      const uploaded=await response.json();if(typeof uploaded.id!=="string")throw Error("OneDrive could not confirm the upload. Your backup is queued.");
      await db.batch([
        db.prepare("DELETE FROM budget_backup_queue WHERE id=? AND user_id=? AND EXISTS (SELECT 1 FROM budget_backup_connections WHERE user_id=? AND lease=?)").bind(item.id,uid,uid,lease),
        db.prepare("UPDATE budget_backup_connections SET last_saved=?,last_revision=?,error=NULL WHERE user_id=? AND lease=?").bind(new Date().toISOString(),item.revision,uid,lease),
      ]);
    }
  }catch(e){
    const error=e instanceof Error&&/^(Microsoft|OneDrive)/.test(e.message)?e.message:"Backup could not complete. Encrypted snapshots remain queued.";
    await db.prepare("UPDATE budget_backup_connections SET error=? WHERE user_id=? AND lease=?").bind(error,uid,lease).run();
  }finally{await db.prepare("UPDATE budget_backup_connections SET lease=NULL,lease_until=NULL WHERE user_id=? AND lease=?").bind(uid,lease).run()}
}
export async function disconnectBackup(env,uid){
  // Keep encrypted recovery key and existing pending snapshots; remove Microsoft authorization.
  await env.DB.prepare("UPDATE budget_backup_connections SET enabled=0,refresh=NULL,error=NULL,connection_id=?,lease=NULL,lease_until=NULL WHERE user_id=?").bind(crypto.randomUUID(),uid).run();
  return backupStatus(env,uid);
}
export async function backupRoute(request,env,uid,origin,json){
  try{
    if(request.method==="GET")return json(await backupStatus(env,uid));
    if(request.method!=="POST")return json({error:"Method not allowed"},405);
    if(request.headers.get("origin")!==origin||request.headers.get("x-budget-backup")!=="1"||!request.headers.get("content-type")?.startsWith("application/json"))return json({error:"Invalid request"},403);
    const raw=await request.text();if(raw.length>70000)return json({error:"Invalid request"},413);
    const b=JSON.parse(raw);
    if(b?.action==="connect"&&typeof b.token==="string")return json(await connectBackup(env,uid,b.token,b.key,b.salt));
    if(b?.action==="retry"){await flushBackup(env,uid);return json(await backupStatus(env,uid))}
    if(b?.action==="disconnect")return json(await disconnectBackup(env,uid));
    return json({error:"Invalid request"},400);
  }catch(e){
    const error=e instanceof Error&&/^(Microsoft|OneDrive|Could not find|Could not verify|The Microsoft|Paste the complete|Incorrect backup|Invalid backup|Open your budget|Budget changed|Backup settings)/.test(e.message)?e.message:"Could not connect to OneDrive. Please retry.";
    return json({error},400);
  }
}
