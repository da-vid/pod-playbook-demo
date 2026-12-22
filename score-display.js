import { resultText, scoreSummary, viewTime, scoreboardFeed } from "./engine/views.js?v=100";

export const timestamp = () => performance.timeOrigin + performance.now();

export function scoreDisplay(root) {
  const clock = root.querySelector(".match-time");
  const phase = root.querySelector(".match-phase");
  const rows = root.querySelector(".standings");
  const result = root.querySelector(".match-result");
  const extras = document.createElement("div");
  extras.className = "score-extras";
  const instruction = document.createElement("div");
  instruction.className = "live-instruction";
  instruction.setAttribute("role", "status");
  rows.after(extras, instruction);
  let frame;

  function tick() {
    if (!frame) return;
    const { stage, clock: time } = viewTime(frame.view, Math.max(0, timestamp() - frame.at));
    if (phase.textContent !== stage) phase.textContent = stage;
    if (clock.textContent !== time) clock.textContent = time;
  }

  function show(next) {
    frame = next;
    const view = frame.view;
    root.dataset.phase = view.phase;
    root.classList.toggle("large-field",view.rows.length>3);
    const text = resultText(view);
    result.textContent = text;
    const message = view.instruction ?? "";
    if (instruction.textContent !== message) instruction.textContent = message;
    rows.style.setProperty("--teams", view.rows.length);
    let usedExtra;
    rows.replaceChildren(...view.rows.map((row, i) => {
      const team = document.createElement("section");
      team.className = "standing";
      team.dataset.team = i % 2;
      team.classList.toggle("leader", row.leading && view.rows.some(r => !r.leading));
      const name = document.createElement("h3");
      name.textContent = row.name;
      const score = document.createElement("strong");
      score.textContent = row.points ?? (row.bestMs === null ? "—" : row.bestMs + " ms");
      const best = document.createElement("span");
      best.textContent = "points" in row && "bestMs" in row ? "Best " + (row.bestMs === null ? "—" : row.bestMs + " ms")
        : "points" in row ? "Points" : "Best time";
      if (view.extra) {
        const summary = scoreSummary(view,row);
        score.textContent = summary.value;
        best.textContent = summary.caption;
        usedExtra = summary.usedExtra;
      }
      if(row.lastRepMs!==undefined)best.textContent+=" · Last "+(row.lastRepMs/1000).toFixed(2)+" s · Fastest "+(row.bestRepMs/1000).toFixed(2)+" s";
      team.append(name, score, best);
      if (row.instruction) {
        const hint = document.createElement("div");
        hint.className = "live-instruction";
        hint.textContent = row.instruction;
        team.append(hint);
      }
      return team;
    }));
    extras.replaceChildren(...Object.entries(view.extra ?? {}).filter(([key]) => key !== usedExtra)
      .map(([key,value]) => {
        const item = document.createElement("span");
        const amount = document.createElement("b");
        amount.textContent = value;
        item.append(key + " ",amount);
        return item;
      }));
    tick();
  }
  return { show, tick };
}

// An iPad requesting the desktop site can report the same browser identity as a Mac.
export function offerSpectatorWindow(native, {userAgent,maxTouchPoints}=navigator) {
  return !native && !/iPhone|iPad|iPod/.test(userAgent) &&
    !(/Macintosh/.test(userAgent) && maxTouchPoints>1);
}

export function spectatorLink() {
  const feed = scoreboardFeed();
  const room = crypto.randomUUID();
  let channel, popup, tool;
  function send(message) {
    if (message && popup && !popup.closed) channel.postMessage(message);
  }
  function open() {
    if (popup && !popup.closed) {
      popup.focus();
      return true;
    }
    if (!channel) {
      channel = new BroadcastChannel(room);
      channel.onmessage = event => send(tool && event.data?.type==="ready" ? tool : feed.receive(event.data));
    }
    popup = window.open("scoreboard.html?v=98#" + room, "_blank", "popup,width=1100,height=700");
    if (popup) popup.opener = null;
    return Boolean(popup);
  }
  return {
    open,
    tool(view){ tool={type:"tool",view}; send(tool); },
    publish(snapshot,settings) {
      tool=null;
      const frame = feed.publish(snapshot, timestamp(),settings);
      send(frame);
      return frame;
    },
    heartbeat() { send({ type: "alive" }); },
    hide() { tool=null; send(feed.hide()); },
  };
}
