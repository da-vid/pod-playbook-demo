// Identity belongs to the occurrence, so even consecutive copies can be
// configured, moved and revisited independently.
export function playlist(list={items:[]},changed=()=>{}){
  const index=()=>list.cursor ? list.items.findIndex(row=>row.id===list.cursor) : list.items.length ? 0 : -1;
  const find=id=>list.items.findIndex(row=>row.id===id);
  function edit(){
    list.dirty=true;
    delete list.finished;
    changed();
  }
  return {
    get list(){return list;},
    get index(){return index();},
    get current(){return list.items[index()];},
    replace(next){list=next;changed();},
    add(entry,{fresh=false}={}){
      const id=crypto.randomUUID();
      const row={...structuredClone(entry),id};
      if(fresh)list={items:[]};
      if(list.finished)list.cursor=id;
      list.items.push(row);
      delete list.closed;
      edit();
      return id;
    },
    move(id,delta){
      const i=find(id),to=i+delta;
      if(i<0 || to<0 || to>=list.items.length)return;
      list.items.splice(to,0,...list.items.splice(i,1));
      edit();
    },
    remove(id){
      const i=find(id);
      if(i<0)return;
      list.items.splice(i,1);
      if(list.cursor===id)list.cursor=(list.items[i]??list.items.at(-1))?.id;
      edit();
    },
    choose(id){
      if(find(id)<0)return;
      list.cursor=id;
      delete list.closed;
      delete list.finished;
      changed();
    },
    close(){
      if(!list.items.length)return;
      list.closed=true;
      changed();
    },
    finish(){
      delete list.cursor;
      list.finished=true;
      changed();
    },
    players(n){
      list.players=n;
      edit();
    },
    configure(id,options,override=false){
      const row=list.items[find(id)];
      if(!row || ((!override || row.override) && JSON.stringify(options)===JSON.stringify(row.options)))return;
      if(override)row.override=true;
      row.options=structuredClone(options);
      edit();
    }
  };
}
