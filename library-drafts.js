import {authorSession} from "./author-session.js?v=100";
import {uuid} from "./personal-library.js?v=100";

// Each editor owns its own ID. Older callbacks cannot write into a new draft.
export function drafts(lib){
  let current;
  function resume(id){
    current=id;
    return authorSession({
      getItem(){return JSON.stringify(lib.get("draft",id)?.value??null);},
      setItem(_,text){
        const value=JSON.parse(text);
        if(value.brief || value.reply || value.text)lib.put("draft",id,value);
        else lib.remove("draft",id);
      },
      removeItem(){lib.remove("draft",id);}
    });
  }
  return {
    get id(){return current;},
    newDraft:()=>resume(uuid()),resume,
    list:()=>lib.list("draft"),
    duplicate(id){
      const value=structuredClone(lib.get("draft",id).value);
      value.parent=value.replaces??value.parent;
      value.replaces=null;
      const copy=uuid();
      lib.put("draft",copy,value);
      return resume(copy);
    }
  };
}
