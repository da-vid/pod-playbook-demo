// Only the publishable key belongs in the browser. A cached identity opens a
// local store. Supabase independently authenticates every remote operation.
export const validOwner=id=>typeof id==="string" && /^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/.test(id);
export function accounts(config,storage,send=globalThis.fetch){
  const key="pod-playbook.session."+config.url;
  const read=()=>{
    const row=JSON.parse(storage.getItem(key));
    return validOwner(row?.id) && row.access && row.refresh ? row : null;
  };
  async function post(path,body,access){
    const res=await send(config.url+"/auth/v1/"+path,{
      method:"POST",headers:{"Content-Type":"application/json",apikey:config.key,
        ...(access && {Authorization:"Bearer "+access})},
      body:body && JSON.stringify(body),signal:AbortSignal.timeout(15000),redirect:"error",
    });
    if(!res.ok)throw Error(res.status===429?"Too many attempts. Try again later.":
      path==="otp"?"Couldn’t send a code. Check the email address and connection.":
      path==="verify"?"That code didn’t work. Request a new one if it expired.":"Sign in again to sync.");
    return res.status===204 ? null : res.json();
  }
  async function save(result,before){
    const {user,access_token:access,refresh_token:refresh,expires_in:seconds}=result;
    if(!validOwner(user?.id) || !access || !refresh || !Number.isFinite(seconds) ||
        before && user.id!==before.id || read()?.refresh!==before?.refresh)throw Error("Account changed. Reopen the app.");
    await storage.setItem(key,JSON.stringify({id:user.id,email:user.email,access,refresh,expires:Date.now()+seconds*1000}));
    return access;
  }
  return {
    key,
    current(){
      const row=read();
      return row?{id:row.id,email:row.email}:null;
    },
    request:email=>post("otp",{email:email.trim(),create_user:true}),
    async verify(email,token){
      const before=read();
      const result=await post("verify",{email:email.trim(),token:token.trim(),type:"email"});
      if(before && before.id!==result.user?.id)throw Error("Sign out before changing accounts.");
      await save(result,before);
    },
    async token(owner,force=false){
      const first=read();
      async function renew(){
        const row=read();
        if(!owner || row?.id!==owner)throw Error("Account changed.");
        if(row.expires>Date.now()+60000 && (!force || row.access!==first?.access))return row.access;
        return save(await post("token?grant_type=refresh_token",{refresh_token:row.refresh}),row);
      }
      return globalThis.navigator?.locks ? navigator.locks.request(key,renew) : renew();
    },
    async signOut(){
      const row=read();
      await storage.removeItem(key);
      if(row)void post("logout?scope=local",null,row.access).catch(()=>{});
    },
  };
}
