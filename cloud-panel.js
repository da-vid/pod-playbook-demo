import {chooseGuest} from "./cloud-guest.js";
import {make} from "./coach-ui.js?v=102";

// Reuse the Settings sheet so there is only one dialog and one back path.
export function cloudPanel({cloud,lib,$,page,action,line,body,text,note,home,confirm}){
  const {account,auth,config}=cloud;
  const buttons=[$("saved-sync"),$("playlist-sync")];
  const label=()=>account?cloud.sync?.label()??"Syncing…":"Sync across devices";
  function update(){
    for(const button of buttons)button.textContent=label();
    const status=body.querySelector(".sync-status");
    if(status && cloud.sync){
      const {last,error,online,pending}=cloud.sync.state();
      status.textContent=[label(),!online && "Offline",last && "Last sync "+new Date(last).toLocaleString(),
        pending && "Changes will upload when connected.",error].filter(Boolean).join(" · ");
    }
  }
  for(const button of buttons){
    button.hidden=false;
    button.onclick=()=>open(null);
  }
  update();
  function signIn(back){
    page("Sync across devices",back);
    const form=make("form",undefined,"cloud-form");
    const address=make("input"),code=make("input"),submit=make("button","Send code","c-primary");
    const email=make("label","Email address"),otp=make("label","Sign-in code");
    Object.assign(address,{type:"email",required:true,autocomplete:"email",value:account?.email??"",readOnly:!!account});
    Object.assign(code,{inputMode:"numeric",autocomplete:"one-time-code",pattern:"[0-9]{6,10}",maxLength:10});
    otp.hidden=true;
    email.append(address);otp.append(code);
    const again=action("Use another email",()=>signIn(back),"c-link");
    again.hidden=true;
    const hint=text("We’ll email you a code. Your saved library and unfinished draft text will sync privately. You can keep using this device without an account.");
    if(!config.trial)hint.textContent+=" This development service is for testing. Use sample data and keep a backup.";
    if(config.trial)hint.textContent="Local rehearsal only. Use a made-up address ending in @example.test. No email is sent. Use sample data only.";
    form.append(email,otp,submit,again);
    form.onsubmit=async e=>{
      e.preventDefault();
      if(submit.disabled)return;
      submit.disabled=true;
      note.textContent="";
      try{
        const target=address.value.trim();
        if(otp.hidden){
          if(config.trial && !target.endsWith("@example.test"))throw Error("Use a test address such as coach@example.test.");
          await auth.request(target);
          address.readOnly=true;
          code.required=true;
          otp.hidden=again.hidden=false;
          if(account)again.textContent="Request another code";
          hint.textContent=config.trial?"Test code · "+config.exampleCode:"Check your email for the sign-in code.";
          submit.textContent="Sign in";
          code.focus();
        }else{
          if(!await lib.flush())throw Error("Export a backup before signing in.");
          await auth.verify(target,code.value);
          cloud.reset();
        }
      }catch(e){note.textContent=e.message;}
      finally{submit.disabled=false;}
    };
    body.append(hint,form);
  }
  function offer(plan,back=null){
    if(!back && $("vault").open)return false;
    page("Add guest items?",back);
    body.append(text("These items were saved on this device without signing in."),make("strong",account.email,"cloud-email"));
    for(const [name,n] of plan.counts)body.append(line(make("span",name),make("strong",String(n))));
    body.append(text("Adding copies them to this private account, including draft text and any names saved in private presets. Guest originals stay on the device."));
    async function decide(accept){
      if(!cloud.current())return;
      chooseGuest(lib,plan,accept);
      if(!await lib.flush())throw Error("Couldn’t save your choice.");
      if(accept)cloud.reset();else $("vault").close();
    }
    body.append(line(action("Keep on this device",()=>decide(false)),action("Add to my account",()=>decide(true),"c-primary")));
    return true;
  }
  cloud.offer=offer;
  function open(back=home){
    if(!account)return signIn(back);
    page("Private library",back);
    const status=make("p","","sync-status lib-note");
    const sync=action("Sync now",async()=>{
      sync.disabled=true;
      await cloud.sync.now();
      sync.disabled=false;update();
    },"c-primary");
    body.append(make("strong",account.email,"cloud-email"),status,line(sync,
      action("Sign out",async()=>{
        if(!await lib.flush())throw Error("Export a backup before signing out.");
        await auth.signOut();cloud.reset();
      })));
    if(cloud.sync.state().error)body.append(action("Sign in again",()=>signIn(()=>open(back))));
    body.append(text("Signing out hides this library. Pending changes stay on this device until you sign back in."));
    const again=()=>open(back);
    body.append(action("Review guest items",async()=>{
      await cloud.sync.now();
      if(!cloud.sync.state().online || cloud.sync.state().error)throw Error("Connect and sync before importing guest items.");
      const plan=await cloud.guest();
      if(plan.counts.size)offer(plan,again);
      else note.textContent="No new guest items on this device.";
    },"lib-link"));
    body.append(action("Remove my data from this device",()=>confirm("Remove this local library?",
      "This signs you out and removes this account’s local copy. Any changes waiting to upload will be lost. Your cloud library, other accounts and guest items stay intact.",
      "Remove from device",cloud.remove,again),"lib-link"));
    update();
  }
  return {open,update,label};
}
