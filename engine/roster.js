import { integer } from "./checks.js";

export function participantName(index, kind="player") {
  return (kind==="team" ? "Team " : "Player ")+(index+1);
}

// Owned by the controller, never serialized into the drill or browser storage.
export function practiceRoster() {
  const seats=new Map();
  return {
    set(index,text,kind="player") {
      integer(index,"seat",0,11);
      const key=kind+index;
      const name=text.trim().slice(0,32);
      if (name) seats.set(key,name);
      else seats.delete(key);
    },
    names(count,kind="player") {
      integer(count,"participants",1,12);
      return Array.from({length:count},(_,i)=>seats.get(kind+i) ?? participantName(i,kind));
    },
    reset() { seats.clear(); },
  };
}
