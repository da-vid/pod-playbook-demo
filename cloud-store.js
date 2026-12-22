// Download a small key/tag index first. Compare-and-swap never overwrites an
// unseen edit. A failed insert or stale tag asks the caller to read again.
export function cloudStore(config,auth,owner,send=globalThis.fetch){
  async function request(query,method="GET",body,renew=false){
    const token=await auth.token(owner,renew);
    const url=new URL(config.url+"/rest/v1/playbook_items");
    url.search=new URLSearchParams(method==="POST"?query:{...query,owner:"eq."+owner});
    const res=await send(url,{method,headers:{
      apikey:config.key,Authorization:"Bearer "+token,
      ...(body && {"Content-Type":"application/json",Prefer:"return=representation"})
    },body:body && JSON.stringify(body),cache:"no-store",redirect:"error",signal:AbortSignal.timeout(20000)});
    if(res.status===401 && !renew)return request(query,method,body,true);
    if(res.status===409 && method==="POST")return [];
    if(!res.ok)throw Error(res.status===401?"Sign in again to sync.":"Sync unavailable. Changes are saved locally.");
    return res.json();
  }
  return {
    async index(){
      const map=new Map();
      let last;
      for(;;){
        const rows=await request({select:"item_key,tag",order:"item_key.asc",limit:"200",...(last && {item_key:"gt."+last})});
        for(const {item_key,tag} of rows)map.set(item_key,tag);
        if(rows.length<200)return map;
        last=rows.at(-1).item_key;
      }
    },
    async read(key){
      return (await request({select:"tag,document",item_key:"eq."+key}))[0];
    },
    async save(key,document,tag){
      const rows=tag
        ? await request({select:"tag",item_key:"eq."+key,tag:"eq."+tag},"PATCH",{document,tag:crypto.randomUUID()})
        : await request({select:"tag"},"POST",{item_key:key,document});
      return rows[0]?.tag;
    }
  };
}
