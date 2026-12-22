import {gameBoard} from "./game-board.js?v=83";
import { arenaDisplay } from "./arena.js?v=100";
import { scoreDisplay } from "./score-display.js?v=100";
import { scoreboardFeed } from "./engine/views.js?v=100";

const main = document.querySelector("main");
const signal = document.querySelector("#signal");
const board=document.querySelector("#arena");
const arena=arenaDisplay(board);
let display;
const tools=document.createElement("div");
tools.className="gt-spectator";
main.append(tools);
const renderTool=gameBoard(tools);
tools.hidden=true;
const classic = scoreDisplay(main.querySelector(".score-display"));
const feed = scoreboardFeed();
const room = location.hash.slice(1);
let lastSeen = 0;

if (room) {
  const channel = new BroadcastChannel(room);
  channel.onmessage = ({ data }) => {
    if (data?.type === "away") {
      arena.reset();
      lastSeen = Infinity;
      signal.textContent = "The coach left the drill.";
      main.hidden = true;
      signal.hidden = false;
      return;
    }
    if (data?.type === "alive") {
      lastSeen = performance.now();
      if (!main.hidden) signal.hidden = true;
      return;
    }
    if(data?.type==="tool"){
      lastSeen=performance.now();
      main.hidden=tools.hidden=false;
      board.hidden=signal.hidden=main.querySelector("h1").hidden=main.querySelector(".score-display").hidden=true;
      document.body.classList.add("view-arena");
      display=null;
      renderTool(data.view);
      return;
    }
    if (!feed.accept(data)) return;
    tools.hidden=true;
    lastSeen = performance.now();
    main.hidden = false;
    signal.hidden = true;
    main.querySelector("h1").textContent = data.view.title;
    document.querySelector("#score-mode").textContent = data.view.physical ? "Physical pods" : "Simulation";
    const live=!!data.view.arena;
    display=live ? arena : classic;
    board.hidden=!live;
    document.body.classList.toggle("view-arena",live);
    main.querySelector("h1").hidden=main.querySelector(".score-display").hidden=live;
    display.show(data);
  };
  channel.postMessage({ type: "ready" });
  setInterval(() => {
    if (performance.now() - lastSeen > 5000) {
      signal.hidden = false;
      signal.textContent = "Coach disconnected. Reopen the scoreboard from the drill.";
    } else if (!main.hidden) display?.tick();
  }, 100);
} else signal.textContent = "Open this scoreboard from the coach’s drill.";

const expand = document.querySelector("#expand");
expand.onclick = async () => {
  try {
    if (document.fullscreenElement) await document.exitFullscreen();
    else await document.documentElement.requestFullscreen();
  } catch { expand.textContent = "Use browser full screen"; }
};
document.addEventListener("fullscreenchange", () => {
  expand.textContent = document.fullscreenElement ? "Exit full screen" : "Full screen";
});
